// COPO — circuit imprimé (Gerber, Excellon)
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
/* =====================================================================
   Circuit imprimé : lecture des fichiers Gerber (RS-274X, X2) et Excellon
   Gerber → polygones fusionnés (Clipper) ; traits → lignes médianes ;
   Excellon → trous (cercles) et fentes. Coordonnées en mm, Y vers le haut.
   ===================================================================== */
const PCB_TOL = 0.005; /* écart de corde max (mm) des cercles et des arcs */
const pcbOrient = p => { if (!ClipperLib.Clipper.Orientation(p)) p.reverse(); return p; };
function pcbArcN(r, sweep) { const t = Math.min(0.999, PCB_TOL / Math.max(r, 1e-6)); return Math.max(2, Math.ceil(Math.abs(sweep) / (2 * Math.acos(1 - t)))); }
function pcbCircleCP(cx, cy, r) { const n = Math.max(12, pcbArcN(r, 2 * Math.PI)), o = []; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; o.push({ X: Math.round((cx + r * Math.cos(a)) * SC), Y: Math.round((cy + r * Math.sin(a)) * SC) }); } return o; }
const pcbCP = pts => pts.map(p => ({ X: Math.round(p[0] * SC), Y: Math.round(p[1] * SC) }));
function pcbClip(type, subj, clip, fill) { const c = new ClipperLib.Clipper(), F = fill || ClipperLib.PolyFillType.pftNonZero; if (subj.length) c.AddPaths(subj, ClipperLib.PolyType.ptSubject, true); if (clip && clip.length) c.AddPaths(clip, ClipperLib.PolyType.ptClip, true); const r = []; c.Execute(type, r, F, F); return r; }
const pcbUnion = (a, b) => pcbClip(ClipperLib.ClipType.ctUnion, a, b || []);
const pcbDiff = (a, b) => b.length ? pcbClip(ClipperLib.ClipType.ctDifference, a, b) : a;
function pcbHull(P) { /* enveloppe convexe (chaîne monotone), points Clipper */
  const p = P.slice().sort((a, b) => a.X - b.X || a.Y - b.Y), cr = (o, a, b) => (a.X - o.X) * (b.Y - o.Y) - (a.Y - o.Y) * (b.X - o.X), lo = [], up = [];
  for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop(); return lo.concat(up);
}
/* paquets voisins (triés par X du premier point) ; key : abscisse minimale d'un élément */
const pcbMinX = p => { let x = Infinity; for (const q of p) if (q.X < x) x = q.X; return x; };
function pcbChunks(items, n, key = pcbMinX) {
  if (items.length <= n) return [items];
  const s = items.map(p => [key(p), p]).sort((a, b) => a[0] - b[0]).map(a => a[1]), out = [];
  for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n)); return out;
}
/* union de nombreux groupes de polygones (un contour et ses trous restent ensemble) : par paquets voisins,
   puis deux à deux ; évite le coût quadratique de Clipper au-delà de quelques centaines de chemins */
function pcbUnionMany(groups) {
  let parts = pcbChunks(groups, 200, g => pcbMinX(g[0])).map(ch => pcbUnion([].concat(...ch)));
  while (parts.length > 1) { const nx = []; for (let i = 0; i < parts.length; i += 2) nx.push(i + 1 < parts.length ? pcbUnion(parts[i], parts[i + 1]) : parts[i]); parts = nx; }
  return parts[0] || [];
}
/* Clipper plus rapide pour les gros fichiers (zones hachurées de Proteus…) : clipper.js range minima locaux et
   lignes de balayage dans des listes chaînées triées, en temps quadratique. Pendant la lecture d'une couche seulement,
   on les remplace par un tableau trié une fois et un tas : même ordre, donc même résultat. */
function pcbFast(fn) {
  const PR = [ClipperLib.ClipperBase.prototype, ClipperLib.Clipper.prototype], K = ['InsertLocalMinima', 'Reset', 'DisposeLocalMinimaList', 'InsertScanbeam', 'PopScanbeam'], keep = PR.map(B => K.map(k => B[k])), O = keep[0];
  const F = {
    InsertLocalMinima(lm) { (this._lmA || (this._lmA = [])).push(lm); },
    DisposeLocalMinimaList() { this._lmA = null; return O[2].call(this); },
    Reset() {
      if (this._lmA && this._lmA.length) { /* même ordre que l'insertion triée : Y décroissant, et à Y égal le dernier ajouté d'abord */
        const a = this._lmA.map((lm, i) => [lm, i]); a.sort((u, v) => v[0].Y - u[0].Y || v[1] - u[1]);
        let head = this.m_MinimaList; this.m_MinimaList = null;
        for (let i = a.length - 1; i >= 0; i--) { a[i][0].Next = this.m_MinimaList; this.m_MinimaList = a[i][0]; }
        while (head) { const nx = head.Next; head.Next = null; O[0].call(this, head); head = nx; }
        this._lmA = null; }
      this._sbH = []; this._sbS = new Set(); return O[1].call(this);
    },
    InsertScanbeam(Y) { const S = this._sbS || (this._sbS = new Set()), H = this._sbH || (this._sbH = []); if (S.has(Y)) return; S.add(Y); H.push(Y); let i = H.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (H[p] >= H[i]) break; const t = H[p]; H[p] = H[i]; H[i] = t; i = p; } },
    PopScanbeam(Y) { const H = this._sbH; if (!H || !H.length) { Y.v = 0; return false; } const top = H[0], last = H.pop(); if (H.length) { H[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < H.length && H[l] > H[m]) m = l; if (r < H.length && H[r] > H[m]) m = r; if (m === i) break; const t = H[m]; H[m] = H[i]; H[i] = t; i = m; } } this._sbS.delete(top); Y.v = top; return true; }
  };
  for (const B of PR) Object.assign(B, F);
  try { return fn(); } finally { PR.forEach((B, j) => K.forEach((k, i) => { B[k] = keep[j][i]; })); }
}
/* points d'un arc (sans le point de départ) */
function pcbArcPts(cx, cy, r, a0, sw) { const n = pcbArcN(r, sw), o = []; for (let i = 1; i <= n; i++) { const a = a0 + sw * i / n; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; }

/* --- expressions des macros d'ouverture : + - x / ( ) et $n --- */
function pcbExpr(s, V) {
  s = s.replace(/\s+/g, '').replace(/[xX]/g, '*'); let i = 0;
  const num = () => { if (s[i] === '(') { i++; const v = add(); i++; return v; } if (s[i] === '-') { i++; return -num(); } if (s[i] === '+') { i++; return num(); }
    if (s[i] === '$') { const m = /^\$(\d+)/.exec(s.slice(i)); i += m[0].length; return V[+m[1]] || 0; }
    const m = /^(\d*\.?\d+(?:[eE][+-]?\d+)?|\d+\.)/.exec(s.slice(i)); if (!m) throw new Error('expr'); i += m[0].length; return parseFloat(m[0]); };
  const mul = () => { let v = num(); while (s[i] === '*' || s[i] === '/') { const o = s[i++], w = num(); v = o === '*' ? v * w : v / w; } return v; };
  const add = () => { let v = mul(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], w = mul(); v = o === '+' ? v + w : v - w; } return v; };
  return s ? add() : 0;
}

