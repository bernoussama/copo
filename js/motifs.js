// ---------- Motifs vectoriels (1.748) : texture vectorielle, lignes de niveau, pointillisme et trame, puzzle, bordure, grille perforée ----------
// Chaque motif produit des vecteurs ordinaires ({nodes, closed}), regroupés, sur le calque actif. Aucun parcours n'est touché.
const MV = { tab: 'tex', v: {}, out: null, t: 0, fc: new Map(), err: '' };
const mvRnd = seed => { let a = (Math.round(seed) * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const MV_TABS = [['tex', 'Texture'], ['iso', 'Lignes de niveau'], ['dot', 'Pointillisme'], ['puz', 'Puzzle'], ['bord', 'Bordure'], ['grid', 'Grille perforée']];
// réglages : [clé, libellé, type, défaut, a, b, c] ; n = nombre [mini, pas, maxi] ; s = liste [[valeur, libellé]…] ; c = case ; src = source de niveaux de gris
const MV_F = {
  tex: [['pat', 'Motif', 's', 'traits', [['traits', 'Traits aléatoires (façon gouge)'], ['ondes', 'Ondes'], ['hachures', 'Hachures'], ['ecailles', 'Écailles'], ['voronoi', 'Cellules (Voronoï)'], ['truchet', 'Truchet (arcs)'], ['spirale', 'Spirale'], ['cercles', 'Cercles concentriques']]],
    ['esp', 'Écart entre les lignes (mm)', 'n', 4, 0.5, 0.1, 40], ['lg', 'Longueur d’un trait ou d’une onde (mm)', 'n', 18, 2, 0.5, 120], ['amp', 'Ondulation (mm)', 'n', 1, 0, 0.1, 20], ['var', 'Variation', 'n', 0.5, 0, 0.05, 1], ['ang', 'Angle (°)', 'n', 0, -90, 1, 90],
    ['cross', 'Hachures croisées dans les zones sombres', 'c', false], ['src', 'Densité selon', 'src', ''], ['inv', 'Inverser la densité', 'c', false], ['guide', 'Suivre la courbe guide (le dernier vecteur sélectionné, ouvert)', 'c', false], ['seed', 'Tirage', 'n', 1, 1, 1, 99]],
  iso: [['src', 'Source', 'src', 'auto'], ['zoom', 'Agrandir la texture', 'n', 4, 1, 0.5, 12], ['n', 'Nombre de niveaux', 'n', 10, 2, 1, 60], ['lis', 'Lissage', 'n', 2, 0, 1, 8], ['fer', 'Zones fermées (une couche par niveau, à empiler)', 'c', true], ['min', 'Longueur mini d’une ligne (mm)', 'n', 3, 0, 0.5, 50], ['inv', 'Inverser (le clair en bas)', 'c', false], ['fin', 'Finesse', 'n', 300, 100, 20, 800]],
  dot: [['mode', 'Rendu', 's', 'trame', [['trame', 'Trame : cercles de taille variable'], ['points', 'Pointillisme : points de même taille'], ['lignes', 'Lignes d’épaisseur variable']]], ['src', 'Image', 'src', ''], ['pas', 'Pas (mm)', 'n', 4, 0.5, 0.1, 30], ['dmin', 'Taille mini (mm)', 'n', 0.3, 0, 0.05, 10], ['dmax', 'Taille maxi (mm)', 'n', 3.6, 0.1, 0.05, 30], ['ang', 'Angle (°)', 'n', 45, -90, 1, 90], ['gam', 'Contraste', 'n', 1, 0.3, 0.05, 3], ['inv', 'Inverser (les clairs pleins)', 'c', false], ['seed', 'Tirage', 'n', 1, 1, 1, 99]],
  puz: [['cols', 'Colonnes', 'n', 5, 1, 1, 40], ['rows', 'Rangées', 'n', 4, 1, 1, 40], ['tab', 'Taille des tenons (%)', 'n', 20, 10, 1, 30], ['jit', 'Irrégularité (%)', 'n', 4, 0, 1, 13], ['bord', 'Créer aussi le contour', 'c', true], ['seed', 'Tirage', 'n', 1, 1, 1, 99]],
  bord: [['motif', 'Motif', 's', 'grecque', [['grecque', 'Grecque'], ['perles', 'Perles'], ['vagues', 'Vagues'], ['entrelacs', 'Entrelacs'], ['cordage', 'Cordage'], ['chevrons', 'Chevrons'], ['denticules', 'Denticules'], ['filets', 'Double filet']]],
    ['lw', 'Largeur de la bordure (mm)', 'n', 10, 1, 0.5, 100], ['pas', 'Pas du motif (mm)', 'n', 12, 1, 0.5, 200], ['marge', 'Marge depuis le bord (mm)', 'n', 4, -50, 0.5, 100], ['coin', 'Arrondi des coins (mm)', 'n', 8, 0, 0.5, 50], ['fit', 'Ajuster le pas pour boucler le tour', 'c', true]],
  grid: [['forme', 'Forme des trous', 's', 'rond', [['rond', 'Rond'], ['hexa', 'Hexagone'], ['carre', 'Carré'], ['losange', 'Losange'], ['fente', 'Fente']]], ['d', 'Taille d’un trou (mm)', 'n', 5, 0.5, 0.1, 100], ['pas', 'Pas entre les centres (mm)', 'n', 7, 0.5, 0.1, 200], ['lf', 'Longueur d’une fente (mm)', 'n', 20, 1, 0.5, 300],
    ['disp', 'Disposition', 's', 'quinc', [['quinc', 'En quinconce'], ['carre', 'En carré']]], ['ang', 'Angle (°)', 'n', 0, -90, 1, 90], ['marge', 'Marge depuis le bord (mm)', 'n', 5, 0, 0.5, 100], ['src', 'Taille selon une image', 'src', '']],
};
const MV_HINT = {
  tex: 'Remplit les vecteurs fermés sélectionnés (sinon tout le brut). À graver avec une fraise boule ou en V, parcours « Sur la ligne ».',
  iso: 'Courbes de niveau d’une texture, d’une image ou du relief, dans la sélection fermée, l’image choisie ou le brut. Zones fermées : chaque niveau devient une couche à découper (carte topographique).',
  dot: 'Transforme une image du dessin en cercles ou en lignes, à graver en V ou à percer. Les zones sombres donnent les plus gros points.',
  puz: 'Découpe la sélection fermée (sinon le brut) en pièces à tenons. Parcours Profil « Sur la ligne » avec une fraise fine.',
  bord: 'Répète un motif le long des vecteurs sélectionnés (fermés ou ouverts), sinon autour du brut. Marge positive : vers l’intérieur.',
  grid: 'Perce une grille de trous dans les vecteurs fermés sélectionnés (sinon le brut), en gardant une marge au bord. Grilles de haut-parleur, panneaux décoratifs.',
};
function mvDef(tab) { const o = {}; for (const f of MV_F[tab]) o[f[0]] = f[3]; return o; }
function mvVals() { const t = MV.tab; if (!MV.v[t]) MV.v[t] = mvDef(t); return MV.v[t]; }
// ---------- sources de niveaux de gris : texture de la bibliothèque, image du dessin, relief ----------
function mvSrcOpts(withNone) { const o = []; if (withNone) o.push(['', tr('Aucune (uniforme)')]); for (const im of S.images || []) o.push(['img:' + im.id, trf('Image « {n} »', { n: im.name })]); if (S.relief && S.relief.items && S.relief.items.length) o.push(['rel', tr('Le relief')]); TEX_LIB.forEach((L, i) => o.push(['tex:' + i, trf('Texture « {n} »', { n: tr(L.n) })])); return o; }
function mvField(spec, bb, res, zoom) { zoom = Math.max(1, +zoom || 1); // fonction (x, y) -> 0..1 (clair / haut = 1), null : image en cours de lecture
  if (!spec) return null; const key = spec + '|' + [bb.x0, bb.y0, bb.w, bb.h].map(v => v.toFixed(2)).join(',') + '|' + res + '|' + zoom + '|' + TEXIMG.ver; const c = MV.fc.get(key); if (c) return c; let f = null;
  if (spec.startsWith('img:')) { const im = (S.images || []).find(x => x.id === spec.slice(4)); if (!im) return 'none'; const D = TEXIMG.map.get(im.id); if (!D) { texImgGet(im.name); return 'wait'; }
    const r = (im.rot || 0) * Math.PI / 180, cu = Math.cos(r), su = Math.sin(r);
    f = (x, y) => { const dx = x - im.x, dy = y - im.y; let a = dx * cu + dy * su, b = -dx * su + dy * cu; if (im.fx) a = -a; if (im.fy) b = -b; const s = a / im.w + 0.5, t = 0.5 - b / im.h; if (s < 0 || s > 1 || t < 0 || t > 1) return NaN; return mvBil(D.d, D.w, D.h, s * (D.w - 1), t * (D.h - 1)); }; }
  else if (spec.startsWith('tex:')) { const L = TEX_LIB[+spec.slice(4)]; if (!L) return 'none'; const R = texRun(L.src, { res, W: bb.w / zoom, H: bb.h / zoom }); f = (x, y) => mvBil(R.f, R.nx, R.ny, Math.max(0, Math.min(1, (x - bb.x0) / bb.w)) * (R.nx - 1), Math.max(0, Math.min(1, (bb.y1 - y) / bb.h)) * (R.ny - 1)); }
  else if (spec === 'rel') { const R = reliefCompose(Math.max(0.05, Math.max(S.stock.w, S.stock.h) / res), true); const lo = R.min, sp = Math.max(1e-6, R.max - R.min);
    f = (x, y) => { const i = Math.max(0, Math.min(R.nx - 1.001, (x - R.ox) / R.cx)), j = Math.max(0, Math.min(R.ny - 1.001, (y - R.oy) / R.cy)), q = Math.floor(j) * R.nx + Math.floor(i); if (R.M && !R.M[q]) return 0; return (mvBil(R.H, R.nx, R.ny, i, j) - lo) / sp; }; }
  if (MV.fc.size > 12) MV.fc.clear(); MV.fc.set(key, f); return f;
}
function mvBil(d, w, h, x, y) { const i = Math.min(w - 2, Math.max(0, Math.floor(x))), j = Math.min(h - 2, Math.max(0, Math.floor(y))), u = Math.min(1, Math.max(0, x - i)), v = Math.min(1, Math.max(0, y - j)), q = j * w + i; if (w < 2 || h < 2) return d[0]; return (d[q] * (1 - u) + d[q + 1] * u) * (1 - v) + (d[q + w] * (1 - u) + d[q + w + 1] * u) * v; }
// ---------- zone : vecteurs fermés sélectionnés, sinon image choisie ou brut ----------
function mvRegion(excl, imgSpec) {
  const cl = selShapes().filter(s => s.closed && s.pts.length > 2 && s !== excl); let loops, from;
  if (cl.length) { loops = baseLoops(cl); from = 'sel'; }
  else if (imgSpec && imgSpec.startsWith('img:') && (S.images || []).some(x => x.id === imgSpec.slice(4))) { const im = S.images.find(x => x.id === imgSpec.slice(4)); loops = [imgFrame(im).corners]; from = 'img'; }
  else { const w = S.stock.w, h = S.stock.h; loops = [[[0, 0], [w, 0], [w, h], [0, h]]]; from = 'stock'; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const l of loops) for (const p of l) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return { loops, from, bb: { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }, inside: pipIndex(loops) };
}
// ---------- outils géométriques ----------
const mvLine = pts => ({ nodes: nodesFromPts(pts), closed: false }), mvLoop = pts => ({ nodes: nodesFromPts(pts), closed: true });
function mvClipOpen(lines, loops) { if (!lines.length) return []; const c = new ClipperLib.Clipper(); for (const l of lines) if (l.length > 1) c.AddPath(toCP(l), ClipperLib.PolyType.ptSubject, false); c.AddPaths(loops.map(toCP), ClipperLib.PolyType.ptClip, true); const T = new ClipperLib.PolyTree(); c.Execute(ClipperLib.ClipType.ctIntersection, T, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftEvenOdd); return ClipperLib.Clipper.OpenPathsFromPolyTree(T).map(fromCP).filter(l => l.length > 1); }
function mvClipClosed(polys, loops, op) { if (!polys.length) return []; const c = new ClipperLib.Clipper(); c.AddPaths(polys.map(toCP), ClipperLib.PolyType.ptSubject, true); c.AddPaths(loops.map(toCP), ClipperLib.PolyType.ptClip, true); const r = []; c.Execute(op || ClipperLib.ClipType.ctIntersection, r, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftEvenOdd); return r.map(fromCP).filter(l => l.length > 2 && Math.abs(area(l)) > 1e-4); }
function mvRot(p, c, a) { const co = Math.cos(a), si = Math.sin(a), x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * co - y * si, c[1] + x * si + y * co]; }
function mvDP(P, tol) { if (P.length < 3) return P; const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = -1, mi = -1; const A = P[a], B = P[b], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) { const p = P[i]; let d; if (L2 < 1e-18) d = Math.hypot(p[0] - A[0], p[1] - A[1]); else { const t = Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / L2)); d = Math.hypot(p[0] - A[0] - t * dx, p[1] - A[1] - t * dy); } if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return P.filter((_, i) => keep[i]); }
function mvChaikin(P, closed, n) { for (let k = 0; k < n; k++) { const Q = [], m = P.length; if (m < 3) return P; if (!closed) Q.push(P[0]); for (let i = 0; i < (closed ? m : m - 1); i++) { const a = P[i], b = P[(i + 1) % m]; Q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]); } if (!closed) Q.push(P[m - 1]); P = Q; } return P; }
const mvLen = P => { let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return L; };
function mvChain(segs, eps) { // segments [[a, b]] -> polylignes jointes aux extrémités communes (nœuds de degré 2)
  const k = p => Math.round(p[0] / eps) + ',' + Math.round(p[1] / eps), adj = new Map(), used = new Uint8Array(segs.length), out = [];
  segs.forEach((s, i) => { for (const e of [0, 1]) { const q = k(s[e]); if (!adj.has(q)) adj.set(q, []); adj.get(q).push(i); } });
  const next = (p, i) => { const L = adj.get(k(p)); if (!L || L.length !== 2) return -1; const j = L[0] === i ? L[1] : L[0]; return used[j] ? -1 : j; };
  for (let i = 0; i < segs.length; i++) { if (used[i]) continue; used[i] = 1; let P = [segs[i][0], segs[i][1]];
    for (const dir of [1, 0]) { let cur = i, end = dir ? P[P.length - 1] : P[0]; for (;;) { const j = next(end, cur); if (j < 0) break; used[j] = 1; const s = segs[j], far = k(s[0]) === k(end) ? s[1] : s[0]; if (dir) P.push(far); else P.unshift(far); end = far; cur = j; } }
    const closed = P.length > 3 && k(P[0]) === k(P[P.length - 1]); if (closed) P.pop(); out.push({ P, closed }); }
  return out; }
