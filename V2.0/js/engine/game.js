// The game: main loop, scene switching with transitions, global HUD,
// toasts, timers and save/load.
import { W, H, DEBUG, SHOW_HITBOXES, COLOR, FONT } from '../config.js';
import * as assets from './assets.js';
import { AudioManager } from './audio.js';
import { Input } from './input.js';
import { Dialogue, Cancelled } from './dialogue.js';
import { Particles, Shake, ease, approach, clamp } from './fx.js';
import * as ui from './ui.js';
import { loadProgress, saveProgress, freshProgress, clearProgress } from './save.js';
import { analytics } from './analytics.js';

const TIPS = [
    'Tip: arrow keys and Enter work too.',
    'Tip: press M to mute the music.',
    'Tip: Ratio can help you find your way.',
    'Tip: read everything carefully. Machines do exactly what you say!',
];

export class Game {
    constructor(canvas, scenes) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.ctx.imageSmoothingQuality = 'high';
        this.scenes = scenes;
        this.audio = new AudioManager();
        this.dialogue = new Dialogue(this);
        this.fx = new Particles();
        this.shaker = new Shake();
        this.input = new Input(canvas, {
            action: (a, e) => this.onAction(a, e),
            pointer: (type, x, y) => this.onPointer(type, x, y),
            gesture: () => this.audio.unlock(),
        });

        const saved = loadProgress();
        this.progress = saved || freshProgress();
        this.hasSave = !!saved;