/* --- lecture d'un fichier Gerber --- */
function gbrParse(text) {
  const G = { fn: null, unit: 'mm', objs: [], lines: [], warn: new Set(), polIP: 'POS' };
  let fmtI = 2, fmtD = 6, trail = false, incr = false, k = 1; /* k : vers mm */
  const AP = {}, AM = {}; let ap = null, x = 0, y = 0, interp = 1, quad = 'multi', region = null, pol = 'D', T = { m: '', r: 0, s: 1 };
  const coord = v => { if (v == null) return null; if (/\./.test(v)) return parseFloat(v) * k; let neg = false; if (/^[+-]/.test(v)) { neg = v[0] === '-'; v = v.slice(1); } if (trail) v = v.padEnd(fmtI + fmtD, '0'); const n = parseInt(v, 10) / Math.pow(10, fmtD) * k; return neg ? -n : n; };
  const attr = s => { const m = /^TF\.?FileFunction,(.*)$/i.exec(s); if (m) G.fn = m[1].split(','); };
  const ext = blk => {
    const b = blk.trim(); if (!b) return;
    if (/^FS/.test(b)) { const m = /^FS([LTD]?)([AI])?(?:N\d)?(?:G\d)?X(\d)(\d)Y(\d)(\d)/.exec(b); if (m) { trail = m[1] === 'T'; incr = m[2] === 'I'; fmtI = +m[3]; fmtD = +m[4]; } return; }
    if (/^MO/.test(b)) { G.unit = /^MOIN/.test(b) ? 'in' : 'mm'; k = G.unit === 'in' ? 25.4 : 1; return; }
    if (/^AD/.test(b)) { const m = /^ADD(\d+)([A-Za-z_.$][^,]*)(?:,(.*))?$/.exec(b); if (m) AP[+m[1]] = { t: m[2], p: m[3] ? m[3].split(/[xX]/).map(parseFloat) : [], k, T: null }; return; }
    if (/^LP/.test(b)) { pol = b[2] === 'C' ? 'C' : 'D'; return; }
    if (/^LM/.test(b)) { T.m = b.slice(2); return; } if (/^LR/.test(b)) { T.r = parseFloat(b.slice(2)) || 0; return; } if (/^LS/.test(b)) { T.s = parseFloat(b.slice(2)) || 1; return; }
    if (/^TF/.test(b)) { attr(b); return; }
    if (/^IP/.test(b)) { G.polIP = /NEG/.test(b) ? 'NEG' : 'POS'; if (G.polIP === 'NEG') G.warn.add('IPNEG'); return; }
    if (/^SR/.test(b)) { if (/X[2-9]|Y[2-9]|X\d\d|Y\d\d/.test(b)) G.warn.add('SR'); return; }
    if (/^AB/.test(b)) { G.warn.add('AB'); return; }
  };
  /* découpage en blocs : %…% (commandes étendues, plusieurs blocs) et mots terminés par * */
  const src = text.replace(/\r/g, ''); let i = 0; const n = src.length;
  const word = w => {
    w = w.replace(/\n/g, '').trim(); if (!w) return;
    if (/^G0?4/.test(w)) { const m = /#@!\s*(TF\.?FileFunction,[^*]*)/.exec(w); if (m) attr(m[1].replace(/\s+/g, '')); return; }
    if (/^M0?2$/.test(w) || /^M00$|^M01$/.test(w)) return;
    const re = /([GDMXYIJ])([+-]?[\d.]+)/g; let m, g = [], d = null, X = null, Y = null, I = null, J = null;
    while ((m = re.exec(w))) { const c = m[1], v = m[2]; if (c === 'G') g.push(+v); else if (c === 'D') d = +v; else if (c === 'X') X = v; else if (c === 'Y') Y = v; else if (c === 'I') I = v; else if (c === 'J') J = v; }
    for (const c of g) { if (c === 1) interp = 1; else if (c === 2) interp = 2; else if (c === 3) interp = 3; else if (c === 74) quad = 'single'; else if (c === 75) quad = 'multi'; else if (c === 36) region = { cs: [], cur: null }; else if (c === 37) { if (region) { closeC(); G.objs.push({ k: 'region', cs: region.cs, pol }); } region = null; } else if (c === 70) { k = 25.4; } else if (c === 71) { k = 1; } else if (c === 91) incr = true; else if (c === 90) incr = false; }
    if (d != null && d >= 10) { ap = AP[d] || null; if (!ap) G.warn.add('D' + d); return; }
    if (X == null && Y == null && d == null) return;
    let nx = X != null ? coord(X) : (incr ? 0 : x), ny = Y != null ? coord(Y) : (incr ? 0 : y); if (incr) { nx += x; ny += y; }
    const ii = I != null ? coord(I) : 0, jj = J != null ? coord(J) : 0;
    if (d == null) d = 1; /* coordonnées seules : opération modale (ancien usage) = D01 */
    if (d === 2) { if (region) { closeC(); region.cur = [[nx, ny]]; } x = nx; y = ny; return; }
    if (d === 3) { if (ap) G.objs.push({ k: 'flash', ap, x: nx, y: ny, pol, T: { ...T } }); x = nx; y = ny; return; }
    /* D01 */
    let seg = null;
    if (interp === 1) seg = { a: [x, y], b: [nx, ny] };
    else { const cw = interp === 2; let C;
      if (quad === 'multi') C = [x + ii, y + jj];
      else { let best = null; for (const sx of [1, -1]) for (const sy of [1, -1]) { const c = [x + sx * Math.abs(ii), y + sy * Math.abs(jj)], r0 = Math.hypot(x - c[0], y - c[1]), r1 = Math.hypot(nx - c[0], ny - c[1]); let s = Math.atan2(ny - c[1], nx - c[0]) - Math.atan2(y - c[1], x - c[0]); if (cw) { while (s > 0) s -= 2 * Math.PI; } else { while (s < 0) s += 2 * Math.PI; } if (Math.abs(s) <= Math.PI / 2 + 1e-3) { const e = Math.abs(r0 - r1); if (!best || e < best.e) best = { e, c }; } } C = best ? best.c : [x + ii, y + jj]; }
      const r0 = Math.hypot(x - C[0], y - C[1]), r1 = Math.hypot(nx - C[0], ny - C[1]), r = (r0 + r1) / 2, a0 = Math.atan2(y - C[1], x - C[0]); let sw = Math.atan2(ny - C[1], nx - C[0]) - a0;
      if (cw) { while (sw >= -1e-9) sw -= 2 * Math.PI; if (quad === 'multi' && Math.hypot(nx - x, ny - y) > 1e-7 && sw < -2 * Math.PI + 1e-9) sw += 2 * Math.PI; }
      else { while (sw <= 1e-9) sw += 2 * Math.PI; if (quad === 'multi' && Math.hypot(nx - x, ny - y) > 1e-7 && sw > 2 * Math.PI - 1e-9) sw -= 2 * Math.PI; }
      if (quad === 'single' && Math.hypot(nx - x, ny - y) < 1e-7) sw = 0;
      seg = { a: [x, y], b: [nx, ny], C, r, a0, sw }; }
    if (region) { if (!region.cur) region.cur = [[x, y]]; if (seg.C) region.cur.push(...pcbArcPts(seg.C[0], seg.C[1], seg.r, seg.a0, seg.sw)); else region.cur.push([nx, ny]); }
    else if (ap) G.objs.push({ k: 'stroke', ap, seg, pol });
    x = nx; y = ny;
  };
  const closeC = () => { if (region && region.cur && region.cur.length > 2) region.cs.push(region.cur); if (region) region.cur = null; };
  while (i < n) {
    const c = src[i]; if (c === '\n' || c === ' ' || c === '\t') { i++; continue; }
    if (c === '%') { const e = src.indexOf('%', i + 1); if (e < 0) break; const body = src.slice(i + 1, e).replace(/\n/g, ''); i = e + 1;
      if (/^AM/.test(body)) { const parts = body.split('*'), name = parts[0].slice(2); AM[name] = parts.slice(1).map(s => s.trim()).filter(Boolean); continue; }
      for (const b of body.split('*')) ext(b); continue; }
    const e = src.indexOf('*', i); if (e < 0) break; word(src.slice(i, e)); i = e + 1;
  }
  G.AP = AP; G.AM = AM; return G;
}

/* --- polygones d'une ouverture, centrée sur l'origine (points Clipper) --- */
function gbrApPolys(G, ap) {
  if (ap.cp) return ap.cp; const k = ap.k, p = ap.p.map(v => v * k), C = ClipperLib.ClipType; let out = [];
  const hole = h => { if (h > 0) out = pcbDiff(out, [pcbOrient(pcbCircleCP(0, 0, h / 2))]); };
  const rect = (w, h, cx = 0, cy = 0, rot = 0) => { const c = Math.cos(rot), s = Math.sin(rot); return pcbOrient(pcbCP([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([a, b]) => [a + cx, b + cy]).map(([a, b]) => [a * c - b * s, a * s + b * c]))); };
  const obround = (w, h) => { const o = []; if (w >= h) { const r = h / 2, d = (w - h) / 2; o.push([d, -r], ...pcbArcPts(d, 0, r, -Math.PI / 2, Math.PI), [-d, r], ...pcbArcPts(-d, 0, r, Math.PI / 2, Math.PI)); } else { const r = w / 2, d = (h - w) / 2; o.push([r, d], ...pcbArcPts(0, d, r, 0, Math.PI), [-r, -d], ...pcbArcPts(0, -d, r, Math.PI, Math.PI)); } return pcbOrient(pcbCP(o)); };
  if (ap.t === 'C') { if (p[0] > 0) out = [pcbOrient(pcbCircleCP(0, 0, p[0] / 2))]; hole(p[1]); }
  else if (ap.t === 'R') { if (p[0] > 0 && p[1] > 0) out = [rect(p[0], p[1])]; hole(p[2]); }
  else if (ap.t === 'O') { if (p[0] > 0 && p[1] > 0) out = [obround(p[0], p[1])]; hole(p[2]); }
  else if (ap.t === 'P') { const r = p[0] / 2, nv = Math.max(3, Math.round(ap.p[1])), a0 = (ap.p[2] || 0) * Math.PI / 180, q = []; for (let j = 0; j < nv; j++) { const a = a0 + 2 * Math.PI * j / nv; q.push([r * Math.cos(a), r * Math.sin(a)]); } out = [pcbOrient(pcbCP(q))]; hole(p[3] * 1); }
  else if (G.AM[ap.t]) {
    const V = [0, ...ap.p]; /* $1… = paramètres de l'ouverture */
    for (const st of G.AM[ap.t]) {
      if (/^0(\s|$)/.test(st) || st === '0') continue;
      const va = /^\$(\d+)\s*=(.*)$/.exec(st); if (va) { V[+va[1]] = pcbExpr(va[2], V); continue; }
      const f = st.split(',').map(s => s.trim()), code = +f[0], a = f.slice(1).map(s => pcbExpr(s, V)), K = k; let poly = null, on = true;
      const R = (pts, rot) => { const c = Math.cos(rot * Math.PI / 180), s = Math.sin(rot * Math.PI / 180); return pcbOrient(pcbCP(pts.map(([u, v]) => [(u * c - v * s), (u * s + v * c)]))); };
      if (code === 1) { on = a[0] !== 0; const d = a[1] * K, cx = a[2] * K, cy = a[3] * K, rot = (a[4] || 0) * Math.PI / 180, c = Math.cos(rot), s = Math.sin(rot); poly = d > 0 ? [pcbOrient(pcbCircleCP(cx * c - cy * s, cx * s + cy * c, d / 2))] : []; }
      else if (code === 20 || code === 2) { on = a[0] !== 0; const w = a[1] * K, x1 = a[2] * K, y1 = a[3] * K, x2 = a[4] * K, y2 = a[5] * K, L = Math.hypot(x2 - x1, y2 - y1); if (L > 0 && w > 0) { const nx = -(y2 - y1) / L * w / 2, ny = (x2 - x1) / L * w / 2; poly = [R([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]], a[6] || 0)]; } else poly = []; }
      else if (code === 21) { on = a[0] !== 0; const w = a[1] * K, h = a[2] * K, cx = a[3] * K, cy = a[4] * K; poly = w > 0 && h > 0 ? [R([[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]], a[5] || 0)] : []; }
      else if (code === 22) { on = a[0] !== 0; const w = a[1] * K, h = a[2] * K, x0 = a[3] * K, y0 = a[4] * K; poly = w > 0 && h > 0 ? [R([[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]], a[5] || 0)] : []; }
      else if (code === 4) { on = a[0] !== 0; const nv = Math.round(a[1]), pts = []; for (let j = 0; j <= nv; j++) pts.push([a[2 + 2 * j] * K, a[3 + 2 * j] * K]); const rot = a[4 + 2 * nv] || 0; poly = ClipperLib.Clipper.SimplifyPolygon(R(pts, rot), ClipperLib.PolyFillType.pftEvenOdd); }
      else if (code === 5) { on = a[0] !== 0; const nv = Math.max(3, Math.round(a[1])), cx = a[2] * K, cy = a[3] * K, r = a[4] * K / 2, rot = a[5] || 0, pts = []; for (let j = 0; j < nv; j++) { const t = 2 * Math.PI * j / nv; pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } poly = [R(pts, rot)]; }
      else if (code === 6) { const cx = a[0] * K, cy = a[1] * K, od = a[2] * K, th = a[3] * K, gap = a[4] * K, nr = Math.round(a[5]), cw = a[6] * K, cl = a[7] * K, rot = a[8] || 0; let g = []; for (let j = 0, r = od / 2; j < nr && r > 0; j++, r -= th + gap) { const ri = Math.max(0, r - th); g = pcbUnion(g, pcbDiff([pcbOrient(pcbCircleCP(cx, cy, r))], ri > 0 ? [pcbOrient(pcbCircleCP(cx, cy, ri))] : [])); } g = pcbUnion(g, [R([[cx - cl / 2, cy - cw / 2], [cx + cl / 2, cy - cw / 2], [cx + cl / 2, cy + cw / 2], [cx - cl / 2, cy + cw / 2]], 0), R([[cx - cw / 2, cy - cl / 2], [cx + cw / 2, cy - cl / 2], [cx + cw / 2, cy + cl / 2], [cx - cw / 2, cy + cl / 2]], 0)]); if (rot) { const c = Math.cos(rot * Math.PI / 180), s = Math.sin(rot * Math.PI / 180); g = g.map(pp => pp.map(q => ({ X: Math.round(q.X * c - q.Y * s), Y: Math.round(q.X * s + q.Y * c) }))); } poly = g; }
      else if (code === 7) { const cx = a[0] * K, cy = a[1] * K, od = a[2] * K, id = a[3] * K, gap = a[4] * K, rot = a[5] || 0; let g = pcbDiff([pcbOrient(pcbCircleCP(cx, cy, od / 2))], id > 0 ? [pcbOrient(pcbCircleCP(cx, cy, id / 2))] : []); g = pcbDiff(g, [pcbOrient(pcbCP([[cx - od, cy - gap / 2], [cx + od, cy - gap / 2], [cx + od, cy + gap / 2], [cx - od, cy + gap / 2]])), pcbOrient(pcbCP([[cx - gap / 2, cy - od], [cx + gap / 2, cy - od], [cx + gap / 2, cy + od], [cx - gap / 2, cy + od]]))]); if (rot) { const c = Math.cos(rot * Math.PI / 180), s = Math.sin(rot * Math.PI / 180); g = g.map(pp => pp.map(q => ({ X: Math.round(q.X * c - q.Y * s), Y: Math.round(q.X * s + q.Y * c) }))); } poly = g; }
      else { G.warn.add('AM' + code); continue; }
      out = on ? pcbUnion(out, poly) : pcbDiff(out, poly);
    }
  } else G.warn.add('AP ' + ap.t);
  return (ap.cp = out);
}
/* ouverture « ronde » : diamètre (mm) pour tracer en lignes médianes, sinon null */
const gbrRound = ap => ap && ap.t === 'C' ? (ap.p[0] || 0) * ap.k : null;
function gbrXf(cp, T) { /* LM / LR / LS sur l'ouverture */
  if (!T || (!T.m && !T.r && T.s === 1)) return cp; const c = Math.cos(T.r * Math.PI / 180), s = Math.sin(T.r * Math.PI / 180), mx = /X/.test(T.m) ? -1 : 1, my = /Y/.test(T.m) ? -1 : 1;
  return cp.map(pp => pcbOrient(pp.map(q => { const u = q.X * mx * T.s, v = q.Y * my * T.s; return { X: Math.round(u * c - v * s), Y: Math.round(u * s + v * c) }; })));
}

