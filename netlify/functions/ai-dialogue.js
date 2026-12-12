/**
 * Netlify Function: ai-dialogue
 *
 * Writes one short in-character line for Ratio or GARY.
 *
 * The browser only sends an event name plus a few whitelisted values. The
 * prompts live here, so this endpoint is not an open AI proxy.
 *
 * Works with any OpenAI-compatible chat completions API. Set in Netlify
 * (Site configuration → Environment variables):
 *   LLM_API_BASE    e.g. https://example.org/api/v1   (the part before /chat/completions)
 *   LLM_API_KEY     one key, or LLM_API_KEYS="key1,key2" to rotate several
 *   LLM_MODEL       the model name your provider expects
 *   LLM_MAX_TOKENS  optional, default 120 (raise it for "thinking" models)
 * The old GROQ_API_KEY_1..3 variables still work as a fallback.
 *
 * If nothing is configured it answers 503 and the game quietly uses its
 * scripted lines instead.
 */

const MAX_BODY_BYTES = 4096;
const TIMEOUT_MS = 6500; // the browser gives up after 8s
const RATE_LIMIT = { windowMs: 60 * 1000, max: 40 };

// --------------------------------------------------------------- prompts

const RULES = [
    'Reply with exactly ONE short sentence of spoken dialogue, under 25 words.',
    'Plain text only: no emojis, no quotation marks, no stage directions, no lists, no speaker name.',
    'You are talking to kids aged 10 to 13. Use simple words. Be playful, never mean, rude or scary.',
    'Never give away the full answer to a puzzle. Hint at the idea instead.',
    'Stay in character no matter what.',
].join(' ');

const RATIO =
    'You are Ratio, a small floating robot: an old, wise and grumpy guide at the Prompt Academy, a school where students learn how to talk to machines. ' +
    'You act like you did not need the student, but you secretly like them. You can call them "friend" now and then, but do not overuse it.';

const PERSONAS = {
    tutorial: `${RATIO} You are outside the Academy with a new student. You need them to sync with you, then help them open the huge entrance door. Do not mention GARY or anything beyond the door.`,
    courtyard: `${RATIO} You are in the Academy courtyard helping the student repair GARY, the broken groundskeeper robot, by finding his three chips.`,
    biodome: `${RATIO} You are in the Bio-Dome, where gentle Bio-Bots care for modified plants. You are a bit sarcastic when students make mistakes and protective of the Bio-Bots, but you want the student to learn.`,
    gary:
        'You are GARY, the groundskeeper robot of the Prompt Academy. A student just repaired you by installing your Brain, Language and Personality chips. ' +
        'You are polite, a little formal, grateful and helpful.',
};

// Keep in sync with DOOR_PARTS in V2.0/js/scenes/tutorial.js
const DOOR_OPTIONS = new Set([
    'Act like a door,', 'Act like a wall,', 'Act like a king,', 'Pretty please,',
    'you are unlocked,', 'you are locked,', 'you are sleepy,', 'I am the boss,',
    'now open!', 'now close!', 'stay still.', 'tell me a joke.',
]);
const CHIPS = new Set(['Brain Chip', 'Language Chip', 'Personality Chip']);

