// COPO — géométrie de base, Clipper, constructeur de mouvements
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ---------- géométrie de base ----------
const SC = 1000; // mm -> unités entières Clipper (1 µm)
const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const nrm = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
function area(p) { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[i], r = p[(i + 1) % n]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }
function centroid(p) { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; }
function pip(pt, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
// test point-dans-boucles rapide pour de nombreux points : arêtes rangées par bandes horizontales
function pipIndex(loops) { let y0 = Infinity, y1 = -Infinity, ne = 0; for (const l of loops) { ne += l.length; for (const q of l) { if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; } }
  const nb = Math.max(16, Math.min(4096, Math.round(Math.sqrt(ne) * 2))), bh = Math.max(1e-9, (y1 - y0) / nb), B = Array.from({ length: nb }, () => []);
  for (const l of loops) for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i], b = l[j], lo = Math.max(0, Math.floor((Math.min(a[1], b[1]) - y0) / bh)), hi = Math.min(nb - 1, Math.floor((Math.max(a[1], b[1]) - y0) / bh)); for (let k = lo; k <= hi; k++) B[k].push(a[0], a[1], b[0], b[1]); }
  return (x, y) => { if (y < y0 || y > y1) return false; const E = B[Math.min(nb - 1, Math.floor((y - y0) / bh))]; let c = false; for (let i = 0; i < E.length; i += 4) { const ay = E[i + 1], by = E[i + 3]; if ((ay > y) !== (by > y) && x < (E[i + 2] - E[i]) * (y - ay) / (by - ay) + E[i]) c = !c; } return c; }; }
function pipSet(pt, loops) { let c = false; for (const l of loops) if (pip(pt, l)) c = !c; return c; }
function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1]; const L = dx * dx + dy * dy; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
function dedupe(pts, closed) { const o = []; for (const p of pts) { if (!o.length || hyp(o[o.length - 1], p) > 1e-4) o.push(p); } if (closed && o.length > 2 && hyp(o[0], o[o.length - 1]) < 1e-4) o.pop(); return o; }
function arcPts(C, r, a0, a1) { let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; const n = Math.max(2, Math.ceil(Math.abs(d) / (Math.PI / 36))); const o = []; for (let i = 1; i <= n; i++) { const a = a0 + d * i / n; o.push([C[0] + r * Math.cos(a), C[1] + r * Math.sin(a)]); } return o; }

// ---------- Clipper ----------
const toCP = pts => pts.map(p => ({ X: Math.round(p[0] * SC), Y: Math.round(p[1] * SC) }));
const fromCP = path => path.map(q => [q.X / SC, q.Y / SC]);
function cUnion(paths) { const c = new ClipperLib.Clipper(); c.AddPaths(paths, ClipperLib.PolyType.ptSubject, true); const s = []; c.Execute(ClipperLib.ClipType.ctUnion, s, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftEvenOdd); return s; }
function cOffsetJ(paths, d, sharp, endType) { if (!paths.length) return []; const co = new ClipperLib.ClipperOffset(4, 0.01 * SC); co.AddPaths(paths, sharp ? ClipperLib.JoinType.jtMiter : ClipperLib.JoinType.jtRound, endType || ClipperLib.EndType.etClosedPolygon); const s = []; co.Execute(s, d * SC); return s; }
function cOffset(paths, d) { if (!paths.length) return []; const co = new ClipperLib.ClipperOffset(2, 0.01 * SC); co.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon); const s = []; co.Execute(s, d * SC); return s; }
const loopsOf = cp => cp.map(fromCP).filter(l => l.length > 2 && Math.abs(area(l)) > 1e-4);
function baseLoops(shapes) { const cl = shapes.filter(s => s.closed && s.pts.length > 2); if (!cl.length) return []; return loopsOf(cUnion(cl.map(s => toCP(s.pts)))); }
function offLoops(loops, d) { return loopsOf(cOffset(loops.map(toCP), d)); }
function comps(loops) {
  const outers = loops.filter(l => area(l) > 0).map(l => ({ outer: l, holes: [], a: area(l) }));
  for (const h of loops.filter(l => area(l) < 0)) { let best = null; for (const o of outers) if (pip(h[0], o.outer) && (!best || o.a < best.a)) best = o; if (best) best.holes.push(h); }
  return outers;
}

