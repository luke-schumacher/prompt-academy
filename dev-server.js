// Tiny local server: serves the game from V2.0/ and runs the Netlify
// functions, so you can play with real AI lines without installing anything.
//
//   node dev-server.js            → http://localhost:8888
//
// Reads environment variables from a .env file next to this script (see
// .env.example). Without them the game still works with its scripted lines.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'V2.0');
const FUNCTIONS = path.join(__dirname, 'netlify', 'functions');
const PORT = Number(process.env.PORT) || 8888;
const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.mp3': 'audio/mpeg',
    '.pdf': 'application/pdf',
};

// Minimal .env loader (KEY=value lines, # comments).
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
        if (m && !line.trim().startsWith('#') && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
}

async function runFunction(name, req, res) {
    const file = path.join(FUNCTIONS, `${name}.js`);
    if (!/^[\w-]+$/.test(name) || !fs.existsSync(file)) {
        res.writeHead(404).end('Not found');
        return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    const { handler } = require(file);
    const result = await handler({ httpMethod: req.method, headers: req.headers, body, isBase64Encoded: false });
    res.writeHead(result.statusCode, result.headers || {});
    res.end(result.body || '');
}

function serveFile(urlPath, res) {
    const rel = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404).end('Not found');
        return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
}

http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const fn = url.pathname.match(/^\/\.netlify\/functions\/([^/]+)$/);
    const work = fn ? runFunction(fn[1], req, res) : Promise.resolve(serveFile(url.pathname, res));
    work.catch((err) => {
        console.error(err);
        if (!res.headersSent) res.writeHead(500);
        res.end('Server error');
    });
}).listen(PORT, () => {
    const ai = process.env.LLM_API_BASE || process.env.GROQ_API_KEY_1 ? 'AI lines on' : 'no AI configured, using scripted lines';
    console.log(`AI Academy running at http://localhost:${PORT}  (${ai})`);
});
