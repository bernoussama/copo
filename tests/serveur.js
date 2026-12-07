// Serveur local des tests : COPO doit être servi en http pour se charger comme sur le site.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

// ---------------------------------------------------------------- serveur local (COPO doit être servi en http)
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.py': 'text/plain' };
function serveur(RACINE) {
  const srv = http.createServer((req, res) => {
    const p = path.normalize(path.join(RACINE, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!p.startsWith(RACINE)) { res.writeHead(403).end(); return; }
    fs.readFile(p, (err, data) => {
      if (err) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }).end(data);
    });
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(srv)));
}


module.exports = { serveur };