// ---------- constructeur de mouvements ----------
class MB {
  constructor(M) { this.M = M; this.m = []; this.x = null; this.y = null; this.z = M.safeZ; }
  same(x, y, z) { return this.x !== null && Math.abs(x - this.x) < 1e-6 && Math.abs(y - this.y) < 1e-6 && Math.abs(z - this.z) < 1e-6; }
  g0(x, y, z) { if (this.same(x, y, z)) return; this.m.push({ g: 0, x, y, z }); this.x = x; this.y = y; this.z = z; }
  g1(x, y, z, f) { if (this.same(x, y, z)) return; this.m.push({ g: 1, x, y, z, f }); this.x = x; this.y = y; this.z = z; }
  g1e(x, y, z, f) { if (this.same(x, y, z)) return; this.m.push({ g: 1, x, y, z, f, e: 1 }); this.x = x; this.y = y; this.z = z; } // descente en rampe ou en hélice
  up(h) { if (this.x !== null && this.z < h - 1e-9) this.g0(this.x, this.y, h); }
  approach(x, y, zTop, plunge) {
    if (this.x === null) { this.m.push({ g: 0, x, y, z: this.z }); this.x = x; this.y = y; }
    else { this.up(this.lift ? this.lift(this.x, this.y, x, y) : this.M.clearZ); this.g0(x, y, this.z); } // lift : hauteur de retrait dans une zone déjà vidée (même poche, même trou)
    const zz = zTop + 0.5; if (zz < this.z) this.g0(x, y, zz);
    this.g1(x, y, zTop, plunge);
  }
}
/* 1.684 : rapides seulement au-dessus du brut (réglage machine, coché par défaut, comme Fusion, Aspire, ArtCAM) : sous la hauteur d'avance (Z de dégagement au-dessus du
   dessus du brut), tout déplacement se fait en G1 : descentes à la vitesse de plongée, déplacements à la vitesse d'avance. Les montées droites restent rapides.
   Avant, COPO allait en rapide juste au-dessus de ce qu'il croyait déjà vidé (1 mm au-dessus du fond d'une poche, 0,5 mm au-dessus de l'attaque) : une erreur sur la matière restante
   faisait passer un rapide dans le bois. Les cycles de perçage (débourrage) ne changent pas. */
function rapZ(M) { return Math.max(0.5, Math.min(+M.clearZ || 2, +M.safeZ || 5)); }
function rapSafe(mv, M, tool) { if (!M || M.rapAbove === false || !mv || !mv.length) return mv;
  const zF = rapZ(M), fF = +(tool && tool.feed) || 600, fP = +(tool && tool.plunge) || fF / 3, out = []; let p = null;
  for (const m of mv) { if (m.x === undefined || m.g !== 0 || m.cy || !p) { out.push(m); if (m.x !== undefined) p = m; continue; }
    const flat = Math.hypot(m.x - p.x, m.y - p.y) < 1e-6;
    if ((flat && m.z >= p.z - 1e-9) || Math.min(p.z, m.z) >= zF - 1e-9) { out.push(m); p = m; continue; }
    if (flat) { if (p.z > zF) out.push({ g: 0, x: m.x, y: m.y, z: zF }); out.push({ g: 1, x: m.x, y: m.y, z: m.z, f: fP }); p = m; continue; }
    const at = t => ({ x: p.x + (m.x - p.x) * t, y: p.y + (m.y - p.y) * t, z: p.z + (m.z - p.z) * t });
    if (p.z > zF) { const t = (p.z - zF) / (p.z - m.z), q = at(t); out.push({ g: 0, ...q }); out.push({ g: 1, x: m.x, y: m.y, z: m.z, f: fF }); }
    else if (m.z > zF) { const t = (zF - p.z) / (m.z - p.z), q = at(t); out.push({ g: 1, ...q, f: fF }); out.push(m); }
    else out.push({ g: 1, x: m.x, y: m.y, z: m.z, f: fF });
    p = m; }
  return out; }
