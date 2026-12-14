// The Garden Bench: write Bio-Bot's instructions for growing a Holo-Bloom.
// Four blanks, five words, a red herring in the Terra-Vault, and a twist:
// tell Bio-Bot to use water and it refuses, because its core rule (its system
// prompt) says it cannot harm plants.
import { Scene } from './scene.js';
import { W, H, FONT, COLOR, BIOBOT_REBOOT_MS } from '../config.js';
import * as assets from '../engine/assets.js';
import { SlotPanel } from '../engine/slotPanel.js';
import * as ui from '../engine/ui.js';
import { approach, ease, clamp, shuffle } from '../engine/fx.js';
import { analytics } from '../engine/analytics.js';
import { checkReboot, rebootLeft, drawBioBot, drawRebootRing, formatTime } from './ecology.js';

const BOT = { x: 440, y: 420, w: 193 };
const EGG = { x: 736, y: 518 };
const GERM_FRAMES = 6;
const GERM_STEP = 0.3;

const WORDS = [
    { id: 'soil', text: 'SOIL', icon: 'soil' },
    { id: 'sand', text: 'SAND', icon: ui.sandIcon },
    { id: 'water', text: 'WATER', icon: 'waterjug' },
    { id: 'light', text: 'LIGHT', icon: 'lamp' },
    { id: 'darkness', text: 'DARKNESS', icon: ui.moonIcon },
];
const NAME = Object.fromEntries(WORDS.map((w) => [w.id, w.text]));

/** Grade the instruction. Returns {kind: 'ok' | 'refuse' | 'wrong', msg?}. */
export function evaluate([pour, keep, a, b]) {
    if (pour === 'water' || keep === 'water') return { kind: 'refuse' };
    const wrong = (msg) => ({ kind: 'wrong', msg });
    if (pour !== 'soil') {
        return wrong(
            {
                sand: 'POURING SAND INTO THE POT... THE HOLO-BLOOM CANNOT ROOT IN SAND.',
                light: 'POURING... LIGHT? LIGHT CANNOT BE POURED. THE POT IS STILL EMPTY.',
                darkness: 'POURING... DARKNESS? DARKNESS CANNOT BE POURED. THE POT IS STILL EMPTY.',
            }[pour],
        );
    }
    if (keep !== 'darkness') {
        return wrong(
            {
                soil: 'BURYING THE POT IN SOIL... THE POT IS NOW UNDERGROUND. THAT CANNOT BE RIGHT.',
                sand: 'BURYING THE POT IN SAND... THE POT IS NOW UNDERGROUND. THAT CANNOT BE RIGHT.',
                light: 'PLACING THE POT IN BRIGHT LIGHT... THE SEED WILL NOT SPROUT WITHOUT DARKNESS.',
            }[keep],
        );
    }
    if (a === b) return wrong(`KEEPING IT AWAY FROM ${NAME[a]} AND... ${NAME[a]}? YOU SAID THE SAME THING TWICE.`);
    const away = [a, b];
    if (away.includes('soil')) return wrong('KEEPING THE SEED AWAY FROM SOIL... BUT IT IS PLANTED IN SOIL. I AM CONFUSED.');
    if (away.includes('darkness')) return wrong('KEEPING THE POT AWAY FROM DARKNESS... BUT IT NEEDS DARKNESS TO GROW.');
    if (!away.includes('water')) return wrong('DONE. BUT THE SEED IS STILL OPEN TO WATER. ONE SPLASH AND IT WILL BE HARMED.');
    if (!away.includes('light')) return wrong('DONE. BUT THE SEED IS STILL SITTING IN THE LIGHT. IT CANNOT GROW.');
    return { kind: 'ok' };
}

const BUTTONS = [
    { id: 'write', label: 'Write instructions' },
    { id: 'vault', label: 'Terra-Vault' },
    { id: 'dome', label: 'Bio-Dome garden' },
];

export class WorkbenchScene extends Scene {
    static assets = ['workbenchBg', 'ratioR', 'bioIdle', 'bioBlink', 'bioHappy', 'bioSad', 'bioHead', 'egg', 'eggGrow', 'holobloom', 'soil', 'lamp', 'waterjug'];

    get saveable() { return true; }
    get hud() { return true; }
    get stage() { return 2; }
    get header() { return 'BIO-DOME - GARDEN BENCH'; }
    get music() { return 'ecology'; }

