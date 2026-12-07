// Tests de non-régression des parcours et de la simulation de COPO.
//
//   node tests/verifier-parcours.js            compare aux résultats attendus (tests/attendus/*.parcours.json, *.sim.gz)
//   node tests/verifier-parcours.js --maj      réécrit les résultats attendus (après un changement voulu)
//   node tests/verifier-parcours.js soleil     limite aux projets dont le nom contient « soleil »
//
// Pour chaque projet de tests/projets/ :
//   1. COPO est ouvert dans Chrome sans fenêtre, le projet est ouvert comme un .copo, les parcours sont calculés ;
//   2. pour chaque parcours : erreur éventuelle, résumé affiché, nombre de mouvements, longueur coupée, encombrement
//      et empreinte des mouvements (au micron près) ;
//   3. la simulation de tous les parcours visibles donne une carte des hauteurs de la pièce usinée (au centième près).
// Une différence d'empreinte dit qu'un parcours a changé ; la simulation dit si la pièce usinée change, où et de combien.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { lancer } = require('./navigateur.js');
const { serveur } = require('./serveur.js');

const RACINE = path.resolve(__dirname, '..');
const PROJETS = path.join(__dirname, 'projets'), PRIVES = path.join(__dirname, 'prive'); // prive/ : projets d'utilisateurs, non publiés (voir .gitignore)
const ATTENDUS = path.join(__dirname, 'attendus');
const CELLULES = 300000; // finesse de la simulation (nombre de cellules de la carte des hauteurs)

// ---------------------------------------------------------------- dans la page
async function parcoursDansLaPage(txt, cellules) {
  /* global openProjectText, tpRecalcThen, gcTps, makeSim, simTo, S */
  // parcours enregistrés dans le fichier (tpData) ignorés : tout est recalculé par la version testée
  { const o = JSON.parse(txt); if (o.tpData) { delete o.tpData; txt = JSON.stringify(o); } }
  openProjectText(txt);
  await new Promise(ok => tpRecalcThen(ok));
  const q = v => Math.round(v * 1000); // micron
  const empreinte = M => { let h = 2166136261 >>> 0; const mix = v => { h ^= v & 0xffff; h = Math.imul(h, 16777619) >>> 0; h ^= (v >>> 16) & 0xffff; h = Math.imul(h, 16777619) >>> 0; };
    for (const m of M) { mix(m.g | 0); mix(q(m.x)); mix(q(m.y)); mix(q(m.z)); if (m.i !== undefined) { mix(q(m.i)); mix(q(m.j)); } }
    return h.toString(16).padStart(8, '0'); };
  const tps = S.tps.map(t => {
    const M = t.moves || []; let lg = 0, p = null; const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const m of M) { if (p && m.g !== 0 && m.x !== undefined) lg += Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z); if (m.x !== undefined) { p = m; if (m.g !== 0) { bb[0] = Math.min(bb[0], m.x); bb[1] = Math.min(bb[1], m.y); bb[2] = Math.min(bb[2], m.z); bb[3] = Math.max(bb[3], m.x); bb[4] = Math.max(bb[4], m.y); bb[5] = Math.max(bb[5], m.z); } } }
    return { nom: t.name, type: t.type, erreur: t.err || '', resume: t.info || '', mouvements: M.length, longueur: Math.round(lg), encombrement: M.length ? bb.map(v => Math.round(v * 100) / 100) : null, empreinte: empreinte(M) };
  });
  let sim = null;
  const vis = gcTps().filter(t => t.moves && t.moves.length);
  if (vis.length) {
    const A = makeSim(S.stock, vis, S.tools, 5000, cellules); simTo(A, A.total);
    const H = new Int16Array(A.H.length); for (let k = 0; k < H.length; k++) H[k] = Math.max(-32768, Math.min(32767, Math.round(A.H[k] * 100)));
    let s = ''; const u8 = new Uint8Array(H.buffer); for (let k = 0; k < u8.length; k += 32768) s += String.fromCharCode.apply(null, u8.subarray(k, k + 32768));
    sim = { grille: { ox: A.ox, oy: A.oy, cx: A.cx, cy: A.cy, nx: A.nx, ny: A.ny }, h: btoa(s) };
  }
  return { tps, sim };
}

