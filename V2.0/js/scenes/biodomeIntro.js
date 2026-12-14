// Short welcome card when entering the Bio-Dome for the first time.
import { Scene } from './scene.js';
import { W, H } from '../config.js';
import * as assets from '../engine/assets.js';
import { rand } from '../engine/fx.js';

export class BiodomeIntroScene extends Scene {
    static assets = ['transitionBg', 'ratioR'];

    get saveable() { return true; }
    get header() { return 'ENTERING BIO-DOME'; }
    get music() { return 'ecology'; }

    enter() {
        this.spores = Array.from({ length: 40 }, () => ({
            x: rand(0, W),
            y: rand(0, H),
            r: rand(1.5, 4),
            vy: rand(-18, -6),
            sway: rand(0, Math.PI * 2),
            hue: Math.random() < 0.5 ? '160, 255, 200' : '120, 230, 255',
        }));
        this.run(async () => {
            await this.wait(0.6);
            await this.choose(
                'Ratio',
                'Welcome to the Bio-Dome, friend. This is where we study the ecology of modified plant species. Go talk to the Bio-Bot over there.',
                ['Continue to Bio-Dome'],
            );
            this.game.goTo('biodome', {}, { duration: 0.6 });
        });
    }

    update(dt) {
        super.update(dt);
        for (const s of this.spores) {
            s.y += s.vy * dt;
            s.sway += dt;
            if (s.y < -10) {
                s.y = H + 10;
                s.x = rand(0, W);
            }
        }
    }

    draw(ctx) {
        // Slow push-in on the background.
        const z = 1 + Math.min(this.t, 20) * 0.004;
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.scale(z, z);
        ctx.translate(-W / 2, -H / 2);
        if (!assets.draw(ctx, 'transitionBg', 0, 0, W, H)) this.drawBackground(ctx, 'transitionBg');
        ctx.restore();
        ctx.save();
        for (const s of this.spores) {
            const x = s.x + Math.sin(s.sway) * 10;
            ctx.fillStyle = `rgba(${s.hue}, ${0.35 + 0.25 * Math.sin(s.sway * 2)})`;
            ctx.beginPath();
            ctx.arc(x, s.y, s.r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
}
