// COPO — courbes de Bézier, congés et chanfreins
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ======================================================================
// Courbes de Bézier : chaque forme = liste de nœuds {x,y,i,o,sm,b}
// i / o = poignées entrante / sortante (vecteurs relatifs) ou null
// b (facultatif) = le segment qui part de ce nœud est un VRAI ARC de cercle, de « bombé » b = tan(angle/4)
//   (comme dans les DXF : b > 0 sens trigonométrique, b < 0 sens horaire, |b| = 1 demi-cercle). Les poignées o / i
//   du segment restent remplies avec la Bézier la plus proche (pour le code qui ne connaît que les Bézier, et pour
//   les anciennes versions de COPO) ; elles sont recalculées à partir de l'arc par refresh().
// ======================================================================
const K4 = 0.5522847498;
const NODE = (x, y, i = null, o = null, sm = false) => ({ x, y, i, o, sm });
const cloneNode = n => ({ x: n.x, y: n.y, i: n.i ? n.i.slice() : null, o: n.o ? n.o.slice() : null, sm: !!n.sm, ...(n.sym ? { sym: true } : {}), ...(isArcB(n.b) ? { b: n.b } : {}) });
const nseg = s => s.closed ? s.nodes.length : s.nodes.length - 1;
// ---------- vrais arcs : bombé b = tan(angle/4) ----------
const isArcB = b => typeof b === 'number' && isFinite(b) && Math.abs(b) > 1e-9;
// cercle de l'arc qui va de p0 à p3 avec le bombé b : centre, rayon, angle de départ, angle balayé (signé)
function arcOfB(p0, p3, b) {
  const cx = p3[0] - p0[0], cy = p3[1] - p0[1], d = Math.hypot(cx, cy); if (!(d > 1e-12)) return null;
  const nx = cy / d, ny = -cx / d, k = d / 2 * (1 - b * b) / (2 * b), mx = (p0[0] + p3[0]) / 2, my = (p0[1] + p3[1]) / 2;
  const X = mx - nx * k, Y = my - ny * k, r = d * (1 + b * b) / (4 * Math.abs(b));
  return { x: X, y: Y, r, a0: Math.atan2(p0[1] - Y, p0[0] - X), sw: 4 * Math.atan(b) };
}
const arcPt = (A, t) => [A.x + A.r * Math.cos(A.a0 + A.sw * t), A.y + A.r * Math.sin(A.a0 + A.sw * t)];
// poignées de la Bézier la plus proche de l'arc (une seule Bézier : très précise jusqu'à 90°, approchée au-delà)
function arcHandles(p0, p3, b) { const A = arcOfB(p0, p3, b); if (!A) return [null, null]; const h = 4 / 3 * b, u0 = [p0[0] - A.x, p0[1] - A.y], u3 = [p3[0] - A.x, p3[1] - A.y]; return [[-u0[1] * h, u0[0] * h], [u3[1] * h, -u3[0] * h]]; }
// bombé de l'arc qui passe par p0, m puis p3 (null si les points sont alignés)
function bOf3(p0, m, p3) { if (!(hyp(p0, p3) > 1e-12)) return null;
  const cr = circle3(p0, p3, m); if (!cr) return null; const a0 = Math.atan2(p0[1] - cr.C[1], p0[0] - cr.C[0]), am = Math.atan2(m[1] - cr.C[1], m[0] - cr.C[0]), a3 = Math.atan2(p3[1] - cr.C[1], p3[0] - cr.C[0]);
  const tw = 2 * Math.PI, md = x => ((x % tw) + tw) % tw, s3 = md(a3 - a0), sm = md(am - a0), sw = sm < s3 ? s3 : s3 - tw; const b = Math.tan(sw / 4); return isArcB(b) ? b : null; }
