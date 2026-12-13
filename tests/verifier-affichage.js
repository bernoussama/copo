// Vérifie qu'une modification ne change pas l'affichage de COPO : compare les styles calculés par le navigateur
// (tous les éléments, pseudo-éléments ::before / ::after compris) entre une version de référence et la version en cours,
// dans une quarantaine d'états de l'interface (onglets, onglet Usiner connecté à la machine simulée, thème clair,
// écran de téléphone, fenêtres).
//
//   node tests/verifier-affichage.js              référence : le dernier commit (HEAD)
//   node tests/verifier-affichage.js origin/main  référence : une autre version (branche, commit, étiquette)
//   node tests/verifier-affichage.js HEAD usiner  seulement les états dont le nom contient « usiner »
//
// Utile pour les changements qui ne doivent rien changer à l'écran : nettoyage du CSS, découpage du fichier.
// Le résultat attendu n'est pas enregistré (il pèserait des centaines de Mo) : la référence est recalculée à chaque fois.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { lancer } = require('./navigateur.js');
const { serveur } = require('./serveur.js');

const RACINE = path.resolve(__dirname, '..');
const PROJET = fs.readFileSync(path.join(__dirname, 'projets', 'exemple.copo'), 'utf8');
const FENETRES = ['about', 'boxOpen', 'cfgOpen', 'dlibOpen', 'fpOpen', 'grOpen', 'ilOpen', 'ipOpen', 'libOpen', 'machOpen', 'nestOpen', 'pcbOpen', 'snapOpen', 'bugOpen', 'ideaOpen', 'fbOpen'];
const ONGLETS = ['dessin', 'parcours', 'relief', 'gcode', 'projet', 'usiner'];
const attendre = ms => new Promise(ok => setTimeout(ok, ms));
const ecran = (p, width, height) => p.setViewport ? p.setViewport({ width, height }) : p.setViewportSize({ width, height });

// styles calculés de tous les éléments (clé : chemin dans l'arbre) ; une jauge de mémoire qui varie seule est ignorée
function stylesDansLaPage() {
  const out = {}, NV = /^(SCRIPT|STYLE|LINK|META|TEMPLATE|NOSCRIPT)$/, cle = e => { const a = []; for (let x = e; x && x.nodeType === 1; x = x.parentElement) { let i = 0, s = x; while ((s = s.previousElementSibling)) if (!NV.test(s.tagName)) i++; a.push(x.tagName + (x.id ? '#' + x.id : '') + ':' + i); } return a.reverse().join('/'); }; // feuilles de style et scripts ignorés : les déplacer dans des fichiers ne change pas l'affichage
  for (const e of document.querySelectorAll('html, body, body *')) {
    if (NV.test(e.tagName)) continue; const k = cle(e); if (k.includes('#toast')) continue; // messages passagers : leur présence dépend du moment
    for (const ps of [null, '::before', '::after']) {
      const cs = getComputedStyle(e, ps); if (ps && (cs.content === 'none' || cs.content === 'normal')) continue;
      if (cs.getPropertyValue('--w')) continue; // jauge (stockage, mémoire) : sa largeur change d'un lancement à l'autre
      // variables CSS (--…) ignorées : seules comptent les valeurs finales (passer des valeurs aux jetons de tokens.css ne change rien à l'écran)
      const o = []; for (let i = 0; i < cs.length; i++) { const n = cs[i]; if (n.startsWith('--') || n.startsWith('transition') || n.startsWith('animation')) continue; o.push(n + ':' + cs.getPropertyValue(n)); }
      out[k + (ps || '')] = o.sort().join(';');
    }
  }
  return out;
}

async function ouvrir(nav, url, w, h) {
  const p = await nav.newPage(); await ecran(p, w, h);
  await p.evaluateOnNewDocument(() => {
    for (const [k, v] of [['copo.welcomeOff', '1'], ['copo.tipsOff', '1'], ['copo.lang', 'fr'], ['copo.noWorker', '1'], ['copo.cnc', JSON.stringify({ on: true, guide: true, sim: 10 })]]) localStorage.setItem(k, v);
  });
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForFunction(() => typeof openProjectText === 'function');
  await attendre(800);
  await p.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}' });
  return p;
}
const charger = p => p.evaluate(async t => { openProjectText(t); await new Promise(ok => tpRecalcThen(ok)); }, PROJET);