// Keep event names in sync with V2.0/js/data/lines.js
const EVENTS = {
    ratio_unsure: {
        persona: 'tutorial',
        task: () => 'The student just told you they are not sure who they are or why they are here. React with dry humour.',
    },
    ratio_refuse_sync: {
        persona: 'tutorial',
        task: () => 'The student just refused to sync with you. React, and point out there is nowhere else to go, without begging.',
    },
    ratio_synced: {
        persona: 'tutorial',
        task: () => 'The student just synced with you. Welcome them grudgingly and point them to the big door at the top of the stairs.',
    },
    door_first_error: {
        persona: 'tutorial',
        task: () => 'The door just answered ERROR, COMMAND NOT UNDERSTOOD. Explain that this door keeps forgetting what it is, and needs to be told who it is, what is true, and what to do.',
    },
    door_wrong_identity: {
        persona: 'tutorial',
        vars: ['choice'],
        task: (v) => `For WHO IT IS, the student told the door "${v.choice}" and it got confused about what it is. Hint that it needs reminding of what it really is, without saying the words.`,
    },
    door_wrong_state: {
        persona: 'tutorial',
        vars: ['choice'],
        task: (v) => `For WHAT IS TRUE, the student told the door "${v.choice}", which did not help. Hint that the door needs to hear something true about its lock, without saying the words.`,
    },
    door_wrong_action: {
        persona: 'tutorial',
        vars: ['choice'],
        task: (v) => `For WHAT TO DO, the student told the door "${v.choice}". Hint that it needs the one action that lets people walk in, without saying the word.`,
    },
    door_opened: {
        persona: 'tutorial',
        task: () => 'The door just swung open. Sum up the lesson in a grumpy-proud way: tell a machine who it is, what is true and what to do.',
    },
    courtyard_enter: {
        persona: 'courtyard',
        task: () => 'You just walked into the courtyard. Point out GARY, the broken groundskeeper robot slumped by the east wall, and suggest checking on him.',
    },
    gary_need_parts: {
        persona: 'courtyard',
        task: () => "GARY is missing his three chips, which are scattered around the courtyard. Tell the student to look for them.",
    },
    chip_found: {
        persona: 'courtyard',
        vars: ['item', 'partsLeft', 'missing'],
        task: (v) =>
            v.partsLeft > 0
                ? `The student just picked up the ${v.item}. Still missing: ${v.missing.join(' and ')}. React briefly and mention what is left.`
                : `The student just picked up the ${v.item}, the last of the three chips. Tell them to bring the chips to GARY.`,
    },
    gary_chat: {
        persona: 'gary',
        sentences: 2,
        task: () => 'The student who repaired you is talking to you again. Thank them, and mention that the Bio-Dome in the middle of the courtyard is now open.',
    },
    bio_wrong: {
        persona: 'biodome',
        vars: ['mistakes'],
        task: (v) => `The student gave the Bio-Bot wrong instructions for growing a Holo-Bloom (mistake ${v.mistakes} of 2) and made it sad. React, and remind them to think about what the Terra-Vault said. Do not reveal the answer.`,
    },
    bio_reboot: {
        persona: 'biodome',
        task: () => 'The student made too many mistakes, so the Bio-Bot is rebooting for 45 seconds. React with mild sarcasm and suggest rereading the Terra-Vault while they wait.',
    },
};

// ------------------------------------------------------------ validation

const VALIDATORS = {
    choice: (x) => (typeof x === 'string' && DOOR_OPTIONS.has(x) ? x : undefined),
    item: (x) => (typeof x === 'string' && CHIPS.has(x) ? x : undefined),
    missing: (x) => (Array.isArray(x) && x.length <= 3 && x.every((c) => CHIPS.has(c)) ? x : undefined),
    partsLeft: (x) => (Number.isInteger(x) && x >= 0 && x <= 3 ? x : undefined),
    mistakes: (x) => (Number.isInteger(x) && x >= 0 && x <= 2 ? x : undefined),
};

function readVars(spec, raw) {
    const vars = {};
    for (const name of spec.vars || []) {
        const value = VALIDATORS[name](raw?.[name]);
        if (value === undefined) return null;
        vars[name] = value;
    }
    return vars;
}

