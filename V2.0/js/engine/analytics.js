// Gameplay analytics, sent to the log-analytics Netlify function.
// Important events go out immediately; everything else is batched and sent
// with navigator.sendBeacon when the page is hidden (fetch in beforeunload is
// unreliable and was dropping the old batch sends).
import { ANALYTICS_URL, ANALYTICS_ENABLED, DEBUG } from '../config.js';

const IMMEDIATE = new Set(['level_complete', 'game_complete', 'cooldown_trigger', 'door_opened']);

class Analytics {
    constructor() {
        this.sessionId = `session_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
        this.sessionStart = Date.now();
        this.events = [];
        this.flushed = 0;
        window.addEventListener('pagehide', () => {
            this.log('session_end', { duration: Date.now() - this.sessionStart });
            this.flush();
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') this.flush();
        });
    }

    log(type, data = {}) {
        const event = {
            type,
            timestamp: Date.now(),
            sessionId: this.sessionId,
            data: { ...data, timeElapsed: Date.now() - this.sessionStart },
        };
        this.events.push(event);
        if (DEBUG) console.debug('[analytics]', type, data);
        if (IMMEDIATE.has(type)) this.send(event);
    }

    send(event) {
        if (!ANALYTICS_ENABLED) return;
        fetch(ANALYTICS_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(event),
            keepalive: true,
        }).catch(() => {});
    }

    flush() {
        // Important events were already sent on their own.
        const pending = this.events.slice(this.flushed).filter((e) => !IMMEDIATE.has(e.type));
        this.flushed = this.events.length;
        if (!pending.length || !ANALYTICS_ENABLED) return;
        const body = JSON.stringify({
            sessionId: this.sessionId,
            sessionStart: this.sessionStart,
            sessionEnd: Date.now(),
            totalEvents: pending.length,
            events: pending,
        });
        const blob = new Blob([body], { type: 'application/json' });
        if (!navigator.sendBeacon?.(ANALYTICS_URL, blob)) {
            fetch(ANALYTICS_URL, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => {});
        }
    }
}

export const analytics = new Analytics();
