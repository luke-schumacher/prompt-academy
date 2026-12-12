// Title screen: falling snow, Finn and Ratio idling, START / CONTINUE menu.
import { Scene } from './scene.js';
import { W, H, FONT, COLOR, PLAYER, RATIO } from '../config.js';
import * as assets from '../engine/assets.js';
import * as ui from '../engine/ui.js';
import { World } from '../engine/world.js';
import { analytics } from '../engine/analytics.js';
import { rand, clamp, ease } from '../engine/fx.js';

export class TitleScene extends Scene {
    static assets = ['startBg', 'snowflake', 'finn', 'ratioR', 'ratioL'];

    enter() {
        this.flakes = Array.from({ length: 150 }, () => makeFlake(true));
        const canContinue = this.game.hasSave && this.p.scene && this.p.scene !== 'title';
        this.items = canContinue
            ? [{ id: 'continue', label: 'CONTINUE' }, { id: 'new', label: 'NEW GAME' }]
            : [{ id: 'start', label: 'START' }];
        this.selected = 0;
        this.hits = [];
        this.finn = { x: 350, y: 750, face: 0, turnT: rand(2, 4) };
        this.ratio = { x: 1150, y: 780, dir: 'left' };
        this.chosen = false;
    }

    update(dt) {
        super.update(dt);
        for (const f of this.flakes) {
            f.y += f.vy * dt;
            f.x += f.vx * dt + Math.sin(this.t * 0.8 + f.phase) * 8 * dt;
            f.rot += f.vr * dt;
            if (f.y > H + 30) Object.assign(f, makeFlake(false));
        }
        // Finn glances around now and then.
        this.finn.turnT -= dt;
        if (this.finn.turnT <= 0) {
            this.finn.face = [0, 0, 1, 2][Math.floor(Math.random() * 4)];
            this.finn.turnT = rand(2.5, 5);
            this.ratio.dir = this.finn.face === 1 ? 'left' : Math.random() < 0.5 ? 'left' : 'right';
        }
    }

    onAction(action) {
        if (this.chosen) return;
        if ((action === 'up' || action === 'down') && this.items.length > 1) {
            this.selected = (this.selected + (action === 'up' ? -1 : 1) + this.items.length) % this.items.length;
            this.sfx('move');
        } else if (action === 'interact') {
            this.select(this.items[this.selected].id);
        }
    }

