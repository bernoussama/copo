// ---------- Issue 108 : cotes pilotantes et contraintes sur les vecteurs, échange d'esquisses avec SolidCraft (1.766) ----------
// Les vecteurs restent des vecteurs ordinaires : ce sont eux qui font foi. Une cote « pilotante » (d.pilot, valeur visée d.val)
// et les contraintes (S.meta.cons, enregistrées avec le projet) sont résolues par le solveur de SolidCraft (lib/esquisse/, WebAssembly).
// Règles : un vecteur garde sa forme ; un vecteur fait de droites seulement se déforme quand une cote ou une contrainte porte sur
// deux de ses points ou sur ses traits, ses traits gardant leur direction (un rectangle s'étire) ; un cercle se déplace et change
// de diamètre ; un vecteur avec des arcs ou des courbes se déplace d'un bloc. Un déplacement à la main gagne : les cotes prennent
// la nouvelle mesure et les contraintes sont rejouées, le vecteur déplacé restant où on l'a mis.
'use strict';
const CPS = { mod: null, busy: false, sig: new Map(), bad: new Set(), lab: [], sel: null, pick: [], msg: '' };
async function cpLoad() { if (CPS.mod) return CPS.mod; const base = new URL('lib/esquisse/', location.href), m = await import(new URL('copo_esquisse.js', base).href);
  await m.default({ module_or_path: new URL('copo_esquisse_bg.wasm', base) }); CPS.mod = m; return m; }
// origines comme points de cote et de contrainte : { k: 'org', o: id d'une origine de travail, ou null pour l'origine X0 Y0 }
const cpOrgPos = o => { const O = originOf(S.stock); if (!o) return O; const w = orgList(S.stock).find(x => x.id === o); return w ? [O[0] + (+w.dx || 0), O[1] + (+w.dy || 0)] : null; };
const _cpSnapRefOf = snapRefOf; window.snapRefOf = function (m) { if (m && m.k === 'org' && m.p) { const O = originOf(S.stock); if (hyp(m.p, O) < 1e-6) return { k: 'org', o: null }; const w = orgList(S.stock).find(x => hyp(m.p, [O[0] + (+x.dx || 0), O[1] + (+x.dy || 0)]) < 1e-6); if (w) return { k: 'org', o: w.id }; } return _cpSnapRefOf.apply(this, arguments); };
const _cpRefPt = refPt; window.refPt = function (r) { if (r && r.k === 'org') return cpOrgPos(r.o); return _cpRefPt.apply(this, arguments); };
const cpCons = () => { S.meta = S.meta || {}; if (!Array.isArray(S.meta.cons)) S.meta.cons = []; return S.meta.cons; };
const CP_T = { hor: ['Horizontal', 'H', 'Clic sur une ligne droite, ou sur deux points'], ver: ['Vertical', 'V', 'Clic sur une ligne droite, ou sur deux points'], par: ['Parallèle', '∥', 'Clic sur une ligne · clic sur une autre ligne'],
  perp: ['Perpendiculaire', '⊥', 'Clic sur une ligne · clic sur une autre ligne'], eq: ['Égal', '=', 'Clic sur deux lignes (même longueur) ou deux cercles (même diamètre)'],
  conc: ['Concentrique', '◎', 'Clic sur un cercle ou un arc · clic sur un autre'], tan: ['Tangent', 'T', 'Clic sur une ligne ou un arc · clic sur un cercle ou un arc'],
  coin: ['Coïncidence', '●', 'Clic sur un point accroché · clic sur un autre point'], fix: ['Fixe', '⚓', 'Clic sur un vecteur : il ne bougera plus'] };
const CP_PICK = { hor: ['lp', 'p'], ver: ['lp', 'p'], par: ['l', 'l'], perp: ['l', 'l'], eq: ['lc', 'lc'], conc: ['c', 'c'], tan: ['lc', 'lc'], coin: ['p', 'p'], fix: ['s'] };
// ----- forme d'un vecteur pour le solveur
function cpKind(s) { const n = nseg(s); let lines = 0, arcs = []; for (let g = 0; g < n; g++) { const G = segOf(s, g); if (G.line) lines++; else { const A = segArcOf(G); if (!A) return 'rigid'; arcs.push(A); } }
  if (!lines && arcs.length && s.closed && arcs.every(A => Math.hypot(A.x - arcs[0].x, A.y - arcs[0].y) < 1e-6 && Math.abs(A.r - arcs[0].r) < 1e-6)) return 'circle';
  return lines === n ? 'poly' : 'rigid'; }
function cpCircleOf(s) { const A = segArcOf(segOf(s, 0)); return { c: [A.x, A.y], r: A.r }; }
// vecteurs touchés : par les cotes pilotantes et les contraintes ; « déformables » : deux points ou un trait du même vecteur visés
function cpRefsOf(o) { if (o.t && CP_T[o.t]) return o.r || []; const R = []; for (const k of ['ra', 'rb', 'rc', 'rs']) if (o[k]) { if (o[k].k === 'x') R.push({ sid: o[k].l1.sid, g: o[k].l1.g, k: 'seg' }, { sid: o[k].l2.sid, g: o[k].l2.g, k: 'seg' }); else R.push(o[k]); } return R; }
function cpItems() { return { dims: S.dims.filter(d => d.pilot), cons: cpCons() }; }
function cpDeform(items) { const D = new Set(), cnt = new Map(); for (const o of [...items.dims, ...items.cons]) { const R = cpRefsOf(o), by = new Map(); for (const r of R) { if (!r || !r.sid) continue; by.set(r.sid, (by.get(r.sid) || 0) + 1); if (r.k === 'seg') D.add(r.sid); } for (const [sid, n] of by) if (n >= 2) D.add(sid); } return D; }
// ----- construction du modèle d'esquisse SolidCraft à partir des vecteurs
function cpBuild(fixed, keepRef, hold) { const it = cpItems(), def = cpDeform(it), sk = { points: [{ id: 'origin', pos: [0, 0], fixed: true }], curves: [], constraints: [], counters: {} }, M = new Map(), tag = new Map();
  let nk = 0; const P = (q, fx) => { sk.points.push({ id: 'p' + sk.points.length, pos: [q[0], q[1]], fixed: !!fx }); return sk.points.length - 1; }, C = o => { sk.curves.push({ id: 'c' + sk.curves.length, construction: false, ...o }); return sk.curves.length - 1; };
  const K = (type, f, owner) => { const id = 'k' + nk++; sk.constraints.push({ id, type, ...f }); if (owner) tag.set(id, owner); return id; };
  // traits dont la direction n'est pas gardée d'office : ceux qu'une contrainte d'orientation vise, et ceux qui touchent un nœud qu'on vient de déplacer
  const freeDir = new Set(), movedN = new Set(); for (const c of cpCons()) if (['hor', 'ver', 'par', 'perp', 'tan'].includes(c.t)) for (const r of c.r || []) if (r && r.k === 'seg') freeDir.add(r.sid + ':' + r.g);
  for (const d of it.dims) if ((d.t || 'al') === 'ang' && d.rc && d.rc.k === 'x') { freeDir.add(d.rc.l1.sid + ':' + d.rc.l1.g); freeDir.add(d.rc.l2.sid + ':' + d.rc.l2.g); }
  for (const kr of [].concat(keepRef || [])) if (kr && kr.k === 'end' && kr.moved) movedN.add(kr.sid + ':' + kr.i);
  const shape = sid => { if (M.has(sid)) return M.get(sid); const s = shapeById(sid); if (!s) return null; const fx = fixed.has(sid) || cpCons().some(c => c.t === 'fix' && c.r[0] && c.r[0].sid === sid);
    let kind = cpKind(s); if (kind === 'poly' && !def.has(sid)) kind = 'rigid'; const m = { s, kind, fx };
    if (kind === 'poly') { m.pts = s.nodes.map(n => P([n.x, n.y], fx)); m.lines = []; for (let g = 0; g < nseg(s); g++) { const a = m.pts[g], b = m.pts[(g + 1) % m.pts.length], l = C({ type: 'line', a, b }); m.lines[g] = l;
        // le trait garde sa direction : parallèle à un trait fixe de même direction
        const A = sk.points[a].pos, B = sk.points[b].pos, L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L > 1e-9 && !fx && !freeDir.has(sid + ':' + g) && !movedN.has(sid + ':' + g) && !movedN.has(sid + ':' + ((g + 1) % m.pts.length))) { const f0 = P(A, true), f1 = P([A[0] + (B[0] - A[0]) / L, A[1] + (B[1] - A[1]) / L], true), lf = C({ type: 'line', a: f0, b: f1, construction: true }); K('parallel', { a: l, b: lf }); } } }
    else if (kind === 'circle') { const c = cpCircleOf(s); m.c0 = c; m.anchor = P(c.c, fx); m.circ = C({ type: 'circle', c: m.anchor, r: c.r }); }
    else { m.anchor = P([s.nodes[0].x, s.nodes[0].y], fx); }
    M.set(sid, m); return m; };
  const derived = (m, q) => { const A = sk.points[m.anchor].pos; if (Math.hypot(q[0] - A[0], q[1] - A[1]) < 1e-9) return m.anchor; const h = P(q, m.fx); if (!m.fx) { K('distance_x', { p: m.anchor, q: h, value: Math.abs(q[0] - A[0]) }); K('distance_y', { p: m.anchor, q: h, value: Math.abs(q[1] - A[1]) }); } return h; };
  const point = r => { if (!r) return null; if (r.k === 'org') { const q = cpOrgPos(r.o); return q ? P(q, true) : null; } if (r.k === 'x') { const q = refPt(r); if (!q) return null; const i = P(q), a = line(r.l1), b = line(r.l2); if (a == null || b == null) return null; K('point_on_curve', { p: i, c: a }); K('point_on_curve', { p: i, c: b }); return i; }
    const m = shape(r.sid); if (!m) return null; const q = refPt(r); if (!q) return null;
    if (m.kind === 'poly') { if (r.k === 'end') return m.pts[r.i]; if (r.k === 'mid') { const i = P(q); K('midpoint', { p: i, l: m.lines[r.g] }); return i; } if (r.k === 'on') { const g = Math.min(nseg(m.s) - 1, Math.floor(r.u)), i = P(q); K('point_on_curve', { p: i, c: m.lines[g] }); return i; } }
    if (m.kind === 'circle' && r.k === 'cen') return m.anchor;
    return derived(m, q); };
  const line = r => { const m = shape(r.sid); if (!m || r.g >= nseg(m.s)) return null; if (m.kind === 'poly') return m.lines[r.g]; const G = segOf(m.s, r.g); if (!G.line) return null; return C({ type: 'line', a: derived(m, G.p0), b: derived(m, G.p3), construction: true }); };
  const circle = r => { const m = shape(r.sid); if (!m) return null; if (m.kind === 'circle') return m.circ; const A = r.g < nseg(m.s) && segArcOf(segOf(m.s, r.g)); if (!A) return null; const c = C({ type: 'circle', c: derived(m, [A.x, A.y]), r: A.r, construction: true }); K('radius', { c, value: A.r }); return c; };
  const lc = r => { const m = shape(r.sid); if (!m) return null; const G = r.g < nseg(m.s) ? segOf(m.s, r.g) : null; return G && G.line ? line(r) : circle(r); };
  const free = q => P(q, true);
  for (const d of it.dims) { const t = d.t || 'al', own = { dim: d.id }, v = d.val != null ? d.val : null;
    if (d.pl) { const a = point(d.ra), l = line(d.pl); if (a != null && l != null) K('point_line_distance', { p: a, l, value: Math.max(1e-6, v != null ? v : hyp(d.a, d.b)) }, own); continue; }
    if (t === 'al' || t === 'h' || t === 'v') { const a = d.ra ? point(d.ra) : free(d.a), b = d.rb ? point(d.rb) : free(d.b); if (a == null || b == null) continue; const val = v != null ? v : t === 'h' ? Math.abs(d.b[0] - d.a[0]) : t === 'v' ? Math.abs(d.b[1] - d.a[1]) : hyp(d.a, d.b);
      K(t === 'h' ? 'distance_x' : t === 'v' ? 'distance_y' : 'distance', { p: a, q: b, value: Math.max(1e-6, val) }, own); }
    else if (t === 'rad' || t === 'dia') { const c = d.rs ? circle(d.rs) : null; if (c == null) continue; const val = v != null ? v : t === 'rad' ? d.r : 2 * d.r; const cv0 = sk.curves[c]; if (cv0.construction) { const k = sk.constraints.findIndex(x => x.type === 'radius' && x.c === c); if (k >= 0) { const kid = sk.constraints[k].id; sk.constraints[k].value = t === 'rad' ? val : val / 2; tag.set(kid, own); } } else K(t === 'rad' ? 'radius' : 'diameter', { c, value: val }, own); }
    else if (t === 'ang' && d.rc && d.rc.k === 'x') { const a = line({ ...d.rc.l1 }), b = line({ ...d.rc.l2 }); if (a == null || b == null) continue; const val = cpAngLine(d, v); if (val != null) K('angle', { a, b, value: val }, own); } }
  for (const c of cpCons()) { const own = { con: c.id }, R = c.r || [];
    if (c.t === 'fix') { shape(R[0] && R[0].sid); continue; }
    if ((c.t === 'hor' || c.t === 'ver') && R.length === 2) { const a = point(R[0]), b = point(R[1]); if (a != null && b != null) K(c.t === 'hor' ? 'horizontal_points' : 'vertical_points', { p: a, q: b }, own); continue; }
    if (c.t === 'hor' || c.t === 'ver') { const l = line(R[0]); if (l != null) K(c.t === 'hor' ? 'horizontal' : 'vertical', { l }, own); continue; }
    if (c.t === 'par' || c.t === 'perp') { const a = line(R[0]), b = line(R[1]); if (a != null && b != null) K(c.t === 'par' ? 'parallel' : 'perpendicular', { a, b }, own); continue; }
    if (c.t === 'eq' || c.t === 'conc' || c.t === 'tan') { const a = c.t === 'conc' ? circle(R[0]) : lc(R[0]), b = c.t === 'conc' ? circle(R[1]) : lc(R[1]); if (a != null && b != null) K(c.t === 'eq' ? 'equal' : c.t === 'conc' ? 'concentric' : 'tangent', { a, b }, own); continue; }
    if (c.t === 'coin') { const a = point(R[0]), b = point(R[1]); if (a != null && b != null) K('coincident', { p: a, q: b }, own); } }
  for (const kr of [].concat(keepRef || [])) { const i = point(kr); if (i != null) sk.points[i].fixed = true; } // points tenus en place : le 1er point d'une cote modifiée, ou les nœuds qu'on vient de déplacer
  // essai « une seule direction » : une cote en X ne fait pas bouger les nœuds en Y (et l'inverse)
  if (hold) for (const m of B_M(M)) if (m.kind === 'poly' && !m.fx) m.pts.forEach(i => { const f = P(sk.points[i].pos, true); K(hold === 'y' ? 'horizontal_points' : 'vertical_points', { p: f, q: i }); });
  return { sk, M, tag }; }