const arcSegOf = (p0, p3, A) => { const b = Math.tan(A.sw / 4), [o, i] = arcHandles(p0, p3, b); return { line: false, p0, c1: [p0[0] + o[0], p0[1] + o[1]], c2: [p3[0] + i[0], p3[1] + i[1]], p3, arc: A, b }; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function segOf(s, k) {
  const n = s.nodes.length, a = s.nodes[((k % n) + n) % n], b = s.nodes[(((k + 1) % n) + n) % n];
  const p0 = [a.x, a.y], p3 = [b.x, b.y];
  if (isArcB(a.b)) { const A = arcOfB(p0, p3, a.b); if (A) return arcSegOf(p0, p3, A); }
  if (!a.o && !b.i) return { line: true, p0, p3 };
  return { line: false, p0, c1: [a.x + (a.o ? a.o[0] : 0), a.y + (a.o ? a.o[1] : 0)], c2: [b.x + (b.i ? b.i[0] : 0), b.y + (b.i ? b.i[1] : 0)], p3 };
}
function bez(g, t) {
  if (g.line) return lerp(g.p0, g.p3, t);
  if (g.arc) return t <= 0 ? g.p0 : t >= 1 ? g.p3 : arcPt(g.arc, t);
  const u = 1 - t;
  return [u * u * u * g.p0[0] + 3 * u * u * t * g.c1[0] + 3 * u * t * t * g.c2[0] + t * t * t * g.p3[0],
          u * u * u * g.p0[1] + 3 * u * u * t * g.c1[1] + 3 * u * t * t * g.c2[1] + t * t * t * g.p3[1]];
}
function splitSeg(g, t) {
  if (g.line) { const m = lerp(g.p0, g.p3, t); return [{ line: true, p0: g.p0, p3: m }, { line: true, p0: m, p3: g.p3 }]; }
  if (g.arc) { const A = g.arc, m = arcPt(A, t); return [arcSegOf(g.p0, m, { ...A, sw: A.sw * t }), arcSegOf(m, g.p3, { ...A, a0: A.a0 + A.sw * t, sw: A.sw * (1 - t) })]; }
  const A = lerp(g.p0, g.c1, t), B = lerp(g.c1, g.c2, t), C = lerp(g.c2, g.p3, t), D = lerp(A, B, t), E = lerp(B, C, t), F = lerp(D, E, t);
  return [{ line: false, p0: g.p0, c1: A, c2: D, p3: F }, { line: false, p0: F, c1: E, c2: C, p3: g.p3 }];
}
function subSeg(g, t0, t1) { if (t1 < 1 - 1e-12) g = splitSeg(g, t1)[0]; else t1 = 1; if (t0 > 1e-12) g = splitSeg(g, t0 / t1)[1]; return g; }
// aplatit la forme en polyligne (s.pts) et garde le paramètre u = segment + t de chaque point (s.map)
// segment de Bézier qui représente un arc de cercle (cercles, coins arrondis, arcs, arcs importés : poignées de longueur 4/3·tan(θ/4)·r) : aplati sur le cercle exact, pas sur la Bézier (qui bombe de 0,027 % du rayon), pour des parcours et des G2/G3 exacts
function bezArc(g) {
  const ax = g.c1[0] - g.p0[0], ay = g.c1[1] - g.p0[1], bx = g.c2[0] - g.p3[0], by = g.c2[1] - g.p3[1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  if (la < 1e-9 || lb < 1e-9 || Math.abs(la - lb) > 2e-3 * la) return null;
  const den = ax * by - ay * bx; if (Math.abs(den) < 1e-12 * la * lb) return null; // poignées parallèles : pas un arc
  // centre : intersection des normales aux deux extrémités (p0 + s·(-ay, ax) = p3 + u·(-by, bx))
  const dx = g.p3[0] - g.p0[0], dy = g.p3[1] - g.p0[1], t = (dx * bx + dy * by) / den;
  const cx = g.p0[0] - ay * t, cy = g.p0[1] + ax * t, r = Math.hypot(g.p0[0] - cx, g.p0[1] - cy), r3 = Math.hypot(g.p3[0] - cx, g.p3[1] - cy);
  if (!(r > 1e-6) || Math.abs(r - r3) > 1e-6 * Math.max(1, r) + 1e-9 || r > 1e5) return null;
  const a0 = Math.atan2(g.p0[1] - cy, g.p0[0] - cx); let sw = Math.atan2(g.p3[1] - cy, g.p3[0] - cx) - a0;
  const turn = Math.sign(ax * dy - ay * dx); while (sw <= -Math.PI) sw += 2 * Math.PI; while (sw > Math.PI) sw -= 2 * Math.PI;
  if (!turn || Math.sign(sw) !== turn) return null;
  if (Math.abs(sw) < 1e-6 || Math.abs(sw) > Math.PI * 0.75) return null; // une Bézier ne représente bien qu'un arc de 135° au plus
  const h = 4 / 3 * Math.tan(Math.abs(sw) / 4) * r; if (Math.abs(la - h) > 2e-3 * h) return null;
  return { x: cx, y: cy, r, a0, sw };
}
// poignées posées par refresh() sur chaque arc : si quelqu'un les a modifiées depuis (poignée tirée à la main),
// le segment redevient une courbe de Bézier ordinaire ; si seules les extrémités ont bougé, l'arc garde son bombé
const ARC_H = new WeakMap();
function arcSync(s) {
  const n = s.nodes.length, ns = nseg(s), hk = (a, b) => (a.o ? a.o.join() : '') + '|' + (b.i ? b.i.join() : '');
  for (let k = 0; k < n; k++) { const a = s.nodes[k]; if (!('b' in a)) continue;
    if (k >= ns || !isArcB(a.b)) { delete a.b; continue; }
    const b = s.nodes[(k + 1) % n], was = ARC_H.get(a);
    if (was !== undefined && was !== hk(a, b)) { delete a.b; ARC_H.delete(a); continue; }
    const [o, i] = arcHandles([a.x, a.y], [b.x, b.y], a.b); if (!o) { delete a.b; continue; }
    a.o = o; b.i = i; ARC_H.set(a, hk(a, b)); }
}
function refresh(s) {
  const pts = [], map = [], ns = nseg(s);
  arcSync(s);
  for (let k = 0; k < ns; k++) {
    const g = segOf(s, k);
    if (g.line) { pts.push(g.p0); map.push(k); continue; }
    if (g.arc) { const m = Math.max(4, Math.min(720, Math.ceil(Math.abs(g.arc.sw) * g.arc.r / 0.3))); for (let j = 0; j < m; j++) { pts.push(j ? arcPt(g.arc, j / m) : g.p0); map.push(k + j / m); } continue; }
    const L = hyp(g.p0, g.c1) + hyp(g.c1, g.c2) + hyp(g.c2, g.p3), m = Math.max(4, Math.min(400, Math.ceil(L / 0.3))), ca = bezArc(g);
    for (let j = 0; j < m; j++) { pts.push(ca ? [ca.x + ca.r * Math.cos(ca.a0 + ca.sw * j / m), ca.y + ca.r * Math.sin(ca.a0 + ca.sw * j / m)] : bez(g, j / m)); map.push(k + j / m); }
  }
  if (!s.closed && s.nodes.length) { const l = s.nodes[s.nodes.length - 1]; pts.push([l.x, l.y]); map.push(ns); }
  const P = [], U = [];
  for (let i = 0; i < pts.length; i++) { if (P.length && hyp(P[P.length - 1], pts[i]) < 1e-5) continue; P.push(pts[i]); U.push(map[i]); }
  if (s.closed && P.length > 2 && hyp(P[0], P[P.length - 1]) < 1e-5) { P.pop(); U.pop(); }
  s.pts = P; s.map = U; return s;
}
const nodesFromPts = pts => pts.map(p => NODE(p[0], p[1]));
function ellipseNodes(c, rx, ry) {
  if (Math.abs(rx - ry) <= 1e-9 * Math.max(rx, ry)) return arcNodes(c, rx, 0, 2 * Math.PI).slice(0, 4).map((n, j, A) => { if (j === 0) { n.i = [0, -K4 * rx]; n.sm = true; } return n; }); // cercle : 4 vrais arcs de 90°
  const kx = K4 * rx, ky = K4 * ry;
  return [NODE(c[0] + rx, c[1], [0, -ky], [0, ky], true), NODE(c[0], c[1] + ry, [kx, 0], [-kx, 0], true), NODE(c[0] - rx, c[1], [0, ky], [0, -ky], true), NODE(c[0], c[1] - ry, [-kx, 0], [kx, 0], true)];
}
function arcNodes(C, r, a0, sweep) {
  const m = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9)), ph = sweep / m, hl = 4 / 3 * Math.tan(ph / 4) * r, out = [];
  for (let j = 0; j <= m; j++) { const a = a0 + ph * j, t = [-Math.sin(a), Math.cos(a)]; out.push(NODE(C[0] + r * Math.cos(a), C[1] + r * Math.sin(a), j > 0 ? [-t[0] * hl, -t[1] * hl] : null, j < m ? [t[0] * hl, t[1] * hl] : null, j > 0 && j < m)); if (j < m && r > 1e-9) out[j].b = Math.tan(ph / 4); } // vrais arcs (morceaux de 90° au plus)
  return out;
}
/* 1.592 : trou oblong (deux demi-cercles reliés par deux droites) : centre c, longueur hors tout w, largeur h (diamètre des arrondis), angle rot (radians) */
function slotNodes(c, w, h, rot) { const r = h / 2, d = Math.max(0, w / 2 - r), u = [Math.cos(rot), Math.sin(rot)], c1 = [c[0] - u[0] * d, c[1] - u[1] * d], c2 = [c[0] + u[0] * d, c[1] + u[1] * d];
  if (d <= 1e-9) return ellipseNodes(c, r, r);
  return [...arcNodes(c2, r, rot - Math.PI / 2, Math.PI), ...arcNodes(c1, r, rot + Math.PI / 2, Math.PI)]; }
