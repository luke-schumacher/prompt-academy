// Dialogue box with a promise-based API so story scripts read top to bottom:
//
//   await dialogue.say('Ratio', 'Hello.');
//   const i = await dialogue.choose('Ratio', 'Sync?', ['Yes', 'No']);
//   await dialogue.sayAI('ratio_synced');
//
// Lines type out with punctuation pauses and soft blips; the box slides in,
// stays open between consecutive lines and slides out when the script ends.
import { W, H, FONT, COLOR } from '../config.js';
import * as assets from './assets.js';
import { panel, wrap, text, roundRect } from './ui.js';
import { ease, approach, clamp } from './fx.js';
import { aiLine, eventSpeaker } from './ai.js';

/** Rejection reason for dialogue/timers cut short by a scene change. */
export class Cancelled extends Error {
    constructor() {
        super('cancelled');
        this.name = 'Cancelled';
    }
}

export const SPEAKERS = {
    Ratio: { color: '#7DF9FF', portrait: 'ratioR', pitch: 520 },
    GARY: { color: '#FFB347', portrait: 'garyIdle', frames: 3, crop: [30, 0, 246, 246], pitch: 200 },
    'Bio-Bot': { color: '#7CFC9A', portrait: 'bioHead', pitch: 720 },
    Door: { color: '#C9A0FF', pitch: 130 },
    'Terra-Vault': { color: '#00FFFF', pitch: 900 },
    Tutorial: { color: '#FFD700', pitch: 600 },
};

const TYPE_SPEED = 50; // characters per second
const BOX_X = 60;
const BOX_W = W - 120;
const BOTTOM = 22;
const LINE_H = 32;
const ROW_H = 40;
const TEXT_FONT = `bold 23px ${FONT.mono}`;

export class Dialogue {
    constructor(game) {
        this.game = game;
        this.line = null; // the active line
        this.last = null; // kept for drawing while the box closes
        this.shown = 0;
        this.pause = 0;
        this.selected = 0;
        this.open = 0;
        this.optionsT = 0;
        this.highlightY = null;
        this.layout = null;
        this.t = 0;
    }

    get active() {
        return !!this.line;
    }

    get visible() {
        return this.open > 0.01;
    }

    get typing() {
        const l = this.line;
        return !!l && !l.thinking && this.shown < l.text.length;
    }

    say(speaker, str, opts = {}) {
        return this.start({ speaker, text: str, options: [], ...opts }).then(() => undefined);
    }

    /** Resolves with the index of the chosen option. */
    choose(speaker, str, options, opts = {}) {
        const normalized = options.map((o) => (typeof o === 'string' ? { text: o } : o));
        return this.start({ speaker, text: str, options: normalized, ...opts });
    }

    /** Show "thinking" dots, fetch an AI (or fallback) line, then type it. */
    sayAI(event, vars = {}) {
        const done = this.start({ speaker: eventSpeaker(event), text: '', options: [], thinking: true });
        const line = this.line;
        const minDelay = new Promise((r) => setTimeout(r, 350));
        Promise.all([aiLine(event, vars), minDelay]).then(([str]) => {
            if (this.line !== line) return;
            line.thinking = false;
            this.setText(str);
        });
        return done.then(() => undefined);
    }

    start(spec) {
        if (this.line) this.line.resolve(-1);
        return new Promise((resolve, reject) => {
            this.line = { ...spec, resolve, reject };
            this.last = this.line;
            this.selected = 0;
            this.optionsT = 0;
            this.highlightY = null;
            if (!spec.thinking) this.setText(spec.text);
        });
    }

    setText(str) {
        const l = this.line;
        l.text = str || '';
        l.lines = null;
        this.shown = 0;
        this.pause = 0;
    }

    finish(result) {
        const l = this.line;
        if (!l) return;
        this.line = null;
        l.resolve(result);
    }

    /** Close immediately (scene change). Pending promises reject with Cancelled. */
    cancelAll() {
        const l = this.line;
        this.line = null;
        this.last = null;
        this.open = 0;
        if (l) l.reject(new Cancelled());
    }