// ----- résolution et report sur les vecteurs
function cpApply(B, out) { const P = out.points.map(p => p.pos), moved = [];
  for (const [sid, m] of B.M) { const s = m.s; let ch = false;
    if (m.kind === 'poly') s.nodes.forEach((n, i) => { const q = P[m.pts[i]]; if (Math.hypot(q[0] - n.x, q[1] - n.y) > 1e-9) { n.x = q[0]; n.y = q[1]; ch = true; } });
    else { const q = P[m.anchor], A = B.sk.points[m.anchor].pos, dx = q[0] - A[0], dy = q[1] - A[1]; let k = 1;
      if (m.kind === 'circle') { const r = out.curves[m.circ].r; k = r / m.c0.r; }
      if (Math.abs(dx) > 1e-9 || Math.abs(dy) > 1e-9 || Math.abs(k - 1) > 1e-9) { ch = true; const c0 = m.kind === 'circle' ? m.c0.c : A;
        for (const n of s.nodes) { n.x = q[0] + (n.x - c0[0]) * k; n.y = q[1] + (n.y - c0[1]) * k; if (k !== 1) { if (n.i) n.i = [n.i[0] * k, n.i[1] * k]; if (n.o) n.o = [n.o[0] * k, n.o[1] * k]; } } } }
    if (ch) { refresh(s); moved.push(s); } }
  return moved; }
const B_M = M => [...M.values()];
function cpSolve(fixed, keepRef, hold) { if (!CPS.mod) return { ok: true, moved: [] }; const it = cpItems(); if (!it.dims.length && !it.cons.length) { CPS.bad.clear(); return { ok: true, moved: [] }; }
  const B = cpBuild(fixed || new Set(), keepRef, hold), r = JSON.parse(CPS.mod.solve_json(JSON.stringify(B.sk)));
  if (!r.ok || r.report.status !== 'solved') { const bad = new Set(); for (const id of (r.report && r.report.failing) || []) { const o = B.tag.get(id); if (o) bad.add(o.dim || o.con); } return { ok: false, bad, why: r.err }; }
  return { ok: true, moved: cpApply(B, r.sketch) }; }
const cpSigOf = s => s.nodes.map(n => n.x.toFixed(6) + ',' + n.y.toFixed(6) + (n.b || '') + (n.i || '') + (n.o || '')).join(';');
function cpInvolved() { const it = cpItems(), ids = new Set(); for (const o of [...it.dims, ...it.cons]) for (const r of cpRefsOf(o)) if (r && r.sid) ids.add(r.sid); return ids; }
const cpOrgSig = () => JSON.stringify([originOf(S.stock), orgList(S.stock).map(o => [o.id, +o.dx || 0, +o.dy || 0])]);
function cpSnapSig() { CPS.orgSig = cpOrgSig(); CPS.sig.clear(); for (const id of cpInvolved()) { const s = shapeById(id); if (s) CPS.sig.set(id, { sig: cpSigOf(s), pos: s.nodes.map(n => [n.x, n.y]) }); } }
// un changement voulu (valeur, contrainte) : on essaie de garder en place le vecteur « de départ », puis sans
function cpRun(item) { if (!CPS.mod) { cpLoad().then(() => { if (!cpRun(item) && item && CP_T[item.t]) { const i = cpCons().indexOf(item); if (i >= 0) cpCons().splice(i, 1); draw(); } }); return true; } // solveur pas encore chargé : on attend
  CPS.busy = true; try { // d'abord : ce que l'élément ne vise pas reste en place, et son 1er point ; puis le 1er point seul ; puis rien
    const refs = item ? cpRefsOf(item).filter(r => r && r.sid) : [], mine = new Set(refs.map(r => r.sid)), others = new Set([...cpInvolved()].filter(id => !mine.has(id))), hasOrg = item && cpRefsOf(item).some(r => r && r.k === 'org'), k0 = hasOrg ? null : refs.find(r => r.k !== 'seg' && r.k !== 'arc' && r.k !== 'shape'); // accroché à une origine : c'est le vecteur qui bouge
    const t = item && item.t, hold = t === 'h' ? 'y' : t === 'v' ? 'x' : null, first = refs.length && mine.size > 1 ? new Set([...others, refs[0].sid]) : null, tries = [...(first ? [[first, null]] : []), [others, k0], [new Set(), k0], [others, null], [new Set(), null]];
    let res = null; for (const [fx, kr, hd] of [...(hold ? tries.map(x => [...x, hold]) : []), ...tries]) { res = cpSolve(fx, kr, hd); if (res.ok) break; }
    if (!res.ok) { CPS.bad = res.bad || new Set(); toast(tr('Impossible à tenir : cette cote ou contrainte contredit les autres (en rouge).')); draw(); return false; }
    CPS.bad.clear(); dimsSync(); cpSnapSig(); commit(); renderSel(); draw(); return true; } finally { CPS.busy = false; } }
