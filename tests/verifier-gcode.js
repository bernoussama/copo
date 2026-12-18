// Tests de non-régression du G-code de COPO.
//
//   node tests/verifier-gcode.js            compare le G-code produit au G-code attendu (tests/attendus/)
//   node tests/verifier-gcode.js --maj      réécrit le G-code attendu (après un changement voulu du G-code)
//   node tests/verifier-gcode.js poches     limite aux projets dont le nom contient « poches »
//   node tests/verifier-gcode.js poches --voir   ouvre COPO dans une fenêtre Chrome, dans les mêmes
//                                       conditions que le test (navigateur vierge), avec le projet chargé
//
// Pour chaque projet de tests/projets/ et chaque post-processeur de la liste CAS ci-dessous :
//   1. COPO est ouvert dans Chrome sans fenêtre, le projet est ouvert comme un .copo ;
//   2. les parcours sont calculés comme dans l'application (tpRecalcThen), le G-code est produit ;
//   3. les parcours sont recalculés de force en tâche de fond (le « travailleur ») : le G-code doit être identique ;
//   4. le G-code est comparé au fichier attendu, ligne par ligne.
// Chrome ou Edge doit être installé ; sinon, indiquez son chemin dans la variable COPO_CHROME.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { lancer } = require('./navigateur.js');
const { serveur: serveurDe } = require('./serveur.js');

const RACINE = path.resolve(__dirname, '..');
const PROJETS = path.join(__dirname, 'projets');
const ATTENDUS = path.join(__dirname, 'attendus');
// 1.690 : arcs qu'un contrôleur GRBL refuse (error:33) : écart entre le rayon au départ et à l'arrivée de plus de 0,005 mm et de plus de 0,5 mm ou 0,1 % du rayon.
// Seulement pour les arcs en I J dans le plan XY (G17), coordonnées absolues (G90), en mm : c'est ce que COPO écrit.
function arcsRefuses(g) { let x = 0, y = 0, mode = 0, inc = false; const bad = [];
  g.split('\n').forEach((l, n) => { const t = l.replace(/\(.*?\)|;.*/g, '').toUpperCase(); if (/G91(?!\.)/.test(t)) inc = true; if (/G90(?!\.)/.test(t)) inc = false; const w = {};
    t.replace(/([GXYIJ])\s*(-?[\d.]+)/g, (_, k, v) => { if (k === 'G') { if (+v <= 3 && !/\./.test(v)) mode = +v; } else w[k] = +v; });
    if (inc || (w.X == null && w.Y == null)) return; const nx = w.X ?? x, ny = w.Y ?? y;
    if ((mode === 2 || mode === 3) && (w.I != null || w.J != null)) { const r0 = Math.hypot(w.I || 0, w.J || 0), r1 = Math.hypot(nx - x - (w.I || 0), ny - y - (w.J || 0)), d = Math.abs(r1 - r0); if (d > 0.005 && (d > 0.5 || d > 0.001 * r0)) bad.push([n + 1, l.trim()]); }
    x = nx; y = ny; });
  return bad; }

const INTEGRES = ['grbl', 'grblhal', 'grblm', 'carbide', 'onefinity', 'linuxcnc', 'mach3', 'uccnc', 'masso'];
const VECTRIC = ['vpu:mach_atc_mm', 'vpu:sb_mm', 'vpu:haas_mm']; // post-processeurs Vectric de formats très différents
// projet → post-processeurs à tester
const CAS = {
  exemple: [...INTEGRES, ...VECTRIC],
  'exemple-rotatif': ['grbl', 'mach3'],
  poches: ['grbl'],
  profils: ['grbl', 'linuxcnc'],
  percages: ['grbl', 'grblhal', 'linuxcnc', 'mach3'], // les cycles G81/G82/G83 dépendent du post-processeur
  'double-face': ['grbl'],
  arcs: ['grbl', 'linuxcnc'], // G2/G3 exacts (coins arrondis, cercles, arcs)
  'vrais-arcs': ['grbl'], // arcs du dessin (bombé), 1.485
  'boite-filetee': ['grbl'], filetage: ['grbl'], 'dome-vcarve-projete': ['grbl'],
  'inlay-e': ['grbl'], 'inlay-javelot-10deg': ['grbl'], 'inlay-javelot-bezier': ['grbl'], 'soleil2-inlay': ['grbl'],
  'diffuseur-ebauche': ['grbl'], // ébauche de relief : liaisons au-dessus du brut hors de la limite, contour extérieur à chaque niveau ; double face (1.682, 1.683)
  'oeuf-ebauche': ['grbl'], 'zones-origines': ['grbl', 'linuxcnc'], // origines G55 et pause, défilement en Y en 3 zones, zone 2 avec goupilles (1.674) // ébauche de relief zone par zone, niveaux Z et balayage 3D (1.673)
};
// heure figée pendant la production du G-code (certains post-processeurs Vectric écrivent la date)
const HEURE_FIXE = '2026-01-01T12:00:00';

