// "Resonance tuning" minigame used to pick up GARY's chips. Each chip has its
// own twist:
//   Brain Chip       – memory: watch the pattern, then repeat it unseen.
//   Language Chip    – timing: press each arrow on the beat.
//   Personality Chip – mirror: left and right are swapped.
// A mistake knocks you back one step (not to the very start).
import { W, H, FONT, COLOR, REDUCED_MOTION } from '../config.js';
import * as assets from '../engine/assets.js';
import { Particles, approach, ease, clamp } from '../engine/fx.js';
import { panel, text, wrap, roundRect, arrow, keycap, DIR_ANGLE } from '../engine/ui.js';

export const CHIPS = {
    brain: {
        name: 'Brain Chip',
        color: '#FFD700',
        image: 'chipBrain',
        mode: 'memory',
        badge: 'MEMORY',
        how: 'Watch the pattern closely. Then repeat it from memory!',
    },
    language: {
        name: 'Language Chip',
        color: '#00BFFF',
        image: 'chipLanguage',
        mode: 'timing',
        badge: 'ON THE BEAT',
        how: 'Press each arrow ON THE BEAT, just as the ring touches the circle.',
        pattern: ['up', 'left', 'down', 'right', 'up', 'left', 'down', 'right'],
    },
    personality: {
        name: 'Personality Chip',
        color: '#FF69B4',
        image: 'chipPersonality',
        mode: 'mirror',
        badge: 'MIRRORED ⇄',
        how: 'This chip is mirrored: press LEFT for → and RIGHT for ←. Up and down stay the same.',
        pattern: ['up', 'right', 'down', 'left', 'up', 'right', 'down', 'left'],
    },
};

const DIRS = ['up', 'down', 'left', 'right'];
const MIRROR = { up: 'up', down: 'down', left: 'right', right: 'left' };
const SHOW_STEP = 0.55; // seconds per arrow while showing the memory pattern
const BEAT = 0.85; // seconds per beat (timing chip)
const WINDOW = 0.2; // +/- seconds that count as "on the beat"

function memoryPattern() {
    // Six arrows, never three of the same in a row.
    const out = [];
    while (out.length < 6) {
        const d = DIRS[Math.floor(Math.random() * 4)];
        if (out.length >= 2 && out[out.length - 1] === d && out[out.length - 2] === d) continue;
        out.push(d);
    }
    return out;
}

export class Resonance {
    constructor(game, chipId) {
        this.game = game;
        this.chip = CHIPS[chipId];
        this.pattern = this.chip.mode === 'memory' ? memoryPattern() : this.chip.pattern;
        this.index = 0;
        this.phase = 'intro'; // intro → (show →) input → done
        this.phaseT = 0;
        this.t = 0;
        this.open = 0;
        this.closing = false;
        this.dead = false;
        this.feedback = null;
        this.hitFlash = new Array(this.pattern.length).fill(0);
        this.shakeT = 0;
        this.beatT = 0;
        this.lastBeat = -1;
        this.lastHitBeat = -99;
        this.mistakes = 0;
        this.fx = new Particles();
        this.promise = new Promise((resolve) => (this.resolve = resolve));
    }

    close(result) {
        if (this.closing) return;
        this.closing = true;
        this.resolve(result);
    }

    // ---------------------------------------------------------------- flow

    start() {
        this.game.audio.sfx('confirm');
        if (this.chip.mode === 'memory') this.beginShow();
        else this.setPhase('input');
        if (this.chip.mode === 'timing') {
            this.beatT = 0;
            this.lastBeat = -1;
        }
    }

    setPhase(p) {
        this.phase = p;
        this.phaseT = 0;
    }

    beginShow() {
        this.setPhase('show');
        this.shown = -1;
    }

    expected() {
        const d = this.pattern[this.index];
        return this.chip.mode === 'mirror' ? MIRROR[d] : d;
    }

