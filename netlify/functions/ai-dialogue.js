/**
 * Netlify Function: ai-dialogue
 *
 * Writes one short in-character line for Ratio or GARY.
 *
 * The browser only sends an event name plus a few whitelisted values. The
 * prompts live here, so this endpoint is not an open AI proxy.
 *
 * Works with any OpenAI-compatible chat completions API. Set in Netlify
 * (Project configuration → Environment variables):
 *   LLM_API_BASE     e.g. https://example.org/api/v1   (the part before /chat/completions)
 *   LLM_API_KEY      one key, or LLM_API_KEYS="key1,key2" to rotate several
 *   LLM_MODEL        the model ID, or "primary,backup" to fall back to a second
 *                    model when the first one errors, is slow or answers nothing
 *   LLM_REASONING_EFFORT  optional, e.g. "none" or "low" for models that think
 *                    before answering (dropped automatically if a model rejects it)
 *   LLM_EXTRA_BODY   optional JSON merged into every request, for provider-specific
 *                    switches (also dropped automatically if a model rejects it)
 *   LLM_MAX_TOKENS   optional, default 120 (raise it for "thinking" models)
 *   AI_RATE_LIMIT_PER_MIN  optional, default 150 lines per minute per IP
 *                    (a whole class shares one school IP)
 * The old GROQ_API_KEY_1..3 variables still work as a fallback.
 *
 * If nothing is configured it answers 503 and the game quietly uses its
 * scripted lines instead.
 */

const MAX_BODY_BYTES = 4096;
const TIME_BUDGET_MS = 7000; // the browser gives up after 8s
const PRIMARY_MS = 4500; // with a backup model, the first one gets this long...
const BACKUP_MS = 2500; // ...so the backup still has this long
const RATE_LIMIT = { windowMs: 60 * 1000, max: Number.parseInt(process.env.AI_RATE_LIMIT_PER_MIN, 10) || 150 };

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

const list = (value) =>
    String(value || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

function providerConfig() {
    const maxTokens = Number.parseInt(process.env.LLM_MAX_TOKENS, 10) || 120;
    const base = (process.env.LLM_API_BASE || '').trim().replace(/\/+$/, '');
    const models = list(process.env.LLM_MODEL);
    const keys = list(process.env.LLM_API_KEYS || process.env.LLM_API_KEY);

    const extra = {};
    const effort = (process.env.LLM_REASONING_EFFORT || '').trim();
    if (effort) extra.reasoning_effort = effort;
    if (process.env.LLM_EXTRA_BODY) {
        try {
            Object.assign(extra, JSON.parse(process.env.LLM_EXTRA_BODY));
        } catch {
            console.error('[ai-dialogue] LLM_EXTRA_BODY is not valid JSON, ignoring it');
        }
    }

    if (base && models.length) return { base, models, keys, maxTokens, extra };

    // Legacy fallback: the Groq keys from the previous version.
    const groq = [process.env.GROQ_API_KEY_1, process.env.GROQ_API_KEY_2, process.env.GROQ_API_KEY_3].filter(Boolean);
    if (groq.length) return { base: 'https://api.groq.com/openai/v1', models: models.length ? models : ['llama-3.1-8b-instant'], keys: groq, maxTokens, extra };
    return null;
}

// Models that answered 400 to the extra settings. Remembered while this
// function instance stays warm, so we don't pay for the retry every time.
const rejectsExtra = new Set();

/** The start of an error response, with any key that might be echoed back blanked out. */
async function errorDetail(res, keys) {
    let text = await res.text().catch(() => '');
    for (const key of keys) if (key) text = text.split(key).join('***');
    text = text.replace(/\s+/g, ' ').trim().slice(0, 200);
    return `HTTP ${res.status}${text ? ` ${text}` : ''}`;
}

/** Ask one model, rotating through the keys. Returns the raw reply text. */
async function askModel(cfg, model, messages, deadline) {
    const keys = cfg.keys.length ? cfg.keys : [null];
    const start = Math.floor(Math.random() * keys.length);
    let lastError = 'no attempt';

    for (let i = 0; i < keys.length && Date.now() < deadline - 300; i++) {
        const key = keys[(start + i) % keys.length];
        const useExtra = Object.keys(cfg.extra).length > 0 && !rejectsExtra.has(model);
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), deadline - Date.now());
        try {
            const res = await fetch(`${cfg.base}/chat/completions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
                body: JSON.stringify({ model, messages, max_tokens: cfg.maxTokens, temperature: 0.8, ...(useExtra ? cfg.extra : {}) }),
                signal: ctrl.signal,
            });
            if (res.ok) {
                const data = await res.json();
                const choice = data?.choices?.[0];
                const content = choice?.message?.content ?? '';
                if (!content.trim() && choice?.finish_reason === 'length') throw new Error('ran out of tokens before answering (raise LLM_MAX_TOKENS or lower the reasoning effort)');
                return content;
            }
            lastError = await errorDetail(res, cfg.keys);
            if (res.status === 400 && useExtra) {
                // Probably doesn't understand reasoning_effort / LLM_EXTRA_BODY: same key again without them.
                rejectsExtra.add(model);
                console.warn(`[ai-dialogue] ${model} rejected the extra settings, sending without them from now on. ${lastError}`);
                i -= 1;
                continue;
            }
            // Bad key, quota or provider trouble: try the next key. Anything else won't get better.
            if (![401, 403, 429].includes(res.status) && res.status < 500) break;
        } catch (err) {
            if (err.name === 'AbortError') {
                lastError = 'timeout';
                break; // no time left for this model
            }
            lastError = err.message;
            if (lastError.startsWith('ran out of tokens')) break;
        } finally {
            clearTimeout(timer);
        }
    }
    throw new Error(lastError);
}

/**
 * Get one usable line, trying each model in LLM_MODEL in order.
 * Returns { text, model, problems } or throws with every model's problem.
 */
async function complete(cfg, messages, maxChars) {
    const deadline = Date.now() + TIME_BUDGET_MS;
    const problems = [];

    for (let m = 0; m < cfg.models.length; m++) {
        const model = cfg.models[m];
        const left = deadline - Date.now();
        if (left < 800) break;
        const isLast = m === cfg.models.length - 1;
        const share = isLast ? left : Math.max(1000, Math.min(PRIMARY_MS, left - BACKUP_MS));
        try {
            const text = cleanLine(await askModel(cfg, model, messages, Date.now() + share), maxChars);
            if (text) return { text, model, problems };
            problems.push(`${model}: empty reply`);
        } catch (err) {
            problems.push(`${model}: ${err.message}`);
        }
    }
    throw new Error(problems.join(' | ') || 'no time left');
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
        const { text, model, problems } = await complete(
            cfg,
            [
                { role: 'system', content: system },
                { role: 'user', content: spec.task(vars) },
            ],
            sentences > 1 ? 260 : 200
        );
        if (problems.length) console.warn('[ai-dialogue]', input.event, `answered by ${model} after:`, problems.join(' | '));
        return json(200, { text });
    } catch (err) {
        console.error('[ai-dialogue]', input.event, 'no line:', err.message);
        return json(502, { error: 'upstream_failed' });
    }
};

// Exposed for local tests.
exports._internal = { EVENTS, cleanLine, readVars, readRecent, providerConfig, complete };