    handleAction(action) {
        const l = this.line;
        if (!l) return false;
        if (l.thinking) return true;
        if (action === 'interact') {
            if (this.typing) {
                this.shown = l.text.length;
            } else if (l.options.length) {
                this.game.audio.sfx('confirm');
                this.finish(this.selected);
            } else {
                this.game.audio.sfx('move');
                this.finish(0);
            }
        } else if ((action === 'up' || action === 'down') && l.options.length && !this.typing) {
            const n = l.options.length;
            this.selected = (this.selected + (action === 'up' ? -1 : 1) + n) % n;
            this.game.audio.sfx('move');
        }
        return true; // everything else is swallowed while talking
    }

    handlePointer(type, x, y) {
        const l = this.line;
        const L = this.layout;
        if (!l || !L) return false;
        const inBox = x >= L.x && x <= L.x + L.w && y >= L.y && y <= L.y + L.h;
        const optionIndex = this.optionAt(x, y);
        if (type === 'move') {
            if (optionIndex >= 0 && !this.typing && optionIndex !== this.selected) {
                this.selected = optionIndex;
                this.game.audio.sfx('move');
            }
            if (inBox) this.game.cursor = 'pointer';
            return inBox;
        }
        if (type !== 'down') return inBox;
        if (l.thinking) return true;
        if (this.typing) {
            this.shown = l.text.length;
            return true;
        }
        if (l.options.length) {
            if (optionIndex >= 0) {
                this.selected = optionIndex;
                this.handleAction('interact');
            }
            return true;
        }
        this.handleAction('interact');
        return true;
    }

    optionAt(x, y) {
        const L = this.layout;
        const l = this.line;
        if (!L || !l || !l.options.length || this.typing) return -1;
        if (x < L.optX - 20 || x > L.x + L.w - 20) return -1;
        const i = Math.floor((y - L.optY + ROW_H / 2) / ROW_H);
        return i >= 0 && i < l.options.length ? i : -1;
    }

    update(dt) {
        this.t += dt;
        this.dt = dt;
        const target = this.line ? 1 : 0;
        this.open = approach(this.open, target, 16, dt);
        if (Math.abs(this.open - target) < 0.005) this.open = target;
        if (!this.line && this.open === 0) this.last = null;

        const l = this.line;
        if (!l || l.thinking) return;
        if (this.shown < l.text.length) {
            if (this.pause > 0) {
                this.pause -= dt;
                return;
            }
            const before = Math.floor(this.shown);
            this.shown = Math.min(l.text.length, this.shown + TYPE_SPEED * dt);
            const after = Math.floor(this.shown);
            const pitch = SPEAKERS[l.speaker]?.pitch;
            for (let i = before; i < after; i++) {
                const ch = l.text[i];
                if (ch !== ' ' && i % 3 === 0) this.game.audio.sfx('blip', { pitch });
                const next = l.text[i + 1];
                if ('.!?'.includes(ch) && (next === ' ' || next === '\n')) {
                    this.pause = 0.2;
                    this.shown = i + 1;
                    break;
                }
                if (ch === ',' && next === ' ') {
                    this.pause = 0.07;
                    this.shown = i + 1;
                    break;
                }
            }
        } else if (l.options.length) {
            this.optionsT += dt;
        }
    }

