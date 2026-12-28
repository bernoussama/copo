// ---------- Essai (issue 108) : solveur d'esquisse de SolidCraft en WebAssembly — VERSION TEST SEULEMENT ----------
// Chargé par test.html uniquement (tools/make-test.js). Le solveur (lib/esquisse/, compilé par la CI depuis tools/esquisse-wasm)
// reçoit et rend une esquisse au format JSON de SolidCraft : { points:[{id,pos,fixed}], curves:[{id,type,…}], constraints:[{id,type,…}] }.
'use strict';
const ESQ = { mod: null, ms: 0, sk: null, res: null, err: '' };
async function esqLoad() { if (ESQ.mod) return ESQ.mod; const t0 = performance.now(), base = new URL('lib/esquisse/', location.href);
  const m = await import(new URL('copo_esquisse.js', base).href); await m.default({ module_or_path: new URL('copo_esquisse_bg.wasm', base) }); ESQ.mod = m; ESQ.ms = performance.now() - t0; return m; }
// platine de référence : rectangle L × H, 4 trous Ø d à « marge » des bords, entraxes ex × ey (mêmes indices que tools/esquisse-wasm/examples/platine.rs)
function esqPlatine(o) { const P = (id, x, y, f) => ({ id, pos: [x, y], fixed: !!f }), pts = [P('origin', 0, 0, 1), P('p1', 0, 0), P('p2', o.L * 0.97, 1), P('p3', o.L * 0.98, o.H * 0.96), P('p4', 1, o.H * 1.02), P('p5', o.m + 1, o.m - 1), P('p6', o.m + o.ex - 1, o.m + 1), P('p7', o.m + o.ex + 1, o.m + o.ey - 1), P('p8', o.m - 1, o.m + o.ey + 1)];
  const curves = [1, 2, 3, 4].map((a, i) => ({ id: 'l' + (i + 1), type: 'line', a, b: i === 3 ? 1 : a + 1, construction: false })).concat([5, 6, 7, 8].map((c, i) => ({ id: 'c' + (i + 1), type: 'circle', c, r: o.d / 2 * (1 + i * 0.05), construction: false })));
  let k = 0; const C = (type, f) => ({ id: 'k' + (++k), type, ...f });
  const constraints = [C('fix', { p: 1 }), C('horizontal', { l: 0 }), C('horizontal', { l: 2 }), C('vertical', { l: 1 }), C('vertical', { l: 3 }), C('length', { l: 0, value: o.L }), C('length', { l: 1, value: o.H }),
    C('distance_x', { p: 1, q: 5, value: o.m }), C('distance_y', { p: 1, q: 5, value: o.m }), C('horizontal_points', { p: 5, q: 6 }), C('vertical_points', { p: 5, q: 8 }), C('vertical_points', { p: 6, q: 7 }), C('horizontal_points', { p: 8, q: 7 }),
    C('distance_x', { p: 5, q: 6, value: o.ex }), C('distance_y', { p: 5, q: 8, value: o.ey }), C('diameter', { c: 4, value: o.d }), C('equal', { a: 4, b: 5 }), C('equal', { a: 4, b: 6 }), C('equal', { a: 4, b: 7 })];
  return { points: pts, curves, constraints, counters: { c: 4, k, l: 4, p: 8 } }; }
const esqVals = () => { const n = id => parseFloat(String($('#esq_' + id).value).replace(',', '.')); return { L: n('L') || 80, H: n('H') || 50, ex: n('ex') || 60, ey: n('ey') || 30, m: n('m') || 10, d: n('d') || 3.4 }; };
async function esqSolve(sk) { ESQ.err = ''; let m; try { m = await esqLoad(); } catch (e) { ESQ.err = 'Solveur introuvable : ' + (e.message || e) + ' (le fichier lib/esquisse/ est-il présent ?)'; esqShow(); return; }
  const t0 = performance.now(), r = JSON.parse(m.solve_json(JSON.stringify(sk))), dt = performance.now() - t0; if (!r.ok) { ESQ.err = 'Esquisse refusée : ' + r.err; esqShow(); return; }
  ESQ.sk = r.sketch; ESQ.res = { ...r.report, profiles: r.profiles, ms: dt }; esqShow(); }