// ----- crochets : enregistrement (commit), retour en arrière (restore), dessin (render), clic de l'outil Cote (dimClick), panneau (dimUi)
const _cpCommit = commit; window.commit = function (rc) { if (S.meta && Array.isArray(S.meta.cons) && S.meta.cons.length) S.meta.cons = S.meta.cons.filter(c => (c.r || []).every(r => r && (r.k === 'org' ? cpOrgPos(r.o) : shapeById(r.sid)))); /* vecteur supprimé : ses contraintes partent avec lui */
  if (!CPS.busy && CPS.mod) { const changed = new Set(); for (const [id, sg] of CPS.sig) { const s = shapeById(id); if (s && cpSigOf(s) !== sg.sig) changed.add(id); }
    const orgMoved = CPS.orgSig && CPS.orgSig !== cpOrgSig() && cpItems().dims.concat(cpCons()).some(o => cpRefsOf(o).some(r => r && r.k === 'org')); // origine déplacée : ce qui y est accroché suit
    if (orgMoved && !changed.size) { CPS.busy = true; try { const res = cpSolve(new Set()); CPS.bad = res.ok ? new Set() : (res.bad || new Set()); if (res.ok) dimsSync(); } finally { CPS.busy = false; } }
    if (changed.size) { CPS.busy = true; try { dimsSync(); for (const d of S.dims) if (d.pilot && cpRefsOf(d).some(r => r && changed.has(r.sid))) d.val = cpMeasure(d); // vecteur déplacé d'un bloc : il reste où on l'a mis ; nœuds édités d'un vecteur contraint : ces nœuds-là restent, les autres suivent les contraintes ; sinon les contraintes l'emportent
      const whole = new Set(), moved = [], def = cpDeform(cpItems()); for (const id of changed) { const s = shapeById(id), old = CPS.sig.get(id).pos, mv = s.nodes.length === old.length ? s.nodes.map((n, i) => Math.hypot(n.x - old[i][0], n.y - old[i][1]) > 1e-9 ? i : -1).filter(i => i >= 0) : null;
        if (cpKind(s) === 'poly' && def.has(id) && mv && mv.length < s.nodes.length) mv.forEach(i => moved.push({ sid: id, k: 'end', i, moved: true })); else whole.add(id); }
      let res = null; for (const [fx, kr] of [[whole, moved], [whole, []], [new Set(), []]]) { res = cpSolve(fx, kr); if (res.ok) break; } CPS.bad = res.ok ? new Set() : (res.bad || new Set()); if (res.ok) dimsSync(); } finally { CPS.busy = false; } } cpSnapSig(); }
  return _cpCommit.apply(this, arguments); };
const _cpRestore = restore; window.restore = function () { const r = _cpRestore.apply(this, arguments); cpSnapSig(); CPS.bad.clear(); CPS.sel = null; if (S.ui.tool === 'dim') dimUi(); renderCpPar(true); return r; };
// angle d'une cote d'angle COPO (entre les rayons c→a et c→b) ↔ angle du solveur (entre les sens des deux traits) ; want en degrés (sinon la mesure)
function cpAngLine(d, want) { const sd = r => { const s = shapeById(r.sid); if (!s || r.g >= nseg(s)) return null; const G = segOf(s, r.g); return G.line ? [G.p3[0] - G.p0[0], G.p3[1] - G.p0[1]] : null; }, u = sd(d.rc.l1), w = sd(d.rc.l2); if (!u || !w) return null;
  const sw = angOf(d).sw, ra = [d.a[0] - d.c[0], d.a[1] - d.c[1]], rb = [d.b[0] - d.c[0], d.b[1] - d.c[1]], rev1 = ra[0] * u[0] + ra[1] * u[1] < 0 ? 1 : 0, rev2 = rb[0] * w[0] + rb[1] * w[1] < 0 ? 1 : 0;
  const tg = want != null ? Math.sign(sw || 1) * want * Math.PI / 180 : sw; let v = tg - Math.PI * (rev2 - rev1); v = Math.atan2(Math.sin(v), Math.cos(v)); return v; }
function cpMeasure(d) { const t = d.t || 'al'; if (t === 'rad') return d.r; if (t === 'dia') return 2 * d.r; if (t === 'ang') return Math.abs(angOf(d).sw) * 180 / Math.PI; if (t === 'h') return Math.abs(d.b[0] - d.a[0]); if (t === 'v') return Math.abs(d.b[1] - d.a[1]); return hyp(d.a, d.b); }
const _cpDimsSync = dimsSync; window.dimsSync = function () { const r = _cpDimsSync.apply(this, arguments); for (const d of S.dims) if (d.pl) { const s = shapeById(d.pl.sid); if (!s || d.pl.g >= nseg(s)) continue; const G = segOf(s, d.pl.g), A = G.p0, B = G.p3, dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1, t = ((d.a[0] - A[0]) * dx + (d.a[1] - A[1]) * dy) / L2; d.b = [A[0] + t * dx, A[1] + t * dy]; } return r; }; // cote point-ligne (import SolidCraft) : le 2e bout est le pied de la perpendiculaire
const _cpDrawDim = drawDim; window.drawDim = function (d, col, mono) { if (d.pilot) col = CPS.bad.has(d.id) ? tok('--danger') : d.id === S.selDim ? vtok('--accent') : tok('--ok'); return _cpDrawDim.call(this, d, col, mono); };
function cpAnchor(r) { if (!r) return null; if (r.k === 'seg' || r.k === 'arc') { const s = shapeById(r.sid); if (!s || r.g >= nseg(s)) return null; const G = segOf(s, r.g); if (G.line) return [(G.p0[0] + G.p3[0]) / 2, (G.p0[1] + G.p3[1]) / 2]; const A = segArcOf(G); return A ? [A.x + A.r * 0.71, A.y + A.r * 0.71] : bez(G, 0.5); }
  if (r.k === 'shape') { const s = shapeById(r.sid); if (!s) return null; const b = bbox([s]); return [b.x1, b.y1]; } return refPt(r); }
const _cpRender = render; window.render = function () { _cpRender.apply(this, arguments); if (S.dimsOff) return; CPS.lab = []; const L = cpCons(); if (!L.length && !CPS.pick.length) return;
  ctx.save(); ctx.font = '600 11px ' + (getComputedStyle(document.body).getPropertyValue('--mono') || 'monospace'); ctx.textBaseline = 'top'; const used = new Map();
  for (const c of L) for (const r of c.r || []) { const q = cpAnchor(r); if (!q) continue; const X = sx(q[0]), Y = sy(q[1]), key = Math.round(X / 6) + ',' + Math.round(Y / 6), o = used.get(key) || 0; used.set(key, o + 1);
    const t = CP_T[c.t][1], w = ctx.measureText(t).width + 8, x = X + 6 + o * (w + 2), y = Y + 5; ctx.fillStyle = CPS.bad.has(c.id) ? tok('--danger') : c.id === CPS.sel ? tok('--accent') : 'rgba(40,46,58,.82)'; ctx.fillRect(x, y, w, 16); ctx.fillStyle = '#fff'; ctx.fillText(t, x + 4, y + 2); CPS.lab.push({ id: c.id, x, y, w, h: 16 }); }
  ctx.strokeStyle = vtok('--accent'); ctx.lineWidth = 3; ctx.globalAlpha = 0.6; for (const r of CPS.pick) { const s = shapeById(r.sid); if (!s) continue; if (r.k === 'seg' || r.k === 'arc') { const G = segOf(s, r.g); ctx.beginPath(); ctx.moveTo(sx(G.p0[0]), sy(G.p0[1])); if (G.line) ctx.lineTo(sx(G.p3[0]), sy(G.p3[1])); else for (let k = 1; k <= 16; k++) { const q = bez(G, k / 16); ctx.lineTo(sx(q[0]), sy(q[1])); } ctx.stroke(); } else { const q = refPt(r); if (q) { ctx.beginPath(); ctx.arc(sx(q[0]), sy(q[1]), 5, 0, 7); ctx.stroke(); } } }
  ctx.restore(); };
const cpLabAt = (X, Y) => CPS.lab.find(L => X >= L.x - 2 && X <= L.x + L.w + 2 && Y >= L.y - 2 && Y <= L.y + L.h + 2);
function cpPickAt(p, want) { for (const w of want) {
    if (w === 'l' || w === 'lc' || w === 'c') { const h = segAt(p, 9); if (h) { const G = segOf(h.s, h.g); if (G.line && w !== 'c') return { sid: h.s.id, g: h.g, k: 'seg' }; if (!G.line && w !== 'l' && segArcOf(G)) return { sid: h.s.id, g: h.g, k: 'arc' }; } }
    if (w === 'p') { snap(p, null, { dim: true }); const r = snapRefOf(snapMark); if (r) return r; }
    if (w === 's') { const h = segAt(p, 9); if (h) return { sid: h.s.id, k: 'shape' }; } } return null; }
const _cpDimClick = dimClick; window.dimClick = function (p) {
  const t = S.ui.conT; if (t) { const want = CP_PICK[t][CPS.pick.length], r = cpPickAt(p, [...want]); if (!r) { toast(tr(CP_T[t][2]) + '.'); return; }
    if (t === 'eq' && CPS.pick.length === 1 && CPS.pick[0].k !== r.k) { toast(tr('Égal : deux lignes, ou deux cercles.')); return; }
    if (t === 'tan' && CPS.pick.length === 1 && CPS.pick[0].k === 'seg' && r.k === 'seg') { toast(tr('Tangent : il faut au moins un cercle ou un arc.')); return; }
    CPS.pick.push(r); const need = (t === 'hor' || t === 'ver') && CPS.pick[0].k === 'seg' ? 1 : CP_PICK[t].length; if (CPS.pick.length < need) { draw(); return; }
    const c = { id: uid(), t, r: CPS.pick.slice() }; CPS.pick = []; cpCons().push(c); if (!cpRun(c)) { cpCons().pop(); draw(); setTimeout(() => { CPS.bad.clear(); draw(); }, 4000); } return; }
  if (!dimSt.length && !dimArc && !dimLn) { const X = sx(p[0]), Y = sy(p[1]), L = cpLabAt(X, Y); if (L) { CPS.sel = L.id; S.selDim = null; dimUi(); draw(); return; } const d = hitDim(p); if (d) { S.selDim = d.id; CPS.sel = null; dimUi(); draw(); setTimeout(() => { const i = $('#cpVal'); if (i) { i.focus(); i.select(); } }, 30); return; } }
  CPS.sel = null; return _cpDimClick.apply(this, arguments); };
