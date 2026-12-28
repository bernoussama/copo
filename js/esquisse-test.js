// ---------- Issue 108 : esquisse paramétrique — VERSION TEST SEULEMENT (chargé par test.html, tools/make-test.js) ----------
// Solveur : celui de SolidCraft (crates/sketch, MIT OR Apache-2.0) compilé en WebAssembly (lib/esquisse/, CI « Solveur d'esquisse (essai) »).
// Une esquisse = { id, name, layer, sk } où sk est au format d'esquisse de SolidCraft : { points:[{id,pos,fixed}], curves:[{id,type,…}], constraints:[{id,type,…}], counters }.
// Les indices des contraintes : p, q = points ; l, a, b, c = courbes. Ceux des courbes : a, b, c = points.
'use strict';
const ESQ = { mod: null, ms: 0 };
async function esqLoad() { if (ESQ.mod) return ESQ.mod; const t0 = performance.now(), base = new URL('lib/esquisse/', location.href);
  const m = await import(new URL('copo_esquisse.js', base).href); await m.default({ module_or_path: new URL('copo_esquisse_bg.wasm', base) }); ESQ.mod = m; ESQ.ms = performance.now() - t0; return m; }
var SKM = null; // mode esquisse : { id, tool, sel: Set('p3', 'c1', 'k4'), st (état de l'outil), hov, drag, lab: [] }
const SK_NAMES = { coincident: 'coïncidence', horizontal: 'horizontale', vertical: 'verticale', horizontal_points: 'points alignés horizontalement', vertical_points: 'points alignés verticalement', fix: 'point fixe', distance: 'distance', distance_x: 'distance en X', distance_y: 'distance en Y', length: 'longueur', radius: 'rayon', diameter: 'diamètre', equal: 'égalité', parallel: 'parallèles', perpendicular: 'perpendiculaires', tangent: 'tangence', midpoint: 'milieu', concentric: 'concentriques', point_line_distance: 'distance point-ligne', point_on_curve: 'point sur la courbe', angle: 'angle', symmetric: 'symétrie', collinear: 'alignées' };
const skDeg = v => String(+(v * 180 / Math.PI).toFixed(3));
// calcul simple pour les cotes : nombres, + − × ÷, parenthèses (rien d'autre n'est évalué)
function skExpr(t, env) { const s = String(t).replace(/,/g, '.').replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/'); if (!s || !/^[-+*/().0-9A-Za-z_]+$/.test(s)) return null; let i = 0;
  const num = () => { const m = /^\d*\.?\d+(?:e[-+]?\d+)?/.exec(s.slice(i)) || /^\d+\.?/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return parseFloat(m[0]); };
  const fac = () => { if (s[i] === '-') { i++; return -fac(); } if (s[i] === '+') { i++; return fac(); } if (s[i] === '(') { i++; const v = sum(); if (s[i++] !== ')') throw 0; return v; } const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)); if (m) { i += m[0].length; if (!env || !(m[0] in env)) throw 0; return env[m[0]]; } return num(); };
  const prod = () => { let v = fac(); while (s[i] === '*' || s[i] === '/') { const o = s[i++], w = fac(); v = o === '*' ? v * w : v / w; } return v; };
  const sum = () => { let v = prod(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], w = prod(); v = o === '+' ? v + w : v - w; } return v; };
  try { const v = sum(); return i === s.length && isFinite(v) ? v : null; } catch (e) { return null; } }
// noms des contraintes traduits ici, pas dans le dictionnaire commun (mots courts : « rayon », « milieu »… y changeraient d'autres textes)
const SK_NAMES_X = { en: {"coïncidence": "coincident", "horizontale": "horizontal", "verticale": "vertical", "points alignés horizontalement": "points aligned horizontally", "points alignés verticalement": "points aligned vertically", "point fixe": "fixed point", "distance en X": "X distance", "distance en Y": "Y distance", "longueur": "length", "rayon": "radius", "diamètre": "diameter", "égalité": "equal", "parallèles": "parallel", "perpendiculaires": "perpendicular", "tangence": "tangent", "milieu": "midpoint", "concentriques": "concentric", "distance point-ligne": "point-line distance", "point sur la courbe": "point on curve", "angle": "angle", "symétrie": "symmetric", "alignées": "collinear", "distance": "distance"}, de: {"coïncidence": "deckungsgleich", "horizontale": "horizontal", "verticale": "vertikal", "points alignés horizontalement": "horizontal ausgerichtete Punkte", "points alignés verticalement": "vertikal ausgerichtete Punkte", "point fixe": "fester Punkt", "distance en X": "Abstand in X", "distance en Y": "Abstand in Y", "longueur": "Länge", "rayon": "Radius", "diamètre": "Durchmesser", "égalité": "gleich", "parallèles": "parallel", "perpendiculaires": "senkrecht", "tangence": "tangential", "milieu": "Mittelpunkt", "concentriques": "konzentrisch", "distance point-ligne": "Abstand Punkt–Linie", "point sur la courbe": "Punkt auf Kurve", "angle": "Winkel", "symétrie": "symmetrisch", "alignées": "kollinear", "distance": "Abstand"} };
const skNm = t => { const f = SK_NAMES[t] || t; return LANG === 'fr' ? f : ((SK_NAMES_X[LANG] || SK_NAMES_X.en)[f] || f); };
const SK_DIM = new Set(['distance', 'distance_x', 'distance_y', 'length', 'radius', 'diameter', 'point_line_distance', 'angle']);
const skRec = () => SKM && (S.sketches || []).find(r => r.id === SKM.id);
const skId = (sk, pre) => { sk.counters = sk.counters || {}; sk.counters[pre] = (sk.counters[pre] || 0) + 1; return pre + sk.counters[pre]; };
const skP = (sk, q) => { sk.points.push({ id: skId(sk, 'p'), pos: [q[0], q[1]], fixed: false }); return sk.points.length - 1; };
const skC = (sk, o) => { sk.curves.push({ id: skId(sk, o.type === 'line' ? 'l' : o.type === 'circle' ? 'c' : 'a'), construction: !!(SKM && SKM.cons), ...o }); return sk.curves.length - 1; };
const skK = (sk, type, f) => { sk.constraints.push({ id: skId(sk, 'k'), type, ...f }); return sk.constraints.length - 1; };
const skPos = (sk, i) => sk.points[i].pos;
function skNewRec() { S.sketches = S.sketches || []; let n = S.sketches.length + 1; const base = tr('Esquisse'); while (S.sketches.some(r => r.name === base + ' ' + n)) n++;
  const rec = { id: 'sk' + uid(), name: base + ' ' + n, layer: S.layerActive, sk: { points: [{ id: 'origin', pos: [0, 0], fixed: true }], curves: [], constraints: [], counters: {} } }; S.sketches.push(rec); return rec; }
// ----- résolution : la solution remplace l'esquisse ; un échec rend l'état d'avant et nomme les contraintes en cause
function skSolve(rec) { const r = JSON.parse(ESQ.mod.solve_json(JSON.stringify(rec.sk))); if (!r.ok) return { ok: false, why: r.err }; if (r.report.status !== 'solved') return { ok: false, rep: r.report }; rec.sk = r.sketch; rec.rep = { ...r.report, profiles: r.profiles }; return { ok: true }; }
function skWhy(rec, res) { if (res.why) return res.why; const ids = (res.rep && res.rep.failing) || [], L = ids.map(id => { const k = rec.sk.constraints.find(c => c.id === id); return k ? skNm(k.type) + (k.value != null ? ' ' + fr(k.value, 2) : '') : id; }); return L.length ? trf('en conflit avec : {x}', { x: [...new Set(L)].join(', ') }) : tr('le solveur ne trouve pas de solution'); }
const skSave = rec => JSON.stringify({ sk: rec.sk, vars: rec.vars, ex: rec.ex, pats: rec.pats });
function skLoad(rec, t) { const o = JSON.parse(t); rec.sk = o.sk; rec.vars = o.vars; rec.ex = o.ex; rec.pats = o.pats; }
function skChange(fn, quiet) { const rec = skRec(); if (!rec) return false; const before = skSave(rec); let res;
  try { fn(rec.sk, rec); skApply(rec); res = skSolve(rec); } catch (e) { res = { ok: false, why: typeof e === 'string' ? e : String(e && e.message || e) }; }
  if (!res.ok) { const why = skWhy(rec, res); skLoad(rec, before); skSolve(rec); if (!quiet) toast(trf('Refusé : {x}.', { x: why })); skPanel(); draw(); return false; }
  skOut(rec); commit(); skPanel(); draw(); return true; }
// ----- sortie : vecteurs ordinaires (identifiants stables : un parcours qui les utilise suit l'esquisse)
function skGeom(sk, withCons) { const P = sk.points.map(p => p.pos), segs = [], circles = [];
  for (const c of sk.curves) { if (c.construction && !withCons) continue;
    if (c.type === 'line') segs.push([P[c.a], P[c.b]]);
    else if (c.type === 'circle') circles.push({ c: P[c.c], r: c.r });
    else if (c.type === 'arc') { const C = P[c.c], A = P[c.a], B = P[c.b], r = Math.hypot(A[0] - C[0], A[1] - C[1]); let a0 = Math.atan2(A[1] - C[1], A[0] - C[0]), a1 = Math.atan2(B[1] - C[1], B[0] - C[0]); if (a1 <= a0) a1 += 2 * Math.PI; let q = A; const n = Math.max(1, Math.ceil((a1 - a0) / (Math.PI / 2) - 1e-9)), bu = Math.tan((a1 - a0) / n / 4); for (let i = 1; i <= n; i++) { const t = a0 + (a1 - a0) * i / n, w = i === n ? B : [C[0] + r * Math.cos(t), C[1] + r * Math.sin(t)]; segs.push([q, w, bu]); q = w; } } } // vrais arcs (morceaux de 90° au plus), comme arcNodes
  return { segs, circles }; }
