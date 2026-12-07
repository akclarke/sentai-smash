// Static file server for the multi-file build, so the game can be previewed in a
// browser tab. There is no dev server in this project and no package manager to add
// one -- this is Node's own http module and nothing else.
//
// The point of serving `index.html` rather than opening `SENTAI-SMASH.html` off disk:
// index.html pulls `atlases.js` and `game.js` in as separate scripts, so a change to
// game.js is one reload away instead of a 15 MB rebuild. Run build.py when you want
// the single-file artifact; use this while you are iterating.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
// Explicit CLI argument wins, then $PORT, then the default. The $PORT fallback is
// what lets a preview harness assign a free port when 8123 is already taken --
// nothing here or in index.html depends on the number, so any port will do.
const PORT = Number(process.argv[2]) || Number(process.env.PORT) || 8123;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
};

const server = http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch { res.writeHead(400).end('bad request'); return; }
  if (rel === '/' || rel === '') rel = '/index.html';

  // resolve first, then confirm the result is still inside ROOT -- '..' segments and
  // absolute paths both collapse here rather than escaping the repo
  const file = path.resolve(ROOT, '.' + rel);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
    res.writeHead(403).end('forbidden');
    return;
  }

  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      console.log(`404 ${rel}`);
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
      return;
    }
    console.log(`200 ${rel} (${st.size.toLocaleString()} bytes)`);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      // atlases.js is ~15 MB and game.js changes constantly; a cached copy of either
      // is a reload that silently shows you the previous build
      'Cache-Control': 'no-store, must-revalidate',
    });
    fs.createReadStream(file).pipe(res);
  });
});

server.on('error', e => {
  console.error(e.code === 'EADDRINUSE'
    ? `port ${PORT} is already in use -- stop the other server or pass a different port`
    : String(e));
  process.exit(1);
});

server.listen(PORT, () => console.log(`serving ${ROOT} on http://localhost:${PORT}`));
