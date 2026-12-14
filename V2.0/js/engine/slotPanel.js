// Fill-in-the-blank prompt builder, used for the door command and the
// Bio-Bot instructions. A/D (or the arrows / mouse) changes the word in the
// focused blank, W/S moves between blanks, E goes to the next blank or submits.
// There is no "locked" state, which fixes the old "E won't unlock my word" bug.
import { W, H, FONT, COLOR } from '../config.js';
import * as assets from './assets.js';
import { panel, text, roundRect, measure, wrap } from './ui.js';
import { approach, ease, clamp } from './fx.js';

const ROW_FONT = `bold 22px ${FONT.mono}`;
const SLOT_FONT = `bold 20px ${FONT.mono}`;
const SLOT_H = 46;
const ICON = 30;
const SLOT_PAD = 28;

export class SlotPanel {
    /**
     * @param {object} cfg
     * @param {string} cfg.title
     * @param {number} cfg.x
     * @param {number} cfg.y
     * @param {number} cfg.w
     * @param {Array<{label?: string, parts: Array<string|{slot:number}>}>} cfg.rows
     * @param {Array<{options: Array<{id, text, icon?}>, value?: string|null}>} cfg.slots
     * @param {(texts: Array<string|null>) => string} [cfg.preview]
     */
    constructor(game, cfg) {
        this.game = game;
        this.cfg = { submitText: 'SUBMIT', labelWidth: 0, rowGap: 66, hint: '', dim: true, ...cfg };
        this.slots = cfg.slots.map((s) => ({
            options: s.options,
            value: s.value != null ? s.options.findIndex((o) => o.id === s.value) : -1,
            anim: 0,
            dir: 0,
            flash: 0,
        }));
        this.focus = this.slots.findIndex((s) => s.value < 0);
        if (this.focus < 0) this.focus = this.slots.length; // everything filled: start on submit
        this.open = 0;
        this.closing = false;
        this.dead = false;
        this.shake = 0;
        this.t = 0;
        this.hits = [];
        this.promise = new Promise((resolve) => {
            this.resolve = resolve;
        });
    }

    get count() {
        return this.slots.length + 1;
    }

    values() {
        return this.slots.map((s) => (s.value >= 0 ? s.options[s.value].id : null));
    }

    texts() {
        return this.slots.map((s) => (s.value >= 0 ? s.options[s.value].text : null));
    }

    close(result) {
        if (this.closing) return;
        this.closing = true;
        this.resolve(result);
    }

    cycle(i, dir) {
        const s = this.slots[i];
        const n = s.options.length;
        s.value = s.value < 0 ? (dir > 0 ? 0 : n - 1) : (s.value + dir + n) % n;
        s.anim = 1;
        s.dir = dir;
        this.game.audio.sfx('move');
    }

    submit() {
        const empty = this.slots.map((s, i) => (s.value < 0 ? i : -1)).filter((i) => i >= 0);
        if (empty.length) {
            empty.forEach((i) => (this.slots[i].flash = 1));
            this.focus = empty[0];
            this.shake = 1;
            this.game.audio.sfx('error');
            return;
        }
        this.game.audio.sfx('confirm');
        this.close(this.values());
    }

    handleAction(action) {
        if (this.closing) return true;
        const n = this.count;
        switch (action) {
            case 'up':
                this.focus = (this.focus - 1 + n) % n;
                this.game.audio.sfx('move');
                break;
            case 'down':
                this.focus = (this.focus + 1) % n;
                this.game.audio.sfx('move');
                break;
            case 'left':
            case 'right':
                if (this.focus < this.slots.length) this.cycle(this.focus, action === 'left' ? -1 : 1);
                break;
            case 'interact':
                if (this.focus === this.slots.length) this.submit();
                else {
                    this.focus += 1;
                    this.game.audio.sfx('move');
                }
                break;
            case 'back':
                this.game.audio.sfx('back');
                this.close(null);
                break;
            default:
                break;
        }
        return true;
    }

    handlePointer(type, x, y) {
        if (this.closing) return true;
        const hit = this.hits.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
        if (hit) this.game.cursor = 'pointer';
        if (type === 'move') {
            if (hit && (hit.type === 'slot' || hit.type === 'submit')) {
                const f = hit.type === 'submit' ? this.slots.length : hit.i;
                if (f !== this.focus) this.focus = f;
            }
            return true;
        }
        if (type !== 'down' || !hit) return true;
        if (hit.type === 'submit') this.submit();
        else {
            this.focus = hit.i;
            this.cycle(hit.i, hit.type === 'prev' ? -1 : 1);
        }
        return true;
    }