// les deux pages (référence, en cours) font les mêmes actions ; chaque état est comparé tout de suite
function comparer(nom, A, B, rapport) {
  const P = s => Object.fromEntries((s || '').split(';').filter(Boolean).map(x => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1)]; }));
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    if (A[k] === B[k]) continue;
    let sig;
    if (!(k in A)) sig = 'élément en plus'; else if (!(k in B)) sig = 'élément en moins';
    else { const a = P(A[k]), b = P(B[k]); sig = Object.keys({ ...a, ...b }).filter(p => a[p] !== b[p]).map(p => `${p}: ${a[p] ?? '—'} → ${b[p] ?? '—'}`).join(' | '); }
    (rapport[sig] = rapport[sig] || []).push(nom + ' ' + k.split('/').slice(-2).join('/'));
  }
}

async function main() {
  const args = process.argv.slice(2), ref = args[0] || 'HEAD', filtre = args[1] || '';
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'copo-ref-'));
  execFileSync('git', ['-C', RACINE, 'worktree', 'add', '-q', '--detach', dossier, ref]);
  const sA = await serveur(dossier), sB = await serveur(RACINE), nav = await lancer({ headless: true });
  const uA = `http://127.0.0.1:${sA.address().port}/index.html`, uB = `http://127.0.0.1:${sB.address().port}/index.html`;
  const rapport = {}; let etats = 0;
  const etat = async (nom, pA, pB) => { if (filtre && !nom.includes(filtre)) return; await attendre(400); etats++; comparer(nom, await pA.evaluate(stylesDansLaPage), await pB.evaluate(stylesDansLaPage), rapport); process.stdout.write('.'); };
  const deux = async f => { await f(pA_); await f(pB_); }; let pA_, pB_;
  try {
    for (const [ve, w, h] of [['grand', 1500, 950], ['telephone', 420, 860]]) {
      pA_ = await ouvrir(nav, uA, w, h); pB_ = await ouvrir(nav, uB, w, h);
      await etat(ve + '/accueil', pA_, pB_); await deux(charger);
      for (const t of ONGLETS) { await deux(p => p.evaluate(t => setTab(t), t)); await etat(ve + '/' + t, pA_, pB_); }
      await deux(async p => { await p.evaluate(() => setTab('usiner')); await p.click('[data-c=conMenu]').catch(() => { }); }); await etat(ve + '/usiner-menu', pA_, pB_);
      await deux(async p => { await p.click('[data-c=conSim][data-k=sim]').catch(() => { }); }); await attendre(2500); await etat(ve + '/usiner-connecte', pA_, pB_);
      await deux(p => p.evaluate(() => { const f = document.querySelector('.cnc-float'); if (f) f.classList.add('min'); const r = document.querySelector('#rv3'); if (r) r.classList.add('cnc-fmin'); })); await etat(ve + '/usiner-reduit', pA_, pB_);
      await deux(p => p.evaluate(() => { document.documentElement.dataset.theme = 'light'; setTab('parcours'); })); await etat(ve + '/clair-parcours', pA_, pB_);
      await deux(p => p.evaluate(() => setTab('usiner'))); await etat(ve + '/clair-usiner', pA_, pB_);
      await pA_.close(); await pB_.close();
      if (ve === 'grand') for (const d of FENETRES) {
        if (filtre && !('fenetre/' + d).includes(filtre)) continue;
        pA_ = await ouvrir(nav, uA, w, h); pB_ = await ouvrir(nav, uB, w, h); await deux(charger);
        await deux(p => p.evaluate(d => { setTab('dessin'); const el = document.querySelector('[data-act="' + d + '"]'); if (el) el.click(); }, d));
        await etat('fenetre/' + d, pA_, pB_); await pA_.close(); await pB_.close();
      }
    }
  } finally {
    await nav.close(); sA.close(); sB.close();
    execFileSync('git', ['-C', RACINE, 'worktree', 'remove', '--force', dossier]);
  }
  const groupes = Object.entries(rapport).sort((a, b) => b[1].length - a[1].length), n = groupes.reduce((s, g) => s + g[1].length, 0);
  console.log(`\n${etats} états comparés à ${ref}.`);
  if (!n) { console.log('Affichage identique.'); return; }
  console.log(`${n} élément(s) au style différent, en ${groupes.length} groupe(s) :`);
  for (const [sig, l] of groupes.slice(0, 30)) console.log(`  ${l.length} × ${sig.slice(0, 400)}\n      par exemple : ${l.slice(0, 3).join(' ; ')}`);
  process.exitCode = 1;
}
main().catch(e => { console.error(e.message || e); process.exitCode = 2; });