// chaînage des morceaux en contours, en gardant les arcs (renflement b, de signe inversé si le morceau est parcouru à l'envers)
function skChainB(segs, eps) { const k = p => Math.round(p[0] / eps) + ',' + Math.round(p[1] / eps), adj = new Map(), used = new Uint8Array(segs.length), out = [];
  segs.forEach((s, i) => { for (const e of [0, 1]) { const q = k(s[e]); if (!adj.has(q)) adj.set(q, []); adj.get(q).push(i); } });
  const next = (p, i) => { const L = adj.get(k(p)); if (!L || L.length !== 2) return -1; const j = L[0] === i ? L[1] : L[0]; return used[j] ? -1 : j; };
  for (let i = 0; i < segs.length; i++) { if (used[i]) continue; used[i] = 1; const E = [[segs[i][0], segs[i][1], segs[i][2] || 0]];
    for (let end = E[0][1], cur = i; ;) { const j = next(end, cur); if (j < 0) break; used[j] = 1; const s = segs[j], fw = k(s[0]) === k(end); E.push(fw ? [s[0], s[1], s[2] || 0] : [s[1], s[0], -(s[2] || 0)]); end = E[E.length - 1][1]; cur = j; }
    for (let st = E[0][0], cur = i; ;) { const j = next(st, cur); if (j < 0 || used[j]) break; used[j] = 1; const s = segs[j], fw = k(s[1]) === k(st); E.unshift(fw ? [s[0], s[1], s[2] || 0] : [s[1], s[0], -(s[2] || 0)]); st = E[0][0]; cur = j; }
    const closed = E.length > 1 && k(E[0][0]) === k(E[E.length - 1][1]), nodes = E.map(e => { const n = NODE(e[0][0], e[0][1]); if (e[2]) n.b = e[2]; return n; }); if (!closed) nodes.push(NODE(E[E.length - 1][1][0], E[E.length - 1][1][1])); out.push({ nodes, closed }); }
  return out; }
function skOut(rec) { const G = skGeom(rec.sk), out = skChainB(G.segs, 1e-4); for (const c of G.circles) out.push({ nodes: ellipseNodes(c.c, c.r, c.r), closed: true });
  const old = new Map(S.shapes.filter(s => s.sk === rec.id).map(s => [s.id, s])); S.shapes = S.shapes.filter(s => s.sk !== rec.id);
  out.forEach((o, k) => { const id = rec.id + '_' + k, prev = old.get(id), s = refresh({ id, nodes: o.nodes, closed: o.closed, layer: prev ? prev.layer : rec.layer, g: rec.id, sk: rec.id }); S.shapes.push(s); });
  for (const tp of S.tps) if (tp.shapeIds.some(id => old.has(id))) tp.stale = true; }
// ----- repérage à l'écran
const SKR = 7;
function skHit(X, Y) { const rec = skRec(); if (!rec) return null; const sk = rec.sk; let best = null, bd = SKR + 1;
  sk.points.forEach((p, i) => { const d = Math.hypot(sx(p.pos[0]) - X, sy(p.pos[1]) - Y); if (d < bd) { bd = d; best = 'p' + i; } }); if (best) return best;
  for (const L of SKM.lab || []) if (X >= L.x - 3 && X <= L.x + L.w + 3 && Y >= L.y - 3 && Y <= L.y + L.h + 3) return 'k' + L.i;
  bd = SKR; sk.curves.forEach((c, i) => { let d = Infinity; const P = j => [sx(sk.points[j].pos[0]), sy(sk.points[j].pos[1])];
    if (c.type === 'line') { const a = P(c.a), b = P(c.b), dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((X - a[0]) * dx + (Y - a[1]) * dy) / L2)) : 0; d = Math.hypot(X - a[0] - t * dx, Y - a[1] - t * dy); }
    else { const C = P(c.c), r = c.type === 'circle' ? c.r * S.view.s : Math.hypot(P(c.a)[0] - C[0], P(c.a)[1] - C[1]); d = Math.abs(Math.hypot(X - C[0], Y - C[1]) - r);
      if (c.type === 'arc') { const A = skPos(sk, c.a), B = skPos(sk, c.b), Cw = skPos(sk, c.c), w = [wx(X), wy(Y)]; let a0 = Math.atan2(A[1] - Cw[1], A[0] - Cw[0]), a1 = Math.atan2(B[1] - Cw[1], B[0] - Cw[0]), t = Math.atan2(w[1] - Cw[1], w[0] - Cw[0]); if (a1 <= a0) a1 += 2 * Math.PI; if (t < a0) t += 2 * Math.PI; if (t > a1) d = Infinity; } }
    if (d < bd) { bd = d; best = 'c' + i; } });
  return best; }
// un clic de tracé : point existant de l'esquisse sous le curseur (coïncidence par partage), sinon nouveau point accroché au dessin
function skPick(sk, p, X, Y) { const h = skHit(X, Y); if (h && h[0] === 'p') return +h.slice(1);
  if (h && h[0] === 'c' && !SKM.alt) { const ci = +h.slice(1), c = sk.curves[ci];
    if (c.type === 'line') { const A = skPos(sk, c.a), B = skPos(sk, c.b), M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      if (Math.hypot(sx(M[0]) - X, sy(M[1]) - Y) < SKR + 2) { const i = skP(sk, M); skK(sk, 'midpoint', { p: i, l: ci }); return i; }
      const d = [B[0] - A[0], B[1] - A[1]], L2 = d[0] * d[0] + d[1] * d[1] || 1, t = ((p[0] - A[0]) * d[0] + (p[1] - A[1]) * d[1]) / L2, i = skP(sk, [A[0] + t * d[0], A[1] + t * d[1]]); skK(sk, 'point_on_curve', { p: i, c: ci }); return i; }
    const C = skPos(sk, c.c), r = c.type === 'circle' ? c.r : Math.hypot(skPos(sk, c.a)[0] - C[0], skPos(sk, c.a)[1] - C[1]), g = Math.atan2(p[1] - C[1], p[0] - C[0]), i = skP(sk, [C[0] + r * Math.cos(g), C[1] + r * Math.sin(g)]); skK(sk, 'point_on_curve', { p: i, c: ci }); return i; }
  return skP(sk, snap(p)); }
// ----- oblong (deux centres puis un point du bord) et congé (sur un coin de deux lignes)
function skSlot(sk, c1, c2, r) { const d = [c2[0] - c1[0], c2[1] - c1[1]], L = Math.hypot(d[0], d[1]); if (L < 1e-6 || r < 1e-6) return; const n = [-d[1] / L * r, d[0] / L * r];
  const C1 = skP(sk, c1), C2 = skP(sk, c2), P1 = skP(sk, [c1[0] - n[0], c1[1] - n[1]]), P2 = skP(sk, [c2[0] - n[0], c2[1] - n[1]]), P3 = skP(sk, [c2[0] + n[0], c2[1] + n[1]]), P4 = skP(sk, [c1[0] + n[0], c1[1] + n[1]]);
  const l0 = skC(sk, { type: 'line', a: P1, b: P2 }), a2 = skC(sk, { type: 'arc', c: C2, a: P2, b: P3 }), l1 = skC(sk, { type: 'line', a: P3, b: P4 }), a1 = skC(sk, { type: 'arc', c: C1, a: P4, b: P1 });
  skK(sk, 'tangent', { a: l0, b: a2 }); skK(sk, 'tangent', { a: a2, b: l1 }); skK(sk, 'tangent', { a: l1, b: a1 }); skK(sk, 'tangent', { a: a1, b: l0 }); skK(sk, 'equal', { a: a1, b: a2 });
  if (!SKM.alt) skHV(sk, l0); }