// valeur tapée : nombre ou petit calcul (40+2*1,5)
function cpExpr(t) { const s = String(t).replace(/,/g, '.').replace(/\s+/g, ''); if (!s || !/^[-+*/().0-9]+$/.test(s)) return null; try { let i = 0; const num = () => { const m = /^\d*\.?\d+/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return +m[0]; };
    const fac = () => { if (s[i] === '-') { i++; return -fac(); } if (s[i] === '(') { i++; const v = sum(); if (s[i++] !== ')') throw 0; return v; } return num(); }, prod = () => { let v = fac(); while (s[i] === '*' || s[i] === '/') { const o = s[i++], w = fac(); v = o === '*' ? v * w : v / w; } return v; }, sum = () => { let v = prod(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], w = prod(); v = o === '+' ? v + w : v - w; } return v; };
    const v = sum(); return i === s.length && isFinite(v) ? v : null; } catch (e) { return null; } }
function cpSetVal(d, v, pilot) { const old = { pilot: d.pilot, val: d.val }; d.pilot = pilot; d.val = v;
  if (!cpRun(d)) { d.pilot = old.pilot; d.val = old.val; dimsSync(); draw(); setTimeout(() => { CPS.bad.clear(); draw(); }, 4000); } dimUi(); }
const _cpDimUi = dimUi; window.dimUi = function () { _cpDimUi.apply(this, arguments); const body = $('#tbBody'); if (!body || !$('#dimTB')) return; let box = $('#cpBox');
  if (!box) { box = document.createElement('div'); box.id = 'cpBox'; box.className = 'cpbox'; box.dataset.notr = '';
    box.innerHTML = '<div id="cpDim"></div><b class="cph">' + escHtml(tr('Contraintes')) + '</b><div class="cpgrid">' + Object.entries(CP_T).map(([k, [l, g]]) => '<button type="button" data-cpt="' + k + '" title="' + escHtml(tr(l)) + ' — ' + escHtml(tr(CP_T[k][2])) + '"><i aria-hidden="true">' + g + '</i>' + escHtml(tr(l)) + '</button>').join('') + '</div><div id="cpSel"></div>';
    body.appendChild(box);
    box.addEventListener('click', e => { const b = e.target.closest('[data-cpt]'); if (b) { const t = b.dataset.cpt; S.ui.conT = S.ui.conT === t ? null : t; CPS.pick = []; dimSt = []; dimRefs = []; dimArc = null; dimLn = null; dimUi(); draw(); return; }
      if (e.target.closest('#cpDelC')) { const i = cpCons().findIndex(c => c.id === CPS.sel); if (i >= 0) { cpCons().splice(i, 1); CPS.sel = null; cpSnapSig(); commit(); dimUi(); draw(); } return; }
      if (e.target.closest('#cpFx')) { cpParOpen(); return; }
      if (e.target.closest('#cpDelD')) { const i = S.dims.findIndex(d => d.id === S.selDim); if (i >= 0) { S.dims.splice(i, 1); S.selDim = null; cpSnapSig(); commit(false); dimUi(); draw(); } } });
    box.addEventListener('change', e => { const d = S.dims.find(x => x.id === S.selDim); if (!d) return;
      if (e.target.id === 'cpPil') { if (!e.target.checked) delete d.expr; cpLoad().then(() => cpSetVal(d, e.target.checked ? cpMeasure(d) : null, e.target.checked)); return; }
      if (e.target.id === 'cpVal') cpValInput(d, e.target.value); }); }
  $$('#cpBox [data-cpt]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cpt === S.ui.conT));
  const d = S.dims.find(x => x.id === S.selDim), D = $('#cpDim');
  if (d) { const t = d.t || 'al', unit = t === 'ang' ? '°' : 'mm', v = d.pilot && d.val != null ? d.val : cpMeasure(d); D.innerHTML = '<b class="cph">' + escHtml(tr('Cote sélectionnée')) + ' · ' + escHtml(tr(DIM_T[t])) + '</b><div class="cprow"><input type="text" id="cpVal" value="' + escHtml(d.expr || String(+v.toFixed(3)).replace('.', LANG === 'fr' ? ',' : '.')) + '" aria-label="' + escHtml(tr('Valeur de la cote')) + '" title="' + escHtml(tr('Un nombre, un calcul (40+2*1,5) ou un paramètre (largeur / 2)')) + '"><span>' + unit + '</span><button type="button" class="cpfx" id="cpFx" title="' + escHtml(tr('Paramètres enregistrés (f(x)) : valeurs nommées utilisables dans les cotes')) + '">f(x)</button><label class="chk" title="' + escHtml(tr('Cochée : taper une valeur déplace ou redimensionne les vecteurs. Décochée : la cote mesure seulement.')) + '"><input type="checkbox" id="cpPil"' + (d.pilot ? ' checked' : '') + '> ' + escHtml(tr('Piloter')) + '</label><button type="button" class="iconbtn" id="cpDelD" title="' + escHtml(tr('Supprimer la cote')) + '" aria-label="' + escHtml(tr('Supprimer la cote')) + '">×</button></div>' + (d.expr ? '<p class="hint">' + escHtml(trf('= {v} {u} (calcul : {e})', { v: fr(v, 3), u: unit, e: d.expr })) + '</p>' : '') + (CPS.bad.has(d.id) ? '<p class="hint cpbad">' + escHtml(tr('Cette cote ne peut pas être tenue avec les autres.')) + '</p>' : ''); }
  else D.innerHTML = '<div class="cprow"><p class="hint" style="flex:1">' + escHtml(tr('Cliquez sur une cote pour la sélectionner : tapez sa valeur, la géométrie suit.')) + '</p><button type="button" class="cpfx" id="cpFx" title="' + escHtml(tr('Paramètres enregistrés (f(x)) : valeurs nommées utilisables dans les cotes')) + '">f(x)</button></div>';
  const c = cpCons().find(x => x.id === CPS.sel), Sl = $('#cpSel');
  Sl.innerHTML = c ? '<div class="cprow"><span>' + escHtml(tr('Contrainte sélectionnée')) + ' : <b>' + escHtml(tr(CP_T[c.t][0])) + '</b></span><button type="button" id="cpDelC">' + escHtml(tr('Supprimer')) + '</button></div>' : S.ui.conT ? '<p class="hint">' + escHtml(tr(CP_T[S.ui.conT][2])) + (CPS.pick.length ? ' (' + CPS.pick.length + '/' + CP_PICK[S.ui.conT].length + ')' : '') + '. ' + escHtml(tr('Échap : annuler.')) + '</p>' : cpCons().length ? '<p class="hint">' + escHtml(trf('{n} contrainte(s). Cliquez sur un symbole pour le sélectionner.', { n: cpCons().length })) + '</p>' : '';
  cpLoad().then(() => { if (!CPS.sig.size) cpSnapSig(); }); }; // l'outil Cote ouvert : le solveur se charge (une fois)
cv.addEventListener('dblclick', e => { if (!['select', 'dim'].includes(S.ui.tool)) return; const r = cv.getBoundingClientRect(), X = e.clientX - r.left, Y = e.clientY - r.top, p = [wx(X), wy(Y)], d = hitDim(p); if (!d) return;
  e.stopImmediatePropagation(); e.preventDefault(); if (S.ui.tool !== 'dim') setTool('dim'); S.ui.conT = null; CPS.sel = null; S.selDim = d.id; S.sel.clear(); renderSel(); dimUi(); draw(); setTimeout(() => { const i = $('#cpVal'); if (i) { i.focus(); i.select(); } }, 30); }, true);
// touches : Échap annule le choix en cours, Suppr enlève la contrainte sélectionnée
document.addEventListener('keydown', e => { if (S.ui.tool !== 'dim' || (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))) return;
  if (e.key === 'Escape' && (S.ui.conT || CPS.pick.length)) { e.stopPropagation(); e.preventDefault(); if (CPS.pick.length) CPS.pick = []; else S.ui.conT = null; dimUi(); draw(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && CPS.sel) { e.stopPropagation(); e.preventDefault(); const i = cpCons().findIndex(c => c.id === CPS.sel); if (i >= 0) { cpCons().splice(i, 1); CPS.sel = null; cpSnapSig(); commit(); dimUi(); draw(); } } }, true);
{ const st = document.createElement('style'); st.textContent = '.cpbox{display:grid;gap:8px;margin-top:10px}.cph{font-size:12px}.cpgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}.cpgrid button{min-height:28px;padding:3px 4px;font-size:12px;display:flex;align-items:center;gap:5px;justify-content:flex-start}.cpgrid button i{font-style:normal;font-weight:700;width:14px;text-align:center}.cpgrid button[aria-pressed="true"]{border-color:var(--accent);color:var(--accent)}.cprow{display:flex;align-items:center;gap:6px}.cprow input[type=text]{width:90px}.cpbad{color:var(--danger)}'; document.head.appendChild(st); }
// au chargement d'un projet qui a des cotes pilotantes ou des contraintes : charger le solveur
setTimeout(() => { if (cpCons().length || S.dims.some(d => d.pilot)) cpLoad().then(cpSnapSig); }, 1500);
// ---------- échange avec SolidCraft : une esquisse = les vecteurs + les cotes pilotantes (cotes) + les cotes de mesure (driven) + les contraintes ----------
// Les contraintes de SolidCraft que COPO ne sait pas tenir (symétrie, point sur la courbe…) restent attachées aux vecteurs (S.meta.scx) et ressortent à l'export.
function scExportSketch(shapes) { const sk = { points: [{ id: 'origin', pos: [0, 0], fixed: true }], curves: [], constraints: [], counters: {} }, nodeP = new Map(), segC = new Map(), cenP = new Map(), params = []; let nk = 0, np = 0;
  const P = q => { sk.points.push({ id: 'p' + ++np, pos: [q[0], q[1]], fixed: false }); return sk.points.length - 1; };
  const C = o => { sk.curves.push({ id: (o.type === 'line' ? 'l' : o.type === 'circle' ? 'c' : 'a') + sk.curves.length, construction: false, ...o }); return sk.curves.length - 1; };
  const K = (type, f, extra) => { sk.constraints.push({ id: 'k' + ++nk, type, ...f, ...(extra || {}) }); };
  let approx = 0;
  for (const s of shapes) { const nP = s.nodes.map(n => P([n.x, n.y])), cons = s.layer && (S.layers.find(l => l.id === s.layer) || {}).sc === 'cons'; nodeP.set(s.id, nP); segC.set(s.id, []); cenP.set(s.id, []);
    if (cpKind(s) === 'circle') { const c = cpCircleOf(s), ci = P(c.c), cv = C({ type: 'circle', c: ci, r: c.r, construction: cons }); for (let g = 0; g < nseg(s); g++) { segC.get(s.id)[g] = cv; cenP.get(s.id)[g] = ci; } continue; }
    for (let g = 0; g < nseg(s); g++) { const G = segOf(s, g), a = nP[g], b = nP[(g + 1) % nP.length];
      if (G.line) { segC.get(s.id)[g] = C({ type: 'line', a, b, construction: cons }); continue; }
      const A = segArcOf(G); if (A) { const ci = P([A.x, A.y]); cenP.get(s.id)[g] = ci; segC.get(s.id)[g] = C(A.sw > 0 ? { type: 'arc', c: ci, a, b, construction: cons } : { type: 'arc', c: ci, a: b, b: a, construction: cons }); continue; }
      approx++; let q = a; for (let j = 1; j <= 8; j++) { const w = j === 8 ? b : P(bez(G, j / 8)); const l = C({ type: 'line', a: q, b: w, construction: cons }); if (j === 1) segC.get(s.id)[g] = l; q = w; } } }
  { const seen = new Map(); for (const s of shapes) nodeP.get(s.id).forEach((i, j, A) => { if (s.closed || (j && j !== A.length - 1)) { if (!seen.has(sk.points[i].pos[0].toFixed(6) + ',' + sk.points[i].pos[1].toFixed(6))) seen.set(sk.points[i].pos[0].toFixed(6) + ',' + sk.points[i].pos[1].toFixed(6), { sid: s.id, i }); return; } const q = sk.points[i].pos, k = q[0].toFixed(6) + ',' + q[1].toFixed(6), o = seen.get(k); if (o && o.sid !== s.id) K('coincident', { p: o.i, q: i }); else if (!o) seen.set(k, { sid: s.id, i }); }); } // bout d'un vecteur ouvert posé sur un nœud d'un autre vecteur : coïncidence
  const ids = new Set(shapes.map(s => s.id)), ok = r => r && (r.k === 'org' ? !!cpOrgPos(r.o) : r.k === 'x' ? ids.has(r.l1.sid) && ids.has(r.l2.sid) : ids.has(r.sid));
  const pt = r => { if (!ok(r)) return null; if (r.k === 'org') { if (!r.o) return 0; const i = P(cpOrgPos(r.o)); K('fix', { p: i }); return i; } if (r.k === 'end') return nodeP.get(r.sid)[r.i]; if (r.k === 'cen') return cenP.get(r.sid)[r.g]; if (r.k === 'mid' || r.k === 'on') { const q = refPt(r); if (!q) return null; const i = P(q), l = segC.get(r.sid)[r.k === 'mid' ? r.g : Math.floor(r.u)]; K(r.k === 'mid' ? 'midpoint' : 'point_on_curve', r.k === 'mid' ? { p: i, l } : { p: i, c: l }); return i; } return null; };
  const cv = r => ok(r) && r.g != null ? segC.get(r.sid)[r.g] : null;
  // 1.774 : paramètres f(x) → paramètres utilisateur de SolidCraft ; cote calculée → paramètre de modèle nommé par la contrainte
  const usedN = new Set(cpParams().map(q => q.name)); for (const q of cpParams()) params.push({ name: q.name, expr: cpPlain(q.expr) ? String(q.expr).trim().replace(',', '.') + (q.unit === 'deg' ? ' deg' : q.unit === '' ? '' : ' mm') : q.expr, unit: q.unit === 'deg' ? 'deg' : q.unit === '' ? '' : 'mm', model: false, ...(q.comment ? { comment: q.comment } : {}) });
  let dn = 1; const mdl = d => { if (!d.pilot || !(d.expr || d.scParam)) return null; let nm = d.scParam && d.scParam.name && !usedN.has(d.scParam.name) ? d.scParam.name : null; while (!nm || usedN.has(nm)) nm = 'd' + dn++; usedN.add(nm); params.push({ name: nm, expr: d.expr || d.scParam.expr, unit: (d.t || 'al') === 'ang' ? 'deg' : 'mm', model: true }); return nm; };
  for (const d of S.dims) { const t = d.t || 'al', drv = !d.pilot, pn = mdl(d), ex = { ...(drv ? { driven: true } : {}), ...(pn ? { param: pn } : {}) };
    if (d.pl) { const a = pt(d.ra), l = cv(d.pl); if (a != null && l != null) K('point_line_distance', { p: a, l, value: d.pilot && d.val != null ? d.val : cpMeasure(d) }, ex); continue; }
    if (t === 'al' || t === 'h' || t === 'v') { const a = pt(d.ra), b = pt(d.rb); if (a == null || b == null) continue; K(t === 'h' ? 'distance_x' : t === 'v' ? 'distance_y' : 'distance', { p: a, q: b, value: d.pilot && d.val != null ? d.val : cpMeasure(d) }, ex); }
    else if (t === 'rad' || t === 'dia') { const c = cv(d.rs); if (c == null) continue; K(t === 'rad' ? 'radius' : 'diameter', { c, value: d.pilot && d.val != null ? d.val : cpMeasure(d) }, ex); }
    else if (t === 'ang' && d.rc && d.rc.k === 'x') { const a = cv(d.rc.l1), b = cv(d.rc.l2); if (a == null || b == null) continue; const v = cpAngLine(d, d.pilot && d.val != null ? d.val : null); if (v == null) continue; const o = d.scAng && Math.abs(v - d.scAng.geo) < 1e-7 ? { value: d.scAng.value, ...(d.scAng.flip ? { flip: true } : {}) } : { value: v }; K('angle', { a, b, ...o }, ex); } dn++; } // angle inchangé depuis l'import : sa valeur et son « flip » d'origine
  const MAPT = { hor: 'horizontal', ver: 'vertical', par: 'parallel', perp: 'perpendicular', eq: 'equal', conc: 'concentric', tan: 'tangent', coin: 'coincident' };
  for (const c of cpCons()) { const R = c.r || []; if (c.t === 'fix') { if (ok(R[0])) for (const i of nodeP.get(R[0].sid)) K('fix', { p: i }); continue; }
    if ((c.t === 'hor' || c.t === 'ver') && R.length === 2) { const a = pt(R[0]), b = pt(R[1]); if (a != null && b != null) K(c.t === 'hor' ? 'horizontal_points' : 'vertical_points', { p: a, q: b }); }
    else if (c.t === 'hor' || c.t === 'ver') { const l = cv(R[0]); if (l != null) K(MAPT[c.t], { l }); } else if (c.t === 'coin') { const a = pt(R[0]), b = pt(R[1]); if (a != null && b != null) K('coincident', { p: a, q: b }); } else { const a = cv(R[0]), b = cv(R[1]); if (a != null && b != null) K(MAPT[c.t], { a, b }); } }
  for (const x of (S.meta.scx || [])) { const f = {}; let good = true; for (const [k, r] of Object.entries(x.refs)) { const v = r.free ? P(r.free) : r.pt ? pt(r.pt) : cv(r.cv); if (v == null) { good = false; break; } f[k] = v; } if (good) K(x.type, { ...f, ...x.rest }); }
  // repère : l'origine X0 Y0 de COPO devient l'origine de l'esquisse SolidCraft
  const O = originOf(S.stock); sk.points.forEach((p, i) => { if (i) p.pos = [p.pos[0] - O[0], p.pos[1] - O[1]]; });
  return { sk, params, approx }; }
function scExport() { const sel = S.shapes.filter(s => S.sel.has(s.id)), shapes = sel.length ? sel : S.shapes.filter(s => { const L = S.layers.find(l => l.id === s.layer); return !L || L.visible !== false; }); if (!shapes.length) return toast(tr('Rien à exporter : le dessin est vide.'));
  const o = scExportSketch(shapes), name = projBase() || 'copo', doc = { format: 'solidcraft/40', name, units: 'mm', params: o.params, next_id: 2, features: [{ id: 1, name: tr('Esquisse') + ' COPO', suppressed: false, type: 'sketch', plane: { type: 'origin', name: 'XY' }, sketch: o.sk }] };
  saveFile(fnSafe(name) + '.solidcraft', new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), 'JSON');
  if (o.approx) toast(trf('{n} courbe(s) de Bézier approchée(s) par des segments.', { n: o.approx })); }
