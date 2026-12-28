// COPO — service worker : réseau d'abord (les mises à jour arrivent tout de suite), cache en secours hors ligne.
const CACHE = 'copo-v1';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'css/tokens.css', 'css/machine.css', 'css/copo.css', 'js/demarrage.js', 'js/langues.js', 'js/machine.js', 'js/ia.js', 'lang/en.js', 'data/post-processeurs.js', 'data/outils-defaut.js', 'data/exemples.js', 'data/icones-relief.js', 'data/machines.js', 'js/core.js', 'js/geometry.js', 'js/toolpaths.js', 'js/gcode.js', 'js/shapes.js', 'js/app.js', 'js/drawing.js', 'js/pcb.js', 'js/ui.js', 'js/gadgets.js', 'js/panels.js', 'js/simulation.js', 'js/relief.js', 'js/texture.js', 'js/motifs.js', 'js/relief2.js', 'js/repete.js', 'js/sculpt.js', 'js/enveloppe.js', 'js/imagev.js', 'js/origines.js', 'js/cotes.js', 'js/startup.js', 'lib/clipper.js', 'lib/d3-delaunay.js', 'lib/vor-wasm.js', 'lib/adaptive-wasm.js', 'lib/jspdf.umd.min.js', 'lib/pdf.js', 'lib/pdf.worker.js', 'lib/opentype.min.js', 'lib/acorn.min.js',
  'lib/fonts/SourceSans3.ttf', 'lib/fonts/SourceSans3-Italic.ttf', 'lib/fonts/JetBrainsMono.ttf', 'lib/fonts/BarlowCondensed-Bold.ttf', 'lib/fonts/BarlowCondensed-SemiBold.ttf',
  'img/icon-192.png', 'img/icon-512.png', 'img/doc-copo-256.png', 'exemples/corps-basse.copo'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).catch(() => { }).then(() => self.skipWaiting())); });
// Chaque fichier est rangé sous son adresse sans « ?v=… » : la copie de la dernière version remplace la précédente.
// Avant, chaque version ajoutait sa propre copie, et hors ligne COPO revenait à la version du jour de l'installation.
const KEY = u => { u = new URL(u); return u.origin + u.pathname; };
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
  .then(() => caches.open(CACHE)).then(c => c.keys().then(ks => Promise.all(ks.filter(q => new URL(q.url).search).map(q => c.delete(q))))) // copies « ?v=… » des anciennes versions
  .then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (/\/lib\/(occt\/occt-import-js|esquisse\/copo_esquisse(_bg)?)\.(js|wasm)$/.test(new URL(r.url).pathname)) { /* lecteur STEP (8 Mo, version figée) : pris dans le cache d'abord, téléchargé une seule fois */
    e.respondWith(caches.match(KEY(r.url)).then(m => m || fetch(r).then(res => { if (res.ok) { const cp = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(KEY(r.url), cp))); } return res; }))); return; }
  e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(KEY(r.url), cp))); } return res; })
    .catch(() => caches.match(KEY(r.url)).then(m => m || caches.match(r, { ignoreSearch: true })).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
