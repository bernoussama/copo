// COPO — textures de relief (1.747, issue 84) : une recette écrite (briques, mélanges, retouches) donne une carte de hauteurs,
// posée comme un relief ordinaire (kind 'tex') : liste des reliefs, déplacement, limite par vecteurs fermés, modes de combinaison, parcours de relief.
// La grille est refaite depuis la recette (taille du relief, précision des reliefs) : elle n'est pas enregistrée dans le fichier du projet.

// ---------- langage des recettes : jetons, analyse, évaluation ----------
function texTok(src) {
  const T = []; let i = 0, line = 1; const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { T.push({ t: 'nl', line }); line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (/[0-9.]/.test(c) && /[0-9]/.test(c === '.' ? src[i + 1] || '' : c)) { let j = i; while (j < n && /[0-9.]/.test(src[j])) j++; const v = parseFloat(src.slice(i, j)); if (!isFinite(v)) throw texErr('Nombre illisible', line); T.push({ t: 'num', v, line }); i = j; continue; }
    if (/[A-Za-z_À-ÿ]/.test(c)) { let j = i; while (j < n && /[A-Za-z_0-9À-ÿ]/.test(src[j])) j++; T.push({ t: 'id', v: src.slice(i, j), line }); i = j; continue; }
    if (c === '"' || c === '\'') { let j = i + 1; while (j < n && src[j] !== c && src[j] !== '\n') j++; if (src[j] !== c) throw texErr('Guillemet non fermé', line); T.push({ t: 'str', v: src.slice(i + 1, j), line }); i = j + 1; continue; }
    if ('+-*/(),=;'.includes(c)) { T.push({ t: 'op', v: c, line }); i++; continue; }
    if (c === ',' || c === '×' || c === '÷' || c === '−') { T.push({ t: 'op', v: { '×': '*', '÷': '/', '−': '-' }[c] || c, line }); i++; continue; }
    throw texErr(trf('Caractère inattendu « {c} »', { c }), line);
  }
  T.push({ t: 'eof', line }); return T;
}
function texErr(m, line) { m = tr(m); const e = new Error(line ? trf('Ligne {l} : {m}', { l: line, m }) : m); e.texLine = line; return e; }
function texParse(src) {
  const T = texTok(src); let p = 0; const peek = () => T[p], nx = () => T[p++], isOp = (v, t = peek()) => t.t === 'op' && t.v === v;
  const skipNl = () => { while (peek().t === 'nl' || isOp(';')) p++; };
  const need = v => { const t = nx(); if (!(t.t === 'op' && t.v === v)) throw texErr(trf('« {v} » attendu', { v }), t.line); };
  const inner = () => { while (peek().t === 'nl') p++; }; // retour à la ligne permis à l'intérieur des parenthèses
  let depth = 0;
  function expr() { let a = term(); for (;;) { if (depth) inner(); const t = peek(); if (isOp('+') || isOp('-')) { p++; if (depth) inner(); a = { k: 'bin', op: t.v, a, b: term(), line: t.line }; } else return a; } }
  function term() { let a = unary(); for (;;) { if (depth) inner(); const t = peek(); if (isOp('*') || isOp('/')) { p++; if (depth) inner(); a = { k: 'bin', op: t.v, a, b: unary(), line: t.line }; } else return a; } }
  function unary() { if (isOp('-')) { const t = nx(); return { k: 'neg', a: unary(), line: t.line }; } if (isOp('+')) { p++; return unary(); } return prim(); }
  function prim() {
    const t = nx();
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'str') return { k: 'str', v: t.v };
    if (t.t === 'op' && t.v === '(') { depth++; inner(); const e = expr(); inner(); need(')'); depth--; return e; }
    if (t.t === 'id') {
      if (isOp('(')) { p++; depth++; inner(); const args = []; if (!isOp(')')) for (;;) { inner(); const a = peek(), b = T[p + 1]; if (a.t === 'id' && b && b.t === 'op' && b.v === '=') { p += 2; inner(); args.push({ name: a.v, e: expr(), line: a.line }); } else args.push({ e: expr(), line: a.line }); inner(); if (isOp(',')) { p++; continue; } break; }
        inner(); need(')'); depth--; return { k: 'call', n: t.v, args, line: t.line }; }
      return { k: 'var', n: t.v, line: t.line };
    }
    if (t.t === 'eof') throw texErr('La recette s’arrête au milieu d’une ligne', t.line);
    throw texErr(trf('« {v} » inattendu', { v: t.t === 'nl' ? '↵' : t.v }), t.line);
  }
  const S0 = []; skipNl();
  while (peek().t !== 'eof') {
    const a = peek(), b = T[p + 1];
    if (a.t === 'id' && b && b.t === 'op' && b.v === '=') { p += 2; S0.push({ k: 'set', n: a.v, e: expr(), line: a.line }); }
    else S0.push({ k: 'expr', e: expr(), line: a.line });
    const t = peek(); if (!(t.t === 'eof' || t.t === 'nl' || isOp(';'))) throw texErr(trf('« {v} » inattendu : il manque « ; » ou un retour à la ligne ?', { v: t.v }), t.line);
    skipNl();
  }
  return S0;
}

// ---------- cartes : une grille de hauteurs (Float32Array), x vers la droite, y vers le haut, en mm depuis le coin bas gauche de la planche ----------
const isTexMap = v => v instanceof Float32Array;
function texCtx(W, H, res) {
  const st = Math.max(W, H) / Math.max(2, res - 1), nx = Math.max(2, Math.round(W / st) + 1), ny = Math.max(2, Math.round(H / st) + 1), dx = W / (nx - 1), dy = H / (ny - 1), N = nx * ny;
  const X = new Float32Array(N), Y = new Float32Array(N); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { X[j * nx + i] = i * dx; Y[j * nx + i] = H - j * dy; } // ligne 0 = haut de la planche, comme les images
  return { W, H, nx, ny, dx, dy, N, X, Y };
}
function texFill(C, fn) { const f = new Float32Array(C.N), X = C.X, Y = C.Y; for (let k = 0; k < C.N; k++) f[k] = fn(X[k], Y[k]); return f; }
function texNorm(f) { let a = Infinity, b = -Infinity; for (let k = 0; k < f.length; k++) { const v = f[k]; if (v < a) a = v; if (v > b) b = v; } const d = b - a; if (!(d > 1e-9)) { f.fill(0.5); return f; } for (let k = 0; k < f.length; k++) f[k] = (f[k] - a) / d; return f; }
const texCl = v => v < 0 ? 0 : v > 1 ? 1 : v;
const texSS = (a, b, x) => { if (b <= a) return x < a ? 0 : 1; const t = texCl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const texFrac = v => v - Math.floor(v);
function texRot(C, ang) { const r = (ang || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), x0 = C.W / 2, y0 = C.H / 2; return (x, y) => { const a = x - x0, b = y - y0; return [a * c + b * s, -a * s + b * c]; }; }
// hasard reproductible
function texHash(i, j, s) { let h = (i * 374761393 + j * 668265263 + (s | 0) * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
const TEXP = new Map();
function texPerm(seed) { seed = seed | 0; let P = TEXP.get(seed); if (P) return P; const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i; let a = (seed * 2654435761 + 0x9e3779b9) >>> 0; const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), q = p[i]; p[i] = p[j]; p[j] = q; } P = new Uint8Array(512); for (let i = 0; i < 512; i++) P[i] = p[i & 255]; TEXP.set(seed, P); return P; }
const TEXGX = [1, -1, 1, -1, 1, -1, 0, 0], TEXGY = [1, 1, -1, -1, 0, 0, 1, -1];
function texPerlin(P, x, y) {
  const X = Math.floor(x), Y = Math.floor(y), xf = x - X, yf = y - Y, xi = X & 255, yi = Y & 255, u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10), GX = TEXGX, GY = TEXGY;
  const aa = P[P[xi] + yi] & 7, ab = P[P[xi] + yi + 1] & 7, ba = P[P[xi + 1] + yi] & 7, bb = P[P[xi + 1] + yi + 1] & 7, x1f = xf - 1, y1f = yf - 1;
  const ga = GX[aa] * xf + GY[aa] * yf, gb = GX[ba] * x1f + GY[ba] * yf, gc = GX[ab] * xf + GY[ab] * y1f, gd = GX[bb] * x1f + GY[bb] * y1f, x1 = ga + u * (gb - ga), x2 = gc + u * (gd - gc);
  return (x1 + v * (x2 - x1)) * 0.7; // à peu près dans [-1, 1]
}
function texFbm(P, x, y, oct, gain, lac, ridge) { let s = 0, a = 1, f = 1, n = 0; oct = Math.max(1, Math.min(8, Math.round(oct))); for (let o = 0; o < oct; o++) { let v = texPerlin(P, x * f + o * 17.31, y * f + o * 31.77); v = ridge ? 1 - Math.abs(v) : v * 0.5 + 0.5; if (ridge) v *= v; s += v * a; n += a; a *= gain; f *= lac; } return s / n; }