/* --- image remplie d'une couche (points Clipper) ; only : filtre des objets --- */
function gbrImage(G, only) {
  const batches = []; let cur = null;
  /* beaucoup de lignes fines droites = zones remplies par balayage : on les traitera en rectangles */
  let nThin = 0; for (const o of G.objs) if (o.k === 'stroke' && !o.seg.C) { const d = gbrRound(o.ap); if (d > 0 && d <= 0.1 && (o.seg.a[0] === o.seg.b[0] || o.seg.a[1] === o.seg.b[1])) nThin++; }
  const scan = nThin > 2000;
  for (const o of G.objs) {
    if (only && !only(o)) continue;
    if (!cur || cur.pol !== o.pol) { cur = { pol: o.pol, polys: [], open: new Map(), fill: new Map() }; batches.push(cur); }
    if (o.k !== 'stroke') cur.lastK = null;
    if (o.k === 'flash') { const P = gbrXf(gbrApPolys(G, o.ap), o.T), X = Math.round(o.x * SC), Y = Math.round(o.y * SC); if (P.length) cur.polys.push(P.map(pp => pp.map(q => ({ X: q.X + X, Y: q.Y + Y })))); }
    else if (o.k === 'region') { for (const c of o.cs) { const g = ClipperLib.Clipper.SimplifyPolygon(pcbCP(c), ClipperLib.PolyFillType.pftEvenOdd); if (g.length) cur.polys.push(g); } }
    else if (o.k === 'stroke') {
      const s = o.seg, d = gbrRound(o.ap);
      if (d != null) { if (!(d > 0)) continue;
        /* remplissage par lignes fines horizontales ou verticales (zones de Proteus, Eagle…) : rectangles, fusionnés ligne à ligne plus bas */
        if (scan && d <= 0.1 && !s.C && (Math.abs(s.a[1] - s.b[1]) < 1e-9 || Math.abs(s.a[0] - s.b[0]) < 1e-9) && Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 1e-6) {
          const hz = Math.abs(s.a[1] - s.b[1]) < 1e-9, u0 = Math.round(Math.min(hz ? s.a[0] : s.a[1], hz ? s.b[0] : s.b[1]) * SC), u1 = Math.round(Math.max(hz ? s.a[0] : s.a[1], hz ? s.b[0] : s.b[1]) * SC), v = Math.round((hz ? s.a[1] : s.a[0]) * SC), k = (hz ? 'h' : 'v') + Math.round(d * SC) + ',' + u0 + ',' + u1;
          (cur.fill.get(k) || cur.fill.set(k, []).get(k)).push(v); cur.lastK = null; continue; }
        const pts = [s.a]; if (s.C) pts.push(...pcbArcPts(s.C[0], s.C[1], s.r, s.a0, s.sw)); else pts.push(s.b);
        if (Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) < 1e-6 && !(s.C && Math.abs(s.sw) > 1e-6)) { cur.polys.push([pcbOrient(pcbCircleCP(s.a[0], s.a[1], d / 2))]); continue; }
        const key = Math.round(d * 1e4), L = cur.open.get(key) || cur.open.set(key, []).get(key), last = cur.lastK === key ? L[L.length - 1] : null, cp = pcbCP(pts);
        /* trait qui prolonge le précédent (même ouverture) : une seule polyligne, bien plus rapide à décaler */
        if (last && last[last.length - 1].X === cp[0].X && last[last.length - 1].Y === cp[0].Y) { for (let q = 1; q < cp.length; q++) last.push(cp[q]); } else L.push(cp);
        cur.lastK = key; continue; }
      else { const A = gbrApPolys(G, o.ap); if (!A.length) continue; const pts = s.C ? [s.a, ...pcbArcPts(s.C[0], s.C[1], s.r, s.a0, s.sw)] : [s.a, s.b]; const flat = [].concat(...A);
        for (let j = 1; j < pts.length; j++) { const p0 = pts[j - 1], p1 = pts[j], X0 = Math.round(p0[0] * SC), Y0 = Math.round(p0[1] * SC), X1 = Math.round(p1[0] * SC), Y1 = Math.round(p1[1] * SC); cur.polys.push([pcbOrient(pcbHull(flat.map(q => ({ X: q.X + X0, Y: q.Y + Y0 })).concat(flat.map(q => ({ X: q.X + X1, Y: q.Y + Y1 })))))]); } }
    }
  }
  let img = [];
  for (const b of batches) {
    let P = b.polys;
    for (const [k, vs] of b.fill) { /* lignes de même étendue, espacées de moins que leur largeur : un seul rectangle */
      const [w, u0, u1] = k.slice(1).split(',').map(Number), r = Math.round(w / 2), hz = k[0] === 'h'; vs.sort((a, c) => a - c);
      for (let i = 0; i < vs.length;) { let j = i; while (j + 1 < vs.length && vs[j + 1] - vs[j] <= w) j++;
        const a0 = u0 - r, a1 = u1 + r, b0 = vs[i] - r, b1 = vs[j] + r; P.push([hz ? [{ X: a0, Y: b0 }, { X: a1, Y: b0 }, { X: a1, Y: b1 }, { X: a0, Y: b1 }] : [{ X: b0, Y: a0 }, { X: b0, Y: a1 }, { X: b1, Y: a1 }, { X: b1, Y: a0 }]].map(pcbOrient)); i = j + 1; } }
    for (const [key, paths] of b.open) { /* décalage par paquets voisins : Clipper ralentit beaucoup au-delà de quelques centaines de chemins */
      for (const ch of pcbChunks(paths, 300)) { const co = new ClipperLib.ClipperOffset(2, PCB_TOL * SC); co.AddPaths(ch, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etOpenRound); const r = []; co.Execute(r, key / 1e4 / 2 * SC); if (r.length) P.push(r); } }
    if (!P.length) continue;
    const U = pcbUnionMany(P);
    img = b.pol === 'D' ? (img.length ? pcbUnion(img, U) : U) : pcbDiff(img, U);
  }
  return img;
}
/* --- lignes médianes des traits à ouverture ronde (contour, sérigraphie) : éléments pour dxfChain --- */
function gbrCenterlines(G) {
  const out = [];
  for (const o of G.objs) { if (o.k !== 'stroke' || o.pol !== 'D' || gbrRound(o.ap) == null) continue; const s = o.seg;
    if (s.C && Math.abs(s.sw) > 1e-9) out.push({ nodes: arcNodes(s.C, s.r, s.a0, s.sw), closed: false, layer: 0 });
    else if (Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 1e-6) out.push({ nodes: [NODE(s.a[0], s.a[1]), NODE(s.b[0], s.b[1])], closed: false, layer: 0 }); }
  return out;
}

/* --- lecture d'un fichier de perçage Excellon --- */
function exParse(text) {
  const E = { holes: [], slots: [], unit: 'mm', plated: null, warn: new Set() };
  let k = 1, lz = false, fI = 3, fD = 3, fmtSet = false, tool = null, x = 0, y = 0, incr = false, route = false, down = false, rp = null; const TL = {};
  const num = v => { if (v == null) return null; if (/\./.test(v)) return parseFloat(v) * k; let neg = false; if (/^[+-]/.test(v)) { neg = v[0] === '-'; v = v.slice(1); } if (lz) v = v.padEnd(fI + fD, '0'); const n = parseInt(v, 10) / Math.pow(10, fD) * k; return neg ? -n : n; };
  const setU = (u, z, f) => { E.unit = u; k = u === 'in' ? 25.4 : 1; if (!fmtSet) { fI = u === 'in' ? 2 : 3; fD = u === 'in' ? 4 : 3; } if (z) lz = z === 'LZ'; if (f) { const m = /^(0+)\.(0+)$/.exec(f); if (m) { fI = m[1].length; fD = m[2].length; fmtSet = true; } } };
  for (let raw of text.replace(/\r/g, '').split('\n')) {
    const L = raw.trim(); if (!L) continue;
    if (L[0] === ';') { const f = /FORMAT=\{(\d+):(\d+)/.exec(L); if (f) { fI = +f[1]; fD = +f[2]; fmtSet = true; } const p = /TF\.FileFunction,([^,*]*)/.exec(L); if (p) E.plated = /^Plated/i.test(p[1]) ? true : /^NonPlated/i.test(p[1]) ? false : null; if (/TYPE=NON_PLATED/i.test(L)) E.plated = false; else if (/TYPE=PLATED/i.test(L)) E.plated = true; continue; }
    let m;
    if ((m = /^(METRIC|INCH)(?:,(LZ|TZ))?(?:,([0.]+))?/.exec(L))) { setU(m[1] === 'INCH' ? 'in' : 'mm', m[2], m[3]); continue; }
    if (/^M71/.test(L)) { setU('mm'); continue; } if (/^M72/.test(L)) { setU('in'); continue; }
    if ((m = /^T(\d+)((?:[FSBHZ][+-]?[\d.]+)*)C([\d.]+)/.exec(L))) { TL[+m[1]] = parseFloat(m[3]) * k; continue; }
    if (/^ICI,ON/.test(L)) { incr = true; continue; }
    if (/^(M48|M95|%|FMAT|VER|G90|G05|M30|M00|ATC|FSB|TCST|DETECT|OFF)/.test(L) && !/[XY]/.test(L)) { if (/^G05/.test(L)) route = false; continue; }
    if ((m = /^T(\d+)$/.exec(L)) || (m = /^T(\d+)[^C]*$/.exec(L))) { tool = +m[1] ? TL[+m[1]] ?? null : null; if (+m[1] && TL[+m[1]] == null) E.warn.add('T' + m[1]); continue; }
    if (/^M15/.test(L)) { down = true; rp = [x, y]; continue; } if (/^M1[67]/.test(L)) { down = false; continue; }
    const g = /^G0?([0123])(?=X|Y|$)/.exec(L); if (g) { if (g[1] === '0') { route = true; down = false; } }
    const xy = s => { const X = /X([+-]?[\d.]+)/.exec(s), Y = /Y([+-]?[\d.]+)/.exec(s); let nx = X ? num(X[1]) : (incr ? 0 : x), ny = Y ? num(Y[1]) : (incr ? 0 : y); if (incr) { nx += x; ny += y; } return [nx, ny]; };
    if (/G85/.test(L)) { const [A, B] = L.split('G85'), p0 = xy(A); x = p0[0]; y = p0[1]; const p1 = xy(B); x = p1[0]; y = p1[1]; if (tool) E.slots.push({ a: p0, b: p1, d: tool }); continue; }
    if (/[XY]/.test(L)) { const p = xy(L); if (route) { if (down && tool && (g && (g[1] === '1'))) E.slots.push({ a: [x, y], b: p, d: tool }); else if (down && tool && g && g[1] !== '0') { E.warn.add('G0' + g[1]); E.slots.push({ a: [x, y], b: p, d: tool }); } x = p[0]; y = p[1]; continue; }
      x = p[0]; y = p[1]; if (tool) E.holes.push({ x, y, d: tool }); else E.warn.add('T?'); continue; }
  }
  return E;
}

/* --- rôle d'un fichier : attribut X2, sinon nom de fichier --- */
function pcbRole(name, text) {
  if (/^\s*(M48|;)/.test(text) && /\bT\d+.*C[\d.]+/.test(text) && !/%FS/.test(text)) return 'drill';
  if (!/%FS|%MO|%ADD|G04/.test(text)) return null;
  /* 1. attribut X2 (KiCad 5+, Altium, …) */
  const f = /TF\.?FileFunction,([^*%\n]*)/i.exec(text);
  if (f) { const a = f[1].split(',').map(s => s.trim().toLowerCase());
    if (a[0] === 'copper') return a.includes('top') ? 'cuTop' : a.includes('bot') ? 'cuBot' : 'cuIn';
    if (a[0] === 'profile') return 'edge'; if (a[0] === 'legend') return a.includes('bot') ? 'silkBot' : 'silkTop';
    if (a[0] === 'soldermask') return 'mask'; if (a[0] === 'paste') return 'paste'; return 'other'; }
  /* 2. extension usuelle (Altium, Eagle, EasyEDA, Fritzing…) */
  const ext = ((/\.([a-z0-9]+)$/i.exec(name) || [, ''])[1]).toLowerCase();
  const E = { gtl: 'cuTop', cmp: 'cuTop', gbl: 'cuBot', sol: 'cuBot', gko: 'edge', gm1: 'edge', gml: 'edge', gm: 'edge', oln: 'edge', gto: 'silkTop', plc: 'silkTop', gbo: 'silkBot', pls: 'silkBot', gts: 'mask', gbs: 'mask', stc: 'mask', sts: 'mask', gtp: 'paste', gbp: 'paste', crc: 'paste', crs: 'paste' };
  if (E[ext]) return E[ext]; if (/^(g|gp)\d+$/.test(ext)) return 'cuIn'; if (/^gm\d+$/.test(ext)) return 'mech';
  /* 3. mots du nom de fichier (KiCad « F_Cu », Proteus « Top Copper », DipTrace « TopSilk »…) */
  const w = ' ' + name.replace(/\.[^.]*$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ', has = re => re.test(w);
  const bot = has(/ (bottom|bot|back|b|lower|underside|solder side) /), top = has(/ (top|front|f|upper|component side) /);
  if (has(/ (paste|pastes|cream|stencil) /)) return 'paste';
  if (has(/ (mask|masks|resist|stop|soldermask|soldermasks) /)) return 'mask';
  if (has(/ (silk|silks|silkscreen|legend|overlay|screen|ident) /)) return bot && !top ? 'silkBot' : 'silkTop';
  if (has(/ (edge|cuts|outline|outlines|contour|profile|border|dimension|boardoutline) /)) return 'edge';
  if (has(/ (mech|mechanical) /)) return 'mech';
  if (has(/ (fab|crt|crtyd|courtyard|adhes|adhesive|glue|user|drawing|drawings|comments|eco1|eco2|margin|assembly|keepout|carbon|peelable|gbrjob|drill|drills|nc) /)) return 'other';
  if (has(/ (in\d+|inner|mid|internal|inner\d+) /)) return 'cuIn';
  if (top !== bot) return top ? 'cuTop' : 'cuBot';
  return 'other';
}
/* contour de carte répété dans les autres couches (option de Proteus, d'Eagle…) : traits à retirer du cuivre et de la sérigraphie */
const pcbSegKey = s => { const r = v => Math.round(v * 1000), a = r(s.a[0]) + ',' + r(s.a[1]), b = r(s.b[0]) + ',' + r(s.b[1]); return (a < b ? a + ';' + b : b + ';' + a) + (s.C ? '@' + r(s.C[0]) + ',' + r(s.C[1]) : ''); };
let PCB_EDGE = null;
function pcbEdgeKeys(texts) { const K = new Set(); for (const t of texts) for (const o of gbrParse(t).objs) if (o.k === 'stroke') K.add(pcbSegKey(o.seg)); return K; }

/* --- ZIP (stocké ou deflate), lu avec DecompressionStream --- */
async function pcbUnzip(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf), out = []; let e = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('ZIP illisible.');
  let p = dv.getUint32(e + 16, true); const cnt = dv.getUint16(e + 10, true), dec = new TextDecoder();
  for (let j = 0; j < cnt && dv.getUint32(p, true) === 0x02014b50; j++) {
    const meth = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true), name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (/\/$/.test(name) || /(^|\/)(__MACOSX|\.)/.test(name)) continue;
    const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = u8.slice(ds, ds + csz);
    let bytes; if (meth === 0) bytes = data; else if (meth === 8) bytes = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); else continue;
    out.push({ name: name.split('/').pop(), text: new TextDecoder('latin1').decode(bytes) });
  }
  return out;
}