function skFillet(sk, pi, r) { const L = sk.curves.map((c, i) => [c, i]).filter(([c]) => c.type === 'line' && !c.construction && (c.a === pi || c.b === pi)); if (L.length !== 2) return 'il faut un coin où se rejoignent exactement deux lignes';
  const P = skPos(sk, pi), far = ([c]) => skPos(sk, c.a === pi ? c.b : c.a), A = far(L[0]), B = far(L[1]), u = [A[0] - P[0], A[1] - P[1]], v = [B[0] - P[0], B[1] - P[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
  const cs = (u[0] * v[0] + u[1] * v[1]) / (lu * lv), th = Math.acos(Math.max(-1, Math.min(1, cs))); if (th < 1e-3 || th > Math.PI - 1e-3) return 'les deux lignes sont alignées';
  const t = r / Math.tan(th / 2); if (t >= lu || t >= lv) return 'rayon trop grand pour ces lignes';
  const T1 = [P[0] + u[0] / lu * t, P[1] + u[1] / lu * t], T2 = [P[0] + v[0] / lv * t, P[1] + v[1] / lv * t], bis = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], lb = Math.hypot(...bis), h = r / Math.sin(th / 2), Cc = [P[0] + bis[0] / lb * h, P[1] + bis[1] / lb * h];
  const i1 = skP(sk, T1), i2 = skP(sk, T2), ic = skP(sk, Cc); for (const [[c], j] of [[L[0], i1], [L[1], i2]]) { if (c.a === pi) c.a = j; else c.b = j; }
  const cr = (T1[0] - Cc[0]) * (T2[1] - Cc[1]) - (T1[1] - Cc[1]) * (T2[0] - Cc[0]), arc = skC(sk, cr > 0 ? { type: 'arc', c: ic, a: i1, b: i2 } : { type: 'arc', c: ic, a: i2, b: i1 });
  skK(sk, 'tangent', { a: L[0][1], b: arc }); skK(sk, 'tangent', { a: L[1][1], b: arc }); skK(sk, 'radius', { c: arc, value: r });
  // l'ancien coin reste un point virtuel, à l'intersection des deux lignes : ses cotes tiennent toujours
  skK(sk, 'point_on_curve', { p: pi, c: L[0][1] }); skK(sk, 'point_on_curve', { p: pi, c: L[1][1] }); return null; }
function skHV(sk, l) { const c = sk.curves[l], A = skPos(sk, c.a), B = skPos(sk, c.b), a = Math.abs(Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI); if (a < 2.5 || a > 177.5) skK(sk, 'horizontal', { l }); else if (Math.abs(a - 90) < 2.5) skK(sk, 'vertical', { l }); }
// ----- souris
const HOOK = {
  down(p, e, X, Y) { const rec = skRec(); if (!rec) return true; const t = SKM.tool, st = SKM.st; SKM.alt = e.altKey;
    if (t === 'slot') { if (!st.a) { st.a = snap(p); return true; } if (!st.b) { st.b = snap(p); return true; } const a = st.a, b = st.b, q = snap(p); SKM.st = {};
      const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...d) || 1, r = Math.abs((q[0] - a[0]) * d[1] - (q[1] - a[1]) * d[0]) / L; skChange(sk => skSlot(sk, a, b, r)); return true; }
    if (t === 'fillet') { const h = skHit(X, Y); if (!h || h[0] !== 'p') { toast('Cliquez sur le coin à arrondir.'); return true; } const r = parseFloat(String($('#skFr').value).replace(',', '.')); if (!(r > 0)) return true; let why = null;
      skChange(sk => { why = skFillet(sk, +h.slice(1), r); }, !!0) ; if (why) toast(trf('Congé impossible : {x}.', { x: tr(why) })); return true; }
    if (t === 'sel') { const h = skHit(X, Y); if (!h) { if (!e.shiftKey) SKM.sel.clear(); skPanel(); draw(); return true; }
      if (e.shiftKey) { SKM.sel.has(h) ? SKM.sel.delete(h) : SKM.sel.add(h); } else if (!SKM.sel.has(h)) { SKM.sel.clear(); SKM.sel.add(h); }
      if (h[0] === 'p' && h !== 'p0') SKM.drag = { pts: [+h.slice(1)], at: p, moved: false };
      if (h[0] === 'c') { const c = rec.sk.curves[+h.slice(1)], pts = (c.type === 'line' ? [c.a, c.b] : c.type === 'circle' ? [c.c] : [c.c, c.a, c.b]).filter(i => i > 0); if (pts.length) SKM.drag = { pts, at: p, moved: false }; }
      if (SKM.drag) SKM.drag.org = SKM.drag.pts.map(i => rec.sk.points[i].pos.slice());
      if (h[0] === 'k') { const inp = $('#skDim_' + h.slice(1)); if (inp) { inp.focus(); inp.select(); } }
      skPanel(); draw(); return true; }
    if (t === 'pt') { skChange(sk => { skPick(sk, p, X, Y); }); return true; }
    if (t === 'line') { let ok = true; skChange(sk => { const i = skPick(sk, p, X, Y); if (st.last == null) { st.first = st.last = i; return; } if (i === st.last) return; const l = skC(sk, { type: 'line', a: st.last, b: i }); skHV(sk, l); const closed = i === st.first; st.last = closed ? null : i; if (closed) st.first = null; }, false) || (ok = false); if (!ok) st.last = st.first = null; return true; }
    if (t === 'rect') { if (!st.a) { st.a = snap(p); return true; } const a = st.a, b = snap(p); st.a = null; if (Math.abs(b[0] - a[0]) < 1e-6 || Math.abs(b[1] - a[1]) < 1e-6) return true;
      skChange(sk => { const q = [a, [b[0], a[1]], b, [a[0], b[1]]].map(v => skP(sk, v)), L = [0, 1, 2, 3].map(k => skC(sk, { type: 'line', a: q[k], b: q[(k + 1) % 4] })); skK(sk, 'horizontal', { l: L[0] }); skK(sk, 'horizontal', { l: L[2] }); skK(sk, 'vertical', { l: L[1] }); skK(sk, 'vertical', { l: L[3] }); }); return true; }
    if (t === 'circle') { if (st.c == null) { let ci = null; skChange(sk => { ci = skPick(sk, p, X, Y); }, true); st.c = ci; return true; } const ci = st.c; st.c = null; skChange(sk => { const C = skPos(sk, ci), q = snap(p), r = Math.hypot(q[0] - C[0], q[1] - C[1]); if (r > 1e-6) skC(sk, { type: 'circle', c: ci, r }); }); return true; }
    if (t === 'arc') { if (st.c == null) { let ci = null; skChange(sk => { ci = skPick(sk, p, X, Y); }, true); st.c = ci; return true; } if (st.a == null) { let ai = null; skChange(sk => { ai = skPick(sk, p, X, Y); }, true); st.a = ai; return true; }
      const ci = st.c, ai = st.a; st.c = st.a = null; skChange(sk => { const C = skPos(sk, ci), A = skPos(sk, ai), r = Math.hypot(A[0] - C[0], A[1] - C[1]), q = snap(p), ang = Math.atan2(q[1] - C[1], q[0] - C[0]), bi = skP(sk, [C[0] + r * Math.cos(ang), C[1] + r * Math.sin(ang)]); skC(sk, { type: 'arc', c: ci, a: ai, b: bi }); }); return true; }
    return true; },
  move(p, e, X, Y, held) { SKM.hov = p; SKM.hovX = [X, Y]; const D = SKM.drag, rec = skRec();
    if (held && D && rec) { const good = JSON.stringify(rec.sk), dx = p[0] - D.at[0], dy = p[1] - D.at[1];
      // un point, ou une courbe entière (ses points suivent ensemble) ; si les contraintes l'empêchent, on essaie le seul mouvement en X, puis en Y
      for (const [ux, uy] of [[dx, dy], [dx, 0], [0, dy]]) { const sk = rec.sk = JSON.parse(good); D.pts.forEach((i, j) => { sk.points[i].pos = [D.org[j][0] + ux, D.org[j][1] + uy]; sk.constraints.push({ id: '__drag', type: 'fix', p: i }); });
        if (skSolve(rec).ok) { rec.sk.constraints = rec.sk.constraints.filter(k => k.id !== '__drag'); D.moved = true; break; } rec.sk = JSON.parse(good); } }
    if (!held) { const h = skHit(X, Y); cv.style.cursor = SKM.tool === 'sel' ? (h ? 'pointer' : 'default') : 'crosshair'; if (SKM.tool !== 'sel') snap(p); }
    draw(); },
  up() { const D = SKM && SKM.drag; if (!D) return; SKM.drag = null; const rec = skRec(); if (rec && D.moved) { skSolve(rec); skOut(rec); commit(); } skPanel(); draw(); },
  dbl() { if (SKM.tool === 'line') { SKM.st = {}; draw(); } },
  rclick() { if (SKM.tool !== 'sel' && (SKM.st.last != null || SKM.st.c != null || SKM.st.a)) { SKM.st = {}; draw(); } else skTool('sel'); },
  key(e) { const k = e.key; if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return false;
    if (k === 'Escape') { if (SKM.tool !== 'sel' && Object.keys(SKM.st).some(x => SKM.st[x] != null)) { SKM.st = {}; draw(); } else if (SKM.tool !== 'sel') skTool('sel'); else skExit(); return true; }
    if (k === 'Delete' || k === 'Backspace') { skDelete(); return true; }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const T = { l: 'line', r: 'rect', c: 'circle', a: 'arc', p: 'pt', s: 'sel', o: 'slot', g: 'fillet' }[k.toLowerCase()]; if (T && !e.shiftKey) { skTool(T); return true; }
    const K = { h: 'horizontal', v: 'vertical', f: 'fix', d: 'distance', x: 'distance_x', y: 'distance_y', o: 'coincident', e: 'equal', t: 'tangent', s: 'symmetric', a: 'angle', p: 'parallel', n: 'perpendicular', m: 'midpoint', c: 'point_on_curve' }[k.toLowerCase()]; if (K && e.shiftKey) { skCon(K); return true; }
    return false; },
  draw(C) { skDraw(C); } };