    press(dir) {
        if (this.phase !== 'input') return;
        const audio = this.game.audio;
        if (this.chip.mode === 'timing') {
            const beatNo = Math.round(this.beatT / BEAT);
            const offset = this.beatT - beatNo * BEAT; // <0 early, >0 late
            if (dir !== this.expected()) return this.miss('WRONG ARROW!');
            if (Math.abs(offset) > WINDOW || beatNo === this.lastHitBeat || beatNo < 1) {
                return this.miss(offset < 0 || beatNo === this.lastHitBeat || beatNo < 1 ? 'TOO EARLY!' : 'TOO LATE!');
            }
            this.lastHitBeat = beatNo;
        } else if (dir !== this.expected()) {
            const mirrorSlip = this.chip.mode === 'mirror' && dir === this.pattern[this.index] && dir !== MIRROR[dir];
            return this.miss(mirrorSlip ? 'MIRRORED! FLIP IT!' : 'WRONG ARROW!');
        }
        audio.sfx('arrow', { dir });
        this.hitFlash[this.index] = 1;
        const pos = this.arrowPos(this.index);
        this.fx.burst(pos.x, pos.y, { count: 10, colors: [this.chip.color, '#FFFFFF'], speed: [60, 170], life: [0.3, 0.6], shape: 'spark', size: [2, 4] });
        this.index += 1;
        if (this.chip.mode === 'timing' && this.index < this.pattern.length) {
            this.setFeedback(Math.abs(this.beatT - Math.round(this.beatT / BEAT) * BEAT) < 0.08 ? 'PERFECT!' : 'GOOD!', COLOR.success, 0.5);
        }
        if (this.index >= this.pattern.length) this.win();
    }

    miss(message) {
        this.game.audio.sfx('error');
        this.setFeedback(message, COLOR.danger, 0.9);
        this.shakeT = 0.35;
        this.mistakes += 1;
        this.game.progress.stats.chipMistakes += 1;
        const back = Math.max(0, this.index - 1);
        if (back < this.index) this.hitFlash[back] = -1; // red flash on the step we lost
        this.index = back;
        if (this.chip.mode === 'memory') {
            // Show the pattern again after a short beat.
            this.setPhase('replayWait');
        }
        if (this.chip.mode === 'timing') this.lastHitBeat = Math.round(this.beatT / BEAT);
    }

    win() {
        this.setPhase('done');
        this.game.audio.sfx('success');
        const c = { x: W / 2, y: 430 };
        this.fx.burst(c.x, c.y, { count: 46, colors: [this.chip.color, '#FFFFFF', COLOR.cyan], speed: [120, 420], life: [0.6, 1.3], shape: 'spark', size: [3, 6] });
        this.setFeedback('RESONANCE SYNCED!', this.chip.color, 1.6);
    }

    setFeedback(text, color, life) {
        this.feedback = { text, color, t: 0, life };
    }

    // --------------------------------------------------------------- input

    handleAction(action, e) {
        if (this.closing) return;
        if (action === 'back') {
            this.game.audio.sfx('back');
            this.close(false);
            return;
        }
        if (this.phase === 'intro') {
            if (action === 'interact') this.start();
            return;
        }
        if (e?.repeat) return;
        if (DIRS.includes(action)) this.press(action);
    }

    handlePointer(type) {
        if (this.closing) return;
        if (this.phase === 'intro') {
            this.game.cursor = 'pointer';
            if (type === 'down') this.start();
        }
    }

    // -------------------------------------------------------------- update

    update(dt) {
        this.t += dt;
        this.phaseT += dt;
        this.open = approach(this.open, this.closing ? 0 : 1, 12, dt);
        if (this.closing && this.open < 0.02) this.dead = true;
        this.shakeT = Math.max(0, this.shakeT - dt);
        this.hitFlash = this.hitFlash.map((f) => (f > 0 ? Math.max(0, f - dt * 2.5) : Math.min(0, f + dt * 2)));
        if (this.feedback) {
            this.feedback.t += dt;
            if (this.feedback.t > this.feedback.life) this.feedback = null;
        }
        this.fx.update(dt);

        if (this.phase === 'show') {
            const step = Math.floor(this.phaseT / SHOW_STEP) - 1; // short pause first
            if (step !== this.shown && step < this.pattern.length) {
                this.shown = step;
                if (step >= 0) {
                    this.game.audio.sfx('arrow', { dir: this.pattern[step] });
                    this.hitFlash[step] = 0.7;
                }
            }
            if (step >= this.pattern.length + 1) {
                this.setPhase('input');
                this.setFeedback('YOUR TURN!', COLOR.cyan, 1.0);
            }
        } else if (this.phase === 'replayWait' && this.phaseT > 0.9) {
            this.beginShow();
        } else if (this.phase === 'done' && this.phaseT > 1.4) {
            this.close(true);
        }

        if (this.chip.mode === 'timing' && (this.phase === 'input' || this.phase === 'done')) {
            this.beatT += dt;
            const beatNo = Math.floor(this.beatT / BEAT);
            if (beatNo !== this.lastBeat) {
                this.lastBeat = beatNo;
                if (this.phase === 'input') this.game.audio.sfx('beat');
            }
        }
    }