// géométrie résolue → segments (lignes, arcs échantillonnés) et cercles
function esqGeom(sk) { const P = sk.points.map(p => p.pos), segs = [], circles = [];
  for (const c of sk.curves || []) { if (c.construction) continue;
    if (c.type === 'line') segs.push([P[c.a], P[c.b]]);
    else if (c.type === 'circle') circles.push({ c: P[c.c], r: c.r });
    else if (c.type === 'arc') { const C = P[c.c], A = P[c.a], B = P[c.b], r = Math.hypot(A[0] - C[0], A[1] - C[1]); let a0 = Math.atan2(A[1] - C[1], A[0] - C[0]), a1 = Math.atan2(B[1] - C[1], B[0] - C[0]); if (a1 <= a0) a1 += 2 * Math.PI; let q = [C[0] + r * Math.cos(a0), C[1] + r * Math.sin(a0)]; for (let i = 1; i <= 32; i++) { const t = a0 + (a1 - a0) * i / 32, n = [C[0] + r * Math.cos(t), C[1] + r * Math.sin(t)]; segs.push([q, n]); q = n; } } }
  return { segs, circles }; }
function esqShow() { const W = $('#esqWin'); if (!W || W.hidden) return; const info = $('#esqInfo'), cv = $('#esqPv'), g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
  if (ESQ.err) { info.textContent = ESQ.err; return; } if (!ESQ.sk) { info.textContent = 'Chargement du solveur…'; return; }
  const G = esqGeom(ESQ.sk); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const ext = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const s of G.segs) for (const p of s) ext(p[0], p[1]); for (const c of G.circles) { ext(c.c[0] - c.r, c.c[1] - c.r); ext(c.c[0] + c.r, c.c[1] + c.r); } if (!isFinite(x0)) { x0 = y0 = 0; x1 = y1 = 1; }
  const k = Math.min((cv.width - 20) / Math.max(1e-6, x1 - x0), (cv.height - 20) / Math.max(1e-6, y1 - y0)), X = x => 10 + (x - x0) * k, Y = y => cv.height - 10 - (y - y0) * k, R = ESQ.res, full = R && R.status === 'solved' && !R.dof;
  g.strokeStyle = R && R.status !== 'solved' ? '#e5484d' : full ? '#30a46c' : getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4f7cff'; g.lineWidth = 1.6;
  for (const s of G.segs) { g.beginPath(); g.moveTo(X(s[0][0]), Y(s[0][1])); g.lineTo(X(s[1][0]), Y(s[1][1])); g.stroke(); } for (const c of G.circles) { g.beginPath(); g.arc(X(c.c[0]), Y(c.c[1]), c.r * k, 0, 2 * Math.PI); g.stroke(); }
  info.textContent = 'Solveur chargé en ' + Math.round(ESQ.ms) + ' ms · résolution ' + R.ms.toFixed(1) + ' ms · ' + (R.status === 'solved' ? (R.dof ? R.dof + ' degré(s) de liberté' : 'entièrement contrainte') : 'en conflit : ' + (R.failing || []).join(', ')) + ' · ' + R.profiles + ' profil(s) · ' + ESQ.sk.points.length + ' points, ' + (ESQ.sk.curves || []).length + ' courbes, ' + ESQ.sk.constraints.length + ' contraintes'; }
function esqToVectors() { if (!ESQ.sk) return; const G = esqGeom(ESQ.sk), g = uid(), made = []; ensureActiveLayer();
  for (const c of mvChain(G.segs, 1e-4)) { const s = mkShape(nodesFromPts(c.P), c.closed, { g }); if (s) made.push(s); }
  for (const c of G.circles) { const s = mkShape(ellipseNodes(c.c, c.r, c.r), true, { g }); if (s) made.push(s); }
  S.sel = new Set(made.map(s => s.id)); commit(); renderSel(); dRefresh(); draw(); toast(made.length + ' vecteur(s) créé(s) depuis l’esquisse (essai).'); }
