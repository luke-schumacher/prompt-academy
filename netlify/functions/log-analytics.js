/**
 * Netlify Function: log-analytics
 *
 * Receives gameplay events from the game and writes them to the function log
 * (Netlify dashboard → Logs → Functions). Accepts either one event
 *   { type, sessionId, timestamp, data }
 * or a batch sent when the page is hidden
 *   { sessionId, sessionStart, sessionEnd, totalEvents, events: [...] }
 *
 * To keep the data somewhere permanent later, replace `record()` with a
 * database insert.
 */

const MAX_BODY_BYTES = 64 * 1024;
const MAX_EVENTS = 200;

const json = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body),
});

const iso = (t) => (Number.isFinite(t) ? new Date(t).toISOString() : null);

function clean(event) {
    return {
        type: String(event?.type || 'unknown').slice(0, 60),
        timestamp: iso(event?.timestamp),
        data: event?.data && typeof event.data === 'object' ? event.data : {},
    };
}

function record(label, payload) {
    console.log(label, JSON.stringify(payload));
}

exports.handler = async (request) => {
    if (request.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
    const raw = request.isBase64Encoded ? Buffer.from(request.body || '', 'base64').toString('utf8') : request.body || '';
    if (raw.length > MAX_BODY_BYTES) return json(413, { error: 'too_large' });

    let body;
    try {
        body = JSON.parse(raw);
    } catch {
        return json(400, { error: 'bad_json' });
    }

    const sessionId = String(body?.sessionId || 'unknown').slice(0, 80);
    if (Array.isArray(body?.events)) {
        const events = body.events.slice(0, MAX_EVENTS).map(clean);
        record('[ANALYTICS BATCH]', {
            sessionId,
            sessionStart: iso(body.sessionStart),
            sessionEnd: iso(body.sessionEnd),
            durationMs: Number.isFinite(body.sessionEnd - body.sessionStart) ? body.sessionEnd - body.sessionStart : null,
            count: events.length,
            events,
        });
    } else {
        record('[ANALYTICS EVENT]', { sessionId, ...clean(body) });
    }
    return json(200, { success: true });
};
