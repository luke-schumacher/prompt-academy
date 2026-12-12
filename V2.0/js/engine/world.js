// Top-down walking: the player, Ratio following along, wall collisions and
// "what can I interact with right now?".
import { W, H, PLAYER, RATIO, COLOR } from '../config.js';
import * as assets from './assets.js';
import { clamp } from './fx.js';
import { keycap } from './ui.js';

export function overlaps(a, b, buffer = 0) {
    return a.x < b.x + b.w + buffer && a.x + a.w + buffer > b.x && a.y < b.y + b.h + buffer && a.y + a.h + buffer > b.y;
}

export const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

// Facing rows in walking_character_Finn.png
const FACE = { down: 0, right: 1, left: 2, up: 3 };

export class World {
    /**
     * @param {object} cfg
     * @param {Array<{x,y,w,h}>} cfg.walls
     * @param {{minX?,minY?,maxX?,maxY?}} cfg.bounds
     * @param {Array<object>} cfg.interactables  {id, name, x,y,w,h | rect(), near?(player), enabled?(), prompt, priority}
     * @param {{x,y}} cfg.player
     * @param {{x,y,following}} [cfg.ratio]
     */
    constructor({ walls = [], bounds = {}, interactables = [], player, ratio = null }) {
        this.walls = walls;
        this.bounds = { minX: 0, minY: 0, maxX: W, maxY: H, ...bounds };
        this.interactables = interactables;
        this.player = { x: player.x, y: player.y, w: PLAYER.w, h: PLAYER.h, frameX: 0, frameY: player.face ?? FACE.up, animT: 0, moving: false };
        this.ratio = ratio
            ? { x: ratio.x, y: ratio.y, w: RATIO.w, h: RATIO.h, dir: 'right', following: ratio.following ?? true, bobT: Math.random() * 6 }
            : null;
        this.nearby = null;
        this.t = 0;
    }

    collides(x, y) {
        const r = { x, y, w: PLAYER.w, h: PLAYER.h };
        return this.walls.some((w) => overlaps(r, w, 5));
    }

    update(dt, input, canMove) {
        this.t += dt;
        const p = this.player;
        let ax = canMove ? input.axis.x : 0;
        let ay = canMove ? input.axis.y : 0;
        p.moving = !!(ax || ay);
        if (p.moving) {
            const len = Math.hypot(ax, ay);
            ax /= len;
            ay /= len;
            if (ax < 0) p.frameY = FACE.left;
            else if (ax > 0) p.frameY = FACE.right;
            else if (ay < 0) p.frameY = FACE.up;
            else p.frameY = FACE.down;

            // Move each axis separately so the player slides along walls.
            const stuck = this.collides(p.x, p.y);
            const b = this.bounds;
            const nx = clamp(p.x + ax * PLAYER.speed * dt, b.minX, b.maxX - p.w);
            if (stuck || !this.collides(nx, p.y)) p.x = nx;
            const ny = clamp(p.y + ay * PLAYER.speed * dt, b.minY, b.maxY - p.h);
            if (stuck || !this.collides(p.x, ny)) p.y = ny;

            p.animT += dt;
            if (p.animT >= 1 / PLAYER.fps) {
                p.animT = 0;
                p.frameX = (p.frameX + 1) % 4;
            }
        } else {
            p.frameX = 0;
            p.animT = 0;
        }

        const r = this.ratio;
        if (r) {
            r.bobT += dt;
            const pc = center(p);
            const rc = center(r);
            const dx = pc.x - rc.x;
            const dy = pc.y - rc.y;
            const dist = Math.hypot(dx, dy);
            if (r.following && dist > RATIO.follow) {
                const speed = RATIO.speed * clamp(dist / 160, 1, 2.5);
                const step = Math.min(dist - RATIO.follow, speed * dt);
                r.x += (dx / dist) * step;
                r.y += (dy / dist) * step;
            }
            if (Math.abs(dx) > 8) r.dir = dx < 0 ? 'left' : 'right';
        }

        this.nearby = canMove ? this.findNearby() : null;
    }

