// The "In a world not so far from ours..." card.
import { Scene } from './scene.js';
import { W, H, FONT } from '../config.js';
import * as ui from '../engine/ui.js';
import { analytics } from '../engine/analytics.js';
import { clamp, ease } from '../engine/fx.js';

const LINES = [
    { text: 'In a world not so far from ours, you are about to', y: 120 },
    { text: 'meet different kinds of AI characters.', y: 160 },
    { text: "Some will help you. Some won't.", y: 210 },
    { text: 'Some are clever. Some… not so much.', y: 250 },
];
const STEP = 0.75;

export class IntroScene extends Scene {
    static assets = ['introBg'];

    enter() {
        this.clock = 0;
        this.leaving = false;
    }

    get allShown() {
        return this.clock >= 0.4 + LINES.length * STEP;
    }

    update(dt) {
        super.update(dt);
        this.clock += dt;
    }

    onAction(action) {
        if (action === 'interact') this.advance();
    }

    onPointer(type) {
        this.game.cursor = 'pointer';
        if (type === 'down') this.advance();
    }

    advance() {
        if (this.leaving) return;
        if (!this.allShown) {
            this.clock = 0.4 + LINES.length * STEP;
            return;
        }
        this.leaving = true;
        this.sfx('confirm');
        analytics.log('tutorial_start');
        this.game.goTo('tutorial', {}, { duration: 0.8 });
    }

    draw(ctx) {
        this.drawBackground(ctx, 'introBg');
        const bw = 825;
        const bh = 488;
        const x = (W - bw) / 2;
        const y = (H - bh) / 2;
        const appear = ease.outBack(clamp(this.clock / 0.5, 0, 1));
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.scale(0.9 + 0.1 * appear, 0.9 + 0.1 * appear);
        ctx.translate(-W / 2, -H / 2);
        ctx.globalAlpha = clamp(this.clock / 0.35, 0, 1);
        ui.panel(ctx, x, y, bw, bh, { glow: 18, opacity: 0.86 });

        LINES.forEach((line, i) => {
            const a = clamp((this.clock - 0.4 - i * STEP) / 0.5, 0, 1);
            if (a <= 0) return;
            ctx.save();
            ctx.globalAlpha = a;
            ui.text(ctx, line.text, W / 2, y + line.y + (1 - ease.outCubic(a)) * 12, {
                font: `24px ${FONT.mono}`,
                color: '#FFFFFF',
                align: 'center',
            });
            ctx.restore();
        });

        if (this.allShown) {
            const a = clamp((this.clock - 0.4 - LINES.length * STEP) / 0.4, 0, 1);
            const pulse = 0.75 + 0.25 * Math.sin(this.t * 4);
            ctx.globalAlpha = a * pulse;
            ui.text(ctx, 'Press [E] to play!', W / 2, y + 350, {
                font: `bold 28px ${FONT.mono}`,
                color: '#FFFF00',
                align: 'center',
                glow: 10,
            });
        }
        ctx.restore();
    }
}
