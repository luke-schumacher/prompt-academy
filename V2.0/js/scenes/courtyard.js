// Level 1: the Academy courtyard. Wake GARY by tuning his three chips and
// installing them in the right order: a mind first, then language, then
// personality.
import { WorldScene } from './scene.js';
import { Resonance, CHIPS } from './resonance.js';
import { W, COLOR, FONT } from '../config.js';
import * as assets from '../engine/assets.js';
import { World, overlaps } from '../engine/world.js';
import * as ui from '../engine/ui.js';
import { shuffle, clamp, ease, rand } from '../engine/fx.js';
import { analytics } from '../engine/analytics.js';

const WALLS = [
    { x: 0, y: 0, w: 1536, h: 57 }, // wall_top
    { x: 0, y: 114, w: 205, h: 284 }, // wall_left_top
    { x: 0, y: 398, w: 128, h: 626 }, // wall_left_main
    { x: 1361, y: 114, w: 175, h: 284 }, // wall_right_top
    { x: 1428, y: 398, w: 108, h: 626 }, // wall_right_main
    { x: 0, y: 990, w: 1536, h: 34 }, // wall_bottom
    { x: 167, y: 151, w: 333, h: 338 }, // building_left
    { x: 519, y: 87, w: 499, h: 384 }, // building_center
    { x: 1037, y: 151, w: 333, h: 338 }, // building_right
    { x: 190, y: 280, w: 180, h: 160 }, // tree_top_1
    { x: 380, y: 250, w: 180, h: 160 }, // tree_top_2
    { x: 678, y: 240, w: 180, h: 160 }, // tree_top_3
    { x: 960, y: 250, w: 180, h: 160 }, // tree_top_4
    { x: 1165, y: 280, w: 180, h: 160 }, // tree_top_5
    { x: 90, y: 340, w: 180, h: 160 }, // tree_left_1
    { x: 50, y: 520, w: 180, h: 160 }, // tree_left_2
    { x: 90, y: 700, w: 180, h: 160 }, // tree_left_3
    { x: 1185, y: 340, w: 180, h: 160 }, // tree_right_1
    { x: 1185, y: 640, w: 180, h: 160 }, // tree_right_3
    { x: 295, y: 780, w: 180, h: 160 }, // tree_bottom_1
    { x: 1060, y: 780, w: 180, h: 160 }, // tree_bottom_3
];

const CHIP_IDS = ['brain', 'language', 'personality'];
const CHIP_POS = { brain: { x: 360, y: 560 }, language: { x: 760, y: 710 }, personality: { x: 1110, y: 560 } };
const GARY = { x: 1380, y: 450, w: 91, h: 117 };
const BIODOME_DOOR = { x: 730, y: 430, w: 80, h: 80 };
const DOOR_CENTER = { x: 770, y: 462 };

// GARY sprite sheets: [image key, frame count, fps]
const GARY_ANIM = {
    off: ['garyOff', 1, 1],
    wake: ['garyWake', 4, 5],
    stand: ['garyStand', 5, 6],
    idle: ['garyIdle', 3, 3],
};

export class CourtyardScene extends WorldScene {
    static assets = ['courtyardBg', 'finn', 'ratioR', 'ratioL', 'garyOff', 'garyWake', 'garyStand', 'garyIdle', 'chipBrain', 'chipLanguage', 'chipPersonality'];

    get stage() { return 1; }