// ---------- briques ----------
// a : réglages dans l'ordre [nom, valeur d'office] ; m : nombre de cartes reçues d'abord ; mp : réglages qui acceptent aussi une carte ; en : valeurs permises
const TEXB = {
  bruit: { f: 'src', ex: 'bruit(10)', d: 'un grain : des bosses au hasard', a: [['echelle', 10], ['graine', 0], ['etirement', 1], ['angle', 0], ['detail', 2], ['rugosite', 0.5], ['lacunarite', 2], ['distorsion', 0], ['genre', 'nuages']], en: { genre: ['nuages', 'cretes'] },
    fn: (C, A) => { const P = texPerm(A.graine), Q = texPerm(A.graine + 101), R = texRot(C, A.angle), e = Math.max(0.05, A.echelle), st = Math.max(0.05, A.etirement), rd = A.genre === 'cretes';
      return texNorm(texFill(C, (x, y) => { let [u, v] = R(x, y); u /= e * st; v /= e; if (A.distorsion) { const w = A.distorsion; u += w * (texFbm(Q, u + 5.2, v + 1.3, 2, 0.5, 2, false) - 0.5) * 2; v += w * (texFbm(Q, u + 9.7, v + 2.8, 2, 0.5, 2, false) - 0.5) * 2; } return texFbm(P, u, v, A.detail, A.rugosite, A.lacunarite, rd); })); } },
  vagues: { f: 'src', ex: 'vagues(12, angle = 0)', d: 'des vagues, une tous les 12 mm', a: [['echelle', 12], ['angle', 0], ['genre', 'bandes'], ['profil', 'sinus'], ['distorsion', 0], ['detail', 2], ['detail_echelle', 0.5], ['detail_rugosite', 0.5], ['phase', 0], ['graine', 0]], en: { genre: ['bandes', 'anneaux'], profil: ['sinus', 'scie', 'triangle'] },
    fn: (C, A) => { const R = texRot(C, A.angle), e = Math.max(0.05, A.echelle), P = texPerm(A.graine + 7), ns = e / Math.max(0.02, A.detail_echelle), ring = A.genre === 'anneaux', x0 = C.W / 2, y0 = C.H / 2;
      const pf = A.profil === 'scie' ? t => texFrac(t) : A.profil === 'triangle' ? t => 1 - Math.abs(2 * texFrac(t) - 1) : t => 0.5 - 0.5 * Math.cos(2 * Math.PI * t);
      return texFill(C, (x, y) => { let t = ring ? Math.hypot(x - x0, y - y0) / e : R(x, y)[0] / e; if (A.distorsion) t += A.distorsion * (texFbm(P, x / ns, y / ns, A.detail, A.detail_rugosite, 2, false) - 0.5) * 2; return pf(t + A.phase); }); } },
  cellules: { f: 'src', ex: 'cellules(8, 1)', d: 'une cellule par case : galets, martelé, fissures', a: [['echelle', 8], ['graine', 0], ['aleatoire', 1], ['lissage', 0.3], ['mode', 'galets'], ['distance', 'ronde']], en: { mode: ['galets', 'creux', 'bords', 'lisse'], distance: ['ronde', 'losange', 'carree'] },
    fn: (C, A) => { const e = Math.max(0.2, A.echelle), al = texCl(A.aleatoire), sd = A.graine | 0, md = A.mode, k = Math.max(0.02, A.lissage) * e;
      const ni = Math.ceil(C.W / e) + 4, nj = Math.ceil(C.H / e) + 4, PX = new Float32Array(ni * nj), PY = new Float32Array(ni * nj); for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { PX[j * ni + i] = i - 2 + 0.5 + (texHash(i - 2, j - 2, sd) - 0.5) * al; PY[j * ni + i] = j - 2 + 0.5 + (texHash(i - 2, j - 2, sd + 77) - 0.5) * al; }
      const dist = A.distance === 'losange' ? (a, b) => Math.abs(a) + Math.abs(b) : A.distance === 'carree' ? (a, b) => Math.max(Math.abs(a), Math.abs(b)) : (a, b) => Math.hypot(a, b);
      return texNorm(texFill(C, (x, y) => { const gx = x / e, gy = y / e, ci = Math.floor(gx), cj = Math.floor(gy); let f1 = 1e9, f2 = 1e9, se = 0;
        for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const q = (j + 2) * ni + i + 2, d = dist(gx - PX[q], gy - PY[q]) * e; if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; if (md === 'lisse') se += Math.exp(-d / k); }
        if (md === 'creux') return Math.min(1, (f1 / (0.75 * e)) ** 2);
        if (md === 'bords') return f2 - f1;
        if (md === 'lisse') return -(-k * Math.log(se + 1e-12));
        const t = Math.min(1, (f2 - f1) / Math.max(1e-6, Math.max(0.05, A.lissage) * e * 1.6)); return 1 - (1 - t) * (1 - t); })); } },
  briques: { f: 'src', ex: 'briques(30, 12)', d: 'un mur de briques', a: [['largeur', 30], ['hauteur', 12], ['joint', 1.5], ['adouci', 0.6], ['decalage', 0.5]],
    fn: (C, A) => { const L = Math.max(0.3, A.largeur), Hh = Math.max(0.3, A.hauteur), jt = Math.max(0, A.joint) / 2, ad = Math.max(0, A.adouci);
      return texFill(C, (x, y) => { const r = Math.floor(y / Hh), fy = y - r * Hh, xx = x + r * A.decalage * L, fx = xx - Math.floor(xx / L) * L, d = Math.min(fx, L - fx, fy, Hh - fy) - jt; return ad > 0 ? texSS(0, ad, d) : d > 0 ? 1 : 0; }); } },
  damier: { f: 'src', ex: 'damier(10, 0.3)', d: 'des carrés, haut puis bas', a: [['echelle', 10], ['adouci', 0]],
    fn: (C, A) => { const e = Math.max(0.1, A.echelle), ad = texCl(A.adouci); return texFill(C, (x, y) => { const s = Math.sin(Math.PI * x / e) * Math.sin(Math.PI * y / e); return ad <= 0.001 ? (s >= 0 ? 1 : 0) : 0.5 + 0.5 * Math.max(-1, Math.min(1, s / ad)); }); } },
  hexagones: { f: 'src', ex: 'hexagones(12, 1)', d: 'un pavage d’hexagones (bord = "haut" : un nid d’abeille)', a: [['taille', 12], ['joint', 1], ['profil', 'plat'], ['bord', 'bas'], ['adouci', 0.5], ['angle', 0], ['tour', 0]], en: { profil: ['plat', 'rond', 'pointe'], bord: ['bas', 'haut'] },
    fn: (C, A) => { const t = Math.max(0.5, A.taille), a = t / 2, inr = Math.max(0.05, a - Math.max(0, A.joint) / 2), R = texRot(C, A.angle), ad = Math.max(0.01, A.adouci), pr = A.profil, up = A.bord === 'haut';
      return texFill(C, (x, y) => { const [u, v] = R(x, y), hd = texHexD(u, v, t); let w; if (pr === 'rond') { const r = hd / inr; w = r >= 1 ? 0 : Math.sqrt(1 - r * r) * texSS(0, ad, inr - hd); } else if (pr === 'pointe') w = Math.max(0, 1 - hd / inr); else w = texSS(0, ad, inr - hd); return up ? 1 - w : w; }); } },
  alveoles: { f: 'src', ex: 'alveoles(10, 1.15)', d: 'des creux arrondis en nid d’abeille : des coups de gouge', a: [['taille', 10], ['ouverture', 1.15], ['profil', 'rond'], ['etirement', 1], ['angle', 0], ['aleatoire', 0], ['graine', 0], ['tour', 0]], en: { profil: ['rond', 'doux', 'pointe'] },
    fn: (C, A) => { const t = Math.max(0.5, A.taille), Rr = Math.max(0.05, A.ouverture * t / 2), R = texRot(C, A.angle), st = Math.max(0.1, A.etirement), al = A.aleatoire * t * 0.35, sd = A.graine | 0, rh = t * Math.sqrt(3) / 2, pf = texCup(A.profil);
      return texFill(C, (x, y) => { let [u, v] = R(x, y); u /= st; const r0 = Math.round(v / rh); let dmax = 0;
        for (let r = r0 - 1; r <= r0 + 1; r++) { const off = (r & 1) ? t / 2 : 0, c0 = Math.round((u - off) / t); for (let c = c0 - 1; c <= c0 + 1; c++) { let px = c * t + off, py = r * rh; if (al) { px += (texHash(c, r, sd) - 0.5) * 2 * al; py += (texHash(c, r, sd + 9) - 0.5) * 2 * al; } const d = pf(Math.hypot(u - px, v - py) / Rr); if (d > dmax) dmax = d; } }
        return 1 - dmax; }); } },
  truchet: { f: 'src', ex: 'truchet(12, 2.5)', d: 'des tuiles à deux quarts de cercle : des chemins qui serpentent', a: [['taille', 12], ['largeur', 2.5], ['mode', 'rubans'], ['profil', 'rond'], ['graine', 0], ['angle', 0], ['tour', 0]], en: { mode: ['rubans', 'aplats'], profil: ['rond', 'plat', 'pointe'] },
    fn: (C, A) => { const T = Math.max(0.5, A.taille), r = T / 2, hw = Math.max(0.05, A.largeur / 2), R = texRot(C, A.angle), sd = A.graine | 0, pr = A.profil;
      return texFill(C, (x, y) => { const [u, v] = R(x, y), i = Math.floor(u / T), j = Math.floor(v / T); let fx = u - i * T; const fy = v - j * T, b = texHash(i, j, sd) < 0.5; if (b) fx = T - fx;
        const d0 = Math.hypot(fx, fy), d1 = Math.hypot(T - fx, T - fy), d = Math.min(Math.abs(d0 - r), Math.abs(d1 - r));
        if (A.mode === 'aplats') { const inA = d0 < r || d1 < r, col = (inA ? 0 : 1) ^ ((i + j) & 1) ^ (b ? 1 : 0), sm = texSS(0, hw, d); return 0.5 + (col ? 0.5 : -0.5) * sm; } // deux couleurs qui s'accordent d'une tuile à l'autre
        const q = d / hw; return q >= 1 ? 0 : pr === 'plat' ? texSS(0, 0.25, 1 - q) : pr === 'pointe' ? 1 - q : Math.sqrt(1 - q * q); }); } },
  spirale_or: { f: 'src', ex: 'spirale_or(150, 6)', d: 'des alvéoles posées à l’angle d’or : le cœur d’un tournesol', a: [['nombre', 150], ['taille', 6], ['genre', 'disque'], ['profil', 'rond'], ['divergence', 137.508], ['rayon', 0]], en: { genre: ['disque', 'tour'], profil: ['rond', 'doux', 'pointe'] },
    fn: (C, A) => { const n = Math.max(1, Math.min(20000, Math.round(A.nombre))), t = Math.max(0.3, A.taille), Rr = t / 2, pf = texCup(A.profil), dv = A.divergence * Math.PI / 180, pts = [];
      if (A.genre === 'tour') { for (let k = 0; k < n; k++) pts.push([(k + 0.5) / n * C.W, texFrac(k * A.divergence / 360) * C.H]); }
      else { const Rm = A.rayon > 0 ? A.rayon : Math.max(t, Math.min(C.W, C.H) / 2 - Rr), c = Rm / Math.sqrt(n); for (let k = 0; k < n; k++) { const r = c * Math.sqrt(k + 0.5), a = k * dv; pts.push([C.W / 2 + r * Math.cos(a), C.H / 2 + r * Math.sin(a)]); } }
      const B = new Map(), key = (i, j) => i * 100003 + j; for (const p of pts) { const k = key(Math.floor(p[0] / t), Math.floor(p[1] / t)); if (!B.has(k)) B.set(k, []); B.get(k).push(p); }
      return texFill(C, (x, y) => { const ci = Math.floor(x / t), cj = Math.floor(y / t); let dm = 0; for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const L = B.get(key(i, j)); if (L) for (const p of L) { const d = pf(Math.hypot(x - p[0], y - p[1]) / Rr); if (d > dm) dm = d; } } return 1 - dm; }); } },
  degrade: { f: 'src', ex: 'degrade(0)', d: 'monte d’un bord de la planche à l’autre', a: [['angle', 0]],
    fn: (C, A) => { const r = A.angle * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return texNorm(texFill(C, (x, y) => x * c + y * s)); } },
  degrade_centre: { f: 'src', ex: 'degrade_centre(1)', d: 'haut au centre, bas sur le bord de la planche', a: [['puissance', 1]],
    fn: (C, A) => { const p = Math.max(0.05, A.puissance) * 2; return texFill(C, (x, y) => { const r = Math.max(Math.abs(2 * x / C.W - 1), Math.abs(2 * y / C.H - 1)); return 1 - Math.pow(Math.min(1, r), p); }); } },
  image: { f: 'src', ex: 'image("nom de l’image")', d: 'une image du dessin en niveaux de gris, étirée sur la planche', a: [['fichier', '']],
    fn: (C, A) => { const I = texImgGet(A.fichier); if (!I) { const im = texImgFind(A.fichier); if (!im) throw new Error(trf('Image « {n} » introuvable : insérez-la d’abord dans le dessin (Importer › Insérer une image), puis écrivez son nom.', { n: A.fichier })); return new Float32Array(C.N).fill(0.5); }
      return texFill(C, (x, y) => { const u = Math.max(0, Math.min(I.w - 1, x / C.W * (I.w - 1))), v = Math.max(0, Math.min(I.h - 1, (1 - y / C.H) * (I.h - 1))), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, i1 = Math.min(I.w - 1, i + 1), j1 = Math.min(I.h - 1, j + 1), L = I.d, w = I.w;
        return (L[j * w + i] * (1 - a) + L[j * w + i1] * a) * (1 - b) + (L[j1 * w + i] * (1 - a) + L[j1 * w + i1] * a) * b; }); } },
  inverser: { f: 'ret', m: 1, ex: 'inverser(vagues(12))', d: 'les creux deviennent des bosses', a: [], fn: (C, A, M) => M[0].map(v => 1 - v) },
  contraste: { f: 'ret', m: 1, ex: 'contraste(bruit(10), 2)', d: 'accentue les écarts', a: [['force', 2]], fn: (C, A, M) => M[0].map(v => texCl(0.5 + (v - 0.5) * A.force)) },
  seuil: { f: 'ret', m: 1, ex: 'seuil(bruit(10), 0.5, 0.1)', d: 'tout noir ou tout blanc, de part et d’autre d’un niveau', a: [['niveau', 0.5], ['adouci', 0]], fn: (C, A, M) => M[0].map(v => A.adouci > 0 ? texSS(A.niveau - A.adouci, A.niveau + A.adouci, v) : v >= A.niveau ? 1 : 0) },
  plage: { f: 'ret', m: 1, ex: 'plage(bruit(10), 0.3, 0.7)', d: 'resserre les hauteurs entre deux niveaux', a: [['de_bas', 0], ['de_haut', 1], ['vers_bas', 0], ['vers_haut', 1]], fn: (C, A, M) => { const d = (A.de_haut - A.de_bas) || 1e-6; return M[0].map(v => A.vers_bas + texCl((v - A.de_bas) / d) * (A.vers_haut - A.vers_bas)); } },
  puissance: { f: 'ret', m: 1, ex: 'puissance(vagues(12), 2)', d: 'au-dessus de 1 les sommets s’affinent', a: [['exposant', 1]], fn: (C, A, M) => M[0].map(v => Math.pow(texCl(v), Math.max(0.01, A.exposant))) },
  flou: { f: 'ret', m: 1, ex: 'flou(seuil(bruit(10)), 1)', d: 'adoucit les arêtes (rayon en mm)', a: [['rayon', 1]], fn: (C, A, M) => texBlur(C, M[0], Math.max(0, A.rayon)) },
  plier: { f: 'ret', m: 1, ex: 'plier(vagues(12))', d: 'le milieu devient une arête vive : des crêtes', a: [], fn: (C, A, M) => M[0].map(v => 1 - Math.abs(2 * texCl(v) - 1)) },
  deformer: { f: 'ret', m: 2, ex: 'deformer(vagues(12), bruit(30), 5)', d: 'tord une carte par une autre (force en mm)', a: [['force', 5]],
    fn: (C, A, M) => { const c = M[0], d = M[1], f = new Float32Array(C.N), k = A.force * Math.SQRT1_2 * 2; for (let q = 0; q < C.N; q++) { const s = (d[q] - 0.5) * k; f[q] = texAt(C, c, C.X[q] + s, C.Y[q] + s); } return f; } },
  melange: { f: 'mix', m: 2, ex: 'melange(vagues(12), bruit(10), 0.5)', d: 'deux cartes et un facteur (nombre ou carte)', a: [['facteur', 1], ['mode', 'melanger']], mp: ['facteur'], en: { mode: ['melanger', 'ajouter', 'multiplier', 'soustraire', 'ecran', 'difference', 'plus_clair', 'plus_fonce', 'superposer'] },
    fn: (C, A, M) => { const a = M[0], b = M[1], F = A.facteur, f = new Float32Array(C.N), md = A.mode; for (let q = 0; q < C.N; q++) { const x = a[q], y = b[q], t = isTexMap(F) ? F[q] : F; let r;
      switch (md) { case 'ajouter': r = x + y; break; case 'multiplier': r = x * y; break; case 'soustraire': r = x - y; break; case 'ecran': r = 1 - (1 - x) * (1 - y); break; case 'difference': r = Math.abs(x - y); break; case 'plus_clair': r = Math.max(x, y); break; case 'plus_fonce': r = Math.min(x, y); break; case 'superposer': r = x < 0.5 ? 2 * x * y : 1 - 2 * (1 - x) * (1 - y); break; default: r = y; }
      f[q] = x + (r - x) * t; } return f; } },
  plus_haut: { f: 'mix', m: 2, ex: 'plus_haut(vagues(12), bruit(10))', d: 'garde le plus haut des deux', a: [], fn: (C, A, M) => M[0].map((v, q) => Math.max(v, M[1][q])) },
  plus_bas: { f: 'mix', m: 2, ex: 'plus_bas(vagues(12), bruit(10))', d: 'garde le plus bas des deux', a: [], fn: (C, A, M) => M[0].map((v, q) => Math.min(v, M[1][q])) },
  masque: { f: 'mix', m: 3, ex: 'masque(vagues(12), bruit(10), degrade(0))', d: 'la 1re carte sur le noir, la 2e sur le blanc du masque', a: [], fn: (C, A, M) => M[0].map((v, q) => v + (M[1][q] - v) * texCl(M[2][q])) },
  planche: { f: 'cadre', ex: 'planche(120, 80);', d: 'le rectangle que couvre la texture, en mm', a: [['largeur', 120], ['hauteur', 80]] },
  relief: { f: 'cadre', ex: 'relief(h, hauteur = 1.5);', d: 'la carte finale et sa hauteur en mm', a: [['hauteur', 1]], m: 1 },
};
function texCup(pr) { return pr === 'pointe' ? t => t >= 1 ? 0 : 1 - t : pr === 'doux' ? t => t >= 1 ? 0 : (1 - t * t) * (1 - t * t) : t => t >= 1 ? 0 : Math.sqrt(1 - t * t); }
// distance « hexagonale » au centre de la case la plus proche (0 au centre, t/2 sur le bord), pointe en haut
function texHexD(u, v, t) { const rh = t * Math.sqrt(3) / 2, r0 = Math.round(v / rh); let best = 1e9; const n1 = [1, 0], n2 = [0.5, Math.sqrt(3) / 2], n3 = [-0.5, Math.sqrt(3) / 2];
  for (let r = r0 - 1; r <= r0 + 1; r++) { const off = (r & 1) ? t / 2 : 0, c0 = Math.round((u - off) / t); for (let c = c0 - 1; c <= c0 + 1; c++) { const a = u - (c * t + off), b = v - r * rh, d = Math.max(Math.abs(a * n1[0] + b * n1[1]), Math.abs(a * n2[0] + b * n2[1]), Math.abs(a * n3[0] + b * n3[1])); if (d < best) best = d; } } return best; }