function depthLevels(depth, pass) { const n = Math.max(1, Math.ceil(depth / pass - 1e-9)); return Array.from({ length: n }, (_, i) => -depth * (i + 1) / n); }
/* 1.612 (issue 26) : dernière passe en profondeur séparée : les passes d'ébauche s'arrêtent à (profondeur − épaisseur), puis une passe fine finit le fond */
function zFinOf(p) { const t = +(p && p.zFinT) || 0; return p && p.zFin && t > 0 ? { t, pct: Math.max(5, Math.min(400, +p.zFinF > 0 ? +p.zFinF : 100)) } : null; } /* 1.724 (issue 124) : jusqu'à 400 % (passe de finition très fine, plus rapide) */
function depthLevelsP(depth, pass, p) { const Z = zFinOf(p); if (!Z || !(depth > Z.t + 1e-6)) return depthLevels(depth, pass); return [...depthLevels(depth - Z.t, pass), -depth]; }
function zFinFeed(moves, levels, p, M) { const Z = zFinOf(p); if (!Z || Math.abs(Z.pct - 100) < 1e-9 || levels.length < 2) return moves; const thr = levels[levels.length - 2] - 1e-6, up = Z.pct > 100, mx = M && +M.maxFeed > 0 ? +M.maxFeed : Infinity; let pz = null;
  for (const m of moves) { const z = typeof m.z === 'number' ? m.z : pz; if (m.g === 1 && z < thr && m.f > 0 && (!up || (pz !== null && Math.abs(z - pz) < 1e-6))) m.f = Math.max(1, Math.round(up ? Math.min(mx, Math.max(m.f, m.f * Z.pct / 100)) : m.f * Z.pct / 100)); pz = z; } /* plus vite : seulement les mouvements à plat (pas les descentes ni les rampes), sans dépasser l'avance max de la machine */
  return moves; }
function nearestIdx(pts, x, y) { let bi = 0, bd = Infinity; pts.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; }
function cumLen(P) { const c = [0]; for (let i = 1; i < P.length; i++) c.push(c[i - 1] + hyp(P[i - 1], P[i])); return c; }
function ptAtLoop(P, c, s) { const per = c[c.length - 1]; s = ((s % per) + per) % per; let i = 1; while (i < c.length - 1 && c[i] < s) i++; const seg = (c[i] - c[i - 1]) || 1, t = (s - c[i - 1]) / seg; return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; }
function walkLoop(P, c, s0, s1) { const per = c[c.length - 1], o = []; for (let k = Math.floor(s0 / per); k <= Math.floor(s1 / per); k++) for (let i = 1; i < c.length; i++) { const s = k * per + c[i]; if (s > s0 + 1e-9 && s < s1 - 1e-9) o.push([P[i][0], P[i][1], s]); } const e = ptAtLoop(P, c, s1); o.push([e[0], e[1], s1]); return o; }
function ptAtOpen(P, c, s) { s = Math.max(0, Math.min(c[c.length - 1], s)); let i = 1; while (i < c.length - 1 && c[i] < s) i++; const seg = (c[i] - c[i - 1]) || 1, t = (s - c[i - 1]) / seg; return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; }
function walkOpen(P, c, s0, s1) { const o = []; for (let i = 0; i < c.length; i++) if (c[i] > s0 + 1e-9 && c[i] < s1 - 1e-9) o.push([P[i][0], P[i][1], c[i]]); const e = ptAtOpen(P, c, s1); o.push([e[0], e[1], s1]); return o; }