/* --- lecture complète d'une couche : géométrie prête à placer --- */
function pcbLayerGeo(F) { if (F.geo) return F.geo; return pcbFast(() => pcbLayerGeo0(F)); }
function pcbLayerGeo0(F) {
  let g = null;
  if (F.role === 'drill') { const E = exParse(F.text); g = { holes: E.holes, slots: E.slots, warn: E.warn, unit: E.unit }; }
  else { const G = gbrParse(F.text); F.G = G; F.dup = 0;
    if (F.role !== 'edge' && PCB_EDGE && PCB_EDGE.size) { const n = G.objs.length; G.objs = G.objs.filter(o => !(o.k === 'stroke' && PCB_EDGE.has(pcbSegKey(o.seg)))); F.dup = n - G.objs.length; }
    if (F.role === 'edge') g = { lines: dxfChain(gbrCenterlines(G), 0.01), fill: gbrImage(G, o => o.k !== 'stroke' || gbrRound(o.ap) == null) };
    else if (F.role === 'silkTop' || F.role === 'silkBot') g = { lines: dxfChain(gbrCenterlines(G), 0.01), fill: gbrImage(G, o => o.k !== 'stroke' || gbrRound(o.ap) == null) };
    else g = { fill: gbrImage(G) };
    g.warn = G.warn; g.unit = G.unit; }
  g.bb = pcbGeoBB(g); return (F.geo = g);
}
function pcbGeoBB(g) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const add = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  for (const pp of g.fill || []) for (const q of pp) add(q.X / SC, q.Y / SC);
  for (const it of g.lines || []) for (const nd of it.nodes) add(nd.x, nd.y);
  for (const h of g.holes || []) { add(h.x - h.d / 2, h.y - h.d / 2); add(h.x + h.d / 2, h.y + h.d / 2); }
  for (const s of g.slots || []) for (const p of [s.a, s.b]) { add(p[0] - s.d / 2, p[1] - s.d / 2); add(p[0] + s.d / 2, p[1] + s.d / 2); }
  return x0 <= x1 ? { x0, y0, x1, y1 } : null;
}