// ----- dessin du mode esquisse
function skDraw(C) { const rec = skRec(); if (!rec) return; const sk = rec.sk, R = rec.rep, full = R && !R.dof, base = full ? '#30a46c' : C.acc, sel = '#ff9f1a', P = i => [sx(sk.points[i].pos[0]), sy(sk.points[i].pos[1])];
  ctx.save(); ctx.lineWidth = 2;
  sk.curves.forEach((c, i) => { const on = SKM.sel.has('c' + i); ctx.strokeStyle = on ? sel : c.construction ? C.muted : base; ctx.setLineDash(c.construction ? [6, 4] : []); ctx.beginPath();
    if (c.type === 'line') { const a = P(c.a), b = P(c.b); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    else if (c.type === 'circle') { const q = P(c.c); ctx.arc(q[0], q[1], c.r * S.view.s, 0, 2 * Math.PI); }
    else { const q = P(c.c), A = skPos(sk, c.a), B = skPos(sk, c.b), Cw = skPos(sk, c.c), r = Math.hypot(A[0] - Cw[0], A[1] - Cw[1]) * S.view.s, a0 = -Math.atan2(A[1] - Cw[1], A[0] - Cw[0]), a1 = -Math.atan2(B[1] - Cw[1], B[0] - Cw[0]); ctx.arc(q[0], q[1], r, a0, a1, true); }
    ctx.stroke(); });
  ctx.setLineDash([]);
  sk.points.forEach((p, i) => { const q = P(i), on = SKM.sel.has('p' + i); ctx.fillStyle = on ? sel : i === 0 ? C.muted : base; ctx.fillRect(q[0] - 3, q[1] - 3, 6, 6); });
  // contraintes : symboles et cotes (repérables au clic)
  SKM.lab = []; ctx.font = '600 11px ' + C.mono; ctx.textBaseline = 'top';
  const mid = l => { const c = sk.curves[l], a = P(c.a), b = P(c.b); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }, tag = (i, x, y, txt, dim) => { if (!dim && SKM.noGlyph) return; const w = ctx.measureText(txt).width + 6, on = SKM.sel.has('k' + i), bad = R && R.failing && R.failing.includes(sk.constraints[i].id); ctx.fillStyle = on ? sel : bad ? '#e5484d' : dim ? 'rgba(20,24,32,.85)' : 'rgba(20,24,32,.6)'; ctx.fillRect(x, y, w, 15); ctx.fillStyle = '#fff'; ctx.fillText(txt, x + 3, y + 2); SKM.lab.push({ i, x, y, w, h: 15 }); };
  const used = new Map(), slot = key => { const n = used.get(key) || 0; used.set(key, n + 1); return n * 17; };
  const made = skMade(rec); sk.constraints.forEach((k, i) => { if (made.has(k.id)) return; const v = k.value != null ? String(+(+k.value).toFixed(3)).replace('.', LANG === 'fr' ? ',' : '.') : '';
    if (k.type === 'horizontal' || k.type === 'vertical' || k.type === 'length') { const m = mid(k.l), o = slot('l' + k.l); tag(i, m[0] + 6, m[1] + 6 + o, k.type === 'horizontal' ? 'H' : k.type === 'vertical' ? 'V' : v, k.type === 'length'); }
    else if (k.type === 'fix') { const q = P(k.p); tag(i, q[0] + 5, q[1] + 5, '⚓', false); }
    else if (k.type === 'distance' || k.type === 'distance_x' || k.type === 'distance_y') { const a = P(k.p), b = P(k.q); ctx.strokeStyle = 'rgba(160,170,190,.7)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); if (k.type === 'distance_x') { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], a[1]); } else if (k.type === 'distance_y') { ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0], b[1]); } else { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); } ctx.stroke(); ctx.setLineDash([]);
      const m = k.type === 'distance_x' ? [(a[0] + b[0]) / 2, a[1]] : k.type === 'distance_y' ? [a[0], (a[1] + b[1]) / 2] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; tag(i, m[0] - 12, m[1] - 18 - slot('d' + Math.round(m[0]) + ',' + Math.round(m[1])), (k.type === 'distance_x' ? '↔' : k.type === 'distance_y' ? '↕' : '') + v, true); }
    else if (k.type === 'radius' || k.type === 'diameter') { const c = sk.curves[k.c], q = P(c.c), r = c.type === 'circle' ? c.r * S.view.s : Math.hypot(P(c.a)[0] - q[0], P(c.a)[1] - q[1]); tag(i, q[0] + r * 0.7 + 4, q[1] - r * 0.7 - 16, (k.type === 'radius' ? 'R' : '⌀') + v, true); }
    else if (k.type === 'point_line_distance') { const q = P(k.p); tag(i, q[0] + 6, q[1] - 18, v, true); }
    else if (k.type === 'angle') { const m = mid(k.b); tag(i, m[0] + 6, m[1] - 18 - slot('l' + k.b), '∠' + skDeg(k.value) + '°', true); }
    else if (k.type === 'symmetric') { const a = P(k.p), b = P(k.q); tag(i, (a[0] + b[0]) / 2 + 4, (a[1] + b[1]) / 2 - 18, '⇌', false); }
    else if (k.type === 'point_on_curve') { const q = P(k.p); tag(i, q[0] + 5, q[1] - 18 - slot('p' + k.p), '∈', false); }
    else if (k.type === 'collinear') { const m = mid(k.a); tag(i, m[0] - 14, m[1] + 6 + slot('l' + k.a), '≡', false); }
    else if (['parallel', 'perpendicular', 'equal', 'tangent', 'concentric'].includes(k.type)) { const g = { parallel: '∥', perpendicular: '⊥', equal: '=', tangent: 'T', concentric: '◎' }[k.type]; for (const j of [k.a, k.b]) { const c = sk.curves[j]; if (!c) continue; const m = c.type === 'line' ? mid(j) : P(c.c); tag(i, m[0] - 14, m[1] + 6 + slot('l' + j), g, false); } }
    else if (k.type === 'midpoint') { const q = P(k.p); tag(i, q[0] + 5, q[1] + 5, 'M', false); }
    else if (k.type === 'horizontal_points' || k.type === 'vertical_points') { const a = P(k.p), b = P(k.q); tag(i, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 4, k.type === 'horizontal_points' ? 'H·' : 'V·', false); } });
  // tracé en cours
  const st = SKM.st, h = SKM.hov; if (h && SKM.tool !== 'sel') { const q = snapMark ? snapMark.p : h; ctx.strokeStyle = C.acc; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]); ctx.beginPath();
    if (SKM.tool === 'line' && st.last != null) { const a = P(st.last); ctx.moveTo(a[0], a[1]); ctx.lineTo(sx(q[0]), sy(q[1])); }
    if (SKM.tool === 'slot' && st.a) { const b = st.b || q; ctx.moveTo(sx(st.a[0]), sy(st.a[1])); ctx.lineTo(sx(b[0]), sy(b[1])); if (st.b) { const d = [b[0] - st.a[0], b[1] - st.a[1]], L = Math.hypot(...d) || 1, r = Math.abs((q[0] - st.a[0]) * d[1] - (q[1] - st.a[1]) * d[0]) / L * S.view.s; for (const c of [st.a, b]) { ctx.moveTo(sx(c[0]) + r, sy(c[1])); ctx.arc(sx(c[0]), sy(c[1]), r, 0, 2 * Math.PI); } } }
    if (SKM.tool === 'rect' && st.a) { ctx.rect(sx(st.a[0]), sy(st.a[1]), sx(q[0]) - sx(st.a[0]), sy(q[1]) - sy(st.a[1])); }
    if ((SKM.tool === 'circle' || SKM.tool === 'arc') && st.c != null) { const c = P(st.c), r = Math.hypot(sx(q[0]) - c[0], sy(q[1]) - c[1]); if (SKM.tool === 'circle' || st.a == null) ctx.arc(c[0], c[1], r, 0, 2 * Math.PI); else { const a = P(st.a), ra = Math.hypot(a[0] - c[0], a[1] - c[1]); ctx.arc(c[0], c[1], ra, Math.atan2(a[1] - c[1], a[0] - c[0]), Math.atan2(sy(q[1]) - c[1], sx(q[0]) - c[0]), true); } }
    ctx.stroke(); ctx.setLineDash([]); }
  ctx.restore(); }
// ----- sélection → contraintes
function skSelParts() { const rec = skRec(), sk = rec.sk, pts = [], lines = [], round = [];
  for (const s of SKM.sel) { const i = +s.slice(1); if (s[0] === 'p') pts.push(i); else if (s[0] === 'c') { const c = sk.curves[i]; if (!c) continue; (c.type === 'line' ? lines : round).push(i); } } return { sk, pts, lines, round }; }
function skCan(type) { if (!SKM) return false; const { pts, lines, round } = skSelParts(), np = pts.length, nl = lines.length, nr = round.length, n = np + nl + nr;
  return { coincident: np === 2 && n === 2, horizontal: (nl >= 1 && n === nl) || (np === 2 && n === 2), vertical: (nl >= 1 && n === nl) || (np === 2 && n === 2), fix: np >= 1 && n === np,
    distance: (np === 2 && n === 2) || (nl === 1 && n === 1) || (np === 1 && nl === 1 && n === 2), distance_x: (np === 2 && n === 2) || (nl === 1 && n === 1), distance_y: (np === 2 && n === 2) || (nl === 1 && n === 1),
    radius: nr >= 1 && n === nr, diameter: nr >= 1 && n === nr, equal: (nl === 2 && n === 2) || (nr === 2 && n === 2), parallel: nl === 2 && n === 2, perpendicular: nl === 2 && n === 2,
    tangent: n === 2 && nr >= 1, midpoint: np === 1 && nl === 1 && n === 2, concentric: nr === 2 && n === 2,
    symmetric: np === 2 && nl === 1 && n === 3, point_on_curve: np >= 1 && nl + nr === 1, angle: nl === 2 && n === 2, collinear: nl === 2 && n === 2 }[type]; }
function skCon(type) { if (!skCan(type)) return toast('Sélection qui ne convient pas à cette contrainte (Maj+clic pour sélectionner plusieurs éléments).');
  const ok = skChange(sk => { const { pts, lines, round } = skSelParts(), L = sk.curves, d2 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), Pp = i => skPos(sk, i);
    const pair = () => pts.length === 2 ? pts : [L[lines[0]].a, L[lines[0]].b];
    if (type === 'coincident') skK(sk, 'coincident', { p: pts[0], q: pts[1] });
    else if (type === 'horizontal' || type === 'vertical') { if (lines.length) for (const l of lines) skK(sk, type, { l }); else skK(sk, type + '_points', { p: pts[0], q: pts[1] }); }
    else if (type === 'fix') for (const p of pts) skK(sk, 'fix', { p });
    else if (type === 'distance') { if (pts.length === 2) skK(sk, 'distance', { p: pts[0], q: pts[1], value: +d2(Pp(pts[0]), Pp(pts[1])).toFixed(3) }); else if (pts.length === 1) { const c = L[lines[0]], A = Pp(c.a), B = Pp(c.b), Q = Pp(pts[0]), v = Math.abs((B[0] - A[0]) * (A[1] - Q[1]) - (A[0] - Q[0]) * (B[1] - A[1])) / Math.max(1e-9, d2(A, B)); skK(sk, 'point_line_distance', { p: pts[0], l: lines[0], value: +v.toFixed(3) }); } else { const c = L[lines[0]]; skK(sk, 'length', { l: lines[0], value: +d2(Pp(c.a), Pp(c.b)).toFixed(3) }); } }
    else if (type === 'distance_x' || type === 'distance_y') { let [p, q] = pair(); const ax = type === 'distance_x' ? 0 : 1; if (Pp(q)[ax] < Pp(p)[ax]) [p, q] = [q, p]; skK(sk, type, { p, q, value: +(Pp(q)[ax] - Pp(p)[ax]).toFixed(3) }); }
    else if (type === 'radius' || type === 'diameter') for (const c of round) { const cv = L[c], r = cv.type === 'circle' ? cv.r : d2(Pp(cv.c), Pp(cv.a)); skK(sk, type, { c, value: +(type === 'radius' ? r : 2 * r).toFixed(3) }); }
    else if (type === 'equal' || type === 'parallel' || type === 'perpendicular' || type === 'concentric') { const [a, b] = lines.length === 2 ? lines : round; skK(sk, type, { a, b }); }
    else if (type === 'tangent') { const all = lines.concat(round); skK(sk, 'tangent', { a: all[0], b: all[1] }); }
    else if (type === 'midpoint') skK(sk, 'midpoint', { p: pts[0], l: lines[0] });
    else if (type === 'symmetric') skK(sk, 'symmetric', { p: pts[0], q: pts[1], l: lines[0] });
    else if (type === 'point_on_curve') { const c = lines.length ? lines[0] : round[0]; for (const p of pts) skK(sk, 'point_on_curve', { p, c }); }
    else if (type === 'collinear') skK(sk, 'collinear', { a: lines[0], b: lines[1] });
    else if (type === 'angle') { const dir = l => { const c = L[l], A = Pp(c.a), B = Pp(c.b); return Math.atan2(B[1] - A[1], B[0] - A[0]); }; let v = dir(lines[1]) - dir(lines[0]); while (v <= -Math.PI) v += 2 * Math.PI; while (v > Math.PI) v -= 2 * Math.PI; skK(sk, 'angle', { a: lines[0], b: lines[1], value: v }); } });
  if (ok) { SKM.sel.clear(); skPanel(); draw(); } }