function texAt(C, f, x, y) { const u = Math.max(0, Math.min(C.nx - 1, x / C.dx)), v = Math.max(0, Math.min(C.ny - 1, (C.H - y) / C.dy)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, i1 = Math.min(C.nx - 1, i + 1), j1 = Math.min(C.ny - 1, j + 1), w = C.nx;
  return (f[j * w + i] * (1 - a) + f[j * w + i1] * a) * (1 - b) + (f[j1 * w + i] * (1 - a) + f[j1 * w + i1] * a) * b; }
function texBlur(C, src, mm) { const r = Math.round(mm / Math.min(C.dx, C.dy)); if (r < 1) return src.slice(); let A = src.slice(), B = new Float32Array(C.N); const { nx, ny } = C;
  for (let pass = 0; pass < 3; pass++) { for (let j = 0; j < ny; j++) { const o = j * nx; let s = 0; for (let i = -r; i <= r; i++) s += A[o + Math.max(0, Math.min(nx - 1, i))]; for (let i = 0; i < nx; i++) { B[o + i] = s / (2 * r + 1); s += A[o + Math.min(nx - 1, i + r + 1)] - A[o + Math.max(0, i - r)]; } }
    for (let i = 0; i < nx; i++) { let s = 0; for (let j = -r; j <= r; j++) s += B[Math.max(0, Math.min(ny - 1, j)) * nx + i]; for (let j = 0; j < ny; j++) { A[j * nx + i] = s / (2 * r + 1); s += B[Math.min(ny - 1, j + r + 1) * nx + i] - B[Math.max(0, j - r) * nx + i]; } } }
  return A; }

// ---------- images du dessin citées par image("nom") ----------
const TEXIMG = { map: new Map(), ver: 0, wait: new Set() };
function texImgFind(name) { const n = String(name || '').trim().toLowerCase(), base = n.replace(/\.[a-z0-9]{2,5}$/i, ''); return (S.images || []).find(im => { const m = String(im.name || '').toLowerCase(); return m === n || m.replace(/\.[a-z0-9]{2,5}$/i, '') === base; }) || null; }
function texImgGet(name) { const im = texImgFind(name); if (!im || !imgData[im.id]) return null; const c = TEXIMG.map.get(im.id); if (c) return c; if (typeof Image === 'undefined' || TEXIMG.wait.has(im.id)) return null; TEXIMG.wait.add(im.id);
  const el = new Image(); el.onload = () => { const k = Math.min(1, 1024 / Math.max(el.naturalWidth, el.naturalHeight)), w = Math.max(2, Math.round(el.naturalWidth * k)), h = Math.max(2, Math.round(el.naturalHeight * k)), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.drawImage(el, 0, 0, w, h); const px = g.getImageData(0, 0, w, h).data, d = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) d[i] = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255; TEXIMG.map.set(im.id, { w, h, d }); TEXIMG.wait.delete(im.id); TEXIMG.ver++; texUiRefresh(); if (typeof draw === 'function') draw(); if (typeof rvReq === 'function') rvReq(); };
  el.onerror = () => TEXIMG.wait.delete(im.id); el.src = imgData[im.id]; return null; }