// import : chaque esquisse devient des vecteurs (un par contour), ses cotes des cotes pilotantes, ses cotes « driven » des cotes de mesure, ses contraintes des contraintes
function scImportSketch(sk, name, params) { const O0 = originOf(S.stock), P = sk.points.map(p => [p.pos[0] + O0[0], p.pos[1] + O0[1]]), n = P.length, par = new Map((params || []).map(p => [p.name, p]));
  // points confondus (coïncidence, ou même position) : une seule identité
  const U = [...Array(n).keys()], f = i => U[i] === i ? i : (U[i] = f(U[i])), un = (a, b) => { a = f(a); b = f(b); if (a !== b) U[b] = a; };
  for (const k of sk.constraints) if (k.type === 'coincident') un(k.p, k.q); { const key = new Map(); P.forEach((q, i) => { const s = q[0].toFixed(6) + ',' + q[1].toFixed(6); if (key.has(s)) un(key.get(s), i); else key.set(s, i); }); }
  // contours : chaînage des lignes et arcs par leurs bouts
  const segs = []; sk.curves.forEach((c, ci) => { if (c.type === 'line') segs.push({ ci, a: c.a, b: c.b, bu: 0 }); else if (c.type === 'arc') { const C0 = P[c.c], A = P[c.a], B = P[c.b]; let a0 = Math.atan2(A[1] - C0[1], A[0] - C0[0]), a1 = Math.atan2(B[1] - C0[1], B[0] - C0[0]); if (a1 <= a0) a1 += 2 * Math.PI; segs.push({ ci, a: c.a, b: c.b, bu: Math.tan((a1 - a0) / 4), sw: a1 - a0 }); } });
  const adj = new Map(), ck = (i, s) => f(i) + (sk.curves[s.ci].construction ? 'c' : ''); segs.forEach((s, i) => { for (const e of [s.a, s.b]) { const r = ck(e, s); if (!adj.has(r)) adj.set(r, []); adj.get(r).push(i); } }); // les lignes de construction forment leurs propres contours
  const used = new Uint8Array(segs.length), curveAt = new Map(), nodeAt = new Map(), cenAt = new Map(), out = [], layerOf = cons => { if (!cons) return S.layerActive; let L = S.layers.find(l => l.sc === 'cons'); if (!L) { L = { id: 'l' + uid(), name: tr('Construction (SolidCraft)'), visible: false, locked: false, sc: 'cons' }; S.layers.push(L); } return L.id; };
  for (let i0 = 0; i0 < segs.length; i0++) { if (used[i0]) continue; used[i0] = 1; let E = [{ s: segs[i0], fw: true }];
    const nxt = (pt, cur) => { const L = adj.get(ck(pt, segs[cur])) || []; const c = L.filter(j => j !== cur && !used[j]); return L.length === 2 && c.length === 1 ? c[0] : -1; };
    for (let end = E[0].s.b, cur = i0; ;) { const j = nxt(end, cur); if (j < 0) break; used[j] = 1; const s = segs[j], fw = f(s.a) === f(end); E.push({ s, fw }); end = fw ? s.b : s.a; cur = j; }
    for (let st = E[0].s.a, cur = i0; ;) { const j = nxt(st, cur); if (j < 0) break; used[j] = 1; const s = segs[j], fw = f(s.b) === f(st); E.unshift({ s, fw }); st = fw ? s.a : s.b; cur = j; }
    const from = e => e.fw ? e.s.a : e.s.b, to = e => e.fw ? e.s.b : e.s.a, closed = E.length > 1 && f(from(E[0])) === f(to(E[E.length - 1])), sid = uid(), cons = !!sk.curves[E[0].s.ci].construction;
    const nodes = E.map(e => { const q = P[from(e)], nd = NODE(q[0], q[1]); if (e.s.bu) nd.b = e.fw ? e.s.bu : -e.s.bu; return nd; }); if (!closed) { const q = P[to(E[E.length - 1])]; nodes.push(NODE(q[0], q[1])); }
    E.forEach((e, g) => { curveAt.set(e.s.ci, { sid, g }); nodeAt.set(f(from(e)), nodeAt.get(f(from(e))) || { sid, i: g }); const c = sk.curves[e.s.ci]; if (c.type === 'arc') cenAt.set(f(c.c), cenAt.get(f(c.c)) || { sid, g }); });
    if (!closed) nodeAt.set(f(to(E[E.length - 1])), nodeAt.get(f(to(E[E.length - 1]))) || { sid, i: nodes.length - 1 });
    out.push(refresh({ id: sid, nodes, closed, layer: layerOf(cons) })); }
  sk.curves.forEach((c, ci) => { if (c.type !== 'circle') return; const sid = uid(); out.push(refresh({ id: sid, nodes: ellipseNodes(P[c.c], c.r, c.r), closed: true, layer: layerOf(!!c.construction) })); curveAt.set(ci, { sid, g: 0 }); cenAt.set(f(c.c), cenAt.get(f(c.c)) || { sid, g: 0 }); });
  S.shapes.push(...out);
  const ptRef = i => { const r = f(i); if (r === f(0) && sk.points[0] && sk.points[0].id === 'origin') { const nA0 = nodeAt.get(r); if (!nA0 && !cenAt.get(r)) return { k: 'org', o: null }; } const nA = nodeAt.get(r); if (nA) return { sid: nA.sid, k: 'end', i: nA.i }; const c = cenAt.get(r); if (c) return { sid: c.sid, k: 'cen', g: c.g }; return null; };
  const segRef = (ci, k) => { const c = curveAt.get(ci); return c ? { sid: c.sid, g: c.g, k: k || (sk.curves[ci].type === 'line' ? 'seg' : 'arc') } : null; };
  const BACK = { horizontal: 'hor', vertical: 'ver', parallel: 'par', perpendicular: 'perp', equal: 'eq', concentric: 'conc', tangent: 'tan' }, kept = [], extra = S.meta.scx = S.meta.scx || [];
  let xpCur = null; const pushD = (k, d) => { if (Array.isArray(k.text)) d._tx = k.text; if (xpCur && d.pilot) d.expr = xpCur; S.dims.push(d); };
  let nd = 0, nc = 0, nx = 0, fixedS = new Set(); const lost = [];
  // l'origine de l'esquisse sert de bout à une courbe : ce bout reste collé à l'origine de COPO
  if (sk.points[0] && sk.points[0].id === 'origin') { const nA = nodeAt.get(f(0)), cA = cenAt.get(f(0)), r = nA ? { sid: nA.sid, k: 'end', i: nA.i } : cA ? { sid: cA.sid, k: 'cen', g: cA.g } : null; if (r) { cpCons().push({ id: uid(), t: 'coin', r: [r, { k: 'org', o: null }] }); nc++; } }
  // 1.774 : paramètres de SolidCraft → paramètres f(x) de COPO (ceux de l'utilisateur, et ceux des cotes que d'autres calculs nomment) ; une cote qui suit un paramètre ou un calcul garde ce calcul (d.expr)
  const PL = params || [], refd = new Set(); for (const q of PL) for (const m of String(q.expr).match(/[A-Za-z_][A-Za-z0-9_]*/g) || []) if (par.has(m) && m !== q.name) refd.add(m);
  const plainP = q => /^\s*[-+]?\d*\.?\d+\s*(mm|deg|°)?\s*$/.test(String(q.expr)), keepP = new Set(PL.filter(q => !q.model || refd.has(q.name)).map(q => q.name));
  for (const q of PL) if (keepP.has(q.name) && /^[A-Za-z_][A-Za-z0-9_]*$/.test(q.name) && !cpReserved(q.name)) { const u = q.unit === 'deg' || q.unit === '°' ? 'deg' : q.unit === '' || q.unit === 'none' ? '' : 'mm', ex = String(q.expr).trim(), e2 = /^[-+]?\d*\.?\d+$/.test(ex) && q.unit && q.unit in CP_UNITS && q.unit !== 'mm' && q.unit !== 'deg' ? ex + ' ' + q.unit : ex, P0 = cpParams(), o = P0.find(x => x.name === q.name);
    if (o) { o.expr = e2; o.unit = u; o.comment = q.comment || o.comment || ''; } else P0.push({ name: q.name, expr: e2, unit: u, comment: q.comment || '' }); }
  for (let k of sk.constraints) { const own = par.get(k.param), xp = own ? (keepP.has(own.name) ? own.name : !plainP(own) ? String(own.expr).trim() : null) : null, scParam = own && own.model ? { name: own.name, expr: own.expr } : null; xpCur = xp;
    if (k.type === 'length' && sk.curves[k.l] && sk.curves[k.l].type === 'line') { k = { ...k, type: 'distance', p: sk.curves[k.l].a, q: sk.curves[k.l].b }; }
    if (['distance', 'distance_x', 'distance_y'].includes(k.type)) { const ra = ptRef(k.p), rb = ptRef(k.q); if (ra && rb) { const t = k.type === 'distance' ? 'al' : k.type === 'distance_x' ? 'h' : 'v', a = refPt(ra), b = refPt(rb); if (a && b) { const d = { id: uid(), t, a, b, ra, rb, off: -6, ...(k.driven ? {} : { pilot: true, val: k.value }), ...(scParam ? { scParam } : {}) }; pushD(k, d); nd++; continue; } } }
    if (k.type === 'radius' || k.type === 'diameter') { const rs = segRef(k.c); if (rs) { const A = arcRefOf(rs); if (A) { pushD(k, { id: uid(), t: k.type === 'radius' ? 'rad' : 'dia', c: A.c, r: A.r, dp: [A.r * 1.4, A.r * 1.4], rs: { sid: rs.sid, g: rs.g }, ...(k.driven ? {} : { pilot: true, val: k.value }), ...(scParam ? { scParam } : {}) }); nd++; continue; } } }
    if (k.type === 'horizontal_points' || k.type === 'vertical_points') { const a = ptRef(k.p), b = ptRef(k.q); if (a && b) { cpCons().push({ id: uid(), t: k.type === 'horizontal_points' ? 'hor' : 'ver', r: [a, b] }); nc++; continue; } }
    if (k.type === 'point_line_distance') { const ra = ptRef(k.p), pl = segRef(k.l); if (ra && pl && pl.k === 'seg') { const a = refPt(ra); if (a) { pushD(k, { id: uid(), t: 'al', a, b: a.slice(), ra, pl: { sid: pl.sid, g: pl.g }, off: 6, ...(k.driven ? {} : { pilot: true, val: k.value }), ...(scParam ? { scParam } : {}) }); nd++; continue; } } }
    if (k.type === 'angle') { const A = segRef(k.a), B = segRef(k.b); if (A && B && A.k === 'seg' && B.k === 'seg') { const d = scAngDim(A, B, k, scParam); if (d) { pushD(k, d); nd++; continue; } } }
    if (k.type === 'coincident') { const o = k.p === 0 ? k.q : k.q === 0 ? k.p : null; if (o != null && sk.points[0] && sk.points[0].id === 'origin') { const nA = nodeAt.get(f(o)), cA = cenAt.get(f(o)), r = nA ? { sid: nA.sid, k: 'end', i: nA.i } : cA ? { sid: cA.sid, k: 'cen', g: cA.g } : null; if (r) { cpCons().push({ id: uid(), t: 'coin', r: [r, { k: 'org', o: null }] }); nc++; } } continue; } // entre deux points de l'esquisse : déjà tenue (points confondus) ; avec l'origine : contrainte
    if (BACK[k.type]) { const a = segRef(k.l != null ? k.l : k.a), b = k.b != null ? segRef(k.b) : null; if (a && (k.l != null || b)) { cpCons().push({ id: uid(), t: BACK[k.type], r: b ? [a, b] : [a] }); nc++; continue; } }
    if (k.type === 'fix') { const r = ptRef(k.p); if (r && !fixedS.has(r.sid)) { fixedS.add(r.sid); cpCons().push({ id: uid(), t: 'fix', r: [{ sid: r.sid, k: 'shape' }] }); nc++; } continue; }
    // le reste : gardé tel quel pour l'aller-retour
    const refs = {}, rest = {}; let good = true; for (const [key, v] of Object.entries(k)) { if (key === 'id' || key === 'type') continue; if (['p', 'q'].includes(key)) { const r = ptRef(v); refs[key] = r ? { pt: r } : { free: P[v].slice() }; } /* point seul (sans courbe) : gardé à sa place */ else if (['l', 'a', 'b', 'c'].includes(key) && typeof v === 'number') { const r = segRef(v); if (!r) { good = false; break; } refs[key] = { cv: r }; } else rest[key] = v; }
    if (good) { extra.push({ type: k.type, refs, rest }); nx++; } else lost.push(k.type); }
  // place des cotes : celle de leur texte dans SolidCraft
  const nd0 = S.dims.length - nd; dimsSync(); for (const d of S.dims.slice(nd0)) if (d._tx) { try { const base = d.t === 'ang' ? d.c : O0; dimSetPos(d, [d._tx[0] + base[0], d._tx[1] + base[1]]); } catch (e) { /* place par défaut */ } delete d._tx; }
  return { shapes: out.length, nd, nc, nx, lost }; }