// ----- suppression (avec renumérotation des indices)
function skDelete() { const rec = skRec(); if (!rec || !SKM.sel.size) return; const sk = rec.sk, dP = new Set(), dC = new Set(), dK = new Set();
  for (const s of SKM.sel) { const i = +s.slice(1); if (s[0] === 'p' && i > 0) dP.add(i); else if (s[0] === 'c') dC.add(i); else if (s[0] === 'k') dK.add(i); }
  skChange(sk2 => skPurge(sk2, dP, dC, dK, true));
  SKM.sel.clear(); skPanel(); draw(); }
function skPurge(sk2, dP, dC, dK, orphans) { sk2.curves.forEach((c, i) => { if ([c.a, c.b, c.c].some(j => j != null && dP.has(j))) dC.add(i); });
    sk2.constraints.forEach((k, i) => { if ([k.p, k.q].some(j => j != null && dP.has(j)) || [k.l, k.a, k.b, k.c].some(j => j != null && dC.has(j))) dK.add(i); });
    const used = new Set([0]); sk2.curves.forEach((c, i) => { if (!dC.has(i)) [c.a, c.b, c.c].forEach(j => j != null && used.add(j)); }); sk2.constraints.forEach((k, i) => { if (!dK.has(i)) [k.p, k.q].forEach(j => j != null && used.add(j)); });
    sk2.points.forEach((_, i) => { if (!used.has(i) && dC.size && orphans) dP.add(i); }); /* points laissés seuls par une courbe supprimée */
    const pm = new Map(), cm = new Map(); let n = 0; sk2.points.forEach((_, i) => { if (!dP.has(i)) pm.set(i, n++); }); n = 0; sk2.curves.forEach((_, i) => { if (!dC.has(i)) cm.set(i, n++); });
    sk2.points = sk2.points.filter((_, i) => pm.has(i)); sk2.curves = sk2.curves.filter((_, i) => cm.has(i)).map(c => ({ ...c, ...(c.a != null ? { a: pm.get(c.a) } : {}), ...(c.b != null ? { b: pm.get(c.b) } : {}), ...(c.c != null ? { c: pm.get(c.c) } : {}) }));
    sk2.constraints = sk2.constraints.filter((_, i) => !dK.has(i)).map(k => { const o = { ...k }; for (const f of ['p', 'q']) if (o[f] != null) o[f] = pm.get(o[f]); for (const f of ['l', 'a', 'b', 'c']) if (o[f] != null) o[f] = cm.get(o[f]); return o; }); }
function skPurgeIds(sk, ids) { const dP = new Set(), dC = new Set(), dK = new Set(); sk.points.forEach((p, i) => { if (i && ids.has(p.id)) dP.add(i); }); sk.curves.forEach((c, i) => { if (ids.has(c.id)) dC.add(i); }); sk.constraints.forEach((k, i) => { if (ids.has(k.id)) dK.add(i); }); if (dP.size || dC.size || dK.size) skPurge(sk, dP, dC, dK, false); }
// ----- étape 3 : variables nommées, cotes calculées, réseaux contraints
function skEnv(rec) { const env = {}; for (const v of rec.vars || []) { const x = skExpr(v.expr, env); if (x == null) throw trf('la variable « {n} » ne se calcule pas ({e})', { n: v.name, e: v.expr }); env[v.name] = x; } return env; }
function skApply(rec) { const sk = rec.sk, env = skEnv(rec), ex = rec.ex || {};
  for (const id of Object.keys(ex)) { const k = sk.constraints.find(c => c.id === id); if (!k) { delete ex[id]; continue; } const x = skExpr(ex[id], env); if (x == null) throw trf('la cote « {e} » ne se calcule pas', { e: ex[id] }); if (k.type !== 'angle' && !(x > 0)) throw trf('la cote « {e} » donne {v}', { e: ex[id], v: fr(x, 3) }); k.value = k.type === 'angle' ? x * Math.PI / 180 : x; }
  rec.pats = (rec.pats || []).filter(pt => skPattern(sk, pt, env)); }
const skMade = rec => new Set((rec.pats || []).flatMap(p => p.made || []));
const skIdx = (arr, id) => arr.findIndex(o => o.id === id);
// un réseau garde la liste de ce qu'il a créé : il le refait quand le nombre change, sinon il ne change que le pas
function skPattern(sk, pt, env) { const seed = skIdx(sk.curves, pt.seed); if (seed < 0 || sk.curves[seed].type !== 'circle') { skPurgeIds(sk, new Set(pt.made || [])); return false; }
  const circ0 = pt.kind === 'circ' && String(pt.step).trim() === '', n = Math.round(skExpr(pt.n, env)), step = circ0 ? 0 : skExpr(pt.step, env); if (!(n >= 1 && n <= 500)) throw trf('nombre du réseau hors limites ({e})', { e: pt.n }); if (step == null) throw trf('pas du réseau incalculable ({e})', { e: pt.step });
  const circ = pt.kind === 'circ', ang = circ ? (circ0 ? 2 * Math.PI / n : step * Math.PI / 180) : 0;
  if (pt.count === n && (pt.made || []).every(id => skIdx(sk.points, id) >= 0 || skIdx(sk.curves, id) >= 0 || skIdx(sk.constraints, id) >= 0)) { for (const id of pt.dims || []) { const k = sk.constraints[skIdx(sk.constraints, id)]; if (k) k.value = circ ? ang : Math.abs(step); } return true; }
  skPurgeIds(sk, new Set(pt.made || [])); const seedC = sk.curves[skIdx(sk.curves, pt.seed)], made = [], dims = [], P = i => sk.points[i].pos, S0 = P(seedC.c);
  const addP = q => { const i = skP(sk, q); made.push(sk.points[i].id); return i; }, addC = o => { const i = skC(sk, o); made.push(sk.curves[i].id); return i; }, addK = (t, f, dim) => { const i = skK(sk, t, f); made.push(sk.constraints[i].id); if (dim) dims.push(sk.constraints[i].id); return i; };
  const si = skIdx(sk.curves, pt.seed);
  if (!circ) { const ax = pt.axis === 'y' ? [0, 1] : [1, 0]; let prev = seedC.c;
    for (let k = 1; k < n; k++) { const q = addP([S0[0] + ax[0] * step * k, S0[1] + ax[1] * step * k]), c = addC({ type: 'circle', c: q, r: seedC.r, construction: !!seedC.construction }); addK('equal', { a: si, b: c });
      const [a, b] = step >= 0 ? [prev, q] : [q, prev]; addK(pt.axis === 'y' ? 'distance_y' : 'distance_x', { p: a, q: b, value: Math.abs(step) }, true); addK(pt.axis === 'y' ? 'vertical_points' : 'horizontal_points', { p: prev, q }); prev = q; } }
  else { const ci = skIdx(sk.points, pt.centre); if (ci < 0) return false; const C = P(ci), R0 = Math.hypot(S0[0] - C[0], S0[1] - C[1]), a0 = Math.atan2(S0[1] - C[1], S0[0] - C[0]);
    const l0 = addC({ type: 'line', a: ci, b: seedC.c, construction: true }); let prevL = l0;
    for (let k = 1; k < n; k++) { const g = a0 + ang * k, q = addP([C[0] + R0 * Math.cos(g), C[1] + R0 * Math.sin(g)]), c = addC({ type: 'circle', c: q, r: seedC.r, construction: !!seedC.construction }), l = addC({ type: 'line', a: ci, b: q, construction: true });
      addK('equal', { a: si, b: c }); addK('equal', { a: l0, b: l }); let v = ang; while (v > Math.PI) v -= 2 * Math.PI; addK('angle', { a: prevL, b: l, value: v }, true); prevL = l; } }
  pt.made = made; pt.dims = dims; pt.count = n; return true; }
function skPatNew(kind) { const { sk, pts, round } = skSelParts(); const seed = round.find(i => sk.curves[i].type === 'circle'); if (seed == null || (kind === 'circ' && pts.length !== 1)) return toast(kind === 'circ' ? 'Sélectionnez un cercle (le trou) et un point (le centre du réseau).' : 'Sélectionnez un cercle (le trou à répéter).');
  skChange((sk2, rec) => { rec.pats = rec.pats || []; rec.pats.push({ id: 'pt' + uid(), kind, seed: sk2.curves[seed].id, centre: kind === 'circ' ? sk2.points[pts[0]].id : null, n: kind === 'circ' ? '6' : '4', step: kind === 'circ' ? '' : '32', axis: 'x' }); }); SKM.sel.clear(); skPanel(); draw(); }