// ---------- évaluation ----------
// opt : { res : points sur le plus grand côté, W, H : taille imposée (relief posé) } → { f (0..1), nx, ny, W, H, haut }
function texRun(src, opt) {
  const prog = texParse(src), V = new Map(); let C = null, W = opt.W || 120, H = opt.H || 80, fin = null, haut = 1, plan = null;
  const ctx = line => { if (!C) { if (!(W > 0 && H > 0)) throw texErr('Planche vide', line); C = texCtx(W, H, opt.res || 256); if (C.N > 8e6) throw texErr('Texture trop fine pour sa taille : baissez la précision des reliefs', line); } return C; };
  const asMap = (v, line) => isTexMap(v) ? v : typeof v === 'number' ? new Float32Array(ctx(line).N).fill(v) : (() => { throw texErr('Une carte ou un nombre est attendu', line); })();
  function call(e) {
    const B = TEXB[e.n]; if (!B) { const s = texSuggest(e.n); throw texErr(trf('« {n} » n’est pas une brique{s}', { n: e.n, s: s ? ' ' + trf('(vouliez-vous « {s} » ?)', { s }) : '' }), e.line); }
    if (B.f === 'cadre' && e.n !== 'relief' && e.n !== 'planche') throw texErr('Brique de cadre mal placée', e.line);
    const m = B.m || 0, M = [], A = {}, names = B.a.map(x => x[0]); let pos = 0;
    for (const a of e.args) {
      if (a.name) { if (!names.includes(a.name)) throw texErr(trf('« {a} » n’est pas un réglage de {b} (réglages : {l})', { a: a.name, b: e.n, l: names.join(', ') || '—' }), a.line); if (a.name in A) throw texErr(trf('« {a} » donné deux fois', { a: a.name }), a.line); A[a.name] = ev(a.e); continue; }
      if (pos < m) { M.push(ev(a.e)); pos++; continue; }
      const k = pos - m; if (k >= names.length) throw texErr(trf('Trop de réglages pour {b}', { b: e.n }), a.line); if (names[k] in A) throw texErr(trf('« {a} » donné deux fois', { a: names[k] }), a.line); A[names[k]] = ev(a.e); pos++;
    }
    if (M.length < m) { if (e.n === 'masque') while (M.length < m) M.push(0); else throw texErr(trf('{b} attend {n} carte(s)', { b: e.n, n: m }), e.line); }
    for (const [k, d] of B.a) { if (!(k in A)) A[k] = d; const v = A[k];
      if (typeof d === 'string') { if (typeof v !== 'string') throw texErr(trf('« {a} » attend un mot entre guillemets', { a: k }), e.line); const en = B.en && B.en[k]; if (en && !en.includes(v)) throw texErr(trf('« {v} » : {a} vaut {l}', { v, a: k, l: en.join(', ') }), e.line); }
      else if (isTexMap(v)) { if (!(B.mp || []).includes(k)) throw texErr(trf('« {a} » attend un nombre, pas une carte', { a: k }), e.line); }
      else if (typeof v !== 'number' || !isFinite(v)) throw texErr(trf('« {a} » attend un nombre', { a: k }), e.line); }
    if (e.n === 'planche') { if (C) throw texErr('planche(…) doit venir avant les briques', e.line); if (!(A.largeur > 0 && A.hauteur > 0)) throw texErr('La planche doit avoir une largeur et une hauteur', e.line); plan = [A.largeur, A.hauteur]; if (!opt.W) { W = A.largeur; H = A.hauteur; } return 0; }
    if (e.n === 'relief') { fin = asMap(M[0], e.line); haut = A.hauteur; if (!(haut > 0)) throw texErr('La hauteur du relief doit être plus grande que 0', e.line); return fin; }
    const c = ctx(e.line); const Mm = M.map(v => asMap(v, e.line));
    try { return B.fn(c, A, Mm); } catch (err) { throw err.texLine ? err : texErr(err.message, e.line); }
  }
  function ev(e) {
    switch (e.k) {
      case 'num': return e.v; case 'str': return e.v;
      case 'var': { if (!V.has(e.n)) { if (TEXB[e.n]) throw texErr(trf('« {n} » est une brique : écrivez {n}(…)', { n: e.n }), e.line); const s = texSuggest(e.n, [...V.keys()]); throw texErr(trf('« {n} » n’a pas de valeur{s}', { n: e.n, s: s ? ' ' + trf('(vouliez-vous « {s} » ?)', { s }) : '' }), e.line); } return V.get(e.n); }
      case 'neg': { const a = ev(e.a); return typeof a === 'number' ? -a : isTexMap(a) ? a.map(v => -v) : (() => { throw texErr('Signe moins devant un mot', e.line); })(); }
      case 'call': return call(e);
      case 'bin': { const a = ev(e.a), b = ev(e.b); if (typeof a === 'string' || typeof b === 'string') throw texErr('Calcul avec un mot entre guillemets', e.line);
        const op = e.op, f = op === '+' ? (x, y) => x + y : op === '-' ? (x, y) => x - y : op === '*' ? (x, y) => x * y : (x, y) => y === 0 ? 0 : x / y;
        if (typeof a === 'number' && typeof b === 'number') return f(a, b);
        const A = asMap(a, e.line), B = asMap(b, e.line), r = new Float32Array(A.length); for (let q = 0; q < A.length; q++) r[q] = f(A[q], B[q]); return r; }
    }
  }
  for (const s of prog) { const v = ev(s.e); if (s.k === 'set') { if (TEXB[s.n]) throw texErr(trf('« {n} » est le nom d’une brique : choisissez un autre nom', { n: s.n }), s.line); V.set(s.n, v); } }
  if (!fin) throw texErr('Il manque la dernière ligne : relief(carte, hauteur = …);');
  ctx(); const f = fin.slice(); texNorm(f); return { f, nx: C.nx, ny: C.ny, W: C.W, H: C.H, haut, plan };
}
function texSuggest(n, extra) { const L = [...Object.keys(TEXB), ...(extra || [])], d = (a, b) => { const m = a.length, k = b.length, D = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= k; j++) D[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= k; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return D[m][k]; };
  let best = '', bd = 3; for (const x of L) { const v = d(n.toLowerCase(), x.toLowerCase()); if (v < bd) { bd = v; best = x; } } return best; }