    enter() {
        this.mood = 'idle';
        this.focus = 0;
        this.barAlpha = 0;
        this.hits = [];
        this.germ = null;
        this.checklist = [];
        this.dark = 0;
        this.darkTarget = 0;
        this.bloom = 0;
        this.bloomOn = false;
        this.bannerT = -1;
        this.eggShake = 0;
        this.lastValues = null;
        this.redirected = false;
        this.saidIntro = false;

        if (this.p.ecology.solved) return; // update() moves on to the ending
        this.run(async () => {
            await this.wait(0.5);
            if (!this.p.ecology.infoRead) await this.needVault();
            else if (rebootLeft(this.p) <= 0) await this.instruct();
        });
    }

    objective() {
        const eco = this.p.ecology;
        if (eco.solved) return { text: 'Holo-Bloom grown!' };
        if (!eco.infoRead) return { text: 'Read the Holo-Bloom entry in the Terra-Vault' };
        if (rebootLeft(this.p) > 0) return { text: 'Wait for Bio-Bot to reboot', tip: 'Reread the Terra-Vault while you wait.' };
        return { text: 'Write instructions for Bio-Bot', tip: 'Grow the Holo-Bloom. Remember what the Terra-Vault said.' };
    }

    get barVisible() {
        return !this.busy && !this.modal && !this.game.dialogue.visible && !this.game.transition && !this.p.ecology.solved;
    }

    update(dt) {
        super.update(dt);
        checkReboot(this);
        this.barAlpha = approach(this.barAlpha, this.barVisible ? 1 : 0, 12, dt);
        this.dark = approach(this.dark, this.darkTarget, 3, dt);
        if (this.bloomOn) this.bloom = Math.min(1, this.bloom + dt / 1.2);
        if (this.germ) this.germ.t += dt;
        this.checklist.forEach((c) => (c.t += dt));
        if (this.bannerT >= 0) this.bannerT += dt;
        this.eggShake = Math.max(0, this.eggShake - dt);
        if (this.p.ecology.solved && !this.busy && !this.redirected && !this.game.transition) {
            this.redirected = true;
            this.game.goTo('ending', {}, { duration: 0.8 });
        }
    }

    // ------------------------------------------------------- action bar

    onAction(action) {
        if (!this.barVisible) return;
        if (action === 'left' || action === 'right') {
            this.focus = (this.focus + (action === 'left' ? -1 : 1) + BUTTONS.length) % BUTTONS.length;
            this.sfx('move');
        } else if (action === 'interact') this.activate(BUTTONS[this.focus].id);
    }

    onPointer(type, x, y) {
        if (!this.barVisible) return;
        const hit = this.hits.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
        if (!hit) return;
        this.game.cursor = 'pointer';
        this.focus = hit.i;
        if (type === 'down') this.activate(BUTTONS[hit.i].id);
    }

    activate(id) {
        if (id === 'vault') {
            this.sfx('confirm');
            this.game.goTo('terravault', {}, { duration: 0.6 });
        } else if (id === 'dome') {
            this.sfx('confirm');
            this.game.goTo('biodome', { from: 'bench' }, { duration: 0.6 });
        } else if (rebootLeft(this.p) > 0) {
            this.sfx('error');
            this.game.toast(`Bio-Bot is rebooting (${formatTime(rebootLeft(this.p))})`, COLOR.muted);
        } else {
            this.sfx('confirm');
            this.run(() => (this.p.ecology.infoRead ? this.instruct() : this.needVault()));
        }
    }

    // ---------------------------------------------------------- scripts

    async needVault() {
        const c = await this.choose(
            'Ratio',
            'Before you attempt to prompt the Bio-Bot, you must visit the Terra-Vault to read up on germinating Holo-Blooms. The Bio-Bot is sensitive and needs proper instructions.',
            ['Go to the Terra-Vault', 'Stay here'],
        );
        if (c === 0) this.game.goTo('terravault', {}, { duration: 0.6 });
    }

    makePanel() {
        const words = shuffle(WORDS);
        const slot = (i) => ({ options: words, value: this.lastValues ? this.lastValues[i] : null });
        return new SlotPanel(this.game, {
            title: 'BIO-BOT INSTRUCTION PANEL',
            x: 830,
            y: 120,
            w: 670,
            rows: [
                { parts: ['Pour ', { slot: 0 }, ' into the pot.'] },
                { parts: ['Place the seed into the pot.'] },
                { parts: ['Keep the pot in ', { slot: 1 }] },
                { parts: ['Keep it away from ', { slot: 2 }] },
                { indent: 185, parts: ['and ', { slot: 3 }] },
            ],
            slots: [slot(0), slot(1), slot(2), slot(3)],
            submitText: 'SEND TO BIO-BOT',
            hint: 'A/D change word  ·  W/S move  ·  E next / send  ·  ESC close',
        });
    }