// ----- import d'un vecteur du dessin : segments et arcs, raccordés, sans changer de forme
function skImportSel() { const rec = skRec(); if (!rec) return; const src = S.shapes.filter(s => SKM.imp.has(s.id) && !s.sk); if (!src.length) return toast('Sélectionnez des vecteurs dans le dessin avant d’ouvrir l’esquisse, puis « Importer la sélection ».');
  let approx = 0; const ok = skChange(sk => { for (const s of src) { const n = s.nodes.length, ns = s.closed ? n : n - 1, segs = []; arcSync(s);
      for (let k = 0; k < ns; k++) { const g = segOf(s, k), A = g.line ? null : segArcOf(g);
        if (g.line) segs.push({ t: 'l', p0: g.p0, p3: g.p3 }); else if (A) segs.push({ t: 'a', p0: g.p0, p3: g.p3, A }); else { approx++; const m = 8; for (let j = 0; j < m; j++) segs.push({ t: 'l', p0: bez(g, j / m), p3: bez(g, (j + 1) / m) }); } }
      // arcs voisins du même cercle réunis ; cercle entier = cercle
      const M = []; for (const g of segs) { const l = M[M.length - 1]; if (l && g.t === 'a' && l.t === 'a' && Math.hypot(l.A.x - g.A.x, l.A.y - g.A.y) < 1e-6 && Math.abs(l.A.r - g.A.r) < 1e-6 && Math.sign(l.A.sw) === Math.sign(g.A.sw)) { l.p3 = g.p3; l.A = { ...l.A, sw: l.A.sw + g.A.sw }; } else M.push({ ...g }); }
      if (s.closed && M.length > 1 && M[0].t === 'a' && M[M.length - 1].t === 'a') { const f = M[0], l = M[M.length - 1]; if (Math.hypot(l.A.x - f.A.x, l.A.y - f.A.y) < 1e-6 && Math.abs(l.A.r - f.A.r) < 1e-6 && Math.sign(l.A.sw) === Math.sign(f.A.sw)) { l.p3 = f.p3; l.A = { ...l.A, sw: l.A.sw + f.A.sw }; M.shift(); } }
      if (M.length === 1 && M[0].t === 'a' && Math.abs(Math.abs(M[0].A.sw) - 2 * Math.PI) < 1e-6) { const A = M[0].A; skC(sk, { type: 'circle', c: skP(sk, [A.x, A.y]), r: A.r }); continue; }
      const ends = M.map(g => skP(sk, g.p0)); if (!s.closed) ends.push(skP(sk, M[M.length - 1].p3)); const end = k => ends[(k + 1) % ends.length], cv = [];
      M.forEach((g, k) => { if (g.t === 'l') { const l = skC(sk, { type: 'line', a: ends[k], b: end(k) }); cv.push(l); const d = [g.p3[0] - g.p0[0], g.p3[1] - g.p0[1]]; if (Math.abs(d[1]) < 1e-9 * Math.hypot(...d) + 1e-12) skK(sk, 'horizontal', { l }); else if (Math.abs(d[0]) < 1e-9 * Math.hypot(...d) + 1e-12) skK(sk, 'vertical', { l }); }
        else { const c = skP(sk, [g.A.x, g.A.y]); cv.push(skC(sk, g.A.sw > 0 ? { type: 'arc', c, a: ends[k], b: end(k) } : { type: 'arc', c, a: end(k), b: ends[k] })); } });
      // raccords tangents gardés tels quels (poignées alignées dans le dessin)
      const dirAt = (g, atEnd) => { if (g.t === 'l') return Math.atan2(g.p3[1] - g.p0[1], g.p3[0] - g.p0[0]); const p = atEnd ? g.p3 : g.p0, r = [p[0] - g.A.x, p[1] - g.A.y]; return Math.atan2(r[0], -r[1]) + (g.A.sw > 0 ? 0 : Math.PI); };
      for (let k = 0; k < M.length - (s.closed ? 0 : 1); k++) { const a = M[k], b = M[(k + 1) % M.length]; if (a.t === 'l' && b.t === 'l') continue; let d = dirAt(a, true) - dirAt(b, false); d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 1e-6) skK(sk, 'tangent', { a: cv[k], b: cv[(k + 1) % cv.length] }); } } });
  if (!ok) return; const ids = new Set(src.map(s => s.id)); S.shapes = S.shapes.filter(s => !ids.has(s.id)); SKM.imp.clear(); skOut(rec); commit(); renderSel(); draw(); skPanel();
  toast(trf('{n} vecteur(s) importé(s) dans l’esquisse.', { n: src.length }) + (approx ? ' ' + trf('{n} courbe(s) de Bézier approchée(s) par des segments.', { n: approx }) : '')); }
