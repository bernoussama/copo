// Fabrique test.html (version test de COPO, badge TEST) à partir d'index.html :
//   node tools/make-test.js
// La version test charge les mêmes fichiers css/, js/ et lang/ que la version normale ; elle s'en distingue par
// window.COPO_TEST : ses machines, projet et réglages sont gardés à part (préfixe « copotest: » dans le navigateur).
// Pour essayer une modification sans toucher au site normal : la faire dans des copies des fichiers concernés
// (par exemple js/machine-test.js) et changer leur nom ci-dessous dans TEST_FILES.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const R = path.resolve(__dirname, '..');
const TEST_FILES = {}; // { 'js/machine.js': 'js/machine-test.js' }
let s = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
const rep = (a, b) => { if (!s.includes(a)) throw new Error('introuvable dans index.html : ' + a.slice(0, 60)); s = s.replace(a, b); };
rep('<title>COPO</title>\n', '<title>COPO — version test</title>\n<meta name="robots" content="noindex">\n');
rep('<link rel="canonical" href="https://copo-cnc.fr/copo/">\n', '');
rep('</head>', '<style>.testbadge{margin-left:8px;padding:2px 7px;border-radius:5px;background:#d9480f;color:#fff;font:700 11px/1.4 inherit;letter-spacing:.06em;align-self:center}</style>\n</head>');
rep('      <b>COPO</b>\n', '      <b>COPO</b>\n<span class="testbadge" title="Version test : ses réglages sont gardés à part de la version normale.">TEST</span>\n');
rep('<script src="lang/en.js', '<script src="js/version-test.js"></script>\n<script src="lang/en.js'); // un fichier : la règle de sécurité (CSP) refuse les scripts écrits dans la page
for (const [a, b] of Object.entries(TEST_FILES)) rep('src="' + a + '?', 'src="' + b + '?');
// essais réservés à la version test (scripts en plus, entrées de menu en plus)
const TEST_EXTRA = [ // issue 108 : cotes pilotantes et contraintes sur les vecteurs, solveur de SolidCraft (lib/esquisse/)
  { after: '<button data-act="import">Importer un SVG, DXF, PDF, AI ou Vectric…</button>', html: '<button data-act="scImport">Importer une esquisse SolidCraft…</button>' },
  { after: '<button data-act="svgSel">Exporter la sélection en SVG</button>', html: '<button data-act="scExport">Exporter en esquisse SolidCraft (sélection, sinon tout)…</button>' },
  { after: '</body>', before: true, html: '<script src="js/cotes-test.js"></script>\n' }];
for (const x of TEST_EXTRA) rep(x.after, x.before ? x.html + x.after : x.after + x.html);
fs.writeFileSync(path.join(R, 'test.html'), s);
console.log('test.html écrit');