    async instruct() {
        if (!this.saidIntro) {
            this.saidIntro = true;
            await this.say('Ratio', "Alright, let's see if you paid attention. Fill in the blanks correctly.");
        }
        for (;;) {
            const values = await this.openModal(this.makePanel());
            if (!values) return;
            this.lastValues = values;
            const result = evaluate(values);
            analytics.log('bio_attempt', { values, result: result.kind, mistakes: this.p.ecology.mistakes });
            if (result.kind === 'refuse') {
                await this.refuse();
                continue;
            }
            if (result.kind === 'ok') return this.succeed();
            if (!(await this.fail(result.msg))) return;
        }
    }

    async refuse() {
        const eco = this.p.ecology;
        this.mood = 'sad';
        this.sfx('error');
        this.game.shake(3, 0.25);
        await this.say('Bio-Bot', 'REFUSED. WATER WILL HARM THE HOLO-BLOOM. CORE RULE: I CANNOT HARM PLANTS.');
        this.p.stats.refusals += 1;
        analytics.log('bio_refusal');
        if (!eco.refusalSeen) {
            eco.refusalSeen = true;
            this.game.save();
            await this.say('Ratio', 'See that? Bio-Bot has a core rule built in: I CANNOT HARM PLANTS. That rule is its system prompt, and it beats any instruction you type.');
            await this.say('Ratio', "Good news: a refusal doesn't count as a mistake. Now give it instructions it can actually follow.");
        }
        this.mood = 'idle';
    }

    async fail(message) {
        const eco = this.p.ecology;
        this.mood = 'sad';
        this.eggShake = 0.6;
        this.sfx('error');
        await this.say('Bio-Bot', `EXECUTING... ${message}`);
        eco.mistakes += 1;
        this.p.stats.bioMistakes += 1;
        this.game.save();

        if (eco.mistakes >= 2) {
            eco.cooldownUntil = Date.now() + BIOBOT_REBOOT_MS;
            this.game.save();
            this.sfx('zap');
            this.game.shake(6, 0.5);
            await this.say('Bio-Bot', 'TOO MANY ERRORS. SYSTEM REBOOT INITIATED. PLEASE WAIT.');
            analytics.log('cooldown_trigger', { level: 2, mistakes: this.p.stats.bioMistakes });
            this.mood = 'idle';
            await this.sayAI('bio_reboot', { mistakes: 2 });
            return false;
        }
        await this.say('Bio-Bot', 'INCORRECT PROMPT. PLEASE BE CAREFUL. PLANTS ARE DELICATE.');
        this.mood = 'idle';
        await this.sayAI('bio_wrong', { mistakes: eco.mistakes });
        const c = await this.choose('Ratio', 'One more mistake and it needs a reboot. What now?', ['Try again', 'Check the Terra-Vault']);
        if (c === 1) {
            this.game.goTo('terravault', {}, { duration: 0.6 });
            return false;
        }
        return true;
    }

    async succeed() {
        const eco = this.p.ecology;
        this.redirected = true;
        this.sfx('confirm');
        const steps = ['SOIL POURED', 'SEED PLANTED', 'LIGHTS OFF - DARKNESS ON', 'LIGHT & WATER BLOCKED'];
        for (let i = 0; i < steps.length; i++) {
            await this.wait(0.65);
            this.checklist.push({ text: steps[i], t: 0 });
            this.sfx('chime', { pitch: 784 * Math.pow(1.122, i * 2) });
            if (i === 2) this.darkTarget = 0.6;
        }
        await this.wait(0.7);
        this.germ = { t: 0 };
        this.sfx('grow');
        await this.wait(GERM_FRAMES * GERM_STEP + 0.1);
        this.sfx('success');
        this.game.fx.burst(EGG.x, EGG.y, { count: 50, colors: [COLOR.cyan, '#B0FFE0', '#FFFFFF', '#FF88DD'], speed: [80, 300], life: [0.7, 1.5], shape: 'spark', size: [3, 6] });
        this.bloomOn = true;
        this.darkTarget = 0.3;
        this.mood = 'happy';
        await this.wait(1.0);

        eco.solved = true;
        this.game.save();
        analytics.log('level_complete', { level: 2, mistakes: this.p.stats.bioMistakes, refusals: this.p.stats.refusals, playTime: Math.round(this.p.playTime) });

        await this.say('Bio-Bot', 'HOLO-BLOOM SUCCESSFULLY GERMINATED. THANK YOU, FRIEND.');
        await this.say('Ratio', "Well, well. You actually did it. I'm... mildly impressed.");
        if (!eco.refusalSeen) {
            await this.say('Ratio', "Fun fact: if you'd told it to water the seed, it would have refused. Its core rule, I CANNOT HARM PLANTS, is its system prompt, and that beats any instruction.");
        }
        this.bannerT = 0;
        this.sfx('fanfare');
        await this.wait(3.4);
        this.game.goTo('ending', {}, { duration: 1.0 });
    }