        this.scene = null;
        this.sceneName = null;
        this.transition = null;
        this.timers = [];
        this.toasts = [];
        this.time = 0;
        this.last = 0;
        this.cursor = 'default';
        this.hud = { prompt: null, promptAlpha: 0, objKey: '', objFlash: 0, objAlpha: 0 };
        this.fps = 60;
        this.tip = TIPS[Math.floor(Math.random() * TIPS.length)];
        this.headerEl = document.getElementById('console-title');
    }

    // ---------------------------------------------------------------- loop

    boot(name, waitFor = Promise.resolve()) {
        let ready = false;
        waitFor.finally(() => (ready = true));
        const Cls = this.scenes[name];
        const keys = Cls.assets || [];
        assets.request(keys);
        this.transition = { phase: 'loading', t: 0, name, params: {}, keys, cover: 1, type: 'fade', duration: 0.6, gate: () => ready, resolve() {} };
        requestAnimationFrame((t) => this.frame(t));
    }

    frame(now) {
        const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
        this.last = now;
        if (dt > 0) this.fps = approach(this.fps, 1 / dt, 2, dt);
        this.cursor = 'default';
        this.update(dt);
        this.draw();
        requestAnimationFrame((t) => this.frame(t));
    }

    update(dt) {
        this.time += dt;
        this.updateTimers(dt);
        this.updateTransition(dt);
        if (this.scene && this.transition?.phase !== 'loading') this.scene.update(dt);
        this.dialogue.update(dt);
        this.fx.update(dt);
        this.shaker.update(dt);
        this.toasts.forEach((t) => (t.t += dt));
        this.toasts = this.toasts.filter((t) => t.t < t.life);
        if (this.scene?.saveable && !this.transition) this.progress.playTime += dt;
        this.updateHud(dt);
    }

    draw() {
        const ctx = this.ctx;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        const s = this.shaker.offset();
        ctx.translate(s.x, s.y);
        if (this.scene) {
            this.scene.draw(ctx);
            this.fx.draw(ctx);
            if (this.scene.hud) this.drawHud(ctx);
            this.scene.drawOverlay(ctx);
        }
        this.dialogue.draw(ctx);
        ctx.restore();

        this.drawToasts(ctx);
        this.drawTransition(ctx);
        if (DEBUG) this.drawDebug(ctx);
        if (this.canvas.style.cursor !== this.cursor) this.canvas.style.cursor = this.cursor;
    }

    // ------------------------------------------------------------- scenes

    /**
     * Switch scene with a transition. type: 'fade' | 'iris' | 'none'.
     * Assets for the next scene load while the screen is covered.
     */
    goTo(name, params = {}, { type = 'fade', duration = 0.5, focus = null } = {}) {
        if (this.transition) return this.transition.promise;
        const Cls = this.scenes[name];
        if (!Cls) throw new Error(`Unknown scene "${name}"`);
        const keys = Cls.assets || [];
        assets.request(keys);
        let resolve;
        const promise = new Promise((r) => (resolve = r));
        this.dialogue.cancelAll();
        if (type === 'none') {
            this.transition = { phase: 'loading', t: 0, name, params, keys, cover: 1, type: 'fade', duration: 0.25, resolve, promise };
        } else {
            const f = focus || this.scene?.focusPoint?.() || { x: W / 2, y: H / 2 };
            this.transition = { phase: 'out', t: 0, name, params, keys, cover: 0, type, duration, focus: f, resolve, promise };
        }
        return promise;
    }

    swap(name, params) {
        this.dialogue.cancelAll();
        this.cancelTimers();
        if (this.scene) {
            this.scene.alive = false;
            this.scene.exit();
        }
        this.fx.clear();
        this.input.releaseAll();
        const scene = new this.scenes[name](this, params);
        this.scene = scene;
        this.sceneName = name;
        this.hud.promptAlpha = 0;
        this.hud.prompt = null;
        if (scene.saveable) {
            this.progress.scene = name;
            this.save();
        }
        if (this.headerEl) this.headerEl.textContent = scene.header;
        document.title = scene.header === 'AI ACADEMY' ? 'AI Academy' : `${titleCase(scene.header)} | AI Academy`;
        if (scene.music) this.audio.playMusic(scene.music);
        scene.enter();
    }

    updateTransition(dt) {
        const tr = this.transition;
        if (!tr) return;
        if (tr.phase === 'out') {
            tr.t += dt / tr.duration;
            tr.cover = ease.inOutCubic(clamp(tr.t, 0, 1));
            if (tr.t >= 1) {
                tr.phase = 'loading';
                tr.t = 0;
            }
        }
        if (tr.phase === 'loading') {
            tr.t += dt;
            tr.cover = 1;
            const gateOpen = !tr.gate || tr.gate();
            if (gateOpen && assets.isLoaded(tr.keys)) {
                this.swap(tr.name, tr.params);
                tr.phase = 'in';
                tr.t = 0;
                tr.focus = this.scene.focusPoint?.() || { x: W / 2, y: H / 2 };
                if (!this.prefetching) {
                    this.prefetching = true;
                    assets.prefetch(assets.PLAY_ORDER);
                }
            }
            return;
        }
        if (tr.phase === 'in') {
            tr.t += dt / tr.duration;
            tr.cover = 1 - ease.inOutCubic(clamp(tr.t, 0, 1));
            if (tr.t >= 1) {
                this.transition = null;
                tr.resolve();
            }
        }
    }

    drawTransition(ctx) {
        const tr = this.transition;
        if (!tr || tr.cover <= 0.001) return;
        ctx.save();
        if (tr.type === 'iris' && tr.phase !== 'loading') {
            const f = tr.focus || { x: W / 2, y: H / 2 };
            const maxR = Math.hypot(Math.max(f.x, W - f.x), Math.max(f.y, H - f.y));
            const r = Math.max(0.01, maxR * (1 - tr.cover));
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.rect(0, 0, W, H);
            ctx.arc(f.x, f.y, r, 0, Math.PI * 2, true);
            ctx.fill('evenodd');
            if (r > 2) {
                ctx.strokeStyle = 'rgba(0, 255, 255, 0.5)';
                ctx.lineWidth = 3;
                ctx.shadowColor = COLOR.cyan;
                ctx.shadowBlur = 16;
                ctx.beginPath();
                ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
                ctx.stroke();
            }
        } else {
            ctx.fillStyle = `rgba(0, 0, 0, ${tr.cover})`;
            ctx.fillRect(0, 0, W, H);
        }
        // Only show the loading screen if loading takes a noticeable moment.
        if (tr.phase === 'loading' && tr.t > 0.25) this.drawLoading(ctx, tr);
        ctx.restore();
    }

    drawLoading(ctx, tr) {
        const p = assets.progress(tr.keys);
        const a = clamp((tr.t - 0.25) / 0.3, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        const dots = '.'.repeat(1 + (Math.floor(this.time * 3) % 3));
        ui.text(ctx, `LOADING${dots}`, W / 2 - 150, H / 2 - 30, { font: `30px ${FONT.pixel}`, color: COLOR.cyan, glow: 14 });
        const bw = 460;
        ui.roundRect(ctx, W / 2 - bw / 2, H / 2 + 10, bw, 18, 9);
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.6)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ui.roundRect(ctx, W / 2 - bw / 2 + 4, H / 2 + 14, Math.max(10, (bw - 8) * p), 10, 5);
        ctx.fillStyle = COLOR.cyan;
        ctx.shadowColor = COLOR.cyan;
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
        ui.text(ctx, this.tip, W / 2, H / 2 + 90, { font: `18px ${FONT.mono}`, color: COLOR.muted, align: 'center' });
        ctx.restore();
    }

    // --------------------------------------------------------------- input

    onAction(action, e) {
        if (action === 'mute') {
            this.toggleMute();
            return;
        }
        if (this.transition) return;
        if (e.repeat && (action === 'interact' || action === 'back')) return;
        if (this.dialogue.active) {
            this.dialogue.handleAction(action);
            return;
        }
        this.scene?.handleAction(action, e);
    }

    onPointer(type, x, y) {
        if (this.transition) return;
        if (this.dialogue.visible && this.dialogue.handlePointer(type, x, y)) return;
        if (this.dialogue.active) return;
        this.scene?.handlePointer(type, x, y);
    }

    // ----------------------------------------------------------------- hud

    updateHud(dt) {
        const sc = this.scene;
        const h = this.hud;
        const prompt = sc?.hud && !this.dialogue.visible && !sc.modal && !this.transition ? sc.prompt() : null;
        if (prompt) h.prompt = prompt;
        h.promptAlpha = approach(h.promptAlpha, prompt ? 1 : 0, 14, dt);
        const obj = sc?.hud ? sc.objective() : null;
        const key = obj ? obj.text : '';
        if (key !== h.objKey) {
            if (h.objKey && key) {
                h.objFlash = 1;
                this.audio.sfx('chime', { pitch: 1318 });
            }
            h.objKey = key;
        }
        h.obj = obj;
        h.objFlash = Math.max(0, h.objFlash - dt * 0.8);
        h.objAlpha = approach(h.objAlpha, obj && !sc?.modal ? 1 : 0, 8, dt);
    }

    drawHud(ctx) {
        const sc = this.scene;
        ui.progressBar(ctx, sc.stage, this.time);
        ui.objectiveCard(ctx, this.hud.obj, this.hud.objAlpha, this.hud.objFlash);
        if (this.hud.promptAlpha > 0.01 && this.hud.prompt) ui.promptBar(ctx, this.hud.prompt, this.hud.promptAlpha);
        if (sc.world && this.hud.promptAlpha > 0.5) sc.world.drawNearbyMarker(ctx, this.time);
    }

    toast(message, color = COLOR.cyan) {
        this.toasts.push({ text: message, color, t: 0, life: 2.4 });
        if (this.toasts.length > 3) this.toasts.shift();
    }

    drawToasts(ctx) {
        this.toasts.forEach((t, i) => {
            const inK = ease.outBack(clamp(t.t / 0.3, 0, 1));
            const outK = clamp((t.life - t.t) / 0.4, 0, 1);
            const y = 84 + i * 50 - (1 - inK) * 30;
            ctx.save();
            ctx.globalAlpha = Math.min(inK, outK);
            const font = `bold 19px ${FONT.mono}`;
            const w = ui.measure(ctx, t.text, font) + 44;
            ui.roundRect(ctx, W / 2 - w / 2, y, w, 40, 10);
            ctx.fillStyle = 'rgba(5, 15, 25, 0.9)';
            ctx.fill();
            ctx.strokeStyle = t.color;
            ctx.lineWidth = 2;
            ctx.shadowColor = t.color;
            ctx.shadowBlur = 12;
            ctx.stroke();
            ctx.shadowBlur = 0;
            ui.text(ctx, t.text, W / 2, y + 21, { font, color: t.color, align: 'center', baseline: 'middle' });
            ctx.restore();
        });
    }

    drawDebug(ctx) {
        if (SHOW_HITBOXES && this.scene?.world) this.scene.world.drawDebug(ctx);
        ui.text(ctx, `${Math.round(this.fps)} fps · ${this.sceneName}`, W - 12, H - 12, {
            font: '14px monospace',
            color: '#0F0',
            align: 'right',
        });
    }

    // -------------------------------------------------------------- helpers

    /** Promise that resolves after `seconds` of game time (cancelled on scene change). */
    wait(seconds) {
        return new Promise((resolve, reject) => this.timers.push({ t: seconds, resolve, reject }));
    }

    updateTimers(dt) {
        if (!this.timers.length) return;
        const due = [];
        this.timers = this.timers.filter((t) => {
            t.t -= dt;
            if (t.t <= 0) {
                due.push(t);
                return false;
            }
            return true;
        });
        due.forEach((t) => t.resolve());
    }

    cancelTimers() {
        const pending = this.timers;
        this.timers = [];
        pending.forEach((t) => t.reject(new Cancelled()));
    }

    shake(magnitude, duration) {
        this.shaker.add(magnitude, duration);
    }

    toggleMute() {
        const muted = this.audio.toggleMute();
        this.toast(muted ? 'Sound off' : 'Sound on', COLOR.muted);
    }

    // ---------------------------------------------------------- save/load

    save(manual = false) {
        if (manual && !this.scene?.saveable) {
            this.toast('Start playing first!', COLOR.muted);
            return;
        }
        if (!saveProgress(this.progress)) {
            if (manual) this.toast('Could not save (storage blocked)', COLOR.danger);
            return;
        }
        this.hasSave = true;
        if (manual) {
            this.toast('Game saved!', COLOR.success);
            this.audio.sfx('chime');
        }
    }

    loadSaved() {
        const saved = loadProgress();
        if (!saved) {
            this.toast('No saved game yet', COLOR.muted);
            return;
        }
        this.progress = saved;
        this.toast('Save loaded', COLOR.success);
        this.goTo(saved.scene);
    }

    newGame() {
        clearProgress();
        this.progress = freshProgress();
        this.hasSave = false;
        analytics.log('new_game');
        this.goTo('intro');
    }

    resetToTitle() {
        clearProgress();
        this.progress = freshProgress();
        this.hasSave = false;
        this.goTo('title', {}, { duration: 0.8 });
    }
}

function titleCase(s) {
    return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