// cote d'angle COPO à partir de deux traits : sommet = croisement, rayons vers le bout le plus loin de chaque trait
function scAngDim(A, B, k, scParam) { const l1 = { sid: A.sid, g: A.g }, l2 = { sid: B.sid, g: B.g }, c = lineX(l1, l2); if (!c) return null; const far = r => { const s = shapeById(r.sid), n = s.nodes.length, i0 = r.g % n, i1 = (r.g + 1) % n, P0 = [s.nodes[i0].x, s.nodes[i0].y], P1 = [s.nodes[i1].x, s.nodes[i1].y]; return hyp(P0, c) > hyp(P1, c) ? { sid: r.sid, k: 'end', i: i0 } : { sid: r.sid, k: 'end', i: i1 }; };
  const ra = far(l1), rb = far(l2), d = { id: uid(), t: 'ang', c, a: refPt(ra), b: refPt(rb), off: 0, rc: { k: 'x', l1, l2 }, ra, rb }; d.off = Math.min(hyp(d.a, c), hyp(d.b, c)) * 0.35; const geo = cpAngLine(d, null); if (geo == null) return null;
  d.scAng = { value: k.value, flip: !!k.flip, geo }; if (!k.driven) { d.pilot = true; d.val = cpMeasure(d); } if (scParam) d.scParam = scParam; return d; }