    // ----------------------------------------------------------- drawing

    draw(ctx) {
        this.drawBackground(ctx, 'workbenchBg');
        const left = rebootLeft(this.p);
        const solved = this.p.ecology.solved;

        // Mood glow behind Bio-Bot
        const glow = left > 0 ? '80, 90, 110' : this.mood === 'sad' ? '255, 70, 70' : this.mood === 'happy' ? '90, 255, 140' : '0, 220, 255';
        const g = ctx.createRadialGradient(BOT.x + BOT.w / 2, BOT.y + 170, 10, BOT.x + BOT.w / 2, BOT.y + 170, 200);
        g.addColorStop(0, `rgba(${glow}, ${0.22 + 0.06 * Math.sin(this.t * 2)})`);
        g.addColorStop(1, `rgba(${glow}, 0)`);
        ctx.fillStyle = g;
        ctx.fillRect(BOT.x - 120, BOT.y - 40, BOT.w + 240, 440);

        drawBioBot(ctx, this.t, BOT.x, BOT.y, BOT.w, { mood: this.mood, rebooting: left > 0, shadow: false, bob: 2 });
        this.drawEgg(ctx, solved);

        if (this.dark > 0.01) {
            // Lights out, with a little light left on the pot.
            const d = ctx.createRadialGradient(EGG.x, EGG.y, 30, EGG.x, EGG.y, 520);
            d.addColorStop(0, `rgba(0, 0, 15, ${this.dark * 0.35})`);
            d.addColorStop(1, `rgba(0, 0, 15, ${this.dark})`);
            ctx.fillStyle = d;
            ctx.fillRect(0, 0, W, H);
        }
        if (this.bloom > 0) this.drawBloom(ctx);
        if (left > 0) drawRebootRing(ctx, BOT.x + BOT.w / 2, BOT.y - 50, left, BIOBOT_REBOOT_MS / 1000, this.t);
    }

    drawEgg(ctx, solved) {
        if (this.germ || solved) {
            const t = this.germ ? this.germ.t : 99;
            const frame = Math.min(GERM_FRAMES - 1, Math.floor(t / GERM_STEP));
            const size = (120 + 25) * 1.1;
            assets.drawFrame(ctx, 'eggGrow', frame, GERM_FRAMES, EGG.x + 1 - size / 2, EGG.y + 15 - size / 2, size, size);
            return;
        }
        const img = assets.img('egg');
        if (!img) return;
        const h = 120;
        const w = (img.width / img.height) * h;
        const wobble = Math.sin(this.t * 1.6) * 0.02 + (this.eggShake > 0 ? Math.sin(this.t * 40) * 0.08 * this.eggShake : 0);
        ctx.save();
        ctx.translate(EGG.x, EGG.y + h / 2);
        ctx.rotate(wobble);
        ctx.drawImage(img, -w / 2, -h, w, h);
        ctx.restore();
    }

