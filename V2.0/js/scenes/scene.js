// Base classes for scenes.
import { W, H } from '../config.js';
import { Cancelled } from '../engine/dialogue.js';
import { center } from '../engine/world.js';
import * as assets from '../engine/assets.js';

export class Scene {
    /** Image keys this scene needs before it can be shown. */
    static assets = [];

    constructor(game, params = {}) {
        this.game = game;
        this.params = params;
        this.alive = true;
        this.busy = false;
        this.modal = null;
        this.t = 0;
    }

    // Overridable properties
    get saveable() { return false; }
    get hud() { return false; }
    get stage() { return 0; }
    get header() { return 'AI ACADEMY'; }
    get music() { return 'start'; }

    /** Shorthand for the saved progress object. */
    get p() { return this.game.progress; }

    enter() {}
    exit() {}
    objective() { return null; }
    prompt() { return null; }
    onAction() {}
    onPointer() {}
    draw() {}

    update(dt) {
        this.t += dt;
        if (this.modal) {
            this.modal.update(dt);
            if (this.modal.dead) this.modal = null;
        }
    }

    drawOverlay(ctx) {
        if (this.modal) this.modal.draw(ctx);
    }

    handleAction(action, e) {
        if (this.modal && !this.modal.closing) {
            this.modal.handleAction(action, e);
            return;
        }
        this.onAction(action, e);
    }

    handlePointer(type, x, y) {
        if (this.modal && !this.modal.closing) {
            this.modal.handlePointer?.(type, x, y);
            return;
        }
        this.onPointer(type, x, y);
    }

    /** Show a modal (panel/minigame) and wait for its result. */
    openModal(modal) {
        this.modal = modal;
        return modal.promise;
    }

    /**
     * Run a story script. Only one runs at a time; scripts cut short by a
     * scene change end quietly.
     */
    run(script) {
        if (this.busy) return;
        this.busy = true;
        Promise.resolve()
            .then(script)
            .catch((err) => {
                if (!(err instanceof Cancelled)) console.error(err);
            })
            .finally(() => {
                this.busy = false;
            });
    }

    say(speaker, text, opts) { return this.game.dialogue.say(speaker, text, opts); }
    choose(speaker, text, options, opts) { return this.game.dialogue.choose(speaker, text, options, opts); }
    sayAI(event, vars) { return this.game.dialogue.sayAI(event, vars); }
    wait(seconds) { return this.game.wait(seconds); }
    sfx(name, opts) { this.game.audio.sfx(name, opts); }

    drawBackground(ctx, key) {
        if (!assets.draw(ctx, key, 0, 0, W, H)) {
            ctx.fillStyle = '#051525';
            ctx.fillRect(0, 0, W, H);
        }
    }
}

/** A scene where the player walks around. Subclasses set `this.world`. */
export class WorldScene extends Scene {
    get saveable() { return true; }
    get hud() { return true; }

    canMove() {
        return !this.busy && !this.modal && !this.game.dialogue.active && !this.game.transition;
    }

    update(dt) {
        super.update(dt);
        this.world.update(dt, this.game.input, this.canMove());
    }

    focusPoint() {
        return center(this.world.player);
    }

    prompt() {
        const it = this.world.nearby;
        if (!it) return null;
        const p = typeof it.prompt === 'function' ? it.prompt() : it.prompt;
        return p || `to interact with ${it.name}`;
    }

    onAction(action) {
        if (action === 'interact' && this.canMove() && this.world.nearby) {
            const id = this.world.nearby.id;
            this.run(() => this.interact(id));
        }
    }

    /** Override: handle pressing E on interactable `id`. */
    async interact() {}
}