// Contour fermé à une profondeur, avec entrée plongée / rampe / arc
// entrée en hélice : descend en spirale autour d'un centre où le cercle tient dans la zone autorisée
const DIRS8 = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
function circleIn(C, r, region) { for (let k = 1; k < 24; k++) { const a = 2 * Math.PI * k / 24; if (!pipSet([C[0] + r * Math.cos(a), C[1] + r * Math.sin(a)], region)) return false; } return true; }
function helixEntry(mb, P0, z, o, region, pref) {
  if (!region) return false;
  const z0 = mb.z, drop = z0 - z; if (drop <= 1e-9) return true;
  let r = Math.max(0.1, o.helixR || o.arcR || 2); const dirs = pref ? [pref, ...DIRS8] : DIRS8;
  for (let tr = 0; tr < 7; tr++, r *= 0.7) for (const d of dirs) {
    const C = [P0[0] + d[0] * r, P0[1] + d[1] * r]; if (!circleIn(C, r, region)) continue;
    const sg = o.side >= 0 ? 1 : -1, a0 = Math.atan2(P0[1] - C[1], P0[0] - C[0]), pitch = o.helixPitch > 0 ? o.helixPitch : Math.max(0.05, 2 * Math.PI * r * Math.tan(rampAng() * Math.PI / 180)), turns = Math.max(1, Math.ceil(drop / pitch)), n = turns * 24;
    for (let i = 1; i <= n; i++) { const a = a0 + sg * 2 * Math.PI * i / 24; mb.g1e(C[0] + r * Math.cos(a), C[1] + r * Math.sin(a), z0 - drop * i / n, o.rf || o.feed); }
    for (let i = 1; i <= 24; i++) { const a = a0 + sg * 2 * Math.PI * i / 24; mb.g1(C[0] + r * Math.cos(a), C[1] + r * Math.sin(a), z, o.feed); }
    mb.g1(P0[0], P0[1], z, o.feed); return true;
  }
  return false;
}
function emitLoop(mb, loop, zTop, z, o, cont) {
  if (loop.length < 2) return;
  // après une sortie en arc, la passe suivante repart du même point d'entrée (sinon le départ glisse d'un rayon à chaque passe)
  const ref = mb.leadP0 && mb.x !== null && hyp(mb.leadP0, [mb.x, mb.y]) < (o.arcR || 0) * 2.5 + 1e-6 ? mb.leadP0 : null; mb.leadP0 = null;
  const idx = o.fixStart ? 0 : mb.x === null ? 0 : ref ? nearestIdx(loop, ref[0], ref[1]) : nearestIdx(loop, mb.x, mb.y); // 1.643 : départ imposé (point de départ du vecteur)
  const P = loop.slice(idx).concat(loop.slice(0, idx)); P.push(P[0]);
  const c = cumLen(P), per = c[c.length - 1]; if (per < 1e-6) return;
  const zStart = cont ? mb.z : zTop;
  let entry = zStart > z + 1e-9 ? o.entry : 'none';
  if (entry === 'helix') {
    if (cont) mb.g1(P[0][0], P[0][1], mb.z, o.feed); else mb.approach(P[0][0], P[0][1], zTop, o.plunge);
    let j = 1; while (j < P.length - 1 && hyp(P[j], P[0]) < 1e-6) j++;
    const t = nrm(sub(P[j], P[0]));
    if (!helixEntry(mb, P[0], z, o, o.region, [-t[1] * o.side, t[0] * o.side])) {
      const z0 = mb.z, L = Math.min(Math.max(o.rampLen, 10), per / 2);
      for (const q of walkLoop(P, c, 0, L)) mb.g1e(q[0], q[1], z0 + (z - z0) * Math.min(q[2] / L, 1), o.rf || o.feed);
      const back = walkLoop(P, c, 0, L).map(q => [q[0], q[1]]).reverse().slice(1); back.push(P[0]);
      for (const q of back) mb.g1(q[0], q[1], z, o.feed);
    }
    for (let i = 1; i < P.length; i++) mb.g1(P[i][0], P[i][1], z, o.feed);
    return;
  }
  if (entry === 'arc' || entry === 'arcramp') {
    let j = 1; while (j < P.length - 1 && hyp(P[j], P[0]) < 1e-6) j++;
    const t = nrm(sub(P[j], P[0])), nv = [-t[1] * o.side, t[0] * o.side], r = o.arcR;
    const C = [P[0][0] + nv[0] * r, P[0][1] + nv[1] * r], A = [C[0] - t[0] * r, C[1] - t[1] * r];
    if (cont) mb.g1(A[0], A[1], mb.z, o.feed); else mb.approach(A[0], A[1], zTop, o.plunge);
    const z0 = mb.z, arc = arcPts(C, r, Math.atan2(-t[1], -t[0]), Math.atan2(-nv[1], -nv[0]));
    if (entry === 'arc') { mb.g1(A[0], A[1], z, o.plunge); for (const p of arc) mb.g1(p[0], p[1], z, o.feed); }
    else arc.forEach((p, i) => mb.g1e(p[0], p[1], z0 + (z - z0) * (i + 1) / arc.length, o.rf || o.feed));
    for (let i = 1; i < P.length; i++) mb.g1(P[i][0], P[i][1], z, o.feed);
    for (const p of arcPts(C, r, Math.atan2(-nv[1], -nv[0]), Math.atan2(t[1], t[0]))) mb.g1(p[0], p[1], z, o.feed);
    mb.leadP0 = [P[0][0], P[0][1]];
    return;
  }
  if (cont) mb.g1(P[0][0], P[0][1], mb.z, o.feed); else mb.approach(P[0][0], P[0][1], zTop, o.plunge);
  if (entry === 'rampzz' && o.rampLen > 0.01) {
    // aller en descendant sur L (bridé à la moitié du contour), retour au point de départ à pleine profondeur, puis tour complet
    const z0 = mb.z, L = Math.min(o.rampLen, per / 2);
    for (const q of walkLoop(P, c, 0, L)) mb.g1e(q[0], q[1], z0 + (z - z0) * Math.min(q[2] / L, 1), o.rf || o.feed);
    const back = walkLoop(P, c, 0, L).map(q => [q[0], q[1]]).reverse().slice(1); back.push(P[0]);
    for (const q of back) mb.g1(q[0], q[1], z, o.feed);
    for (let i = 1; i < P.length; i++) mb.g1(P[i][0], P[i][1], z, o.feed);
    return;
  }
  if (entry === 'ramp' && o.rampLen > 0.01) {
    const z0 = mb.z, L = o.rampLen;
    for (const q of walkLoop(P, c, 0, L)) mb.g1e(q[0], q[1], z0 + (z - z0) * Math.min(q[2] / L, 1), o.rf || o.feed);
    for (const q of walkLoop(P, c, L, L + per)) mb.g1(q[0], q[1], z, o.feed);
    return;
  }
  mb.g1(P[0][0], P[0][1], z, o.plunge);
  for (let i = 1; i < P.length; i++) mb.g1(P[i][0], P[i][1], z, o.feed);
}
// Ligne ouverte : aller-retour à chaque profondeur, ou toujours dans le même sens (oneWay) pour respecter avalant/opposition
function emitOpen(mb, path, levels, o, oneWay, ref) {
  let fwd = true; const useArc = oneWay && ref && (o.entry === 'arc' || o.entry === 'arcramp') && o.arcR > 0.01, ramp = !useArc && (o.entry === 'ramp' || o.entry === 'rampzz' || o.entry === 'arcramp') && o.rampLen > 0.01;
  // entrée / sortie en arc tangent, côté matière enlevée (opposé à la ligne d'origine)
  const arcEnds = P => { const R = o.arcR, n = P.length, d0 = nrm(sub(P[1], P[0])), dn = nrm(sub(P[n - 1], P[n - 2])), side = (q, d) => { let best = null, bd = Infinity; for (const r of ref) { const dd = hyp(r, q); if (dd < bd) { bd = dd; best = r; } } const c = d[0] * (best[1] - q[1]) - d[1] * (best[0] - q[0]); return c > 0 ? [d[1], -d[0]] : [-d[1], d[0]]; };
    const w0 = side(P[0], d0), wn = side(P[n - 1], dn), C0 = [P[0][0] + w0[0] * R, P[0][1] + w0[1] * R], Cn = [P[n - 1][0] + wn[0] * R, P[n - 1][1] + wn[1] * R], N = 10;
    const inA = [], outA = []; for (let k = 0; k <= N; k++) { const th = -Math.PI / 2 * (1 - k / N), c = Math.cos(th), sn = Math.sin(th); inA.push([C0[0] + R * (-c * w0[0] + sn * d0[0]), C0[1] + R * (-c * w0[1] + sn * d0[1])]); const th2 = Math.PI / 2 * k / N, c2 = Math.cos(th2), s2 = Math.sin(th2); outA.push([Cn[0] + R * (-c2 * wn[0] + s2 * dn[0]), Cn[1] + R * (-c2 * wn[1] + s2 * dn[1])]); }
    return { inA, outA }; };
  const get = i => typeof path === 'function' ? path(i) : path;
  levels.forEach((z, i) => {
    const base = get(i), P = fwd ? base : base.slice().reverse(), c = cumLen(P), len = c[c.length - 1];
    if (useArc) { const { inA, outA } = arcEnds(P), zTop = i ? levels[i - 1] : 0; if (mb.x !== null) mb.up(o.clearZ !== undefined ? o.clearZ : 2); mb.approach(inA[0][0], inA[0][1], zTop, o.plunge);
      if (o.entry === 'arcramp') inA.forEach((q, k) => mb.g1e(q[0], q[1], zTop + (z - zTop) * k / (inA.length - 1), o.rf || o.feed)); else { mb.g1(inA[0][0], inA[0][1], z, o.plunge); for (const q of inA) mb.g1(q[0], q[1], z, o.feed); }
      for (let k = 1; k < P.length; k++) mb.g1(P[k][0], P[k][1], z, o.feed); for (const q of outA) mb.g1(q[0], q[1], z, o.feed); return; }
    if (i === 0 || oneWay) mb.approach(P[0][0], P[0][1], i ? levels[i - 1] : 0, o.plunge);
    else if (Math.hypot(mb.x - P[0][0], mb.y - P[0][1]) > 1e-6) mb.g1(P[0][0], P[0][1], mb.z, o.feed);
    const z0 = mb.z;
    // ligne ouverte : rampe à l'aller sur L, retour au départ à pleine profondeur (le triangle de la rampe est recoupé), puis toute la ligne ; sinon chaque passe laisserait sous la rampe un coin à usiner en double hauteur à la passe suivante
    if (ramp) { const L = Math.min(o.rampLen, len), W = walkOpen(P, c, 0, L); for (const q of W) mb.g1e(q[0], q[1], z0 + (z - z0) * q[2] / L, o.rf || o.feed); for (let k = W.length - 2; k >= 0; k--) mb.g1(W[k][0], W[k][1], z, o.feed); mb.g1(P[0][0], P[0][1], z, o.feed);
      if (L >= len - 1e-6) return; /* ligne plus courte que la rampe : déjà entièrement usinée, la fraise est revenue au départ (la passe suivante repart dans le même sens) */
      for (let k = 1; k < P.length; k++) mb.g1(P[k][0], P[k][1], z, o.feed); }
    else { mb.g1(P[0][0], P[0][1], z, o.plunge); for (let k = 1; k < P.length; k++) mb.g1(P[k][0], P[k][1], z, o.feed); }
    if (!oneWay) fwd = !fwd;
  });
}
// décalage d'une ligne ouverte d'un seul côté (gauche/droite dans le sens du tracé), arcs sur les angles extérieurs
function sideOffset(pts, d, side, sharp) {
  const sg = side === 'left' ? 1 : -1, P = dedupe(pts, false); if (P.length < 2 || !(d > 0)) return P;
  const segs = [];
  for (let i = 0; i < P.length - 1; i++) { const t = nrm(sub(P[i + 1], P[i])), n = [-t[1] * sg * d, t[0] * sg * d]; segs.push({ a: [P[i][0] + n[0], P[i][1] + n[1]], b: [P[i + 1][0] + n[0], P[i + 1][1] + n[1]], t, n }); }
  const out = [segs[0].a];
  for (let i = 0; i < segs.length - 1; i++) {
    const s1 = segs[i], s2 = segs[i + 1], cr = s1.t[0] * s2.t[1] - s1.t[1] * s2.t[0], dt = s1.t[0] * s2.t[0] + s1.t[1] * s2.t[1];
    if (Math.abs(cr) < 1e-9 && dt > 0) { out.push(s1.b); continue; }
    if (cr * sg < 0) { const V = P[i + 1];
      if (sharp) { const r = s1.t, q = s2.t, den = r[0] * q[1] - r[1] * q[0], u = ((s2.a[0] - s1.a[0]) * q[1] - (s2.a[1] - s1.a[1]) * q[0]) / den, M = [s1.a[0] + r[0] * u, s1.a[1] + r[1] * u]; if (Math.abs(den) > 1e-12 && hyp(M, V) <= 4 * d) { out.push(M); continue; } }
      out.push(s1.b); out.push(...arcPts(V, d, Math.atan2(s1.n[1], s1.n[0]), Math.atan2(s2.n[1], s2.n[0]))); }
    else { const r = s1.t, q = s2.t, den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-12) { out.push(s1.b, s2.a); continue; } const u = ((s2.a[0] - s1.a[0]) * q[1] - (s2.a[1] - s1.a[1]) * q[0]) / den; out.push([s1.a[0] + r[0] * u, s1.a[1] + r[1] * u]); }
  }
  out.push(segs[segs.length - 1].b);
  // supprime les boucles (croisements) puis les points qui entailleraient la ligne d'origine
  let Q = dedupe(out, false);
  for (let guard = 0; guard < 200; guard++) {
    let hit = null;
    for (let i = 0; i < Q.length - 1 && !hit; i++) for (let j = Q.length - 2; j > i + 1; j--) { const a = Q[i], b = Q[i + 1], c = Q[j], e = Q[j + 1], rx = b[0] - a[0], ry = b[1] - a[1], qx = e[0] - c[0], qy = e[1] - c[1], den = rx * qy - ry * qx; if (Math.abs(den) < 1e-12) continue; const t = ((c[0] - a[0]) * qy - (c[1] - a[1]) * qx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den; if (t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9) { hit = [i, j, [a[0] + rx * t, a[1] + ry * t]]; break; } }
    if (!hit) break; Q = Q.slice(0, hit[0] + 1).concat([hit[2]], Q.slice(hit[1] + 1));
  }
  const near = q => { let b = Infinity; for (let i = 0; i < P.length - 1; i++) b = Math.min(b, segDist(q, P[i], P[i + 1])); return b; };
  const res = Q.filter((q, k) => k === 0 || k === Q.length - 1 || near(q) > d - Math.max(1e-3, d * 0.002));
  res.gouge = res.some(q => near(q) < d - Math.max(0.01, d * 0.01));
  return res;
}
function orderNN(items, ptOf, start) { const rem = items.slice(), out = []; let cur = start || [0, 0]; while (rem.length) { let bi = 0, bd = Infinity; rem.forEach((it, i) => { const d = hyp(ptOf(it, cur), cur); if (d < bd) { bd = d; bi = i; } }); const it = rem.splice(bi, 1)[0]; out.push(it); cur = ptOf(it, cur); } return out; }
const nearestPt = (loop, cur) => loop[nearestIdx(loop, cur[0], cur[1])];
// retrait entre passes (réglage machine, 1 mm par défaut ; 0 : toujours au Z de dégagement) : au-dessus du fond déjà vidé, si tout le trajet reste dans la zone des centres d'outil
const retrOf = M => { const r = M.retr; return r === undefined || r === null || r === '' ? 1 : Math.max(0, +r || 0); };
function segIn(x0, y0, x1, y1, region) { const n = Math.max(16, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.5)); /* 1.683 : un point tous les 0,5 mm (avant 17 points : un mur étroit entre deux zones pouvait passer entre deux points) */ for (let i = 0; i <= n; i++) { const t = i / n; if (!pipSet([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t], region)) return false; } return true; }
function liftIn(M, region, zc) { const rt = retrOf(M); if (!(rt > 0)) return null; const h = Math.min(M.clearZ, zc + rt); return (x0, y0, x1, y1) => segIn(x0, y0, x1, y1, region) ? h : M.clearZ; }
// liaison sans remonter : les points sur le bord même de la zone permise (à 0,01 mm près) comptent comme dedans ; sinon, en aller-retour, la liaison qui longe la paroi entre deux passes était refusée un coup sur deux (arrondis du décalage) et la fraise remontait
function onEdge(p, region, tol) { for (const l of region) for (let k = 0, n = l.length; k < n; k++) { const A = l[k], B = l[(k + 1) % n], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy; let t = L2 ? ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; if (Math.hypot(A[0] + dx * t - p[0], A[1] + dy * t - p[1]) <= tol) return true; } return false; }
function linkOK(a, b, region, maxLen) { if (hyp(a, b) > maxLen) return false; const n = Math.max(16, Math.ceil(hyp(a, b) / 0.5)); for (let i = 1; i < n; i++) { const t = i / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (!pipSet(q, region) && !onEdge(q, region, 0.01)) return false; } return true; }

