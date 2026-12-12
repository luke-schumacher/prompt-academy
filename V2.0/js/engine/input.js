// Keyboard and pointer input, mapped to a small set of actions so every
// screen accepts WASD *and* arrow keys, E *and* Enter/Space, and mouse clicks.
import { W, H } from '../config.js';

const KEYMAP = {
    w: 'up',
    arrowup: 'up',
    s: 'down',
    arrowdown: 'down',
    a: 'left',
    arrowleft: 'left',
    d: 'right',
    arrowright: 'right',
    e: 'interact',
    enter: 'interact',
    ' ': 'interact',
    escape: 'back',
    m: 'mute',
};

export class Input {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {{action: Function, pointer: Function, gesture: Function}} handlers
     */
    constructor(canvas, handlers) {
        this.canvas = canvas;
        this.handlers = handlers;
        this.held = { up: false, down: false, left: false, right: false };

        window.addEventListener('keydown', (e) => this.onKeyDown(e));
        window.addEventListener('keyup', (e) => this.onKeyUp(e));
        window.addEventListener('blur', () => this.releaseAll());
        document.addEventListener('visibilitychange', () => this.releaseAll());
        canvas.addEventListener('pointermove', (e) => this.onPointer('move', e));
        canvas.addEventListener('pointerdown', (e) => this.onPointer('down', e));
        canvas.addEventListener('pointerleave', (e) => this.onPointer('leave', e));
    }

    get axis() {
        const h = this.held;
        return { x: (h.right ? 1 : 0) - (h.left ? 1 : 0), y: (h.down ? 1 : 0) - (h.up ? 1 : 0) };
    }

    releaseAll() {
        for (const k of Object.keys(this.held)) this.held[k] = false;
    }

    onKeyDown(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const key = e.key.toLowerCase();
        const action = KEYMAP[key];
        if (!action) return;
        // Let focused buttons/links handle their own Enter/Space.
        const tag = e.target?.tagName;
        if ((tag === 'BUTTON' || tag === 'A' || tag === 'INPUT') && (key === 'enter' || key === ' ')) return;
        e.preventDefault();
        this.handlers.gesture?.();
        if (action in this.held) this.held[action] = true;
        this.handlers.action(action, { repeat: e.repeat, key });
    }

    onKeyUp(e) {
        const action = KEYMAP[e.key.toLowerCase()];
        if (action && action in this.held) this.held[action] = false;
    }

    onPointer(type, e) {
        const r = this.canvas.getBoundingClientRect();
        const x = ((e.clientX - r.left) * W) / r.width;
        const y = ((e.clientY - r.top) * H) / r.height;
        if (type === 'down') {
            this.handlers.gesture?.();
            this.canvas.focus({ preventScroll: true });
        }
        this.handlers.pointer(type, x, y);
    }
}