// lignes de niveau (carrés marchants) sur une grille X[i], Y[j], G[j*nx+i]
function mvIso(G, X, Y, lv) { const nx = X.length, ny = Y.length, segs = [];
  const pt = (i0, j0, i1, j1) => { const a = G[j0 * nx + i0], b = G[j1 * nx + i1], t = Math.abs(b - a) < 1e-12 ? 0.5 : (lv - a) / (b - a); return [X[i0] + (X[i1] - X[i0]) * t, Y[j0] + (Y[j1] - Y[j0]) * t]; };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = G[j * nx + i], b = G[j * nx + i + 1], c = G[(j + 1) * nx + i + 1], d = G[(j + 1) * nx + i], m = (a > lv ? 1 : 0) | (b > lv ? 2 : 0) | (c > lv ? 4 : 0) | (d > lv ? 8 : 0); if (!m || m === 15) continue;
    const E = [() => pt(i, j, i + 1, j), () => pt(i + 1, j, i + 1, j + 1), () => pt(i, j + 1, i + 1, j + 1), () => pt(i, j, i, j + 1)], ctr = (a + b + c + d) / 4 > lv;
    const T = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: ctr ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[0, 2]], 10: ctr ? [[3, 0], [1, 2]] : [[0, 1], [2, 3]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[3, 0]] }[m];
    for (const [p, q] of T) segs.push([E[p](), E[q]()]); }
  const ex = Math.max(1e-7, (X[nx - 1] - X[0]) * 1e-7); return mvChain(segs, ex); }