    onPointer(type, x, y) {
        const i = this.hits.findIndex((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
        if (i < 0) return;
        this.game.cursor = 'pointer';
        if (type === 'move' && i !== this.selected) {
            this.selected = i;
            this.sfx('move');
        }
        if (type === 'down') this.select(this.items[i].id);
    }

    select(id) {
        if (id === 'new' && !window.confirm('Start a new game? Your current save will be deleted.')) return;
        this.chosen = true;
        this.sfx('confirm');
        this.game.audio.playMusic('start');
        if (id === 'start') {
            analytics.log('game_start');
            this.game.goTo('intro', {}, { duration: 0.7 });
        } else if (id === 'new') {
            this.game.newGame();
        } else {
            analytics.log('game_continue', { scene: this.p.scene });
            this.game.goTo(this.p.scene, {}, { duration: 0.7 });
        }
    }

    draw(ctx) {
        this.drawBackground(ctx, 'startBg');
        this.drawSnow(ctx);

        // Finn and Ratio idling in the plaza.
        World.shadow(ctx, this.finn.x + PLAYER.w / 2, this.finn.y + PLAYER.h - 3, 22, 7);
        const sheet = assets.img('finn');
        if (sheet) {
            ctx.drawImage(sheet, 0, this.finn.face * PLAYER.spriteH, PLAYER.spriteW, PLAYER.spriteH, this.finn.x, this.finn.y, PLAYER.w, PLAYER.h);
        }
        const bob = Math.sin(this.t * 3) * 4;
        World.shadow(ctx, this.ratio.x + RATIO.w / 2, this.ratio.y + RATIO.h + 14, 12, 5, 0.25);
        assets.draw(ctx, this.ratio.dir === 'left' ? 'ratioL' : 'ratioR', this.ratio.x, this.ratio.y + bob - 4, RATIO.w, RATIO.h);

        // Title
        const appear = ease.outCubic(clamp(this.t / 1.2, 0, 1));
        ctx.save();
        ctx.globalAlpha = appear;
        ui.text(ctx, 'AI Academy', W / 2, 200 + Math.sin(this.t * 1.5) * 5 + (1 - appear) * -30, {
            font: `70px ${FONT.pixel}`,
            color: 'rgba(255, 255, 255, 0.92)',
            align: 'center',
            glow: 18 + Math.sin(this.t * 2.2) * 8,
            glowColor: COLOR.cyan,
        });
        ctx.restore();

        this.drawMenu(ctx);
    }

    drawSnow(ctx) {
        const img = assets.img('snowflake');
        for (const f of this.flakes) {
            const s = f.size * 2.5;
            ctx.save();
            ctx.globalAlpha = f.alpha;
            ctx.translate(f.x, f.y);
            ctx.rotate((f.rot * Math.PI) / 180);
            if (img) ctx.drawImage(img, -s / 2, -s / 2, s, s);
            else {
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(-s / 4, -s / 4, s / 2, s / 2);
            }
            ctx.restore();
        }
    }

    drawMenu(ctx) {
        const appear = ease.outCubic(clamp((this.t - 0.4) / 0.8, 0, 1));
        this.hits = [];
        const single = this.items.length === 1;
        this.items.forEach((item, i) => {
            const sel = i === this.selected;
            const w = single ? 290 : i === 0 ? 320 : 260;
            const h = single ? 84 : i === 0 ? 76 : 58;
            const cy = single ? 800 : i === 0 ? 770 : 865;
            const pulse = sel ? 1 + Math.sin(this.t * 4) * 0.025 : 1;
            const x = W / 2 - w / 2;
            const y = cy - h / 2 + (1 - appear) * 30;
            this.hits.push({ x, y, w, h });
            ctx.save();
            ctx.globalAlpha = appear * (sel ? 1 : 0.8);
            ctx.translate(W / 2, cy);
            ctx.scale(pulse, pulse);
            ctx.translate(-W / 2, -cy);
            ui.roundRect(ctx, x, y, w, h, 15);
            ctx.fillStyle = sel ? 'rgba(20, 40, 60, 0.9)' : 'rgba(10, 25, 40, 0.7)';
            ctx.shadowColor = 'rgba(80, 200, 232, 0.8)';
            ctx.shadowBlur = sel ? 26 : 12;
            ctx.fill();
            ctx.shadowBlur = sel ? 12 : 4;
            ctx.strokeStyle = '#50C8E8';
            ctx.lineWidth = 2;
            ctx.stroke();
            ui.text(ctx, item.label, W / 2, y + h / 2 + 2, {
                font: `bold ${single || i === 0 ? 30 : 22}px ${FONT.mono}`,
                color: sel ? '#FFFFFF' : '#A0E9FF',
                align: 'center',
                baseline: 'middle',
                glow: sel ? 12 : 6,
                glowColor: '#50C8E8',
            });
            ctx.restore();
        });
        if (!single) {
            ctx.save();
            ctx.globalAlpha = appear * 0.8;
            ui.text(ctx, 'W/S to choose  ·  E to select', W / 2, 930, { font: `16px ${FONT.mono}`, color: '#CFE8FF', align: 'center', shadow: true });
            ctx.restore();
        }
    }
}

function makeFlake(anywhere) {
    return {
        x: rand(0, W),
        y: anywhere ? rand(0, H) : rand(-60, -20),
        size: rand(5, 15),
        vy: rand(12, 42),
        vx: rand(-12, 12),
        rot: rand(0, 360),
        vr: rand(-60, 60),
        alpha: rand(0.3, 0.8),
        phase: rand(0, Math.PI * 2),
    };
}