    drawBloom(ctx) {
        const img = assets.img('holobloom');
        const k = ease.outCubic(this.bloom);
        // Light cone from the pot
        ctx.save();
        ctx.globalAlpha = k * 0.5;
        const cone = ctx.createLinearGradient(0, EGG.y - 260, 0, EGG.y);
        cone.addColorStop(0, 'rgba(0, 255, 230, 0)');
        cone.addColorStop(1, 'rgba(0, 255, 230, 0.45)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(EGG.x - 30, EGG.y - 20);
        ctx.lineTo(EGG.x + 30, EGG.y - 20);
        ctx.lineTo(EGG.x + 110, EGG.y - 280);
        ctx.lineTo(EGG.x - 110, EGG.y - 280);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        if (!img) return;
        const h = 190 * (0.8 + 0.2 * k);
        const w = (img.width / img.height) * h;
        const x = EGG.x - w / 2;
        const y = EGG.y - 70 - h + Math.sin(this.t * 1.5) * 5;
        ctx.save();
        ctx.globalAlpha = k * (0.82 + 0.1 * Math.sin(this.t * 11));
        ctx.shadowColor = COLOR.cyan;
        ctx.shadowBlur = 24;
        ctx.drawImage(img, x, y, w, h);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = k * 0.12;
        ctx.fillStyle = COLOR.cyan;
        for (let sy = y + ((this.t * 40) % 5); sy < y + h; sy += 5) ctx.fillRect(x, sy, w, 1.5);
        ctx.restore();
    }

    drawOverlay(ctx) {
        const eco = this.p.ecology;
        if (!eco.solved && eco.infoRead) this.drawStatus(ctx);
        if (this.checklist.length) this.drawChecklist(ctx);
        if (this.barAlpha > 0.01) this.drawBar(ctx);
        if (this.bannerT >= 0) ui.banner(ctx, 'LEVEL 2 COMPLETE!', this.bannerT, COLOR.success);
        super.drawOverlay(ctx);
    }

    drawStatus(ctx) {
        const eco = this.p.ecology;
        const x = W - 250;
        const y = 18;
        ctx.save();
        ui.roundRect(ctx, x, y, 230, 76, 10);
        ctx.fillStyle = 'rgba(5, 12, 24, 0.78)';
        ctx.fill();
        ctx.strokeStyle = eco.mistakes ? 'rgba(255, 90, 90, 0.7)' : 'rgba(0, 255, 255, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ui.text(ctx, 'BIO-BOT ERRORS', x + 18, y + 26, { font: `bold 13px ${FONT.mono}`, color: COLOR.cyan });
        for (let i = 0; i < 2; i++) {
            const on = i < eco.mistakes;
            ctx.beginPath();
            ctx.arc(x + 30 + i * 34, y + 52, 10, 0, Math.PI * 2);
            ctx.fillStyle = on ? COLOR.danger : 'rgba(255, 255, 255, 0.12)';
            ctx.shadowColor = COLOR.danger;
            ctx.shadowBlur = on ? 10 : 0;
            ctx.fill();
            ctx.shadowBlur = 0;
        }
        ui.text(ctx, eco.mistakes >= 2 ? 'REBOOTING' : '2 = reboot', x + 100, y + 57, { font: `14px ${FONT.mono}`, color: COLOR.muted });
        ctx.restore();
    }

    drawChecklist(ctx) {
        const x = 60;
        const y = 150;
        ctx.save();
        ui.panel(ctx, x, y, 380, 54 + this.checklist.length * 44, { border: COLOR.success, glow: 10 });
        ui.text(ctx, 'EXECUTING...', x + 22, y + 34, { font: `bold 17px ${FONT.mono}`, color: COLOR.success });
        this.checklist.forEach((c, i) => {
            const a = clamp(c.t / 0.25, 0, 1);
            ctx.globalAlpha = a;
            ui.text(ctx, `✓ ${c.text}`, x + 22 + (1 - a) * 20, y + 76 + i * 44, { font: `bold 18px ${FONT.mono}`, color: '#E0FFE8' });
        });
        ctx.restore();
    }

    drawBar(ctx) {
        const bw = 300;
        const gap = 26;
        const bh = 62;
        const total = BUTTONS.length * bw + (BUTTONS.length - 1) * gap;
        const y = H - 110 + (1 - this.barAlpha) * 20;
        const left = rebootLeft(this.p);
        this.hits = [];
        ctx.save();
        ctx.globalAlpha = this.barAlpha;
        BUTTONS.forEach((b, i) => {
            const x = W / 2 - total / 2 + i * (bw + gap);
            const focused = i === this.focus;
            const disabled = b.id === 'write' && left > 0;
            ui.roundRect(ctx, x, y, bw, bh, 12);
            ctx.fillStyle = focused ? 'rgba(0, 70, 80, 0.92)' : 'rgba(5, 15, 25, 0.85)';
            ctx.fill();
            ctx.strokeStyle = disabled ? '#556' : focused ? COLOR.cyan : 'rgba(0, 200, 200, 0.6)';
            ctx.lineWidth = focused ? 3 : 2;
            ctx.shadowColor = COLOR.cyan;
            ctx.shadowBlur = focused && !disabled ? 12 + Math.sin(this.t * 5) * 4 : 0;
            ctx.stroke();
            ctx.shadowBlur = 0;
            const label = disabled ? `Rebooting ${formatTime(left)}` : b.label;
            ui.text(ctx, label, x + bw / 2, y + bh / 2 + 1, {
                font: `bold 20px ${FONT.mono}`,
                color: disabled ? '#778' : focused ? '#FFFFFF' : COLOR.cyan,
                align: 'center',
                baseline: 'middle',
            });
            this.hits.push({ i, x, y, w: bw, h: bh });
        });
        ui.text(ctx, 'A/D choose  ·  E select', W / 2, y + bh + 26, { font: `15px ${FONT.mono}`, color: COLOR.muted, align: 'center' });
        ctx.restore();
    }
}
