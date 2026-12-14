// Client for the ai-dialogue Netlify function.
//
// The browser only sends an event name plus a few whitelisted values; the
// prompts themselves live on the server, so the endpoint can't be used as an
// open proxy. Any failure (not configured, offline, timeout, bad reply) falls
// back to a scripted line instantly.
import { AI_URL, FORCE_OFFLINE } from '../config.js';
import { FALLBACKS, EVENT_SPEAKER } from '../data/lines.js';
import { pick } from './fx.js';

const TIMEOUT_MS = 8000;
const recent = {};
const lastFallback = {};
let available = !FORCE_OFFLINE && location.protocol !== 'file:';

export function eventSpeaker(event) {
    return EVENT_SPEAKER[event] || 'Ratio';
}

function fallbackLine(event, vars) {
    const source = FALLBACKS[event];
    const options = typeof source === 'function' ? source(vars) : source;
    if (!options || !options.length) return '...';
    const pool = options.length > 1 ? options.filter((o) => o !== lastFallback[event]) : options;
    const line = pick(pool);
    lastFallback[event] = line;
    return line;
}

async function fetchLine(event, vars, speaker) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
        const res = await fetch(AI_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event, vars, recent: recent[speaker] || [] }),
            signal: ctrl.signal,
        });
        // Missing function / static server / not configured: stop trying this session.
        if ([404, 405, 501, 503].includes(res.status)) available = false;
        if (!res.ok) return null;
        const data = await res.json();
        return typeof data.text === 'string' && data.text.trim() ? data.text.trim() : null;
    } catch {
        return null; // timeout or network blip: try again next time
    } finally {
        clearTimeout(timer);
    }
}

/** Get a line for `event`, from the AI if possible, otherwise scripted. */
export async function aiLine(event, vars = {}) {
    const speaker = eventSpeaker(event);
    const text = (available && (await fetchLine(event, vars, speaker))) || fallbackLine(event, vars);
    const memory = (recent[speaker] ||= []);
    memory.push(text);
    if (memory.length > 4) memory.shift();
    return text;
}

export function aiAvailable() {
    return available;
}