    update(dt) {
        this.t += dt;
        this.open = approach(this.open, this.closing ? 0 : 1, 14, dt);
        if (this.closing && this.open < 0.02) this.dead = true;
        this.shake = Math.max(0, this.shake - dt * 3);
        for (const s of this.slots) {
            s.anim = Math.max(0, s.anim - dt * 7);
            s.flash = Math.max(0, s.flash - dt * 1.5);
        }
    }

    slotWidth(ctx) {
        let max = measure(ctx, '_____', SLOT_FONT);
        for (const s of this.slots) {
            for (const o of s.options) {
                max = Math.max(max, measure(ctx, o.text, SLOT_FONT) + (o.icon ? ICON + 12 : 0));
            }
        }
        return Math.ceil(max + 40);
    }

    draw(ctx) {
        const c = this.cfg;
        const k = ease.outCubic(clamp(this.open, 0, 1));
        if (k <= 0.01) return;
        this.hits = [];
        ctx.save();
        if (c.dim) {
            ctx.fillStyle = `rgba(0, 0, 0, ${0.4 * k})`;
            ctx.fillRect(0, 0, W, H);
        }
        ctx.globalAlpha = k;
        const shakeX = Math.sin(this.t * 60) * 10 * this.shake;
        const scale = 0.95 + 0.05 * k;
        ctx.translate(c.x + c.w / 2 + shakeX, c.y);
        ctx.scale(scale, scale);
        ctx.translate(-(c.x + c.w / 2), -c.y);

        const slotW = this.slotWidth(ctx);
        const previewLines = c.preview ? wrap(ctx, c.preview(this.texts()), c.w - 80, `italic bold 20px ${FONT.mono}`) : [];
        const previewH = previewLines.length ? previewLines.length * 28 + 26 : 0;
        const rowsTop = c.y + 48 + previewH + 42;
        const submitY = rowsTop + c.rows.length * c.rowGap + 4;
        const h = submitY - c.y + 76;
        panel(ctx, c.x, c.y, c.w, h);

        // Title bar
        ctx.fillStyle = 'rgba(0, 255, 255, 0.12)';
        roundRect(ctx, c.x + 3, c.y + 3, c.w - 6, 44, 8);
        ctx.fill();
        text(ctx, c.title, c.x + c.w / 2, c.y + 32, { font: `bold 20px ${FONT.mono}`, color: COLOR.cyan, align: 'center', glow: 6 });

        // Live preview of the full sentence
        previewLines.forEach((line, i) => {
            text(ctx, line, c.x + c.w / 2, c.y + 48 + 34 + i * 28, {
                font: `italic bold 20px ${FONT.mono}`,
                color: COLOR.gold,
                align: 'center',
            });
        });

        // Rows
        let slotIndex = 0;
        c.rows.forEach((row, r) => {
            const rowY = rowsTop + r * c.rowGap;
            if (row.label) {
                text(ctx, row.label, c.x + 36, rowY, { font: `bold 15px ${FONT.mono}`, color: 'rgba(0, 255, 255, 0.75)', baseline: 'middle' });
            }
            let cx = c.x + 36 + c.labelWidth + (row.indent || 0);
            row.parts.forEach((part, p) => {
                if (typeof part === 'string') {
                    text(ctx, part, cx, rowY, { font: ROW_FONT, color: '#FFFFFF', baseline: 'middle' });
                    cx += measure(ctx, part, ROW_FONT);
                } else {
                    // Leave room for the ◀ ▶ arrows when the blank sits inside a sentence.
                    if (p > 0) cx += SLOT_PAD;
                    this.drawSlot(ctx, part.slot ?? slotIndex, cx, rowY - SLOT_H / 2, slotW);
                    cx += slotW + SLOT_PAD;
                    slotIndex++;
                }
            });
        });

        // Submit
        const focusedSubmit = this.focus === this.slots.length;
        const bw = 230;
        const bx = c.x + c.w / 2 - bw / 2;
        const pulse = focusedSubmit ? 0.5 + 0.5 * Math.sin(this.t * 6) : 0;
        roundRect(ctx, bx, submitY, bw, 52, 10);
        ctx.fillStyle = focusedSubmit ? 'rgba(0, 190, 70, 0.9)' : 'rgba(0, 90, 30, 0.85)';
        ctx.shadowColor = 'rgba(0, 255, 100, 0.8)';
        ctx.shadowBlur = focusedSubmit ? 12 + pulse * 10 : 0;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#33FF77';
        ctx.lineWidth = 2;
        ctx.stroke();
        text(ctx, c.submitText, c.x + c.w / 2, submitY + 27, { font: `bold 20px ${FONT.mono}`, color: '#FFFFFF', align: 'center', baseline: 'middle' });
        this.hits.push({ type: 'submit', x: bx, y: submitY, w: bw, h: 52 });

        ctx.restore();

        // Controls hint under the panel (kept outside the scale transform).
        if (c.hint) {
            ctx.save();
            ctx.globalAlpha = k;
            const hy = c.y + h * scale + 26;
            const hw = measure(ctx, c.hint, `bold 15px ${FONT.mono}`) + 30;
            roundRect(ctx, c.x + c.w / 2 - hw / 2, hy - 16, hw, 30, 8);
            ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
            ctx.fill();
            text(ctx, c.hint, c.x + c.w / 2, hy, { font: `bold 15px ${FONT.mono}`, color: '#DDEEFF', align: 'center', baseline: 'middle' });
            ctx.restore();
        }
    }