// ---------------------------------------------------------------- dans la page : calcul des parcours et G-code
// (fonction exécutée dans le navigateur : elle n'utilise que les fonctions de COPO)
async function gcodeDansLaPage(txt, posts, heureFixe) {
  /* global openProjectText, tpRecalcThen, TPC, tpRunWorker, WK, gcTps, machineEff, makeGcode, VPOSTS, S */
  const machine = post => {
    const M = { ...machineEff(), post };
    if (post.startsWith('vpu:')) { M.vpText = VPOSTS[post.slice(4)]; M.vpName = post.slice(4); }
    return M;
  };
  const produire = () => {
    const VraieDate = Date, fixe = new VraieDate(heureFixe).getTime();
    globalThis.Date = class extends VraieDate {
      constructor(...a) { if (a.length) super(...a); else super(fixe); }
      static now() { return fixe; }
    };
    try {
      const tps = gcTps();
      /* origines de travail et zones (1.674) : comme l'onglet G-code ; zone choisie : stock.tile.zoneTest (sinon la première) */
      return posts.map(p => makeGcode(typeof gcPrep === 'function' ? gcPrep(tps, S.stock, S.tools, machine(p), (S.stock.tile && S.stock.tile.zoneTest) || 0) : tps, S.tools, S.stock, machine(p)));
    } finally { globalThis.Date = VraieDate; }
  };
  const erreurs = () => S.tps.filter(t => t.err).map(t => t.name + ' : ' + t.err);

  // parcours enregistrés dans le fichier (tpData) ignorés : tout est recalculé par la version testée
  { const o = JSON.parse(txt); if (o.tpData) { delete o.tpData; txt = JSON.stringify(o); } }
  openProjectText(txt);
  await new Promise(ok => tpRecalcThen(ok));
  const principal = produire(), err1 = erreurs();

  // même calcul, forcé en tâche de fond : cache vidé, chaque parcours confié au travailleur
  TPC.clear();
  for (const t of S.tps) { delete t.moves; delete t._sig; }
  for (const t of S.tps) await tpRunWorker(t);
  const travailleur = WK.off ? null : produire();
  return { principal, travailleur, erreurs: err1.concat(erreurs()), wkOff: !!WK.off };
}

// ---------------------------------------------------------------- comparaison
const { differences } = require('./diff.js');
const nomFichier = (projet, post) => `${projet}__${post.replace(':', '-')}.nc`;

// --voir : une fenêtre Chrome vierge, comme pendant le test, avec le projet ouvert et l'onglet G-code affiché ;
// le post-processeur choisi est le premier de la liste CAS. S'arrête quand on ferme la fenêtre.
async function voir(projet) {
  const srv = await serveurDe(RACINE), url = `http://127.0.0.1:${srv.address().port}/index.html`;
  const nav = await lancer({ headless: false, args: ['--start-maximized'] });
  const [page] = await nav.pages();
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('copo.welcomeOff', '1');
    localStorage.setItem('copo.lang', 'fr');
  });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof openProjectText === 'function');
  const txt = fs.readFileSync(path.join(PROJETS, projet + '.copo'), 'utf8'), post = CAS[projet][0];
  await page.evaluate((t, p) => {
    /* global openProjectText, tpRecalcThen, setTab, S */
    openProjectText(t);
    S.machine.post = p; // comme dans le test, sans toucher aux autres réglages de la machine
    return new Promise(ok => tpRecalcThen(() => { setTab('gcode'); ok(); }));
  }, txt, post);
  const fichier = path.join(ATTENDUS, nomFichier(projet, post));
  console.log(`COPO est ouvert avec « ${projet} » (${post}).`);
  console.log(`G-code attendu : ${path.relative(RACINE, fichier)}`);
  // le G-code affiché dans l'onglet G-code, comparé au fichier attendu
  const affiche = await page.evaluate(() => document.querySelector('#gcOut').value);
  if (fs.existsSync(fichier)) {
    const d = differences(fs.readFileSync(fichier, 'utf8'), affiche);
    console.log(d.n ? `Le G-code affiché diffère du G-code attendu (${d.n} ligne(s)) :\n${d.texte}` : 'Le G-code affiché est identique au G-code attendu.');
  }
  console.log('Fermez la fenêtre Chrome pour terminer.');
  await new Promise(ok => nav.on('disconnected', ok));
  srv.close();
}