    // ------------------------------------------------------------- drawing

    arrowPos(i) {
        const n = this.pattern.length;
        const spacing = n > 6 ? 92 : 110;
        return { x: W / 2 - ((n - 1) * spacing) / 2 + i * spacing, y: 690 };
    }

    draw(ctx) {
        const k = ease.outCubic(clamp(this.open, 0, 1));
        if (k <= 0.01) return;
        const c = this.chip;
        ctx.save();
        ctx.globalAlpha = k;
        ctx.fillStyle = 'rgba(0, 4, 10, 0.88)';
        ctx.fillRect(0, 0, W, H);

        const shake = REDUCED_MOTION ? 0 : Math.sin(this.t * 70) * 9 * (this.shakeT / 0.35);
        ctx.translate(shake, (1 - k) * 30);

        // Header
        text(ctx, c.name.toUpperCase(), W / 2, 150, { font: `40px ${FONT.pixel}`, color: c.color, align: 'center', glow: 14 });
        this.drawBadge(ctx, c.badge, W / 2, 200, c.color);

        // Chip with pulsing glow
        const img = assets.img(c.image);
        const pulse = 0.5 + 0.5 * Math.sin(this.t * (this.chip.mode === 'timing' ? (Math.PI * 2) / BEAT : 3));
        const size = 150 + (this.phase === 'done' ? Math.min(40, this.phaseT * 80) : pulse * 8);
        if (img) {
            ctx.save();
            ctx.shadowColor = c.color;
            ctx.shadowBlur = 25 + pulse * 25;
            ctx.translate(W / 2, 430);
            if (this.phase === 'done') ctx.rotate(this.phaseT * 4);
            ctx.drawImage(img, -size / 2, -size / 2, size, size);
            ctx.restore();
        }
        // Resonance rings
        for (let i = 0; i < 3; i++) {
            const rt = (this.t * 0.6 + i / 3) % 1;
            ctx.save();
            ctx.globalAlpha = k * (1 - rt) * 0.45;
            ctx.strokeStyle = c.color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(W / 2, 430, 90 + rt * 120, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        if (this.phase === 'intro') this.drawIntro(ctx);
        else this.drawSequence(ctx);

        this.fx.draw(ctx);

        if (this.feedback) {
            const f = this.feedback;
            const a = clamp(f.t / 0.12, 0, 1) * clamp((f.life - f.t) / 0.25, 0, 1);
            const s = 1 + (1 - ease.outBack(clamp(f.t / 0.25, 0, 1))) * 0.4;
            ctx.save();
            ctx.globalAlpha = k * a;
            ctx.translate(W / 2, 590);
            ctx.scale(s, s);
            text(ctx, f.text, 0, 0, { font: `26px ${FONT.pixel}`, color: f.color, align: 'center', baseline: 'middle', glow: 12 });
            ctx.restore();
        }

        // Footer
        if (this.phase !== 'intro' && this.phase !== 'done') {
            text(ctx, `${this.index} / ${this.pattern.length}`, W / 2, 790, { font: `bold 22px ${FONT.mono}`, color: '#FFFFFF', align: 'center' });
        }
        text(ctx, 'ESC to leave', W - 40, H - 36, { font: `16px ${FONT.mono}`, color: COLOR.muted, align: 'right' });
        ctx.restore();
    }

    drawBadge(ctx, label, x, y, color) {
        ctx.save();
        const font = `bold 16px ${FONT.mono}`;
        ctx.font = font;
        const w = ctx.measureText(label).width + 30;
        roundRect(ctx, x - w / 2, y - 15, w, 30, 15);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
        text(ctx, label, x, y + 1, { font, color, align: 'center', baseline: 'middle' });
        ctx.restore();
    }

    drawIntro(ctx) {
        const c = this.chip;
        const w = 760;
        const x = W / 2 - w / 2;
        const y = 600;
        panel(ctx, x, y, w, 190, { border: c.color });
        text(ctx, 'TUNE THE CHIP TO PICK IT UP', W / 2, y + 42, { font: `bold 20px ${FONT.mono}`, color: c.color, align: 'center' });
        const lines = wrap(ctx, c.how, w - 80, `20px ${FONT.mono}`);
        lines.forEach((l, i) => text(ctx, l, W / 2, y + 82 + i * 28, { font: `20px ${FONT.mono}`, color: '#FFFFFF', align: 'center' }));
        const blink = 0.7 + 0.3 * Math.sin(this.t * 5);
        ctx.save();
        ctx.globalAlpha *= blink;
        text(ctx, 'Press', W / 2 - 70, y + 160, { font: `bold 20px ${FONT.mono}`, color: COLOR.yellow, align: 'center', baseline: 'middle' });
        keycap(ctx, 'E', W / 2 - 14, y + 160, { size: 30 });
        text(ctx, 'to start', W / 2 + 64, y + 160, { font: `bold 20px ${FONT.mono}`, color: COLOR.yellow, align: 'center', baseline: 'middle' });
        ctx.restore();
    }

    drawSequence(ctx) {
        const c = this.chip;
        const mode = c.mode;
        let status = '';
        if (mode === 'memory') status = this.phase === 'show' ? 'WATCH...' : this.phase === 'replayWait' ? 'WATCH AGAIN...' : 'REPEAT IT FROM MEMORY';
        else if (mode === 'timing') status = 'PRESS ON THE BEAT';
        else status = 'LEFT ↔ RIGHT ARE SWAPPED';
        if (this.phase !== 'done') text(ctx, status, W / 2, 250, { font: `bold 18px ${FONT.mono}`, color: '#AABBCC', align: 'center' });

        if (mode === 'mirror') {
            // A dashed "mirror" line through the row.
            const first = this.arrowPos(0);
            const last = this.arrowPos(this.pattern.length - 1);
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 105, 180, 0.35)';
            ctx.setLineDash([6, 8]);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(first.x - 60, first.y);
            ctx.lineTo(last.x + 60, last.y);
            ctx.stroke();
            ctx.restore();
        }

        for (let i = 0; i < this.pattern.length; i++) {
            const { x, y } = this.arrowPos(i);
            const done = i < this.index;
            const current = i === this.index && this.phase === 'input';
            const flash = this.hitFlash[i];
            let visible = true;
            if (mode === 'memory') {
                if (this.phase === 'show') visible = i <= this.shown || done;
                else visible = done;
            }
            let r = 32;
            if (current) r += Math.sin(this.t * 6) * 2.5;
            if (flash > 0) r += flash * 8;

            ctx.save();
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fillStyle = done ? c.color : flash < 0 ? `rgba(255, 60, 60, ${-flash * 0.6})` : current ? 'rgba(255, 255, 255, 0.14)' : 'rgba(90, 100, 110, 0.3)';
            if (done) {
                ctx.shadowColor = c.color;
                ctx.shadowBlur = 14;
            }
            ctx.fill();
            ctx.shadowBlur = 0;
            if (current) {
                ctx.strokeStyle = c.color;
                ctx.lineWidth = 3;
                ctx.stroke();
            }
            ctx.restore();

            if (visible) {
                arrow(ctx, x, y, DIR_ANGLE[this.pattern[i]], {
                    scale: current ? 1.6 : 1.4,
                    color: done ? '#001018' : current ? c.color : flash > 0 ? '#FFFFFF' : '#8A949E',
                    glow: done ? 0 : current || flash > 0 ? 10 : 0,
                });
            } else {
                text(ctx, '?', x, y + 2, { font: `24px ${FONT.pixel}`, color: current ? c.color : '#5A646E', align: 'center', baseline: 'middle' });
            }

            // Timing ring closing in on the current arrow.
            if (current && mode === 'timing') {
                const toNext = BEAT - (this.beatT % BEAT);
                const ringR = r + (toNext / BEAT) * 80;
                ctx.save();
                ctx.strokeStyle = c.color;
                ctx.globalAlpha *= 0.35 + 0.65 * (1 - toNext / BEAT);
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(x, y, ringR, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
            // Mirror: show which key to actually press under the current arrow.
            if (current && mode === 'mirror' && this.mistakes >= 2) {
                text(ctx, `press ${MIRROR[this.pattern[i]].toUpperCase()}`, x, y + 56, { font: `bold 14px ${FONT.mono}`, color: COLOR.muted, align: 'center' });
            }
        }

    }
}
