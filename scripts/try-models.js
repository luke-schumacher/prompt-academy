// Try models on your AI provider before you put them in Netlify.
//
//   node scripts/try-models.js                     list the models your key can use
//   node scripts/try-models.js MODEL [MODEL ...]   play every AI line with each model
//
// Reads LLM_API_BASE and LLM_API_KEY from .env (see .env.example). Every line
// goes through the real ai-dialogue function, so you see exactly what the kids
// would see. To try a setting, put it in front of the command, e.g.
//   LLM_REASONING_EFFORT=none node scripts/try-models.js MODEL
require('./env')();
const { handler, _internal } = require('../netlify/functions/ai-dialogue');

const SAMPLE_VARS = {
    door_wrong_identity: { choice: 'Act like a king,' },
    door_wrong_state: { choice: 'you are sleepy,' },
    door_wrong_action: { choice: 'tell me a joke.' },
    chip_found: { item: 'Language Chip', partsLeft: 1, missing: ['Personality Chip'] },
    bio_wrong: { mistakes: 1 },
};

async function listModels() {
    const base = (process.env.LLM_API_BASE || '').replace(/\/+$/, '');
    const key = (process.env.LLM_API_KEYS || process.env.LLM_API_KEY || '').split(',')[0].trim();
    if (!base) return console.log('Set LLM_API_BASE (and LLM_API_KEY) in .env first. See .env.example.');
    const res = await fetch(`${base}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
    if (!res.ok) {
        console.log(`${base}/models answered HTTP ${res.status}. ${(await res.text()).slice(0, 300)}`);
        console.log('If the provider has no model list, copy the model IDs from its API documentation.');
        return;
    }
    const data = await res.json();
    const ids = (data.data || data.models || []).map((m) => m.id || m.name || m).sort();
    console.log(`${ids.length} models:\n  ${ids.join('\n  ')}`);
    console.log('\nNow try some: node scripts/try-models.js "<model id>" "<another id>"');
}

async function tryModel(model, run) {
    process.env.LLM_MODEL = model;
    console.log(`\n=== ${model} ===`);
    const times = [];
    let ok = 0;
    let long = 0;
    for (const event of Object.keys(_internal.EVENTS)) {
        // Catch the function's own log lines, to show why a line failed.
        const notes = [];
        const { warn, error } = console;
        console.warn = console.error = (...args) => notes.push(args.join(' ').replace(/^\[ai-dialogue\] \w+ (no line: )?/, ''));
        const started = Date.now();
        const res = await handler({
            httpMethod: 'POST',
            headers: { 'x-nf-client-connection-ip': `try-models-${run}-${event}` },
            body: JSON.stringify({ event, vars: SAMPLE_VARS[event] || {}, recent: [] }),
        }).finally(() => Object.assign(console, { warn, error }));
        const ms = Date.now() - started;
        times.push(ms);
        const body = JSON.parse(res.body);
        if (res.statusCode === 200) {
            ok += 1;
            const words = body.text.split(/\s+/).length;
            if (words > (_internal.EVENTS[event].sentences > 1 ? 35 : 25)) long += 1;
            console.log(`  ${event.padEnd(20)} ${(ms / 1000).toFixed(1)}s  ${body.text}`);
        } else {
            console.log(`  ${event.padEnd(20)} ${(ms / 1000).toFixed(1)}s  FAILED (${res.statusCode} ${body.error}), the game would use its scripted line`);
        }
        for (const note of notes) console.log(`  ${''.padEnd(20)}       ${note}`);
    }
    times.sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)] / 1000;
    const slowest = times[times.length - 1] / 1000;
    console.log(`  -> ${ok}/${times.length} lines, typical ${median.toFixed(1)}s, slowest ${slowest.toFixed(1)}s${long ? `, ${long} too long` : ''}`);
    return { model, ok, total: times.length, median, slowest, long };
}

(async () => {
    const models = process.argv.slice(2);
    if (!models.length) return listModels();
    if (!process.env.LLM_API_BASE) return console.log('Set LLM_API_BASE (and LLM_API_KEY) in .env first. See .env.example.');
    const results = [];
    for (const [i, model] of models.entries()) results.push(await tryModel(model, i));
    if (results.length > 1) {
        console.log('\nSummary');
        for (const r of results) console.log(`  ${r.model}: ${r.ok}/${r.total} lines, typical ${r.median.toFixed(1)}s, slowest ${r.slowest.toFixed(1)}s${r.long ? `, ${r.long} too long` : ''}`);
    }
    console.log('\nPut the best one first in LLM_MODEL, a backup after a comma: LLM_MODEL=first,backup');
})().catch((err) => {
    console.error(err.message);
    process.exit(1);
});