    enter() {
        const cy = this.p.courtyard;
        const fromBiodome = this.params.from === 'biodome';
        const player = fromBiodome ? { x: 740, y: 500, face: 0 } : { x: 768, y: 874 };
        this.world = new World({
            walls: WALLS,
            player,
            ratio: { x: player.x - 50, y: player.y + 10, following: true },
            interactables: [
                {
                    id: 'gary',
                    name: 'GARY',
                    ...GARY,
                    near: (p) => overlaps(p, GARY, 22),
                    markerY: 428,
                    prompt: () => (cy.garyFixed ? 'to talk to GARY' : 'to check on GARY'),
                    priority: 1,
                },
                ...CHIP_IDS.map((id) => {
                    const c = CHIP_POS[id];
                    const rect = { x: c.x - 26, y: c.y - 26, w: 52, h: 52 };
                    return {
                        id: `chip:${id}`,
                        name: CHIPS[id].name,
                        ...rect,
                        near: (p) => overlaps(p, rect, 12),
                        enabled: () => cy.questActive && !cy.inventory[id],
                        prompt: `to tune the ${CHIPS[id].name}`,
                        priority: 2,
                    };
                }),
                {
                    id: 'door',
                    name: 'Bio-Dome Entrance',
                    ...BIODOME_DOOR,
                    markerY: 398,
                    prompt: () => (cy.complete ? 'to enter the Bio-Dome' : 'to try the door'),
                },
                {
                    id: 'ratio',
                    name: 'Ratio',
                    rect: () => this.world.ratioRect(),
                    near: () => this.world.nearRatio(70),
                    prompt: 'to talk to Ratio',
                    priority: -1,
                },
            ],
        });

        this.gary = { state: cy.garyFixed ? 'idle' : 'off', t: 0 };
        this.installed = new Set(cy.garyFixed ? CHIP_IDS : []);
        this.flying = []; // chips flying into the inventory / into GARY
        this.chipPop = CHIP_IDS.reduce((o, id) => ((o[id] = cy.questActive ? 1 : 0), o), {});
        this.bannerT = -1;
        this.arrowT = cy.complete ? 99 : -1;
        this.sparkT = 2;

        if (!cy.introDone) {
            this.run(async () => {
                await this.wait(0.6);
                await this.sayAI('courtyard_enter');
                cy.introDone = true;
                this.game.save();
            });
        }
    }

    objective() {
        const cy = this.p.courtyard;
        const n = CHIP_IDS.filter((id) => cy.inventory[id]).length;
        if (cy.complete) return { text: 'Enter the Bio-Dome', tip: 'The big building in the middle.' };
        if (!cy.questActive) return { text: 'Check on GARY, the broken robot', tip: 'He is slumped by the east wall.' };
        if (n < 3) return { text: `Find GARY's chips (${n}/3)`, tip: 'Look for glowing chips around the courtyard.' };
        return { text: 'Bring the chips back to GARY' };
    }

    // ------------------------------------------------------------ update

    update(dt) {
        super.update(dt);
        const g = this.gary;
        g.t += dt;
        const [, frames, fps] = GARY_ANIM[g.state];
        if (g.state === 'wake' && g.t >= frames / fps) this.setGary('stand');
        else if (g.state === 'stand' && g.t >= frames / fps) this.setGary('idle');

        for (const id of CHIP_IDS) {
            if (this.p.courtyard.questActive) this.chipPop[id] = Math.min(1, this.chipPop[id] + dt * 2.2);
        }
        this.flying.forEach((f) => (f.t += dt));
        this.flying = this.flying.filter((f) => f.t < f.dur);
        if (this.bannerT >= 0) this.bannerT += dt;
        if (this.arrowT >= 0) this.arrowT += dt;

        // A broken GARY sputters now and then.
        if (!this.p.courtyard.garyFixed && g.state === 'off') {
            this.sparkT -= dt;
            if (this.sparkT <= 0) {
                this.sparkT = rand(1.8, 3.6);
                this.game.fx.burst(GARY.x + rand(30, 65), GARY.y + rand(20, 50), {
                    count: 6,
                    colors: ['#FFE066', '#FFFFFF', '#66CCFF'],
                    speed: [40, 120],
                    life: [0.2, 0.45],
                    shape: 'spark',
                    size: [2, 3],
                    gravity: 200,
                });
            }
        }
    }

    setGary(state) {
        this.gary.state = state;
        this.gary.t = 0;
    }

    // ------------------------------------------------------- interactions

    async interact(id) {
        if (id === 'gary') return this.talkToGary();
        if (id === 'door') return this.useDoor();
        if (id === 'ratio') return this.talkToRatio();
        if (id.startsWith('chip:')) return this.tuneChip(id.slice(5));
    }

    async talkToRatio() {
        const cy = this.p.courtyard;
        const missing = CHIP_IDS.filter((id) => !cy.inventory[id]).map((id) => `the ${CHIPS[id].name}`);
        if (cy.complete) await this.say('Ratio', 'The Bio-Dome is the big building in the middle. Up the steps, friend.');
        else if (!cy.questActive) await this.say('Ratio', 'That heap of bolts by the east wall is GARY. Go take a look.');
        else if (missing.length) await this.say('Ratio', `We still need ${missing.join(' and ')}. They glow, so keep your eyes open.`);
        else await this.say('Ratio', 'You have all three chips. Take them to GARY. And think about what a robot needs first.');
    }