    findNearby() {
        const p = this.player;
        const pc = center(p);
        let best = null;
        let bestScore = -Infinity;
        for (const it of this.interactables) {
            if (it.enabled && !it.enabled()) continue;
            const rect = it.rect ? it.rect() : it;
            const hit = it.near ? it.near(p) : overlaps(p, rect, 5);
            if (!hit) continue;
            const c = center(rect);
            const score = (it.priority || 0) * 10000 - Math.hypot(pc.x - c.x, pc.y - c.y);
            if (score > bestScore) {
                best = it;
                bestScore = score;
            }
        }
        return best;
    }

    /** True when the player is standing close to Ratio (centre distance). */
    nearRatio(range = 70) {
        if (!this.ratio) return false;
        const a = center(this.player);
        const b = center(this.ratio);
        return Math.hypot(a.x - b.x, a.y - b.y) < range;
    }

    ratioRect(pad = 0) {
        const r = this.ratio;
        return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
    }

    // ------------------------------------------------------------ drawing

    static shadow(ctx, cx, cy, rx, ry, alpha = 0.3) {
        ctx.save();
        ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    drawPlayer(ctx) {
        const p = this.player;
        World.shadow(ctx, p.x + p.w / 2, p.y + p.h - 3, p.w * 0.36, 7);
        const sheet = assets.img('finn');
        if (sheet) {
            ctx.drawImage(sheet, p.frameX * PLAYER.spriteW, p.frameY * PLAYER.spriteH, PLAYER.spriteW, PLAYER.spriteH, p.x, p.y, p.w, p.h);
        }
    }

    drawRatio(ctx) {
        const r = this.ratio;
        const bob = Math.sin(r.bobT * 3) * 4;
        World.shadow(ctx, r.x + r.w / 2, r.y + r.h + 14, r.w * 0.34 - bob * 0.6, 5, 0.25);
        assets.draw(ctx, r.dir === 'left' ? 'ratioL' : 'ratioR', r.x, r.y + bob - 4, r.w, r.h);
    }

    /** Draw player, Ratio and any extra actors sorted by their feet (depth). */
    drawActors(ctx, extras = []) {
        const items = [{ y: this.player.y + this.player.h, draw: () => this.drawPlayer(ctx) }];
        if (this.ratio) items.push({ y: this.ratio.y + this.ratio.h + 14, draw: () => this.drawRatio(ctx) });
        items.push(...extras);
        items.sort((a, b) => a.y - b.y).forEach((it) => it.draw());
    }

    /** Bobbing [E] key above whatever can be interacted with. */
    drawNearbyMarker(ctx, time) {
        const it = this.nearby;
        if (!it) return;
        const rect = it.id === 'ratio' && this.ratio ? this.ratioRect() : it.rect ? it.rect() : it;
        const markerY = it.markerY ?? rect.y - 22;
        const x = it.markerX ?? rect.x + rect.w / 2;
        keycap(ctx, 'E', x, markerY + Math.sin(time * 5) * 4, { size: 28 });
    }

    drawDebug(ctx) {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 0, 0, 0.35)';
        this.walls.forEach((w) => ctx.fillRect(w.x, w.y, w.w, w.h));
        ctx.lineWidth = 2;
        for (const it of this.interactables) {
            const r = it.rect ? it.rect() : it;
            const on = !it.enabled || it.enabled();
            ctx.strokeStyle = it === this.nearby ? '#00FF66' : on ? COLOR.gold : 'rgba(150,150,150,0.6)';
            ctx.strokeRect(r.x, r.y, r.w, r.h);
            ctx.fillStyle = ctx.strokeStyle;
            ctx.font = '12px monospace';
            ctx.fillText(it.id, r.x + 3, r.y + 13);
        }
        const p = this.player;
        ctx.strokeStyle = '#00FFFF';
        ctx.strokeRect(p.x, p.y, p.w, p.h);
        ctx.restore();
    }
}