/* --- fenêtre « Circuit imprimé (Gerber, Excellon) » --- */
const PCB = { files: [], busy: false };
const PCB_USE = [['cuTop', 'Cuivre dessus'], ['cuBot', 'Cuivre dessous'], ['edge', 'Contour de la carte'], ['drill', 'Perçages'], ['silkTop', 'Sérigraphie dessus'], ['silkBot', 'Sérigraphie dessous']];
const PCB_SEEN = { cuIn: 'cuivre intérieur', mask: 'vernis épargne', paste: 'pâte à braser', mech: 'couche mécanique', other: 'autre couche' };
const PCB_COL = { cuTop: '#d0503c', cuBot: '#3c6ed0', edge: '#d8b400', drill: '#8a9099', silkTop: '#e6e6e6', silkBot: '#b18cff' };
const PCB_ORDER = ['cuBot', 'cuTop', 'silkBot', 'silkTop', 'edge', 'drill'];
const PCB_NAME = r => 'PCB · ' + tr((PCB_USE.find(u => u[0] === r) || [, r])[1]);
const pcbGerberName = n => /\.(zip|gbr|ger|pho|art|drl|xln|exc|drd|gtl|gbl|gto|gbo|gko|gm1|gml|gts|gbs|gtp|gbp|cmp|sol|plc|pls|g\d+)$/i.test(n);
function pcbOpen(files) { fwOpen('pcbWin'); if (!PCB.files.length) $('#pcbPlace').value = S.shapes.some(s => !(layerOf(s) || {}).pcb) ? 'center' : 'fit'; pcbRender(); pcbTpRender(); if (files && files.length) pcbAdd(files); }
async function pcbAdd(files) {
  PCB.busy = true; pcbRender(); let skipped = 0; const got = [];
  try {
    for (const f of files) {
      if (/\.zip$/i.test(f.name) || f.type === 'application/zip') { for (const z of await pcbUnzip(await f.arrayBuffer())) got.push(z); }
      else got.push({ name: f.name, text: await f.text() });
    }
  } catch (e) { toast(e.message || 'Fichier illisible.'); }
  for (const z of got) {
    const role = pcbRole(z.name, z.text); if (!role) { skipped++; continue; }
    PCB.files = PCB.files.filter(F => F.name !== z.name);
    PCB.files.push({ name: z.name, text: z.text, role, use: PCB_USE.some(u => u[0] === role) ? role : '' });
  }
  /* pas de contour reconnu : une couche mécanique (Proteus, Altium…) le contient presque toujours */
  if (!PCB.files.some(F => F.use === 'edge')) { const m = PCB.files.filter(F => F.role === 'mech').sort((a, b) => /1\b/.test(b.name) - /1\b/.test(a.name))[0]; if (m) { m.role = 'edge'; m.use = 'edge'; m.promo = true; } }
  PCB.files.sort((a, b) => (PCB_ORDER.indexOf(a.role) + 1 || 99) - (PCB_ORDER.indexOf(b.role) + 1 || 99) || a.name.localeCompare(b.name));
  await pcbGeoAll();
  PCB.busy = false; pcbRender();
  if (!PCB.files.length) toast('Aucun fichier Gerber ou Excellon reconnu.');
  else if (skipped) toast(trf('{n} fichier(s) ignoré(s) : ni Gerber, ni Excellon.', { n: skipped }));
}
/* contour de carte (à retirer des autres couches), puis géométrie des couches à importer, avec l'avancement */
async function pcbGeoAll() {
  const ed = PCB.files.filter(F => F.use === 'edge' && F.role !== 'drill'), sig = ed.map(F => F.name).join('|');
  if (sig !== PCB.edgeSig) { PCB.edgeSig = sig; PCB_EDGE = ed.length ? pcbEdgeKeys(ed.map(F => F.text)) : null; for (const F of PCB.files) if (F.role !== 'drill' && F.use !== 'edge') { F.geo = null; F.err = null; } }
  const todo = PCB.files.filter(F => !F.geo && F.use);
  for (let i = 0; i < todo.length; i++) { const F = todo[i], L = $('#pcbList');
    if (L && todo.length > 1) { L.innerHTML = '<p class="hint">' + trf('Lecture de {f} ({i}/{n})…', { f: pcbShort(F.name).replace(/</g, '&lt;'), i: i + 1, n: todo.length }) + '</p>'; await new Promise(r => setTimeout(r, 30)); }
    try { pcbLayerGeo(F); if (!F.geo.bb) F.use = ''; } catch (e) { F.err = e.message || String(e); F.use = ''; } }
}
/* nom affiché sans le début commun à tous les fichiers (« projet - CADCAM … » de Proteus, « projet- » de KiCad) */
function pcbShort(n) { const N = PCB.files.map(F => F.name); if (N.length < 2) return n; let p = N[0]; for (const m of N) while (p && !m.startsWith(p)) p = p.slice(0, -1); p = p.replace(/[^ _.-]*$/, ''); return p.length >= 4 && n.length > p.length + 2 ? n.slice(p.length) : n; }
function pcbRender() {
  const L = $('#pcbList'); if (!L) return;
  if (PCB.busy) L.innerHTML = '<p class="hint">' + tr('Lecture des fichiers…') + '</p>';
  else if (!PCB.files.length) L.innerHTML = '<p class="hint">' + tr('Aucun fichier. Choisissez le ZIP de fabrication ou les fichiers Gerber et Excellon, ou déposez-les ici.') + '</p>';
  else L.innerHTML = PCB.files.map((F, i) => {
    const g = F.geo, info = F.err ? tr('illisible') : !g ? tr(PCB_SEEN[F.role] || '') : !g.bb ? tr('couche vide') : F.role === 'drill' ? trf('{n} trou(s)', { n: g.holes.length }) + (g.slots.length ? ', ' + trf('{n} fente(s)', { n: g.slots.length }) : '') : F.promo ? tr('couche mécanique') : F.dup ? tr('contour retiré') : '';
    return '<div class="pcb-row"><span class="pcb-sw" style="background:' + (F.use ? PCB_COL[F.use] : 'transparent') + '"></span><span class="pcb-fn" title="' + F.name.replace(/"/g, '&quot;') + '">' + pcbShort(F.name).replace(/</g, '&lt;') + (info ? ' <i>' + info + '</i>' : '') + '</span><select data-i="' + i + '" aria-label="' + tr('Couche') + '"><option value="">' + tr('Ne pas importer') + '</option>' + PCB_USE.map(u => '<option value="' + u[0] + '"' + (F.use === u[0] ? ' selected' : '') + '>' + tr(u[1]) + '</option>').join('') + '</select></div>';
  }).join('');
  L.querySelectorAll('select').forEach(s => s.onchange = async () => { const F = PCB.files[+s.dataset.i], r = s.value;
    if (r && (r === 'drill') !== (F.role === 'drill')) { toast(r === 'drill' ? 'Ce fichier est un Gerber : il ne peut pas servir de perçages.' : 'Ce fichier est un Excellon : il ne contient que des perçages.'); s.value = F.use; return; }
    if (r && r !== 'drill' && F.role !== r) { F.role = r; F.geo = null; F.err = null; }
    F.use = r; F.promo = false; PCB.busy = true; await pcbGeoAll(); PCB.busy = false; if (r && F.geo && !F.geo.bb) F.use = ''; pcbRender(); });
  const on = PCB.files.filter(F => F.use && F.geo && F.geo.bb);
  $('#pcbMakeB').disabled = PCB.busy || !on.length; $('#pcbClear').disabled = PCB.busy || !PCB.files.length;
  $('#pcbF2').hidden = !on.some(F => F.use === 'cuBot' || F.use === 'silkBot');
  pcbDraw(on);
}
function pcbBB(on) { const e = on.filter(F => F.use === 'edge'), src = e.length ? e : on; let b = null; for (const F of src) { const q = F.geo.bb; b = b ? { x0: Math.min(b.x0, q.x0), y0: Math.min(b.y0, q.y0), x1: Math.max(b.x1, q.x1), y1: Math.max(b.y1, q.y1) } : { ...q }; } return b; }
function pcbDraw(on) {
  const cv2 = $('#pcbCv'), info = $('#pcbInfo'), c = cv2.getContext('2d'), W = cv2.clientWidth || 260, b = pcbBB(on);
  if (!b) { cv2.width = 1; cv2.height = 1; cv2.style.height = '0px'; info.textContent = ''; return; }
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0, H = Math.max(80, Math.min(420, W * bh / Math.max(bw, 1e-6))), dpr = devicePixelRatio || 1;
  cv2.style.height = H + 'px'; cv2.width = Math.round(W * dpr); cv2.height = Math.round(H * dpr);
  const s = Math.min((W - 12) / bw, (H - 12) / bh), ox = (W - bw * s) / 2, oy = (H - bh * s) / 2, X = x => (ox + (x - b.x0) * s) * dpr, Y = y => (oy + (b.y1 - y) * s) * dpr;
  c.fillStyle = getComputedStyle(cv2).backgroundColor || '#222'; c.fillRect(0, 0, cv2.width, cv2.height);
  const bg = c.fillStyle;
  for (const r of PCB_ORDER) for (const F of on.filter(F => F.use === r)) { const g = F.geo, col = PCB_COL[r];
    if (g.fill && g.fill.length) { c.beginPath(); for (const pp of g.fill) { pp.forEach((q, j) => j ? c.lineTo(X(q.X / SC), Y(q.Y / SC)) : c.moveTo(X(q.X / SC), Y(q.Y / SC))); c.closePath(); } c.globalAlpha = r === 'cuBot' ? 0.6 : 0.85; c.fillStyle = col; c.fill('evenodd'); c.globalAlpha = 1; }
    if (g.lines) { c.strokeStyle = col; c.lineWidth = Math.max(1, (r === 'edge' ? 1.5 : 1) * dpr); c.beginPath(); for (const it of g.lines) { const sh = refresh({ nodes: it.nodes, closed: it.closed }); sh.pts.forEach((p, j) => j ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1]))); if (it.closed) c.closePath(); } c.stroke(); }
    if (r === 'drill') { c.strokeStyle = col; c.lineWidth = dpr; for (const h of g.holes) { c.beginPath(); c.arc(X(h.x), Y(h.y), Math.max(1, h.d / 2 * s * dpr), 0, 2 * Math.PI); c.fillStyle = bg; c.fill(); c.stroke(); } for (const sl of g.slots) { c.beginPath(); c.moveTo(X(sl.a[0]), Y(sl.a[1])); c.lineTo(X(sl.b[0]), Y(sl.b[1])); c.lineCap = 'round'; c.lineWidth = sl.d * s * dpr; c.strokeStyle = bg; c.stroke(); c.lineWidth = dpr; c.lineCap = 'butt'; c.strokeStyle = col; } }
  }
  const nh = on.filter(F => F.use === 'drill').reduce((a, F) => a + F.geo.holes.length, 0), nd = new Set(on.filter(F => F.use === 'drill').flatMap(F => F.geo.holes.map(h => h.d.toFixed(2)))).size, f1 = v => LANG === 'fr' ? fr(v, 1) : v.toFixed(1);
  info.textContent = trf('Carte {w} × {h} mm', { w: f1(bw), h: f1(bh) }) + (nh ? ' · ' + trf('{n} trou(s), {d} diamètre(s)', { n: nh, d: nd }) : '');
}
function pcbSlotNodes(a, b, r) { const t = Math.atan2(b[1] - a[1], b[0] - a[0]); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) return ellipseNodes(a, r, r); return [...arcNodes(b, r, t - Math.PI / 2, Math.PI), ...arcNodes(a, r, t + Math.PI / 2, Math.PI)]; }
function pcbMake() {
  const on = PCB.files.filter(F => F.use && F.geo && F.geo.bb); if (!on.length) return;
  const b = pcbBB(on), bw = b.x1 - b.x0, bh = b.y1 - b.y0, st = S.stock, place = $('#pcbPlace').value, mg = on.some(F => F.use === 'cuBot') ? 12 : 5; /* double face : place pour les piges de centrage */
  if (place === 'fit') { st.w = +(bw + 2 * mg).toFixed(2); st.h = +(bh + 2 * mg).toFixed(2); st.t = Math.max(0.2, +$('#pcbTh').value || 1.6); syncStock(); if (typeof pjSummary === 'function') pjSummary(); }
  const dx = place === 'fit' ? mg - b.x0 : place === 'center' && bw <= st.w && bh <= st.h ? (st.w - bw) / 2 - b.x0 : -b.x0, dy = place === 'fit' ? mg - b.y0 : place === 'center' && bw <= st.w && bh <= st.h ? (st.h - bh) / 2 - b.y0 : -b.y0;
  const lay = r => { let l = S.layers.find(x => x.pcb === r); if (!l) { l = { id: uid(), name: PCB_NAME(r), visible: true, locked: false, color: PCB_COL[r], pcb: r }; S.layers.push(l); } l.visible = true; if (r === 'cuBot' || r === 'silkBot') l.face = 2; return l.id; };
  const mv = nd => { const c = cloneNode(nd); c.x += dx; c.y += dy; return c; };
  let n = 0, nh = 0; const roles = new Set(); S.sel.clear();
  for (const r of PCB_ORDER) for (const F of on.filter(F => F.use === r)) {
    const layer = lay(r), g = F.geo; roles.add(r);
    if (r === 'drill') { const by = new Map(); for (const h of g.holes) { const k = h.d.toFixed(3); if (!by.has(k)) by.set(k, uid()); if (mkShape(ellipseNodes([h.x + dx, h.y + dy], h.d / 2, h.d / 2), true, { g: by.get(k), layer })) { n++; nh++; } }
      for (const sl of g.slots) { const k = 'f' + sl.d.toFixed(3); if (!by.has(k)) by.set(k, uid()); if (mkShape(pcbSlotNodes([sl.a[0] + dx, sl.a[1] + dy], [sl.b[0] + dx, sl.b[1] + dy], sl.d / 2), true, { g: by.get(k), layer })) n++; } continue; }
    const grp = uid();
    for (const lp of loopsOf(g.fill || [])) if (mkShape(nodesFromPts(lp.map(p => [p[0] + dx, p[1] + dy])), true, { g: grp, layer })) n++;
    for (const it of g.lines || []) if (mkShape(it.nodes.map(mv), it.closed, { g: grp, layer })) n++;
  }
  /* les outils de la bibliothèque de l'utilisateur sont pris en priorité ; ceux qui manquent sont seulement proposés (bouton « Ajouter les outils manquants ») */
  const nLib = 0;
  commit(); renderLayers(); renderSel(); fit(); setTool('select'); pcbTpRender(); const miss = pcbMissing(); requestAnimationFrame(() => { const t = $('#pcbTpH'); if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  toast(trf('Circuit importé : {c} couche(s), {n} vecteur(s) dont {h} trou(s).', { c: roles.size, n, h: nh }) + (roles.has('cuBot') || roles.has('silkBot') ? ' ' + tr('Calques du dessous en F2 : projet double face.') : '') + (miss.length ? ' ' + trf('Outils manquants dans votre bibliothèque : {l} (bouton « Ajouter les outils manquants »).', { l: miss.map(x => x[5]).join(', ') }) : ''));
}

/* --- parcours du circuit : isolation (fraise conique), perçage par diamètre, détourage avec ponts --- */
const pcbCone = t => t.type === 'v' || t.type === 'engrave' || t.type === 'taper';
const pcbConeW = (t, d) => 2 * coneGeom({ ...libProjVals(t, projMat()), type: 'v' }).r(Math.max(0, d));
const pcbLib = f => (typeof LIB !== 'undefined' && LIB.tools ? LIB.tools : []).filter(f).sort((a, b) => a.dia - b.dia || (a.name || '').localeCompare(b.name || ''));
const pcbF = (v, d = 2) => LANG === 'fr' ? fr(v, d) : (+v).toFixed(d);
/* réglages de coupe pour le FR4 (machine de loisir) : remplacent ceux du matériau du projet sur l'outil du projet */
function pcbCut(t) {
  if (pcbCone(t)) return { rpm: 18000, feed: 200, plunge: 60, pass: 0.1 };
  if (t.type === 'drill') return { rpm: 18000, feed: t.dia <= 1.2 ? 60 : 80, plunge: t.dia <= 1.2 ? 60 : 80, pass: t.dia, peck: 0 };
  return { rpm: 18000, feed: t.dia < 1.5 ? 250 : 350, plunge: 60, pass: t.dia < 1.5 ? 0.4 : 0.6 };
}
/* outils de circuit imprimé ajoutés à la bibliothèque sur demande (dossier « Circuit imprimé ») */
const PCB_LIBT = [['pcb-v20-01', 'engrave', 3.175, 20, 0.1, 'Gravure circuit (20°, pointe 0,1 mm)'], ['pcb-v30-01', 'engrave', 3.175, 30, 0.1, 'Gravure circuit (30°, pointe 0,1 mm)'], ['pcb-v60-02', 'engrave', 3.175, 60, 0.2, 'Gravure circuit (60°, pointe 0,2 mm)'],
  ...[0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2, 2.5, 3, 3.2].map(d => ['pcb-drill-' + d, 'drill', d, 118, 0, 'Foret circuit (' + String(d).replace('.', ',') + ' mm)']), ['pcb-corn-1', 'flat', 1, 0, 0, 'Fraise maïs circuit (1 mm)'], ['pcb-corn-2', 'flat', 2, 0, 0, 'Fraise maïs circuit (2 mm)']];
/* outils de circuit imprimé qui manquent vraiment : un foret par diamètre de trou sans foret à ± 0,15 mm (ni fraise pour l'hélice), une fraise de gravure s'il n'y a aucune fraise conique, une fraise droite de 1 à 2 mm s'il n'y en a pas */
function pcbMissing() { const need = [], hav = id => LIB.tools.some(t => t.id === id);
  for (const h of pcbHoles()) if (!pcbDrillFor(h.d)) { const best = PCB_LIBT.filter(x => x[1] === 'drill').sort((a, b) => Math.abs(a[2] - h.d) - Math.abs(b[2] - h.d))[0]; if (best && !hav(best[0]) && !need.includes(best) && Math.abs(best[2] - h.d) <= 0.15) need.push(best); }
  if (S.layers.some(l => l.pcb === 'cuTop' || l.pcb === 'cuBot') && !pcbLib(pcbCone).length) need.push(PCB_LIBT[0]);
  if (!pcbLib(t => t.type === 'flat' && t.dia >= 0.9 && t.dia <= 2.5).length) need.push(PCB_LIBT.find(x => x[0] === 'pcb-corn-2'));
  return need.filter(Boolean); }
function pcbLibAdd(quiet, only) {
  if (!(only || pcbMissing()).length) { if (!quiet) toast(tr('Aucun outil ne manque : votre bibliothèque convient.')); return 0; }
  let g = LIB.groups.find(x => x.id === 'pcb-group'); if (!g) { g = { id: 'pcb-group', name: 'Circuit imprimé', parent: null, order: 9 }; LIB.groups.push(g); }
  let n = 0;
  const list = only || pcbMissing(); PCB_LIBT.forEach(([id, type, dia, angle, flat, name], i) => { if (LIB.tools.some(t => t.id === id) || !list.some(x => x[0] === id)) return; const t = { id, group: g.id, order: i, type, units: 'mm', dia, angle: angle || (type === 'drill' ? 118 : 90), flat, flutes: type === 'flat' ? 6 : type === 'drill' ? 2 : 1, notes: '', num: null, name, cut: {} };
    const c = pcbCut(t); for (const m of LIB.materials) t.cut[m.id] = { rpm: c.rpm, feed: c.feed, plunge: c.plunge, pass: c.pass, step: +(stepBase(t) * 0.4).toFixed(3), ...(type === 'drill' ? { peck: 0 } : {}) }; LIB.tools.push(t); n++; });
  for (const m of [PCB_TP.drill, PCB_TP.slot]) for (const k of Object.keys(m)) if (!m[k]) delete m[k]; /* les trous sans outil reprennent le nouveau foret ; les choix déjà faits restent */ for (const k of ['iso', 'edge', 'skT', 'clrT', 'pinT']) if (!PCB_TP[k]) PCB_TP[k] = ''; libSave(); if (typeof libRender === 'function' && $('#libModal') && !$('#libModal').hidden) libRender();
  if (!quiet) toast(n ? trf('{n} outil(s) ajouté(s) à la bibliothèque, dossier « Circuit imprimé ».', { n }) : tr('Aucun outil ne manque : votre bibliothèque convient.')); pcbTpRender(); return n;
}
const pcbLayer = r => S.layers.find(l => l.pcb === r);
const pcbShapes = r => { const l = pcbLayer(r); return l ? S.shapes.filter(s => s.layer === l.id) : []; };
function pcbHoles() { /* trous ronds du calque Perçages, rangés par diamètre */
  const by = new Map();
  for (const s of pcbShapes('drill')) { if (!s.closed) continue; const b = bbox([s]); if (Math.abs(b.w - b.h) > 0.02) continue; const k = (Math.round((b.w + b.h) / 2 * 100) / 100).toFixed(2); (by.get(k) || by.set(k, []).get(k)).push(s.id); }
  return [...by.entries()].map(([k, ids]) => ({ d: +k, k, ids })).sort((a, b) => a.d - b.d);
}
function pcbDrillFor(d) { /* foret le plus proche (± 0,15 mm), sinon fraise droite en hélice pour un grand trou */
  const dr = pcbLib(t => t.type === 'drill' && Math.abs(t.dia - d) <= 0.15).sort((a, b) => Math.abs(a.dia - d) - Math.abs(b.dia - d) || (/^pcb-/.test(a.id) - /^pcb-/.test(b.id)) || (a.dia >= d ? -1 : 1))[0]; if (dr) return dr.id; /* à égalité : les forets de l'utilisateur avant ceux du dossier « Circuit imprimé » */
  if (d >= 1.5) { const m = pcbLib(t => t.type === 'flat' && t.dia <= d * 0.75 && t.dia >= 0.5).pop(); if (m) return m.id; }
  return '';
}
const PCB_TP = { iso: '', isoD: 0.1, isoN: 2, isoO: 40, edge: '', tabN: 4, drill: {}, slot: {}, sk: false, skT: '', skD: 0.15, skClip: true, pin: true, pinD: 3, pinT: '', clr: false, clrT: '' };
/* choix de l'utilisateur gardés d'une fois sur l'autre (outils, profondeurs, options ; forets par diamètre) */
try { const o = JSON.parse(LS.get('copo.pcbTp') || 'null'); if (o) for (const k of Object.keys(PCB_TP)) if (o[k] !== undefined) PCB_TP[k] = o[k]; } catch { }
const pcbTpSave = () => { try { LS.set('copo.pcbTp', JSON.stringify(PCB_TP)); } catch { } };
/* fentes (perçages oblongs) du calque Perçages, rangées par largeur */
function pcbSlots() {
  const by = new Map();
  for (const s of pcbShapes('drill')) { if (!s.closed) continue; const b = bbox([s]); if (Math.abs(b.w - b.h) <= 0.02) continue; const c = centroid(s.pts); let m = Infinity; for (let i = 0, j = s.pts.length - 1; i < s.pts.length; j = i++) m = Math.min(m, segDist(c, s.pts[j], s.pts[i])); const k = (Math.round(2 * m * 100) / 100).toFixed(2); (by.get(k) || by.set(k, []).get(k)).push(s.id); }
  return [...by.entries()].map(([k, ids]) => ({ d: +k, k, ids })).sort((a, b) => a.d - b.d);
}
/* largeur de coupe d'une fraise conique de la bibliothèque, et isolation totale (passes côte à côte) */
const pcbIsoTot = () => { const t = LIB.tools.find(x => x.id === PCB_TP.iso); if (!t) return 0; const w = pcbConeW(t, PCB_TP.isoD); return w + (Math.max(1, Math.round(PCB_TP.isoN)) - 1) * w * Math.max(0.05, 1 - PCB_TP.isoO / 100); };
/* cuivre d'une face (contours Clipper) */
const pcbCuCP = r => { const L = baseLoops(pcbShapes(r)); return L.map(toCP); };
/* position des deux piges de centrage : sur l'axe de retournement, de part et d'autre de la carte */
function pcbPins() {
  const st = S.stock, sh = pcbShapes('edge').length ? pcbShapes('edge') : S.shapes.filter(s => { const l = layerOf(s); return l && /^(cu|silk|drill)/.test(l.pcb || ''); }); if (!sh.length) return null;
  const b = bbox(sh), r = PCB_TP.pinD / 2, off = r + 3, fy = st.flip === 'y';
  const P = fy ? [[st.w / 2, b.y0 - off], [st.w / 2, b.y1 + off]] : [[b.x0 - off, st.h / 2], [b.x1 + off, st.h / 2]];
  const ok = P.every(([x, y]) => x - r >= 0.5 && y - r >= 0.5 && x + r <= st.w - 0.5 && y + r <= st.h - 0.5);
  return { P, ok, r };
}
/* écarts trop étroits pour la fraise d'isolation : îlots de cuivre (contour + trous) élargis de la demi-largeur de coupe ; là où deux îlots élargis se recouvrent,
   la fraise ne passe pas et le cuivre reste relié (court-circuit). Renvoie les endroits (centres) et le plus petit écart trouvé */
let PCB_GAP = { key: '', pts: [], min: Infinity, n: 0 };
function pcbGapCheck(roles, w) {
  const sh = roles.flatMap(r => pcbShapes(r).filter(s => s.closed && s.pts && s.pts.length > 2).map(s => [r, s]));
  const key = roles.join() + '|' + w.toFixed(4) + '|' + sh.length + '|' + sh.reduce((a, [, s]) => a + s.pts.length, 0) + '|' + (sh[0] ? sh[0][1].id : '');
  if (PCB_GAP.key === key) return PCB_GAP; const res = { key, pts: [], min: Infinity, n: 0 }; PCB_GAP = res; if (!(w > 0) || !sh.length) return res;
  for (const role of roles) { const L = sh.filter(x => x[0] === role).map(x => x[1].pts); if (!L.length) continue;
    const outer = [], holes = []; for (const l of L) (area(l) >= 0 ? outer : holes).push(l); if (!outer.length) { outer.push(...holes.splice(0)); }
    const isl = outer.map(o => ({ o, h: [], bb: gapBB(o) })); for (const h of holes) { let best = null, ba = Infinity; for (const I of isl) { const a = Math.abs(area(I.o)); if (a < ba && pip(h[0], I.o)) { best = I; ba = a; } } if (best) best.h.push(h); }
    const r = w / 2 - 1e-3, T0 = performance.now(); for (const I of isl) { I.off = offLoops([I.o, ...I.h], r); I.ob = [I.bb[0] - r, I.bb[1] - r, I.bb[2] + r, I.bb[3] + r]; }
    isl.sort((a, b) => a.ob[0] - b.ob[0]);
    for (let i = 0; i < isl.length; i++) { if (performance.now() - T0 > 2500) { res.partial = true; break; } const A = isl[i]; for (let j = i + 1; j < isl.length; j++) { const B = isl[j]; if (B.ob[0] > A.ob[2]) break; if (B.ob[1] > A.ob[3] || B.ob[3] < A.ob[1]) continue;
      const X = cInterEO(A.off, B.off); if (!X.length) continue;
      for (const l of X) { if (Math.abs(area(l)) < 1e-6) continue; let cx = 0, cy = 0; for (const q of l) { cx += q[0]; cy += q[1]; } res.pts.push([cx / l.length, cy / l.length, role]); res.n++; }
      // plus petit écart entre ces deux îlots (sommets de l'un contre segments de l'autre)
      const sd = (p, P) => { let m = Infinity; for (const Q of P) for (let k = 0; k < Q.length; k++) { const a = Q[k], b = Q[(k + 1) % Q.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0; m = Math.min(m, Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1])); } return m; };
      const PA = [A.o, ...A.h], PB = [B.o, ...B.h]; for (const Q of PA) for (const p of Q) res.min = Math.min(res.min, sd(p, PB)); for (const Q of PB) for (const p of Q) res.min = Math.min(res.min, sd(p, PA)); } } }
  return res;
}
const gapBB = l => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of l) { if (q[0] < a) a = q[0]; if (q[1] < b) b = q[1]; if (q[0] > c) c = q[0]; if (q[1] > d) d = q[1]; } return [a, b, c, d]; };
function pcbTpRender() {
  const box = $('#pcbTp'); if (!box) return; const has = S.layers.some(l => l.pcb); box.hidden = !has; if (!has) return;
  const cones = pcbLib(pcbCone), flats = pcbLib(t => t.type === 'flat'), opt = (list, sel, none) => (none ? '<option value="">' + tr(none) + '</option>' : '') + list.map(t => '<option value="' + t.id + '"' + (t.id === sel ? ' selected' : '') + '>' + (t.name || '').replace(/</g, '&lt;') + '</option>').join('');
  if (!PCB_TP.iso || !cones.some(t => t.id === PCB_TP.iso)) { /* largeur de coupe la plus proche de 0,15 mm ; à égalité, les outils « circuit » */ const sc = t => Math.abs(pcbConeW(t, PCB_TP.isoD) - 0.15) + (/^pcb-/.test(t.id) ? 0.02 : 0) /* à égalité, les outils de l'utilisateur */, c = cones.slice().sort((a, b) => sc(a) - sc(b))[0]; PCB_TP.iso = c ? c.id : ''; }
  if (!PCB_TP.skT || !cones.some(t => t.id === PCB_TP.skT)) PCB_TP.skT = PCB_TP.iso;
  if (!PCB_TP.edge || !flats.some(t => t.id === PCB_TP.edge)) { const f = flats.filter(t => t.dia >= 0.9 && t.dia <= 2.5).sort((a, b) => Math.abs(a.dia - 1.5) - Math.abs(b.dia - 1.5) || (/^pcb-/.test(a.id) - /^pcb-/.test(b.id)))[0] || flats[0]; PCB_TP.edge = f ? f.id : ''; }
  if (!PCB_TP.clrT || !flats.some(t => t.id === PCB_TP.clrT)) { const f = flats.filter(t => t.dia >= 0.5 && t.dia <= 1.6).sort((a, b) => Math.abs(a.dia - 1) - Math.abs(b.dia - 1))[0] || flats[0]; PCB_TP.clrT = f ? f.id : ''; }
  if (!PCB_TP.pinT || !pcbLib(t => t.id === PCB_TP.pinT).length) PCB_TP.pinT = pcbDrillFor(PCB_TP.pinD);
  const cu = ['cuTop', 'cuBot'].filter(r => pcbShapes(r).length), holes = pcbHoles(), slots = pcbSlots(), edge = pcbShapes('edge').some(s => s.closed), silk = ['silkTop', 'silkBot'].some(r => pcbShapes(r).length), two = pcbShapes('cuBot').length > 0;
  const isoT = cones.find(t => t.id === PCB_TP.iso), w = isoT ? pcbConeW(isoT, PCB_TP.isoD) : 0, tot = pcbIsoTot();
  const miss = pcbMissing();
  $('#pcbIsoT').innerHTML = opt(cones, PCB_TP.iso, 'Pas d’isolation'); $('#pcbEdT').innerHTML = opt(flats, PCB_TP.edge, 'Pas de détourage'); $('#pcbSkT').innerHTML = opt(cones, PCB_TP.skT); $('#pcbClrT').innerHTML = opt(flats, PCB_TP.clrT);
  $('#pcbIsoInfo').textContent = !cu.length ? tr('Aucun cuivre importé.') : isoT ? trf('Largeur de coupe {w} mm à {d} mm de profondeur ; isolation de {t} mm autour du cuivre.', { w: pcbF(w, 3), d: pcbF(PCB_TP.isoD), t: pcbF(tot, 3) }) + (cu.length > 1 ? ' ' + tr('Dessus en face 1, dessous en face 2.') : '') : '';
  { const G = isoT && cu.length ? pcbGapCheck(cu, w) : { n: 0 }, el = $('#pcbIsoWarn'); if (el) { el.hidden = !G.n; if (G.n) el.textContent = '⚠ ' + trf('La fraise coupe {w} mm, mais {n} endroit(s) du circuit ont moins de {w} mm entre deux zones de cuivre (marqués en rouge) : le cuivre n’y sera pas séparé (risque de court-circuit). Écart le plus petit : {m} mm. Choisissez une pointe plus fine ou gravez moins profond.', { w: pcbF(w, 3), n: G.n, m: pcbF(G.min, 3) }); } draw(); }
  $('#pcbIsoRow').hidden = !cu.length; $('#pcbClrRow').hidden = !cu.length; $('#pcbClrOpt').hidden = !PCB_TP.clr; $('#pcbClrOn').checked = PCB_TP.clr;
  $('#pcbEdRow').hidden = !edge; $('#pcbEdNone').hidden = edge;
  $('#pcbSkRow').hidden = !silk; $('#pcbSkOpt').hidden = !PCB_TP.sk; $('#pcbSkOn').checked = PCB_TP.sk; $('#pcbSkClip').checked = PCB_TP.skClip; $('#pcbSkD').value = PCB_TP.skD;
  $('#pcbPinRow').hidden = !two; $('#pcbPinOpt').hidden = !PCB_TP.pin; $('#pcbPinOn').checked = PCB_TP.pin; $('#pcbPinD').value = PCB_TP.pinD;
  if (two) { const pp = pcbPins(), dl = pcbLib(t => t.type === 'drill' || (t.type === 'flat' && t.dia < PCB_TP.pinD)); $('#pcbPinT').innerHTML = opt(dl, PCB_TP.pinT, 'Ne pas percer'); $('#pcbPinInfo').textContent = !pp ? '' : pp.ok ? trf('Axe de retournement {a} : piges en {p}.', { a: S.stock.flip === 'y' ? 'Y' : 'X', p: pp.P.map(q => '(' + pcbF(q[0], 1) + ' ; ' + pcbF(q[1], 1) + ')').join(LANG === 'fr' ? ' et ' : ' and ') }) : tr('Pas assez de place sur le brut pour les piges : agrandissez le brut (marge de 12 mm conseillée) ou réduisez leur diamètre.'); }
  $('#pcbLibAddB').hidden = !miss.length; if (miss.length) $('#pcbLibAddB button').textContent = trf('Ajouter les outils manquants : {l}', { l: miss.map(x => tr(x[5])).join(', ') });
  const row = (k, d, n, sel, list, extra, slot) => '<div class="pcb-row"><span class="pcb-sw" style="background:' + PCB_COL.drill + '"></span><span class="pcb-fn">' + (slot ? trf('Fente de {d} mm', { d: pcbF(d) }) : 'Ø ' + pcbF(d) + ' mm') + ' <i>' + (slot ? trf('{n} fente(s)', { n }) : trf('{n} trou(s)', { n })) + extra + '</i></span><select data-' + (slot ? 's' : 'k') + '="' + k + '" aria-label="' + tr('Outil') + '">' + opt(list, sel, 'Ne pas percer') + '</select></div>';
  for (const m of [PCB_TP.drill, PCB_TP.slot]) for (const k of Object.keys(m)) if (m[k] && !LIB.tools.some(t => t.id === m[k])) delete m[k]; /* outil choisi qui n'existe plus : on repropose */
  $('#pcbDrList').innerHTML = holes.length || slots.length ? holes.map(h => { if (PCB_TP.drill[h.k] === undefined) PCB_TP.drill[h.k] = pcbDrillFor(h.d); const sel = PCB_TP.drill[h.k], list = pcbLib(t => t.type === 'drill' || (t.type === 'flat' && t.dia < h.d)), t = list.find(x => x.id === sel);
      return row(h.k, h.d, h.ids.length, sel, list, !t ? ' · ' + tr('aucun foret à ± 0,15 mm') : t.type === 'flat' ? ' · ' + tr('en hélice') : Math.abs(t.dia - h.d) > 0.051 ? ' · ' + trf('foret de {d}', { d: pcbF(t.dia) }) : ''); }).join('')
    + slots.map(h => { const list = pcbLib(t => t.type === 'flat' && t.dia <= h.d - 0.04); if (PCB_TP.slot[h.k] === undefined) { const m = list[list.length - 1]; PCB_TP.slot[h.k] = m ? m.id : ''; } return row(h.k, h.d, h.ids.length, PCB_TP.slot[h.k], list, ' · ' + tr('fraisée en poche'), true); }).join('') : '<p class="hint">' + tr('Aucun perçage importé.') + '</p>';
  $('#pcbDrList').querySelectorAll('select').forEach(s => s.onchange = () => { if (s.dataset.s) PCB_TP.slot[s.dataset.s] = s.value; else PCB_TP.drill[s.dataset.k] = s.value; pcbTpRender(); });
  pcbTpSave(); $('#pcbTpB').disabled = !(cu.length && isoT) && !holes.some(h => PCB_TP.drill[h.k]) && !slots.some(h => PCB_TP.slot[h.k]) && !(edge && PCB_TP.edge) && !(silk && PCB_TP.sk);
}
/* calque de calcul (vecteurs refaits à chaque création des parcours) */
function pcbWork(r, name, color, face) {
  let l = S.layers.find(x => x.pcb === r); if (!l) { l = { id: uid(), name: 'PCB · ' + tr(name), visible: true, locked: false, color, pcb: r }; S.layers.push(l); }
  l.face = face === 2 ? 2 : 1; const old = new Set(S.shapes.filter(s => s.layer === l.id).map(s => s.id)); if (old.size) { S.shapes = S.shapes.filter(s => !old.has(s.id)); for (const id of old) S.sel.delete(id); }
  return l;
}
/* lignes ouvertes hors d'une zone (Clipper, chemins ouverts) */
function pcbClipOpen(paths, zone) {
  if (!zone.length) return paths; const c = new ClipperLib.Clipper(), T = new ClipperLib.PolyTree();
  c.AddPaths(paths.map(toCP), ClipperLib.PolyType.ptSubject, false); c.AddPaths(zone, ClipperLib.PolyType.ptClip, true);
  c.Execute(ClipperLib.ClipType.ctDifference, T, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return ClipperLib.Clipper.OpenPathsFromPolyTree(T).map(fromCP).filter(l => l.length > 1 && l.reduce((a, q, i) => i ? a + hyp(l[i - 1], q) : 0, 0) > 0.05);
}
function pcbTpMake() {
  const th = Math.max(0.2, +$('#pcbTh').value || 1.6), two = pcbShapes('cuBot').length > 0, made = [], lt = id => LIB.tools.find(t => t.id === id), notes = [];
  const proj = t => { const pt = libToProject(t); Object.assign(pt, pcbCut(t)); return pt; };
  const mk = (key, type, ids, t, face, base, extra, ord, label) => { const tool = proj(t), p = { ...newForm(), type, vstart: 0, zrel: 1, ...extra, pcb: key, follow: !!(S.probe && S.probe.grids && S.probe.grids.length) }; /* plaque palpée : les parcours la suivent */ const tp = { id: uid(), name: label || tpAutoName(tpFn(type, p), base, tool, face), nameAuto: false, type, toolId: tool.id, shapeIds: ids, p, visible: true, face, _o: ord, _l: label }; made.push(tp); };
  const B = LANG === 'fr' ? { cu: 'pcb-cuivre', clr: 'pcb-nettoyage', sk: 'pcb-serigraphie', hole: 'pcb-trous-', slot: 'pcb-fentes-', pin: 'pcb-centrage', edge: 'pcb-contour' } : { cu: 'pcb-copper', clr: 'pcb-clearing', sk: 'pcb-silkscreen', hole: 'pcb-holes-', slot: 'pcb-slots-', pin: 'pcb-pins', edge: 'pcb-outline' };
  const keep = new Set(); /* clés des parcours à remplacer, même s'ils ne sont pas recréés (option décochée) */
  /* 1. piges de centrage (double face), percées en premier */
  const pinL = S.layers.find(l => l.pcb === 'pins'); if (pinL) { S.shapes = S.shapes.filter(s => s.layer !== pinL.id); } keep.add('pins');
  if (two && PCB_TP.pin) { const pp = pcbPins(), t = lt(PCB_TP.pinT);
    if (pp && pp.ok && t) { const l = pcbWork('pins', 'Centrage', '#e8590c', 1), ids = pp.P.map(q => mkShape(ellipseNodes(q, pp.r, pp.r), true, { layer: l.id })).filter(Boolean).map(s => s.id); mk('pins', 'drill', ids, t, 1, B.pin, { depth: +(th + 3).toFixed(2), helixHoles: t.type === 'flat', peck: t.type === 'drill' ? 1 : 0, dwell: 0 }, 0, trf('Centrage (piges Ø{d})', { d: pcbF(PCB_TP.pinD, 1) })); }
    else notes.push(tr(!t ? 'Piges : choisissez un outil.' : 'Piges : pas assez de place sur le brut.')); }
  else if (pinL) S.layers = S.layers.filter(l => l !== pinL);
  /* 2. isolation, nettoyage du cuivre, gravure de la sérigraphie, par face */
  const isoT = lt(PCB_TP.iso), tot = pcbIsoTot(), edgeL = baseLoops(pcbShapes('edge'));
  for (const [r, f, sr] of [['cuTop', 1, 'silkTop'], ['cuBot', 2, 'silkBot']]) {
    const sh = pcbShapes(r), ids = sh.map(s => s.id), tag = r === 'cuTop' ? 'Top' : 'Bot'; keep.add('iso-' + r).add('clr-' + r).add('silk-' + sr);
    if (isoT && ids.length) mk('iso-' + r, 'profile', ids, isoT, f, B.cu, { side: 'out', coneW: true, npass: Math.max(1, Math.round(PCB_TP.isoN)), over: PCB_TP.isoO, depth: PCB_TP.isoD, pass: PCB_TP.isoD, allow: 0, tabs: false }, 1, tr(f === 1 ? 'Cuivre dessus – isolation des pistes' : 'Cuivre dessous – isolation des pistes'));
    const clrT = lt(PCB_TP.clrT);
    if (PCB_TP.clr && clrT && ids.length) { /* tout le cuivre sauf pistes et pastilles (+ un peu moins que l'isolation, pour que les deux se recouvrent) */
      const cu = pcbCuCP(r), keepZ = cOffset(cu, Math.max(0.02, (tot || 0.1) * 0.7)), area0 = edgeL.length ? cOffset(edgeL.map(toCP), -0.05) : cOffset(cu, 1.5), zone = loopsOf(cBool(ClipperLib.ClipType.ctDifference, area0, keepZ));
      const l = pcbWork('clr' + tag, 'Cuivre à enlever', '#b08968', f), zids = zone.map(lp => mkShape(nodesFromPts(lp), true, { layer: l.id })).filter(Boolean).map(s => s.id);
      if (zids.length) mk('clr-' + r, 'pocket', zids, clrT, f, B.clr, { depth: PCB_TP.isoD, pass: PCB_TP.isoD, allow: 0, strategy: 'rings', dir: 'climb' }, 2, tr(f === 1 ? 'Cuivre dessus – cuivre inutile enlevé' : 'Cuivre dessous – cuivre inutile enlevé'));
    } else { const l = S.layers.find(x => x.pcb === 'clr' + tag); if (l) { S.shapes = S.shapes.filter(s => s.layer !== l.id); S.layers = S.layers.filter(x => x !== l); } }
    const skT = lt(PCB_TP.skT), ssh = pcbShapes(sr);
    if (PCB_TP.sk && skT && ssh.length) { /* sérigraphie : lignes médianes, coupées là où la gravure toucherait le cuivre de la même face */
      const lines = ssh.filter(s => s.pts.length > 1).map(s => s.closed ? [...s.pts, s.pts[0]] : s.pts), wS = pcbConeW(skT, PCB_TP.skD);
      const kept = PCB_TP.skClip && ids.length ? pcbClipOpen(lines, cOffset(pcbCuCP(r), wS / 2 + 0.1)) : lines;
      const l = pcbWork('sk' + tag, 'Sérigraphie à graver', '#cfd4da', f), sids = kept.map(pl => mkShape(nodesFromPts(pl), false, { layer: l.id })).filter(Boolean).map(s => s.id);
      if (sids.length) mk('silk-' + sr, 'profile', sids, skT, f, B.sk, { side: 'on', openSide: 'on', depth: PCB_TP.skD, pass: PCB_TP.skD, allow: 0, tabs: false }, 3, tr(f === 1 ? 'Sérigraphie dessus' : 'Sérigraphie dessous'));
      if (PCB_TP.skClip && ids.length && kept.length < lines.length * 0.3) notes.push(tr('Sérigraphie presque entièrement sur le cuivre : peu de lignes gravées.'));
    } else { const l = S.layers.find(x => x.pcb === 'sk' + tag); if (l) { S.shapes = S.shapes.filter(s => s.layer !== l.id); S.layers = S.layers.filter(x => x !== l); } }
  }
  /* 3. perçages par diamètre, puis fentes en poche */
  for (const h of pcbHoles()) { keep.add('drill-' + h.k); const t = lt(PCB_TP.drill[h.k]); if (!t) continue; mk('drill-' + h.k, 'drill', h.ids, t, 1, B.hole + h.k.replace('.', '_'), { depth: +(th + (t.type === 'flat' ? 0.2 : 0.3)).toFixed(2), helixHoles: t.type === 'flat', peck: 0, dwell: 0 }, 4, trf(h.ids.length > 1 ? (t.type === 'flat' ? 'Perçage Ø{d} ({n} trous, en hélice)' : 'Perçage Ø{d} ({n} trous)') : (t.type === 'flat' ? 'Perçage Ø{d} (1 trou, en hélice)' : 'Perçage Ø{d} (1 trou)'), { d: pcbF(h.d), n: h.ids.length })); }
  for (const h of pcbSlots()) { keep.add('slot-' + h.k); const t = lt(PCB_TP.slot[h.k]); if (!t) continue; mk('slot-' + h.k, 'pocket', h.ids, t, 1, B.slot + h.k.replace('.', '_'), { depth: +(th + 0.2).toFixed(2), allow: 0, strategy: 'rings', dir: 'climb' }, 5, trf('Fentes de {d} mm ({n})', { d: pcbF(h.d), n: h.ids.length })); }
  /* 4. détourage, en dernier (face 2 s'il y a un dessous) */
  const edT = lt(PCB_TP.edge), eIds = pcbShapes('edge').filter(s => s.closed).map(s => s.id), tN = Math.max(0, Math.round(+$('#pcbTabN').value || 0)); keep.add('edge');
  if (edT && eIds.length) mk('edge', 'profile', eIds, edT, two ? 2 : 1, B.edge, { side: 'out', depth: +(th + 0.2).toFixed(2), allow: 0, tabs: tN > 0, tabN: tN || 4, tabL: 2.5, tabH: +Math.min(0.6, th / 2).toFixed(2), tabMode: 'auto', tabShape: 'rect' }, 9, tr('Contour – détourage de la carte'));
  S.tps = S.tps.filter(t => !(t.p && t.p.pcb && keep.has(t.p.pcb)));
  if (!made.length) { commit(); renderLayers(); draw(); toast(tr('Aucun parcours à créer : choisissez au moins un outil.')); return; }
  made.sort((a, b) => a.face - b.face || a._o - b._o); made.forEach((t, i) => { if (t._l) t.name = (i + 1) + ' · PCB ' + t._l + (two ? ' · F' + t.face : ''); delete t._o; delete t._l; }); /* noms numérotés dans l'ordre d'usinage */ /* face 1 puis face 2 : un seul retournement */
  S.tps.push(...made); made.forEach(computeTP);
  commit(); gcDirty = true; renderTools(); renderLayers(); renderTpList(); draw(); if (typeof rvReq === 'function') rvReq();
  const bad = made.filter(t => t.err);
  toast(trf('{n} parcours créé(s), dans l’ordre d’usinage.', { n: made.length }) + (two ? ' ' + tr('Face 1 : centrage, dessus et perçages ; face 2 : dessous et détourage.') : '') + (notes.length ? ' ' + notes.join(' ') : '') + (bad.length ? ' ' + trf('À vérifier : {l}.', { l: bad.map(t => t.name).join(', ') }) : ''));
}
for (const [id, k] of [['#pcbIsoD', 'isoD'], ['#pcbIsoN', 'isoN'], ['#pcbIsoO', 'isoO']]) { const el = $(id); el.value = PCB_TP[k]; el.addEventListener('change', () => { const v = +el.value; if (isFinite(v) && v >= 0) PCB_TP[k] = v; el.value = PCB_TP[k]; pcbTpRender(); }); }
$('#pcbIsoT').onchange = e => { PCB_TP.iso = e.target.value; pcbTpRender(); };
$('#pcbSkT').onchange = e => { PCB_TP.skT = e.target.value; pcbTpRender(); }; $('#pcbClrT').onchange = e => { PCB_TP.clrT = e.target.value; pcbTpRender(); }; $('#pcbPinT').onchange = e => { PCB_TP.pinT = e.target.value; pcbTpRender(); };
for (const [id, k] of [['#pcbSkOn', 'sk'], ['#pcbSkClip', 'skClip'], ['#pcbPinOn', 'pin'], ['#pcbClrOn', 'clr']]) $(id).onchange = e => { PCB_TP[k] = e.target.checked; pcbTpRender(); };
for (const [id, k, lo] of [['#pcbSkD', 'skD', 0.02], ['#pcbPinD', 'pinD', 1]]) $(id).addEventListener('change', e => { const v = +e.target.value; if (v >= lo) { PCB_TP[k] = v; if (k === 'pinD') PCB_TP.pinT = ''; } pcbTpRender(); }); $('#pcbEdT').onchange = e => { PCB_TP.edge = e.target.value; pcbTpRender(); };
$('#fPcb').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) pcbAdd(f); };
{ const w = $('#pcbWin'); w.addEventListener('dragover', e => { if ([...(e.dataTransfer.items || [])].some(i => i.kind === 'file')) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; w.classList.add('pcb-drop'); } });
  w.addEventListener('dragleave', e => { if (!w.contains(e.relatedTarget)) w.classList.remove('pcb-drop'); });
  w.addEventListener('drop', e => { w.classList.remove('pcb-drop'); const f = [...(e.dataTransfer.files || [])]; if (!f.length) return; e.preventDefault(); e.stopPropagation(); pcbAdd(f); }); }

