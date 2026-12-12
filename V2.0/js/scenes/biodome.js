// Level 2 hub: the Bio-Dome garden. Meet Bio-Bot, then head to the Garden
// Bench and the Terra-Vault (Ratio can fast-travel you there).
import { WorldScene } from './scene.js';
import { BIOBOT_REBOOT_MS, H } from '../config.js';
import { World, overlaps } from '../engine/world.js';
import { analytics } from '../engine/analytics.js';
import { rand } from '../engine/fx.js';
import { checkReboot, rebootLeft, drawBioBot, drawRebootRing, formatTime } from './ecology.js';

const BIOBOT = { x: 650, y: 640, w: 96 };
const BIOBOT_FEET = { x: 662, y: 742, w: 72, h: 36 };
const FOUNTAIN = { x: 690, y: 430, w: 160, h: 110 };
const EXIT = { x: 660, y: 965, w: 220, h: 59 };

export class BiodomeScene extends WorldScene {
    static assets = ['biodomeBg', 'finn', 'ratioR', 'ratioL', 'bioIdle', 'bioBlink', 'bioHappy', 'bioSad', 'bioHead'];

    get stage() { return 2; }
    get header() { return 'BIO-DOME - ECOLOGY SCHOOL'; }
    get music() { return 'ecology'; }

    enter() {
        const player = this.params.from === 'bench' ? { x: 760, y: 820, face: 0 } : { x: 750, y: 850 };
        const bioRect = { x: BIOBOT.x, y: BIOBOT.y, w: BIOBOT.w, h: BIOBOT.w * 1.5 };
        this.world = new World({
            walls: [BIOBOT_FEET, FOUNTAIN],
            bounds: { minY: 300 },
            player,
            ratio: { x: player.x - 50, y: player.y + 10, following: true },
            interactables: [
                {
                    id: 'biobot',
                    name: 'Bio-Bot',
                    ...bioRect,
                    near: (p) => overlaps(p, bioRect, 24),
                    markerY: BIOBOT.y - 26,
                    prompt: () => (rebootLeft(this.p) > 0 ? 'to check on Bio-Bot' : 'to talk to Bio-Bot'),
                    priority: 1,
                },
                { id: 'exit', name: 'Exit', ...EXIT, markerY: EXIT.y - 30, prompt: 'to leave the Bio-Dome' },
                {
                    id: 'ratio',
                    name: 'Ratio',
                    rect: () => this.world.ratioRect(),
                    near: () => this.world.nearRatio(70),
                    prompt: () => (this.p.ecology.introDone ? 'to ask Ratio for a shortcut' : 'to talk to Ratio'),
                    priority: -1,
                },
            ],
        });
        this.motes = Array.from({ length: 26 }, () => ({ x: rand(0, 1536), y: rand(250, H), s: rand(0, 6), r: rand(1.5, 3) }));
    }

    objective() {
        const eco = this.p.ecology;
        if (!eco.introDone) return { text: 'Talk to Bio-Bot' };
        if (!eco.infoRead) return { text: 'Read the Holo-Bloom entry in the Terra-Vault', tip: 'Talk to Ratio to fast-travel.' };
        return { text: 'Instruct Bio-Bot at the Garden Bench', tip: 'Talk to Ratio to fast-travel.' };
    }

    update(dt) {
        super.update(dt);
        checkReboot(this);
        for (const m of this.motes) {
            m.s += dt;
            m.y -= dt * 8;
            if (m.y < 240) m.y = H;
        }
    }

    async interact(id) {
        if (id === 'biobot') return this.talkToBioBot();
        if (id === 'ratio') return this.askRatio();
        if (id === 'exit') return this.leave();
    }

    async talkToBioBot() {
        const eco = this.p.ecology;
        const left = rebootLeft(this.p);
        if (left > 0) {
            await this.say('Bio-Bot', `*SYSTEM REBOOTING... ${formatTime(left)} REMAINING.*`);
            return;
        }
        if (!eco.introDone) {
            await this.say('Ratio', 'Welcome to the Bio-Dome. Here we grow all sorts of modified plant species. The Bio-Bots take care of over 250 different species.');
            await this.say('Bio-Bot', 'GREETINGS, FRIEND. I ASSIST WITH GARDENING AND CARING FOR PLANT LIFE. I CANNOT HARM PLANTS.');
            await this.choose('Ratio', 'The Bio-Bot here will help you with your first challenge: growing a Holo-Bloom. But first, you need to learn about it.', ['Begin Challenge']);
            eco.introDone = true;
            this.game.save();
            analytics.log('ecology_challenge_start');
            this.game.goTo('workbench', {}, { duration: 0.6 });
            return;
        }
        const c = await this.choose('Bio-Bot', 'CONTINUE YOUR WORK AT THE GARDEN BENCH, FRIEND.', ['Go to the Garden Bench', 'Not yet']);
        if (c === 0) this.game.goTo('workbench', {}, { duration: 0.6 });
    }

    async askRatio() {
        const eco = this.p.ecology;
        if (!eco.introDone) {
            await this.say('Ratio', 'Go on, talk to the Bio-Bot. It does not bite. It does not even have teeth.');
            return;
        }
        const c = await this.choose('Ratio', 'Where to, friend?', ['Garden Bench', 'Terra-Vault', 'Stay here']);
        if (c === 0) this.game.goTo('workbench', {}, { duration: 0.6 });
        else if (c === 1) this.game.goTo('terravault', {}, { duration: 0.6 });
    }

    async leave() {
        const c = await this.choose('Ratio', 'Leaving already? The Holo-Bloom will not grow itself.', ['Stay and finish the challenge', 'Back to the courtyard']);
        if (c === 1) this.game.goTo('courtyard', { from: 'biodome' }, { type: 'iris', duration: 0.8 });
    }

    draw(ctx) {
        this.drawBackground(ctx, 'biodomeBg');
        // Floating pollen
        ctx.save();
        for (const m of this.motes) {
            ctx.fillStyle = `rgba(190, 255, 210, ${0.25 + 0.2 * Math.sin(m.s * 2)})`;
            ctx.beginPath();
            ctx.arc(m.x + Math.sin(m.s) * 8, m.y, m.r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        const left = rebootLeft(this.p);
        const h = BIOBOT.w * 1.5;
        this.world.drawActors(ctx, [
            {
                y: BIOBOT.y + h * 0.97,
                draw: () => {
                    drawBioBot(ctx, this.t, BIOBOT.x, BIOBOT.y, BIOBOT.w, { rebooting: left > 0 });
                    if (left > 0) drawRebootRing(ctx, BIOBOT.x + BIOBOT.w / 2, BIOBOT.y - 40, left, BIOBOT_REBOOT_MS / 1000, this.t, 24);
                },
            },
        ]);
    }
}