// ---------- 1. texture vectorielle ----------
function mvGuideField(g, bb, n) { // distance au guide et abscisse curviligne du point le plus proche, sur une grille
  const P = g.pts, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const nx = Math.max(8, Math.round(n * bb.w / Math.max(bb.w, bb.h))), ny = Math.max(8, Math.round(n * bb.h / Math.max(bb.w, bb.h))), X = [], Y = [], D = new Float32Array(nx * ny), Sx = new Float32Array(nx * ny);
  for (let i = 0; i < nx; i++) X.push(bb.x0 + bb.w * i / (nx - 1)); for (let j = 0; j < ny; j++) Y.push(bb.y0 + bb.h * j / (ny - 1));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = X[i], y = Y[j]; let bd = Infinity, bs = 0; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t = L2 > 1e-18 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0, d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); if (d < bd) { bd = d; bs = cum[k - 1] + t * Math.sqrt(L2); } } D[j * nx + i] = bd; Sx[j * nx + i] = bs; }
  return { X, Y, D, S: Sx, nx, ny }; }
function mvRuns(P, keep) { const out = []; let cur = []; for (const p of P) { if (keep(p)) cur.push(p); else { if (cur.length > 1) out.push(cur); cur = []; } } if (cur.length > 1) out.push(cur); return out; }
function mvTex(v, R) {
  const bb = R.bb, rnd = mvRnd(v.seed), esp = Math.max(0.2, +v.esp), lg = Math.max(0.5, +v.lg), amp = +v.amp, va = +v.var, C = [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2], A = v.ang * Math.PI / 180, rad = Math.hypot(bb.w, bb.h) / 2 + esp * 2;
  const F = mvField(v.src, bb, 400); if (F === 'wait') return 'wait'; const dark = typeof F === 'function' ? (x, y) => { let t = F(x, y); if (!isFinite(t)) t = 1; return v.inv ? t : 1 - t; } : null;
  const lines = [], closed = [], gen = (yl, k) => yl; void gen;
  const N = Math.ceil(rad / esp) + 1, R2 = p => mvRot(p, C, A), step = Math.max(0.15, Math.min(esp, lg) / 8);
  const guide = v.guide ? selOrdered().slice(-1).filter(s => !s.closed && s.pts.length > 1)[0] : null;
  if (v.guide && !guide) MV.err = tr('Courbe guide : sélectionnez en dernier un vecteur ouvert.');
  if (guide && ['ondes', 'hachures', 'traits'].includes(v.pat)) { // lignes parallèles au guide : niveaux de la distance (ondulée) au guide
    const g = mvGuideField(guide, bb, 420), G = new Float32Array(g.D.length), lam = lg; for (let q = 0; q < G.length; q++) G[q] = g.D[q] + (v.pat === 'ondes' ? amp * Math.sin(2 * Math.PI * g.S[q] / lam) : 0);
    let dm = 0; for (const x of g.D) if (x > dm) dm = x; const nl = Math.ceil(dm / esp) + 1; for (let k = 0; k < nl; k++) { const thr = ((k * 0.6180339887) % 1); for (const c of mvIso(G, g.X, g.Y, (k + 0.5) * esp)) { let P = mvDP(c.P, 0.02); if (c.closed) P = P.concat([P[0]]); if (dark) for (const r of mvRuns(mvDens(P, step), p => dark(p[0], p[1]) > thr * 0.95)) lines.push(r); else lines.push(P); } }
    return mvFinish(lines, closed, R); }
  if (v.pat === 'traits' || v.pat === 'ondes' || v.pat === 'hachures') {
    for (let k = -N; k <= N; k++) { const y0 = k * esp, thr = (((k + N) * 0.6180339887) % 1);
      if (v.pat === 'traits') { let x = -rad - rnd() * lg; while (x < rad) { const L = lg * (1 + va * (rnd() - 0.5)), gap = lg * 0.3 * (1 + va * (rnd() - 0.5)), dy = va * esp * 0.35 * (rnd() - 0.5), bow = va * esp * 0.25 * (rnd() - 0.5), m = Math.max(4, Math.ceil(L / step)), P = [];
          for (let q = 0; q <= m; q++) { const t = q / m; P.push(R2([C[0] + x + t * L, C[1] + y0 + dy + bow * Math.sin(Math.PI * t) + (va * esp * 0.12) * (t - 0.5)])); }
          const mid = P[m >> 1]; if (!dark || dark(mid[0], mid[1]) > rnd() * 0.98) lines.push(P); x += L + gap; } continue; }
      const P = []; for (let x = -rad; x <= rad + step; x += step) { let a = v.pat === 'ondes' ? amp : 0; const p0 = R2([C[0] + x, C[1] + y0]); if (dark && v.pat === 'ondes') a *= dark(p0[0], p0[1]) * 1.6; const ph = va * 2 * Math.PI * ((k * 0.381966) % 1); P.push(R2([C[0] + x, C[1] + y0 + a * Math.sin(2 * Math.PI * x / lg + ph)])); }
      if (dark && v.pat === 'hachures') { for (const r of mvRuns(P, p => dark(p[0], p[1]) > thr * 0.95)) lines.push(r); } else lines.push(P); }
    if (v.pat === 'hachures' && v.cross) for (let k = -N; k <= N; k++) { const thr = 0.5 + 0.5 * (((k + N) * 0.6180339887) % 1), P = []; for (let x = -rad; x <= rad + step; x += step) P.push(R2([C[0] + k * esp, C[1] + x])); if (dark) { for (const r of mvRuns(P, p => dark(p[0], p[1]) > thr)) lines.push(r); } else lines.push(P); }
  } else if (v.pat === 'ecailles') { const r = esp, m = 24; for (let k = -N; k <= N; k++) for (let i = -N; i <= N; i++) { const c = [C[0] + i * 2 * r + (k & 1 ? r : 0), C[1] + k * r]; if (dark) { const pc = R2([c[0], c[1] + r * 0.5]); if (dark(pc[0], pc[1]) < rnd()) continue; } const P = []; for (let q = 0; q <= m; q++) { const a = Math.PI * q / m; P.push(R2([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)])); } lines.push(P); } }
  else if (v.pat === 'truchet') { const s = esp * 2, h = s / 2, m = 10, segs = []; for (let k = -N / 2 - 1; k <= N / 2 + 1; k++) for (let i = -N / 2 - 1; i <= N / 2 + 1; i++) { const x = C[0] + i * s, y = C[1] + k * s, o = rnd() < 0.5, arc = (cx, cy, a0) => { const P = []; for (let q = 0; q <= m; q++) { const a = a0 + Math.PI / 2 * q / m; P.push(R2([cx + h * Math.cos(a), cy + h * Math.sin(a)])); } return P; };
      const A2 = o ? [arc(x, y, 0), arc(x + s, y + s, Math.PI)] : [arc(x + s, y, Math.PI / 2), arc(x, y + s, -Math.PI / 2)]; for (const P of A2) for (let q = 1; q < P.length; q++) segs.push([P[q - 1], P[q]]); }
    for (const c of mvChain(segs, 1e-4)) lines.push(c.closed ? c.P.concat([c.P[0]]) : c.P); }
  else if (v.pat === 'voronoi') { if (!(window.d3 && d3.Delaunay)) { MV.err = tr('Bibliothèque Voronoï absente.'); return mvFinish([], [], R); } const pts = []; const s = esp * 2; for (let y = bb.y0 - s; y <= bb.y1 + s; y += s) for (let x = bb.x0 - s; x <= bb.x1 + s; x += s) { const p = [x + (rnd() - 0.5) * s * va * 1.6, y + (rnd() - 0.5) * s * va * 1.6]; if (dark) { const d = dark(Math.max(bb.x0, Math.min(bb.x1, p[0])), Math.max(bb.y0, Math.min(bb.y1, p[1]))); for (let q = 0; q < 3; q++) { const pq = [x + (rnd() - 0.5) * s, y + (rnd() - 0.5) * s]; if (rnd() < d * d) pts.push(pq); } if (rnd() < 0.15 + 0.2 * d) pts.push(p); } else pts.push(p); }
    if (pts.length < 3) return mvFinish([], [], R); const D = d3.Delaunay.from(pts), Vo = D.voronoi([bb.x0 - s, bb.y0 - s, bb.x1 + s, bb.y1 + s]), segs = [], cc = Vo.circumcenters, he = D.halfedges;
    for (let e = 0; e < he.length; e++) { const o = he[e]; if (o < e) continue; const t1 = Math.floor(e / 3), t2 = Math.floor(o / 3); segs.push([[cc[2 * t1], cc[2 * t1 + 1]], [cc[2 * t2], cc[2 * t2 + 1]]]); }
    for (const c of mvChain(segs, 1e-5)) lines.push(c.closed ? c.P.concat([c.P[0]]) : c.P); }
  else if (v.pat === 'spirale') { const P = []; for (let r = 0, t = 0; r < rad; ) { const p0 = [C[0] + r * Math.cos(t + A), C[1] + r * Math.sin(t + A)]; let a = amp; if (dark) a *= dark(p0[0], p0[1]) * 1.6; const w = a * Math.sin(2 * Math.PI * (r * t) / lg); P.push([C[0] + (r + w) * Math.cos(t + A), C[1] + (r + w) * Math.sin(t + A)]); const dt = Math.min(0.3, step / Math.max(step, r)); t += dt; r = esp * t / (2 * Math.PI); } lines.push(P); }
  else if (v.pat === 'cercles') { for (let k = 1; k * esp < rad; k++) { const r = k * esp, m = Math.max(24, Math.ceil(2 * Math.PI * r / step)), P = []; for (let q = 0; q <= m; q++) { const t = 2 * Math.PI * q / m, p0 = [C[0] + r * Math.cos(t), C[1] + r * Math.sin(t)]; let a = amp; if (dark) a *= dark(p0[0], p0[1]) * 1.6; const w = a * Math.sin(2 * Math.PI * r * t / lg); P.push([C[0] + (r + w) * Math.cos(t), C[1] + (r + w) * Math.sin(t)]); } lines.push(P); } }
  return mvFinish(lines, closed, R);
}
function mvDens(P, step) { const Q = [P[0]]; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let q = 1; q <= n; q++) Q.push([a[0] + (b[0] - a[0]) * q / n, a[1] + (b[1] - a[1]) * q / n]); } return Q; }
function mvFinish(lines, closed, R, minL) { const out = []; for (const l of mvClipOpen(lines, R.loops)) { const P = mvDP(l, 0.01); if (mvLen(P) > (minL || 0.3)) out.push(mvLine(P)); } for (const c of closed) out.push(c); return out; }
// ---------- 2. lignes de niveau ----------
function mvIsoRun(v, R) {
  const bb = R.bb, n = Math.round(+v.fin) || 300, F = mvField(v.src, bb, Math.max(256, n), v.zoom); if (F === 'wait') return 'wait'; if (typeof F !== 'function') { MV.err = tr('Choisissez une source.'); return []; }
  const nx = Math.max(8, Math.round(n * bb.w / Math.max(bb.w, bb.h))), ny = Math.max(8, Math.round(n * bb.h / Math.max(bb.w, bb.h))), X = [], Y = [];
  const pad = !!v.fer, NX = nx + (pad ? 2 : 0), NY = ny + (pad ? 2 : 0), e = Math.max(bb.w, bb.h) * 1e-4;
  if (pad) X.push(bb.x0 - e); for (let i = 0; i < nx; i++) X.push(bb.x0 + bb.w * i / (nx - 1)); if (pad) X.push(bb.x1 + e);
  if (pad) Y.push(bb.y0 - e); for (let j = 0; j < ny; j++) Y.push(bb.y0 + bb.h * j / (ny - 1)); if (pad) Y.push(bb.y1 + e);
  let G = new Float32Array(NX * NY).fill(-1); const o = pad ? 1 : 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let t = F(X[i + o], Y[j + o]); if (!isFinite(t)) t = 0; if (v.inv) t = 1 - t; G[(j + o) * NX + i + o] = R.inside(X[i + o], Y[j + o]) || !pad ? t : (R.from === 'sel' ? 0 : t); }
  for (let p = 0; p < +v.lis; p++) { const H = G.slice(); for (let j = o; j < NY - o; j++) for (let i = o; i < NX - o; i++) { let s = 0, w = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < o || jj < o || ii >= NX - o || jj >= NY - o) continue; const k = (di ? 1 : 2) * (dj ? 1 : 2); s += H[jj * NX + ii] * k; w += k; } G[j * NX + i] = s / w; } }
  const L = Math.max(2, Math.round(+v.n)), out = [], cell = Math.max(bb.w, bb.h) / n, sm = c => mvChaikin(mvDP(c.P, cell * 0.15), c.closed, 1);
  for (let k = 1; k <= L; k++) { const lv = k / (L + 1), cs = mvIso(G, X, Y, lv);
    if (pad) { const polys = cs.filter(c => c.closed && c.P.length > 2).map(sm); for (const P of mvClipClosed(polys, R.loops)) if (mvLen(P) > +v.min) out.push(mvLoop(mvDP(P, cell * 0.05))); }
    else { const ls = cs.map(c => { const P = sm(c); return c.closed ? P.concat([P[0]]) : P; }); for (const P of mvClipOpen(ls, R.loops)) if (mvLen(P) > +v.min) out.push(mvLine(mvDP(P, cell * 0.05))); } }
  return out;
}
// ---------- 3. pointillisme et trame ----------
function mvDot(v, R) {
  if (!v.src) { MV.err = tr('Choisissez une image (insérez-la d’abord dans le dessin).'); return []; }
  const bb = R.bb, F = mvField(v.src, bb, 500); if (F === 'wait') return 'wait'; if (typeof F !== 'function') return [];
  const p = Math.max(0.3, +v.pas), A = v.ang * Math.PI / 180, C = [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2], rad = Math.hypot(bb.w, bb.h) / 2 + p, rnd = mvRnd(v.seed), dmin = Math.max(0, +v.dmin), dmax = Math.max(dmin + 0.01, +v.dmax), out = [];
  const dk = (x, y) => { let t = F(x, y); if (!isFinite(t)) return -1; t = v.inv ? t : 1 - t; return Math.pow(Math.max(0, Math.min(1, t)), +v.gam || 1); };
  const fits = (c, r) => { if (!R.inside(c[0], c[1])) return false; for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4; if (!R.inside(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a))) return false; } return true; };
  if (v.mode === 'lignes') { const N = Math.ceil(rad / p), step = Math.max(0.1, p / 6), polys = [];
    for (let k = -N; k <= N; k++) { const run = []; const flush = () => { if (run.length > 1) { const up = run.map(q => mvRot([q[0], q[1] + q[2]], C, A)), dn = run.map(q => mvRot([q[0], q[1] - q[2]], C, A)).reverse(); polys.push(up.concat(dn)); } run.length = 0; };
      for (let x = -rad; x <= rad; x += step) { const c = mvRot([C[0] + x, C[1] + k * p], C, A), d = dk(c[0], c[1]), w = (dmin + (dmax - dmin) * Math.max(0, d)) / 2; if (d < 0 || w * 2 < Math.max(0.05, dmin)) flush(); else run.push([C[0] + x, C[1] + k * p, Math.min(w, p * 0.49)]); } flush(); }
    for (const P of mvClipClosed(polys.map(P => mvDP(P, 0.01)), R.loops)) out.push(mvLoop(P)); return out; }
  const hx = p, hy = p * Math.sqrt(3) / 2, N = Math.ceil(rad / hy) + 1;
  for (let k = -N; k <= N; k++) for (let i = -N - 1; i <= N + 1; i++) { let c = [C[0] + i * hx + (k & 1 ? hx / 2 : 0), C[1] + k * hy];
    if (v.mode === 'points') c = [c[0] + (rnd() - 0.5) * hx * 0.7, c[1] + (rnd() - 0.5) * hy * 0.7]; c = mvRot(c, C, A); if (c[0] < bb.x0 - p || c[0] > bb.x1 + p || c[1] < bb.y0 - p || c[1] > bb.y1 + p) continue;
    const d = dk(c[0], c[1]); if (d < 0) continue; let r;
    if (v.mode === 'points') { if (rnd() > d) continue; r = Math.max(0.05, dmin + (dmax - dmin) * 0.5) / 2; } else { r = (dmin + (dmax - dmin) * d) / 2; if (r * 2 < Math.max(0.05, dmin) || r < 0.03) continue; r = Math.min(r, p * 0.55); }
    if (!fits(c, r)) continue; out.push({ nodes: ellipseNodes(c, r, r), closed: true }); if (out.length > 60000) { MV.err = tr('Trop de points : augmentez le pas.'); return out; } }
  return out;
}
// ---------- 5. puzzle ----------
function mvPuz(v, R) {
  const bb = R.bb, nc = Math.max(1, Math.round(+v.cols)), nr = Math.max(1, Math.round(+v.rows)), rnd = mvRnd(v.seed), t = +v.tab / 200, j = +v.jit / 100, out = [], rect = R.loops.length === 1 && Math.abs(Math.abs(area(R.loops[0])) - bb.w * bb.h) < 1e-3 * bb.w * bb.h, flat = [];
  const U = (a) => -j + rnd() * 2 * j;
  const edge = (P, Q, nodes) => { // tenon de Draradech : 3 courbes de Bézier, en unités de la longueur de l'arête
    const dx = Q[0] - P[0], dy = Q[1] - P[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, fl = rnd() < 0.5 ? 1 : -1, a = U(), b = U(), c = U(), d = U(), e = U();
    const M = (x, y) => [P[0] + (ux * x - uy * y * fl) * L, P[1] + (uy * x + ux * y * fl) * L];
    const p = [M(0, 0), M(0.2, a), M(0.5 + b + d, -t + c), M(0.5 - t + b, t + c), M(0.5 - 2 * t + b - d, 3 * t + c), M(0.5 + 2 * t + b - d, 3 * t + c), M(0.5 + t + b, t + c), M(0.5 + b + d, -t + c), M(0.8, e), M(1, 0)];
    const rel = (q, o) => [q[0] - o[0], q[1] - o[1]], last = nodes[nodes.length - 1];
    if (last) last.o = rel(p[1], p[0]); else nodes.push(NODE(p[0][0], p[0][1], null, rel(p[1], p[0])));
    nodes.push(NODE(p[3][0], p[3][1], rel(p[2], p[3]), rel(p[4], p[3]), true), NODE(p[6][0], p[6][1], rel(p[5], p[6]), rel(p[7], p[6]), true), NODE(p[9][0], p[9][1], rel(p[8], p[9]), null)); };
  const cw = bb.w / nc, ch = bb.h / nr, cut = [];
  for (let r = 1; r < nr; r++) { const n = []; for (let c = 0; c < nc; c++) edge([bb.x0 + c * cw, bb.y0 + r * ch], [bb.x0 + (c + 1) * cw, bb.y0 + r * ch], n); cut.push(n); }
  for (let c = 1; c < nc; c++) { const n = []; for (let r = 0; r < nr; r++) edge([bb.x0 + c * cw, bb.y0 + r * ch], [bb.x0 + c * cw, bb.y0 + (r + 1) * ch], n); cut.push(n); }
  if (rect) for (const n of cut) out.push({ nodes: n, closed: false });
  else { for (const n of cut) flat.push(refresh({ nodes: n, closed: false }).pts); for (const P of mvClipOpen(flat, R.loops)) out.push(mvLine(mvDP(P, 0.005))); }
  if (v.bord) for (const l of R.loops) out.push(mvLoop(l));
  return out;
}
// ---------- 7. bordure ----------
function mvBordBases(v) { const ss = selShapes().filter(s => s.pts && s.pts.length > 1), out = [], m = +v.marge + (+v.lw) / 2, sharp = !(+v.coin >= 0.01), rc = sharp ? 0 : Math.max(+v.coin, +v.lw * 0.55); /* arrondi : rayon au milieu de la bordure, le bord intérieur ne se replie pas ; 0 : coins vifs (pièces d'angle) */
  const loopsIn = P => { let L = loopsOf(cOffsetJ([toCP(P)], -m, sharp)); if (rc > 0.01) { L = loopsOf(cOffsetJ(L.map(toCP), rc, false)); L = loopsOf(cOffsetJ(L.map(toCP), -2 * rc, false)); L = loopsOf(cOffsetJ(L.map(toCP), rc, false)); } return L.map(l => (area(l) < 0 ? l.slice().reverse() : l)); };
  if (!ss.length) { const w = S.stock.w, h = S.stock.h; for (const l of loopsIn([[0, 0], [w, 0], [w, h], [0, h]])) out.push({ P: l, closed: true }); return out; }
  for (const s of ss) { if (s.closed) { let P = s.pts.slice(); if (area(P) < 0) P.reverse(); for (const l of loopsIn(P)) out.push({ P: l, closed: true }); } else out.push({ P: mvChaikin(s.pts, false, rc > 0.01 ? 2 : 0), closed: false }); }
  return out; }
// 1.757 : coins vifs — la ligne est découpée en côtés droits ; le motif est posé sur chaque côté sans déformation, et une pièce d'angle carrée remplit chaque coin
function mvBordCorners(B) { const P = B.closed ? B.P.concat([B.P[0]]) : B.P, Q = mvDP(P, 0.03); if (B.closed) Q.pop(); if (Q.length < (B.closed ? 3 : 2) || Q.length > 64) return null;
  const L = []; for (let i = 0; i < Q.length; i++) { const a = Q[(i - 1 + Q.length) % Q.length], b = Q[i], c = Q[(i + 1) % Q.length]; if (!B.closed && (i === 0 || i === Q.length - 1)) { L.push(b); continue; } const t1 = Math.atan2(b[1] - a[1], b[0] - a[0]), t2 = Math.atan2(c[1] - b[1], c[0] - b[0]); let d = Math.abs(t2 - t1); if (d > Math.PI) d = 2 * Math.PI - d; if (d > 0.2) L.push(b); }
  return L.length >= (B.closed ? 3 : 2) ? L : null; }
function mvBordPoly(B, Q, v, out) { const w = Math.max(0.5, +v.lw), h = w / 2, p0 = Math.max(0.5, +v.pas), mo = v.motif, nE = B.closed ? Q.length : Q.length - 1;
  const sq = (C, u, s) => { const nn = [-u[1], u[0]], P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [C[0] + (u[0] * a + nn[0] * b) * s, C[1] + (u[1] * a + nn[1] * b) * s]); return mvLoop(P); };
  const dia = (C, u, s) => { const nn = [-u[1], u[0]], P = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([a, b]) => [C[0] + (u[0] * a + nn[0] * b) * s, C[1] + (u[1] * a + nn[1] * b) * s]); return mvLoop(P); };
  const lines = mo === 'filets' || mo === 'cordage'; /* traits continus des bords : décalages à onglet, exacts dans les angles */
  if (lines) { if (B.closed) { for (const d of [-h, h]) for (const l of loopsOf(cOffsetJ([toCP(Q)], d, true))) out.push(mvLoop(l)); } }
  for (let e = 0; e < nE; e++) { const A = Q[e], Bp = Q[(e + 1) % Q.length], dx = Bp[0] - A[0], dy = Bp[1] - A[1], L = Math.hypot(dx, dy); if (L < 1e-6) continue; const u = [dx / L, dy / L], nn = [-u[1], u[0]];
    const cA = B.closed || e > 0, cB = B.closed || e < nE - 1, trim = i => { const a = Q[(i - 1 + Q.length) % Q.length], b = Q[i], c = Q[(i + 1) % Q.length], v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]], th = Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1)))); return Math.min(h * 4, h / Math.max(0.25, Math.tan(th / 2))); } /* angle aigu : le motif s'arrête plus loin du coin */, a0 = cA ? trim(e) : 0, a1 = cB ? trim((e + 1) % Q.length) : 0, Lu = L - a0 - a1; if (Lu < p0 * 0.3) continue;
    const n = v.fit ? Math.max(1, Math.round(Lu / p0)) : Math.max(1, Math.floor(Lu / p0)), p = v.fit ? Lu / n : p0, st = a0 + (Lu - n * p) / 2;
    const M = (x, s) => [A[0] + u[0] * (st + x) + nn[0] * s * h, A[1] + u[1] * (st + x) + nn[1] * s * h], curve = (fn, m) => { const R = []; for (let q = 0; q <= m; q++) R.push(M(...fn(q / m))); return R; }, res = Math.max(8, Math.ceil(p / (Math.min(p, w) / 16)));
    if (lines && !B.closed) out.push(mvLine([M(-st, -1), M(L - st, -1)]), mvLine([M(-st, 1), M(L - st, 1)]));
    if (mo === 'grecque') { const K = [[0, 0], [0, 4], [4, 4], [4, 1], [2, 1], [2, 2], [3, 2], [3, 3], [1, 3], [1, 0]], R = []; for (let k = 0; k < n; k++) for (const [x, y] of K) R.push(M((k + x / 5) * p, y / 2 - 1)); R.push(M(n * p, -1)); out.push(mvLine(R)); }
    else if (mo === 'perles') { const r = Math.min(w, p * 0.85) / 2; for (let k = 0; k < n; k++) out.push({ nodes: ellipseNodes(M((k + 0.5) * p, 0), r, r), closed: true }); }
    else if (mo === 'vagues') out.push(mvLine(curve(t => [t * n * p, 0.9 * Math.sin(2 * Math.PI * t * n)], n * res)));
    else if (mo === 'entrelacs') { out.push(mvLine(curve(t => [t * n * p, 0.9 * Math.sin(2 * Math.PI * t * n)], n * res))); out.push(mvLine(curve(t => [t * n * p, -0.9 * Math.sin(2 * Math.PI * t * n)], n * res))); }
    else if (mo === 'chevrons') { const R = []; for (let k = 0; k <= 2 * n; k++) R.push(M(k * p / 2, k % 2 ? 1 : -1)); out.push(mvLine(R)); }
    else if (mo === 'cordage') { for (let k = 0; k < n; k++) out.push(mvLine(curve(t => [(k + 0.15 + t * 0.7) * p, -Math.cos(Math.PI * t) * 0.92 + 0.12 * Math.sin(2 * Math.PI * t)], 24))); }
    else if (mo === 'denticules') for (let k = 0; k < n; k++) { const x0 = (k + 0.2) * p, x1 = (k + 0.8) * p; out.push(mvLoop([M(x0, -0.8), M(x1, -0.8), M(x1, 0.8), M(x0, 0.8)])); }
    if (cB && mo !== 'filets' && mo !== 'cordage') { const C = Bp, uu = u; /* pièce d'angle */
      if (mo === 'grecque') { out.push(sq(C, uu, h)); out.push(sq(C, uu, h * 0.4)); }
      else if (mo === 'perles') { const r = Math.min(w, p * 0.85) / 2; out.push({ nodes: ellipseNodes(C, r, r), closed: true }); }
      else if (mo === 'denticules') out.push(sq(C, uu, h * 0.8));
      else out.push(dia(C, uu, h * 0.8)); } }
}
function mvBord(v) {
  const out = [], w = Math.max(0.5, +v.lw), p0 = Math.max(0.5, +v.pas);
  const sharp = !(+v.coin >= 0.01);
  for (const B of mvBordBases(v)) {
    if (sharp) { const Q = mvBordCorners(B); if (Q) { mvBordPoly(B, Q, v, out); continue; } } /* coins vifs : chaque côté droit à part, une pièce dans chaque angle */
    let P = mvDens(B.closed ? B.P.concat([B.P[0]]) : B.P, Math.min(p0, w) / 24); const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const L = cum[cum.length - 1]; if (L < p0 * 0.5) continue;
    const Nn = P.map((_, i) => { const a = P[Math.max(0, i - 2)], b = P[Math.min(P.length - 1, i + 2)]; let dx = b[0] - a[0], dy = b[1] - a[1]; if (B.closed && (i < 2 || i > P.length - 3)) { const a2 = P[(i - 2 + P.length - 1) % (P.length - 1)], b2 = P[(i + 2) % (P.length - 1)]; dx = b2[0] - a2[0]; dy = b2[1] - a2[1]; } const l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });
    const n = v.fit || B.closed ? Math.max(1, Math.round(L / p0)) : Math.max(1, Math.floor(L / p0)), p = v.fit || B.closed ? L / n : p0, total = n * p;
    const at = u => { u = B.closed ? ((u % L) + L) % L : Math.max(0, Math.min(L, u)); let lo = 0, hi = cum.length - 1; while (hi - lo > 1) { const mi = (lo + hi) >> 1; if (cum[mi] <= u) lo = mi; else hi = mi; } const t = (u - cum[lo]) / Math.max(1e-12, cum[hi] - cum[lo]), a = P[lo], b = P[hi], na = Nn[lo], nb = Nn[hi], nx = na[0] + (nb[0] - na[0]) * t, ny = na[1] + (nb[1] - na[1]) * t, nl = Math.hypot(nx, ny) || 1; return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], n: [nx / nl, ny / nl] }; };
    const M = (u, s) => { const f = at(u); return [f.p[0] + f.n[0] * s * w / 2, f.p[1] + f.n[1] * s * w / 2]; }; // u en mm le long, s dans [-1, 1] à travers
    const curve = (fn, m, close) => { const Q = []; for (let q = 0; q <= m; q++) { const [u, s] = fn(q / m); Q.push(M(u, s)); } if (close && B.closed) Q.pop(); return Q; };
    const res = Math.max(8, Math.ceil(p / (Math.min(p, w) / 16)));
    const full = (fn, k) => { const Q = curve(t => fn(t * total), n * res * (k || 1), true); out.push(B.closed ? mvLoop(Q) : mvLine(Q)); };
    if (v.motif === 'grecque') { const K = [[0, 0], [0, 4], [4, 4], [4, 1], [2, 1], [2, 2], [3, 2], [3, 3], [1, 3], [1, 0]], Q = []; for (let k = 0; k < n; k++) for (const [x, y] of K) Q.push(M((k + x / 5) * p, y / 2 - 1)); if (!B.closed) Q.push(M(n * p, -1)); out.push(B.closed ? mvLoop(mvDens(Q.concat([Q[0]]), p / 20).slice(0, -1)) : mvLine(mvDens(Q, p / 20))); }
    else if (v.motif === 'perles') { const r = Math.min(w, p * 0.85) / 2; for (let k = 0; k < n + (B.closed ? 0 : 1) - (B.closed ? 0 : 1); k++) { const f = at((k + 0.5) * p); out.push({ nodes: ellipseNodes(f.p, r, r), closed: true }); } }
    else if (v.motif === 'vagues') full(u => [u, 0.9 * Math.sin(2 * Math.PI * u / p)]);
    else if (v.motif === 'entrelacs') { full(u => [u, 0.9 * Math.sin(2 * Math.PI * u / p)]); full(u => [u, -0.9 * Math.sin(2 * Math.PI * u / p)]); }
    else if (v.motif === 'chevrons') full(u => { const f = ((u / p) % 1 + 1) % 1; return [u, f < 0.5 ? -1 + 4 * f : 3 - 4 * f]; });
    else if (v.motif === 'filets') { full(u => [u, -1]); full(u => [u, 1]); }
    else if (v.motif === 'cordage') { full(u => [u, -1]); full(u => [u, 1]); for (let k = 0; k < n + (B.closed ? 0 : -1); k++) out.push(mvLine(curve(t => [(k + 0.15 + t * 0.9) * p, -Math.cos(Math.PI * t) * 0.92 + 0.12 * Math.sin(2 * Math.PI * t)], 24))); }
    else if (v.motif === 'denticules') for (let k = 0; k < n; k++) { const a = (k + 0.2) * p, b = (k + 0.8) * p, Q = []; for (let q = 0; q <= 8; q++) Q.push(M(a + (b - a) * q / 8, -0.8)); for (let q = 0; q <= 8; q++) Q.push(M(b - (b - a) * q / 8, 0.8)); out.push(mvLoop(Q)); }
  }
  if (!out.length) MV.err = tr('Rien à border : vecteur trop court ou marge trop grande.');
  return out;
}
// ---------- 8. grille perforée ----------
function mvGrid(v, R) {
  const bb = R.bb, d = Math.max(0.2, +v.d), p = Math.max(d * 0.3, +v.pas), A = v.ang * Math.PI / 180, C = [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2], rad = Math.hypot(bb.w, bb.h) / 2 + p, out = [];
  const er = loopsOf(cOffset(R.loops.map(toCP), -Math.max(0, +v.marge))); if (!er.length) { MV.err = tr('Marge trop grande pour la forme.'); return []; } const ins = pipIndex(er);
  const F = v.src ? mvField(v.src, bb, 400) : null; if (F === 'wait') return 'wait';
  const q = v.disp === 'quinc', hy = q ? p * Math.sqrt(3) / 2 : p, lf = Math.max(d, +v.lf), py = v.forme === 'fente' ? Math.max(hy, 0) : hy, px = v.forme === 'fente' ? lf + (p - d) : p, N = Math.ceil(rad / Math.min(px, py)) + 1;
  for (let k = -N; k <= N; k++) for (let i = -N; i <= N; i++) { let c = mvRot([C[0] + i * px + (q && (k & 1) ? px / 2 : 0), C[1] + k * py], C, A); if (c[0] < bb.x0 || c[0] > bb.x1 || c[1] < bb.y0 || c[1] > bb.y1) continue;
    let s = 1; if (typeof F === 'function') { let t = F(c[0], c[1]); if (!isFinite(t)) continue; s = 1 - t; if (s < 0.08) continue; s = 0.15 + 0.85 * s; } const r = d * s / 2;
    let poly, nodes;
    if (v.forme === 'rond') { poly = Array.from({ length: 12 }, (_, j) => [c[0] + r * Math.cos(j * Math.PI / 6), c[1] + r * Math.sin(j * Math.PI / 6)]); nodes = ellipseNodes(c, r, r); }
    else if (v.forme === 'fente') { const L2 = lf * s, u = [Math.cos(A), Math.sin(A)], h2 = Math.max(0, L2 / 2 - r); poly = []; for (let j = 0; j <= 6; j++) { const a = A - Math.PI / 2 + Math.PI * j / 6; poly.push([c[0] + u[0] * h2 + r * Math.cos(a), c[1] + u[1] * h2 + r * Math.sin(a)], [c[0] - u[0] * h2 - r * Math.cos(a), c[1] - u[1] * h2 - r * Math.sin(a)]); } nodes = slotNodes(c, L2, 2 * r, A); }
    else { const m = v.forme === 'hexa' ? 6 : 4, a0 = A + (v.forme === 'carre' ? Math.PI / 4 : v.forme === 'hexa' ? Math.PI / 6 : 0), rr = v.forme === 'carre' ? r * Math.SQRT2 : v.forme === 'hexa' ? r / Math.cos(Math.PI / 6) : r * 1.2; poly = Array.from({ length: m }, (_, j) => [c[0] + rr * Math.cos(a0 + j * 2 * Math.PI / m), c[1] + rr * Math.sin(a0 + j * 2 * Math.PI / m)]); nodes = nodesFromPts(poly); }
    if (!ins(c[0], c[1]) || poly.some(z => !ins(z[0], z[1]))) continue; out.push({ nodes, closed: true }); if (out.length > 60000) { MV.err = tr('Trop de trous : augmentez le pas.'); return out; } }
  if (!out.length) MV.err = tr('Aucun trou ne tient dans la forme : réduisez la taille ou la marge.');
  return out;
}
// ---------- fenêtre ----------
function mvRun() {
  const v = mvVals(), t = MV.tab; MV.err = ''; let R = null, out;
  try {
    const guide = t === 'tex' && v.guide ? selOrdered().slice(-1).filter(s => !s.closed)[0] : null;
    if (t !== 'bord') R = mvRegion(guide, (t === 'iso' || t === 'dot') ? v.src : null);
    out = t === 'tex' ? mvTex(v, R) : t === 'iso' ? mvIsoRun(v, R) : t === 'dot' ? mvDot(v, R) : t === 'puz' ? mvPuz(v, R) : t === 'bord' ? mvBord(v) : mvGrid(v, R);
  } catch (e) { console.warn(e); MV.err = e.texLine ? e.message : tr('Calcul impossible :') + ' ' + (e.message || e); out = []; }
  if (out === 'wait') { MV.out = null; clearTimeout(MV.wt); MV.wt = setTimeout(mvRefresh, 300); return { R, wait: true }; }
  MV.out = out; return { R, out };
}
function mvRefresh() { if ($('#mvWin').hidden) return; const r = mvRun(), cv = $('#mvPv'), g = cv.getContext('2d'), W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
  const R = r.R, out = r.out || [], pv = out.map(o => refresh({ nodes: o.nodes, closed: o.closed }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const ext = P => { for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } };
  if (R) R.loops.forEach(ext); pv.forEach(s => ext(s.pts)); if (!(x1 > x0)) { x0 = 0; y0 = 0; x1 = S.stock.w; y1 = S.stock.h; }
  const k = Math.min((W - 16) / Math.max(1e-6, x1 - x0), (H - 16) / Math.max(1e-6, y1 - y0)), ox = (W - k * (x1 - x0)) / 2, oy = (H - k * (y1 - y0)) / 2, X = x => ox + (x - x0) * k, Y = y => H - oy - (y - y0) * k;
  const cs = getComputedStyle(document.documentElement), ink = cs.getPropertyValue('--ink').trim() || '#ddd', acc = cs.getPropertyValue('--acc').trim() || '#3b82f6';
  const path = (P, cl) => { g.beginPath(); P.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); if (cl) g.closePath(); g.stroke(); };
  g.lineWidth = 1; g.setLineDash([4, 3]); g.strokeStyle = ink; g.globalAlpha = 0.5; if (R) R.loops.forEach(l => path(l, true)); g.setLineDash([]); g.globalAlpha = 1; g.strokeStyle = acc; g.lineWidth = 1;
  pv.forEach(s => path(s.pts, s.closed));
  const info = $('#mvInfo'), from = R ? { sel: tr('dans la sélection'), img: tr('sur l’image'), stock: tr('sur tout le brut') }[R.from] : tr('le long des vecteurs sélectionnés ou du brut');
  info.textContent = r.wait ? tr('Lecture de l’image…') : MV.err || trf('{n} vecteur(s) {w}', { n: out.length, w: from }); info.classList.toggle('tex-err', !!MV.err);
  $('#mvGo').disabled = !out.length || !!r.wait; }