async function scImport(file) { try { const d = JSON.parse(await file.text()), L = (d.features || []).filter(x => x.type === 'sketch' && x.sketch); if (!L.length) return toast(tr('Aucune esquisse dans ce fichier.'));
    let T = { shapes: 0, nd: 0, nc: 0, nx: 0 }; for (const x of L) { const r = scImportSketch(x.sketch, x.name, d.params); for (const k in T) T[k] += r[k]; }
    await cpLoad(); dimsSync(); cpSnapSig(); commit(); renderLayers && renderLayers(); draw();
    toast(trf('Importé de SolidCraft : {s} vecteur(s), {d} cote(s), {c} contrainte(s).', { s: T.shapes, d: T.nd, c: T.nc }) + (T.nx ? ' ' + trf('{n} autre(s) contrainte(s) gardée(s) pour le retour vers SolidCraft.', { n: T.nx }) : '')); }
  catch (e) { toast(trf('Fichier illisible : {x}', { x: e.message || e })); } }
Object.assign(ACTS, { scExport: () => { closeMenus(); scExport(); }, scImport: () => { closeMenus(); const i = document.createElement('input'); i.type = 'file'; i.accept = '.solidcraft,.json'; i.onchange = () => { if (i.files[0]) scImport(i.files[0]); }; i.click(); } });
// ---------- 1.774 : paramètres enregistrés f(x), comme dans SolidCraft — S.meta.params = [{ name, expr, unit: 'mm' | 'deg' | '', comment }] ----------
// Une cote pilotante peut valoir un calcul qui nomme des paramètres (d.expr) ; un paramètre peut en nommer d'autres. Même langage que SolidCraft (sous-ensemble) :
// + − × ÷ ^, parenthèses, unités (mm, cm, m, in, ft, deg, °, rad), pi, fonctions sin cos tan (en degrés), asin acos atan atan2, sqrt abs min max floor ceil round trunc exp ln log log10 sign hypot pow mod if lt le gt ge eq ne. Séparateur d'arguments : « ; » (ou « , » suivi d'un espace).
const CP_UNITS = { mm: 1, cm: 10, m: 1000, 'µm': 0.001, um: 0.001, in: 25.4, inch: 25.4, ft: 304.8, deg: 1, '°': 1, rad: 180 / Math.PI };
const CP_FN = { sin: a => Math.sin(a[0] * Math.PI / 180), cos: a => Math.cos(a[0] * Math.PI / 180), tan: a => Math.tan(a[0] * Math.PI / 180), asin: a => Math.asin(a[0]) * 180 / Math.PI, acos: a => Math.acos(a[0]) * 180 / Math.PI, atan: a => Math.atan(a[0]) * 180 / Math.PI, atan2: a => Math.atan2(a[0], a[1]) * 180 / Math.PI,
  sqrt: a => Math.sqrt(a[0]), abs: a => Math.abs(a[0]), min: a => Math.min(...a), max: a => Math.max(...a), floor: a => Math.floor(a[0]), ceil: a => Math.ceil(a[0]), round: a => Math.round(a[0]), trunc: a => Math.trunc(a[0]), exp: a => Math.exp(a[0]), ln: a => Math.log(a[0]), log: a => Math.log10(a[0]), log10: a => Math.log10(a[0]),
  sign: a => Math.sign(a[0]), hypot: a => Math.hypot(...a), pow: a => Math.pow(a[0], a[1]), mod: a => a[0] - a[1] * Math.floor(a[0] / a[1]), if: a => a[0] ? a[1] : a[2], lt: a => +(a[0] < a[1]), le: a => +(a[0] <= a[1]), gt: a => +(a[0] > a[1]), ge: a => +(a[0] >= a[1]), eq: a => +(Math.abs(a[0] - a[1]) <= 1e-9 * Math.max(1, Math.abs(a[0]), Math.abs(a[1]))), ne: a => +(Math.abs(a[0] - a[1]) > 1e-9 * Math.max(1, Math.abs(a[0]), Math.abs(a[1]))) };
const cpReserved = n => n in CP_UNITS || n in CP_FN || n === 'pi' || n === 'PI';
function cpEval(text, look) { const s = String(text == null ? '' : text).trim(); if (!s) throw tr('valeur vide'); let i = 0; const T = [];
  while (i < s.length) { const c = s[i]; if (/\s/.test(c)) { i++; continue; }
    let m = /^(\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][-+]?\d+)?/.exec(s.slice(i)); if (m) { T.push({ t: 'n', v: +m[0].replace(',', '.') }); i += m[0].length; continue; }
    m = /^[A-Za-z_µ°][A-Za-z0-9_]*/.exec(s.slice(i)); if (m) { T.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
    if ('+-*/^();,×÷'.includes(c)) { T.push({ t: c === '×' ? '*' : c === '÷' ? '/' : c === ',' ? ';' : c }); i++; continue; } throw trf('caractère inattendu « {c} »', { c }); }
  let k = 0; const pk = () => T[k] || {}, eat = t => { if (pk().t !== t) throw trf('« {t} » attendu', { t }); k++; };
  const prim = () => { const x = pk(); if (x.t === '-') { k++; return -powr(); } if (x.t === '+') { k++; return powr(); } if (x.t === '(') { k++; const v = sum(); eat(')'); return v; }
    if (x.t === 'n') { k++; let v = x.v; const u = pk(); if (u.t === 'id' && u.v in CP_UNITS) { k++; v *= CP_UNITS[u.v]; } return v; }
    if (x.t === 'id') { k++; if (pk().t === '(' && x.v in CP_FN) { k++; const A = []; if (pk().t !== ')') { A.push(sum()); while (pk().t === ';') { k++; A.push(sum()); } } eat(')'); const v = CP_FN[x.v](A); if (!isFinite(v)) throw trf('{f}() : résultat impossible', { f: x.v }); return v; }
      if (x.v === 'pi' || x.v === 'PI') return Math.PI; if (x.v in CP_UNITS) return CP_UNITS[x.v]; const v = look ? look(x.v) : undefined; if (v == null) throw trf('paramètre inconnu « {n} »', { n: x.v }); return v; }
    throw tr('calcul incomplet'); };
  const powr = () => { const b = prim(); if (pk().t === '^') { k++; return Math.pow(b, powr()); } return b; };
  const prod = () => { let v = powr(); while (pk().t === '*' || pk().t === '/' || pk().t === 'n' || pk().t === '(' || (pk().t === 'id' && !(pk().v in CP_UNITS))) { const o = pk().t; if (o === '*' || o === '/') { k++; const w = powr(); v = o === '*' ? v * w : v / w; } else v *= powr(); } return v; };
  const sum = () => { let v = prod(); while (pk().t === '+' || pk().t === '-') { const o = T[k++].t, w = prod(); v = o === '+' ? v + w : v - w; } return v; };
  const v = sum(); if (k < T.length) throw tr('calcul incomplet'); if (!isFinite(v)) throw tr('résultat impossible (division par zéro ?)'); return v; }
