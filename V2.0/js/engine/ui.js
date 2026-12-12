// Canvas drawing helpers that give every screen the same look:
// navy gradient panels with a glowing cyan border.
import { W, H, FONT, COLOR } from '../config.js';
import { clamp, ease } from './fx.js';

export function roundRect(ctx, x, y, w, h, r = 8) {
    ctx.beginPath();
    if (ctx.roundRect) {
        ctx.roundRect(x, y, w, h, r);
    } else {
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }
}

/** The house panel style. */
export function panel(ctx, x, y, w, h, { radius = 10, border = COLOR.cyan, glow = 12, inner = true, opacity = 0.92 } = {}) {
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgba(15, 25, 45, ${opacity})`);
    g.addColorStop(0.5, `rgba(25, 35, 60, ${opacity})`);
    g.addColorStop(1, `rgba(15, 25, 45, ${opacity})`);
    roundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.shadowColor = border;
    ctx.shadowBlur = glow;
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.shadowBlur = 0;
    if (inner) {
        roundRect(ctx, x + 8, y + 8, w - 16, h - 16, Math.max(2, radius - 5));
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
    }
    ctx.restore();
}

export function text(ctx, str, x, y, opts = {}) {
    const {
        font = `22px ${FONT.mono}`,
        color = '#FFFFFF',
        align = 'left',
        baseline = 'alphabetic',
        glow = 0,
        glowColor = null,
        shadow = false,
    } = opts;
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    if (glow) {
        ctx.shadowColor = glowColor || color;
        ctx.shadowBlur = glow;
    } else if (shadow) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = 4;
    }
    ctx.fillText(str, x, y);
    ctx.restore();
}

/** Word-wrap by measured pixel width; honours explicit "\n". */
export function wrap(ctx, str, maxWidth, font) {
    ctx.save();
    if (font) ctx.font = font;
    const out = [];
    for (const paragraph of String(str).split('\n')) {
        const words = paragraph.split(' ');
        let line = '';
        for (const word of words) {
            const attempt = line ? `${line} ${word}` : word;
            if (line && ctx.measureText(attempt).width > maxWidth) {
                out.push(line);
                line = word;
            } else {
                line = attempt;
            }
        }
        out.push(line);
    }
    ctx.restore();
    return out;
}

export function measure(ctx, str, font) {
    ctx.save();
    ctx.font = font;
    const w = ctx.measureText(str).width;
    ctx.restore();
    return w;
}

/** A little keyboard key, e.g. [E]. (x, y) is the centre. */
export function keycap(ctx, label, x, y, { size = 30, color = COLOR.yellow } = {}) {
    ctx.save();
    roundRect(ctx, x - size / 2, y - size / 2, size, size, 6);
    ctx.fillStyle = 'rgba(255, 255, 102, 0.12)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.font = `bold ${Math.round(size * 0.58)}px ${FONT.mono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 1);
    ctx.restore();
}

/** Bottom strip: "Press [E] to talk to Ratio". */
export function promptBar(ctx, verb, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const slide = (1 - ease.outCubic(alpha)) * 20;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
    ctx.fillRect(0, H - 60 + slide, W, 60);
    const font = `22px ${FONT.mono}`;
    ctx.font = font;
    const a = 'Press';
    const b = ` ${verb}`;
    const wa = ctx.measureText(a).width;
    const wb = ctx.measureText(b).width;
    const total = wa + 44 + wb;
    let x = W / 2 - total / 2;
    const y = H - 30 + slide;
    text(ctx, a, x, y, { font, baseline: 'middle' });
    keycap(ctx, 'E', x + wa + 22, y);
    text(ctx, b, x + wa + 38, y, { font, baseline: 'middle' });
    ctx.restore();
}

/** Tutorial → Level 1 → Level 2 tracker at the top of the screen. */
export function progressBar(ctx, stage, time) {
    const labels = ['TUTORIAL', 'LEVEL 1', 'LEVEL 2'];
    const w = 600;
    const h = 44;
    const x = (W - w) / 2;
    const y = 18;
    const cy = y + h / 2;
    ctx.save();
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.66)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(140, 140, 160, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const nodeX = (i) => x + 100 + i * 200;
    for (let i = 0; i < 2; i++) {
        const done = i < stage;
        ctx.strokeStyle = done ? 'rgba(0, 255, 255, 0.7)' : 'rgba(120, 120, 130, 0.6)';
        ctx.lineWidth = 2;
        ctx.setLineDash(done ? [] : [4, 6]);
        ctx.beginPath();
        ctx.moveTo(nodeX(i) + 62, cy);
        ctx.lineTo(nodeX(i + 1) - 62, cy);
        ctx.stroke();
    }
    ctx.setLineDash([]);

    const pulse = 0.5 + 0.5 * Math.sin(time * 3);
    labels.forEach((label, i) => {
        const done = i < stage;
        const current = i === stage;
        const color = current ? COLOR.cyan : done ? 'rgba(0, 220, 220, 0.75)' : '#555B66';
        text(ctx, done ? `✓ ${label}` : label, nodeX(i), cy + 1, {
            font: `bold 17px ${FONT.mono}`,
            color,
            align: 'center',
            baseline: 'middle',
            glow: current ? 6 + pulse * 10 : 0,
        });
    });
    ctx.restore();
}

