// Minimal .env loader (KEY=value lines, # comments). Variables that are
// already set in the real environment win over the file.
const fs = require('fs');
const path = require('path');

module.exports = function loadEnv(file = path.join(__dirname, '..', '.env')) {
    if (!fs.existsSync(file)) return false;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
        if (m && !line.trim().startsWith('#') && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
    return true;
};