    draw(ctx) {
        const l = this.line || this.last;
        if (!l || this.open <= 0.01) return;
        const meta = SPEAKERS[l.speaker] || { color: '#FFFFFF' };
        const portrait = meta.portrait && assets.img(meta.portrait);
        const textX = BOX_X + (portrait ? 150 : 44);
        const textW = BOX_X + BOX_W - 44 - textX;

        if (!l.lines || l.wrapW !== textW) {
            l.lines = wrap(ctx, l.text || '', textW, TEXT_FONT);
            l.wrapW = textW;
        }
        const lineCount = l.thinking ? 1 : Math.max(1, l.lines.length);
        const optionsH = l.options.length ? 18 + l.options.length * ROW_H : 34;
        const h = Math.max(176, 74 + lineCount * LINE_H + optionsH);
        const k = ease.outCubic(this.open);
        const y = H - BOTTOM - h + (1 - k) * 46;

        ctx.save();
        ctx.globalAlpha = k;
        panel(ctx, BOX_X, y, BOX_W, h);

        // Portrait
        if (portrait) {
            const px = BOX_X + 26;
            const py = y + 24;
            const talking = this.line === l && (this.typing || l.thinking);
            const bob = talking ? Math.sin(this.t * 18) * 1.5 : 0;
            roundRect(ctx, px, py, 100, 100, 10);
            ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
            ctx.fill();
            ctx.strokeStyle = meta.color;
            ctx.globalAlpha = k * 0.6;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.globalAlpha = k;
            ctx.save();
            roundRect(ctx, px, py, 100, 100, 10);
            ctx.clip();
            if (meta.crop) {
                const fh = portrait.height / (meta.frames || 1);
                const [sx, sy, sw, sh] = meta.crop;
                ctx.drawImage(portrait, sx, sy, sw, Math.min(sh, fh), px + 6, py + 6 + bob, 88, 88);
            } else {
                ctx.drawImage(portrait, px + 8, py + 8 + bob, 84, 84);
            }
            ctx.restore();
        }

        // Speaker name
        text(ctx, l.speaker, textX, y + 42, { font: `bold 20px ${FONT.mono}`, color: meta.color, glow: 8 });

        // Body
        const bodyY = y + 80;
        if (l.thinking) {
            const n = 1 + (Math.floor(this.t * 3) % 3);
            text(ctx, '.'.repeat(n), textX, bodyY, { font: TEXT_FONT, color: COLOR.text });
        } else {
            let remaining = this.line === l ? Math.floor(this.shown) : l.text.length;
            l.lines.forEach((ln, i) => {
                if (remaining <= 0) return;
                const part = ln.slice(0, remaining);
                remaining -= ln.length + 1;
                text(ctx, part, textX, bodyY + i * LINE_H, { font: TEXT_FONT, color: COLOR.text, shadow: true });
            });
        }

        // Options / continue hint
        const doneTyping = this.line === l ? !this.typing && !l.thinking : true;
        const optY = bodyY + lineCount * LINE_H + 22;
        const optX = textX + 10;
        if (doneTyping && l.options.length) {
            const targetY = optY + this.selected * ROW_H;
            this.highlightY = this.highlightY == null ? targetY : approach(this.highlightY, targetY, 22, this.dt || 1 / 60);
            ctx.save();
            ctx.globalAlpha = k * clamp(this.optionsT / 0.15, 0, 1);
            roundRect(ctx, optX - 14, this.highlightY - 26, BOX_X + BOX_W - 40 - (optX - 14), ROW_H - 4, 8);
            ctx.fillStyle = 'rgba(255, 215, 0, 0.12)';
            ctx.fill();
            ctx.restore();
            l.options.forEach((opt, i) => {
                const a = clamp((this.optionsT - i * 0.06) / 0.16, 0, 1);
                if (a <= 0) return;
                const sel = i === this.selected;
                ctx.save();
                ctx.globalAlpha = k * a;
                const ox = optX + (1 - a) * 18;
                if (sel) {
                    const nudge = Math.sin(this.t * 7) * 3;
                    text(ctx, '▶', ox + nudge, optY + i * ROW_H - 1, { font: `bold 20px ${FONT.mono}`, color: COLOR.gold, glow: 8 });
                }
                text(ctx, opt.text, ox + 32, optY + i * ROW_H, {
                    font: `bold 22px ${FONT.mono}`,
                    color: sel ? COLOR.gold : COLOR.cyan,
                    glow: sel ? 8 : 0,
                });
                ctx.restore();
            });
        } else if (doneTyping) {
            const blink = 0.55 + 0.45 * Math.sin(this.t * 5);
            ctx.save();
            ctx.globalAlpha = k * blink;
            text(ctx, 'Press [E] to continue ▼', BOX_X + BOX_W - 36, y + h - 24, {
                font: `bold 19px ${FONT.mono}`,
                color: COLOR.gold,
                align: 'right',
                glow: 6,
            });
            ctx.restore();
        }
        ctx.restore();

        this.layout = { x: BOX_X, y, w: BOX_W, h, optX, optY };
    }
}