// ----- panneau
const SK_TOOLS = [['sel', 'Sélection', 'S'], ['pt', 'Point', 'P'], ['line', 'Ligne', 'L'], ['rect', 'Rectangle', 'R'], ['circle', 'Cercle', 'C'], ['arc', 'Arc', 'A'], ['slot', 'Oblong', 'O'], ['fillet', 'Congé', 'G']];
const SK_CONS = [['coincident', 'Coïncidence', 'Maj+O'], ['horizontal', 'Horizontal', 'Maj+H'], ['vertical', 'Vertical', 'Maj+V'], ['fix', 'Fixe', 'Maj+F'], ['distance', 'Distance', 'Maj+D'], ['distance_x', 'Distance X', 'Maj+X'], ['distance_y', 'Distance Y', 'Maj+Y'], ['radius', 'Rayon', ''], ['diameter', 'Diamètre', ''], ['equal', 'Égal', 'Maj+E'], ['parallel', 'Parallèle', ''], ['perpendicular', 'Perpendiculaire', ''], ['tangent', 'Tangent', 'Maj+T'], ['midpoint', 'Milieu', 'Maj+M'], ['concentric', 'Concentrique', ''], ['symmetric', 'Symétrie', 'Maj+S'], ['point_on_curve', 'Sur la courbe', 'Maj+C'], ['angle', 'Angle', 'Maj+A'], ['collinear', 'Alignées', '']];
function skTool(t) { if (!SKM) return; SKM.tool = t; SKM.st = {}; if (t !== 'sel') SKM.sel.clear(); skPanel(); draw(); }
function skPanel() { const W = $('#skWin'); if (!W || W.hidden || !SKM) return; const rec = skRec(); if (!rec) return skExit(); const R = rec.rep;
  $$('#skTools button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === SKM.tool)); $('#skFrRow').hidden = SKM.tool !== 'fillet'; $('#skCons').setAttribute('aria-pressed', !!SKM.cons); $('#skGly').setAttribute('aria-pressed', !SKM.noGlyph);
  $$('#skConsList button').forEach(b => { b.disabled = !skCan(b.dataset.k); });
  $('#skName').value = rec.name; $('#skState').textContent = !R ? '' : (R.dof ? trf('{n} degré(s) de liberté', { n: R.dof }) : tr('Entièrement contrainte')) + ' · ' + trf('{n} profil(s) fermé(s)', { n: R.profiles }) + ' · ' + trf('{n} contrainte(s)', { n: rec.sk.constraints.length }); $('#skState').style.color = R && !R.dof ? '#30a46c' : '';
  const box = $('#skDims'), ae = document.activeElement; if (box.contains(ae)) return; const made = skMade(rec); box.innerHTML = rec.sk.constraints.map((k, i) => SK_DIM.has(k.type) && !made.has(k.id) ? '<label class="skdim"><span data-notr>' + escHtml(skNm(k.type)) + '</span><input type="text" inputmode="decimal" id="skDim_' + i + '" data-i="' + i + '" value="' + escHtml((rec.ex || {})[k.id] || (k.type === 'angle' ? skDeg(k.value) : (+k.value).toFixed(3).replace(/\.?0+$/, ''))) + '" title="' + ((rec.ex || {})[k.id] ? '= ' + (k.type === 'angle' ? skDeg(k.value) + '°' : fr(k.value, 3)) : 'Valeur, calcul (40+2*1.5) ou variable') + '"><button type="button" class="iconbtn" data-del="' + i + '" title="Supprimer la cote" aria-label="Supprimer la cote">×</button></label>' : '').join('') || '<span class="hint">Aucune cote : sélectionnez des points ou une ligne, puis « Distance ».</span>'; skPanel3(rec); }
function skPanel3(rec) { let env = {}; try { env = skEnv(rec); } catch (e) { /* affichée au refus */ }
  const V = $('#skVars'); if (!V.contains(document.activeElement)) V.innerHTML = (rec.vars || []).map((v, i) => '<div class="skvar"><input type="text" data-vn="' + i + '" value="' + escHtml(v.name) + '" aria-label="Nom"><input type="text" data-ve="' + i + '" value="' + escHtml(v.expr) + '" aria-label="Valeur ou calcul"><span class="hint">' + (v.name in env ? fr(env[v.name], 3) : '?') + '</span><button type="button" class="iconbtn" data-vd="' + i + '" aria-label="Supprimer la variable">×</button></div>').join('') || '<span class="hint">Aucune variable. Une variable (entraxe = 40) se tape ensuite dans une cote ou un réseau.</span>';
  const PB = $('#skPats'); if (!PB.contains(document.activeElement)) PB.innerHTML = (rec.pats || []).map((pt, i) => { const sd = rec.sk.curves.find(c => c.id === pt.seed); return '<div class="skvar" style="grid-template-columns:auto 1fr 1fr auto auto"><span>' + (pt.kind === 'circ' ? 'Circulaire' : 'Linéaire') + '</span><input type="text" data-pn="' + i + '" value="' + escHtml(pt.n) + '" title="Nombre de trous (valeur ou variable)" aria-label="Nombre de trous"><input type="text" data-ps="' + i + '" value="' + escHtml(pt.step) + '" placeholder="' + (pt.kind === 'circ' ? '360/n' : '') + '" title="' + (pt.kind === 'circ' ? 'Angle entre deux trous en degrés (vide : répartis sur le tour)' : 'Pas en mm (valeur ou variable)') + '" aria-label="Pas du réseau">' + (pt.kind === 'circ' ? '<span></span>' : '<select data-pa="' + i + '" aria-label="Axe du réseau"><option value="x"' + (pt.axis !== 'y' ? ' selected' : '') + '>X</option><option value="y"' + (pt.axis === 'y' ? ' selected' : '') + '>Y</option></select>') + '<button type="button" class="iconbtn" data-pd="' + i + '" aria-label="Supprimer le réseau">×</button></div>' + (sd ? '' : ''); }).join('') || '<span class="hint">Aucun réseau. Sélectionnez un cercle (et un point pour un réseau circulaire).</span>';
  const { pts, round } = skSelParts(), one = round.length === 1 && SKM.sel.size === 1 + pts.length; $('#skPatL').disabled = !(one && !pts.length); $('#skPatC').disabled = !(one && pts.length === 1); $('#skImp').disabled = !S.shapes.some(s => SKM.imp.has(s.id) && !s.sk); $('#skImp').textContent = SKM.imp.size ? trf('Importer les {n} vecteur(s) sélectionné(s)', { n: SKM.imp.size }) : 'Importer des vecteurs (à sélectionner avant d’ouvrir)'; }
function skEnter(rec) { if (!ESQ.mod) return; SKM = { id: rec.id, tool: 'line', sel: new Set(), st: {}, lab: [], imp: new Set(S.shapes.filter(s => S.sel.has(s.id) && !s.sk).map(s => s.id)) }; window.SKHOOK = HOOK; S.sel.clear(); renderSel(); skSolve(rec);
  let W = $('#skWin'); if (!W) { W = document.createElement('div'); W.className = 'fwin'; W.id = 'skWin'; W.hidden = true; W.style.cssText = 'width:330px;top:80px';
    W.innerHTML = '<div class="fwin-head"><span class="grip" aria-hidden="true"></span><b>Esquisse (version test)</b><button class="iconbtn fwin-x" id="skX" type="button" aria-label="Terminer">×</button></div><div class="fwin-body" style="display:grid;gap:10px;max-height:calc(100vh - 130px);overflow:auto">'
      + '<input type="text" id="skName" aria-label="Nom de l’esquisse" maxlength="40">'
      + '<div class="seg" id="skTools" style="display:grid;grid-template-columns:repeat(4,1fr)">' + SK_TOOLS.map(([k, l, s]) => '<button type="button" data-t="' + k + '" title="' + l + ' (' + s + ')">' + l + '</button>').join('') + '</div>'
      + '<label class="skdim" id="skFrRow" hidden><span>Rayon du congé</span><input type="text" inputmode="decimal" id="skFr" value="3"><span></span></label>'
      + '<div class="row" style="gap:6px"><button type="button" id="skGly" style="flex:1" title="Afficher ou masquer les symboles des contraintes (les cotes restent)">Symboles</button>' + '<button type="button" id="skCons" style="flex:1" title="Les lignes, cercles et arcs tracés ensuite sont des lignes d’aide : contraignables, jamais usinées">Construction</button></div>'
      + '<b style="font-size:12px">Contraintes (sur la sélection)</b><div id="skConsList" style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px">' + SK_CONS.map(([k, l, s]) => '<button type="button" data-k="' + k + '"' + (k === 'perpendicular' ? ' data-de="Rechtwinklig"' : '') + ' title="' + l + (s ? ' (' + s + ')' : '') + '" style="padding:4px 2px;font-size:12px">' + l + '</button>').join('') + '</div>'
      + '<p class="hint" id="skState" aria-live="polite"></p><b style="font-size:12px">Cotes</b><div id="skDims" style="display:grid;gap:4px;max-height:220px;overflow:auto"></div>'
      + '<b style="font-size:12px">Variables</b><div id="skVars" style="display:grid;gap:4px"></div><button type="button" id="skVarAdd">Ajouter une variable</button>'
      + '<b style="font-size:12px">Réseaux</b><div id="skPats" style="display:grid;gap:4px"></div><div class="row" style="gap:6px"><button type="button" id="skPatL" style="flex:1" title="Répète le cercle sélectionné en ligne">Réseau linéaire</button><button type="button" id="skPatC" style="flex:1" title="Répète le cercle sélectionné autour du point sélectionné">Réseau circulaire</button></div>'
      + '<button type="button" id="skImp" title="Les vecteurs sélectionnés dans le dessin deviennent des segments et des arcs de l’esquisse, sans changer de forme">Importer la sélection du dessin</button>'
      + '<p class="hint">Cliquez pour tracer : un point existant est repris (coïncidence), un clic sur une courbe y pose le point (milieu près du milieu d’une ligne) ; Alt : sans contrainte automatique. Oblong : deux centres puis le bord. Congé : un clic sur le coin. Maj+clic : sélection multiple. Glissez un point ou une courbe : l’esquisse suit ses contraintes. Suppr : effacer la sélection. Échap : arrêter l’outil, puis quitter.</p>'
      + '<div class="row"><button type="button" class="primary" id="skDone">Terminer</button><button type="button" id="skDel">Supprimer la sélection</button><button type="button" id="skSave">Enregistrer en .solidcraft</button></div></div>';
    document.body.appendChild(W);
    $('#skTools').onclick = e => { const b = e.target.closest('[data-t]'); if (b) skTool(b.dataset.t); }; $('#skConsList').onclick = e => { const b = e.target.closest('[data-k]'); if (b) skCon(b.dataset.k); };
    $('#skGly').onclick = () => { SKM.noGlyph = !SKM.noGlyph; skPanel(); draw(); };
    $('#skCons').onclick = () => { SKM.cons = !SKM.cons; const sel = [...SKM.sel].filter(s => s[0] === 'c'); if (sel.length) skChange(sk => { for (const s of sel) sk.curves[+s.slice(1)].construction = SKM.cons; }); skPanel(); };
    $('#skDims').addEventListener('change', e => { const i = +e.target.dataset.i; if (!(i >= 0)) return; const rec0 = skRec(), k0 = rec0.sk.constraints[i], t = String(e.target.value).trim(); let env = {}; try { env = skEnv(rec0); } catch (er) { /* refus plus bas */ } const x = skExpr(t, env);
      if (x == null || (k0.type !== 'angle' && !(x > 0))) { toast('Valeur non comprise : un nombre, un calcul (40+2*1.5) ou une variable.'); return skPanel(); }
      const plain = /^[-+]?\d*[.,]?\d+$/.test(t); skChange((sk, rec) => { rec.ex = rec.ex || {}; if (plain) { delete rec.ex[k0.id]; sk.constraints[i].value = k0.type === 'angle' ? x * Math.PI / 180 : x; } else rec.ex[k0.id] = t; }); });
    $('#skVarAdd').onclick = () => { const r = skRec(); let n = 1; while ((r.vars || []).some(v => v.name === 'v' + n)) n++; skChange((sk, rec) => { rec.vars = rec.vars || []; rec.vars.push({ name: 'v' + n, expr: '10' }); }); };
    $('#skVars').addEventListener('change', e => { const t = e.target, i = +(t.dataset.vn ?? t.dataset.ve); if (!(i >= 0)) return; const val = t.value.trim();
      if (t.dataset.vn != null) { if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(val)) { toast('Nom de variable : lettres, chiffres et _ , sans espace ni accent, et pas de chiffre en premier.'); return skPanel(); }
        const r = skRec(), old = r.vars[i].name; if (r.vars.some((v, j) => j !== i && v.name === val)) { toast('Ce nom existe déjà.'); return skPanel(); }
        const ren = x => String(x).replace(new RegExp('\\b' + old + '\\b', 'g'), val); skChange((sk, rec) => { rec.vars[i].name = val; rec.vars.forEach(v => { v.expr = ren(v.expr); }); for (const k in rec.ex || {}) rec.ex[k] = ren(rec.ex[k]); (rec.pats || []).forEach(pt => { pt.n = ren(pt.n); pt.step = ren(pt.step); }); }); }
      else skChange((sk, rec) => { rec.vars[i].expr = val; }); });
    $('#skVars').addEventListener('click', e => { const b = e.target.closest('[data-vd]'); if (!b) return; const i = +b.dataset.vd; skChange((sk, rec) => { rec.vars.splice(i, 1); }); });
    $('#skPats').addEventListener('change', e => { const t = e.target, i = +(t.dataset.pn ?? t.dataset.ps ?? t.dataset.pa); if (!(i >= 0)) return; skChange((sk, rec) => { const pt = rec.pats[i]; if (t.dataset.pn != null) pt.n = t.value.trim(); else if (t.dataset.ps != null) pt.step = t.value.trim(); else { pt.axis = t.value; pt.count = -1; } }); });
    $('#skPats').addEventListener('click', e => { const b = e.target.closest('[data-pd]'); if (!b) return; const i = +b.dataset.pd; skChange((sk, rec) => { const pt = rec.pats.splice(i, 1)[0]; skPurgeIds(sk, new Set(pt.made || [])); }); });
    $('#skPatL').onclick = () => skPatNew('lin'); $('#skPatC').onclick = () => skPatNew('circ'); $('#skImp').onclick = skImportSel;
    $('#skDims').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; SKM.sel = new Set(['k' + b.dataset.del]); skDelete(); });
    $('#skName').addEventListener('change', e => { const r = skRec(); if (r) { r.name = e.target.value.trim() || r.name; commit(); skList(); } });
    $('#skDone').onclick = $('#skX').onclick = skExit; $('#skDel').onclick = skDelete; $('#skSave').onclick = () => { const r = skRec(); if (r) skSaveFile(r); }; }
  fwOpen('skWin'); W.style.left = Math.max(8, innerWidth - W.offsetWidth - 16) + 'px'; skPanel(); draw(); toast('Mode esquisse : outil Ligne. Cliquez des points ; Échap pour arrêter.'); }