// ---------------------------------------------------------------- comparaison
function compareSim(att, obt) {
  if (!att && !obt) return null;
  if (!att || !obt) return 'simulation ' + (att ? 'absente' : 'nouvelle');
  const g1 = att.grille, g2 = obt.grille;
  // la grille suit l'encombrement des parcours : si elle a bougé, chaque cellule attendue est comparée à la cellule obtenue la plus proche
  const A = att.H, nx = g1.nx, ny = g1.ny, meme = ['nx', 'ny'].every(k => g1[k] === g2[k]) && ['ox', 'oy', 'cx', 'cy'].every(k => Math.abs(g1[k] - g2[k]) < 1e-9);
  const B = meme ? obt.H : (() => { const o = new Int16Array(nx * ny).fill(-32768); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = g1.ox + i * g1.cx, y = g1.oy + j * g1.cy, i2 = Math.round((x - g2.ox) / g2.cx), j2 = Math.round((y - g2.oy) / g2.cy); if (i2 >= 0 && j2 >= 0 && i2 < g2.nx && j2 < g2.ny) o[j * nx + i] = obt.H[j2 * g2.nx + i2]; } return o; })();
  let n = 0, max = 0, ou = null, creux = 0, plein = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (A[k] === B[k] || B[k] === -32768) continue;
    // tolérance d'une cellule : un bord décalé de moins d'une cellule n'est pas une différence
    let lo = 32767, hi = -32768; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue; const v = A[jj * nx + ii]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const d = B[k] < lo - 2 ? B[k] - lo : B[k] > hi + 2 ? B[k] - hi : 0; if (!d) continue;
    n++; if (d < 0) creux++; else plein++;
    if (Math.abs(d) > Math.abs(max)) { max = d; ou = [g1.ox + i * g1.cx, g1.oy + j * g1.cy]; }
  }
  if (!n) return meme ? null : `grille de simulation déplacée (${g1.nx}×${g1.ny} → ${g2.nx}×${g2.ny}), pièce usinée identique`;
  return `pièce usinée différente sur ${n} cellule(s) de ${g1.cx.toFixed(2)} mm (${creux} plus creuse(s), ${plein} plus haute(s)) ; écart max ${(max / 100).toFixed(2)} mm vers X${ou[0].toFixed(1)} Y${ou[1].toFixed(1)}`;
}
const lireSim = f => { if (!fs.existsSync(f)) return null; const o = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString()); const b = Buffer.from(o.h, 'base64'); o.H = new Int16Array(b.buffer, b.byteOffset, b.length / 2); return o; };
const simObtenue = s => { if (!s) return null; const b = Buffer.from(s.h, 'base64'); return { ...s, H: new Int16Array(b.buffer, b.byteOffset, b.length / 2) }; };