const polyNodes = (c, r, n, rot) => Array.from({ length: n }, (_, i) => { const a = rot + 2 * Math.PI * i / n; return NODE(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)); });
const starNodes = (c, r1, r2, n, rot) => Array.from({ length: 2 * n }, (_, i) => { const a = rot + Math.PI * i / n, r = i % 2 ? r2 : r1; return NODE(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)); });
const rectNodes = (x0, y0, x1, y1) => [NODE(x0, y0), NODE(x1, y0), NODE(x1, y1), NODE(x0, y1)];
// rectangle à coins en rayon interne (arcs creusés, centrés sur les coins)
function rectInnerNodes(x0, y0, x1, y1, r) { r = Math.max(0, Math.min(r, (x1 - x0) / 2 - 1e-6, (y1 - y0) / 2 - 1e-6)); if (!(r > 0)) return rectNodes(x0, y0, x1, y1); const P = Math.PI, h = -P / 2;
  return [...arcNodes([x0, y0], r, P / 2, h), ...arcNodes([x1, y0], r, P, h), ...arcNodes([x1, y1], r, -P / 2, h), ...arcNodes([x0, y1], r, 0, h)].reduce((A, n) => { const l = A[A.length - 1]; if (l && Math.hypot(n.x - l.x, n.y - l.y) <= 1e-9) { l.o = n.o; if ('b' in n) l.b = n.b; else delete l.b; } else A.push(n); return A; }, []); } // nœud en double (rayon = demi-côté) : fusionné, en gardant l'arc qui en part
