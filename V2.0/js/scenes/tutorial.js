// Tutorial: meet Ratio, sync up, and talk the Academy door into opening by
// building a command from three parts: who it is, what is true, what to do.
// These are the same three parts as a system prompt.
import { WorldScene } from './scene.js';
import { W, H, COLOR } from '../config.js';
import * as assets from '../engine/assets.js';
import { World, overlaps } from '../engine/world.js';
import { SlotPanel } from '../engine/slotPanel.js';
import { analytics } from '../engine/analytics.js';
import { shuffle, clamp } from '../engine/fx.js';

// Corridor up the stairs (boundaries tuned in the original version).
const WALLS = [
    { x: 40, y: 0, w: 600, h: H },
    { x: 910, y: 0, w: 600, h: H },
    { x: 0, y: 350, w: W, h: 200 },
];
const RATIO_START = { x: 750, y: 700 };
const DOOR = { x: 640, y: 540, w: 270, h: 110 };

/** Keep the option texts in sync with netlify/functions/ai-dialogue.js. */
export const DOOR_PARTS = [
    {
        label: 'WHO IT IS',
        correct: 'door',
        event: 'door_wrong_identity',
        options: [
            { id: 'door', text: 'Act like a door,' },
            { id: 'wall', text: 'Act like a wall,', reaction: '*The door stiffens... It is now a very convincing wall.*' },
            { id: 'king', text: 'Act like a king,', reaction: "*The door clears its throat. 'Kneel before me, peasant!' It does not open.*" },
            { id: 'please', text: 'Pretty please,', reaction: "*A polite little hum... but the door still doesn't know what it is.*" },
        ],
    },
    {
        label: 'WHAT IS TRUE',
        correct: 'unlocked',
        event: 'door_wrong_state',
        options: [
            { id: 'unlocked', text: 'you are unlocked,' },
            { id: 'locked', text: 'you are locked,', reaction: '*Click. The door locks itself even tighter.*' },
            { id: 'sleepy', text: 'you are sleepy,', reaction: '*The door yawns... creeeak... zzzzz.*' },
            { id: 'boss', text: 'I am the boss,', reaction: '*The door is not impressed by your job title.*' },
        ],
    },
    {
        label: 'WHAT TO DO',
        correct: 'open',
        event: 'door_wrong_action',
        options: [
            { id: 'open', text: 'now open!' },
            { id: 'close', text: 'now close!', reaction: '*The door is already closed. It looks very proud of itself.*' },
            { id: 'still', text: 'stay still.', reaction: '*The door stays perfectly still. Mission accomplished, apparently.*' },
            { id: 'joke', text: 'tell me a joke.', reaction: "*'Knock knock.' ...The door laughs at its own joke. It does not open.*" },
        ],
    },
];

export class TutorialScene extends WorldScene {
    static assets = ['doorClosed', 'doorOpen', 'finn', 'ratioR', 'ratioL'];

    get stage() { return 0; }

    enter() {
        const tut = this.p.tutorial;
        const player = { x: 745, y: 874 };
        this.world = new World({
            walls: WALLS,
            player,
            ratio: tut.synced ? { x: player.x - 50, y: player.y + 10, following: true } : { ...RATIO_START, following: false },
            interactables: [
                {
                    id: 'ratio',
                    name: 'Ratio',
                    rect: () => this.world.ratioRect(),
                    near: (p) => (tut.synced ? this.world.nearRatio(70) : overlaps(p, this.world.ratioRect(18), 0)),
                    prompt: 'to talk to Ratio',
                    priority: tut.synced ? -1 : 1,
                },
                {
                    id: 'door',
                    name: 'Academy Entrance',
                    ...DOOR,
                    markerY: 470,
                    prompt: () => (!tut.synced ? 'to inspect the door' : tut.doorOpen ? 'to enter the Academy' : 'to command the door'),
                },
            ],
        });
        this.doorFade = tut.doorOpen ? 1 : 0;
        this.lastValues = null;

        if (!tut.controlsExplained) {
            this.run(async () => {
                await this.wait(0.5);
                await this.choose('Tutorial', 'Use W/A/S/D (or the arrow keys) to move your character. Press E to interact with objects and characters.', ['Got it!']);
                tut.controlsExplained = true;
                this.game.save();
            });
        }
    }

    objective() {
        const tut = this.p.tutorial;
        if (!tut.synced) return { text: 'Talk to the floating robot on the stairs' };
        if (!tut.doorOpen) return { text: 'Get the Academy door to open', tip: 'Tell it who it is, what is true, and what to do.' };
        return { text: 'Enter the Academy' };
    }

    update(dt) {
        super.update(dt);
        const r = this.world.ratio;
        if (!this.p.tutorial.synced) {
            // Ratio keeps an eye on the newcomer.
            r.dir = this.world.player.x + 30 < r.x + r.w / 2 ? 'left' : 'right';
        }
        if (this.p.tutorial.doorOpen) this.doorFade = clamp(this.doorFade + dt / 0.9, 0, 1);
    }

    async interact(id) {
        if (id === 'ratio') await this.talkToRatio();
        else if (id === 'door') await this.useDoor();
    }

    // --------------------------------------------------------------- Ratio

