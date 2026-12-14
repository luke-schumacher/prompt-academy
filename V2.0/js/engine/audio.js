// Music (crossfading between the two tracks) plus small synthesized sound
// effects. The effects are generated with WebAudio, so no new audio files.

const TRACKS = {
    start: 'assets/audio/Pixel_Paradise_Start_Level1_2.mp3',
    ecology: 'assets/audio/Pixel_Paradise_ecology.mp3',
};
const MUSIC_VOLUME = 0.25;
const SFX_VOLUME = 0.5;
const MUTE_KEY = 'promptAcademy.muted';

const DIR_PITCH = { up: 659, right: 784, down: 523, left: 587 };

export class AudioManager {
    constructor() {
        this.muted = localStorage.getItem(MUTE_KEY) === '1';
        this.unlocked = false;
        this.ctx = null;
        this.master = null;
        this.tracks = {};
        this.current = null;
        this.wanted = null;
        this.listeners = new Set();
    }

    /** Browsers only allow audio after a user gesture; call this on the first one. */
    unlock() {
        if (this.unlocked) {
            if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
            return;
        }
        this.unlocked = true;
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AC();
            this.master = this.ctx.createGain();
            this.master.gain.value = this.muted ? 0 : SFX_VOLUME;
            this.master.connect(this.ctx.destination);
        } catch {
            this.ctx = null;
        }
        if (this.wanted) {
            const name = this.wanted;
            this.current = null;
            this.playMusic(name);
        }
    }

    onChange(fn) {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    track(name) {
        if (!this.tracks[name]) {
            const el = new Audio(TRACKS[name]);
            el.loop = true;
            el.preload = 'auto';
            el.volume = 0;
            this.tracks[name] = el;
        }
        return this.tracks[name];
    }

    playMusic(name) {
        if (!TRACKS[name]) return;
        this.wanted = name;
        if (!this.unlocked || this.current === name) return;
        const prev = this.current ? this.tracks[this.current] : null;
        this.current = name;
        const next = this.track(name);
        if (prev) this.fade(prev, 0, 1.2, () => prev.pause());
        next.play().catch(() => {});
        this.fade(next, this.muted ? 0 : MUSIC_VOLUME, 1.6);
    }

    fade(el, to, seconds, done) {
        clearInterval(el._fade);
        const from = el.volume;
        const start = performance.now();
        // setInterval keeps fading even when the tab is in the background.
        el._fade = setInterval(() => {
            const t = Math.min(1, (performance.now() - start) / (seconds * 1000));
            el.volume = Math.max(0, Math.min(1, from + (to - from) * t));
            if (t >= 1) {
                clearInterval(el._fade);
                done?.();
            }
        }, 30);
    }

    setMuted(muted) {
        this.muted = muted;
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
        if (this.master) this.master.gain.value = muted ? 0 : SFX_VOLUME;
        const cur = this.current && this.tracks[this.current];
        if (cur) this.fade(cur, muted ? 0 : MUSIC_VOLUME, 0.3);
        this.listeners.forEach((fn) => fn(muted));
    }

    toggleMute() {
        this.setMuted(!this.muted);
        return this.muted;
    }

    // ------------------------------------------------------------------ sfx

    tone({ freq = 440, type = 'square', dur = 0.08, vol = 0.2, attack = 0.005, slide = null, delay = 0 }) {
        const ctx = this.ctx;
        const t0 = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(vol, t0 + attack);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(gain).connect(this.master);
        osc.start(t0);
        osc.stop(t0 + dur + 0.05);
    }

    noise({ dur = 0.3, vol = 0.2, freq = 800, type = 'lowpass', delay = 0 }) {
        const ctx = this.ctx;
        const t0 = ctx.currentTime + delay;
        const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
        const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = freq;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(vol, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(filter).connect(gain).connect(this.master);
        src.start(t0);
    }

    sfx(name, opts = {}) {
        if (!this.ctx || this.muted) return;
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        try {
            this.play(name, opts);
        } catch {
            /* never let a sound effect break the game */
        }
    }

    play(name, opts) {
        switch (name) {
            case 'blip':
                this.tone({ freq: opts.pitch || 520, type: 'square', dur: 0.035, vol: 0.035 });
                break;
            case 'move':
                this.tone({ freq: 700, type: 'square', dur: 0.04, vol: 0.05 });
                break;
            case 'confirm':
                this.tone({ freq: 880, type: 'square', dur: 0.05, vol: 0.06 });
                this.tone({ freq: 1320, type: 'square', dur: 0.06, vol: 0.05, delay: 0.045 });
                break;
            case 'back':
                this.tone({ freq: 520, type: 'square', dur: 0.06, vol: 0.05, slide: 330 });
                break;
            case 'error':
                this.tone({ freq: 180, type: 'sawtooth', dur: 0.28, vol: 0.12, slide: 90 });
                break;
            case 'success':
                [523, 659, 784, 1047].forEach((f, i) =>
                    this.tone({ freq: f, type: 'triangle', dur: 0.14, vol: 0.12, delay: i * 0.07 }),
                );
                break;
            case 'fanfare':
                [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
                    this.tone({ freq: f, type: 'square', dur: i === 6 ? 0.5 : 0.12, vol: 0.07, delay: i * 0.1 }),
                );
                break;
            case 'pickup':
                this.tone({ freq: 600, type: 'triangle', dur: 0.18, vol: 0.12, slide: 1500 });
                this.tone({ freq: 1800, type: 'sine', dur: 0.12, vol: 0.06, delay: 0.12 });
                break;
            case 'chime':
                this.tone({ freq: opts.pitch || 1046, type: 'sine', dur: 0.35, vol: 0.12 });
                this.tone({ freq: (opts.pitch || 1046) * 1.25, type: 'sine', dur: 0.4, vol: 0.08, delay: 0.06 });
                break;
            case 'arrow':
                this.tone({ freq: DIR_PITCH[opts.dir] || 600, type: 'triangle', dur: 0.16, vol: 0.13 });
                break;
            case 'beat':
                this.tone({ freq: 1400, type: 'sine', dur: 0.03, vol: 0.06 });
                break;
            case 'door':
                this.noise({ dur: 1.3, vol: 0.25, freq: 260 });
                this.tone({ freq: 70, type: 'sawtooth', dur: 1.1, vol: 0.08, slide: 45 });
                break;
            case 'zap':
                this.noise({ dur: 0.25, vol: 0.18, freq: 2500, type: 'highpass' });
                this.tone({ freq: 220, type: 'sawtooth', dur: 0.2, vol: 0.08, slide: 110 });
                break;
            case 'boot':
                this.tone({ freq: 180, type: 'square', dur: 0.45, vol: 0.07, slide: 900 });
                this.tone({ freq: 1200, type: 'sine', dur: 0.25, vol: 0.08, delay: 0.45 });
                break;
            case 'grow':
                [392, 523, 659, 784, 1047, 1319].forEach((f, i) =>
                    this.tone({ freq: f, type: 'sine', dur: 0.3, vol: 0.09, delay: i * 0.3 }),
                );
                break;
            case 'sync':
                this.tone({ freq: 440, type: 'sine', dur: 0.4, vol: 0.1, slide: 880 });
                this.tone({ freq: 660, type: 'sine', dur: 0.4, vol: 0.08, slide: 1320, delay: 0.08 });
                break;
            default:
                break;
        }
    }
}