function circle3(a, b, c) {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); if (Math.abs(d) < 1e-9) return null;
  const A = a[0] * a[0] + a[1] * a[1], B = b[0] * b[0] + b[1] * b[1], Cc = c[0] * c[0] + c[1] * c[1];
  const C = [(A * (b[1] - c[1]) + B * (c[1] - a[1]) + Cc * (a[1] - b[1])) / d, (A * (c[0] - b[0]) + B * (a[0] - c[0]) + Cc * (b[0] - a[0])) / d];
  return { C, r: hyp(C, a) };
}
function arc3Nodes(a, b, c) { // arc de a à b passant par c
  const k = circle3(a, b, c); if (!k) return [NODE(a[0], a[1]), NODE(b[0], b[1])];
  const tw = 2 * Math.PI, md = x => ((x % tw) + tw) % tw;
  const a0 = Math.atan2(a[1] - k.C[1], a[0] - k.C[0]), a1 = Math.atan2(b[1] - k.C[1], b[0] - k.C[0]), ac = Math.atan2(c[1] - k.C[1], c[0] - k.C[0]);
  const s = md(a1 - a0), sc = md(ac - a0);
  return arcNodes(k.C, k.r, a0, sc < s ? s : s - tw);
}
function transformShape(s, f) {
  { const N = s.nodes.length, ns = nseg(s);
    for (let k = 0; k < N; k++) { const a = s.nodes[k]; if (!isArcB(a.b) || k >= ns) continue; const g = segOf(s, k); if (!g.arc) continue;
      const P0 = f(g.p0), P3 = f(g.p3), M = f(arcPt(g.arc, 0.5)), Q = f(arcPt(g.arc, 0.25)), nb = bOf3(P0, M, P3), A2 = nb != null ? arcOfB(P0, P3, nb) : null;
      a._b2 = A2 && Math.abs(Math.hypot(Q[0] - A2.x, Q[1] - A2.y) - A2.r) < 1e-6 * Math.max(1, A2.r) ? nb : null; } }
  for (const n of s.nodes) {
    const p = f([n.x, n.y]);
    if (n.i) { const q = f([n.x + n.i[0], n.y + n.i[1]]); n.i = [q[0] - p[0], q[1] - p[1]]; }
    if (n.o) { const q = f([n.x + n.o[0], n.y + n.o[1]]); n.o = [q[0] - p[0], q[1] - p[1]]; }
    n.x = p[0]; n.y = p[1];
    if ('_b2' in n) { if (n._b2 != null) n.b = n._b2; else delete n.b; delete n._b2; ARC_H.delete(n); }
  }
  return refresh(s);
}
const reverseNodes = ns => { const N = ns.length; return ns.slice().reverse().map((n, j) => { const c = cloneNode(n), t = c.i; c.i = c.o; c.o = t; delete c.b; const src = ns[((N - 2 - j) % N + N) % N]; if (isArcB(src.b)) c.b = -src.b; return c; }); }; // un arc parcouru à l'envers : bombé de signe opposé, porté par l'autre extrémité
/* 1.699 : inverser un vecteur fermé garde son point de départ (issue 117) : seul le sens change. Ouvert : départ et fin s'échangent. */
const reverseShapeNodes = s => { const r = reverseNodes(s.nodes); return s.closed && r.length > 1 ? r.slice(-1).concat(r.slice(0, -1)) : r; };
const segIsLine = (s, k) => { const n = s.nodes.length; return !s.nodes[((k % n) + n) % n].o && !s.nodes[(k + 1) % n].i; };
function cornerNodes(s, i, kind, val, frac) {
  const n = s.nodes.length, Pn = s.nodes[(i - 1 + n) % n], V = s.nodes[i], Qn = s.nodes[(i + 1) % n];
  const Vp = [V.x, V.y], a = [Pn.x - V.x, Pn.y - V.y], b = [Qn.x - V.x, Qn.y - V.y], la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
  if (la < 1e-9 || lb < 1e-9 || !(val > 0)) return [cloneNode(V)];
  const u1 = [a[0] / la, a[1] / la], u2 = [b[0] / lb, b[1] / lb];
  const th = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]))), lim = Math.min(la, lb) * frac;
  if (th > Math.PI * 0.97) return [cloneNode(V)];
  if (kind === 'chamfer') { const d = Math.min(val, lim); return [NODE(V.x + u1[0] * d, V.y + u1[1] * d), NODE(V.x + u2[0] * d, V.y + u2[1] * d)]; }
  let t = val / Math.tan(th / 2), r = val; if (t > lim) { t = lim; r = t * Math.tan(th / 2); }
  const T1 = [V.x + u1[0] * t, V.y + u1[1] * t], T2 = [V.x + u2[0] * t, V.y + u2[1] * t];
  const bis = nrm([u1[0] + u2[0], u1[1] + u2[1]]), dc = r / Math.sin(th / 2), C = [Vp[0] + bis[0] * dc, Vp[1] + bis[1] * dc];
  const a0 = Math.atan2(T1[1] - C[1], T1[0] - C[0]); let sw = Math.atan2(T2[1] - C[1], T2[0] - C[0]) - a0;
  while (sw > Math.PI) sw -= 2 * Math.PI; while (sw <= -Math.PI) sw += 2 * Math.PI;
  return arcNodes(C, r, a0, sw);
}
// ---------- congé / chanfrein sur n'importe quel coin (droite–courbe, courbe–courbe) ----------
function bezD(g, t) {
  if (g.line) return [g.p3[0] - g.p0[0], g.p3[1] - g.p0[1]];
  if (g.arc) { const A = g.arc, a = A.a0 + A.sw * t; return [-Math.sin(a) * A.r * A.sw, Math.cos(a) * A.r * A.sw]; }
  const u = 1 - t, f = (a, b, c, d) => 3 * (u * u * (b - a) + 2 * u * t * (c - b) + t * t * (d - c));
  return [f(g.p0[0], g.c1[0], g.c2[0], g.p3[0]), f(g.p0[1], g.c1[1], g.c2[1], g.p3[1])];
}
function cornerDirs(s, i) {
  const n = s.nodes.length, gA = segOf(s, (i - 1 + n) % n), gB = segOf(s, i);
  let a = bezD(gA, 1), b = bezD(gB, 0); a = [-a[0], -a[1]];
  if (Math.hypot(a[0], a[1]) < 1e-9) { const q = bez(gA, 0.999); a = [q[0] - gA.p3[0], q[1] - gA.p3[1]]; }
  if (Math.hypot(b[0], b[1]) < 1e-9) { const q = bez(gB, 0.001); b = [q[0] - gB.p0[0], q[1] - gB.p0[1]]; }
  return { gA, gB, u1: nrm(a), u2: nrm(b) };
}
function canCorner(s, i) {
  const n = s.nodes.length; if (n < (s.closed ? 2 : 3) || (!s.closed && (i === 0 || i === n - 1))) return false;
  const { u1, u2 } = cornerDirs(s, i); if (!isFinite(u1[0]) || !isFinite(u2[0])) return false;
  return Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]))) < Math.PI * 0.97;
}
// modifie la forme sur place ; renvoie false si le coin ne peut pas être traité (rayon trop grand…)
function applyCorner(s, i, kind, val, frac) {
  const n = s.nodes.length, ip = (i - 1 + n) % n, iq = (i + 1) % n;
  if (!(val > 0)) return false;
  if (segIsLine(s, ip) && segIsLine(s, i)) { const nn = cornerNodes(s, i, kind, val, frac); if (nn.length < 2) return false; s.nodes.splice(i, 1, ...nn); refresh(s); return true; }
  const { gA, gB, u1, u2 } = cornerDirs(s, i), V = [s.nodes[i].x, s.nodes[i].y];
  const tMinA = 1 - frac, tMaxB = frac; let tA, tB, C = null, r = val;
  if (kind === 'chamfer') {
    const at = (g, d, lo, hi, fromEnd) => { const dd = t => hyp(bez(g, t), V) - d; if (dd(fromEnd ? lo : hi) < 0) return null; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if ((dd(m) < 0) === fromEnd) hi = m; else lo = m; } return (lo + hi) / 2; };
    tA = at(gA, val, tMinA, 1, true); tB = at(gB, val, 0, tMaxB, false); if (tA == null || tB == null) return false;
  } else {
    const bis = nrm([u1[0] + u2[0], u1[1] + u2[1]]), N = 400;
    const side = (g, tRef) => { const d = bezD(g, tRef), nn = nrm([-d[1], d[0]]); return nn[0] * bis[0] + nn[1] * bis[1] >= 0 ? 1 : -1; };
    const sgA = side(gA, 1), sgB = side(gB, 0);
    const off = (g, t, sg) => { const p = bez(g, t), d = nrm(bezD(g, t)); return [p[0] - d[1] * sg * r, p[1] + d[0] * sg * r]; };
    const OA = [], OB = []; for (let k = 0; k <= N; k++) { const ta = 1 - (1 - tMinA) * k / N, tb = tMaxB * k / N; OA.push([ta, off(gA, ta, sgA)]); OB.push([tb, off(gB, tb, sgB)]); }
    let best = Infinity;
    for (let a = 0; a < N; a++) { const p1 = OA[a][1], p2 = OA[a + 1][1];
      for (let b = 0; b < N; b++) { if (a + b > best) break; const q1 = OB[b][1], q2 = OB[b + 1][1], rx = p2[0] - p1[0], ry = p2[1] - p1[1], sx_ = q2[0] - q1[0], sy_ = q2[1] - q1[1], den = rx * sy_ - ry * sx_; if (Math.abs(den) < 1e-14) continue;
        const qx = q1[0] - p1[0], qy = q1[1] - p1[1], u = (qx * sy_ - qy * sx_) / den, v = (qx * ry - qy * rx) / den;
        if (u < 0 || u > 1 || v < 0 || v > 1) continue; if (a + b < best) { best = a + b; C = [p1[0] + u * rx, p1[1] + u * ry]; tA = OA[a][0] + (OA[a + 1][0] - OA[a][0]) * u; tB = OB[b][0] + (OB[b + 1][0] - OB[b][0]) * v; } } }
    if (!C) return false;
  }
  const P = s.nodes[ip], Q = s.nodes[iq];
  const pa = splitSeg(gA, tA)[0], pb = splitSeg(gB, tB)[1], TA = pa.p3, TB = pb.p0;
  if (!pa.line) P.o = [pa.c1[0] - P.x, pa.c1[1] - P.y];
  if (!pb.line) Q.i = [pb.c2[0] - Q.x, pb.c2[1] - Q.y];
  if (pa.arc) { P.b = pa.b; ARC_H.delete(P); } else delete P.b;
  const nA = NODE(TA[0], TA[1], pa.line ? null : [pa.c2[0] - TA[0], pa.c2[1] - TA[1]]), nB = NODE(TB[0], TB[1], null, pb.line ? null : [pb.c1[0] - TB[0], pb.c1[1] - TB[1]]);
  if (pb.arc) nB.b = pb.b;
  let mid = [nA, nB];
  if (kind !== 'chamfer') {
    const a0 = Math.atan2(TA[1] - C[1], TA[0] - C[0]); let sw = Math.atan2(TB[1] - C[1], TB[0] - C[0]) - a0;
    while (sw > Math.PI) sw -= 2 * Math.PI; while (sw <= -Math.PI) sw += 2 * Math.PI;
    mid = arcNodes(C, r, a0, sw); mid[0].i = nA.i; mid[mid.length - 1].o = nB.o; if ('b' in nB) mid[mid.length - 1].b = nB.b;
  }
  s.nodes.splice(i, 1, ...mid); refresh(s); return true;
}
// dogbone / T-bone dessinés : un arc du diamètre de la fraise qui passe par le coin vif (entre deux segments droits)
function dogNodes(s, i, kind, D) {
  const n = s.nodes.length, Pn = s.nodes[(i - 1 + n) % n], V = s.nodes[i], Qn = s.nodes[(i + 1) % n], r = D / 2 + 0.05; // +0,05 mm : la fraise passe sans forcer
  const Vp = [V.x, V.y], a = [Pn.x - V.x, Pn.y - V.y], b = [Qn.x - V.x, Qn.y - V.y], la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
  if (la < 1e-9 || lb < 1e-9 || !(r > 0)) return null;
  const u1 = [a[0] / la, a[1] / la], u2 = [b[0] / lb, b[1] / lb], cs = Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])), phi = Math.acos(cs);
  if (phi > Math.PI * 0.97 || phi < 0.02) return null;
  const ang = q => Math.atan2(q[1] - C[1], q[0] - C[0]), m2 = x => ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); let C;
  if (kind === 'tbone') {
    const longFirst = la >= lb, ul = longFirst ? u1 : u2, uo = longFirst ? u2 : u1, lo = longFirst ? lb : la;
    const nIn = nrm([uo[0] - ul[0] * cs, uo[1] - ul[1] * cs]); C = [Vp[0] + nIn[0] * r, Vp[1] + nIn[1] * r];
    const t = 2 * r * (uo[0] * nIn[0] + uo[1] * nIn[1]); if (!(t > 1e-6) || t >= lo - 1e-6) return null;
    const Bp = [Vp[0] + uo[0] * t, Vp[1] + uo[1] * t], nS = nrm([ul[0] - uo[0] * cs, ul[1] - uo[1] * cs]);
    const S0 = longFirst ? Vp : Bp, S1 = longFirst ? Bp : Vp, a0 = ang(S0), s1 = m2(ang(S1) - a0);
    const mid = sw => { const am = a0 + sw / 2; return [C[0] + r * Math.cos(am), C[1] + r * Math.sin(am)]; };
    let sw = s1; const M = mid(sw); if ((M[0] - Vp[0]) * nS[0] + (M[1] - Vp[1]) * nS[1] > 0) sw = s1 - 2 * Math.PI;
    const arc = arcNodes(C, r, a0, sw); return arc;
  }
  const bis = nrm([u1[0] + u2[0], u1[1] + u2[1]]); C = [Vp[0] + bis[0] * r, Vp[1] + bis[1] * r];
  const c = 2 * r * Math.cos(phi / 2); if (c >= la - 1e-6 || c >= lb - 1e-6) return null;
  const A = [Vp[0] + u1[0] * c, Vp[1] + u1[1] * c], B = [Vp[0] + u2[0] * c, Vp[1] + u2[1] * c], a0 = ang(A), s1 = m2(ang(B) - a0), pv = m2(ang(Vp) - a0);
  return arcNodes(C, r, a0, pv < s1 ? s1 : s1 - 2 * Math.PI);
}
function applyDog(s, i, kind, D) {
  const n = s.nodes.length; if (!canCorner(s, i) || !segIsLine(s, (i - 1 + n) % n) || !segIsLine(s, i)) return false;
  const nn = dogNodes(s, i, kind, D); if (!nn || nn.length < 2) return false; s.nodes.splice(i, 1, ...nn); refresh(s); return true;
}
function cornerAllNodes(s, kind, val) {
  const idx = s.nodes.map((_, i) => i).filter(i => canCorner(s, i)); if (!idx.length) return 0;
  // limite de chaque coin calculée sur la forme d'origine (sinon les coins traités en dernier voient des côtés déjà raccourcis et sortent plus petits)
  const N = s.nodes.length, vals = new Map(), hz = v => !v || Math.hypot(v[0], v[1]) < 1e-9;
  for (const i of idx) { const P = s.nodes[(i - 1 + N) % N], V = s.nodes[i], Q = s.nodes[(i + 1) % N]; if (!hz(P.o) || !hz(V.i) || !hz(V.o) || !hz(Q.i)) continue;
    const a = [P.x - V.x, P.y - V.y], c = [Q.x - V.x, Q.y - V.y], la = Math.hypot(a[0], a[1]), lb = Math.hypot(c[0], c[1]); if (la < 1e-9 || lb < 1e-9) continue;
    const th = Math.acos(Math.max(-1, Math.min(1, (a[0] * c[0] + a[1] * c[1]) / (la * lb)))), lim = Math.min(la, lb) * 0.5; if (th > Math.PI * 0.97 || th < 1e-6) continue;
    vals.set(i, kind === 'chamfer' ? Math.min(val, lim) : (val / Math.tan(th / 2) > lim ? lim * Math.tan(th / 2) : val)); }
  let n = 0; for (const i of idx.sort((a, b) => b - a)) { const v = vals.has(i) ? vals.get(i) : val; if (applyCorner(s, i, kind, v, vals.has(i) ? 0.9999 : 0.5) || applyCorner(s, i, kind, v, 0.999)) n++; }
  return n;
}
// extrait le tronçon de u0 à u1 (u peut dépasser nseg sur une forme fermée : on boucle)
function extractNodes(s, u0, u1) {
  const ns = nseg(s), out = [], br = [u0];
  for (let k = Math.floor(u0 + 1e-9) + 1; k < u1 - 1e-9; k++) br.push(k);
  br.push(u1);
  for (let j = 0; j < br.length - 1; j++) {
    const ua = br[j], ub = br[j + 1]; if (ub - ua < 1e-9) continue;
    const k = Math.floor(ua + 1e-9), g = subSeg(segOf(s, ((k % ns) + ns) % ns), Math.max(0, ua - k), Math.min(1, ub - k));
    if (!out.length) out.push(NODE(g.p0[0], g.p0[1]));
    const last = out[out.length - 1];
    if (g.line) out.push(NODE(g.p3[0], g.p3[1]));
    else { last.o = [g.c1[0] - g.p0[0], g.c1[1] - g.p0[1]]; if (g.arc) last.b = g.b; out.push(NODE(g.p3[0], g.p3[1], [g.c2[0] - g.p3[0], g.c2[1] - g.p3[1]], null)); }
  }
  return out;
}
function insertNode(s, u) {
  const ns = nseg(s), k = Math.min(ns - 1, Math.floor(u)), t = u - k; if (t < 1e-3 || t > 1 - 1e-3) return -1;
  const n = s.nodes.length, a = s.nodes[k], b = s.nodes[(k + 1) % n], g = segOf(s, k), [L, R] = splitSeg(g, t), F = L.p3;
  let nn;
  if (g.line) nn = NODE(F[0], F[1]);
  else { a.o = [L.c1[0] - L.p0[0], L.c1[1] - L.p0[1]]; nn = NODE(F[0], F[1], [L.c2[0] - F[0], L.c2[1] - F[1]], [R.c1[0] - F[0], R.c1[1] - F[1]], true); b.i = [R.c2[0] - R.p3[0], R.c2[1] - R.p3[1]]; if (g.arc) { a.b = L.b; nn.b = R.b; ARC_H.delete(a); } }
  s.nodes.splice(k + 1, 0, nn); refresh(s); return k + 1;
}
// position paramétrique la plus proche d'un point
function paramAt(s, p) {
  const P = s.pts, U = s.map, n = P.length, ns = nseg(s), m = s.closed ? n : n - 1; let best = Infinity, bu = 0;
  for (let i = 0; i < m; i++) {
    const a = P[i], b = P[(i + 1) % n], ua = U[i], ub = i + 1 < n ? U[i + 1] : ns;
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); if (d < best) { best = d; bu = ua + (ub - ua) * t; }
  }
  return { u: bu, d: best };
}
function segInt(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) ? null : t;
}
/* 1.606 : recouvrement de deux segments sur la même droite (à 0,005 mm près) : paramètres (sur a-b) du début et de la fin du recouvrement, ou null */
function segOverlap(a, b, c, d) { const r = [b[0] - a[0], b[1] - a[1]], L2 = r[0] * r[0] + r[1] * r[1]; if (L2 < 1e-18) return null; const L = Math.sqrt(L2), tol = 0.005, dist = p => Math.abs((p[0] - a[0]) * r[1] - (p[1] - a[1]) * r[0]) / L; if (dist(c) > tol || dist(d) > tol) return null;
  const tc = ((c[0] - a[0]) * r[0] + (c[1] - a[1]) * r[1]) / L2, td = ((d[0] - a[0]) * r[0] + (d[1] - a[1]) * r[1]) / L2, t0 = Math.max(0, Math.min(tc, td)), t1 = Math.min(1, Math.max(tc, td)); if (t1 < t0 - 1e-9) return null; return t1 - t0 < 1e-9 ? [t0] : [t0, t1]; } /* bout contre bout : un point de contact */
