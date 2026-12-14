// End screen: a little report card, the main lesson, the survey and Replay.
import { Scene } from './scene.js';
import { W, FONT, COLOR } from '../config.js';
import { panel, text } from '../engine/ui.js';
import { ease, clamp, rand } from '../engine/fx.js';
import { analytics } from '../engine/analytics.js';

function rank(mistakes) {
    if (mistakes <= 2) return { title: 'PROMPT MASTER', color: COLOR.gold };
    if (mistakes <= 7) return { title: 'PROMPT ADEPT', color: COLOR.cyan };
    return { title: 'PROMPT APPRENTICE', color: '#7CFC9A' };
}

function formatPlayTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}m ${String(s).padStart(2, '0')}s`;
}

export class EndingScene extends Scene {
    static assets = ['endBg'];

    get saveable() { return true; }
    get header() { return 'AI ACADEMY'; }
    get music() { return 'ecology'; }

    enter() {
        const st = this.p.stats;
        this.rows = [
            ['Time played', formatPlayTime(this.p.playTime)],
            ['Door attempts', String(st.doorAttempts)],
            ['Chip slip-ups', String(st.chipMistakes)],
            ['GARY wiring errors', String(st.garyErrors)],
            ['Bio-Bot mistakes', String(st.bioMistakes)],
        ];
        // The first door attempt is free: you need one try to learn how it works.
        const mistakes = Math.max(0, st.doorAttempts - 1) + st.chipMistakes + st.garyErrors + st.bioMistakes;
        this.rank = rank(mistakes);
        this.embers = Array.from({ length: 40 }, () => this.ember(true));

        this.ui = document.getElementById('ending-ui');
        this.replay = document.getElementById('btn-replay');
        this.onReplay = () => {
            analytics.log('replay');
            this.game.resetToTitle();
        };
        if (this.ui) this.ui.hidden = false;
        this.replay?.addEventListener('click', this.onReplay);

        if (!this.p.ecology.endLogged) {
            this.p.ecology.endLogged = true;
            this.game.save();
            analytics.log('game_complete', { ...st, playTime: Math.round(this.p.playTime), rank: this.rank.title });
        }
        this.game.audio.sfx('fanfare');
    }

    exit() {
        if (this.ui) this.ui.hidden = true;
        this.replay?.removeEventListener('click', this.onReplay);
    }

    ember(anywhere = false) {
        return { x: rand(560, 980), y: anywhere ? rand(400, 1000) : rand(880, 960), vy: rand(-50, -20), r: rand(1.5, 3.5), s: rand(0, 6), life: rand(3, 7) };
    }

    onAction(action) {
        if (action === 'interact' && this.t > 1) this.replay?.focus();
    }

    update(dt) {
        super.update(dt);
        this.embers = this.embers.map((e) => {
            e.y += e.vy * dt;
            e.s += dt;
            e.life -= dt;
            return e.life <= 0 ? this.ember() : e;
        });
    }

    draw(ctx) {
        this.drawBackground(ctx, 'endBg');
        ctx.save();
        for (const e of this.embers) {
            ctx.fillStyle = `rgba(255, ${170 + Math.floor(40 * Math.sin(e.s))}, 60, ${clamp(e.life / 2, 0, 0.8)})`;
            ctx.beginPath();
            ctx.arc(e.x + Math.sin(e.s * 1.5) * 10, e.y, e.r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        const inT = ease.outBack(clamp(this.t / 0.8, 0, 1));
        ctx.save();
        ctx.globalAlpha = clamp(this.t / 0.5, 0, 1);
        ctx.translate(W / 2, 150);
        ctx.scale(inT, inT);
        text(ctx, 'GAME COMPLETE', 0, 0, { font: `64px ${FONT.pixel}`, color: COLOR.cyan, align: 'center', baseline: 'middle', glow: 20 + Math.sin(this.t * 3) * 8 });
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = clamp((this.t - 0.6) / 0.5, 0, 1);
        text(ctx, 'You taught three machines how to listen.', W / 2, 225, { font: `bold 22px ${FONT.mono}`, color: '#FFFFFF', align: 'center', shadow: true });
        ctx.restore();

        this.drawReport(ctx);
        this.drawLesson(ctx);
    }

    drawReport(ctx) {
        const a = clamp((this.t - 1.0) / 0.5, 0, 1);
        if (a <= 0) return;
        const x = 50;
        const y = 300;
        const w = 420;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate((1 - ease.outCubic(a)) * -60, 0);
        panel(ctx, x, y, w, 410);
        text(ctx, 'REPORT CARD', x + w / 2, y + 44, { font: `20px ${FONT.pixel}`, color: COLOR.cyan, align: 'center', glow: 8 });
        this.rows.forEach(([label, value], i) => {
            const ry = y + 100 + i * 44;
            const show = clamp((this.t - 1.3 - i * 0.18) / 0.3, 0, 1);
            ctx.globalAlpha = a * show;
            text(ctx, label, x + 30, ry, { font: `19px ${FONT.mono}`, color: '#CFE8F0' });
            text(ctx, value, x + w - 30, ry, { font: `bold 20px ${FONT.mono}`, color: '#FFFFFF', align: 'right' });
        });
        const rs = clamp((this.t - 2.4) / 0.4, 0, 1);
        ctx.globalAlpha = a * rs;
        text(ctx, 'RANK', x + w / 2, y + 334, { font: `bold 14px ${FONT.mono}`, color: COLOR.muted, align: 'center' });
        ctx.save();
        ctx.translate(x + w / 2, y + 372);
        const pop = 1 + (1 - ease.outBack(rs)) * 0.6;
        ctx.scale(pop, pop);
        text(ctx, this.rank.title, 0, 0, { font: `22px ${FONT.pixel}`, color: this.rank.color, align: 'center', glow: 14 });
        ctx.restore();
        ctx.restore();
    }

    drawLesson(ctx) {
        const a = clamp((this.t - 1.6) / 0.5, 0, 1);
        if (a <= 0) return;
        const w = 420;
        const x = W - 50 - w;
        const y = 300;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate((1 - ease.outCubic(a)) * 60, 0);
        panel(ctx, x, y, w, 410, { border: COLOR.gold });
        text(ctx, 'WHAT YOU LEARNED', x + w / 2, y + 44, { font: `18px ${FONT.pixel}`, color: COLOR.gold, align: 'center', glow: 8 });
        const lines = [
            ['A system prompt tells an AI:', '#FFFFFF'],
            ['  WHO it is', COLOR.cyan],
            ['  WHAT is true', COLOR.cyan],
            ['  WHAT to do', COLOR.cyan],
            ['', ''],
            ['Order matters: think first,', '#FFFFFF'],
            ['then talk, then feel.', '#FFFFFF'],
            ['', ''],
            ['Core rules beat instructions:', '#FFFFFF'],
            ['"I CANNOT HARM PLANTS."', '#7CFC9A'],
        ];
        lines.forEach(([l, color], i) => {
            if (l) text(ctx, l, x + 30, y + 96 + i * 29, { font: `bold 18px ${FONT.mono}`, color });
        });
        ctx.restore();
    }
}