function mvReq() { clearTimeout(MV.t); MV.t = setTimeout(mvRefresh, 120); }
function mvForm() { const t = MV.tab, v = mvVals(), F = $('#mvForm');
  F.innerHTML = MV_F[t].map(f => { const [k, lab, ty, , a, b, c] = f, id = 'mvF_' + k;
    if (ty === 'n') return '<div class="texsl"><label for="' + id + '">' + escHtml(tr(lab)) + '</label><input type="range" min="' + a + '" max="' + c + '" step="' + b + '" value="' + v[k] + '" data-k="' + k + '" aria-label="' + escHtml(tr(lab)) + '"><input type="number" id="' + id + '" min="' + a + '" max="' + c + '" step="' + b + '" value="' + v[k] + '" data-k="' + k + '"></div>';
    if (ty === 'c') return '<label class="chk"><input type="checkbox" data-k="' + k + '"' + (v[k] ? ' checked' : '') + '> ' + escHtml(tr(lab)) + '</label>';
    const opts = ty === 'src' ? mvSrcOpts(t !== 'iso') : a.map(([x, l]) => [x, tr(l)]); if (ty === 'src' && v[k] === 'auto') { const im = opts.find(o => o[0].startsWith('img:')), lv = TEX_LIB.findIndex(L => L.n === 'Coulée de lave'); v[k] = im ? im[0] : 'tex:' + Math.max(0, lv); }
    if (ty === 'src' && !opts.some(o => o[0] === v[k])) v[k] = t === 'dot' ? ((opts.find(o => o[0].startsWith('img:')) || [''])[0]) : opts[0] ? opts[0][0] : '';
    return '<label>' + escHtml(tr(lab)) + '<select data-k="' + k + '">' + opts.map(([x, l]) => '<option value="' + escHtml(x) + '"' + (x === v[k] ? ' selected' : '') + '>' + escHtml(l) + '</option>').join('') + '</select></label>'; }).join('');
  $('#mvHint').textContent = tr(MV_HINT[t]); $$('#mvTabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mv === t)); mvVis(); mvReq(); }
function mvVis() { const t = MV.tab, v = mvVals(), show = (k, on) => { const el = $('#mvForm [data-k="' + k + '"]'); if (el) (el.closest('.texsl') || el.closest('label')).hidden = !on; };
  if (t === 'tex') { show('lg', ['traits', 'ondes', 'spirale', 'cercles'].includes(v.pat)); show('amp', ['ondes', 'spirale', 'cercles'].includes(v.pat)); show('cross', v.pat === 'hachures'); show('var', ['traits', 'ondes', 'voronoi'].includes(v.pat)); show('ang', !['spirale', 'cercles', 'voronoi'].includes(v.pat) || v.pat === 'spirale'); show('inv', !!v.src); show('guide', ['ondes', 'hachures', 'traits'].includes(v.pat)); show('seed', ['traits', 'voronoi', 'truchet', 'ecailles'].includes(v.pat) && (v.pat !== 'ecailles' || !!v.src)); }
  if (t === 'dot') { show('seed', v.mode === 'points'); }
  if (t === 'iso') show('zoom', String(v.src).startsWith('tex:'));
  if (t === 'grid') show('lf', v.forme === 'fente'); }
function mvOpen(tab) { if (tab) MV.tab = tab; MV.fc.clear(); const T = $('#mvTabs'); if (!T.childElementCount) { T.innerHTML = MV_TABS.map(([k, l]) => '<button type="button" data-mv="' + k + '">' + escHtml(tr(l)) + '</button>').join('');
    T.onclick = e => { const b = e.target.closest('[data-mv]'); if (b) { MV.tab = b.dataset.mv; mvForm(); } };
    const F = $('#mvForm'), set = e => { const el = e.target, k = el.dataset.k; if (!k) return; const v = mvVals(); if (el.type === 'checkbox') v[k] = el.checked; else if (el.type === 'range' || el.type === 'number') { const x = parseFloat(el.value); if (!isFinite(x)) return; v[k] = x; F.querySelectorAll('[data-k="' + k + '"]').forEach(o => { if (o !== el) o.value = x; }); } else v[k] = el.value; mvVis(); mvReq(); };
    F.oninput = set; F.onchange = set; $('#mvX').onclick = () => fwClose('mvWin'); $('#mvGo').onclick = mvMake; }
  fwOpen('mvWin'); mvForm(); }
function mvMake() { const r = mvRun(), out = r.out || []; if (!out.length) return toast(MV.err || tr('Rien à créer.')); ensureActiveLayer(); const g = out.length > 1 ? uid() : null, made = [];
  for (const o of out) { const s = mkShape(o.nodes, o.closed, { g }); if (s) made.push(s); }
  S.sel.clear(); made.forEach(s => S.sel.add(s.id)); commit(); renderSel(); dRefresh(); draw(); toast(trf('{n} vecteur(s) créé(s) et groupé(s).', { n: made.length })); }
Object.assign(ACTS, { mvOpen: () => mvOpen(), mvTex: () => mvOpen('tex'), mvIso: () => mvOpen('iso'), mvDot: () => mvOpen('dot'), mvPuz: () => mvOpen('puz'), mvBord: () => mvOpen('bord'), mvGrid: () => mvOpen('grid') });