const cpParams = () => { S.meta = S.meta || {}; if (!Array.isArray(S.meta.params)) S.meta.params = []; return S.meta.params; };
// valeurs de tous les paramètres (un paramètre peut en nommer d'autres, dans n'importe quel ordre ; une boucle est signalée)
function cpParVals() { const P = cpParams(), by = new Map(P.map(p => [p.name, p])), val = new Map(), err = new Map(), busy = new Set();
  const get = n => { if (val.has(n)) return val.get(n); if (err.has(n)) throw err.get(n); const p = by.get(n); if (!p) return undefined; if (busy.has(n)) throw trf('boucle : « {n} » dépend de lui-même', { n });
    busy.add(n); try { const v = cpEval(p.expr, get); val.set(n, v); return v; } catch (e) { const m = typeof e === 'string' ? e : String(e && e.message || e); err.set(n, m); throw m; } finally { busy.delete(n); } };
  for (const p of P) { try { get(p.name); } catch (e) { /* noté dans err */ } } return { val, err, look: n => val.get(n) }; }
function cpParLook() { return cpParVals().look; }
const cpPlain = t => /^\s*[-+]?(\d+([.,]\d+)?|[.,]\d+)\s*$/.test(String(t));
// cote : valeur ou calcul tapé
function cpValInput(d, text) { const ang = (d.t || 'al') === 'ang'; let v; try { v = cpEval(text, cpParLook()); } catch (e) { toast(trf('Valeur non comprise : {e}.', { e })); dimUi(); return; }
  if (!ang && !(v > 0)) { toast(trf('La cote doit être positive (le calcul donne {v}).', { v: fr(v, 3) })); dimUi(); return; }
  const oldE = d.expr; if (cpPlain(text)) delete d.expr; else d.expr = String(text).trim(); cpLoad().then(() => { cpSetVal(d, v, true); if (!d.pilot) { if (oldE) d.expr = oldE; else delete d.expr; } }); }
// paramètres changés : les cotes calculées suivent, puis on résout
function cpParRecalc() { const look = cpParLook(); let bad = 0; for (const d of S.dims) if (d.expr) { try { const v = cpEval(d.expr, look); if ((d.t || 'al') !== 'ang' && !(v > 0)) throw 0; d.val = v; d.pilot = true; } catch (e) { bad++; } }
  cpLoad().then(() => { if (!cpRun(null)) toast(tr('Ces valeurs ne peuvent pas être tenues ensemble : la géométrie n’a pas bougé.')); else if (bad) toast(trf('{n} cote(s) calculée(s) en erreur : voyez la fenêtre f(x).', { n: bad })); renderCpPar(); dimUi(); }); }
function cpRenameIn(text, a, b) { return String(text).replace(new RegExp('(^|[^A-Za-z0-9_])' + a.replace(/[$^.*+?()[\]{}|\\]/g, '\\$&') + '(?![A-Za-z0-9_])', 'g'), '$1' + b); }
// la fenêtre f(x)
function cpParOpen() { let W = $('#cpParWin'); if (!W) { W = document.createElement('div'); W.className = 'fwin'; W.id = 'cpParWin'; W.hidden = true; W.dataset.notr = ''; W.style.cssText = 'width:560px;left:calc(50vw - 280px);top:110px';
    W.innerHTML = '<div class="fwin-head"><span class="grip" aria-hidden="true"></span><b>' + escHtml(tr('Paramètres f(x)')) + '</b><button class="iconbtn fwin-x" type="button" id="cpParX" aria-label="' + escHtml(tr('Fermer')) + '">×</button></div><div class="fwin-body" style="display:grid;gap:8px;max-height:calc(100vh - 160px);overflow:auto">'
      + '<p class="hint">' + escHtml(tr('Un paramètre est une valeur nommée, ou un calcul qui nomme d’autres paramètres (largeur = 120 ; trou = largeur / 4 + 2 mm). Tapez son nom dans la valeur d’une cote pilotante : la cote le suit. Les paramètres passent dans les esquisses SolidCraft.')) + '</p>'
      + '<div class="cppar cpparh"><span>' + escHtml(tr('Nom')) + '</span><span>' + escHtml(tr('Valeur ou calcul')) + '</span><span>' + escHtml(tr('Résultat')) + '</span><span>' + escHtml(tr('Unité')) + '</span><span></span></div><div id="cpParList" style="display:grid;gap:4px"></div>'
      + '<div class="row"><button type="button" id="cpParAdd">' + escHtml(tr('Ajouter un paramètre')) + '</button><button type="button" id="cpParUse" title="' + escHtml(tr('La cote sélectionnée vaut le paramètre de la ligne active')) + '">' + escHtml(tr('Utiliser pour la cote sélectionnée')) + '</button></div>'
      + '<p class="hint">' + escHtml(tr('Calculs : + − × ÷ ^, parenthèses, unités (mm, cm, in, deg), pi, sqrt, min, max, round, sin, cos, tan (en degrés), atan2… Séparez les arguments par « ; ».')) + '</p></div>';
    document.body.appendChild(W); $('#cpParX').onclick = () => fwClose('cpParWin');
    $('#cpParAdd').onclick = () => { const P = cpParams(); let n = P.length + 1; while (P.some(p => p.name === 'p' + n)) n++; P.push({ name: 'p' + n, expr: '10', unit: 'mm', comment: '' }); commit(false); renderCpPar(true); setTimeout(() => { const r = $$('#cpParList [data-pe]'); if (r.length) { r[r.length - 1].focus(); r[r.length - 1].select(); } }, 20); };
    $('#cpParUse').onclick = () => { const d = S.dims.find(x => x.id === S.selDim), i = CPS.parAct; if (!d) return toast(tr('Sélectionnez d’abord une cote (outil Cote).')); const p = cpParams()[i]; if (!p) return toast(tr('Cliquez d’abord dans la ligne d’un paramètre.')); cpValInput(d, p.name); };
    const L = $('#cpParList'); L.addEventListener('focusin', e => { const r = e.target.closest('[data-i]'); if (r) CPS.parAct = +r.dataset.i; });
    L.addEventListener('change', e => { const r = e.target.closest('[data-i]'); if (!r) return; const i = +r.dataset.i, p = cpParams()[i]; if (!p) return; const t = e.target;
      if (t.dataset.pn != null) { const nv = t.value.trim(); if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(nv)) { toast(tr('Nom de paramètre : lettres, chiffres et _ , sans espace ni accent, pas de chiffre en premier.')); return renderCpPar(true); } if (cpReserved(nv)) { toast(trf('« {n} » est un mot réservé (unité, fonction ou constante).', { n: nv })); return renderCpPar(true); } if (cpParams().some((q, j) => j !== i && q.name === nv)) { toast(tr('Ce nom existe déjà.')); return renderCpPar(true); }
        const old = p.name; p.name = nv; for (const q of cpParams()) q.expr = cpRenameIn(q.expr, old, nv); for (const d of S.dims) if (d.expr) d.expr = cpRenameIn(d.expr, old, nv); commit(false); renderCpPar(true); dimUi(); return; }
      if (t.dataset.pe != null) { p.expr = t.value.trim() || '0'; commit(false); cpParRecalc(); return; }
      if (t.dataset.pu != null) { p.unit = t.value; commit(false); renderCpPar(); return; }
      if (t.dataset.pc != null) { p.comment = t.value; commit(false); } });
    L.addEventListener('click', e => { const b = e.target.closest('[data-pd]'); if (!b) return; const i = +b.dataset.pd, p = cpParams()[i]; if (!p) return; const used = cpParams().some(q => q !== p && cpRenameIn(q.expr, p.name, '\u0000').includes('\u0000')) || S.dims.some(d => d.expr && cpRenameIn(d.expr, p.name, '\u0000').includes('\u0000'));
      if (used && !confirm(trf('« {n} » est utilisé par d’autres paramètres ou des cotes. Le supprimer quand même ? Ils seront en erreur.', { n: p.name }))) return; cpParams().splice(i, 1); commit(false); renderCpPar(true); cpParRecalc(); }); }
  fwOpen('cpParWin'); renderCpPar(); }
function renderCpPar(force) { const L = $('#cpParList'); if (!L || $('#cpParWin').hidden) return; if (!force && L.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') { const V = cpParVals(); $$('#cpParList [data-pr]').forEach(el => { const p = cpParams()[+el.dataset.pr]; if (p) { el.textContent = V.err.has(p.name) ? '⚠' : fr(V.val.get(p.name), 3); el.title = V.err.get(p.name) || ''; el.classList.toggle('cpbad', V.err.has(p.name)); } }); return; }
  const V = cpParVals(), P = cpParams(), U = [['mm', 'mm'], ['deg', '°'], ['', tr('sans')]];
  L.innerHTML = P.length ? P.map((p, i) => '<div class="cppar" data-i="' + i + '"><input type="text" data-pn value="' + escHtml(p.name) + '" aria-label="' + escHtml(tr('Nom')) + '"><input type="text" data-pe value="' + escHtml(p.expr) + '" aria-label="' + escHtml(tr('Valeur ou calcul')) + '" title="' + escHtml(p.comment || '') + '"><span data-pr="' + i + '" class="mono' + (V.err.has(p.name) ? ' cpbad' : '') + '" title="' + escHtml(V.err.get(p.name) || '') + '">' + (V.err.has(p.name) ? '⚠' : escHtml(fr(V.val.get(p.name), 3))) + '</span><select data-pu aria-label="' + escHtml(tr('Unité')) + '">' + U.map(([v, l]) => '<option value="' + v + '"' + ((p.unit || '') === v ? ' selected' : '') + '>' + escHtml(l) + '</option>').join('') + '</select><button type="button" class="iconbtn" data-pd="' + i + '" aria-label="' + escHtml(tr('Supprimer le paramètre')) + '">×</button></div>').join('') : '<p class="hint">' + escHtml(tr('Aucun paramètre pour l’instant.')) + '</p>';
  $('#cpParUse').disabled = !S.dims.some(d => d.id === S.selDim); }
{ const st = document.createElement('style'); st.textContent = '.cppar{display:grid;grid-template-columns:110px 1fr 80px 64px 24px;gap:6px;align-items:center}.cppar input,.cppar select{min-width:0}.cpparh{font-size:12px;color:var(--muted)}.cpfx{font-style:italic;font-weight:600;min-width:34px}'; document.head.appendChild(st); }