/** Objective card in the top-left corner. `flash` (0..1) highlights a change. */
export function objectiveCard(ctx, objective, alpha, flash) {
    if (!objective || alpha <= 0.01) return;
    const { text: goal, tip } = objective;
    const x = 20;
    const y = 18;
    const maxW = 400;
    const goalFont = `bold 18px ${FONT.mono}`;
    const tipFont = `14px ${FONT.mono}`;
    const lines = wrap(ctx, goal, maxW - 36, goalFont);
    const tipLines = tip ? wrap(ctx, tip, maxW - 36, tipFont) : [];
    const contentW = Math.max(
        ...lines.map((l) => measure(ctx, l, goalFont)),
        ...tipLines.map((l) => measure(ctx, l, tipFont)),
        150,
    );
    const w = Math.min(maxW, contentW + 36);
    const h = 40 + lines.length * 24 + tipLines.length * 19 + 8;
    ctx.save();
    ctx.globalAlpha = alpha;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = 'rgba(5, 12, 24, 0.78)';
    ctx.fill();
    ctx.strokeStyle = `rgba(0, 255, 255, ${0.45 + flash * 0.55})`;
    ctx.lineWidth = 2;
    ctx.shadowColor = COLOR.cyan;
    ctx.shadowBlur = 4 + flash * 18;
    ctx.stroke();
    ctx.shadowBlur = 0;
    text(ctx, 'OBJECTIVE', x + 18, y + 26, { font: `bold 13px ${FONT.mono}`, color: COLOR.cyan });
    lines.forEach((l, i) => text(ctx, l, x + 18, y + 52 + i * 24, { font: goalFont, color: '#FFFFFF' }));
    tipLines.forEach((l, i) =>
        text(ctx, l, x + 18, y + 52 + lines.length * 24 + i * 19, { font: tipFont, color: COLOR.muted }),
    );
    ctx.restore();
}

/** "LEVEL 1 COMPLETE!" banner. `t` is seconds since it started; lasts ~3.6s. */
export function banner(ctx, label, t, color = COLOR.cyan) {
    const total = 3.6;
    if (t < 0 || t > total) return;
    const inT = clamp(t / 0.45, 0, 1);
    const outT = clamp((t - (total - 0.45)) / 0.45, 0, 1);
    const k = ease.outCubic(inT) * (1 - ease.inOutCubic(outT));
    const y = 96;
    ctx.save();
    ctx.globalAlpha = k;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(0, y, W, 72 * k);
    ctx.fillStyle = color;
    ctx.globalAlpha = k * 0.8;
    ctx.fillRect(0, y, W, 2);
    ctx.fillRect(0, y + 72 * k - 2, W, 2);
    ctx.globalAlpha = k;
    const x = W / 2 + (1 - ease.outCubic(inT)) * -300 + ease.inOutCubic(outT) * 300;
    text(ctx, label, x, y + 38, {
        font: `34px ${FONT.pixel}`,
        color,
        align: 'center',
        baseline: 'middle',
        glow: 12 + Math.sin(t * 8) * 6,
    });
    ctx.restore();
}

/** Arrow shape centred at (x, y); angle 0 points right. */
export function arrow(ctx, x, y, angle, { scale = 1, color = COLOR.cyan, glow = 10 } = {}) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = glow;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(1, -12);
    ctx.lineTo(1, -5);
    ctx.lineTo(-13, -5);
    ctx.lineTo(-13, 5);
    ctx.lineTo(1, 5);
    ctx.lineTo(1, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

export const DIR_ANGLE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

/** Crescent moon icon (for the DARKNESS word). */
export function moonIcon(ctx, cx, cy, size) {
    const r = size * 0.4;
    ctx.save();
    ctx.fillStyle = '#C8D6FF';
    ctx.shadowColor = '#8FA8FF';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(cx + r * 0.45, cy - r * 0.3, r * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

/** Little sand pile icon (for the SAND word). */
export function sandIcon(ctx, cx, cy, size) {
    const w = size * 0.9;
    const h = size * 0.45;
    ctx.save();
    ctx.fillStyle = '#E8C77A';
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, cy + h / 2);
    ctx.quadraticCurveTo(cx, cy - h, cx + w / 2, cy + h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#B8934A';
    for (let i = 0; i < 7; i++) {
        const px = cx - w / 3 + ((i * 37) % 10) / 10 * (w * 0.66);
        const py = cy + ((i * 53) % 10) / 10 * (h * 0.6) - h * 0.05;
        ctx.fillRect(px, py, 2, 2);
    }
    ctx.restore();
}