    async useDoor() {
        const cy = this.p.courtyard;
        if (!cy.complete) {
            this.sfx('error');
            await this.say('Door', '*Locked. A little screen blinks: GROUNDSKEEPER AUTHORISATION REQUIRED.*');
            return;
        }
        const next = this.p.ecology.introDone ? 'biodome' : 'biodomeIntro';
        this.game.goTo(next, {}, { type: 'iris', duration: 0.8, focus: DOOR_CENTER });
    }

    async tuneChip(id) {
        const cy = this.p.courtyard;
        analytics.log('chip_attempt', { chip: id });
        const ok = await this.openModal(new Resonance(this.game, id));
        if (!ok) return;
        cy.inventory[id] = true;
        this.game.save();
        analytics.log('chip_collected', { chip: id, mistakes: this.p.stats.chipMistakes });
        this.sfx('pickup');
        const from = CHIP_POS[id];
        this.flying.push({ id, from, to: this.slotPos(id), t: 0, dur: 0.7 });
        this.game.fx.burst(from.x, from.y, { count: 18, colors: [CHIPS[id].color, '#FFFFFF'], speed: [80, 220], life: [0.4, 0.8], shape: 'spark' });
        await this.wait(0.5);
        const missing = CHIP_IDS.filter((c) => !cy.inventory[c]).map((c) => CHIPS[c].name);
        await this.sayAI('chip_found', { item: CHIPS[id].name, partsLeft: missing.length, missing });
    }

    async talkToGary() {
        const cy = this.p.courtyard;
        if (cy.garyFixed) {
            await this.sayAI('gary_chat');
            return;
        }
        const have = CHIP_IDS.filter((id) => cy.inventory[id]).length;
        if (!cy.questActive) {
            this.sfx('zap');
            this.game.shake(3, 0.25);
            await this.say('GARY', '*bzzt*... CHIPS... MISSING... *krrk*');
            cy.questActive = true;
            this.game.save();
            analytics.log('quest_started');
            this.sfx('chime', { pitch: 988 });
            for (const id of CHIP_IDS) {
                const c = CHIP_POS[id];
                this.game.fx.burst(c.x, c.y, { count: 14, colors: [CHIPS[id].color, '#FFFFFF'], speed: [60, 160], life: [0.5, 0.9] });
            }
            await this.sayAI('gary_need_parts');
            return;
        }
        if (have < 3) {
            await this.sayAI('gary_need_parts');
            return;
        }
        await this.assembleGary();
    }

    async assembleGary() {
        const stats = this.p.stats;
        this.installed = new Set();

        // Step 0: GARY asks who you are.
        for (;;) {
            const opts = shuffle([
                { text: 'I want to help you come back to life.', ok: true },
                { text: 'I want to pass to the next level.', ok: false },
            ]);
            const c = await this.choose('GARY', '*whirr...* Identity not found... State purpose...', opts.map((o) => o.text));
            if (opts[c].ok) break;
            stats.garyErrors += 1;
            this.zapError();
            await this.say('GARY', 'Threat detected. Defensive protocols active. *BZZT*');
        }

        // Steps 1-3: install the chips in the right order.
        await this.installStep(
            'To build GARY into life, what is most needed? Put in the first component.',
            ['brain', 'language', 'personality'],
            'brain',
            {
                language: 'Language without a mind??? GARY must first exist before it can talk.',
                personality: 'Feeling without thinking is chaos! GARY must first exist before it can feel.',
            },
            'SEQUENCE ERROR.',
        );
        await this.say('GARY', 'I compute, therefore I am... Acknowledged.');

        await this.installStep(
            'A mind is formed. What comes next? Present the second module.',
            ['language', 'personality'],
            'language',
            {
                personality: 'Emotion before logic invites overload. A thinking mind needs the structure of reason before it can process emotion.',
            },
            'SEQUENCE ERROR.',
        );
        await this.say('GARY', 'Language online. My thoughts have structure.');

        await this.installStep('Present the final module.', ['personality'], 'personality', {}, '');

        // Wake-up!
        this.sfx('boot');
        this.setGary('wake');
        this.game.shake(4, 0.5);
        this.game.fx.burst(GARY.x + 45, GARY.y + 60, { count: 40, colors: ['#FFB347', '#FFFFFF', COLOR.cyan], speed: [80, 260], life: [0.6, 1.2], shape: 'spark' });
        await this.wait(2.0);

        const cy = this.p.courtyard;
        cy.garyFixed = true;
        cy.complete = true;
        this.game.save();
        await this.say('GARY', 'I... understand. Thank you, friend. The Academy grounds are yours to explore. I shall be here if you need assistance.');

        this.bannerT = 0;
        this.sfx('fanfare');
        analytics.log('level_complete', { level: 1, chipMistakes: stats.chipMistakes, garyErrors: stats.garyErrors, playTime: Math.round(this.p.playTime) });
        await this.wait(1.2);
        this.sfx('door');
        await this.say('Ratio', 'Hear that click? The Bio-Dome door is open. Follow the arrow, friend.');
        this.arrowT = 0;
    }

