// Global constants shared by every module.

export const W = 1536;
export const H = 1024;

const params = new URLSearchParams(location.search);

/** ?debug shows FPS and exposes `window.game`; add &hitboxes to draw walls and interaction zones. */
export const DEBUG = params.has('debug');
export const SHOW_HITBOXES = DEBUG && params.has('hitboxes');
/** ?offline skips the AI endpoint entirely and uses the scripted lines. */
export const FORCE_OFFLINE = params.has('offline');
/** ?debug&scene=courtyard jumps straight into a scene (debug only). */
export const START_SCENE = DEBUG ? params.get('scene') : null;

const isLocalHost = ['localhost', '127.0.0.1', ''].includes(location.hostname);
/** Analytics are only sent from a deployed site (or locally with ?analytics). */
export const ANALYTICS_ENABLED = !isLocalHost || params.has('analytics');

export const REDUCED_MOTION =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const FONT = {
    pixel: '"Press Start 2P", monospace',
    mono: '"Roboto Mono", monospace',
};

export const COLOR = {
    cyan: '#00FFFF',
    cyanDim: 'rgba(0, 255, 255, 0.3)',
    gold: '#FFD700',
    yellow: '#FFFF66',
    text: '#E0FFFF',
    muted: '#8899AA',
    danger: '#FF6B6B',
    success: '#5CFF9D',
};

export const PLAYER = { speed: 160, w: 60, h: 88, spriteW: 164, spriteH: 243, fps: 10 };
export const RATIO = { speed: 150, w: 42, h: 44, follow: 80 };

/** How long Bio-Bot reboots after two wrong instructions. */
export const BIOBOT_REBOOT_MS = 45 * 1000;

export const AI_URL = '/.netlify/functions/ai-dialogue';
export const ANALYTICS_URL = '/.netlify/functions/log-analytics';
export const SURVEY_URL = 'https://forms.gle/dB4x3QEHe1H3rSFG6';
