// Historique des versions (menu Aide › Historique des versions), tiré de l'historique git de la branche main :
//   node tools/historique.js
// Écrit historique.js (chargé seulement quand on ouvre la fenêtre, aussi hors ligne) : une entrée par commit de main (du plus récent au plus ancien) avec la date, le numéro de
// version s'il a changé dans ce commit, le message et le lien GitHub vers les changements du code.
// À lancer juste après le commit d'une version, puis : git add historique.js && git commit --amend --no-edit
// (le commit modifié change d'identifiant : son lien pointe donc vers la release v<version>, créée par la CI).
'use strict';
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const R = path.resolve(__dirname, '..'), GH = 'https://github.com/gbulleryahen-hash/copo';
const git = (...a) => execFileSync('git', a, { cwd: R, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
const US = '\x1f', RS = '\x1e';
const log = git('log', '--first-parent', '--format=%H' + US + '%aI' + US + '%an' + US + '%s' + RS, 'HEAD')
  .split(RS).map(s => s.trim()).filter(Boolean).map(s => s.split(US));
const head = log.length ? log[0][0] : '';
// numéro de version de chaque commit : COPO_VERSION dans js/gadgets.js (ou un autre fichier de js/ pour les tout premiers)
const verAt = h => {
  let t = '';
  try { t = git('grep', '-h', '-o', '-e', "COPO_VERSION = '[0-9.]*'", '-e', 'aboutVer"[^>]*>[0-9.]*', h, '--', '*.js', '*.html'); } catch (e) { }
  const m = t.match(/COPO_VERSION = '([0-9.]+)'/) || t.match(/aboutVer"[^>]*>([0-9.]+)/);
  return m ? m[1] : null;
};
// les versions déjà connues sont reprises de historique.js (le calcul complet prend une demi-minute)
const p = path.join(R, 'historique.js');
const known = new Map();
try { for (const e of JSON.parse(fs.readFileSync(p, 'utf8').replace(/^[^[]*/, '').replace(/;\s*$/, ''))) { const m = /\/commit\/([0-9a-f]+)$/.exec(e.u); if (m) known.set(m[1], e.v || null); } } catch (e) { }
const kn = h => known.has(h.slice(0, 12));
const vers = [];
const verOf = i => { if (vers[i] === undefined) vers[i] = i < log.length ? verAt(log[i][0]) : null; return vers[i]; };
const out = log.map(([h, d, a, s], i) => {
  // la version a changé dans ce commit ?
  const nv = kn(h) ? known.get(h.slice(0, 12)) : (v => v && v !== verOf(i + 1) ? v : null)(verOf(i));
  const m = s.replace(/^(?:Version )?[0-9]+\.[0-9]+ ?: ?/, '');
  const e = { d, m };
  if (nv) e.v = nv;
  if (a && !/bulleryahen|^gwenn|^claude$/i.test(a)) e.a = a;
  e.u = h === head && nv ? GH + '/releases/tag/v' + nv : GH + '/commit/' + h.slice(0, 12);
  return e;
});
const txt = '// Historique des versions de COPO (menu Aide), écrit par tools/historique.js à partir de git : ne pas modifier à la main.\nwindow.COPO_HIST = [\n' + out.map(e => JSON.stringify(e)).join(',\n') + '\n];\n';
if (!fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== txt) { fs.writeFileSync(p, txt); console.log('modifié : historique.js (' + out.length + ' entrées, ' + out.filter(e => e.v).length + ' versions)'); }
