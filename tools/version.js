// Change le numéro de version de COPO partout où il est écrit :
//   node tools/version.js 1.484
// - COPO_VERSION (js/gadgets.js) et la fenêtre À propos (index.html) ;
// - le « ?v= » des fichiers css/, js/ et lang/ appelés par index.html et test.html (le navigateur recharge alors
//   les fichiers modifiés au lieu de garder l'ancienne version en cache) ;
// - la ligne « Version » du mode d'emploi (guide.html).
'use strict';
const fs = require('node:fs'), path = require('node:path');
const R = path.resolve(__dirname, '..'), V = process.argv[2];
if (!/^\d+\.\d+$/.test(V || '')) { console.error('usage : node tools/version.js 1.484'); process.exit(2); }
const edit = (f, fn) => { const p = path.join(R, f); if (!fs.existsSync(p)) return; const a = fs.readFileSync(p, 'utf8'), b = fn(a); if (a !== b) { fs.writeFileSync(p, b); console.log('modifié :', f); } };
for (const f of fs.readdirSync(path.join(R, 'js'))) edit('js/' + f, s => s.replace(/COPO_VERSION = '[0-9.]+'/, `COPO_VERSION = '${V}'`));
for (const f of ['index.html', 'test.html']) edit(f, s => s.replace(/(aboutVer" data-notr>)[0-9.]+/, '$1' + V).replace(/(\.(?:js|css)\?v=)[0-9.]+(["'])/g, '$1' + V + '$2'));
edit('guide.html', s => s.replace(/<li>Version [0-9.]+<\/li>/g, `<li>Version ${V}</li>`));