async function main() {
  const args = process.argv.slice(2), maj = args.includes('--maj'), filtre = args.find(a => !a.startsWith('--'));
  const dossier = {}; for (const d of [PROJETS, PRIVES]) if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (f.endsWith('.copo')) dossier[f.slice(0, -5)] = d;
  const projets = Object.keys(dossier).filter(p => !filtre || p.includes(filtre)).sort();
  if (!projets.length) throw new Error('Aucun projet ne correspond à « ' + filtre + ' ».');
  fs.mkdirSync(ATTENDUS, { recursive: true });
  const srv = await serveur(RACINE), url = `http://127.0.0.1:${srv.address().port}/index.html`;
  const nav = await lancer({ headless: true });
  let echecs = 0;
  try {
    for (const projet of projets) {
      // un contexte par projet : mémoire locale vierge, la bibliothèque d'outils ne passe pas d'un projet à l'autre
      const t0 = Date.now(), contexte = await nav.createBrowserContext(), page = await contexte.newPage(), erreursPage = [];
      page.on('pageerror', e => erreursPage.push(e.message));
      await page.evaluateOnNewDocument(() => {
        localStorage.setItem('copo.welcomeOff', '1'); localStorage.setItem('copo.lang', 'fr');
        localStorage.setItem('copo.noWorker', '1'); // calcul dans la page : plus simple à suivre (verifier-gcode.js compare avec la tâche de fond)
      });
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForFunction(() => typeof openProjectText === 'function' && typeof makeSim === 'function');
      const r = await page.evaluate(parcoursDansLaPage, fs.readFileSync(path.join(dossier[projet], projet + '.copo'), 'utf8'), CELLULES);
      await contexte.close();
      const AT = dossier[projet] === PRIVES ? PRIVES : ATTENDUS, fJ = path.join(AT, projet + '.parcours.json'), fS = path.join(AT, projet + '.sim.gz'), msgs = erreursPage.map(e => 'erreur JavaScript : ' + e);
      const duree = ((Date.now() - t0) / 1000).toFixed(0) + ' s';
      if (maj) {
        fs.writeFileSync(fJ, JSON.stringify(r.tps, null, 1) + '\n');
        if (r.sim) fs.writeFileSync(fS, zlib.gzipSync(JSON.stringify(r.sim), { level: 9 })); else if (fs.existsSync(fS)) fs.unlinkSync(fS);
        console.log(`${msgs.length ? 'ÉCHEC' : 'écrit'}  ${projet} (${r.tps.length} parcours, ${duree})${msgs.length ? '\n  ' + msgs.join('\n  ') : ''}`);
        if (msgs.length) echecs++;
        continue;
      }
      if (!fs.existsSync(fJ)) msgs.push('pas de résultat attendu : lancez d’abord « node tests/verifier-parcours.js ' + projet + ' --maj »');
      else {
        const att = JSON.parse(fs.readFileSync(fJ, 'utf8'));
        const parNom = new Map(att.map(t => [t.nom, t]));
        for (const t of r.tps) {
          const a = parNom.get(t.nom); if (!a) { msgs.push(`parcours nouveau : « ${t.nom} »`); continue; } parNom.delete(t.nom);
          const d = [];
          if (a.erreur !== t.erreur) d.push(`erreur « ${a.erreur} » → « ${t.erreur} »`);
          if (a.resume !== t.resume) d.push(`résumé « ${a.resume} » → « ${t.resume} »`);
          if (a.empreinte !== t.empreinte) d.push(`mouvements ${a.mouvements} → ${t.mouvements}, longueur coupée ${a.longueur} → ${t.longueur} mm` + (JSON.stringify(a.encombrement) !== JSON.stringify(t.encombrement) ? `, encombrement ${JSON.stringify(a.encombrement)} → ${JSON.stringify(t.encombrement)}` : ''));
          if (d.length) msgs.push(`« ${t.nom} » : ${d.join(' ; ')}`);
        }
        for (const n of parNom.keys()) msgs.push(`parcours disparu : « ${n} »`);
        const s = compareSim(lireSim(fS), simObtenue(r.sim)); if (s) msgs.push(s);
      }
      if (msgs.length) { echecs++; console.log(`ÉCHEC  ${projet} (${duree})\n  ${msgs.join('\n  ')}`); }
      else console.log(`ok     ${projet} (${r.tps.length} parcours, ${duree})`);
    }
  } finally { await nav.close(); srv.close(); }
  console.log(`\n${projets.length - echecs} / ${projets.length} projets ${maj ? 'écrits' : 'conformes'}${echecs ? ` — ${echecs} en échec` : ''}.`);
  process.exitCode = echecs ? 1 : 0;
}

main().catch(e => { console.error(e.message || e); process.exitCode = 2; });