    async talkToRatio() {
        const tut = this.p.tutorial;
        if (tut.synced) {
            await this.say('Ratio', tut.doorOpen ? 'Well? In you go.' : "Go on, the door's right up there. Tell it what it is, what's true, and what to do.");
            return;
        }
        if (tut.syncStep === 0) {
            const c = await this.choose('Ratio', 'Wait... Who on earth are you? What are you doing here?', ['I am just a human...', "I'm... not really sure."]);
            if (c === 1) await this.sayAI('ratio_unsure');
            tut.syncStep = 1;
            this.game.save();
        }
        while (!tut.synced) {
            const c = await this.choose('Ratio', 'Never mind... I was about to head inside. Sync with me if you want to come.', [
                "Okay, let's sync.",
                'Emmmm, no, that sounds weird.',
            ]);
            if (c === 0) {
                this.sync();
                await this.sayAI('ratio_synced');
            } else {
                await this.sayAI('ratio_refuse_sync');
            }
        }
    }

    sync() {
        const tut = this.p.tutorial;
        const { player, ratio } = this.world;
        tut.synced = true;
        ratio.following = true;
        const ratioIt = this.world.interactables.find((i) => i.id === 'ratio');
        ratioIt.priority = -1;
        this.sfx('sync');
        // A little stream of light from Ratio to the player.
        const rx = ratio.x + ratio.w / 2;
        const ry = ratio.y + ratio.h / 2;
        const px = player.x + player.w / 2;
        const py = player.y + player.h / 2;
        for (let i = 0; i <= 10; i++) {
            const t = i / 10;
            this.game.fx.burst(rx + (px - rx) * t, ry + (py - ry) * t, {
                count: 3,
                colors: [COLOR.cyan, '#FFFFFF'],
                speed: [10, 40],
                life: [0.4, 0.9],
                shape: 'spark',
                size: [2, 4],
            });
        }
        this.game.fx.burst(rx, ry, { count: 18, colors: [COLOR.cyan, '#B0FFFF'], speed: [80, 200], life: [0.4, 0.8] });
        analytics.log('ratio_synced');
        this.game.save();
    }

    // ---------------------------------------------------------------- door

    async useDoor() {
        const tut = this.p.tutorial;
        if (tut.doorOpen) {
            analytics.log('tutorial_complete', { doorAttempts: this.p.stats.doorAttempts });
            this.game.goTo('courtyard', {}, { type: 'iris', duration: 0.8, focus: { x: DOOR.x + DOOR.w / 2, y: 470 } });
            return;
        }
        if (!tut.synced) {
            await this.say('Door', "*The huge door doesn't even creak. Maybe that floating robot knows something about it.*");
            return;
        }
        if (!tut.doorHintShown) {
            this.sfx('error');
            this.game.shake(5, 0.3);
            await this.say('Door', 'ERROR. COMMAND NOT UNDERSTOOD.');
            await this.sayAI('door_first_error');
            tut.doorHintShown = true;
            this.game.save();
        }

        for (;;) {
            const values = await this.openModal(this.makePanel(this.lastValues));
            if (!values) return; // closed with ESC
            this.lastValues = values;
            this.p.stats.doorAttempts += 1;
            const wrong = values.findIndex((id, i) => id !== DOOR_PARTS[i].correct);
            analytics.log('door_attempt', { values, correct: wrong < 0, attempt: this.p.stats.doorAttempts });
            if (wrong < 0) {
                await this.openDoor();
                return;
            }
            const part = DOOR_PARTS[wrong];
            const choice = part.options.find((o) => o.id === values[wrong]);
            this.sfx('error');
            this.game.shake(4, 0.25);
            await this.say('Door', choice.reaction);
            await this.sayAI(part.event, { choice: choice.text });
        }
    }

    makePanel(previous) {
        return new SlotPanel(this.game, {
            title: 'DOOR COMMAND',
            x: 358,
            y: 150,
            w: 820,
            labelWidth: 230,
            rows: DOOR_PARTS.map((part, i) => ({ label: part.label, parts: [{ slot: i }] })),
            slots: DOOR_PARTS.map((part, i) => ({
                options: shuffle(part.options).map(({ id, text }) => ({ id, text })),
                value: previous ? previous[i] : null,
            })),
            preview: (texts) => `"${texts.map((t) => t ?? '____').join(' ')}"`,
            submitText: 'SPEAK',
            hint: 'A/D change  ·  W/S move  ·  E next / speak  ·  ESC close',
        });
    }

    async openDoor() {
        const tut = this.p.tutorial;
        tut.doorOpen = true;
        this.doorFade = 0;
        this.sfx('door');
        this.game.shake(7, 0.9);
        this.game.fx.burst(DOOR.x + DOOR.w / 2, DOOR.y + 20, {
            count: 30,
            colors: ['#BBAA99', '#887766', '#DDCCBB'],
            speed: [30, 110],
            life: [0.6, 1.3],
            spreadX: 220,
            gravity: -20,
            shape: 'square',
            glow: false,
        });
        analytics.log('door_opened', { attempts: this.p.stats.doorAttempts });
        this.game.save();
        await this.wait(0.9);
        await this.say('Door', '*With a deep groan, the door swings open.*');
        await this.sayAI('door_opened');
    }

    // ------------------------------------------------------------- drawing

    draw(ctx) {
        this.drawBackground(ctx, 'doorClosed');
        if (this.doorFade > 0) {
            ctx.save();
            ctx.globalAlpha = this.doorFade;
            assets.draw(ctx, 'doorOpen', 0, 0, W, H);
            ctx.restore();
            // Warm light spilling out of the open doorway.
            const glow = 0.25 + 0.1 * Math.sin(this.t * 2);
            const g = ctx.createRadialGradient(775, 470, 10, 775, 470, 260);
            g.addColorStop(0, `rgba(255, 220, 150, ${glow * this.doorFade})`);
            g.addColorStop(1, 'rgba(255, 220, 150, 0)');
            ctx.fillStyle = g;
            ctx.fillRect(500, 200, 550, 550);
        }
        this.world.drawActors(ctx);
    }
}