function skExit() { const rec = skRec(); SKM = null; window.SKHOOK = null; fwClose('skWin'); cv.style.cursor = ''; if (rec) { skOut(rec); commit(); S.sel = new Set(S.shapes.filter(s => s.sk === rec.id).map(s => s.id)); renderSel(); } draw(); skList(); }
// ----- liste des esquisses, fichiers SolidCraft
// variables → paramètres utilisateur de SolidCraft (« 40 mm ») ; cote calculée → paramètre de modèle (d1, d2…) nommé par la contrainte (champ param)
function skParamsOut(rec) { const params = [], sk = JSON.parse(JSON.stringify(rec.sk)), plain = t => /^[-+]?\d*\.?\d+$/.test(String(t).trim()), used = new Set((rec.vars || []).map(v => v.name)); let d = 1;
  for (const v of rec.vars || []) params.push({ name: v.name, expr: plain(v.expr) ? String(v.expr).trim() + ' mm' : v.expr, unit: 'mm', model: false });
  for (const k of sk.constraints) { const e = (rec.ex || {})[k.id]; if (!e) continue; while (used.has('d' + d)) d++; const name = 'd' + d++; used.add(name); k.param = name; params.push({ name, expr: e, unit: k.type === 'angle' ? 'deg' : 'mm', model: true }); }
  return { params, sk }; }
function skParamsIn(rec, params) { const strip = t => String(t).replace(/(\d)\s*(mm|deg|°)(?![A-Za-z0-9_])/g, '$1').trim(), P = params || [], byName = new Map(P.map(p => [p.name, p])), plain = t => /^[-+]?\d*\.?\d+$/.test(strip(t));
  const refd = new Set(); for (const p of P) for (const m of String(p.expr).match(/[A-Za-z_][A-Za-z0-9_]*/g) || []) if (byName.has(m) && m !== p.name) refd.add(m);
  rec.vars = P.filter(p => !p.model || refd.has(p.name)).filter(p => /^[A-Za-z_][A-Za-z0-9_]*$/.test(p.name)).map(p => ({ name: p.name, expr: strip(p.expr) })); rec.ex = {}; const keep = new Set(rec.vars.map(v => v.name));
  for (const k of rec.sk.constraints) if (k.param && byName.has(k.param)) { const p = byName.get(k.param); if (keep.has(p.name)) rec.ex[k.id] = p.name; else if (!plain(p.expr)) rec.ex[k.id] = strip(p.expr); } }
function skSaveFile(rec) { const o = skParamsOut(rec), doc = { format: 'solidcraft/40', name: rec.name, units: 'mm', params: o.params, next_id: 2, features: [{ id: 1, name: rec.name, suppressed: false, type: 'sketch', plane: { type: 'origin', name: 'XY' }, sketch: o.sk }] };
  saveFile(fnSafe(rec.name) + '.solidcraft', new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), 'JSON'); }
async function skOpenFile(f) { try { const d = JSON.parse(await f.text()), list = (d.features || []).filter(x => x.type === 'sketch' && x.sketch).map(x => ({ name: x.name, sk: x.sketch, params: d.params })); if (!list.length && d.points && d.constraints) list.push({ name: f.name.replace(/\.[^.]+$/, ''), sk: d }); if (!list.length) return toast('Aucune esquisse dans ce fichier.');
    await esqLoad(); let n = 0; for (const it of list) { const rec = skNewRec(); rec.name = it.name || rec.name; rec.sk = it.sk; skParamsIn(rec, it.params); try { skApply(rec); } catch (er) { toast('« ' + rec.name + ' » : ' + er); } const res = skSolve(rec); if (!res.ok) { toast('« ' + rec.name + ' » : ' + tr(skWhy(rec, res))); } skOut(rec); n++; } commit(); draw(); skList(); toast(trf('{n} esquisse(s) importée(s) de SolidCraft.', { n })); } catch (e) { toast(trf('Fichier illisible : {x}', { x: e.message || e })); } }
function skList() { const W = $('#esqWin'); if (!W || W.hidden) return; const L = S.sketches || [];
  $('#esqList').innerHTML = L.length ? L.map(r => '<div class="row" style="align-items:center;gap:6px"><b style="flex:1" data-notr>' + escHtml(r.name) + '</b><span class="hint">' + (r.rep ? (r.rep.dof ? r.rep.dof + ' ddl' : 'contrainte') : '') + '</span><button type="button" data-ed="' + r.id + '">Modifier</button><button type="button" data-sv="' + r.id + '">.solidcraft</button><button type="button" class="iconbtn" data-rm="' + r.id + '" aria-label="Supprimer">×</button></div>').join('') : '<span class="hint">Aucune esquisse pour l’instant.</span>'; }
async function esqOpen() { closeMenus(); let W = $('#esqWin');
  if (!W) { W = document.createElement('div'); W.className = 'fwin'; W.id = 'esqWin'; W.hidden = true; W.style.cssText = 'width:440px;left:calc(50vw - 220px);top:90px';
    W.innerHTML = '<div class="fwin-head"><span class="grip" aria-hidden="true"></span><b>Esquisses paramétriques (version test)</b><button class="iconbtn fwin-x" id="esqX" type="button" aria-label="Fermer">×</button></div><div class="fwin-body" style="display:grid;gap:10px">'
      + '<p class="hint">Issue 108. Tracez lignes, rectangles, cercles et arcs, posez des contraintes et des cotes : la géométrie suit. L’esquisse produit des vecteurs ordinaires pour les parcours. Solveur : SolidCraft.</p><div id="esqList" style="display:grid;gap:6px"></div><span class="hint" id="esqInfo"></span>'
      + '<div class="row"><button type="button" class="primary" id="esqNew">Nouvelle esquisse</button><button type="button" id="esqOpenF">Importer un fichier SolidCraft…</button><input type="file" id="esqFile" accept=".solidcraft,.json" hidden></div></div>';
    document.body.appendChild(W); $('#esqX').onclick = () => fwClose('esqWin');
    $('#esqNew').onclick = async () => { await esqLoad(); const rec = skNewRec(); commit(); fwClose('esqWin'); skEnter(rec); };
    $('#esqOpenF').onclick = () => $('#esqFile').click(); $('#esqFile').onchange = e => { const f = e.target.files[0]; if (f) skOpenFile(f); e.target.value = ''; };
    $('#esqList').onclick = async e => { const b = e.target.closest('button'); if (!b) return; const id = b.dataset.ed || b.dataset.sv || b.dataset.rm, rec = (S.sketches || []).find(r => r.id === id); if (!rec) return; await esqLoad();
      if (b.dataset.ed) { fwClose('esqWin'); skEnter(rec); } else if (b.dataset.sv) skSaveFile(rec); else { S.sketches = S.sketches.filter(r => r !== rec); S.shapes = S.shapes.filter(s => s.sk !== rec.id); commit(); draw(); skList(); } }; }
  fwOpen('esqWin'); skList(); $('#esqInfo').textContent = 'Chargement du solveur…'; try { await esqLoad(); $('#esqInfo').textContent = trf('Solveur prêt ({n} ms).', { n: Math.round(ESQ.ms) }); for (const r of S.sketches || []) if (!r.rep) skSolve(r); skList(); } catch (e) { $('#esqInfo').textContent = trf('Solveur introuvable : {x}', { x: e.message || e }); } }
{ const st = document.createElement('style'); st.textContent = '.skvar{display:grid;grid-template-columns:1fr 1.3fr 60px 24px;align-items:center;gap:6px;font-size:12px}.skvar input,.skvar select{min-width:0}.skdim{display:grid;grid-template-columns:1fr 90px 24px;align-items:center;gap:6px;font-size:12px}#skWin .seg button,#skConsList button,#skCons{min-height:28px}#skCons[aria-pressed="true"],#skGly[aria-pressed="true"]{border-color:var(--accent);color:var(--accent)}'; document.head.appendChild(st); }
Object.assign(ACTS, { esqOpen: () => esqOpen() });
// accès (version test) : une icône dans Dessin › Créer, une entrée du menu Dessin, et le double-clic sur un vecteur d'esquisse
(function skAccess() {
  const ico = '<svg class="bico" viewBox="0 0 24 24" aria-hidden="true"><path class="bo" d="M4 18.5h11.5l4.5-9-6-4.5-7.5 3z"/><circle class="bo bd" cx="4" cy="18.5" r="1.4"/><circle class="bo bd" cx="15.5" cy="18.5" r="1.4"/><path class="bo" stroke-dasharray="2 1.6" d="M4 21.5h11.5M2 18.5v4M17.5 18.5v4"/></svg>';
  const add = () => { const grp = [...document.querySelectorAll('#dgrid .dg-group')].find(g => g.style.gridArea === 'cre'); if (!grp || grp.querySelector('[data-dact="esqOpen"]')) return !!grp;
    const b = document.createElement('button'); b.type = 'button'; b.dataset.dact = 'esqOpen'; b.title = tr('Esquisse paramétrique : lignes, cercles et arcs pilotés par des contraintes et des cotes (version test)'); b.setAttribute('aria-label', b.title); b.innerHTML = ico; b.onclick = () => act('esqOpen'); grp.querySelector('.dg-icons').appendChild(b);
    const m = [...document.querySelectorAll('.mtop')].find(x => x.textContent.trim() === tr('Dessin')); const col = m && m.nextElementSibling && m.nextElementSibling.querySelector('.mcat');
    if (col && !document.querySelector('.mdrop [data-act="esqOpen"][data-skm]')) { const e = document.createElement('button'); e.dataset.act = 'esqOpen'; e.dataset.skm = '1'; e.textContent = tr('Esquisse paramétrique (essai)…'); col.appendChild(e); }
    return true; };
  let n = 0; const t = setInterval(() => { if (add() || ++n > 40) clearInterval(t); }, 250);
  document.addEventListener('dblclick', e => { if (SKM || !e.target.closest || !e.target.closest('#cw')) return; const ids = [...S.sel]; if (ids.length !== 1) return; const s = S.shapes.find(x => x.id === ids[0]); const rec = s && s.sk && (S.sketches || []).find(r => r.id === s.sk); if (!rec) return;
    e.stopPropagation(); e.preventDefault(); esqLoad().then(() => skEnter(rec)); }, true);
})();