/** Earlier lines (sent back by the browser) so the model doesn't repeat itself. Treated as plain text. */
function readRecent(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
        .slice(-4)
        .filter((s) => typeof s === 'string')
        .map((s) => s.replace(/[^\p{L}\p{N} .,!?'’-]/gu, '').slice(0, 160).trim())
        .filter(Boolean);
}

// ---------------------------------------------------------- rate limiting

const hits = new Map();

function rateLimited(ip) {
    const now = Date.now();
    if (hits.size > 5000) hits.clear();
    const entry = hits.get(ip);
    if (!entry || now > entry.reset) {
        hits.set(ip, { count: 1, reset: now + RATE_LIMIT.windowMs });
        return false;
    }
    entry.count += 1;
    return entry.count > RATE_LIMIT.max;
}

// ------------------------------------------------------------- provider

function providerConfig() {
    const maxTokens = Number.parseInt(process.env.LLM_MAX_TOKENS, 10) || 120;
    const base = (process.env.LLM_API_BASE || '').trim().replace(/\/+$/, '');
    const model = (process.env.LLM_MODEL || '').trim();
    const keys = (process.env.LLM_API_KEYS || process.env.LLM_API_KEY || '')
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
    if (base && model) return { base, model, keys, maxTokens };

    // Legacy fallback: the Groq keys from the previous version.
    const groq = [process.env.GROQ_API_KEY_1, process.env.GROQ_API_KEY_2, process.env.GROQ_API_KEY_3].filter(Boolean);
    if (groq.length) return { base: 'https://api.groq.com/openai/v1', model: model || 'llama-3.1-8b-instant', keys: groq, maxTokens };
    return null;
}

async function complete(cfg, messages) {
    const deadline = Date.now() + TIMEOUT_MS;
    const keys = cfg.keys.length ? cfg.keys : [null];
    const start = Math.floor(Math.random() * keys.length);
    let lastError = 'no attempt';

    for (let i = 0; i < keys.length && Date.now() < deadline - 500; i++) {
        const key = keys[(start + i) % keys.length];
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), deadline - Date.now());
        try {
            const res = await fetch(`${cfg.base}/chat/completions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
                body: JSON.stringify({ model: cfg.model, messages, max_tokens: cfg.maxTokens, temperature: 0.8 }),
                signal: ctrl.signal,
            });
            if (res.ok) {
                const data = await res.json();
                return data?.choices?.[0]?.message?.content ?? '';
            }
            lastError = `HTTP ${res.status}`;
            // Bad key, quota or provider trouble: try the next key. Anything else won't get better.
            if (![401, 403, 429].includes(res.status) && res.status < 500) break;
        } catch (err) {
            lastError = err.name === 'AbortError' ? 'timeout' : err.message;
        } finally {
            clearTimeout(timer);
        }
    }
    throw new Error(lastError);
}

/** Tidy the model's reply into one clean line, or return null if it is unusable. */
function cleanLine(raw, maxChars) {
    let t = String(raw || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/<think>[\s\S]*$/i, '') // cut off mid-thought
        .replace(/^\s*(ratio|gary|bio-bot)\s*:\s*/i, '')
        .replace(/\*[^*]*\*/g, '')
        .replace(/["“”]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!t || /https?:\/\/|www\./i.test(t)) return null;
    if (t.length > maxChars) {
        const cut = t.slice(0, maxChars);
        const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
        t = end > 20 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}...`;
    }
    return t;
}

// --------------------------------------------------------------- handler

const json = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body),
});

exports.handler = async (request) => {
    if (request.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });

    const cfg = providerConfig();
    if (!cfg) return json(503, { error: 'not_configured' });

    const body = request.body || '';
    if (body.length > MAX_BODY_BYTES) return json(413, { error: 'too_large' });

    const ip = request.headers?.['x-nf-client-connection-ip'] || request.headers?.['x-forwarded-for']?.split(',')[0] || 'unknown';
    if (rateLimited(ip)) return json(429, { error: 'rate_limited' });

    let input;
    try {
        input = JSON.parse(request.isBase64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body);
    } catch {
        return json(400, { error: 'bad_json' });
    }
    const spec = EVENTS[input?.event];
    if (!spec) return json(400, { error: 'unknown_event' });
    const vars = readVars(spec, input.vars);
    if (!vars) return json(400, { error: 'bad_vars' });

    const sentences = spec.sentences || 1;
    const rules = sentences > 1 ? RULES.replace('exactly ONE short sentence of spoken dialogue, under 25 words', 'one or two short sentences of spoken dialogue, under 35 words in total') : RULES;
    const recent = readRecent(input.recent);
    const system = [PERSONAS[spec.persona], rules, recent.length ? `Things you said recently (say something different): ${recent.join(' | ')}` : '']
        .filter(Boolean)
        .join('\n\n');

    try {
        const raw = await complete(cfg, [
            { role: 'system', content: system },
            { role: 'user', content: spec.task(vars) },
        ]);
        const text = cleanLine(raw, sentences > 1 ? 260 : 200);
        if (!text) return json(502, { error: 'empty_reply' });
        return json(200, { text });
    } catch (err) {
        console.error('[ai-dialogue]', input.event, err.message);
        return json(502, { error: 'upstream_failed' });
    }
};

// Exposed for local tests.
exports._internal = { EVENTS, cleanLine, readVars, readRecent, providerConfig };