// ---------- pavé tactile et molette (2D et 3D) : défini avant les écouteurs de la souris qui s'en servent dès le chargement ----------
/* pavé tactile du Mac (habitudes de Photoshop, Illustrator, Fusion 360, Archicad) : glisser à deux doigts = déplacer la vue, pincer = zoom,
   Maj + deux doigts = tourner en 3D. La molette d'une souris zoome toujours, et rien ne change hors Mac (réglage « Pavé tactile (Mac) » pour revenir au zoom). */
const IS_MAC = typeof navigator !== 'undefined' && [navigator.userAgentData && navigator.userAgentData.platform, navigator.platform, navigator.userAgent].some(v => /Mac|iPhone|iPad/i.test(v || ''));
let WHK = { k: null, t: 0 };
function wheelKind(e) { if (e.ctrlKey) return 'zoom'; /* pincement (Chrome, Firefox, Edge) ou Ctrl + molette */
  if (!IS_MAC || (LS.get('copo.trackpad') || 'mac') !== 'mac') return 'zoom';
  const now = performance.now(); if (WHK.k && now - WHK.t < 250) { WHK.t = now; return WHK.k; } /* un même geste garde son type (inertie comprise) */
  const tp = e.deltaX !== 0 || (e.deltaMode === 0 && (!e.wheelDeltaY || Math.abs(e.wheelDeltaY + 3 * e.deltaY) < 2)); /* molette : crans (lignes, ou multiples de 120) ; pavé : petits pas continus */
  WHK = { k: tp ? 'pan' : 'zoom', t: now }; return WHK.k; }