async function main() {
  const args = process.argv.slice(2), maj = args.includes('--maj'), filtre = args.find(a => !a.startsWith('--'));
  const projets = Object.keys(CAS).filter(p => !filtre || p.includes(filtre));
  if (!projets.length) throw new Error('Aucun projet ne correspond à « ' + filtre + ' ».');
  if (args.includes('--voir')) {
    if (projets.length > 1) throw new Error('--voir : précisez un seul projet (' + projets.join(', ') + ').');
    await voir(projets[0]);
    return;
  }
  fs.mkdirSync(ATTENDUS, { recursive: true });

  const srv = await serveurDe(RACINE), url = `http://127.0.0.1:${srv.address().port}/index.html`;
  const nav = await lancer({ headless: true });
  let echecs = 0, cas = 0;
  try {
    for (const projet of projets) {
      // un contexte par projet : mémoire locale vierge, la bibliothèque d'outils ne passe pas d'un projet à l'autre
      const contexte = await nav.createBrowserContext(), page = await contexte.newPage();
      const erreursPage = [];
      page.on('pageerror', e => erreursPage.push(e.message));
      await page.evaluateOnNewDocument(() => {
        localStorage.setItem('copo.welcomeOff', '1'); // pas de fenêtre d'accueil
        localStorage.setItem('copo.lang', 'fr');      // commentaires du G-code en français
      });
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForFunction(() => typeof openProjectText === 'function' && typeof makeGcode === 'function');
      const txt = fs.readFileSync(path.join(PROJETS, projet + '.copo'), 'utf8');
      const r = await page.evaluate(gcodeDansLaPage, txt, CAS[projet], HEURE_FIXE);
      await contexte.close();

      const pb = [...erreursPage.map(e => 'erreur JavaScript : ' + e), ...r.erreurs.map(e => 'parcours en erreur : ' + e)];
      if (r.wkOff) pb.push('la tâche de fond n’a pas pu démarrer : la vérification principal = tâche de fond est impossible');
      CAS[projet].forEach((post, i) => {
        cas++;
        const g = r.principal[i], fichier = path.join(ATTENDUS, nomFichier(projet, post)), msgs = [...pb];
        if (r.travailleur && r.travailleur[i] !== g) {
          const d = differences(g, r.travailleur[i]);
          msgs.push(`le calcul en tâche de fond donne un G-code différent (${d.n} ligne(s)) :\n${d.texte}`);
        }
        { const a = arcsRefuses(g); if (a.length) msgs.push(`${a.length} arc(s) G2/G3 que GRBL refuserait (error:33 : rayons de départ et d’arrivée différents), par exemple ligne ${a[0][0]} : ${a[0][1]}`); }
        if (maj) {
          fs.writeFileSync(fichier, g);
        } else if (!fs.existsSync(fichier)) {
          msgs.push('pas de G-code attendu : lancez d’abord « node tests/verifier-gcode.js --maj »');
        } else {
          const d = differences(fs.readFileSync(fichier, 'utf8'), g);
          if (d.n) msgs.push(`G-code différent de ${path.relative(RACINE, fichier)} (${d.n} ligne(s)) :\n${d.texte}`);
        }
        const nbLignes = g.split('\n').length;
        if (msgs.length) { echecs++; console.log(`ÉCHEC  ${projet} · ${post}\n  ${msgs.join('\n  ')}`); }
        else console.log(`${maj ? 'écrit ' : 'ok    '} ${projet} · ${post} (${nbLignes} lignes)`);
      });
    }
  } finally {
    await nav.close();
    srv.close();
  }
  console.log(`\n${cas - echecs} / ${cas} cas ${maj ? 'écrits' : 'conformes'}${echecs ? ` — ${echecs} en échec` : ''}.`);
  process.exitCode = echecs ? 1 : 0;
}

main().catch(e => { console.error(e.message || e); process.exitCode = 2; });