const bbOf = pts => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return { x0, y0, x1, y1 }; };
function intersParams(s, others) {
  const P = s.pts, U = s.map, n = P.length, ns = nseg(s), m = s.closed ? n : n - 1, res = [], bs = bbOf(P);
  for (const o of others) {
    const Q = o.pts, mq = o.closed ? Q.length : Q.length - 1, bo = bbOf(Q);
    const e = 0.006; if (bo.x0 > bs.x1 + e || bo.x1 < bs.x0 - e || bo.y0 > bs.y1 + e || bo.y1 < bs.y0 - e) continue; /* 1.607 : marge de la tolérance des traits superposés (un trait à 0,0015 mm de l'autre était écarté d'office) */
    for (let i = 0; i < m; i++) {
      const a = P[i], b = P[(i + 1) % n], sx0 = Math.min(a[0], b[0]), sx1 = Math.max(a[0], b[0]), sy0 = Math.min(a[1], b[1]), sy1 = Math.max(a[1], b[1]);
      if (sx0 > bo.x1 + e || sx1 < bo.x0 - e || sy0 > bo.y1 + e || sy1 < bo.y0 - e) continue;
      for (let j = 0; j < mq; j++) {
        const c = Q[j], d = Q[(j + 1) % Q.length];
        if (Math.max(c[0], d[0]) < sx0 - e || Math.min(c[0], d[0]) > sx1 + e || Math.max(c[1], d[1]) < sy0 - e || Math.min(c[1], d[1]) > sy1 + e) continue;
        const t = segInt(a, b, c, d), Ui = U[i], Un = (i + 1 < n ? U[i + 1] : ns); if (t !== null) res.push(Ui + (Un - Ui) * t);
        else { const ov = segOverlap(a, b, c, d); if (ov) for (const tt of ov) res.push(Ui + (Un - Ui) * tt); } /* 1.606 : traits superposés (même droite) : coupure aux deux bouts du recouvrement */
      }
    }
  }
  res.sort((x, y) => x - y); const out = []; for (const x of res) if (!out.length || x - out[out.length - 1] > 1e-6) out.push(x);
  return out;
}
// ajuster : renvoie la liste des morceaux (listes de nœuds ouvertes) qui restent, ou null si rien à couper
function trimPieces(s, others, p) {
  const xs = intersParams(s, others), { u } = paramAt(s, p), ns = nseg(s);
  if (!xs.length) return [];
  if (!s.closed) {
    const a = xs.filter(x => x < u - 1e-9).pop(), b = xs.find(x => x > u + 1e-9), parts = [];
    if (a !== undefined && a > 1e-6) parts.push(extractNodes(s, 0, a));
    if (b !== undefined && b < ns - 1e-6) parts.push(extractNodes(s, b, ns));
    return parts;
  }
  if (xs.length < 2) return null;
  let a = xs.filter(x => x < u).pop(), b = xs.find(x => x > u);
  if (a === undefined) a = xs[xs.length - 1] - ns; if (b === undefined) b = xs[0] + ns;
  return [extractNodes(s, b, a + ns)];
}
function cutPieces(s, u) { const ns = nseg(s); if (s.closed) return [extractNodes(s, u, u + ns)]; if (u < 1e-6 || u > ns - 1e-6) return null; return [extractNodes(s, 0, u), extractNodes(s, u, ns)]; }
// joindre des vecteurs ouverts (chaînage glouton par extrémités)
// liaison lisse entre la fin d'un tracé (e, précédé de pe) et le début d'un autre (b, suivi de nb)
function bridgeNodes(e, pe, b, nb) {
  const d = Math.hypot(b.x - e.x, b.y - e.y); if (d < 1e-9) return; const L = d / 3, nr = v => { const l = Math.hypot(v[0], v[1]); return l > 1e-12 ? [v[0] / l, v[1] / l] : null; };
  const de = (e.i && nr([-e.i[0], -e.i[1]])) || (pe && nr([e.x - pe.x, e.y - pe.y])) || nr([b.x - e.x, b.y - e.y]);
  const db = (b.o && nr(b.o)) || (nb && nr([nb.x - b.x, nb.y - b.y])) || nr([b.x - e.x, b.y - e.y]);
  e.o = [de[0] * L, de[1] * L]; b.i = [-db[0] * L, -db[1] * L];
}
function joinNodes(list, tol, mode) {
  let chain = list[0].map(cloneNode); const rem = list.slice(1).map(l => l.map(cloneNode));
  const P = n => [n.x, n.y], curve = mode === 'curve';
  const attach = (front, add) => {
    if (front) { const a = add[add.length - 1], c = chain[0]; if (hyp(P(a), P(c)) < tol) { c.i = a.i; add = add.slice(0, -1); } else if (curve) bridgeNodes(a, add[add.length - 2], c, chain[1]); chain = add.concat(chain); }
    else { const c = chain[chain.length - 1], a = add[0]; if (hyp(P(a), P(c)) < tol) { c.o = a.o; if ('b' in a) c.b = a.b; else delete c.b; add = add.slice(1); } else if (curve) bridgeNodes(c, chain[chain.length - 2], a, add[1]); chain = chain.concat(add); }
  };
  while (rem.length) {
    let best = null;
    rem.forEach((r, i) => {
      const e = P(chain[chain.length - 1]), s0 = P(chain[0]), rs = P(r[0]), re = P(r[r.length - 1]);
      [[hyp(e, rs), i, false, false], [hyp(e, re), i, false, true], [hyp(s0, re), i, true, false], [hyp(s0, rs), i, true, true]].forEach(c => { if (!best || c[0] < best[0]) best = c; });
    });
    const r = rem.splice(best[1], 1)[0]; attach(best[2], best[3] ? reverseNodes(r) : r);
  }
  let closed = false;
  if (chain.length > 2 && hyp(P(chain[0]), P(chain[chain.length - 1])) < tol) { chain[0].i = chain[chain.length - 1].i; chain.pop(); closed = true; }
  return { nodes: chain, closed };
}
/*NODES-END*/