async function esqOpenFile(f) { try { const d = JSON.parse(await f.text()), sks = (d.features || []).filter(x => x.type === 'sketch' && x.sketch).map(x => x.sketch); const sk = sks[0] || (d.points && d.constraints ? d : null); if (!sk) return toast('Aucune esquisse dans ce fichier.'); if (sks.length > 1) toast(sks.length + ' esquisses dans le fichier : la première est ouverte.'); await esqSolve(sk); } catch (e) { toast('Fichier illisible : ' + (e.message || e)); } }
function esqSaveFile() { if (!ESQ.sk) return; const doc = { format: 'solidcraft/40', name: 'Esquisse COPO', units: 'mm', params: [], next_id: 2, features: [{ id: 1, name: 'Esquisse COPO', suppressed: false, type: 'sketch', plane: { type: 'origin', name: 'XY' }, sketch: ESQ.sk }] };
  saveFile('esquisse-copo.solidcraft', new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), 'JSON'); }
function esqOpen() { closeMenus(); let W = $('#esqWin');
  if (!W) { W = document.createElement('div'); W.className = 'fwin'; W.id = 'esqWin'; W.hidden = true; W.style.cssText = 'width:560px;left:calc(50vw - 280px);top:80px';
    W.innerHTML = '<div class="fwin-head"><span class="grip" aria-hidden="true"></span><b>Esquisse paramétrique — essai (version test)</b><button class="iconbtn fwin-x" id="esqX" type="button" aria-label="Fermer">×</button></div>'
      + '<div class="fwin-body" style="display:grid;gap:10px"><p class="hint">Essai du solveur de SolidCraft (issue 108) sur une platine : changez une cote, la géométrie suit. Vert : entièrement contrainte ; rouge : contraintes en conflit.</p>'
      + '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">' + [['L', 'Largeur', 80], ['H', 'Hauteur', 50], ['m', 'Marge des trous', 10], ['ex', 'Entraxe X', 60], ['ey', 'Entraxe Y', 30], ['d', 'Diamètre', 3.4]].map(([k, l, v]) => '<label style="display:grid;gap:3px">' + l + ' (mm)<input type="number" step="0.1" id="esq_' + k + '" value="' + v + '"></label>').join('') + '</div>'
      + '<canvas id="esqPv" width="520" height="260" style="position:static;inset:auto;width:520px;height:260px;background:var(--raised);border:1px solid var(--line);border-radius:6px"></canvas><span class="hint" id="esqInfo" aria-live="polite"></span>'
      + '<div class="row"><button type="button" class="primary" id="esqVec">Créer les vecteurs</button><button type="button" id="esqOpenF">Ouvrir un fichier SolidCraft…</button><button type="button" id="esqSave">Enregistrer en .solidcraft</button><input type="file" id="esqFile" accept=".solidcraft,.json" hidden></div></div>';
    document.body.appendChild(W); W.addEventListener('input', e => { if (e.target.id && e.target.id.startsWith('esq_')) { clearTimeout(esqOpen.t); esqOpen.t = setTimeout(() => esqSolve(esqPlatine(esqVals())), 60); } });
    $('#esqX').onclick = () => fwClose('esqWin'); $('#esqVec').onclick = esqToVectors; $('#esqOpenF').onclick = () => $('#esqFile').click(); $('#esqFile').onchange = e => { const f = e.target.files[0]; if (f) esqOpenFile(f); e.target.value = ''; }; $('#esqSave').onclick = esqSaveFile; }
  fwOpen('esqWin'); esqShow(); esqSolve(esqPlatine(esqVals())); }
Object.assign(ACTS, { esqOpen: () => esqOpen() });