    drawSlot(ctx, i, x, y, w) {
        const s = this.slots[i];
        const focused = this.focus === i;
        // Hit areas are recorded in panel space; the scale is tiny so this is close enough.
        roundRect(ctx, x, y, w, SLOT_H, 8);
        ctx.fillStyle = s.flash > 0 ? `rgba(255, 60, 60, ${0.25 + s.flash * 0.35})` : 'rgba(0, 0, 0, 0.5)';
        ctx.fill();
        ctx.strokeStyle = focused ? COLOR.cyan : '#00AAAA';
        ctx.lineWidth = focused ? 3 : 2;
        if (focused) {
            ctx.shadowColor = COLOR.cyan;
            ctx.shadowBlur = 10 + Math.sin(this.t * 5) * 4;
        }
        ctx.stroke();
        ctx.shadowBlur = 0;

        if (focused) {
            const nudge = Math.sin(this.t * 6) * 2;
            text(ctx, '◀', x - 18 - nudge, y + SLOT_H / 2 + 1, { font: `bold 18px ${FONT.mono}`, color: COLOR.cyan, align: 'center', baseline: 'middle' });
            text(ctx, '▶', x + w + 18 + nudge, y + SLOT_H / 2 + 1, { font: `bold 18px ${FONT.mono}`, color: COLOR.cyan, align: 'center', baseline: 'middle' });
        }
        this.hits.push({ type: 'prev', i, x: x - 34, y, w: 34, h: SLOT_H });
        this.hits.push({ type: 'next', i, x: x + w, y, w: 34, h: SLOT_H });
        this.hits.push({ type: 'slot', i, x, y, w, h: SLOT_H });

        ctx.save();
        roundRect(ctx, x, y, w, SLOT_H, 8);
        ctx.clip();
        const cy = y + SLOT_H / 2;
        if (s.value >= 0) {
            const opt = s.options[s.value];
            const off = s.anim * 22 * s.dir;
            ctx.globalAlpha *= 1 - s.anim * 0.6;
            const tw = measure(ctx, opt.text, SLOT_FONT);
            const contentW = tw + (opt.icon ? ICON + 10 : 0);
            let cx = x + w / 2 - contentW / 2 + off;
            if (opt.icon) {
                drawIcon(ctx, opt.icon, cx + ICON / 2, cy, ICON);
                cx += ICON + 10;
            }
            text(ctx, opt.text, cx, cy + 1, { font: SLOT_FONT, color: COLOR.cyan, baseline: 'middle' });
        } else {
            text(ctx, focused ? 'choose' : '_____', x + w / 2, cy + 1, {
                font: focused ? `italic 18px ${FONT.mono}` : SLOT_FONT,
                color: focused ? '#9AB' : '#556',
                align: 'center',
                baseline: 'middle',
            });
        }
        ctx.restore();
    }
}

function drawIcon(ctx, icon, cx, cy, size) {
    if (typeof icon === 'function') {
        icon(ctx, cx, cy, size);
        return;
    }
    const img = assets.img(icon);
    if (!img) return;
    const s = size / Math.max(img.width, img.height);
    ctx.drawImage(img, cx - (img.width * s) / 2, cy - (img.height * s) / 2, img.width * s, img.height * s);
}
