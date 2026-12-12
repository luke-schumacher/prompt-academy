// Small math helpers, easing curves, particles and screen shake.
import { REDUCED_MOTION } from '../config.js';

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Frame-rate independent smoothing towards a target. */
export const approach = (current, target, rate, dt) => lerp(current, target, 1 - Math.exp(-rate * dt));
export const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const randIn = (range) => (Array.isArray(range) ? rand(range[0], range[1]) : range);

export function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
}

export function shuffle(list) {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

export const ease = {
    linear: (t) => t,
    outQuad: (t) => 1 - (1 - t) * (1 - t),
    outCubic: (t) => 1 - Math.pow(1 - t, 3),
    inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    outBack: (t) => {
        const c1 = 1.70158;
        const c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
};

export class Particles {
    constructor() {
        this.list = [];
    }

    /**
     * Spawn a burst of particles.
     * shape: 'circle' | 'square' | 'spark' (four-point star)
     */
    burst(x, y, opts = {}) {
        const {
            count = 12,
            colors = ['#FFFFFF'],
            speed = [60, 180],
            life = [0.5, 1],
            size = [2, 4],
            gravity = 0,
            drag = 1.5,
            shape = 'circle',
            angle = 0,
            spread = Math.PI * 2,
            spreadX = 0,
            spreadY = 0,
            glow = true,
        } = opts;
        const n = REDUCED_MOTION ? Math.ceil(count / 2) : count;
        for (let i = 0; i < n; i++) {
            const a = angle + (Math.random() - 0.5) * spread;
            const s = randIn(speed);
            const l = randIn(life);
            this.list.push({
                x: x + (Math.random() - 0.5) * spreadX,
                y: y + (Math.random() - 0.5) * spreadY,
                vx: Math.cos(a) * s,
                vy: Math.sin(a) * s,
                life: l,
                maxLife: l,
                size: randIn(size),
                color: pick(colors),
                gravity,
                drag,
                shape,
                glow,
                spin: rand(-3, 3),
                rot: rand(0, Math.PI),
            });
        }
    }

    clear() {
        this.list.length = 0;
    }

    update(dt) {
        for (const p of this.list) {
            p.life -= dt;
            p.vy += p.gravity * dt;
            const damp = Math.exp(-p.drag * dt);
            p.vx *= damp;
            p.vy *= damp;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.rot += p.spin * dt;
        }
        this.list = this.list.filter((p) => p.life > 0);
    }

    draw(ctx) {
        if (!this.list.length) return;
        ctx.save();
        for (const p of this.list) {
            const t = p.life / p.maxLife;
            ctx.globalAlpha = Math.min(1, t * 1.6);
            ctx.fillStyle = p.color;
            if (p.glow) {
                ctx.shadowColor = p.color;
                ctx.shadowBlur = 8;
            } else {
                ctx.shadowBlur = 0;
            }
            const s = p.size * (0.5 + 0.5 * t);
            if (p.shape === 'square') {
                ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
            } else if (p.shape === 'spark') {
                drawSpark(ctx, p.x, p.y, s * 2.2, p.rot);
            } else {
                ctx.beginPath();
                ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();
    }
}

export function drawSpark(ctx, x, y, r, rot = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rr = i % 2 === 0 ? r : r * 0.28;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

export class Shake {
    constructor() {
        this.time = 0;
        this.duration = 0;
        this.magnitude = 0;
    }

    add(magnitude = 8, duration = 0.3) {
        if (REDUCED_MOTION) return;
        this.magnitude = Math.max(this.magnitude * (this.time / (this.duration || 1)), magnitude);
        this.duration = duration;
        this.time = duration;
    }

    update(dt) {
        this.time = Math.max(0, this.time - dt);
    }

    offset() {
        if (this.time <= 0) return { x: 0, y: 0 };
        const k = (this.time / this.duration) * this.magnitude;
        return { x: (Math.random() * 2 - 1) * k, y: (Math.random() * 2 - 1) * k };
    }
}