    async installStep(question, ids, correct, wrongLines, errorPrefix) {
        const stats = this.p.stats;
        for (;;) {
            const order = shuffle(ids);
            const c = await this.choose('Ratio', question, order.map((id) => CHIPS[id].name));
            const pickId = order[c];
            this.flyToGary(pickId);
            await this.wait(0.55);
            if (pickId === correct) {
                this.installed.add(pickId);
                this.sfx('success');
                this.game.fx.burst(GARY.x + 45, GARY.y + 50, { count: 20, colors: [CHIPS[pickId].color, '#FFFFFF'], speed: [60, 180], life: [0.4, 0.8], shape: 'spark' });
                return;
            }
            stats.garyErrors += 1;
            analytics.log('gary_wrong_order', { step: correct, picked: pickId });
            this.zapError();
            const line = wrongLines[pickId];
            if (correct === 'brain') {
                // GARY glitches, Ratio explains.
                await this.say('GARY', errorPrefix);
                await this.say('Ratio', line);
            } else {
                await this.say('GARY', `${errorPrefix} ${line}`);
            }
        }
    }

    zapError() {
        this.sfx('zap');
        this.game.shake(6, 0.35);
        this.game.fx.burst(GARY.x + 45, GARY.y + 40, { count: 22, colors: ['#FF5555', '#FFE066', '#FFFFFF'], speed: [100, 280], life: [0.3, 0.6], shape: 'spark', gravity: 300 });
    }

    flyToGary(id) {
        this.sfx('confirm');
        this.flying.push({ id, from: this.slotPos(id), to: { x: GARY.x + 45, y: GARY.y + 50 }, t: 0, dur: 0.5, into: true });
    }

    // ----------------------------------------------------------- drawing

    slotPos(id) {
        const i = CHIP_IDS.indexOf(id);
        return { x: W - 196 + i * 62, y: 80 };
    }

    draw(ctx) {
        this.drawBackground(ctx, 'courtyardBg');
        const cy = this.p.courtyard;

        if (cy.complete) this.drawDoorShimmer(ctx);

        const extras = [{ y: GARY.y + 114, draw: () => this.drawGary(ctx) }];
        for (const id of CHIP_IDS) {
            if (!cy.questActive || cy.inventory[id]) continue;
            const c = CHIP_POS[id];
            extras.push({ y: c.y + 20, draw: () => this.drawChip(ctx, id) });
        }
        this.world.drawActors(ctx, extras);

        if (this.arrowT >= 0) this.drawDoorArrow(ctx);
    }

    drawGary(ctx) {
        const g = this.gary;
        const [key, frames, fps] = GARY_ANIM[g.state];
        const frame = g.state === 'idle' ? Math.floor(g.t * fps) % frames : Math.min(frames - 1, Math.floor(g.t * fps));
        ctx.save();
        // Installed chips light GARY up a little more each time.
        if (g.state === 'off' && this.installed.size) {
            ctx.shadowColor = '#FFB347';
            ctx.shadowBlur = 10 + this.installed.size * 8 + Math.sin(this.t * 6) * 4;
        }
        if (g.state === 'idle') assets.drawFrame(ctx, key, frame, frames, 1386.5, 455.4, 74.2, 103.8);
        else assets.drawFrame(ctx, key, frame, frames, GARY.x, GARY.y, 91, 117);
        ctx.restore();
    }