// ---------- curseurs : les premières lignes « nom = nombre; // texte [mini:pas:maxi] » ----------
const TEX_SL_RE = /^\s*([A-Za-z_][\w]*)\s*=\s*(-?\d+(?:\.\d+)?|-?\.\d+)\s*;?\s*(?:\/\/\s*([^\[]*?)\s*(?:\[\s*(-?[\d.]+)\s*:\s*(-?[\d.]+)\s*(?::\s*(-?[\d.]+)\s*)?\])?\s*)?$/;
function texSliders(src) { const L = src.split('\n'), out = []; for (let i = 0; i < L.length; i++) { const l = L[i]; if (!l.trim() || /^\s*\/\//.test(l)) continue; const m = l.match(TEX_SL_RE); if (!m) break; const v = +m[2]; let lo, st, hi;
    if (m[4] !== undefined) { lo = +m[4]; if (m[6] !== undefined) { st = +m[5]; hi = +m[6]; } else { hi = +m[5]; st = 0; } } else { lo = 0; hi = Math.max(Math.abs(v) * 2.5, 1); st = 0; }
    if (!(hi > lo)) hi = lo + 1; if (!(st > 0)) { const r = hi - lo; st = r <= 2 ? 0.01 : r <= 20 ? 0.1 : r <= 200 ? 1 : 5; }
    out.push({ line: i, name: m[1], v, label: (m[3] || '').trim() || m[1], lo, hi, st }); } return out; }
function texSetLine(src, line, v) { const L = src.split('\n'); L[line] = L[line].replace(/(=\s*)(-?\d+(?:\.\d+)?|-?\.\d+)/, '$1' + v); return L.join('\n'); }
function texSetPlanche(src, W, H) { const f = v => String(+(+v).toFixed(2)); const re = /planche\s*\([^)]*\)/; return re.test(src) ? src.replace(re, 'planche(' + f(W) + ', ' + f(H) + ')') : 'planche(' + f(W) + ', ' + f(H) + ');\n' + src; }

// ---------- lumière rasante (vignettes, aperçu) ----------
function texShade(R, cv, hz) { const { nx, ny, f } = R, dx = R.W / (nx - 1), dy = R.H / (ny - 1); cv.width = nx; cv.height = ny; const g = cv.getContext('2d'), im = g.createImageData(nx, ny), D = im.data, L = [-0.55, 0.55, 0.63], ln = Math.hypot(...L);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, a = f[j * nx + Math.max(0, i - 1)], b = f[j * nx + Math.min(nx - 1, i + 1)], c = f[Math.max(0, j - 1) * nx + i], d = f[Math.min(ny - 1, j + 1) * nx + i];
    const gx = (b - a) * hz / (2 * dx), gy = (c - d) * hz / (2 * dy), nl = Math.hypot(gx, gy, 1), lam = Math.max(0, (-gx * L[0] - gy * L[1] + L[2]) / (nl * ln)), s = 0.28 + 0.8 * lam + 0.08 * f[k];
    D[k * 4] = Math.min(255, 236 * s); D[k * 4 + 1] = Math.min(255, 192 * s); D[k * 4 + 2] = Math.min(255, 140 * s); D[k * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); }

// ---------- bibliothèque ----------
// [nom, description, recette sans la planche (les curseurs en tête)]
const TEX_LIB = [
  ['Vagues troublées', 'des vagues qui ondulent, comme une eau un peu agitée', 'echelle = 12;   // taille d’une vague (mm) [4:1:40]\ntrouble = 0.5;  // ondulation [0:0.05:2]\nhaut = 1.5;     // hauteur (mm) [0.2:0.1:5]\n§\nh = vagues(echelle, angle = 90, distorsion = trouble, detail = 3, detail_echelle = 0.4);\nrelief(h, hauteur = haut);'],
  ['Fond martelé', 'des petites cuvettes adoucies, sous un motif', 'taille = 6;   // taille d’une cuvette (mm) [2:0.5:20]\nhaut = 0.8;   // hauteur (mm) [0.2:0.1:3]\n§\nh = flou(cellules(taille, 3, mode = "creux", distance = "ronde"), 0.4);\nrelief(h, hauteur = haut);'],
  ['Bois veiné', 'des veines en dents de scie, très tordues : un fil de bois', 'echelle = 9;  // écart des veines (mm) [3:0.5:30]\nhaut = 0.5;   // hauteur (mm) [0.2:0.1:3]\n§\nh = vagues(echelle, angle = 90, profil = "scie", distorsion = 1.2, detail = 4, detail_echelle = 0.25);\nrelief(h, hauteur = haut);'],
  ['Écailles', 'des écailles qui s’effacent vers le bord de la planche', 'taille = 5;   // taille d’une écaille (mm) [2:0.5:20]\nhaut = 1.2;   // hauteur (mm) [0.2:0.1:4]\n§\nh = cellules(taille, 4, mode = "lisse", lissage = 0.12) * degrade_centre();\nrelief(h, hauteur = haut);'],
  ['Pierre fissurée', 'une pierre parcourue de fissures', 'taille = 16;  // taille d’une plaque (mm) [6:1:50]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nf = cellules(taille, 2, mode = "bords");\nh = deformer(seuil(f, 0.12, 0.08), bruit(25, detail = 3), 4) * bruit(6, detail = 4);\nrelief(h, hauteur = haut);'],
  ['Panneau d’hexagones', 'des hexagones en pyramides à six faces', 'taille = 14;  // taille d’un hexagone (mm) [5:1:40]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nh = hexagones(taille, joint = 1.5, profil = "pointe");\nrelief(h, hauteur = haut);'],
  ['Coups de gouge', 'des creux qui se mordent en arêtes vives, comme à la gouge', 'taille = 10;  // taille d’un coup (mm) [4:0.5:30]\nhaut = 1.2;   // hauteur (mm) [0.2:0.1:4]\n§\nh = alveoles(taille, ouverture = 1.15, etirement = 1.6, angle = 90, aleatoire = 0.3);\nrelief(h, hauteur = haut);'],
  ['Tuiles de Truchet', 'des rubans qui serpentent sans fin', 'taille = 15;  // taille d’une tuile (mm) [5:1:40]\nruban = 3;    // largeur du ruban (mm) [1:0.5:10]\nhaut = 1;     // hauteur (mm) [0.2:0.1:4]\n§\nh = truchet(taille, largeur = ruban);\nrelief(h, hauteur = haut);'],
  ['Tournesol', 'des alvéoles posées à l’angle d’or : le cœur d’un tournesol', 'nombre = 233; // nombre d’alvéoles [20:1:2000]\ntaille = 5;   // taille d’une alvéole (mm) [2:0.5:20]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nh = spirale_or(nombre, taille);\nrelief(h, hauteur = haut);'],
  ['Alvéoles', 'un nid d’abeille régulier', 'taille = 9;   // taille d’une case (mm) [3:0.5:30]\nhaut = 1.2;   // hauteur (mm) [0.2:0.1:4]\n§\nh = hexagones(taille, joint = 1.4, profil = "rond", bord = "haut");\nrelief(h, hauteur = haut);'],
  ['Ardoises', 'des tuiles plates, irrégulières', 'taille = 22;  // largeur d’une ardoise (mm) [8:1:60]\nhaut = 1;     // hauteur (mm) [0.2:0.1:4]\n§\nb = briques(taille, taille * 0.6, joint = 1, adouci = 0.4);\nh = deformer(b, bruit(30, detail = 2), 2) * (0.85 + 0.15 * bruit(8, detail = 3));\nrelief(h, hauteur = haut);'],
  ['Bardage à clins', 'des planches qui se recouvrent', 'lame = 14;    // largeur d’une lame (mm) [5:1:40]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nh = vagues(lame, angle = 90, profil = "scie") + 0.06 * bruit(4, etirement = 8, detail = 3);\nrelief(h, hauteur = haut);'],
  ['Capitonné', 'des losanges gonflés, comme un dossier de fauteuil', 'taille = 18;  // taille d’un losange (mm) [6:1:50]\nhaut = 2;     // hauteur (mm) [0.2:0.1:6]\n§\na = vagues(taille, angle = 60, profil = "triangle");\nb = vagues(taille, angle = -60, profil = "triangle");\nh = puissance(plus_bas(a, b), 0.45);\nrelief(h, hauteur = haut);'],
  ['Cernes de souche', 'les anneaux d’un tronc scié', 'ecart = 4;    // écart des cernes (mm) [1.5:0.5:15]\nhaut = 0.8;   // hauteur (mm) [0.2:0.1:3]\n§\nh = vagues(ecart, genre = "anneaux", profil = "scie", distorsion = 0.5, detail = 3, detail_echelle = 0.15);\nrelief(h, hauteur = haut);'],
  ['Cible', 'des anneaux francs, bords adoucis', 'ecart = 10;   // écart des anneaux (mm) [3:0.5:30]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nh = seuil(vagues(ecart, genre = "anneaux"), 0.5, 0.18);\nrelief(h, hauteur = haut);'],
  ['Cordage', 'des torons serrés, en biais', 'toron = 12;   // largeur d’une corde (mm) [5:1:30]\nhaut = 2;     // hauteur (mm) [0.2:0.1:6]\n§\nr = puissance(vagues(toron, angle = 90), 0.5);\nt = vagues(toron * 0.5, angle = 50, profil = "triangle");\nh = r * (0.35 + 0.65 * t);\nrelief(h, hauteur = haut);'],
  ['Coulée de lave', 'des plis lents, tordus', 'echelle = 9;  // écart des plis (mm) [3:0.5:30]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nh = deformer(vagues(echelle, angle = 80, profil = "triangle"), bruit(35, detail = 3), echelle * 1.2);\nrelief(h, hauteur = haut);'],
  ['Coussins', 'des carrés tout en rondeurs', 'taille = 16;  // taille d’un coussin (mm) [5:1:50]\nhaut = 2;     // hauteur (mm) [0.2:0.1:6]\n§\nh = puissance(vagues(taille, angle = 0) * vagues(taille, angle = 90), 0.4);\nrelief(h, hauteur = haut);'],
  ['Cuir grainé', 'un grain fin, irrégulier', 'grain = 2.5;  // taille du grain (mm) [1:0.1:10]\nhaut = 0.4;   // hauteur (mm) [0.1:0.05:2]\n§\nh = cellules(grain, 3, mode = "galets", lissage = 0.4) + 0.4 * bruit(grain * 3, detail = 3);\nrelief(h, hauteur = haut);'],
  ['Cuivre martelé', 'les coups de panne d’un marteau', 'taille = 7;   // taille d’un coup (mm) [2:0.5:25]\nhaut = 0.8;   // hauteur (mm) [0.2:0.1:3]\n§\nh = flou(cellules(taille, 5, mode = "creux"), 0.5);\nrelief(h, hauteur = haut);'],
  ['Dunes', 'le vent sur le sable', 'echelle = 10; // écart des rides (mm) [3:0.5:30]\nhaut = 1.2;   // hauteur (mm) [0.2:0.1:4]\n§\nh = deformer(vagues(echelle, angle = 10, profil = "scie"), bruit(40, detail = 2), echelle);\nrelief(h, hauteur = haut);'],
  ['Écorce', 'des sillons profonds, dans le sens du tronc', 'echelle = 6;  // écart des sillons (mm) [2:0.5:20]\nhaut = 2;     // hauteur (mm) [0.2:0.1:6]\n§\nh = bruit(echelle, etirement = 6, angle = 90, detail = 4, genre = "cretes", distorsion = 0.3);\nrelief(h, hauteur = haut);'],
  ['Écume', 'des bulles dans des bulles', 'bulle = 10;   // taille des grosses bulles (mm) [3:0.5:30]\nhaut = 1.2;   // hauteur (mm) [0.2:0.1:4]\n§\nh = plus_haut(cellules(bulle, 1, mode = "galets"), 0.75 * cellules(bulle * 0.4, 2, mode = "galets"));\nrelief(h, hauteur = haut);'],
  ['Fourrure', 'des mèches couchées', 'meche = 2.5;  // finesse des mèches (mm) [1:0.1:10]\nhaut = 0.8;   // hauteur (mm) [0.2:0.1:3]\n§\nh = bruit(meche, etirement = 7, angle = 30, detail = 3, distorsion = 0.6, genre = "cretes");\nrelief(h, hauteur = haut);'],
  ['Galets de rivière', 'ronds, polis, serrés', 'taille = 12;  // taille d’un galet (mm) [4:0.5:40]\nhaut = 2;     // hauteur (mm) [0.2:0.1:6]\n§\nh = cellules(taille, 7, mode = "galets", lissage = 0.6);\nrelief(h, hauteur = haut);'],
  ['Gaufre', 'des cases creuses aux bords droits', 'case = 10;    // taille d’une case (mm) [4:0.5:30]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nx = seuil(inverser(plier(vagues(case, profil = "scie"))), 0.82, 0.04);\ny = seuil(inverser(plier(vagues(case, angle = 90, profil = "scie"))), 0.82, 0.04);\nh = plus_haut(x, y);\nrelief(h, hauteur = haut);'],
  ['Houle', 'la mer un jour de vent', 'echelle = 25; // longueur de la houle (mm) [8:1:80]\nhaut = 2;     // hauteur (mm) [0.2:0.1:6]\n§\nh = vagues(echelle, angle = 80, distorsion = 0.6, detail = 3, detail_echelle = 0.3) + 0.25 * vagues(echelle * 0.3, angle = 60, distorsion = 0.4);\nrelief(h, hauteur = haut);'],
  ['Marbre veiné', 'des veines fines qui courent', 'echelle = 30; // écart des veines (mm) [10:1:80]\nhaut = 0.6;   // hauteur (mm) [0.1:0.05:2]\n§\nh = puissance(plier(vagues(echelle, angle = 30, distorsion = 1.5, detail = 5, detail_echelle = 0.6)), 8);\nrelief(h, hauteur = haut);'],
  ['Moiré', 'deux trames qui se croisent presque', 'trame = 3;    // pas des trames (mm) [1:0.1:10]\nhaut = 0.6;   // hauteur (mm) [0.1:0.05:2]\n§\nh = melange(vagues(trame, angle = 0), vagues(trame, angle = 6), 0.5);\nrelief(h, hauteur = haut);'],
  ['Montagnes', 'des crêtes vues du ciel', 'echelle = 30; // taille des massifs (mm) [8:1:100]\nhaut = 3;     // hauteur (mm) [0.5:0.1:10]\n§\nh = bruit(echelle, detail = 6, genre = "cretes", rugosite = 0.5);\nrelief(h, hauteur = haut);'],
  ['Mosaïque', 'des tesselles presque en rang', 'taille = 6;   // taille d’une tesselle (mm) [2:0.5:20]\nhaut = 1;     // hauteur (mm) [0.2:0.1:4]\n§\nh = seuil(cellules(taille, 1, aleatoire = 0.25, mode = "bords", distance = "carree"), 0.1, 0.05);\nrelief(h, hauteur = haut);'],
  ['Nervures', 'le dessin d’une feuille', 'taille = 14;  // taille des alvéoles (mm) [5:1:40]\nhaut = 1;     // hauteur (mm) [0.2:0.1:4]\n§\nh = deformer(inverser(seuil(cellules(taille, 3, mode = "bords"), 0.07, 0.05)), bruit(20), 2);\nrelief(h, hauteur = haut);'],
  ['Nuages', 'des masses douces', 'echelle = 20; // taille des nuages (mm) [5:1:80]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nh = bruit(echelle, detail = 5);\nrelief(h, hauteur = haut);'],
  ['Parquet', 'des lames décalées, avec leur fil', 'lame = 10;    // largeur d’une lame (mm) [4:0.5:30]\nhaut = 0.8;   // hauteur (mm) [0.2:0.1:3]\n§\nh = briques(lame * 6, lame, joint = 0.8, adouci = 0.2, decalage = 0.33) * (0.8 + 0.2 * bruit(3, etirement = 10, detail = 3));\nrelief(h, hauteur = haut);'],
  ['Peau de crocodile', 'des écailles carrées, serrées', 'taille = 7;   // taille d’une écaille (mm) [3:0.5:25]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nh = cellules(taille, 2, aleatoire = 0.35, mode = "galets", distance = "carree", lissage = 0.5);\nrelief(h, hauteur = haut);'],
  ['Point de Hongrie', 'des chevrons de parquet', 'lame = 6;     // largeur d’une lame (mm) [2:0.5:20]\nhaut = 0.8;   // hauteur (mm) [0.2:0.1:3]\n§\nh = deformer(vagues(lame, angle = 90, profil = "scie"), vagues(lame * 3, profil = "triangle"), lame * 1.4);\nrelief(h, hauteur = haut);'],
  ['Pointes de diamant', 'des pyramides en rangs', 'taille = 10;  // taille d’une pointe (mm) [3:0.5:30]\nhaut = 2;     // hauteur (mm) [0.2:0.1:6]\n§\nh = plus_bas(vagues(taille, angle = 0, profil = "triangle"), vagues(taille, angle = 90, profil = "triangle"));\nrelief(h, hauteur = haut);'],
  ['Ronds dans l’eau', 'une pierre tombée au centre', 'ecart = 6;    // écart des rides (mm) [2:0.5:20]\nhaut = 1.2;   // hauteur (mm) [0.2:0.1:4]\n§\nh = vagues(ecart, genre = "anneaux") * degrade_centre(1.5);\nrelief(h, hauteur = haut);'],
  ['Strates', 'la roche en couches', 'couche = 8;   // épaisseur d’une couche (mm) [3:0.5:30]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nh = vagues(couche, angle = 90, profil = "scie", distorsion = 0.5, detail = 3, detail_echelle = 0.12) + 0.12 * bruit(3, etirement = 4, detail = 3);\nrelief(h, hauteur = haut);'],
  ['Tatami', 'des fines lamelles croisées par carrés', 'carre = 20;   // taille d’un carré (mm) [6:1:60]\nhaut = 0.6;   // hauteur (mm) [0.1:0.05:2]\n§\nh = masque(vagues(carre / 10, angle = 0), vagues(carre / 10, angle = 90), damier(carre));\nrelief(h, hauteur = haut);'],
  ['Terre craquelée', 'le fond d’une mare à sec', 'taille = 14;  // taille d’une plaque (mm) [5:1:50]\nhaut = 1.2;   // hauteur (mm) [0.2:0.1:4]\n§\nh = seuil(cellules(taille, 4, mode = "bords"), 0.06, 0.03) * (0.88 + 0.12 * bruit(5, detail = 3));\nrelief(h, hauteur = haut);'],
  ['Tissu plissé', 'des plis qui tombent', 'pli = 12;     // écart des plis (mm) [4:1:40]\nhaut = 2;     // hauteur (mm) [0.2:0.1:6]\n§\nh = vagues(pli, angle = 0, distorsion = 0.7, detail = 2, detail_echelle = 0.2);\nrelief(h, hauteur = haut);'],
  ['Toile', 'une trame serrée, comme du lin', 'fil = 2.4;    // pas des fils (mm) [1:0.1:8]\nhaut = 0.4;   // hauteur (mm) [0.1:0.05:2]\n§\nh = masque(vagues(fil, angle = 0), vagues(fil, angle = 90), damier(fil / 2, adouci = 0.4));\nrelief(h, hauteur = haut);'],
  ['Tôle ondulée', 'des ondes bien régulières', 'onde = 14;    // pas des ondes (mm) [4:1:40]\nhaut = 2;     // hauteur (mm) [0.2:0.1:6]\n§\nh = vagues(onde, angle = 0);\nrelief(h, hauteur = haut);'],
  ['Vagues au centre', 'elles s’effacent vers un bord tout plat', 'echelle = 12; // taille d’une vague (mm) [4:1:40]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nh = vagues(echelle, angle = 90) * degrade_centre(2);\nrelief(h, hauteur = haut);'],
  ['Vannerie', 'des brins tressés dessus-dessous', 'brin = 4;     // largeur d’un brin (mm) [2:0.5:12]\nhaut = 1.2;   // hauteur (mm) [0.2:0.1:4]\n§\nh = masque(vagues(brin, angle = 0), vagues(brin, angle = 90), damier(brin * 3, adouci = 0.3));\nrelief(h, hauteur = haut);'],
  ['Vieux mur', 'des pierres taillées, usées', 'pierre = 26;  // largeur d’une pierre (mm) [10:1:60]\nhaut = 1.5;   // hauteur (mm) [0.2:0.1:5]\n§\nb = briques(pierre, pierre * 0.55, joint = 2.5, adouci = 1.2);\nh = deformer(b, bruit(18, detail = 3), 2) * (0.75 + 0.25 * bruit(5, detail = 3));\nrelief(h, hauteur = haut);'],
].map(([n, d, r]) => ({ n, d, src: '// ' + n + ' : ' + d + '\n' + r.replace('§', 'planche(120, 80);') }))
  .sort((a, b) => a.n.localeCompare(b.n, 'fr'));

// ---------- fenêtre « Textures » ----------
const TEX_HELP = "<p>Une ligne par étape. <code>h = vagues(12, angle = 90);</code> range une carte sous un nom ; <code>relief(h, hauteur = 1.5);</code> termine la recette avec la hauteur en mm. Les cartes se combinent par <code>+ - * /</code> : <code>0.3 * bruit(24)</code> pèse 30 %.</p> <p>Les premières lignes <code>taille = 12; // taille (mm) [4:1:40]</code> deviennent des curseurs : texte après <code>//</code>, course <code>[mini:pas:maxi]</code>. <code>planche(120, 80);</code> donne la taille de l’aperçu ; une fois posée, la texture couvre son cadre, à l’échelle : 1 mm de la recette = 1 mm de bois.</p> <p>La liste « Briques… » insère un exemple ; Tab complète un nom de brique. <code>image(\"nom\")</code> reprend une image insérée dans le dessin.</p>";
const TEXUI = { it: null, timer: 0, thumbs: new Map(), libName: null, built: false };
function texOpen(it) {
  texBuild(); TEXUI.it = it && it.kind === 'tex' ? it : null;
  const src = TEXUI.it ? TEXUI.it.tex.src : (TEXUI.lastSrc || (TEX_LIB.find(x => x.n === 'Vagues troublées') || TEX_LIB[0]).src);
  TEXUI.libName = TEXUI.it ? TEXUI.it.name : TEXUI.lastName || 'Vagues troublées';
  $('#texSrc').value = src; texOnDefault(); texUiRefresh(true); texLibRender();
  fwOpen('texWin');
}
function texOnDefault() { const sel = (typeof selShapes === 'function' ? selShapes() : []).filter(s => s.closed); const o = $('#texOn'); o.querySelector('option[value="sel"]').disabled = !sel.length; if (!TEXUI.it) o.value = sel.length ? 'sel' : 'stock'; o.parentElement.hidden = !!TEXUI.it;
  $('#texApply').hidden = !TEXUI.it; if (TEXUI.it) $('#texApply').textContent = trf('Appliquer à « {n} »', { n: TEXUI.it.name }); }
function texBuild() {
  if (TEXUI.built) return; TEXUI.built = true;
  $('#texHelp').innerHTML = tr(TEX_HELP);
  const B = $('#texBricks'), fam = { src: 'Sources', ret: 'Retouches', mix: 'Mélanges', cadre: 'Cadre' };
  B.innerHTML = '<option value="">' + escHtml(tr('Briques…')) + '</option>' + Object.entries(fam).map(([f, l]) => '<optgroup label="' + escHtml(tr(l)) + '">' + Object.entries(TEXB).filter(([, b]) => b.f === f).map(([k, b]) => '<option value="' + k + '">' + escHtml(b.ex + ' — ' + tr(b.d)) + '</option>').join('') + '</optgroup>').join('');
  B.onchange = () => { const b = TEXB[B.value]; B.value = ''; if (!b) return; const ta = $('#texSrc'), a = ta.selectionStart, z = ta.selectionEnd; ta.setRangeText(b.ex, a, z, 'end'); ta.focus(); texUiRefresh(); };
  const ta = $('#texSrc'); ta.oninput = () => texUiRefresh();
  ta.onkeydown = e => { if (e.key !== 'Tab' || e.shiftKey) return; const p = ta.selectionStart, before = ta.value.slice(0, p), m = before.match(/[A-Za-z_]+$/); if (!m) return; const w = m[0], c = Object.keys(TEXB).find(k => k.startsWith(w) && k !== w); if (!c) return; e.preventDefault(); ta.setRangeText(c.slice(w.length), p, p, 'end'); texUiRefresh(); };
  $('#texX').onclick = () => fwClose('texWin');
  $('#texPose').onclick = () => texPose();
  $('#texApply').onclick = () => texApply();
  $('#texSl').addEventListener('input', e => { const r = e.target.closest('input[type=range]'); if (!r) return; const v = +(+r.value).toFixed(4), ta = $('#texSrc'); ta.value = texSetLine(ta.value, +r.dataset.l, v); const n = r.parentElement.querySelector('input[type=number]'); if (n) n.value = v; texUiRefresh(false, true); });
  $('#texSl').addEventListener('change', e => { const n = e.target.closest('input[type=number]'); if (!n || !isFinite(+n.value)) return; const ta = $('#texSrc'); ta.value = texSetLine(ta.value, +n.dataset.l, +n.value); texUiRefresh(); });
  $('#texSl').addEventListener('click', e => { const r = e.target.closest('input[type=range]'); if (r && (e.ctrlKey || e.metaKey)) { e.preventDefault(); const n = r.parentElement.querySelector('input[type=number]'); if (n) { n.focus(); n.select(); } } });
  $('#texGrid').onclick = e => { const c = e.target.closest('[data-tex]'); if (!c) return; const L = TEX_LIB[+c.dataset.tex]; $('#texSrc').value = L.src; TEXUI.libName = L.n; TEXUI.lastName = L.n; $$('#texGrid [data-tex]').forEach(x => x.setAttribute('aria-pressed', x === c)); texUiRefresh(true); };
}
function texLibRender() { const G = $('#texGrid'); if (!G.childElementCount) { G.innerHTML = TEX_LIB.map((L, i) => '<button type="button" class="texcard" data-tex="' + i + '" title="' + escHtml(tr(L.d)) + '" aria-pressed="false"><canvas width="150" height="100"></canvas><span>' + escHtml(tr(L.n)) + '</span></button>').join(''); }
  const cards = [...G.querySelectorAll('[data-tex]')]; let k = 0;
  const next = () => { if ($('#texWin').hidden) return; for (; k < cards.length; k++) { const c = cards[k], L = TEX_LIB[+c.dataset.tex]; if (c.dataset.done) continue; c.dataset.done = '1'; try { const R = texRun(L.src, { res: 150 }); texShade(R, c.querySelector('canvas'), 3); } catch (e) { console.warn(L.n, e); } k++; setTimeout(next, 0); return; } };
  setTimeout(next, 30); cards.forEach(c => c.setAttribute('aria-pressed', TEX_LIB[+c.dataset.tex].n === TEXUI.libName)); }
// aperçu, curseurs et message d'erreur ; soon : attendre un peu pendant qu'on tape
function texUiRefresh(now, fromSlider) {
  const w = $('#texWin'); if (!w || w.hidden && !now) return; clearTimeout(TEXUI.timer);
  TEXUI.timer = setTimeout(() => {
    const src = $('#texSrc').value; TEXUI.lastSrc = TEXUI.it ? TEXUI.lastSrc : src; if (!TEXUI.it) TEXUI.lastName = TEXUI.libName;
    if (!fromSlider) texSlRender(src);
    const err = $('#texErr'); let R = null;
    try { R = texRun(src, { res: 300, W: TEXUI.it ? TEXUI.it.w : 0, H: TEXUI.it ? TEXUI.it.h : 0 }); err.textContent = ''; err.hidden = true; } catch (e) { err.textContent = e.message; err.hidden = false; }
    $('#texPose').disabled = !R; $('#texApply').disabled = !R;
    if (R) { texShade(R, $('#texPv'), Math.max(R.haut, 0.02 * Math.max(R.W, R.H))); $('#texPvInfo').textContent = trf('{w} × {h} mm · {z} mm de haut', { w: fr(R.W, 1), h: fr(R.H, 1), z: fr(R.haut, 2) }); TEXUI.R = R; }
  }, now ? 0 : fromSlider ? 60 : 250);
}
function texSlRender(src) { const L = texSliders(src), B = $('#texSl'); B.hidden = !L.length;
  B.innerHTML = L.map(s => '<div class="texsl"><label for="texR' + s.line + '">' + escHtml(tr(s.label)) + '</label><input type="range" id="texR' + s.line + '" data-l="' + s.line + '" min="' + s.lo + '" max="' + s.hi + '" step="' + s.st + '" value="' + s.v + '"><input type="number" aria-label="' + escHtml(tr(s.label)) + '" data-l="' + s.line + '" step="' + s.st + '" value="' + s.v + '"></div>').join(''); }
// grille du relief posé (mêmes conventions que les images : ligne 0 en haut, 0 = vide, 1..65535 = hauteur)
const texRes = () => Math.round(1024 * (typeof relPrecK === 'function' ? relPrecK() : 1));
function texGridOf(src, W, H, res) { const R = texRun(src, { res: res || texRes(), W, H }); return { g: texGridFromF(R), R }; }
function texGridFromF(R) { const d = new Uint16Array(R.nx * R.ny), f = R.f; for (let i = 0; i < d.length; i++) d[i] = 1 + Math.round(texCl(f[i]) * 65534); return { nx: R.nx, ny: R.ny, d }; }
function texSig(it) { return it.tex.src + '|' + (+it.w).toFixed(3) + 'x' + (+it.h).toFixed(3) + '|' + texRes() + '|' + TEXIMG.ver; }
// appelé avant chaque composition des reliefs : une texture dont la recette, la taille ou la précision a changé (annuler compris) est recalculée
// en tâche de fond ; en attendant, l'ancienne grille (ou un aperçu grossier) reste affichée
const TEXPEND = new Map();
function texSync() { if (typeof document === 'undefined' || typeof S === 'undefined' || !S.relief) return; if (typeof RELDRAG !== 'undefined' && RELDRAG) return;
  for (const it of S.relief.items) { if (it.kind !== 'tex' || !it.tex) continue; { const s = texSetPlanche(it.tex.src, it.w, it.h); if (s !== it.tex.src) it.tex.src = s; }
    const sig = texSig(it), g = relGrid[it.id]; if ((g && g.tsig === sig) || it.tex.failSig === sig || TEXPEND.get(it.id) === sig) continue;
    if (!g) { try { const G = texGridOf(it.tex.src, it.w, it.h, 200); G.g.tsig = 'tmp'; relGrid[it.id] = G.g; } catch (e) { it.tex.failSig = sig; it.tex.err = e.message; continue; } }
    texAsync(it, sig); } }
function texAsync(it, sig) {
  TEXPEND.set(it.id, sig); const src = it.tex.src, opt = { res: texRes(), W: it.w, H: it.h };
  const done = R => { if (TEXPEND.get(it.id) === sig) TEXPEND.delete(it.id); if (!S.relief.items.includes(it) || texSig(it) !== sig) return; const g = texGridFromF(R); g.tsig = sig; relStore(it.id, g); it.tex.err = ''; relBump(); relDirty = true; draw(); if (typeof rvReq === 'function') rvReq(); if (S.relSel === it.id) relPanel(true); };
  const fail = e => { if (TEXPEND.get(it.id) === sig) TEXPEND.delete(it.id); it.tex.failSig = sig; it.tex.err = String(e && e.message || e).split('\n')[0]; toast(trf('Texture « {n} » : {m}', { n: it.name, m: it.tex.err })); };
  const local = () => { try { done(texRun(src, opt)); } catch (e) { fail(e); } };
  if (typeof wkCall !== 'function') return local();
  const imgs = {}; for (const m of src.matchAll(/image\(\s*["']([^"']+)["']/g)) { const im = texImgFind(m[1]); if (im && TEXIMG.map.has(im.id)) imgs[im.id] = TEXIMG.map.get(im.id); }
  wkCall('tex', { src, opt, imgs, images: (S.images || []).map(x => ({ id: x.id, name: x.name })) }).then(done, e => /off|abort/.test(String(e && e.message)) ? local() : fail(e));
}
function texPose() {
  let src = $('#texSrc').value, R; try { R = texRun(src, { res: 64 }); } catch (e) { toast(e.message); return; }
  const on = $('#texOn').value, st = S.stock; let W, H, cx, cy, clip = null;
  if (on === 'sel') { const sel = selShapes().filter(s => s.closed); if (!sel.length) { toast(tr('Sélectionnez d’abord dans le dessin les vecteurs fermés qui limitent la texture.')); return; } const b = bbox(sel); W = b.w; H = b.h; cx = b.x0 + b.w / 2; cy = b.y0 + b.h / 2; clip = sel.map(s => s.id); }
  else if (on === 'plan') { W = R.plan ? R.plan[0] : 120; H = R.plan ? R.plan[1] : 80; cx = st.w / 2; cy = st.h / 2; }
  else { W = st.w; H = st.h; cx = st.w / 2; cy = st.h / 2; }
  if (!(W > 0.5 && H > 0.5)) { toast(tr('Zone trop petite pour une texture.')); return; }
  src = texSetPlanche(src, W, H); let G; try { G = texGridOf(src, W, H, 256); } catch (e) { toast(e.message); return; } /* aperçu grossier tout de suite ; la grille fine arrive de la tâche de fond */
  const name = TEXUI.libName && TEX_LIB.some(x => x.n === TEXUI.libName) ? tr(TEXUI.libName) : tr('Texture');
  const it = { kind: 'tex', name, x: cx, y: cy, w: W, h: H, rot: 0, fx: false, fy: false, zH: G.R.haut, top: 0, z0: 0, invert: false, smooth: 0, mode: 'add', visible: true, tex: { src } };
  if (clip) it.clip = clip;
  G.g.tsig = 'tmp'; relAdd(it, G.g); fwClose('texWin');
  toast(trf('Texture « {n} » posée : {w} × {h} mm, {z} mm de haut. Elle se combine avec les reliefs du dessus de la liste (Ajouter, Soustraire…) ; « Modifier la texture… » rouvre sa recette.', { n: name, w: fr(W, 1), h: fr(H, 1), z: fr(it.zH, 2) }));
}
function texApply() { const it = TEXUI.it; if (!it || !S.relief.items.includes(it)) { toast(tr('Ce relief n’existe plus.')); return; }
  let src = texSetPlanche($('#texSrc').value, it.w, it.h), R; try { R = texRun(src, { res: 64, W: it.w, H: it.h }); } catch (e) { toast(e.message); return; }
  it.tex.src = src; it.zH = R.haut; delete it.tex.failSig; try { const G = texGridOf(src, it.w, it.h, 256); G.g.tsig = 'tmp'; relGrid[it.id] = G.g; relSm.delete(it.id); } catch (e) { toast(e.message); return; }
  relBump(); relDirty = true; commit(false); relPanel(); draw(); if (typeof rvReq === 'function') rvReq(); fwClose('texWin'); toast(trf('Texture « {n} » mise à jour.', { n: it.name })); }