/* vue 3D : déplacement et rotation au pavé tactile (mêmes calculs que le glisser à la souris) */
function camPanPx(ST, c, dx, dy) { const k = ST.dist / c.clientHeight * 0.75, cy = Math.cos(ST.yaw), sy_ = Math.sin(ST.yaw), sp = Math.sin(ST.pitch), right = [-sy_, cy, 0], up = [-cy * sp, -sy_ * sp, Math.cos(ST.pitch)]; for (let i = 0; i < 3; i++) ST.tgt[i] += (-dx * right[i] + dy * up[i]) * k; }
function wheel3d(ST, e, c, dmin, dmax) { if (wheelKind(e) === 'zoom') { camZoom(ST, e, c, ST.mvp, Math.exp(e.deltaY * (e.ctrlKey && Math.abs(e.deltaY) < 40 ? 0.01 : 0.0012)), dmin, dmax); return; }
  if (e.shiftKey) camOrbit(ST, e.deltaX * 0.006, -e.deltaY * 0.006); else camPanPx(ST, c, -e.deltaX, -e.deltaY); }
/* Safari : le pincement arrive en « gesture » (pas en molette) */
function gesturePinch(el, onScale) { let s0 = 1; el.addEventListener('gesturestart', e => { e.preventDefault(); s0 = 1; }); el.addEventListener('gesturechange', e => { e.preventDefault(); const k = Math.pow(e.scale / s0, 2); s0 = e.scale; if (k > 0 && isFinite(k)) onScale(k, e); /* Safari : zoom deux fois plus ample que l'écartement des doigts */ }); el.addEventListener('gestureend', e => e.preventDefault()); }