    drawChip(ctx, id) {
        const c = CHIP_POS[id];
        const chip = CHIPS[id];
        const pop = ease.outBack(clamp(this.chipPop[id], 0, 1));
        if (pop <= 0) return;
        const bob = Math.sin(this.t * 2.5 + c.x) * 5;
        const size = 52 * pop;
        // Glow puddle on the floor
        ctx.save();
        const g = ctx.createRadialGradient(c.x, c.y + 22, 2, c.x, c.y + 22, 40);
        g.addColorStop(0, hexA(chip.color, 0.45));
        g.addColorStop(1, hexA(chip.color, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y + 22, 40, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowColor = chip.color;
        ctx.shadowBlur = 16 + Math.sin(this.t * 4 + c.x) * 6;
        assets.draw(ctx, chip.image, c.x - size / 2, c.y - size / 2 + bob - 6, size, size);
        ctx.restore();
    }

    drawDoorShimmer(ctx) {
        const pulse = 0.5 + 0.5 * Math.sin(this.t * 2.4);
        ctx.save();
        const g = ctx.createRadialGradient(DOOR_CENTER.x, DOOR_CENTER.y, 4, DOOR_CENTER.x, DOOR_CENTER.y, 70);
        g.addColorStop(0, `rgba(120, 255, 255, ${0.28 + pulse * 0.2})`);
        g.addColorStop(1, 'rgba(120, 255, 255, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(DOOR_CENTER.x - 80, DOOR_CENTER.y - 80, 160, 160);
        ctx.restore();
    }

    drawDoorArrow(ctx) {
        // Flashes for ~10 seconds after GARY is fixed, then stays as a soft hint.
        const period = 1.4;
        const cycles = 7;
        const t = this.arrowT;
        let alpha;
        if (t < period * cycles) alpha = (t % period) < period * 0.6 ? 1 : 0.15;
        else alpha = 0.35 + 0.15 * Math.sin(this.t * 2);
        const bob = Math.sin(this.t * 5) * 7;
        ctx.save();
        ctx.globalAlpha = alpha;
        ui.arrow(ctx, DOOR_CENTER.x, 372 + bob, ui.DIR_ANGLE.down, { scale: 2, color: 'rgba(255, 200, 60, 0.95)', glow: 16 });
        ctx.restore();
    }

    drawOverlay(ctx) {
        const cy = this.p.courtyard;
        if (cy.questActive && !cy.complete && !this.modal) this.drawInventory(ctx);
        this.drawFlying(ctx);
        if (this.bannerT >= 0) ui.banner(ctx, 'LEVEL 1 COMPLETE!', this.bannerT);
        super.drawOverlay(ctx);
    }

    drawInventory(ctx) {
        const cy = this.p.courtyard;
        const x = W - 236;
        const y = 18;
        ctx.save();
        ui.roundRect(ctx, x, y, 216, 100, 10);
        ctx.fillStyle = 'rgba(5, 12, 24, 0.78)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ui.text(ctx, 'CHIPS', x + 18, y + 26, { font: `bold 13px ${FONT.mono}`, color: COLOR.cyan });
        for (const id of CHIP_IDS) {
            const p = this.slotPos(id);
            const have = cy.inventory[id] && !this.flying.some((f) => f.id === id && !f.into);
            const used = this.installed.has(id) || this.flying.some((f) => f.id === id && f.into);
            ui.roundRect(ctx, p.x - 25, p.y - 25, 50, 50, 8);
            ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
            ctx.fill();
            ctx.strokeStyle = have && !used ? CHIPS[id].color : 'rgba(120, 130, 140, 0.5)';
            ctx.lineWidth = 2;
            ctx.stroke();
            if (have && !used) {
                ctx.save();
                ctx.shadowColor = CHIPS[id].color;
                ctx.shadowBlur = 10;
                assets.draw(ctx, CHIPS[id].image, p.x - 20, p.y - 20, 40, 40);
                ctx.restore();
            } else if (used) {
                ui.text(ctx, '✓', p.x, p.y + 2, { font: `bold 22px ${FONT.mono}`, color: COLOR.success, align: 'center', baseline: 'middle' });
            } else {
                ui.text(ctx, '?', p.x, p.y + 2, { font: `bold 20px ${FONT.mono}`, color: '#556', align: 'center', baseline: 'middle' });
            }
        }
        ctx.restore();
    }

    drawFlying(ctx) {
        for (const f of this.flying) {
            const k = ease.inOutCubic(clamp(f.t / f.dur, 0, 1));
            const x = f.from.x + (f.to.x - f.from.x) * k;
            const y = f.from.y + (f.to.y - f.from.y) * k - Math.sin(k * Math.PI) * 80;
            const s = f.into ? 40 * (1 - k * 0.6) : 52 - k * 12;
            ctx.save();
            ctx.shadowColor = CHIPS[f.id].color;
            ctx.shadowBlur = 20;
            assets.draw(ctx, CHIPS[f.id].image, x - s / 2, y - s / 2, s, s);
            ctx.restore();
        }
    }
}

function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
