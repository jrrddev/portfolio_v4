'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const chatHandler = require('./api/chat');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8'
};

// Load local .env into process.env for local development
function loadDotEnv() {
    const envPath = path.join(ROOT, '.env');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
        if (key && !(key in process.env)) {
            process.env[key] = val;
        }
    }
}

loadDotEnv();

const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === '/api/chat' || pathname === '/api/chat/') {
        chatHandler(req, res).catch((err) => {
            console.error('[server] Unhandled /api/chat error:', err);
            if (!res.headersSent) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify({ error: 'Internal server error.' }));
            }
        });
        return;
    }

    // Block sensitive dotfiles & server code from static serving
    const blocked = /^\/(\.env|\.git|api\/|server\.js|package\.json|vercel\.json)/i;
    if (blocked.test(pathname)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
    }

    let filePath = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
    const normalizedRoot = path.resolve(ROOT);
    const normalizedFile = path.resolve(filePath);
    if (!normalizedFile.startsWith(normalizedRoot)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
    }

    fs.stat(normalizedFile, (err, stats) => {
        if (err || !stats.isFile()) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.end('Not Found');
            return;
        }

        const ext = path.extname(normalizedFile).toLowerCase();
        res.statusCode = 200;
        res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-cache');
        fs.createReadStream(normalizedFile).pipe(res);
    });
});

server.listen(PORT, '127.0.0.1', () => {
    console.log(`Jared Portfolio dev server running at http://localhost:${PORT}`);
});
