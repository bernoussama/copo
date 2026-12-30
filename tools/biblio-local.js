// 1.728 : Bibliothèque COPO pour la version hors ligne (index.html ouvert depuis le disque, adresse file://).
// Le navigateur y refuse de lire les fichiers du dossier bibliotheque/ ; il accepte de charger des scripts.
// Ce script fabrique bibliotheque/local/catalogue.js (le catalogue) et bibliotheque/local/f/N.js (un fichier chacun, chargé à la demande),
// à partir de catalogue.json et de bibliotheque-copo.copolib (dessins SVG, reliefs PNG 8 bits).
// À relancer après toute modification de la bibliothèque : node tools/biblio-local.js
const fs = require('fs'), path = require('path');
const B = path.join(__dirname, '..', 'bibliotheque'), cat = JSON.parse(fs.readFileSync(path.join(B, 'catalogue.json'), 'utf8')), lib = JSON.parse(fs.readFileSync(path.join(B, 'bibliotheque-copo.copolib'), 'utf8'));
const data = new Map(lib.files.map(f => [f.path.normalize('NFC'), f.data]));
const out = path.join(B, 'local'), fd = path.join(out, 'f'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(fd, { recursive: true });
let n = 0, miss = [];
for (const t of cat.categories || []) for (const sc of t.sous || []) for (const e of sc.elements || []) {
  const ext = (e.fichier.match(/\.[^.]+$/) || [''])[0], p = (t.fr + '/' + sc.fr + '/' + e.nom + ext).normalize('NFC'), d = data.get(p);
  if (!d) { miss.push(p); continue; } e.n = n; fs.writeFileSync(path.join(fd, n + '.js'), 'COPO_SLIB_PUT(' + n + ',' + JSON.stringify(d) + ');\n'); n++; }
fs.writeFileSync(path.join(out, 'catalogue.js'), '/* généré par tools/biblio-local.js : ne pas modifier à la main */\nwindow.COPO_SLIB_CAT=' + JSON.stringify(cat) + ';\n');
console.log(n + ' fichiers' + (miss.length ? ', ' + miss.length + ' introuvables dans le .copolib : ' + miss.slice(0, 5).join(' | ') : ''));
if (miss.length) process.exit(1);
