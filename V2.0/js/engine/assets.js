// Image loading. Scenes declare the keys they need; the game loads them on
// demand during transitions and prefetches the rest in the background, so the
// title screen appears quickly instead of waiting for ~40 MB of art.

const MANIFEST = {
    // Title, intro, tutorial
    startBg: 'assets/start/start_background.png',
    snowflake: 'assets/start/snowflake.png',
    introBg: 'assets/ui/introduction_background.png',
    doorClosed: 'assets/start/door_closed.png',
    doorOpen: 'assets/start/door_open.png',
    finn: 'assets/start/walking_character_Finn.png',
    ratioR: 'assets/start/Ratio_R.png',
    ratioL: 'assets/start/Ratio_L.png',

    // Courtyard (Level 1)
    courtyardBg: 'assets/start/level_1_background.png',
    garyOff: 'assets/start/deactivated_gary.png',
    garyWake: 'assets/start/GARY_Wake_Up_Sitting.png',
    garyStand: 'assets/start/GARY_Stand_Up.png',
    garyIdle: 'assets/start/GARY_idle2.png',
    chipBrain: 'assets/start/cognative_cog.png',
    chipLanguage: 'assets/start/logic_loom.png',
    chipPersonality: 'assets/start/empathy_chip.png',

    // Bio-Dome (Level 2)
    transitionBg: 'assets/ui/transition.png',
    biodomeBg: 'assets/level1_ecology/ecology_background.png',
    workbenchBg: 'assets/level1_ecology/workbench_background.png',
    vaultBg: 'assets/level1_ecology/terravault_background.png',
    bioIdle: 'assets/level1_ecology/Idle_standing.png',
    bioBlink: 'assets/level1_ecology/idle_animation_biobot.png',
    bioHappy: 'assets/level1_ecology/Biobot_happy.png',
    bioSad: 'assets/level1_ecology/Biobot_sad.png',
    bioHead: 'assets/level1_ecology/Biobot_head.png',
    holobloom: 'assets/level1_ecology/holobloom_terravault.png',
    egg: 'assets/level1_ecology/egg.png',
    eggGrow: 'assets/level1_ecology/egg_germination.png',
    soil: 'assets/level1_ecology/soil.png',
    lamp: 'assets/level1_ecology/lamp.png',
    waterjug: 'assets/level1_ecology/waterjug.png',

    // Ending
    endBg: 'assets/ui/endgame_background.png',
};

/** Keys in rough play order, used for background prefetching. */
export const PLAY_ORDER = Object.keys(MANIFEST);

const entries = new Map();

function entry(key) {
    let e = entries.get(key);
    if (e) return e;
    const src = MANIFEST[key];
    if (!src) throw new Error(`[assets] unknown key "${key}"`);
    const img = new Image();
    img.decoding = 'async';
    e = { img, ok: false, done: false };
    e.promise = new Promise((resolve) => {
        img.onload = () => { e.ok = true; e.done = true; resolve(e); };
        img.onerror = () => { e.done = true; console.warn(`[assets] failed to load ${src}`); resolve(e); };
    });
    img.src = src;
    entries.set(key, e);
    return e;
}

/** The loaded image for `key`, or null while it is still loading/failed. */
export function img(key) {
    const e = entries.get(key);
    return e && e.ok ? e.img : null;
}

export function request(keys) {
    keys.forEach(entry);
}

export function isLoaded(keys) {
    return keys.every((k) => entries.get(k)?.done);
}

/** Fraction (0..1) of `keys` that have finished loading. */
export function progress(keys) {
    if (!keys.length) return 1;
    return keys.filter((k) => entries.get(k)?.done).length / keys.length;
}

/** Load images one after another so they don't compete with scene loads. */
export function prefetch(keys) {
    return keys.reduce((chain, k) => chain.then(() => entry(k).promise), Promise.resolve());
}

/** drawImage that silently skips images that are not ready. */
export function draw(ctx, key, ...args) {
    const i = img(key);
    if (i) ctx.drawImage(i, ...args);
    return !!i;
}

/** Draw one frame of a vertically stacked sprite strip. */
export function drawFrame(ctx, key, frame, frameCount, dx, dy, dw, dh) {
    const i = img(key);
    if (!i) return false;
    const fh = i.height / frameCount;
    ctx.drawImage(i, 0, Math.floor(frame) * fh, i.width, fh, dx, dy, dw, dh);
    return true;
}