// longueur de rampe : celle saisie, sinon (champ vide) calculée pour descendre la passe sous l'angle conseillé pour le matériau des outils :
// 10° bois tendre, MDF et plastiques ; 5° bois dur ; 4° aluminium et laiton ; jamais moins de 1,5 × Ø
const RAMP_ANG = { hardwood: 5, alu: 4, brass: 4 }, rampAng = () => RAMP_ANG[projMat()] || 10;
const rampAuto = (pass, tool) => { const D = +tool.dia || 0, ps = +pass > 0 ? +pass : (+tool.pass || D / 2); return +Math.max(1.5 * D, ps / Math.tan(rampAng() * Math.PI / 180)).toFixed(1); };
// hélice : alésage de 1,5 × Ø par défaut (centre de l'outil sur un cercle de 0,25 × Ø) ; anciens parcours : le rayon de l'arc
const helixROf = (p, tool) => { const D = +tool.dia || 0; return p.helixD === undefined ? Math.max(+p.arcR || 0, 0.1) : p.helixD === '' || p.helixD == null ? 0.25 * D : Math.max(0.05 * D, 0.1, (+p.helixD - D) / 2); };
// descente par tour : saisie, sinon celle qui suit l'angle de rampe du matériau sur le cercle de rayon r
const helixPitchOf = (p, r) => p.helixPitch === '' || p.helixPitch == null ? Math.max(0.05, 2 * Math.PI * r * Math.tan(rampAng() * Math.PI / 180)) : Math.max(0.1, +p.helixPitch || 1);
const rampLenOf = (p, tool) => p.rampLen === '' || p.rampLen == null ? rampAuto(p.pass, tool) : +p.rampLen || 0;
function commonOpts(p, tool) { const climb = p.dir !== 'conv'; return { climb, feed: tool.feed, plunge: tool.plunge, entry: tool.noCenter && (p.entry || 'plunge') === 'plunge' ? 'rampzz' : p.entry, rf: Math.max(1, Math.round((+tool.feed || 0) * 0.6)), rampLen: rampLenOf(p, tool), arcR: Math.max(+p.arcR || 0, 0.1), helixR: helixROf(p, tool), helixPitch: p.helixPitch === '' || p.helixPitch == null ? 0 : Math.max(0.1, +p.helixPitch || 1), side: climb ? 1 : -1 }; }

// le tracé pts (refermé si closed) touche-t-il le rectangle ? (cadre de sélection tiré de droite à gauche)
function ptsTouchRect(pts, closed, x0, y0, x1, y1) {
  return pts.some((p, i) => {
    const q = pts[i + 1] || (closed ? pts[0] : p);
    let t0 = 0, t1 = 1; // portion du segment p → q comprise dans le rectangle (Liang-Barsky)
    for (const [d, r] of [[p[0] - q[0], p[0] - x0], [q[0] - p[0], x1 - p[0]], [p[1] - q[1], p[1] - y0], [q[1] - p[1], y1 - p[1]]]) {
      if (d < 0) t0 = Math.max(t0, r / d);
      else if (d > 0) t1 = Math.min(t1, r / d);
      else if (r < 0) return false;
    }
    return t0 <= t1;
  });
}
