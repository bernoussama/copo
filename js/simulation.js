// COPO — simulation 3D, fiche de gamme
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ======================================================================
// Aperçu 3D : simulation par carte de hauteurs + rendu WebGL2
// ======================================================================
/*SIM-START*/
function toolProf(tool) {
  const r = tool.dia / 2, th = Math.tan((+tool.angle || 90) * Math.PI / 360), R = +tool.tipR || 0;
  if (tool.type === 'ball') return d => r - Math.sqrt(Math.max(0, r * r - d * d));
  if (tool.type === 'round') { const Rq = Math.max(0, Math.min(r, +tool.tipR || 0)), r0 = r - Rq; return d => d <= r0 ? 0 : Math.sqrt(Math.max(0, Rq * Rq - (r - d) * (r - d))); } /* 1.722 (issue 98) : quart de rond, pilote de rayon r0 puis arc concave de rayon R */
  if (tool.type === 'form' && Array.isArray(tool.prof) && tool.prof.length > 1) { const P = tool.prof, n = 160, H = new Float32Array(n + 1); for (let k = 0; k <= n; k++) { const dk = r * k / n; let h = Infinity; for (let i = 0; i + 1 < P.length; i++) { const [ra, za] = P[i], [rb, zb] = P[i + 1]; if (Math.max(ra, rb) < dk - 1e-9) continue; /* point le plus bas du segment dont le rayon atteint dk */ let z = Math.min(ra >= dk ? za : Infinity, rb >= dk ? zb : Infinity); if (Math.abs(rb - ra) > 1e-12) { const t = (dk - ra) / (rb - ra); if (t > 0 && t < 1) z = Math.min(z, za + (zb - za) * t); } if (z < h) h = z; } H[k] = h === Infinity ? (k ? H[k - 1] : 0) : h; } for (let k = n - 1; k >= 0; k--) if (H[k] > H[k + 1]) H[k] = H[k + 1]; /* le corps est plein : jamais plus haut vers l'axe */ return d => { const x = Math.max(0, Math.min(n, d / r * n)), k = Math.min(n - 1, Math.floor(x)), a = x - k; return H[k] * (1 - a) + H[k + 1] * a; }; } /* fraise de forme : profil dessiné (rayon, hauteur) */
  if ((tool.type === 'v') && R > 0) { const b = Math.atan(th), rt = R * Math.cos(b), ht = R * (1 - Math.sin(b)); return d => d <= rt ? R - Math.sqrt(Math.max(0, R * R - d * d)) : ht + (d - rt) / th; }
  if (tool.type === 'v' && +tool.flat > 0) { const fr = +tool.flat / 2; return d => d <= fr ? 0 : (d - fr) / th; }
  if (tool.type === 'v' || tool.type === 'drill') return d => d / th;
  return () => 0;
}
/* fraise posée sur le relief (une seule fonction pour l'ébauche, la finition et la projection des parcours) :
   hc(i, j) = hauteur de la pointe au nœud (maximum du relief moins le profil de la fraise sur son empreinte), zAt(x, y) = la même, interpolée.
   Le bord de la fraise ne compte qu'à une maille près (grille de calcul + grille du relief) : une fraise qui longe une paroi verticale ne saute plus d'une maille à l'autre entre le haut et le bas de la paroi.
   fb : hauteur quand l'empreinte sort de la grille. */
function toolOnRelief(R, H, tool, fb, Hf) {
  const { nx, ny, cx, cy } = R, gc = Math.max(0, ...S.relief.items.filter(i => i.visible && relGrid[i.id]).map(i => Math.max(i.w / relGrid[i.id].nx, i.h / relGrid[i.id].ny)));
  const K = toolKernel(tool, cx, cy, Math.min(0.3, Math.max(cx, cy) * 0.75 + gc)), memo = new Float32Array(nx * ny).fill(NaN);
  const hc = (i, j) => { const q = j * nx + i; let v = memo[q]; if (v === v) return v; v = -Infinity; const { di, dj, dz, n } = K; for (let k = 0; k < n; k++) { const a = i + di[k], b = j + dj[k]; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const h = H[b * nx + a] - dz[k]; if (h > v) v = h; } if (v === -Infinity) v = fb; memo[q] = v; return v; };
  const zAt = (x, y) => { const X = Math.max(0, Math.min(nx - 1.000001, x / cx)), Y = Math.max(0, Math.min(ny - 1.000001, y / cy)), i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j; return (hc(i, j) * (1 - a) + hc(i + 1, j) * a) * (1 - b) + (hc(i, j + 1) * (1 - a) + hc(i + 1, j + 1) * a) * b; };
  // finition : outil posé directement au point (x, y), empreinte en cercles concentriques réguliers et surface interpolée
  // (l'empreinte en carrés de la grille donne des festons sur les pentes raides : 8 bosses par tour sur un dôme)
  const fb0 = -S.stock.t; let PK = null; const zAtFine = (x, y) => { if (!PK) { const r = Math.max(0.01, tool.dia / 2 - Math.min(0.05, Math.max(cx, cy) * 0.25)), pf = toolProf(tool), st = Hf ? Math.max(0.2, Math.min(cx, cy) * 0.7) : Math.min(cx, cy) * 0.7, /* surface exacte (reliefs générés) : lisse, une empreinte moins dense suffit */ nr = Math.max(2, Math.ceil(r / st)), ox = [], oy = [], dz = [];
      for (let k = 0; k <= nr; k++) { const rr = r * k / nr, m = k ? Math.max(6, Math.ceil(2 * Math.PI * rr / st)) : 1; for (let q = 0; q < m; q++) { const a = 2 * Math.PI * q / m + (k % 2) * Math.PI / m; ox.push(rr * Math.cos(a)); oy.push(rr * Math.sin(a)); dz.push(pf(rr)); } } PK = { ox, oy, dz, n: ox.length }; }
    let v = -Infinity; for (let k = 0; k < PK.n; k++) { const X = (x + PK.ox[k]) / cx, Y = (y + PK.oy[k]) / cy; if (X < 0 || Y < 0 || X > nx - 1 || Y > ny - 1) continue; const i = Math.min(nx - 2, Math.floor(X)), j = Math.min(ny - 2, Math.floor(Y)), a = X - i, b = Y - j, q = j * nx + i, h00 = H[q], h10 = H[q + 1], h01 = H[q + nx], h11 = H[q + nx + 1];
      let h = (h00 * (1 - a) + h10 * a) * (1 - b) + (h01 * (1 - a) + h11 * a) * b; if (Hf) { let e = Hf(x + PK.ox[k], y + PK.oy[k]); if (e !== e) e = R.base; /* hors des reliefs : leur base, sans les marches du masque */ h = Math.max(fb, e <= fb0 + 0.01 ? fb : e); } if (h === h && h - PK.dz[k] > v) v = h - PK.dz[k]; }
    return v === -Infinity ? zAt(x, y) : v; };
  return { hc, zAt, zAtFine };
}
// hauteur de la pointe de l'outil posé sur le relief en (x, y), pour projeter un parcours
// contour exact (vecteurs d'origine) des reliefs générés (dôme, raccord), dans le repère du calcul ; null si un relief n'en a pas
// passes « le long du relief » des reliefs générés par extrusion ou lissage, dans le repère du calcul : courbes à position fixe sur le profil (u en travers pour le lissage,
// décalage d du trait pour l'extrusion), espacées pour un pas régulier mesuré sur la surface (hauteur de l'outil zf) ; un peu au-delà des bords, la limite d'usinage coupe le reste
function relAlongPasses(items, f2, zf, step, D, exA = null) {
  const out = [];
  for (const it of items) { const G = it.gen; if (it.kind !== 'gen' || !G || !G.box || it.mode === 'sub' || (G.type !== 'sweep' && G.type !== 'extrude')) continue;
    const [x0, y0, x1, y1] = G.box, W = x1 - x0, Hh = y1 - y0, r = (it.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), sc = Math.max(it.w / W, it.h / Hh);
    const map = q => { const lu = ((q[0] - x0) / W - 0.5) * it.w, lv = (0.5 - (y1 - q[1]) / Hh) * it.h, w = [it.x + lu * cs - lv * sn, it.y + lu * sn + lv * cs]; return f2 ? flipPt(w) : w; };
    // valeurs du paramètre en travers : abscisse curviligne 3D le long d'une coupe (xy du point, z de l'outil), puis une valeur tous les « step »
    const params = (lo, hi, ptAt) => { const n = 400, acc = [0]; let pv = null; for (let k = 0; k <= n; k++) { const t = lo + (hi - lo) * k / n, w = ptAt(t), q = [w[0], w[1], zf(w[0], w[1])]; if (pv) acc.push(acc[acc.length - 1] + Math.hypot(q[0] - pv[0], q[1] - pv[1], q[2] - pv[2])); pv = q; }
      const T = acc[n], m = Math.max(1, Math.round(T / step)), o = []; let k = 0; for (let j = 0; j <= m; j++) { const sTarget = T * j / m; while (k < n && acc[k + 1] < sTarget) k++; const f = acc[k + 1] > acc[k] ? (sTarget - acc[k]) / (acc[k + 1] - acc[k]) : 0; o.push(lo + (hi - lo) * Math.min(n, k + f) / n); } return o; };
    if (G.type === 'sweep') { if (!G.polys || G.polys.length < 2 || !G.polys[0] || !G.polys[1]) continue; let A = G.polys[0].pts, B = G.polys[1].pts; const dd = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]); if (dd(A[0], B[0]) + dd(A[A.length - 1], B[B.length - 1]) > dd(A[0], B[B.length - 1]) + dd(A[A.length - 1], B[0])) B = B.slice().reverse();
      const rs = pts => { const L = [0]; for (let k = 1; k < pts.length; k++) L.push(L[k - 1] + dd(pts[k], pts[k - 1])); return { pts, L, T: L[L.length - 1] }; }, at = (rr, t) => { const s2 = t * rr.T; let k = 1; while (k < rr.L.length - 1 && rr.L[k] < s2) k++; const a = rr.pts[k - 1], b = rr.pts[k], u = (s2 - rr.L[k - 1]) / ((rr.L[k] - rr.L[k - 1]) || 1); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; };
      const ra = rs(A), rb = rs(B), M = Math.max(2, Math.ceil(Math.max(ra.T, rb.T) * sc / 0.25)), SA = [], SB = []; for (let k = 0; k <= M; k++) { SA.push(at(ra, k / M)); SB.push(at(rb, k / M)); }
      let kw = 0, wm = 0; for (let k = 0; k <= M; k++) { const w = dd(SA[k], SB[k]); if (w > wm) { wm = w; kw = k; } } const e = (exA === null ? D / 2 + 0.5 : exA) / Math.max(1e-6, wm * sc);
      for (const u of params(-e, 1 + e, u => map([SA[kw][0] + (SB[kw][0] - SA[kw][0]) * u, SA[kw][1] + (SB[kw][1] - SA[kw][1]) * u]))) out.push(SA.map((a, k) => map([a[0] + (SB[k][0] - a[0]) * u, a[1] + (SB[k][1] - a[1]) * u])));
    } else if (typeof relExIsNew === 'function' && relExIsNew(G)) { for (const pl of relAlongExNew(G, step, D, exA, sc, params, map)) out.push(pl.map(map)); /* 1.564 : extrusion intérieure / extérieure, coins vifs, profil dessiné */
    } else { const hw = Math.max(1e-3, (+G.W || 1) / 2), e = (exA === null ? D / 2 + 0.5 : exA) / sc;
      for (const pl of G.polys || []) { const P = pl.pts; if (!P || P.length < 2) continue; const closed = pl.closed !== false && P.length > 2; let L = 0, km = 0; for (let k = 1; k < P.length; k++) { const l = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (l > L) { L = l; km = k; } } if (!(L > 0)) continue;
        const a = P[km - 1], b = P[km], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nxv = -(b[1] - a[1]) / L, nyv = (b[0] - a[0]) / L; /* coupe au milieu du plus long segment */
        for (const d of params(-hw - e, hw + e, d => map([mx + nxv * d, my + nyv * d]))) { if (Math.abs(d) < 1e-6) { out.push((closed ? [...P, P[0]] : P).map(map)); continue; }
          if (closed) { for (const l of offLoops([P], d)) if (l.length > 2) out.push([...l, l[0]].map(map)); }
          else { const o = sideOffset(P, Math.abs(d), d > 0 ? 'left' : 'right'); if (o && o.length > 1) out.push(o.map(map)); } } } } }
  return out;
}
/* 1.564 : passes « le long du relief » d'une extrusion nouvelle formule (relExtrudeNew) : la bande va de s = 0 à s = largeur d'un seul côté du vecteur
   (intérieur / extérieur, gauche / droite d'un vecteur ouvert, sens inversé ⇄ compris), ou de -L/2 à +L/2 sur l'axe central ; largeur = celle du profil dessiné
   (variable du profil de départ au profil d'arrivée : chaque passe garde la même place relative u sur le profil) ; coins vifs : passes en pointe.
   s > 0 : côté intérieur d'un contour fermé, gauche d'un vecteur ouvert (même convention que relExtrudeNew). Coordonnées du relief (G.box), mises à l'échelle par l'appelant. */
function relAlongExNew(G, step, D, exA, sc, params, map) {
  const out = [], pS = G.pS && G.pS.sec ? G.pS : null, pE = pS && G.pE && G.pE.sec ? G.pE : null, W = Math.max(1e-3, pS ? Math.max(pS.w, pE ? pE.w : 0) : +G.W || 1), side = G.side || 'center', sharp = !!G.sharp;
  const Wt = t => Math.max(1e-3, pS ? (pE ? pS.w + (pE.w - pS.w) * t : pS.w) : W), taper = !!(pE && Math.abs(pE.w - pS.w) > 1e-6);
  const sOf = (u, w) => side === 'center' ? u * w - w / 2 : side === 'in' ? u * w : -u * w; // u : place relative sur le profil (0..1, au-delà : marge du bord de l'outil)
  const mg = (exA === null ? D / 2 + 0.5 : exA) / sc;
  for (const pl of G.polys || []) {
    let a = (G.rrev ? pl.pts.slice().reverse() : pl.pts).filter((q, k, A) => !k || Math.hypot(q[0] - A[k - 1][0], q[1] - A[k - 1][1]) > 1e-9); const cl = pl.closed !== false && a.length > 2; if (cl && Math.hypot(a[0][0] - a[a.length - 1][0], a[0][1] - a[a.length - 1][1]) < 1e-9) a = a.slice(0, -1);
    if (a.length < 2) continue; let ar = 0; if (cl) for (let k = 0; k < a.length; k++) { const p = a[k], q = a[(k + 1) % a.length]; ar += p[0] * q[1] - q[0] * p[1]; }
    const inSg = cl ? (ar > 0 ? 1 : -1) : 1, A2 = cl ? [...a, a[0]] : a, cum = [0]; for (let k = 1; k < A2.length; k++) cum.push(cum[k - 1] + Math.hypot(A2[k][0] - A2[k - 1][0], A2[k][1] - A2[k - 1][1])); const Lt = cum[cum.length - 1]; if (!(Lt > 0)) continue;
    let km = 1, Lm = 0; for (let k = 1; k < A2.length; k++) { const l = cum[k] - cum[k - 1]; if (l > Lm) { Lm = l; km = k; } }
    const P0 = A2[km - 1], P1 = A2[km], tx = (P1[0] - P0[0]) / Lm, ty = (P1[1] - P0[1]) / Lm, mx = (P0[0] + P1[0]) / 2, my = (P0[1] + P1[1]) / 2, tm = (cum[km - 1] + Lm / 2) / Lt, wm = Wt(tm);
    const at = s => [mx - ty * inSg * s, my + tx * inSg * s]; // point à la distance signée s du vecteur, sur la coupe au milieu du plus long segment
    const us = params(-mg / wm, 1 + mg / wm, u => map(at(sOf(u, wm))));
    if (!taper) { for (const u of us) { const sv = sOf(u, W);
        if (Math.abs(sv) < 1e-6) { out.push(A2); continue; }
        if (cl) { for (const l of loopsOf(sharp ? cOffsetJ([toCP(a)], -sv, true) : cOffset([toCP(a)], -sv))) out.push([...l, l[0]]); }
        else { const o = sideOffset(a, Math.abs(sv), sv > 0 ? 'left' : 'right', sharp); if (o && o.length > 1) out.push(o); } }
      continue; }
    // largeur variable : chaque point du vecteur (rééchantillonné) est décalé sur sa normale (bissectrice aux sommets) de s(u, t)
    const ds = Math.max(0.05, Math.min(0.5, step / 2)), Q = [], TT = [];
    for (let k = 1; k < A2.length; k++) { const A = A2[k - 1], B = A2[k], l = cum[k] - cum[k - 1], n = Math.max(1, Math.ceil(l / ds)); for (let i = k > 1 ? 1 : 0; i <= n; i++) { Q.push([A[0] + (B[0] - A[0]) * i / n, A[1] + (B[1] - A[1]) * i / n]); TT.push((cum[k - 1] + l * i / n) / Lt); } }
    const N = Q.map((q, i) => { const p = Q[i > 0 ? i - 1 : cl ? Q.length - 2 : 0], r = Q[i < Q.length - 1 ? i + 1 : cl ? 1 : Q.length - 1]; let dx = r[0] - p[0], dy = r[1] - p[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; return [-dy * inSg, dx * inSg]; });
    for (const u of us) out.push(Q.map((q, i) => { const sv = sOf(u, Wt(TT[i])); return [q[0] + N[i][0] * sv, q[1] + N[i][1] * sv]; }));
  }
  return out;
}
function relOutlines(items, f2) {
  const out = [];
  for (const it of items) { if (it.mode === 'sub') continue; const G = it.gen; if (it.kind !== 'gen' || !G || !G.box || it.clip || it.mode === 'min') return null;
    const P = G.type === 'dome' ? G.polys : G.type === 'loft' ? [G.polys[0]] : null; if (!P) return null;
    const [x0, y0, x1, y1] = G.box, W = x1 - x0, Hh = y1 - y0, r = (it.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
    for (const pl of P) { if (pl.closed === false) return null; out.push(pl.pts.map(q => { const lu = ((q[0] - x0) / W - 0.5) * it.w, lv = (0.5 - (y1 - q[1]) / Hh) * it.h, w = [it.x + lu * cs - lv * sn, it.y + lu * sn + lv * cs]; return f2 ? flipPt(w) : w; })); } }
  return out.length ? out : null;
}
// hauteur du relief en un point quelconque, lue directement dans les grilles fines des reliefs (finition précise) ; NaN hors des reliefs
/* hauteur exacte d'un relief généré (dôme, raccord, extrusion, lissage), sans passer par sa grille : distances exactes aux vecteurs et profil.
   Renvoie f(u, v) (u, v dans [0, 1] comme relSample), même échelle que la grille (son point le plus haut vaut 1), NaN hors du relief ; null si non géré (lissé, ancien format) */
const REX = new Map();
function relExactFn(it) {
  const G = it.gen, g = relGrid[it.id]; if (it.kind !== 'gen' || !G || !G.box || !g || Math.round(it.smooth || 0) > 0 || !G.polys || !G.polys.length) return null;
  const key = it.id + '|' + JSON.stringify([G.type, G.prof, G.W, G.end, G.prop, G.sec, G.profs, G.smoothT, G.box, G.secs, G.rails, G.spans, G.zmod, G.polys && G.polys.map(p => p.pts.length), G.rev, G.invZ, G.full, G.a0, G.a1, G.side, G.sharp, G.rrev, G.pS && [G.pS.sec, G.pS.h, G.pS.w], G.pE && [G.pE.sec, G.pE.h, G.pE.w]]) + '|' + g.nx + 'x' + g.ny; const k0 = REX.get(it.id); if (k0 && k0.key === key) return k0.f;
  const [x0, , , y1] = G.box, W = G.box[2] - x0, Hh = y1 - G.box[1], c = Math.max(0.04, Math.max(W, Hh) / 1023);
  // index des segments (cases de B) : distance exacte au plus proche, recherche en anneaux
  /* distance exacte au contour le plus proche : grille de cases ; chaque case garde seulement les segments qui peuvent être les plus proches d'un point de la case
     (distance au rectangle de la case ≤ plus courte distance depuis son centre + demi-diagonale). Une requête ne parcourt que cette petite liste, même loin du contour. */
  const segIndex = (pls, strict) => { const SG = []; for (const pl of pls) { const a = (strict ? pl.closed : pl.closed !== false) ? [...pl.pts, pl.pts[0]] : pl.pts; for (let k = 0; k + 1 < a.length; k++) SG.push([a[k][0], a[k][1], a[k + 1][0], a[k + 1][1]]); }
    const n = SG.length; if (!n) return () => Infinity;
    const gx0 = x0 - 1, gy0 = G.box[1] - 1, CB = Math.max(0.5, Math.max(W, Hh) / 96), CX = Math.ceil((W + 2) / CB) + 1, CY = Math.ceil((Hh + 2) / CB) + 1, cand = new Array(CX * CY), hd = CB * Math.SQRT1_2;
    const d2seg = (x, y, q) => { const dx = q[2] - q[0], dy = q[3] - q[1], l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, ((x - q[0]) * dx + (y - q[1]) * dy) / l2)) : 0, ex = q[0] + dx * t - x, ey = q[1] + dy * t - y; return ex * ex + ey * ey; };
    const segRect = (q, ax, ay, bx, by) => { /* distance segment ↔ rectangle (0 si ils se touchent) : minimum des distances aux 4 côtés et des extrémités */
      const inR = (x, y) => x >= ax && x <= bx && y >= ay && y <= by; if (inR(q[0], q[1]) || inR(q[2], q[3])) return 0;
      const cl = (v, a, b) => v < a ? a : v > b ? b : v; let m = Infinity; for (const [x, y] of [[q[0], q[1]], [q[2], q[3]]]) { const ex = x - cl(x, ax, bx), ey = y - cl(y, ay, by); m = Math.min(m, ex * ex + ey * ey); }
      for (const e of [[ax, ay, bx, ay], [bx, ay, bx, by], [bx, by, ax, by], [ax, by, ax, ay]]) { m = Math.min(m, d2seg(e[0], e[1], q), d2seg(e[2], e[3], q), segSeg(q, e)); } return Math.sqrt(m); };
    const segSeg = (p, e) => { const o = (ax, ay, bx, by, cx2, cy2) => (bx - ax) * (cy2 - ay) - (by - ay) * (cx2 - ax); const d1 = o(p[0], p[1], p[2], p[3], e[0], e[1]), d2 = o(p[0], p[1], p[2], p[3], e[2], e[3]), d3 = o(e[0], e[1], e[2], e[3], p[0], p[1]), d4 = o(e[0], e[1], e[2], e[3], p[2], p[3]); return (d1 > 0) !== (d2 > 0) && (d3 > 0) !== (d4 > 0) ? 0 : Infinity; };
    const build = (ci, cj) => { const ax = gx0 + ci * CB, ay = gy0 + cj * CB, mx = ax + CB / 2, my = ay + CB / 2; let dc = Infinity; for (const q of SG) { const d = d2seg(mx, my, q); if (d < dc) dc = d; } const lim = Math.sqrt(dc) + hd + 1e-9, L = []; for (const q of SG) if (segRect(q, ax, ay, ax + CB, ay + CB) <= lim) L.push(q); return L; };
    return (x, y) => { let ci = Math.floor((x - gx0) / CB), cj = Math.floor((y - gy0) / CB), L;
      if (ci < 0 || cj < 0 || ci >= CX || cj >= CY) L = SG; else { const k = cj * CX + ci; L = cand[k] || (cand[k] = build(ci, cj)); }
      let best = Infinity; for (const q of L) { const d = d2seg(x, y, q); if (d < best) best = d; } return Math.sqrt(best); }; };
  // intérieur (pair-impair) : arêtes rangées par bandes horizontales
  const insideFn = pls => { const E = []; for (const pl of pls) { const a = pl.pts; for (let k = 0; k < a.length; k++) { const A = a[k], Bq = a[(k + 1) % a.length]; if (A[1] !== Bq[1]) E.push([A[0], A[1], Bq[0], Bq[1]]); } }
    let ya = Infinity, yb = -Infinity; for (const e of E) { ya = Math.min(ya, e[1], e[3]); yb = Math.max(yb, e[1], e[3]); } const nb = Math.max(1, Math.min(4096, Math.ceil((yb - ya) / 0.5))), bh = (yb - ya) / nb || 1, BN = Array.from({ length: nb }, () => []);
    for (const e of E) { const b0 = Math.max(0, Math.floor((Math.min(e[1], e[3]) - ya) / bh)), b1 = Math.min(nb - 1, Math.floor((Math.max(e[1], e[3]) - ya) / bh)); for (let b = b0; b <= b1; b++) BN[b].push(e); }
    return (x, y) => { if (y < ya || y > yb) return false; const b = Math.min(nb - 1, Math.floor((y - ya) / bh)); let n = 0; for (const [ax, ay, bx, by] of BN[b]) if ((ay <= y) !== (by <= y) && ax + (y - ay) * (bx - ax) / (by - ay) > x) n++; return (n & 1) === 1; }; };
  let raw = null; const P = G.polys;
  if (G.type === 'dome') { const ins = insideFn(P), dist = segIndex(P); let Wd = +G.W > 0 ? +G.W : 0;
    if (!Wd) { let bv = 0; for (let q = 0; q < g.d.length; q++) if (g.d[q] > bv) bv = g.d[q]; if (!bv) return null; let bx = 0, by = 0; for (let q = 0; q < g.d.length; q++) if (g.d[q] >= bv - 200) { const x = x0 + (q % g.nx) * c, y = y1 - Math.floor(q / g.nx) * c; if (ins(x, y)) { const d = dist(x, y); if (d > Wd) { Wd = d; bx = x; by = y; } } }
      for (let st = c; st > 1e-4;) { let mv = false; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = bx + dx * st, y = by + dy * st; if (!ins(x, y)) continue; const d = dist(x, y); if (d > Wd) { Wd = d; bx = x; by = y; mv = true; } } if (!mv) st /= 2; } /* distance maximale au bord, exacte : montée vers le point le plus éloigné du bord, depuis le sommet de la grille */
      if (!(Wd > 0)) return null; }
    raw = (x, y) => ins(x, y) ? relProf(G.prof, dist(x, y) / Math.max(1e-6, Wd)) : NaN; }
  else if (G.type === 'loft') { if (P.length < 2) return null; const inO = insideFn([P[0]]), inI = insideFn([P[1]]), dO = segIndex([P[0]]), dI = segIndex([P[1]]);
    raw = (x, y) => { if (!inO(x, y)) return NaN; if (inI(x, y)) return 1; const a = dO(x, y), b = dI(x, y), t = a + b > 0 ? a / (a + b) : 0; return relProf(G.prof, t); }; }
  else if (G.type === 'extrude' && relExIsNew(G)) return null; /* intérieur / extérieur, coins vifs, profil dessiné : la grille de l'extrusion (la formule ci-dessous ne vaut que pour l'extrusion centrée d'origine) */
  else if (G.type === 'extrude') { const dist = segIndex(P, true), /* comme la grille : fermé seulement si marqué fermé */ hw = Math.max(c, (+G.W || 1) / 2); raw = (x, y) => { const d = dist(x, y, hw + c); return d <= hw ? relProf(G.prof, 1 - d / hw) : NaN; }; }
  else if (G.type === 'spin') { const F = relSpinFn(G); if (!F) return null; raw = F.raw; }
  else if (G.type === 'sweep') { if (P.length < 2 || !P[0] || !P[1]) return null;
    const SW = relSweepBuild(G, L => Math.max(Math.max(2, Math.ceil(L / (c * 2))), Math.min(8000, Math.ceil(L / 0.5)))), T = SW.T; /* même construction que la grille, pas plus fins */
    const BT = 1, TM = new Map(), kt = (i, j) => i * 100003 + j, segD = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0; return Math.hypot(ax + dx * t - px, ay + dy * t - py); };
    T.forEach((t, n) => { const xs = t.map(p => p[0]), ys = t.map(p => p[1]), [[ax, ay], [bx, by], [qx, qy]] = t, den = (by - qy) * (ax - qx) + (qx - bx) * (ay - qy), rr = BT * 0.7072;
      for (let i = Math.floor(Math.min(...xs) / BT); i <= Math.floor(Math.max(...xs) / BT); i++) for (let j = Math.floor(Math.min(...ys) / BT); j <= Math.floor(Math.max(...ys) / BT); j++) { const cx2 = (i + 0.5) * BT, cy2 = (j + 0.5) * BT; /* seulement les cases que le triangle touche (bande fine en biais : sa boîte couvre beaucoup de cases vides) */
        let inside = false; if (Math.abs(den) > 1e-12) { const l1 = ((by - qy) * (cx2 - qx) + (qx - bx) * (cy2 - qy)) / den, l2 = ((qy - ay) * (cx2 - qx) + (ax - qx) * (cy2 - qy)) / den; inside = l1 >= 0 && l2 >= 0 && l1 + l2 <= 1; }
        if (!inside && Math.min(segD(cx2, cy2, ax, ay, bx, by), segD(cx2, cy2, bx, by, qx, qy), segD(cx2, cy2, qx, qy, ax, ay)) > rr) continue; const kk = kt(i, j); let L = TM.get(kk); if (!L) TM.set(kk, L = []); L.push(n); } });
    raw = (x, y) => { const L = TM.get(kt(Math.floor(x / BT), Math.floor(y / BT))); if (!L) return NaN; let best = NaN;
      for (const n of L) { const [P1, P2, P3] = T[n], [ax, ay] = P1, [bx, by] = P2, [qx, qy] = P3, den = (by - qy) * (ax - qx) + (qx - bx) * (ay - qy); if (Math.abs(den) < 1e-12) continue;
        const l1 = ((by - qy) * (x - qx) + (qx - bx) * (y - qy)) / den, l2 = ((qy - ay) * (x - qx) + (ax - qx) * (y - qy)) / den, l3 = 1 - l1 - l2; if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
        const v = SW.val(l1 * P1[2] + l2 * P2[2] + l3 * P3[2], l1 * P1[3] + l2 * P2[3] + l3 * P3[3], l1 * P1[4] + l2 * P2[4] + l3 * P3[4]);
        if (!(best >= v)) best = v; }
      return best; }; }
  if (!raw) return null;
  let mx = 0; { let bi = -1, bv = 0; for (let q = 0; q < g.d.length; q++) if (g.d[q] > bv) { bv = g.d[q]; bi = q; } if (bi >= 0) mx = raw(x0 + (bi % g.nx) * c, y1 - Math.floor(bi / g.nx) * c); } if (!(mx > 0)) return null; // même échelle que la grille
  const sx = (g.nx - 1) * c, sy = (g.ny - 1) * c, f = (u, v) => { const r = raw(x0 + u * sx, y1 - v * sy); return r === r ? Math.max(0, r / mx) : NaN; };
  REX.set(it.id, { key, f }); return f;
}
function relHeightFn(items, f2) {
  const L = items.map(it => { const g = relGrid[it.id], f = relSrc(it), r = (it.rot || 0) * Math.PI / 180; return g && f ? { it, g, f, ex: relExactFn(it), cs: Math.cos(r), sn: Math.sin(r), hw: it.w / 2, hh: it.h / 2, zH: +it.zH || 0, topZ: -(+it.top || 0), P: relPrep(it), inv: !!it.invert, mode: it.mode || 'add', fe: Math.max(1e-6, 0.2 * Math.min(it.w / 2, it.h / 2)) } : null; }).filter(Boolean);
  const exact = L.some(o => o.ex); let H0;
  /* 1.627 (issue 76) : reliefs groupés combinés d'abord entre eux, puis le groupe avec le reste (comme reliefCompose) */
  const U = [], seen = new Map(); for (const o of L) { const G = !o.it.twin && relGrpOf(o.it); if (!G) { U.push(o); continue; } let u = seen.get(G.id); if (!u) { u = { grp: G, mem: [] }; seen.set(G.id, u); U.push(u); } u.mem.push(o); }
  for (const u of U) if (u.grp) { u.gb = Math.min(...u.mem.map(o => o.topZ - relZH(o.it))); u.gt = Math.max(...u.mem.map(o => o.topZ)); u.dz = +u.grp.dz || 0; u.m = u.grp.mode || 'add'; }
  const one = (o, x, y, cur) => { const dx = x - o.it.x, dy = y - o.it.y, lu = dx * o.cs + dy * o.sn, lv = -dx * o.sn + dy * o.cs; if (Math.abs(lu) > o.hw || Math.abs(lv) > o.hh) return cur;
    const v = o.ex ? o.ex(lu / o.it.w + 0.5, 0.5 - lv / o.it.h) : relSample(o.f, o.g.nx, o.g.ny, lu / o.it.w + 0.5, 0.5 - lv / o.it.h); if (v !== v) return cur; /* relief généré : hauteur exacte (pas de facettes de la grille) */ const h = relHt(o.P, o.zH, o.inv, v, lu / o.it.w + 0.5, 0.5 - lv / o.it.h), bot = o.topZ - o.zH - o.P.b, m = o.mode;
    let w = 0; if (m === 'blend') { const t = Math.min(1, Math.min(o.hw - Math.abs(lu), o.hh - Math.abs(lv)) / o.fe); w = 0.5 * t * t * (3 - 2 * t); }
    return relComb(cur, m, h, bot, o.topZ, w); };
  const fn = (x, y) => { if (f2) [x, y] = flipPt([x, y]); let cur = NaN;
    for (const u of U) { if (!u.grp) { cur = one(u, x, y, cur); continue; } let cg = NaN; for (const o of u.mem) cg = one(o, x, y, cg); if (cg === cg) cur = relCombG(cur, u.m, cg - u.gb, u.gb, u.gt, u.dz); }
    return cur; };
  if (!exact) return fn;
  // reliefs générés (hauteur exacte, coûteuse) : valeurs gardées sur un réseau de 0,04 mm rempli à la demande par tuiles de 64 × 64 ; la fraise lit des
  // centaines de points par position : chaque point exact n'est calculé qu'une fois, l'interpolation sur 0,04 mm laisse une erreur de l'ordre du dix-millième de mm
  const hq = 0.04, tiles = new Map(); let lk = NaN, lt = null;
  const tile = (ti, tj) => { const kk = ti * 1048576 + tj; if (kk === lk) return lt; let t = tiles.get(kk); if (!t) { t = new Float32Array(4096).fill(Infinity); tiles.set(kk, t); } lk = kk; lt = t; return t; };
  const nd = (i, j) => { const t = tile(i >> 6, j >> 6), q = ((j & 63) << 6) + (i & 63); let v = t[q]; if (v === Infinity) v = t[q] = fn(i * hq, j * hq); return v; };
  return (x, y) => { const X = x / hq, Y = y / hq, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j; let p00, p10, p01, p11;
    if ((i & 63) < 63 && (j & 63) < 63) { const t = tile(i >> 6, j >> 6), q = ((j & 63) << 6) + (i & 63); p00 = t[q]; if (p00 === Infinity) p00 = t[q] = fn(i * hq, j * hq); p10 = t[q + 1]; if (p10 === Infinity) p10 = t[q + 1] = fn((i + 1) * hq, j * hq); p01 = t[q + 64]; if (p01 === Infinity) p01 = t[q + 64] = fn(i * hq, (j + 1) * hq); p11 = t[q + 65]; if (p11 === Infinity) p11 = t[q + 65] = fn((i + 1) * hq, (j + 1) * hq); }
    else { p00 = nd(i, j); p10 = nd(i + 1, j); p01 = nd(i, j + 1); p11 = nd(i + 1, j + 1); }
    const nn = (p00 === p00) + (p10 === p10) + (p01 === p01) + (p11 === p11); if (nn === 4) return (p00 * (1 - a) + p10 * a) * (1 - b) + (p01 * (1 - a) + p11 * a) * b; return nn ? fn(x, y) : NaN; }; // hors des reliefs : NaN sans recalcul ; au bord : calcul exact
}
function relProjector(tool, face = 1) {
  const st = S.stock; let c = Math.max(0.05, Math.min(0.2, tool.dia / 30)); while ((st.w / c + 1) * (st.h / c + 1) > 6e6) c *= 1.2;
  const R = relWith(face, face === 2, () => reliefCompose(c, true)), H = R.H.map((v, q) => R.M[q] ? v : 0), f = toolOnRelief(R, H, tool, R.base).zAt; // hors du relief : dessus du brut (jamais plus profond par surprise)
  f.step = Math.max(0.1, Math.min(0.5, c * 1.5)); return f;
}
// les points sous le dessus du brut (z < 0) descendent de la hauteur du relief ; les segments sont redécoupés pour suivre la surface
function projectMoves(moves, zAt) {
  const out = [], step = zAt.step || 0.3, Z = (x, y, z) => z < 0 ? zAt(x, y) + z : z; let px = null, py = 0, pz = 0;
  for (const m of moves) {
    if (m.g !== 0 && m.g !== 1 || typeof m.x !== 'number') { out.push(m); continue; }
    if (m.g === 1 && px !== null && (pz < 0 || m.z < 0)) { const d = Math.hypot(m.x - px, m.y - py), n = Math.max(1, Math.ceil(d / step)); for (let k = 1; k <= n; k++) { const t = k / n, x = px + (m.x - px) * t, y = py + (m.y - py) * t, z = pz + (m.z - pz) * t; out.push({ ...m, x, y, z: Z(x, y, z) }); } }
    else out.push(m.z < 0 ? { ...m, z: Z(m.x, m.y, m.z) } : m);
    px = m.x; py = m.y; pz = m.z;
  }
  return out;
}
function toolKernel(tool, cx, cy, tol) {
  const r = tool.dia / 2 - (tol || 0), pf = toolProf(tool), ni = Math.ceil(r / cx) + 1, nj = Math.ceil(r / cy) + 1, di = [], dj = [], dz = [];
  for (let j = -nj; j <= nj; j++) for (let i = -ni; i <= ni; i++) {
    const d = Math.hypot(i * cx, j * cy); if (d > r + 1e-9) continue;
    di.push(i); dj.push(j); dz.push(pf(Math.min(d, tool.dia / 2))); /* tol < 0 (simulation) : la fraise compte un peu plus large, profil du bord prolongé */
  }
  return { di: Int32Array.from(di), dj: Int32Array.from(dj), dz: Float32Array.from(dz), n: di.length };
}
function makeSim(stock, tps, tools, rapid, target) {
  const w = stock.w, h = stock.h, t = stock.t;
  // zone réellement usinée (passes sous le dessus du brut, élargies du rayon de l'outil) : la grille ne couvre qu'elle, le reste du brut est dessiné plein
  let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
  for (const tp of tps) { const tool = tools.find(x => x.id === tp.toolId); if (!tool || !tp.moves) continue; const r = (+tool.dia || 6) / 2 + 2; let p = null;
    for (const m of (tp.dmoves || tp.moves)) { if (m.g === 4) continue; if (p && (m.z < 0 || p[2] < 0)) { X0 = Math.min(X0, m.x - r, p[0] - r); Y0 = Math.min(Y0, m.y - r, p[1] - r); X1 = Math.max(X1, m.x + r, p[0] + r); Y1 = Math.max(Y1, m.y + r, p[1] + r); } p = [m.x, m.y, m.z]; } }
  X0 = Math.max(0, X0); Y0 = Math.max(0, Y0); X1 = Math.min(w, X1); Y1 = Math.min(h, Y1);
  if (!(X1 - X0 > 1 && Y1 - Y0 > 1) || (X1 - X0) * (Y1 - Y0) > 0.8 * w * h || (stock.rotary && stock.rotary.on)) { X0 = 0; Y0 = 0; X1 = w; Y1 = h; } // rotatif : tout le cylindre
  const RW = X1 - X0, RH = Y1 - Y0, cell = Math.max(0.03, Math.sqrt(RW * RH / target));
  const nx = Math.max(2, Math.round(RW / cell) + 1), ny = Math.max(2, Math.round(RH / cell) + 1), cx = RW / (nx - 1), cy = RH / (ny - 1);
  const segs = [], cum = [], kern = new Map(), thr = [], hold = new Map(); let T = 0;
  for (const tp of tps) {
    const tool = tools.find(x => x.id === tp.toolId); if (!tool || !tp.moves) continue;
    if (!kern.has(tool.id)) kern.set(tool.id, toolKernel(tool, cx, cy, -(0.5 * Math.max(cx, cy) + 0.01))); /* 1.610 : chaque tampon est posé sur la maille la plus proche (jusqu'à une demi-maille d'écart) : l'empreinte est élargie d'une demi-maille pour que deux coupes jointives se rejoignent toujours ; 1.609 (issue 65) : deux coupes qui se touchent pile sur un trait (bord de poche contre profil) ne laissent plus de tranche d'épaisseur nulle dans la simulation */
    if (!hold.has(tool.id)) hold.set(tool.id, simHolder(tool)); const K = kern.get(tool.id), C = hold.get(tool.id), face = tp.face === 2 ? 2 : 1; let p = null;
    for (const m of (tp.dmoves || tp.moves)) {
      if (m.g === 4) { T += (m.p || 0) / 60; continue; }
      if (m.thS && tp.threads && tp.threads[m.thS - 1]) thr.push({ g: tp.threads[m.thS - 1], face, t0: T, t1: T });
      if (p) { const len = Math.hypot(m.x - p[0], m.y - p[1], m.z - p[2]), dt = len / (m.g === 0 ? rapid : (m.f || 1000)); segs.push({ a: p, b: [m.x, m.y, m.z], K, C, tool, g: m.g, face, tp: tp.id, type: tp.type, af: m.af }); T += dt; cum.push(T); }
      if (m.thE && thr.length) thr[thr.length - 1].t1 = T;
      p = [m.x, m.y, m.z];
    }
  }
  const B = new Float32Array(nx * ny); B.fill(-t); return { w, h, t, ox: X0, oy: Y0, nx, ny, cx, cy, H: new Float32Array(nx * ny), B, floor: -t - 0.01, segs, cum, thr, total: T, idx: 0, frac: 0, has2: segs.some(q => q.face === 2), coll: [], hasHold: segs.some(q => q.C), wj: !!(stock.rotary && stock.rotary.on && stock.rotary.axis !== 'y'), wi: !!(stock.rotary && stock.rotary.on && stock.rotary.axis === 'y') }; /* 1.791 : rotatif : l'empreinte de la fraise passe la couture 0°/360° (avant : coupée au bord de la grille, bande non finie le long de l'axe) */
}
/* petite empreinte (quelques dizaines de points) : le calcul direct est plus rapide */
function simStampD(S3, x, y, z, K, face) {
  const { nx, ny, cx, cy, H, B, floor, t } = S3, ci = Math.round((x - (S3.ox || 0)) / cx), cj = Math.round((y - (S3.oy || 0)) / cy), { di, dj, dz, n } = K;
  if (face === 2) { for (let k = 0; k < n; k++) { const i = ci + di[k], j = cj + dj[k]; if (i < 0 || j < 0 || i >= nx || j >= ny) continue; const q = j * nx + i, v = -t - (z + dz[k]); if (v > B[q]) B[q] = v > 0.01 ? 0.01 : v; } return; }
  if (S3.wj || S3.wi) { const Pj = ny - 1, Pi = nx - 1; for (let k = 0; k < n; k++) { let i = ci + di[k], j = cj + dj[k]; if (S3.wj) j = ((j % Pj) + Pj) % Pj; else if (j < 0 || j >= ny) continue; if (S3.wi) i = ((i % Pi) + Pi) % Pi; else if (i < 0 || i >= nx) continue; const v0 = z + dz[k], v = v0 < floor ? floor : v0, q = j * nx + i; if (v < H[q]) H[q] = v; if (S3.wj && j === 0) { const q2 = Pj * nx + i; if (v < H[q2]) H[q2] = v; } if (S3.wi && i === 0) { const q2 = j * nx + Pi; if (v < H[q2]) H[q2] = v; } } return; }
  for (let k = 0; k < n; k++) { const i = ci + di[k], j = cj + dj[k]; if (i < 0 || j < 0 || i >= nx || j >= ny) continue; const q = j * nx + i, v = z + dz[k]; if (v < H[q]) H[q] = v < floor ? floor : v; }
}
function simSegD(S3, s, f0, f1) {
  const a = s.a, b = s.b; if (a[2] >= 0 && b[2] >= 0) return;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * (f1 - f0), st = Math.max(1, Math.ceil(len / (Math.min(S3.cx, S3.cy) * 0.5)));
  for (let k = 0; k <= st; k++) { const f = f0 + (f1 - f0) * k / st, z = a[2] + (b[2] - a[2]) * f; if (z >= 0) continue; simStampD(S3, a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, z, s.K, s.face); }
}
/* empreinte rangée par lignes (j) : début et longueur de chaque ligne, pour des boucles contiguës */
function kRows(K) {
  if (K.rows) return K.rows; const { di, dj, n } = K, J = [], I0 = [], S0 = [], N = [];
  for (let k = 0; k < n; k++) { const r = J.length - 1; if (r >= 0 && dj[k] === J[r] && di[k] === I0[r] + N[r]) N[r]++; else { J.push(dj[k]); I0.push(di[k]); S0.push(k); N.push(1); } }
  return (K.rows = { J: Int32Array.from(J), I0: Int32Array.from(I0), S0: Int32Array.from(S0), N: Int32Array.from(N), nr: J.length });
}
/* empreinte décalée d'une maille (sx, sy) depuis le tampon précédent. Pour chaque point : m = de combien la fraise était déjà plus basse au tampon précédent (Infinity s'il n'était pas couvert).
   Un point ne peut changer que si m > écart de Z. On prépare, pour quelques seuils, la plage de chaque ligne à traiter (plage un peu trop large = toujours exact). */
function kShift(K, sx, sy) {
  const key = (sy + 1) * 3 + sx + 1; K.sh = K.sh || []; if (K.sh[key]) return K.sh[key];
  const R = kRows(K), { di, dj, dz, n } = K; if (!K.at) { K.at = new Map(); for (let k = 0; k < n; k++) K.at.set((di[k] + 4096) * 8192 + dj[k] + 4096, k); }
  const m = new Float64Array(n), fin = [];
  for (let k = 0; k < n; k++) { const o = K.at.get((di[k] + sx + 4096) * 8192 + dj[k] + sy + 4096); m[k] = o === undefined ? Infinity : dz[o] - dz[k]; if (o !== undefined) fin.push(m[k]); }
  fin.sort((a, b) => a - b); const lv = [0]; for (let q = 1; q < 24; q++) lv.push(fin[Math.floor((fin.length - 1) * q / 24)]); if (fin.length) lv.push(fin[fin.length - 1]);
  const LV = Float64Array.from([...new Set(lv)].sort((a, b) => a - b)), nl = LV.length, lo = new Int32Array(nl * R.nr), hi = new Int32Array(nl * R.nr);
  for (let t = 0; t < nl; t++) for (let r = 0; r < R.nr; r++) { let a = -1, b = -2; for (let u = 0; u < R.N[r]; u++) if (m[R.S0[r] + u] > LV[t]) { if (a < 0) a = u; b = u; } lo[t * R.nr + r] = a < 0 ? 0 : a; hi[t * R.nr + r] = b; }
  return (K.sh[key] = { LV, lo, hi });
}
/* tampon de l'outil centré sur la maille (ci, cj) à la hauteur z. Résultat identique à l'empreinte complète : on saute seulement les points où le tampon précédent du même outil (une maille plus loin au plus) était déjà aussi bas */
function simStampC(S3, ci, cj, z, K, face) {
  const { nx, ny, H, B, floor, t } = S3, { dz } = K, R = kRows(K), L = S3.last; let sh = null, base = 0;
  if (L && L.K === K && L.face === face && Math.abs(ci - L.ci) <= 1 && Math.abs(cj - L.cj) <= 1) {
    const d = z - L.z, lim = d >= 0 ? Math.max(0, d - 1e-9) : d - 1e-9; /* Z égal ou plus haut et m <= 0 : rien ne change (comparaison exacte) */
    if (lim >= 0 || ci !== L.ci || cj !== L.cj) { sh = kShift(K, ci - L.ci, cj - L.cj); const LV = sh.LV; let tl = -1; for (let q = LV.length - 1; q >= 0; q--) if (LV[q] <= lim) { tl = q; break; } if (tl < 0) sh = null; else base = tl * R.nr; }
  }
  if (L) { L.K = K; L.face = face; L.ci = ci; L.cj = cj; L.z = z; } else S3.last = { K, face, ci, cj, z };
  const Pj = ny - 1; for (let r = 0; r < R.nr; r++) {
    let j = cj + R.J[r]; if (S3.wj && face !== 2) j = ((j % Pj) + Pj) % Pj; else if (j < 0 || j >= ny) continue;
    let a = 0, b = R.N[r] - 1; if (sh) { a = sh.lo[base + r]; b = sh.hi[base + r]; if (b < a) continue; }
    const i0 = ci + R.I0[r]; if (i0 + a < 0) a = -i0; if (i0 + b > nx - 1) b = nx - 1 - i0; if (b < a) continue;
    const row = j * nx + i0, s0 = R.S0[r];
    if (face === 2) { for (let u = a; u <= b; u++) { const q = row + u, v = -t - (z + dz[s0 + u]); if (v > B[q]) B[q] = v > 0.01 ? 0.01 : v; } }
    else { for (let u = a; u <= b; u++) { const q = row + u, v = z + dz[s0 + u]; if (v < H[q]) H[q] = v < floor ? floor : v; } if (S3.wj && j === 0) { const row2 = Pj * nx + i0; for (let u = a; u <= b; u++) { const v = H[row + u]; if (v < H[row2 + u]) H[row2 + u] = v; } } }
  }
}
/* dans un même appel, l'ordre des tampons ne change rien (on garde toujours le plus bas) : les échantillons successifs sur la même maille sont fusionnés (seul le plus bas compte), et un segment qui descend est parcouru à l'envers, du point le plus bas au plus haut, pour que chaque tampon soit presque entièrement couvert par le précédent. L'état à la fin de l'appel est identique */
function simSeg(S3, s, f0, f1) {
  if (s.K.n < 30 || S3.wi) return simSegD(S3, s, f0, f1);
  const a = s.a, b = s.b; if (a[2] >= 0 && b[2] >= 0) return;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * (f1 - f0), st = Math.max(1, Math.ceil(len / (Math.min(S3.cx, S3.cy) * 0.5))), ox = S3.ox || 0, oy = S3.oy || 0;
  let pi = 0, pj = 0, pz = 0, has = false;
  const down = b[2] < a[2];
  for (let kk = 0; kk <= st; kk++) { const k = down ? st - kk : kk, f = f0 + (f1 - f0) * k / st, z = a[2] + (b[2] - a[2]) * f; if (z >= 0) continue;
    const ci = Math.round((a[0] + (b[0] - a[0]) * f - ox) / S3.cx), cj = Math.round((a[1] + (b[1] - a[1]) * f - oy) / S3.cy);
    if (has && ci === pi && cj === pj) { if (z < pz) pz = z; continue; }
    if (has) simStampC(S3, pi, pj, pz, s.K, s.face); pi = ci; pj = cj; pz = z; has = true; }
  if (has) simStampC(S3, pi, pj, pz, s.K, s.face);
}
/* queue et mandrin (issue 13) : parties au-dessus de la coupe, à vérifier contre la matière restante. Rien (null) si la fraise et la machine n'ont pas ces dimensions :
   la simulation ne change pas pour qui ne les remplit pas */
function simHolder(tool) { const M = (typeof S !== 'undefined' && S.machine) || {}, r = (+tool.dia || 0) / 2, fl = +tool.flen || 0, sh = +tool.shank || 0, so = +tool.stick || 0, nd = +M.nutD || 0, nh = +M.nutH || 0, sd = +M.spD || 0, P = [];
  if (fl > 0 && sh / 2 > r + 0.05) P.push({ k: 'shank', r: sh / 2, z0: fl });
  if (so > 0 && nd > 0) P.push({ k: 'nut', r: nd / 2, z0: so }); if (so > 0 && nh > 0 && sd > 0) P.push({ k: 'spindle', r: sd / 2, z0: so + nh });
  return P.length ? P : null; }
/* matière au-dessus de zb dans le disque de rayon r autour de (x, y) ? Renvoie la hauteur qui dépasse (mm), 0 sinon. Hors de la grille mais dans le brut : dessus du brut (0) */
function simMatAbove(S3, x, y, r, zb, face) { const { nx, ny, cx, cy, H, B, t, w, h } = S3, ox = S3.ox || 0, oy = S3.oy || 0, gx1 = ox + (nx - 1) * cx, gy1 = oy + (ny - 1) * cy;
  if (zb < -0.05 && ((x - r < ox - 1e-6 && ox > 0.01 && x + r > 0) || (x + r > gx1 + 1e-6 && gx1 < w - 0.01 && x - r < w) || (y - r < oy - 1e-6 && oy > 0.01 && y + r > 0) || (y + r > gy1 + 1e-6 && gy1 < h - 0.01 && y - r < h))) return -zb; /* le disque déborde sur du brut jamais usiné */
  const st = Math.max(1, Math.floor(r / Math.min(cx, cy) / 14)), i0 = Math.max(0, Math.floor((x - r - ox) / cx)), i1 = Math.min(nx - 1, Math.ceil((x + r - ox) / cx)), j0 = Math.max(0, Math.floor((y - r - oy) / cy)), j1 = Math.min(ny - 1, Math.ceil((y + r - oy) / cy)), r2 = r * r; let mx = 0;
  for (let j = j0; j <= j1; j += st) { const dy = oy + j * cy - y; if (dy * dy > r2) continue; for (let i = i0; i <= i1; i += st) { const dx = ox + i * cx - x; if (dx * dx + dy * dy > r2) continue; const q = j * nx + i, hv = face === 2 ? -t - B[q] : H[q], d = hv - zb; if (d > mx) mx = d; } }
  return mx > 0.05 ? mx : 0; }
function simCollAt(S3, P, x, y, z, face) { let best = null; for (const c of P) { const zb = z + c.z0; if (zb >= -0.05) continue; const d = simMatAbove(S3, x, y, c.r, zb, face); if (d > 0 && (!best || d > best.d)) best = { k: c.k, d }; } return best; }
function simColl(S3, s, f0, f1, t0, t1) { const a = s.a, b = s.b, L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * (f1 - f0), n = Math.max(1, Math.ceil(L / 1)), C = S3.coll;
  for (let k = 0; k <= n; k++) { const f = f0 + (f1 - f0) * k / n, z = a[2] + (b[2] - a[2]) * f; if (z + Math.min(...s.C.map(c => c.z0)) >= -0.05) { S3.collRun = false; continue; } const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, hit = simCollAt(S3, s.C, x, y, z, s.face); if (!hit) { S3.collRun = false; continue; }
    const l = C[C.length - 1]; if (S3.collRun && l && l.tp === s.tp && l.k === hit.k) { if (hit.d > l.d) l.d = hit.d; continue; } /* une zone = une suite de positions en collision */ S3.collRun = true;
    C.push({ x, y, z, k: hit.k, d: hit.d, tp: s.tp, face: s.face, T: t0 + (t1 - t0) * f }); } }
function simReset(S3) { S3.coll = []; S3.collRun = false; S3.last = null; S3.H.fill(0); S3.B.fill(-S3.t); S3.idx = 0; S3.frac = 0; for (const th of (S3.thr || [])) th.E = null; }
function simTo(S3, T) { // avance (seulement) jusqu'au temps T ; renvoie la position de l'outil
  const { segs, cum } = S3;
  while (S3.idx < segs.length) {
    const s = segs[S3.idx], t1 = cum[S3.idx], t0 = S3.idx ? cum[S3.idx - 1] : 0;
    if (T >= t1) { if (!S3.vox) { simSeg(S3, s, S3.frac, 1); if (s.C) simColl(S3, s, S3.frac, 1, t0, t1); } S3.idx++; S3.frac = 0; continue; }
    const f = t1 > t0 ? Math.max(0, (T - t0) / (t1 - t0)) : 1; if (f > S3.frac) { if (!S3.vox) { simSeg(S3, s, S3.frac, f); if (s.C) simColl(S3, s, S3.frac, f, t0, t1); } S3.frac = f; }
    thrCutTo(S3, T); const a = s.a, b = s.b; return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], tool: s.tool, face: s.face, af: s.af };
  }
  if (!S3.collAll) S3.collAll = (S3.coll || []).slice(); /* liste complète, gardée quand on revient en arrière */
  thrCutTo(S3, T); const l = segs[segs.length - 1]; return l ? { p: l.b.slice(), tool: l.tool, face: l.face } : null;
}
/* filetage dans la simulation : il est dessiné à part (maillage), la grille ne peut pas le porter. Pour chaque filetage, petite grille locale E = plus basse surface de fraise
   passée là APRÈS lui (même face) ; à l'affichage, ce qui est au-dessus de E est retiré (chanfrein, poche, profil qui repassent sur le filetage) */
function thrCutTo(S3, T) {
  const L = S3.thr; if (!L || !L.length) return; const { segs, cum, cx, cy } = S3, ox = S3.ox || 0, oy = S3.oy || 0;
  for (const th of L) {
    if (!th.E) { const g = th.g, r = Math.max(g.D || 0, g.Dm || 0) / 2 + (g.P || 1) + Math.max(cx, cy) * 2; th.i0 = Math.max(0, Math.floor((g.c[0] - r - ox) / cx)); th.j0 = Math.max(0, Math.floor((g.c[1] - r - oy) / cy)); th.i1 = Math.min(S3.nx - 1, Math.ceil((g.c[0] + r - ox) / cx)); th.j1 = Math.min(S3.ny - 1, Math.ceil((g.c[1] + r - oy) / cy));
      th.w = Math.max(1, th.i1 - th.i0 + 1); th.h = Math.max(1, th.j1 - th.j0 + 1); th.E = new Float32Array(th.w * th.h).fill(1e9); th.k = 0; th.f = 0; th.cut = false; th.dirty = true; }
    while (th.k < segs.length) {
      const k = th.k, s = segs[k], ts = k ? cum[k - 1] : 0, te = cum[k]; if (ts < th.t1 - 1e-9 || s.face !== th.face || s.type === 'thread') { th.k++; continue; } /* fraise à fileter (sortie, autre filetage) : seules ses dents coupent, déjà dans le maillage ; sa grille pleine mangeait les filets */
      if (T < ts) break; const f1 = T >= te ? 1 : te > ts ? (T - ts) / (te - ts) : 1; if (f1 > th.f) thrStamp(S3, th, s, th.f, f1); if (f1 >= 1) { th.k++; th.f = 0; } else { th.f = f1; break; }
    }
  }
}
function thrStamp(S3, th, s, f0, f1) {
  const a = s.a, b = s.b; if (a[2] >= 0 && b[2] >= 0) return; const K = s.K, { cx, cy } = S3, ox = S3.ox || 0, oy = S3.oy || 0; if (!K.ext) { let m = 0; for (let k = 0; k < K.n; k++) m = Math.max(m, Math.abs(K.di[k]), Math.abs(K.dj[k])); K.ext = m + 1; }
  const e = K.ext, xa = Math.min(a[0], b[0]), xb = Math.max(a[0], b[0]), ya = Math.min(a[1], b[1]), yb = Math.max(a[1], b[1]);
  if ((xb - ox) / cx + e < th.i0 || (xa - ox) / cx - e > th.i1 || (yb - oy) / cy + e < th.j0 || (ya - oy) / cy - e > th.j1) return;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * (f1 - f0), st = Math.max(1, Math.ceil(len / (Math.min(cx, cy) * 0.5))), { di, dj, dz, n } = K, E = th.E;
  for (let q = 0; q <= st; q++) { const f = f0 + (f1 - f0) * q / st, z = a[2] + (b[2] - a[2]) * f; if (z >= 0) continue; const ci = Math.round((a[0] + (b[0] - a[0]) * f - ox) / cx) - th.i0, cj = Math.round((a[1] + (b[1] - a[1]) * f - oy) / cy) - th.j0;
    if (ci + e < 0 || cj + e < 0 || ci - e >= th.w || cj - e >= th.h) continue;
    for (let k = 0; k < n; k++) { const i = ci + di[k], j = cj + dj[k]; if (i < 0 || j < 0 || i >= th.w || j >= th.h) continue; const v = z + dz[k], p = j * th.w + i; if (v < E[p]) { E[p] = v; th.cut = true; th.dirty = true; } } }
}
/*SIM-END*/

const V3 = { gl: null, S3: null, playing: false, T: 0, last: 0, yaw: -Math.PI / 2 + 0.35, pitch: 0.75, dist: 500, tgt: [0, 0, 0], dirty: true, raf: 0, toolMesh: new Map(), cur: null };
function m4mul(a, b) { const r = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; } return r; }
function v3OrthoOn() { try { return LS.get('copo.v3ortho') === '1'; } catch { return false; } }
function m4persp(f, a, n, fa) { const t = 1 / Math.tan(f / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0]; }
const v3sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v3cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], v3dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], v3n = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// caméra : vecteur haut continu (on peut tourner au-delà de la verticale, sans retournement brusque)
function camUp(ST) { const sp = Math.sin(ST.pitch); return [-Math.cos(ST.yaw) * sp, -Math.sin(ST.yaw) * sp, Math.cos(ST.pitch)]; }
function m4inv(a) { const o = new Array(16);
  o[0] = a[5]*a[10]*a[15]-a[5]*a[11]*a[14]-a[9]*a[6]*a[15]+a[9]*a[7]*a[14]+a[13]*a[6]*a[11]-a[13]*a[7]*a[10]; o[4] = -a[4]*a[10]*a[15]+a[4]*a[11]*a[14]+a[8]*a[6]*a[15]-a[8]*a[7]*a[14]-a[12]*a[6]*a[11]+a[12]*a[7]*a[10]; o[8] = a[4]*a[9]*a[15]-a[4]*a[11]*a[13]-a[8]*a[5]*a[15]+a[8]*a[7]*a[13]+a[12]*a[5]*a[11]-a[12]*a[7]*a[9]; o[12] = -a[4]*a[9]*a[14]+a[4]*a[10]*a[13]+a[8]*a[5]*a[14]-a[8]*a[6]*a[13]-a[12]*a[5]*a[10]+a[12]*a[6]*a[9];
  o[1] = -a[1]*a[10]*a[15]+a[1]*a[11]*a[14]+a[9]*a[2]*a[15]-a[9]*a[3]*a[14]-a[13]*a[2]*a[11]+a[13]*a[3]*a[10]; o[5] = a[0]*a[10]*a[15]-a[0]*a[11]*a[14]-a[8]*a[2]*a[15]+a[8]*a[3]*a[14]+a[12]*a[2]*a[11]-a[12]*a[3]*a[10]; o[9] = -a[0]*a[9]*a[15]+a[0]*a[11]*a[13]+a[8]*a[1]*a[15]-a[8]*a[3]*a[13]-a[12]*a[1]*a[11]+a[12]*a[3]*a[9]; o[13] = a[0]*a[9]*a[14]-a[0]*a[10]*a[13]-a[8]*a[1]*a[14]+a[8]*a[2]*a[13]+a[12]*a[1]*a[10]-a[12]*a[2]*a[9];
  o[2] = a[1]*a[6]*a[15]-a[1]*a[7]*a[14]-a[5]*a[2]*a[15]+a[5]*a[3]*a[14]+a[13]*a[2]*a[7]-a[13]*a[3]*a[6]; o[6] = -a[0]*a[6]*a[15]+a[0]*a[7]*a[14]+a[4]*a[2]*a[15]-a[4]*a[3]*a[14]-a[12]*a[2]*a[7]+a[12]*a[3]*a[6]; o[10] = a[0]*a[5]*a[15]-a[0]*a[7]*a[13]-a[4]*a[1]*a[15]+a[4]*a[3]*a[13]+a[12]*a[1]*a[7]-a[12]*a[3]*a[5]; o[14] = -a[0]*a[5]*a[14]+a[0]*a[6]*a[13]+a[4]*a[1]*a[14]-a[4]*a[2]*a[13]-a[12]*a[1]*a[6]+a[12]*a[2]*a[5];
  o[3] = -a[1]*a[6]*a[11]+a[1]*a[7]*a[10]+a[5]*a[2]*a[11]-a[5]*a[3]*a[10]-a[9]*a[2]*a[7]+a[9]*a[3]*a[6]; o[7] = a[0]*a[6]*a[11]-a[0]*a[7]*a[10]-a[4]*a[2]*a[11]+a[4]*a[3]*a[10]+a[8]*a[2]*a[7]-a[8]*a[3]*a[6]; o[11] = -a[0]*a[5]*a[11]+a[0]*a[7]*a[9]+a[4]*a[1]*a[11]-a[4]*a[3]*a[9]-a[8]*a[1]*a[7]+a[8]*a[3]*a[5]; o[15] = a[0]*a[5]*a[10]-a[0]*a[6]*a[9]-a[4]*a[1]*a[10]+a[4]*a[2]*a[9]+a[8]*a[1]*a[6]-a[8]*a[2]*a[5];
  let d = a[0]*o[0]+a[1]*o[4]+a[2]*o[8]+a[3]*o[12]; if (Math.abs(d) < 1e-30) return null; d = 1 / d; for (let i = 0; i < 16; i++) o[i] *= d; return o; }
function camRay(mvp, W, H, mx, my) { const iv = mvp && m4inv(mvp); if (!iv) return null; const x = mx / W * 2 - 1, y = 1 - my / H * 2, un = z => { const v = [0, 1, 2, 3].map(i => iv[i] * x + iv[4 + i] * y + iv[8 + i] * z + iv[12 + i]); return [v[0] / v[3], v[1] / v[3], v[2] / v[3]]; }, a = un(-1), b = un(1); return { o: a, d: v3n(v3sub(b, a)) }; }
// boutons de la souris dans les vues 3D : « cad » (comme Fusion, FreeCAD, Tinkercad : droit = tourner, molette = déplacer, gauche = sélection) ou « classic »
// aide sous la simulation : les gestes du mode souris choisi (Paramètres › Vues 3D)
function v3HelpSync() { const el = document.getElementById('v3Help'); if (el) el.textContent = (LS.get('copo.mouse3d') || 'cad') === 'cad' ? 'Clic droit maintenu : tourner · Clic molette maintenu : déplacer · Molette : zoom · Double-clic : tout voir' : 'Clic gauche maintenu : tourner · Clic droit maintenu : déplacer · Molette : zoom · Double-clic : tout voir'; if (el && IS_MAC && (LS.get('copo.trackpad') || 'mac') === 'mac') el.textContent += ' · ' + tr('Pavé tactile : deux doigts = déplacer, pincer = zoom, Maj + deux doigts = tourner'); }
function nav3dAct(e) { if (e.pointerType && e.pointerType !== 'mouse') return e.shiftKey ? 'pan' : 'rot'; if ((LS.get('copo.mouse3d') || 'cad') === 'cad') return e.button === 1 ? 'pan' : e.button === 2 ? (e.shiftKey ? 'pan' : 'rot') : null; return e.button === 0 && !e.shiftKey ? 'rot' : 'pan'; }
// centre de rotation : sous le pointeur (par défaut), centre de la vue ou origine
function orbitPivot(ST, mvp, W, H, mx, my, box, hf) {
  const mode = LS.get('copo.orbit') || 'cursor'; if (mode === 'center') return null; if (mode === 'origin') return box.org;
  const R = camRay(mvp, W, H, mx, my); if (!R) return null; const at = t => [R.o[0] + R.d[0] * t, R.o[1] + R.d[1] * t, R.o[2] + R.d[2] * t];
  if (hf && Math.abs(R.d[2]) > 1e-6) { let ta = (hf.max + 0.01 - R.o[2]) / R.d[2], tb = (hf.min - 0.01 - R.o[2]) / R.d[2]; if (ta > tb) [ta, tb] = [tb, ta]; ta = Math.max(0, ta); const stp = Math.max((tb - ta) / 6000, Math.min(hf.cx, hf.cy) * 0.6);
    for (let t = ta; t <= tb; t += stp) { const p = at(t), i = Math.round((p[0] - hf.ox) / hf.cx), j = Math.round((p[1] - hf.oy) / hf.cy); if (i < 0 || j < 0 || i >= hf.nx || j >= hf.ny) continue; const q = j * hf.nx + i; if (hf.M && !hf.M[q]) continue; if (p[2] <= hf.H[q]) return p; } }
  if (box.planes && Math.abs(R.d[2]) > 1e-9) { let best = null; for (const z of [box.z1, box.z0]) { const t = (z - R.o[2]) / R.d[2], p = at(t); if (t > 0 && p[0] >= box.x0 && p[0] <= box.x1 && p[1] >= box.y0 && p[1] <= box.y1 && (!best || t < best[0])) best = [t, p]; } if (best) return best[1]; }
  return at(v3dot(v3sub(ST.tgt, R.o), R.d)); /* dans le vide : à la profondeur du centre de la vue */
}
// rotation de la caméra autour d'un point (ou du centre de la vue) ; l'élévation n'est plus limitée
// zoom à la molette : vers le point sous le pointeur (par défaut) ou vers le centre de la vue
function camZoom(ST, e, c, mvp, f, dmin, dmax) { const d1 = Math.max(dmin, Math.min(dmax, ST.dist * f)), k = d1 / ST.dist; if ((LS.get('copo.zoom3d') || 'cursor') === 'cursor') { const r = c.getBoundingClientRect(), R = camRay(mvp, c.clientWidth, c.clientHeight, e.clientX - r.left, e.clientY - r.top); if (R) { const t = v3dot(v3sub(ST.tgt, R.o), R.d), P = [R.o[0] + R.d[0] * t, R.o[1] + R.d[1] * t, R.o[2] + R.d[2] * t]; ST.tgt = [0, 1, 2].map(i => P[i] + (ST.tgt[i] - P[i]) * k); } } ST.dist = d1; }
function camOrbit(ST, dyaw, dpitch, P) { const y1 = ST.yaw + dyaw;
  if (P) { let v = v3sub(ST.tgt, P); const c = Math.cos(dyaw), sn = Math.sin(dyaw); v = [v[0] * c - v[1] * sn, v[0] * sn + v[1] * c, v[2]]; const r = [-Math.sin(y1), Math.cos(y1), 0], ct = Math.cos(-dpitch), st = Math.sin(-dpitch), rv = v3cross(r, v), rd = v3dot(r, v); v = [0, 1, 2].map(i => v[i] * ct + rv[i] * st + r[i] * rd * (1 - ct)); ST.tgt = [P[0] + v[0], P[1] + v[1], P[2] + v[2]]; }
  ST.yaw = y1; ST.pitch = ((ST.pitch + dpitch + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; }
function m4look(e, c, u) { const z = v3n(v3sub(e, c)), x = v3n(v3cross(u, z)), y = v3cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -v3dot(x, e), -v3dot(y, e), -v3dot(z, e), 1]; }
const hex3 = h => { h = (h || '#888888').trim().replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
function glProg(gl, vs, fs) {
  const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p;
}
const WRAP_GLSL = `uniform vec4 uWrap;
vec3 wrapP(vec3 p){ if (uWrap.x < 0.5) return p; float R = uWrap.w; if (uWrap.y < 0.5) { float th = (p.y - uWrap.z) / R, r = max(R + p.z, 0.0); return vec3(p.x, uWrap.z + r * sin(th), r * cos(th) - R); } float th = (p.x - uWrap.z) / R, r = max(R + p.z, 0.0); return vec3(uWrap.z + r * sin(th), p.y, r * cos(th) - R); }
vec3 wrapN(vec3 p, vec3 n){ if (uWrap.x < 0.5) return n; if (uWrap.y < 0.5) { float th = (p.y - uWrap.z) / uWrap.w, c = cos(th), s = sin(th); return vec3(n.x, n.y * c + n.z * s, -n.y * s + n.z * c); } float th = (p.x - uWrap.z) / uWrap.w, c = cos(th), s = sin(th); return vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c); }`;
const V3_VS = `#version 300 es
precision highp float; precision highp sampler2D;
${WRAP_GLSL}
in vec2 aGrid; in float aSide; in vec3 aN;
uniform sampler2D uH; uniform sampler2D uB; uniform vec2 uCell; uniform vec2 uOrg; uniform ivec2 uDim; uniform mat4 uMVP; uniform mat4 uModel; uniform float uT; uniform float uBot; uniform float uOnly;
out vec3 vN; out float vDepth; out float vThru; out float vRaw;
float H(ivec2 p){ p = clamp(p, ivec2(0), uDim - 1); return texelFetch(uH, p, 0).r; }
float Bv(ivec2 p){ p = clamp(p, ivec2(0), uDim - 1); return texelFetch(uB, p, 0).r; }
void main(){
  if (aSide > 2.5) { vec3 q = vec3(aGrid, aSide > 3.5 ? -uT : 0.0); vN = mat3(uModel) * wrapN(q, aN); vThru = 0.0; vDepth = 0.0; vRaw = 0.0; gl_Position = uMVP * uModel * vec4(wrapP(q), 1.0); return; }
  ivec2 g = ivec2(aGrid + 0.5); float h = H(g), b = Bv(g), z; vec3 n;
  vThru = h <= b + 0.002 ? 1.0 : 0.0; vRaw = 0.0;
  if (aSide < 0.5 && uBot < 0.5) { z = h; n = normalize(vec3((H(g + ivec2(-1,0)) - H(g + ivec2(1,0))) / (2.0 * uCell.x), (H(g + ivec2(0,-1)) - H(g + ivec2(0,1))) / (2.0 * uCell.y), 1.0)); vDepth = clamp(-z / uT, 0.0, 1.0); vRaw = h > -0.002 ? 1.0 : 0.0; }
  else if (aSide < 0.5) { z = vThru > 0.5 ? h : b; n = normalize(vec3((Bv(g + ivec2(1,0)) - Bv(g + ivec2(-1,0))) / (2.0 * uCell.x), (Bv(g + ivec2(0,1)) - Bv(g + ivec2(0,-1))) / (2.0 * uCell.y), -1.0)); vDepth = clamp((z + uT) / uT, 0.0, 1.0); vRaw = b < -uT + 0.002 ? 1.0 : 0.0; }
  else { z = aSide < 1.5 ? h : b; n = aN; vThru = 0.0; vDepth = 0.0; vRaw = 1.0; }
  vRaw *= uOnly;
  vec3 q = vec3(uOrg.x + float(g.x) * uCell.x, uOrg.y + float(g.y) * uCell.y, z);
  vN = mat3(uModel) * wrapN(q, n);
  gl_Position = uMVP * uModel * vec4(wrapP(q), 1.0);
}`;
const V3_FS = `#version 300 es
precision highp float;
in vec3 vN; in float vDepth; in float vThru; in float vRaw; out vec4 o;
uniform vec3 uL; uniform vec3 uTop; uniform vec3 uDeep;
void main(){ if (vThru > 0.999 || vRaw > 0.5) discard; vec3 n = normalize(vN); float d = abs(dot(n, uL)); float cut = step(0.002, vDepth);
  vec3 base = mix(uTop, mix(uTop * 0.93, uDeep, smoothstep(0.0, 1.0, vDepth)), cut); o = vec4(base * (0.38 + 0.62 * d), 1.0); }`;
const V3_TVS = `#version 300 es
precision highp float; in vec3 aP; in vec3 aN2; uniform mat4 uMVP; uniform mat4 uModel; uniform vec3 uOff; uniform float uTZ; out vec3 vN; out vec3 vP;
${WRAP_GLSL}
void main(){ vP = aP; vec3 q = vec3(aP.xy, aP.z * uTZ) + uOff; vN = mat3(uModel) * wrapN(uOff, vec3(aN2.xy, aN2.z * uTZ)); gl_Position = uMVP * uModel * vec4(wrapP(q), 1.0); }`;
const V3_TFS = `#version 300 es
precision highp float; in vec3 vN; in vec3 vP; out vec4 o; uniform vec3 uL; uniform vec3 uC; uniform float uCut; uniform vec4 uEB; uniform highp sampler2D uE;
void main(){ if (uCut > 0.5) { vec2 uv = (vP.xy - uEB.xy) / uEB.zw; if (uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0 && vP.z > texture(uE, uv).r + 0.01) discard; } /* filetage : matière enlevée par un parcours suivant */
  float d = abs(dot(normalize(vN), uL)); o = vec4(uC * (0.45 + 0.55 * d), 1.0); }`;
const V3_LVS = `#version 300 es
precision highp float; in vec3 aP; in vec3 aC; in float aT; in float aL; in float aR; uniform mat4 uMVP; uniform mat4 uModel; uniform float uLift;
out vec3 vC; out float vT; out float vL; out float vR;
${WRAP_GLSL}
void main(){ vC = aC; vT = aT; vL = aL; vR = aR; gl_Position = uMVP * uModel * vec4(wrapP(aP), 1.0); gl_Position.z -= uLift * gl_Position.w; }`;
const V3_LFS = `#version 300 es
precision highp float; in vec3 vC; in float vT; in float vL; in float vR; out vec4 o; uniform float uNow;
void main(){ if (vT > uNow) discard; if (vR > 0.5) { if (fract(vL / 3.0) > 0.5) discard; o = vec4(mix(vC, vec3(0.6), 0.45), 1.0); } else o = vec4(vC, 1.0); }`;
// trajectoires 3D : une paire de sommets par segment (position, couleur, temps, longueur cumulée, rapide)
function v3BuildPaths() {
  const gl = V3.gl, S3 = V3.S3, one = $('#v3One').checked && S.activeTp, col = { profile: hex3(tok('--pf')), pocket: hex3(tok('--pk')), vcarve: hex3(tok('--vc')), drill: hex3(tok('--dr')), thread: hex3(tok('--th')), chamfer: hex3(tok('--ch')), moulding: hex3(tok('--ml')), flute: hex3(tok('--fl')), relief: hex3(tok('--rl')) };
  /* sommets écrits directement dans un tableau de nombres (mêmes valeurs, même ordre qu'avant ; beaucoup plus rapide pour les gros parcours) */
  let vb = new Float32Array(Math.max(1024, S3.segs.length * 18 + 18)), nv = 0; let L = 0, last = null;
  const grow = k => { if (nv + k > vb.length) { const o = vb; vb = new Float32Array(Math.max(o.length * 2, nv + k)); vb.set(o); } };
  for (let i = 0; i < S3.segs.length; i++) { const sg = S3.segs[i];
    if (one && sg.tp !== S.activeTp) continue;
    const t1 = S3.cum[i], t0 = i ? S3.cum[i - 1] : 0, P = q => sg.face === 2 ? [q[0], q[1], -S3.t - q[2]] : q, a = P(sg.a), b = P(sg.b), c = col[sg.type] || [0.3, 0.5, 1], r = sg.g === 0 ? 1 : 0;
    if (!last || last !== sg.tp) L = 0; last = sg.tp; const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const nW = wrapN_(a, b); grow(nW * 18);
    for (let k = 0; k < nW; k++) { const f0 = k / nW, f1 = (k + 1) / nW;
      vb[nv++] = a[0] + (b[0] - a[0]) * f0; vb[nv++] = a[1] + (b[1] - a[1]) * f0; vb[nv++] = a[2] + (b[2] - a[2]) * f0; vb[nv++] = c[0]; vb[nv++] = c[1]; vb[nv++] = c[2]; vb[nv++] = t0 + (t1 - t0) * f0; vb[nv++] = L + len * f0; vb[nv++] = r;
      vb[nv++] = a[0] + (b[0] - a[0]) * f1; vb[nv++] = a[1] + (b[1] - a[1]) * f1; vb[nv++] = a[2] + (b[2] - a[2]) * f1; vb[nv++] = c[0]; vb[nv++] = c[1]; vb[nv++] = c[2]; vb[nv++] = t0 + (t1 - t0) * f1; vb[nv++] = L + len * f1; vb[nv++] = r; }
    L += len; }
  if (!V3.lvao) { V3.lvao = gl.createVertexArray(); V3.lvbo = gl.createBuffer(); }
  gl.bindVertexArray(V3.lvao); gl.bindBuffer(gl.ARRAY_BUFFER, V3.lvbo); gl.bufferData(gl.ARRAY_BUFFER, vb.subarray(0, nv), gl.STATIC_DRAW);
  const Pg = V3.lprog, at = (nm, sz, off) => { const l = gl.getAttribLocation(Pg, nm); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 36, off); };
  at('aP', 3, 0); at('aC', 3, 12); at('aT', 1, 24); at('aL', 1, 28); at('aR', 1, 32); gl.bindVertexArray(null); V3.nLines = nv / 9;
  // dessin : vecteurs visibles, sur le dessus du brut (face 1) ou dessous (face 2)
  { const db = [], ink = hex3(tok('--draw')); let n1 = 0;
    for (const pass of [1, 2]) { if (pass === 2) n1 = db.length / 9; for (const sh of S.shapes) { if (!shown(sh) || sh.pts.length < 2 || (faceOf(sh) === 2) !== (pass === 2)) continue; const f2 = pass === 2, lc = layerOf(sh).color ? hex3(layerOf(sh).color) : ink, n = sh.pts.length, m = sh.closed ? n : n - 1;
      const P = q => [q[0], q[1], f2 ? -S3.t : 0]; // même repère que la simulation (coordonnées du plan)
      for (let i = 0; i < m; i++) { const a = P(sh.pts[i]), b = P(sh.pts[(i + 1) % n]), nW = wrapN_(a, b); for (let k = 0; k < nW; k++) { const A = [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * k / nW), B = [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * (k + 1) / nW); db.push(...A, ...lc, 0, 0, 0, ...B, ...lc, 0, 0, 0); } } } }
    if (!V3.dvao) { V3.dvao = gl.createVertexArray(); V3.dvbo = gl.createBuffer(); }
    gl.bindVertexArray(V3.dvao); gl.bindBuffer(gl.ARRAY_BUFFER, V3.dvbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(db), gl.STATIC_DRAW);
    at('aP', 3, 0); at('aC', 3, 12); at('aT', 1, 24); at('aL', 1, 28); at('aR', 1, 32); gl.bindVertexArray(null); V3.nDraw = db.length / 9; V3.nDraw1 = n1; }
  // relief dessiné : maillage de lignes sur sa surface, pour comparer avec la matière usinée
  { const rb = [], col = hex3(tok('--rl')); V3.nRel = 0;
    for (const fc of [1, 2]) if (S.relief && S.relief.items.some(i => i.visible && relGrid[i.id] && relFace(i) === fc)) { const st = S.stock, R = relWith(fc, fc === 2, () => reliefCompose(Math.max(0.25, Math.sqrt(st.w * st.h / 90000)), true)), { nx, ny, cx, cy, H, M } = R, stp = Math.max(1, Math.round(Math.max(st.w, st.h) / 70 / Math.min(cx, cy)));
      const P = (i, j) => { const z = Math.max(-st.t, H[j * nx + i]); return [i * cx, j * cy, fc === 2 ? -st.t - z : z]; }, seg = (i0, j0, i1, j1) => { if (!M[j0 * nx + i0] || !M[j1 * nx + i1]) return; rb.push(...P(i0, j0), ...col, 0, 0, 0, ...P(i1, j1), ...col, 0, 0, 0); };
      for (let j = 0; j < ny; j += stp) for (let i = 0; i + 1 < nx; i++) seg(i, j, i + 1, j);
      for (let i = 0; i < nx; i += stp) for (let j = 0; j + 1 < ny; j++) seg(i, j, i, j + 1); }
    if (!V3.rvao) { V3.rvao = gl.createVertexArray(); V3.rvbo = gl.createBuffer(); }
    gl.bindVertexArray(V3.rvao); gl.bindBuffer(gl.ARRAY_BUFFER, V3.rvbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rb), gl.STATIC_DRAW);
    at('aP', 3, 0); at('aC', 3, 12); at('aT', 1, 24); at('aL', 1, 28); at('aR', 1, 32); gl.bindVertexArray(null); V3.nRel = rb.length / 9; }
  // cadre du brut (pour le mode « trajectoires seules »)
  const w = S3.w, h = S3.h, t = S3.t, E = [[0,0,0],[w,0,0],[w,h,0],[0,h,0],[0,0,-t],[w,0,-t],[w,h,-t],[0,h,-t]], ed = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]], g = [0.55, 0.55, 0.55], bb = [];
  for (const [p, q] of ed) bb.push(...E[p], ...g, 0, 0, 0, ...E[q], ...g, 0, 0, 0);
  if (!V3.bvao) { V3.bvao = gl.createVertexArray(); V3.bvbo = gl.createBuffer(); }
  gl.bindVertexArray(V3.bvao); gl.bindBuffer(gl.ARRAY_BUFFER, V3.bvbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(bb), gl.STATIC_DRAW);
  at('aP', 3, 0); at('aC', 3, 12); at('aT', 1, 24); at('aL', 1, 28); at('aR', 1, 32); gl.bindVertexArray(null);
}
function v3GlSetup(gl) {
  V3.prog = glProg(gl, V3_VS, V3_FS); V3.tprog = glProg(gl, V3_TVS, V3_TFS); V3.lprog = glProg(gl, V3_LVS, V3_LFS);
  const mkT = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)); return t; };
  V3.tex = mkT(); V3.texB = mkT();
  gl.enable(gl.DEPTH_TEST);
}
function v3Init() {
  if (V3.gl) return true;
  const c = $('#v3c'), gl = c.getContext('webgl2', { antialias: true });
  if (!gl) return false;
  V3.gl = gl; v3GlSetup(gl); glLossWatch(c, () => { /* carte graphique réinitialisée (veille, pilote) : tout ce qui était sur elle est perdu, on le refait */
    for (const k of Object.keys(V3)) if (glIsObj(V3[k])) V3[k] = null; V3.toolMesh.clear(); V3.thrMesh = []; v3GlSetup(gl);
    if (V3.S3) { v3BuildMesh(); v3BuildPaths(); v3BuildThreads(); V3.dirty = true; } V3.raf = 0; v3Req(); });
  v3Events(c); return true;
}
function v3BuildMesh() {
  const gl = V3.gl, S3 = V3.S3, nx = S3.nx, ny = S3.ny, ox = S3.ox || 0, oy = S3.oy || 0, ex = ox + (nx - 1) * S3.cx, ey = oy + (ny - 1) * S3.cy, W = S3.w, Hs = S3.h;
  const vb = new Float32Array((nx * ny + 24 * (nx + ny) + 200) * 6); let nv = 0; const push = (i, j, side, n) => { vb.set([i, j, side, n[0], n[1], n[2]], nv * 6); return nv++; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) push(i, j, 0, [0, 0, 1]);
  const ib = new Uint32Array((nx - 1) * (ny - 1) * 6 + 40 * (nx + ny) + 800); let k = 0;
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; ib[k++] = a; ib[k++] = b; ib[k++] = d; ib[k++] = a; ib[k++] = d; ib[k++] = c; }
  V3.nGrid = k;
  const wall = (pts, n) => { let prev = null; for (const [i, j] of pts) { const t = push(i, j, 1, n), bo = push(i, j, 2, n); if (prev) { ib[k++] = prev[0]; ib[k++] = prev[1]; ib[k++] = bo; ib[k++] = prev[0]; ib[k++] = bo; ib[k++] = t; } prev = [t, bo]; } };
  const rng = n => Array.from({ length: n }, (_, i) => i);
  const e = 1e-6, tB = oy < e, tT = ey > Hs - e, tL = ox < e, tR = ex > W - e; // parois de la grille : seulement sur les bords du brut (à l'intérieur, le cadre plein prend le relais)
  if (tB) wall(rng(nx).map(i => [i, 0]), [0, -1, 0]); if (tT) wall(rng(nx).map(i => [i, ny - 1]), [0, 1, 0]); if (tL) wall(rng(ny).map(j => [0, j]), [-1, 0, 0]); if (tR) wall(rng(ny).map(j => [nx - 1, j]), [1, 0, 0]);
  V3.nNoFrame = k;
  // reste du brut, non usiné : dessus, dessous et flancs extérieurs (hors des bords déjà fermés par la grille)
  const quad = (P, n, side) => { const v = P.map(p => push(p[0], p[1], side, n)); ib[k++] = v[0]; ib[k++] = v[1]; ib[k++] = v[2]; ib[k++] = v[0]; ib[k++] = v[2]; ib[k++] = v[3]; };
  const rect = (x0, y0, x1, y1) => { if (x1 - x0 < e || y1 - y0 < e) return; quad([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], [0, 0, 1], 3); quad([[x0, y0], [x0, y1], [x1, y1], [x1, y0]], [0, 0, -1], 4); };
  // bandes collées à la grille découpées à chaque point de grille : sommets partagés, pas de fente visible le long de la jonction
  const xs = rng(nx).map(i => ox + i * S3.cx), ys = rng(ny).map(j => oy + j * S3.cy);
  if (!tL) { rect(0, 0, ox, oy); rect(0, ey, ox, Hs); for (let j = 0; j < ny - 1; j++) rect(0, ys[j], ox, ys[j + 1]); }
  if (!tR) { rect(ex, 0, W, oy); rect(ex, ey, W, Hs); for (let j = 0; j < ny - 1; j++) rect(ex, ys[j], W, ys[j + 1]); }
  if (!tB) for (let i = 0; i < nx - 1; i++) rect(xs[i], 0, xs[i + 1], oy);
  if (!tT) for (let i = 0; i < nx - 1; i++) rect(xs[i], ey, xs[i + 1], Hs);
  const side = (A, B2, n) => { if (Math.hypot(B2[0] - A[0], B2[1] - A[1]) < e) return; const a = push(A[0], A[1], 3, n), b = push(B2[0], B2[1], 3, n), c = push(B2[0], B2[1], 4, n), d = push(A[0], A[1], 4, n); ib[k++] = a; ib[k++] = b; ib[k++] = c; ib[k++] = a; ib[k++] = c; ib[k++] = d; };
  const edge = (A, B2, n, touch, lo, hi, ax) => { if (!touch) return side(A, B2, n); const P = (v) => ax === 'x' ? [v, A[1]] : [A[0], v], s0 = ax === 'x' ? A[0] : A[1], s1 = ax === 'x' ? B2[0] : B2[1], dir = s1 > s0 ? 1 : -1; // côté touché par la zone : seulement hors de la zone
    if (dir > 0) { side(P(s0), P(lo), n); side(P(hi), P(s1), n); } else { side(P(s0), P(hi), n); side(P(lo), P(s1), n); } };
  if (ox > e || oy > e || ex < W - e || ey < Hs - e) {
    edge([0, 0], [W, 0], [0, -1, 0], oy < e, ox, ex, 'x'); edge([W, Hs], [0, Hs], [0, 1, 0], ey > Hs - e, ox, ex, 'x');
    edge([0, Hs], [0, 0], [-1, 0, 0], ox < e, oy, ey, 'y'); edge([W, 0], [W, Hs], [1, 0, 0], ex > W - e, oy, ey, 'y');
  }
  if (!V3.vao) { V3.vao = gl.createVertexArray(); V3.vbo = gl.createBuffer(); V3.ibo = gl.createBuffer(); }
  gl.bindVertexArray(V3.vao); gl.bindBuffer(gl.ARRAY_BUFFER, V3.vbo); gl.bufferData(gl.ARRAY_BUFFER, vb.subarray(0, nv * 6), gl.STATIC_DRAW);
  const P = V3.prog, at = (nm, sz, off) => { const l = gl.getAttribLocation(P, nm); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 24, off); };
  at('aGrid', 2, 0); at('aSide', 1, 8); at('aN', 3, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, V3.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ib.subarray(0, k), gl.STATIC_DRAW); V3.nIdx = k;
  gl.bindVertexArray(null);
  gl.bindTexture(gl.TEXTURE_2D, V3.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, nx, ny, 0, gl.RED, gl.FLOAT, S3.H); gl.bindTexture(gl.TEXTURE_2D, V3.texB); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, nx, ny, 0, gl.RED, gl.FLOAT, S3.B); V3.dirty = false;
}
function v3ToolMesh(tool) {
  if (V3.toolMesh.has(tool.id)) return V3.toolMesh.get(tool.id);
  const HP = simHolder(tool) ? (S.machine || {}) : null, so = +tool.stick || 0;
  const gl = V3.gl, r = tool.dia / 2, H = HP && so > 0 ? so : Math.max(25, tool.dia * 5), th = Math.tan((+tool.angle || 90) * Math.PI / 360);
  let prof; if (tool.type === 'thread') { const d = r * 0.32, t3 = Math.tan(Math.PI / 6), rn = r - d * 1.15, L = Math.max(+tool.flen || 0, tool.dia * 2.5), rs = Math.max(r, 3); prof = [[0, 0], [r - d, 0], [r, d * t3], [r - d, 2 * d * t3], [rn, 2 * d * t3 + 0.2], [rn, L], [rs, L + Math.max(0.5, rs - rn)], [rs, Math.max(H, L + 20)]]; }
  else if (tool.type === 'v' && +tool.tipR > 0) { const pf = toolProf(tool); prof = []; for (let i = 0; i <= 12; i++) { const d = r * i / 12; prof.push([d, pf(d)]); } prof.push([r, Math.max(H, pf(r) + 10)]); }
  else if (tool.type === 'v' && +tool.flat > 0) { const fr = Math.min(r, +tool.flat / 2); prof = [[0, 0], [fr, 0], [r, (r - fr) / th], [r, Math.max(H, (r - fr) / th + 10)]]; }
  else if (tool.type === 'v' || tool.type === 'drill') prof = [[0, 0], [r, r / th], [r, H]]; else if (tool.type === 'ball') { prof = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; prof.push([r * Math.sin(a), r - r * Math.cos(a)]); } prof.push([r, H]); } else prof = [[0, 0], [r, 0], [r, H]];
  if (HP && so > 0) { /* queue, écrou de pince et broche dessinés à leur place, si on les connaît */ const sh = Math.max(+tool.shank || 0, 0) / 2, fl = +tool.flen || 0, nr = (+HP.nutD || 0) / 2, nh = +HP.nutH || 0, sr = (+HP.spD || 0) / 2;
    if (sh > 0 && fl > 0 && fl < so) { const q = prof.filter(p => p[1] <= fl); q.push([prof[prof.length - 1][0], fl], [sh, fl], [sh, so]); prof = q; } else if (sh > 0) prof.push([sh, so]);
    if (nr > 0) { const top = so + (nh > 0 ? Math.min(nh, Math.max(12, nr * 0.7)) : Math.max(12, nr * 0.7)); prof.push([nr * 0.8, so], [nr, so + 2], [nr, top]); if (nh > 0 && sr > 0) prof.push([Math.max(nr * 0.6, 4), top], [Math.max(nr * 0.6, 4), so + nh], [sr, so + nh], [sr, so + nh + Math.max(40, sr * 1.4)]); prof.push([0, prof[prof.length - 1][1]]); }
    else prof.push([0, so]); }
  else prof.push([0, H]);
  const seg = 28, vb = [];
  for (let s = 0; s < seg; s++) {
    const a0 = s / seg * Math.PI * 2, a1 = (s + 1) / seg * Math.PI * 2;
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, z0] = prof[k], [r1, z1] = prof[k + 1], P = (rr, zz, a) => [rr * Math.cos(a), rr * Math.sin(a), zz];
      const A = P(r0, z0, a0), B = P(r0, z0, a1), C = P(r1, z1, a1), D = P(r1, z1, a0), n = v3n(v3cross(v3sub(C, A), v3sub(B, A)));
      for (const q of [A, B, C, A, C, D]) vb.push(q[0], q[1], q[2], -n[0], -n[1], -n[2]);
    }
  }
  const vao = gl.createVertexArray(), vbo = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vb), gl.STATIC_DRAW);
  const P = V3.tprog; let l = gl.getAttribLocation(P, 'aP'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 24, 0); l = gl.getAttribLocation(P, 'aN2'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null); const m = { vao, n: vb.length / 6 }; V3.toolMesh.set(tool.id, m); return m;
}
function v3BuildThreads() {
  const gl = V3.gl; for (const m of (V3.thrMesh || [])) { gl.deleteVertexArray(m.vao); if (m.tex) gl.deleteTexture(m.tex); } V3.thrMesh = [];
  for (const T of (V3.S3.thr || [])) {
    const g = T.g, rW = g.inner ? g.D / 2 : g.Dm / 2, rT = g.inner ? g.Dm / 2 : g.D / 2, a = 0.4375 * g.P, b = 0.125 * g.P, N = 48, n = g.turns * N, vb = [];
    const clip = z => Math.max(g.zLo, Math.min(0, z));
    for (let s0 = 0; s0 < (g.ns || 1); s0++) { const pt = (i, rr, dz) => { const th = g.sg * 2 * Math.PI * i / N + 2 * Math.PI * s0 / (g.ns || 1), zc = g.zS + (g.zE - g.zS) * i / n + g.P / 2; return [g.c[0] + rr * Math.cos(th), g.c[1] + rr * Math.sin(th), clip(zc + dz)]; };
    for (let i = 0; i < n; i++) {
      const prof = [[rW, -a], [rT, -b], [rT, b], [rW, a]];
      for (let k = 0; k < 3; k++) {
        const A = pt(i, prof[k][0], prof[k][1]), B = pt(i + 1, prof[k][0], prof[k][1]), C = pt(i + 1, prof[k + 1][0], prof[k + 1][1]), D = pt(i, prof[k + 1][0], prof[k + 1][1]);
        const nn = v3n(v3cross(v3sub(C, A), v3sub(B, A))); for (const q of [A, B, C, A, C, D]) vb.push(q[0], q[1], q[2], nn[0], nn[1], nn[2]);
      }
    } }
    const vao = gl.createVertexArray(), vbo = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vb), gl.STATIC_DRAW);
    const P = V3.tprog; let l = gl.getAttribLocation(P, 'aP'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 24, 0); l = gl.getAttribLocation(P, 'aN2'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null); V3.thrMesh.push({ vao, n: vb.length / 6, per: 18, steps: n * (g.ns || 1), t0: T.t0, t1: T.t1, face: T.face, th: T });
  }
}
// « Pièce finie seule » : la matière reliée au bord du brut sans passer par une découpe traversante est une chute ; on la cache (hauteur = fond)
function v3HDisp(S3) {
  const el = document.getElementById('v3Only'); V3.onlyKeep = false; if (!el || !el.checked) return S3.H;
  const tabT = Math.max(0.002, ...S.tps.filter(t => t.visible && t.p && t.p.tabs).map(t => (+t.p.tabH || 0) + 0.05)), { nx, ny, H, B } = S3, N = nx * ny, thru = q => H[q] <= B[q] + tabT, seen = new Uint8Array(N), st = new Int32Array(N); let sp = 0;
  const push = q => { if (!seen[q] && !thru(q)) { seen[q] = 1; st[sp++] = q; } };
  for (let i = 0; i < nx; i++) { push(i); push((ny - 1) * nx + i); } for (let j = 0; j < ny; j++) { push(j * nx); push(j * nx + nx - 1); }
  while (sp) { const q = st[--sp], i = q % nx, j = (q - i) / nx; if (i > 0) push(q - 1); if (i < nx - 1) push(q + 1); if (j > 0) push(q - nx); if (j < ny - 1) push(q + nx); }
  let keep = 0; for (let q = 0; q < N; q++) if (!seen[q] && !thru(q)) { keep = 1; break; } V3.onlyKeep = !!keep; if (!keep) return S3.H; // aucune pièce détourée : on montre tout
  const out = new Float32Array(N); for (let q = 0; q < N; q++) out[q] = seen[q] ? B[q] : H[q]; return out;
}
// couleur de la matière (relief de la vue 3D et simulation) : la même dans les deux vues
const MAT3D = { orange: { top: [0.95, 0.64, 0.35], deep: [0.62, 0.31, 0.11] }, gris: { top: [0.88, 0.855, 0.81], deep: [0.56, 0.53, 0.49] }, clair: { top: [0.95, 0.88, 0.72], deep: [0.70, 0.56, 0.36] }, fonce: { top: [0.55, 0.32, 0.22], deep: [0.27, 0.14, 0.09] }, bleu: { top: [0.64, 0.73, 0.96], deep: [0.22, 0.33, 0.68] } }; // bronze, aluminium, bois clair, bois foncé (palissandre), plastique
const mat3d = () => MAT3D[LS.get('copo.mat3d')] || MAT3D.orange;
function v3Render() {
  const gl = V3.gl, c = $('#v3c'), S3 = V3.S3; if (!gl || !S3) return;
  const dpr = window.devicePixelRatio || 1, W = Math.max(1, Math.round(c.clientWidth * dpr)), Hh = Math.max(1, Math.round(c.clientHeight * dpr));
  if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh; }
  gl.viewport(0, 0, W, Hh); const bg = hex3(tok('--canvas3d') || tok('--canvas')); gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (V3.dirty) { gl.bindTexture(gl.TEXTURE_2D, V3.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, S3.nx, S3.ny, gl.RED, gl.FLOAT, v3HDisp(S3)); gl.bindTexture(gl.TEXTURE_2D, V3.texB); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, S3.nx, S3.ny, gl.RED, gl.FLOAT, S3.B); V3.dirty = false; }
  const cp = Math.cos(V3.pitch), e = [V3.tgt[0] + V3.dist * cp * Math.cos(V3.yaw), V3.tgt[1] + V3.dist * cp * Math.sin(V3.yaw), V3.tgt[2] + V3.dist * Math.sin(V3.pitch)];
  const ort = v3OrthoOn(), hh = V3.dist * Math.tan(0.35), fa = V3.dist * 20, P = ort ? [Hh / W / hh, 0, 0, 0, 0, 1 / hh, 0, 0, 0, 0, -1 / fa, 0, 0, 0, 0, 1] : m4persp(0.7, W / Hh, V3.dist * 0.01, V3.dist * 20); /* 1.663 (issue 88) : orthographique au choix, même taille apparente au centre */
  const mvp = m4mul(P, m4look(e, V3.tgt, camUp(V3))); V3.mvp = mvp; const L = v3n([0.35, -0.55, 0.85]);
  gl.useProgram(V3.prog); wrapU(gl, V3.prog); const u = n => gl.getUniformLocation(V3.prog, n);
  gl.uniformMatrix4fv(u('uMVP'), false, mvp); gl.uniform2f(u('uCell'), S3.cx, S3.cy); gl.uniform2f(u('uOrg'), S3.ox || 0, S3.oy || 0); gl.uniform2i(u('uDim'), S3.nx, S3.ny); gl.uniform1f(u('uT'), S3.t);
  gl.uniform3fv(u('uL'), L); gl.uniform3fv(u('uTop'), mat3d().top); gl.uniform3fv(u('uDeep'), mat3d().deep); gl.uniform1f(u('uOnly'), 0);
  const flipV = $('#v3Face').value === 'f2', model = !flipV ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : S.stock.flip === 'y' ? [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, S3.w, 0, -S3.t, 1] : [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, S3.h, -S3.t, 1];
  gl.uniformMatrix4fv(u('uModel'), false, model);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, V3.tex); gl.uniform1i(u('uH'), 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, V3.texB); gl.uniform1i(u('uB'), 1);
  const show = $('#v3Show').value;
  if (show !== 'paths' && !S3.vox) { gl.bindVertexArray(V3.vao); gl.uniform1f(u('uBot'), 0); gl.drawElements(gl.TRIANGLES, V3.onlyKeep ? V3.nNoFrame : V3.nIdx, gl.UNSIGNED_INT, 0);
    if (!wrapInfo()) { gl.uniform1f(u('uBot'), 1); gl.drawElements(gl.TRIANGLES, V3.nGrid, gl.UNSIGNED_INT, 0); } gl.bindVertexArray(null); }
  if (show !== 'paths' && S3.vox && V3.vx) { gl.useProgram(V3.tprog); const t = n => gl.getUniformLocation(V3.tprog, n); gl.uniform4f(t('uWrap'), 0, 0, 0, 1); gl.uniformMatrix4fv(t('uMVP'), false, mvp); gl.uniformMatrix4fv(t('uModel'), false, model); gl.uniform3fv(t('uL'), L); gl.uniform3fv(t('uC'), mat3d().top); gl.uniform1f(t('uTZ'), 1); gl.uniform3fv(t('uOff'), [0, 0, 0]); gl.uniform1f(t('uCut'), 0);
    gl.bindVertexArray(V3.vx.vao); gl.drawElements(gl.TRIANGLES, V3.vx.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null); }
  if (show !== 'stock' && V3.lvao) {
    gl.useProgram(V3.lprog); wrapU(gl, V3.lprog); const lu = n => gl.getUniformLocation(V3.lprog, n);
    gl.uniformMatrix4fv(lu('uMVP'), false, mvp); gl.uniformMatrix4fv(lu('uModel'), false, model); gl.uniform1f(lu('uLift'), show === 'both' ? 0.0015 : 0);
    if (show === 'paths') { gl.uniform1f(lu('uNow'), 1e12); gl.bindVertexArray(V3.bvao); gl.drawArrays(gl.LINES, 0, 24); }
    gl.uniform1f(lu('uNow'), V3.T + 1e-6); gl.bindVertexArray(V3.lvao); gl.drawArrays(gl.LINES, 0, V3.nLines); gl.bindVertexArray(null);
  }
  if ($('#v3Draw').checked && V3.dvao && V3.nDraw) {
    gl.useProgram(V3.lprog); wrapU(gl, V3.lprog); const lu = n => gl.getUniformLocation(V3.lprog, n);
    gl.uniformMatrix4fv(lu('uMVP'), false, mvp); gl.uniformMatrix4fv(lu('uModel'), false, model); gl.uniform1f(lu('uLift'), 0.0003); gl.uniform1f(lu('uNow'), 1e12);
    // seuls les vecteurs de la face tournée vers le haut sont visibles
    gl.bindVertexArray(V3.dvao); if (flipV) gl.drawArrays(gl.LINES, V3.nDraw1, V3.nDraw - V3.nDraw1); else gl.drawArrays(gl.LINES, 0, V3.nDraw1); gl.bindVertexArray(null);
  }
  if ($('#v3Rel').checked && V3.rvao && V3.nRel && !flipV) {
    gl.useProgram(V3.lprog); wrapU(gl, V3.lprog); const lu = n => gl.getUniformLocation(V3.lprog, n);
    gl.uniformMatrix4fv(lu('uMVP'), false, mvp); gl.uniformMatrix4fv(lu('uModel'), false, model); gl.uniform1f(lu('uLift'), 0.0006); gl.uniform1f(lu('uNow'), 1e12);
    gl.bindVertexArray(V3.rvao); gl.drawArrays(gl.LINES, 0, V3.nRel); gl.bindVertexArray(null);
  }
  if (show !== 'paths' && V3.thrMesh && V3.thrMesh.length) {
    gl.useProgram(V3.tprog); wrapU(gl, V3.tprog); const t = n => gl.getUniformLocation(V3.tprog, n), st = mat3d().top;
    gl.uniformMatrix4fv(t('uMVP'), false, mvp); gl.uniformMatrix4fv(t('uModel'), false, model); gl.uniform3fv(t('uL'), L); gl.uniform3fv(t('uC'), [st[0] * 0.92, st[1] * 0.92, st[2] * 0.92]);
    for (const m of V3.thrMesh) { if (V3.T < m.t0) continue; const f = m.t1 > m.t0 ? Math.min(1, (V3.T - m.t0) / (m.t1 - m.t0)) : 1, cnt = Math.round(f * m.steps) * m.per; if (!cnt) continue;
      const th = m.th; if (th && th.E && th.cut) { if (!m.tex) m.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, m.tex);
        if (th.dirty || m.texE !== th.E) { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, th.w, th.h, 0, gl.RED, gl.FLOAT, th.E); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); th.dirty = false; m.texE = th.E; }
        gl.uniform1i(t('uE'), 3); gl.uniform1f(t('uCut'), 1); gl.uniform4f(t('uEB'), (S3.ox || 0) + (th.i0 - 0.5) * S3.cx, (S3.oy || 0) + (th.j0 - 0.5) * S3.cy, th.w * S3.cx, th.h * S3.cy); gl.activeTexture(gl.TEXTURE0); }
      else gl.uniform1f(t('uCut'), 0);
      gl.uniform1f(t('uTZ'), m.face === 2 ? -1 : 1); gl.uniform3fv(t('uOff'), m.face === 2 ? [0, 0, -S3.t] : [0, 0, 0]); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, cnt); }
    gl.bindVertexArray(null); gl.uniform1f(gl.getUniformLocation(V3.tprog, 'uCut'), 0);
  }
  if ($('#v3Tool').checked && V3.cur && V3.cur.tool) {
    const m = v3ToolMesh(V3.cur.tool); gl.useProgram(V3.tprog); wrapU(gl, V3.tprog); const t = n => gl.getUniformLocation(V3.tprog, n);
    if (V3.cur.af !== undefined && wrapInfo()) { /* 1.725 : faces indexées : la fraise reste parallèle à la direction de la face (A bloqué), pas tournée vers l'axe */ const Wi = wrapInfo(), w = wrapPt(V3.cur.p), th = V3.cur.af - Wi.c / Wi.R, c_ = Math.cos(th), s_ = Math.sin(th), Rm = Wi.ax ? [c_, 0, -s_, 0, 0, 1, 0, 0, s_, 0, c_, 0, w[0], w[1], w[2], 1] : [1, 0, 0, 0, 0, c_, s_, 0, 0, -s_, c_, 0, w[0], w[1], w[2], 1];
      gl.uniform4f(t('uWrap'), 0, 0, 0, 1); gl.uniformMatrix4fv(t('uMVP'), false, mvp); gl.uniformMatrix4fv(t('uModel'), false, m4mul(model, Rm)); gl.uniform1f(t('uTZ'), 1); gl.uniform3fv(t('uOff'), [0, 0, 0]); gl.uniform3fv(t('uL'), L); gl.uniform3fv(t('uC'), V3.collNow ? [0.92, 0.22, 0.2] : [0.78, 0.8, 0.84]); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); gl.bindVertexArray(null); v3Cube(); return; }
    const c2 = V3.cur.face === 2, tp_ = c2 ? [V3.cur.p[0], V3.cur.p[1], -S3.t - V3.cur.p[2]] : V3.cur.p; gl.uniformMatrix4fv(t('uMVP'), false, mvp); gl.uniformMatrix4fv(t('uModel'), false, model); gl.uniform1f(t('uTZ'), c2 ? -1 : 1); gl.uniform3fv(t('uOff'), tp_); gl.uniform3fv(t('uL'), L); gl.uniform3fv(t('uC'), V3.collNow ? [0.92, 0.22, 0.2] : [0.78, 0.8, 0.84]);
    gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); gl.bindVertexArray(null);
  }
  v3Cube();
}
// cube d'orientation (coin haut droit) : faces = vues orthogonales, coins = vues isométriques
const V3CUBE = [
  { n: [0, 0, 1], l: 'Dessus', u: [1, 0, 0], v: [0, -1, 0], yaw: -Math.PI / 2, pitch: 1.5703 },
  { n: [0, 0, -1], l: 'Dessous', u: [1, 0, 0], v: [0, 1, 0], yaw: -Math.PI / 2, pitch: -1.5703 },
  { n: [0, -1, 0], l: 'Avant', u: [1, 0, 0], v: [0, 0, -1], yaw: -Math.PI / 2, pitch: 0 },
  { n: [0, 1, 0], l: 'Arrière', u: [-1, 0, 0], v: [0, 0, -1], yaw: Math.PI / 2, pitch: 0 },
  { n: [1, 0, 0], l: 'Droite', u: [0, 1, 0], v: [0, 0, -1], yaw: 0, pitch: 0 },
  { n: [-1, 0, 0], l: 'Gauche', u: [0, -1, 0], v: [0, 0, -1], yaw: Math.PI, pitch: 0 }];
function v3CubeBasis(ST = V3) { const cp = Math.cos(ST.pitch), e = [cp * Math.cos(ST.yaw), cp * Math.sin(ST.yaw), Math.sin(ST.pitch)], rt = v3n([-Math.sin(ST.yaw), Math.cos(ST.yaw), 0]), up = v3cross(rt, [-e[0], -e[1], -e[2]]); return { e, rt, up: v3n(up) }; }
function v3CubeHit(mx, my, ST = V3) {
  const B = v3CubeBasis(ST), K = 30, P = q => [60 + K * (q[0] * B.rt[0] + q[1] * B.rt[1] + q[2] * B.rt[2]), 60 - K * (q[0] * B.up[0] + q[1] * B.up[1] + q[2] * B.up[2])];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const vis = sx * B.e[0] + sy * B.e[1] + sz * B.e[2] > 0.25; if (!vis) continue; const q = P([sx, sy, sz]); if (Math.hypot(q[0] - mx, q[1] - my) < 9) return { yaw: Math.atan2(sy, sx), pitch: sz * 0.6155, k: 'c' + sx + sy + sz }; }
  for (const f of V3CUBE) { if (f.n[0] * B.e[0] + f.n[1] * B.e[1] + f.n[2] * B.e[2] <= 0.02) continue; const c = f.n, Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => P([c[0] + a * f.u[0] + b * f.v[0], c[1] + a * f.u[1] + b * f.v[1], c[2] + a * f.u[2] + b * f.v[2]]));
    let ins = false; for (let i = 0, j = 3; i < 4; j = i++) if ((Q[i][1] > my) !== (Q[j][1] > my) && mx < (Q[j][0] - Q[i][0]) * (my - Q[i][1]) / (Q[j][1] - Q[i][1]) + Q[i][0]) ins = !ins; if (ins) return { yaw: f.yaw, pitch: f.pitch, k: f.l }; }
  return null;
}
function v3Cube(cvEl, ST = V3) {
  const cv = cvEl || $('#v3cube'); if (!cv || (ST === V3 && !V3.S3)) return; const dpr = window.devicePixelRatio || 1; if (cv.width !== 120 * dpr) { cv.width = cv.height = 120 * dpr; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, 120, 120);
  const B = v3CubeBasis(ST), K = 30, P = q => [60 + K * (q[0] * B.rt[0] + q[1] * B.rt[1] + q[2] * B.rt[2]), 60 - K * (q[0] * B.up[0] + q[1] * B.up[1] + q[2] * B.up[2])];
  const ink = tok('--ink'), acc = tok('--accent'), raised = tok('--raised'), line = tok('--line'), hv = ST.cubeHover, white = tok('--v-white'), fUI = tok('--f-ui') || 'sans-serif';
  const fs = V3CUBE.map(f => ({ f, d: f.n[0] * B.e[0] + f.n[1] * B.e[1] + f.n[2] * B.e[2] })).filter(o => o.d > 0.02).sort((a, b) => a.d - b.d);
  for (const { f, d } of fs) {
    const c = f.n, Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => P([c[0] + a * f.u[0] + b * f.v[0], c[1] + a * f.u[1] + b * f.v[1], c[2] + a * f.u[2] + b * f.v[2]]));
    g.beginPath(); Q.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath();
    g.fillStyle = hv === f.l ? acc : raised; g.globalAlpha = 0.55 + 0.45 * d; g.fill(); g.globalAlpha = 1; g.strokeStyle = line; g.lineWidth = 1; g.stroke();
    if (d > 0.2) { const o = P(c), U = P([c[0] + f.u[0], c[1] + f.u[1], c[2] + f.u[2]]), Vv = P([c[0] + f.v[0], c[1] + f.v[1], c[2] + f.v[2]]); g.save(); g.transform(U[0] - o[0], U[1] - o[1], Vv[0] - o[0], Vv[1] - o[1], o[0], o[1]); const t = tr(f.l); g.scale(0.01, 0.01); g.font = '600 42px ' + fUI; const w = g.measureText(t).width / 100; const k = w > 1.75 ? 1.75 / w : 1; g.scale(k, k); /* 1.614 : police de 42 px réduite par l'échelle (Firefox n'écrit pas une police de 0,42 px) */ g.fillStyle = hv === f.l ? white : ink; g.globalAlpha = Math.min(1, (d - 0.2) * 2.5); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 2); g.restore(); g.globalAlpha = 1; }
  }
  // coins cliquables
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { if (sx * B.e[0] + sy * B.e[1] + sz * B.e[2] <= 0.25) continue; const q = P([sx, sy, sz]), k = 'c' + sx + sy + sz; g.beginPath(); g.arc(q[0], q[1], hv === k ? 5 : 3, 0, 7); g.fillStyle = hv === k ? acc : line; g.fill(); }
  // axes X (rouge) Y (vert) depuis le coin avant gauche bas
  const o = P([-1.35, -1.35, -1.35]), ax = [[[1, 0, 0], tok('--v-axis-x'), 'X'], [[0, 1, 0], tok('--v-axis-y'), 'Y'], [[0, 0, 1], tok('--v-axis-z'), 'Z']], fSans = tok('--v-f-sans');
  for (const [v, col, l] of ax) { const q = P([-1.35 + v[0] * 0.9, -1.35 + v[1] * 0.9, -1.35 + v[2] * 0.9]); g.beginPath(); g.moveTo(o[0], o[1]); g.lineTo(q[0], q[1]); g.strokeStyle = col; g.lineWidth = 2; g.stroke(); g.fillStyle = col; g.font = '700 9px ' + fSans; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(l, q[0] + (q[0] - o[0]) * 0.25, q[1] + (q[1] - o[1]) * 0.25); }
}
function v3AnimTo(yaw, pitch, ST = V3, req = v3Req) {
  let y0 = ST.yaw, d = yaw - y0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  // vue de dessus/dessous : garde l'orientation actuelle si on y est déjà presque
  let p0 = ST.pitch; while (p0 - pitch > Math.PI) p0 -= 2 * Math.PI; while (pitch - p0 > Math.PI) p0 += 2 * Math.PI; const t0 = performance.now(), D = 320;
  const step = () => { const k = Math.min(1, Math.max(0, (performance.now() - t0) / D)), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; ST.yaw = y0 + d * e; ST.pitch = p0 + (pitch - p0) * e; req(); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
(() => { const cv = document.getElementById('v3cube'); if (!cv) return; const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointermove', e => { const h = v3CubeHit(...pos(e)), k = h ? h.k : null; if (k !== V3.cubeHover) { V3.cubeHover = k; v3Cube(); } });
  cv.addEventListener('pointerleave', () => { V3.cubeHover = null; v3Cube(); });
  cv.addEventListener('pointerdown', e => { e.stopPropagation(); const h = v3CubeHit(...pos(e)); if (h) v3AnimTo(h.yaw, h.pitch); });
  cv.addEventListener('dblclick', e => e.stopPropagation()); cv.addEventListener('contextmenu', e => e.preventDefault()); })();
function v3Req() { if (!V3.raf) V3.raf = requestAnimationFrame(v3Frame); }
function v3Frame(ts) {
  V3.raf = 0; if ($('#v3d').hidden || (V3.gl && V3.gl.isContextLost())) return;
  if (V3.playing) {
    const dt = V3.last ? Math.min(0.1, (ts - V3.last) / 1000) : 0; V3.last = ts;
    V3.T = Math.min(V3.S3.total, V3.T + dt / 60 * (+$('#v3Speed').value || 50));
    V3.cur = simTo(V3.S3, V3.T) || V3.cur; V3.dirty = true;
    if (V3.T >= V3.S3.total) v3Play(false);
    v3Ui();
  }
  v3Render(); if (V3.playing) v3Req();
}
function v3Ui() { const S3 = V3.S3; $('#v3Pos').value = S3.total ? Math.round(V3.T / S3.total * 1000) : 1000; $('#v3Time').textContent = fmtTime(V3.T) + ' / ' + fmtTime(S3.total) + v3TpList(S3); v3CollUi(); }
/* collisions de la queue, de l'écrou de pince ou de la broche : un bandeau seulement s'il y en a (rien pour qui n'a pas rempli ces dimensions) ; l'outil devient rouge à l'endroit fautif */
function v3CollUi() { const S3 = V3.S3, el = $('#v3Coll'); if (!el || !S3) return; const cur = V3.cur, s = S3.segs[Math.min(S3.idx, S3.segs.length - 1)];
  V3.collNow = !!(cur && s && s.C && simCollAt(S3, s.C, cur.p[0], cur.p[1], cur.p[2], cur.face || 1));
  const C = S3.collAll || S3.coll || []; if (!C.length) { el.hidden = true; el.innerHTML = ''; return; }
  const K = { shank: tr('la queue de la fraise'), nut: tr('l’écrou de pince'), spindle: tr('la broche') }, by = new Map(); for (const c of C) { const k = c.tp + '|' + c.k; const o = by.get(k) || { ...c, n: 0 }; o.n++; if (c.d > o.d) o.d = c.d; by.set(k, o); }
  const F = v => LANG === 'fr' ? fr(v, 1) : (+v).toFixed(1);
  el.innerHTML = '<b>⚠ ' + escH(tr('Collision')) + '</b> ' + [...by.values()].slice(0, 4).map((o, i) => { const tp = S.tps.find(x => x.id === o.tp); return '<button type="button" data-ct="' + o.T + '">' + escH(trf('{w} touche la pièce · {p} · {n} zone(s), jusqu’à {d} mm', { w: K[o.k], p: tp ? tp.name : '', n: o.n, d: F(o.d) })) + '</button>'; }).join('') + (by.size > 4 ? ' …' : '');
  el.hidden = false; }
// sous le temps de la simulation : nom et temps de chaque parcours, le parcours en cours marqué ▸ (Préférences › Affichage)
function v3TpList(S3) { if (!S3 || !S.ui.tpLabels || !S3.segs || !S3.segs.length) return '';
  if (!S3.tpr) { const R = []; let cur = null; for (let i = 0; i < S3.segs.length; i++) { const g = S3.segs[i], t1 = S3.cum[i], t0 = i ? S3.cum[i - 1] : 0; if (!cur || cur.id !== g.tp) { cur = { id: g.tp, t0, t1 }; R.push(cur); } else cur.t1 = t1; } S3.tpr = R; }
  const dur = m => m * 60 < 59.5 ? Math.round(m * 60) + ' s' : fmtTime(m), T = V3.T;
  return '\n' + S3.tpr.map(r => { const tp = S.tps.find(t => t.id === r.id), on = T > r.t0 + 1e-9 && T < r.t1 - 1e-9, done = T >= r.t1 - 1e-9; return (on ? '▸ ' : done ? '✓ ' : '  ') + (tp ? tp.name || TYPE_LBL[tp.type] : '?') + ' · ' + dur(r.t1 - r.t0); }).join('\n'); }
function v3Play(on) { V3.playing = on; V3.last = 0; const b = $('#v3Play'); b.innerHTML = on ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5v14l12-7z"/></svg>'; b.title = tr(on ? 'Pause (Espace)' : 'Lecture (Espace)'); if (on) v3Req(); }
function v3Step(dir) { const S3 = V3.S3; if (!S3 || !S3.cum.length) return; v3Play(false); const c = S3.cum, T = V3.T, eps = 1e-7; let t;
  if (dir > 0) { let lo = 0, hi = c.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] > T + eps) hi = m; else lo = m + 1; } t = c[lo] > T + eps ? c[lo] : S3.total; }
  else { let lo = 0, hi = c.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (c[m] < T - eps) { r = m; lo = m + 1; } else hi = m - 1; } t = r >= 0 ? c[r] : 0; }
  v3Seek(t); }
function v3Seek(T) { const S3 = V3.S3; if (T < V3.T - 1e-9) { simReset(S3); } V3.T = T; V3.cur = simTo(S3, T) || V3.cur; V3.dirty = true; v3Ui(); v3Req(); }
function v3ResetView() { const S3 = V3.S3; V3.tgt = [S3.w / 2, S3.h / 2, -S3.t / 2]; V3.dist = Math.max(S3.w, S3.h) * 1.55; V3.yaw = -Math.PI / 2 + 0.35; V3.pitch = 0.75; v3Req(); }
// ---------- FICHE DE GAMME (fiche de réglage imprimable) ----------
const ENTRY_LBL = { plunge: 'Plongée droite', rampzz: 'Rampe aller-retour', ramp: 'Rampe continue', arc: 'Arc tangent', arcramp: 'Arc en rampe', helix: 'Hélice' };
const TOOLTYPE_LBL = { flat: 'Fraise droite', ball: 'Fraise hémisphérique', v: 'Fraise en V', drill: 'Foret', thread: 'Fraise à fileter' };
const fn = (v, d = 2) => LANG === 'fr' ? fr(v, d) : (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
const trf = (k, o) => tr(k).replace(/\{(\w+)\}/g, (m, x) => o[x] !== undefined ? o[x] : m);
const cap1 = x => x ? x[0].toUpperCase() + x.slice(1) : x;
const fL = (v, d) => UNIT.len === 'in' ? uNum(v, 'len', 3, true) : fn(v, d), fFd = v => uNum(v, 'feed');
const SEP = () => LANG === 'fr' ? ' : ' : ': ';
const escH = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function m4ortho(l, r, b, t, n, f) { return [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]; }
// rendu de la simulation en vue dimétrique (X et Y raccourcis de la même façon, Z différemment), sur fond blanc
function v3Snap(S3, face, W, H) {
  const gl = V3.gl, c = $('#v3c'); c.width = W; c.height = H; gl.viewport(0, 0, W, H); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.bindTexture(gl.TEXTURE_2D, V3.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, S3.nx, S3.ny, gl.RED, gl.FLOAT, S3.H); gl.bindTexture(gl.TEXTURE_2D, V3.texB); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, S3.nx, S3.ny, gl.RED, gl.FLOAT, S3.B);
  const yaw = -Math.PI / 4, pitch = 0.62, tgt = [S3.w / 2, S3.h / 2, -S3.t / 2], Dd = (S3.w + S3.h + S3.t) * 3;
  const e = [tgt[0] + Dd * Math.cos(pitch) * Math.cos(yaw), tgt[1] + Dd * Math.cos(pitch) * Math.sin(yaw), tgt[2] + Dd * Math.sin(pitch)], V = m4look(e, tgt, [0, 0, 1]);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const x of [0, S3.w]) for (const y of [0, S3.h]) for (const z of [0, -S3.t]) { const vx = V[0] * x + V[4] * y + V[8] * z + V[12], vy = V[1] * x + V[5] * y + V[9] * z + V[13], vz = V[2] * x + V[6] * y + V[10] * z + V[14]; x0 = Math.min(x0, vx); x1 = Math.max(x1, vx); y0 = Math.min(y0, vy); y1 = Math.max(y1, vy); z0 = Math.min(z0, vz); z1 = Math.max(z1, vz); }
  const m = 0.06, cxv = (x0 + x1) / 2, cyv = (y0 + y1) / 2; let hw = (x1 - x0) / 2 * (1 + m), hh = (y1 - y0) / 2 * (1 + m); if (hw / hh > W / H) hh = hw * H / W; else hw = hh * W / H;
  const mvp = m4mul(m4ortho(cxv - hw, cxv + hw, cyv - hh, cyv + hh, -z1 - 10, -z0 + 10), V), L = v3n([0.35, -0.55, 0.85]);
  gl.useProgram(V3.prog); wrapU(gl, V3.prog); const u = n => gl.getUniformLocation(V3.prog, n);
  gl.uniformMatrix4fv(u('uMVP'), false, mvp); gl.uniform2f(u('uCell'), S3.cx, S3.cy); gl.uniform2f(u('uOrg'), S3.ox || 0, S3.oy || 0); gl.uniform2i(u('uDim'), S3.nx, S3.ny); gl.uniform1f(u('uT'), S3.t);
  gl.uniform3fv(u('uL'), L); gl.uniform3fv(u('uTop'), mat3d().top); gl.uniform3fv(u('uDeep'), mat3d().deep);
  const model = face !== 2 ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : S.stock.flip === 'y' ? [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, S3.w, 0, -S3.t, 1] : [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, S3.h, -S3.t, 1];
  gl.uniformMatrix4fv(u('uModel'), false, model);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, V3.tex); gl.uniform1i(u('uH'), 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, V3.texB); gl.uniform1i(u('uB'), 1);
  gl.bindVertexArray(V3.vao); gl.uniform1f(u('uBot'), 0); gl.drawElements(gl.TRIANGLES, V3.nIdx, gl.UNSIGNED_INT, 0); gl.uniform1f(u('uBot'), 1); gl.drawElements(gl.TRIANGLES, V3.nGrid, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  return c.toDataURL('image/jpeg', 0.9);
}
function sheetSim(tps) {
  if (!tps.length || !v3Init()) return null;
  const S3 = makeSim(S.stock, tps, S.tools, S.machine.rapid, 600000); V3.S3 = S3; V3.toolMesh.clear(); v3BuildMesh(); simTo(S3, S3.total);
  let vol = 0; const a = S3.cx * S3.cy; for (let i = 0; i < S3.H.length; i++) { const h = S3.H[i], b = S3.B[i]; vol += (h <= b + 1e-6 ? S3.t : Math.min(S3.t, Math.max(0, -h) + Math.max(0, b + S3.t))) * a; }
  const r = { f1: v3Snap(S3, 1, 1100, 680), f2: v3Snap(S3, 2, 1100, 680), vol, time: S3.total }; V3.dirty = true; return r;
}
// vue 2D d'une face, telle que vue sur la machine, avec l'origine et les cotes du brut
function sheetSvg2D(face, tps) {
  const st = S.stock, [ox, oy] = originOf(st), f2 = face === 2, lay = id => S.layers.find(l => l.id === id) || {};
  const shapes = S.shapes.filter(s => { const l = lay(s.layer); return l.visible !== false && ((l.face === 2) === f2); });
  const P = q => f2 ? flipPt(q) : q, all = [[0, 0], [st.w, st.h], [ox, oy]];
  shapes.forEach(s => s.pts.forEach(q => all.push(P(q))));
  let x0 = Math.min(...all.map(q => q[0])), x1 = Math.max(...all.map(q => q[0])), y0 = Math.min(...all.map(q => q[1])), y1 = Math.max(...all.map(q => q[1]));
  const sz = Math.max(x1 - x0, y1 - y0), pad = sz * 0.1, fs = sz * 0.042, X = x => (x - x0 + pad), Y = y => (y1 - y + pad), Wv = x1 - x0 + 2 * pad, Hv = y1 - y0 + 2 * pad;
  const col = { profile: tok('--pf'), pocket: tok('--pk'), vcarve: tok('--vc'), drill: tok('--dr'), thread: tok('--th'), chamfer: tok('--ch'), moulding: tok('--ml'), flute: tok('--fl'), relief: tok('--rl') };
  const poly = (pts, closed) => pts.length ? 'M' + pts.map(q => X(q[0]).toFixed(2) + ' ' + Y(q[1]).toFixed(2)).join('L') + (closed ? 'Z' : '') : '';
  let g = '<rect x="' + X(0) + '" y="' + Y(st.h) + '" width="' + st.w + '" height="' + st.h + '" fill="' + tok('--sheet-stock') + '" stroke="' + tok('--sheet-stock-edge') + '" stroke-width="1.2" vector-effect="non-scaling-stroke"/>';
  const fb = tok('--sheet-fallback'); for (const tp of tps.filter(t => (t.face === 2) === f2)) {
    let d = '', cur = []; for (const m of tp.moves) { if (m.z < -1e-6 && m.g !== 0) { cur.push([m.x, m.y]); } else { if (cur.length > 1) d += poly(cur, false); cur = m.z < -1e-6 ? [[m.x, m.y]] : []; } }
    if (cur.length > 1) d += poly(cur, false);
    if (tp.type === 'drill') for (const m of tp.moves) if (m.z < -1e-6) d += 'M' + (X(m.x) - fs * 0.15).toFixed(2) + ' ' + Y(m.y).toFixed(2) + 'h' + (fs * 0.3).toFixed(2);
    g += '<path d="' + d + '" fill="none" stroke="' + (col[tp.type] || fb) + '" stroke-opacity=".55" stroke-width="1.1" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
  }
  const shShape = tok('--sheet-shape'); for (const s of shapes) g += '<path d="' + poly(s.pts.map(P), s.closed) + '" fill="none" stroke="' + shShape + '" stroke-width="1" vector-effect="non-scaling-stroke"/>';
  // cotes du brut
  const dy = Y(0) + pad * 0.45, dx = X(0) - pad * 0.45, ar = fs * 0.35;
  g += '<g stroke="' + tok('--sheet-muted') + '" stroke-width=".8" vector-effect="non-scaling-stroke" fill="none"><path d="M' + X(0) + ' ' + (Y(0) + pad * 0.12) + 'V' + (dy + ar) + 'M' + X(st.w) + ' ' + (Y(0) + pad * 0.12) + 'V' + (dy + ar) + 'M' + X(0) + ' ' + dy + 'H' + X(st.w) + '"/>'
    + '<path d="M' + (X(0) - pad * 0.12) + ' ' + Y(0) + 'H' + (dx - ar) + 'M' + (X(0) - pad * 0.12) + ' ' + Y(st.h) + 'H' + (dx - ar) + 'M' + dx + ' ' + Y(0) + 'V' + Y(st.h) + '"/></g>';
  g += '<text x="' + X(st.w / 2) + '" y="' + (dy - fs * 0.35) + '" font-size="' + fs + '" text-anchor="middle" fill="' + tok('--sheet-ink-2') + '">' + fn(st.w, 1) + ' mm</text>';
  g += '<text x="' + (dx - fs * 0.35) + '" y="' + Y(st.h / 2) + '" font-size="' + fs + '" text-anchor="middle" fill="' + tok('--sheet-ink-2') + '" transform="rotate(-90 ' + (dx - fs * 0.35) + ' ' + Y(st.h / 2) + ')">' + fn(st.h, 1) + ' mm</text>';
  // origine
  const L0 = sz * 0.09, oxs = X(ox), oys = Y(oy);
  g += '<g stroke-width="2" vector-effect="non-scaling-stroke" stroke-linecap="round"><path d="M' + oxs + ' ' + oys + 'h' + L0 + 'm' + (-fs * 0.4) + ' ' + (-fs * 0.25) + 'l' + (fs * 0.4) + ' ' + (fs * 0.25) + 'l' + (-fs * 0.4) + ' ' + (fs * 0.25) + '" stroke="' + tok('--sheet-x') + '" fill="none" vector-effect="non-scaling-stroke"/>'
    + '<path d="M' + oxs + ' ' + oys + 'v' + (-L0) + 'm' + (-fs * 0.25) + ' ' + (fs * 0.4) + 'l' + (fs * 0.25) + ' ' + (-fs * 0.4) + 'l' + (fs * 0.25) + ' ' + (fs * 0.4) + '" stroke="' + tok('--sheet-green') + '" fill="none" vector-effect="non-scaling-stroke"/></g>'
    + '<circle cx="' + oxs + '" cy="' + oys + '" r="' + (fs * 0.32) + '" fill="' + tok('--sheet-origin') + '" stroke="' + tok('--sheet-paper') + '" stroke-width="1.5" vector-effect="non-scaling-stroke"/>'
    + '<text x="' + (oxs + L0 + fs * 0.3) + '" y="' + (oys + fs * 0.35) + '" font-size="' + (fs * 0.9) + '" fill="' + tok('--sheet-x') + '" font-weight="700">X</text><text x="' + (oxs - fs * 0.3) + '" y="' + (oys - L0 - fs * 0.4) + '" font-size="' + (fs * 0.9) + '" fill="' + tok('--sheet-green') + '" font-weight="700">Y</text>'
    + '<text x="' + (oxs + fs * 0.55) + '" y="' + (oys - fs * 0.55) + '" font-size="' + (fs * 0.85) + '" fill="' + tok('--sheet-origin') + '" font-weight="700">X0 Y0</text>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + Wv.toFixed(2) + ' ' + Hv.toFixed(2) + '" font-family="' + tok('--sheet-font-svg') + '">' + g + '</svg>';
}
function sheetData() {
  const tps = gcTps(), st = S.stock, [ox, oy] = originOf(st), oz = st.originZ === 'bottom' ? st.t : 0, rows = [], warns = [], order = [];
  let zmin = 0, ex = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }, tot = 0, cut = 0;
  tps.forEach((tp, i) => {
    const tool = S.tools.find(t => t.id === tp.toolId) || {}, p = tp.p || {}, depth = +p.depth || 0, pass = +p.pass > 0 ? +p.pass : (+tool.pass || 0);
    let zl = 0; for (const m of tp.moves) { if (m.z < zl) zl = m.z; if (m.z < -1e-6 && m.g !== 0) { ex.x0 = Math.min(ex.x0, m.x - ox); ex.x1 = Math.max(ex.x1, m.x - ox); ex.y0 = Math.min(ex.y0, m.y - oy); ex.y1 = Math.max(ex.y1, m.y - oy); } }
    zmin = Math.min(zmin, zl);
    let kind = tr(TYPE_LBL[tp.type] || tp.type);
    if (tp.type === 'profile') kind += ' ' + tr(SIDE_LBL[p.side] || '');
    if (tp.type === 'pocket') kind += ' · ' + tr(p.rest ? 'reprise' : p.strategy === 'raster' ? 'aller-retour + contour' : p.strategy === 'zigzag' ? 'aller-retour' : p.strategy === 'ringsIn' ? 'spirale ext. → int.' : 'spirale int. → ext.');
    if (tp.type === 'relief') kind += ' · ' + tr(p.rlOp === 'finish' ? 'finition' : 'ébauche') + ' · ' + tr('pas latéral') + ' ' + (p.rlStep || 0) + ' %' + (p.rlOp !== 'finish' && p.rlAllow ? ' · ' + tr('surépaisseur') + ' ' + fL(+p.rlAllow, 2) : '');
    if (tp.type === 'thread') kind += ' · ' + (p.thSide === 'out' ? tr('extérieur') : tr('intérieur')) + ' · ' + tr('pas') + ' ' + fL(+p.thPitch || 0, 2) + (p.thHand === 'L' ? ' · ' + tr('à gauche') : '');
    if (tp.type === 'drill') kind += (p.peck > 0 ? ' · ' + tr('débourrage') + ' ' + fL(+p.peck, 1) : '') + (p.helixHoles ? ' · ' + tr('hélice') : '');
    const nP = tp.type === 'vcarve' ? (pass > 0 && depth > 0 ? Math.max(1, Math.ceil(depth / pass - 1e-6)) + ' × ' + fL(Math.min(pass, depth), 2) : '—') : pass > 0 ? Math.max(1, Math.ceil(depth / pass - 1e-6)) + ' × ' + fL(Math.min(pass, depth || pass), 2) : '—';
    const tabs = tp.type === 'profile' && p.tabs ? ((tp.tabs && tp.tabs.length) || p.tabN) + ' × ' + fL(+p.tabL || 0, 1) + ' × ' + fL(+p.tabH || 0, 1) : '—';
    rows.push({ n: i + 1, name: tp.name, face: tp.face === 2 ? 2 : 1, kind, tool, depth: (+p.vstart > 0 ? fL(+p.vstart, 2) + ' + ' : '') + (tp.type === 'vcarve' ? (depth > 0 ? fL(depth, 2) : tr('auto') + ' (' + fL(-zl, 2) + ')') : fL(depth, 2)), zlow: fL(-zl, 2), nP,
      allow: (tp.type === 'profile' || tp.type === 'pocket') && (allowOf(p).surc || allowOf(p).fin) ? [allowOf(p).surc ? fL(allowOf(p).surc, 2) : '', allowOf(p).fin ? 'A ' + fL(allowOf(p).fin, 2) : ''].filter(Boolean).join(' · ') : '—', entry: (tp.type === 'profile' || tp.type === 'pocket') ? tr(ENTRY_LBL[tool.noCenter && (p.entry || 'plunge') === 'plunge' ? 'rampzz' : p.entry] || '—') : tp.type === 'relief' && p.rlOp !== 'finish' ? tr(ENTRY_LBL[p.rlEntry] || 'Plongée droite') : tr('Plongée droite'), tabs,
      time: tp.stats ? tp.stats.min : 0, cut: tp.stats ? tp.stats.cut : 0 });
    if (tp.stats) { tot += tp.stats.min; cut += tp.stats.cut; }
    if (!order.length || order[order.length - 1].tool.id !== tool.id || order[order.length - 1].face !== (tp.face === 2 ? 2 : 1)) order.push({ tool, face: tp.face === 2 ? 2 : 1, names: [tp.name] }); else order[order.length - 1].names.push(tp.name);
    if (-zl > st.t + 1e-6) warns.push(trf('« {n} » traverse le brut de {d} mm : l’outil entamera la table. Posez une planche martyr.', { n: tp.name, d: fn(-zl - st.t, 2) }));
    if (tp.type === 'profile' && p.side !== 'on' && -zl >= st.t - 1e-6 && !p.tabs) warns.push(trf('« {n} » détoure sans ponts d’attache : la pièce peut bouger en fin de coupe. Ajoutez des ponts ou bridez la pièce.', { n: tp.name }));
    if (pass > (+tool.dia || 0) * 1.5 && tp.type !== 'vcarve' && tp.type !== 'drill' && tp.type !== 'thread' && tp.type !== 'chamfer' && !(tp.type === 'relief' && p.rlOp === 'finish')) warns.push(trf('« {n} » : risque de casser la fraise, la profondeur de passe ({d} mm) dépasse 1,5 fois son diamètre. Réduisez la profondeur de passe.', { n: tp.name, d: fn(pass, 2) }));
  });
  if (isFinite(ex.x0) && (ex.x0 < -ox - 1e-3 || ex.y0 < -oy - 1e-3 || ex.x1 > st.w - ox + 1e-3 || ex.y1 > st.h - oy + 1e-3)) warns.push(tr('Une partie de l’usinage sort du brut : l’outil peut toucher les brides. Vérifiez les dimensions et le bridage.'));
  const hidden = S.tps.filter(t => !t.visible).length, errs = S.tps.filter(t => t.visible && t.err).length;
  if (hidden) warns.push(trf('{n} parcours masqué(s), non inclus dans le G-code.', { n: hidden }));
  if (errs) warns.push(trf('{n} parcours en erreur, non inclus dans le G-code : ouvrez-les dans l’onglet Parcours pour voir la cause.', { n: errs }));
  const changes = order.length;
  return { tps, rows, warns, order, zmin, ex, tot, cut, changes, oz };
}
function sheetHTML(meta) {
  const st = S.stock, D = sheetData(), T = tr, sim = sheetSim(D.tps), M = S.machine, date = new Date().toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
  const has2 = D.tps.some(t => t.face === 2) || S.layers.some(l => l.face === 2), postL = T(postOf(M).label);
  const kv = (k, v) => '<tr><th>' + T(k) + '</th><td>' + v + '</td></tr>';
  const ext = isFinite(D.ex.x0) ? 'X ' + fL(D.ex.x0, 1) + ' → ' + fL(D.ex.x1, 1) + ' · Y ' + fL(D.ex.y0, 1) + ' → ' + fL(D.ex.y1, 1) : '—';
  const fig = (src, cap) => '<figure><div class="img">' + src + '</div><figcaption>' + T(cap) + '</figcaption></figure>';
  const zTxt = st.originZ === 'bottom' ? T('Table (dessous)') : T('Dessus du brut');
  let h = '<!doctype html><html lang="' + LANG + '"><head><meta charset="utf-8"><title>' + escH(T('Fiche de gamme') + ' — ' + (meta.name || 'COPO')) + '</title><style>'
    + '@font-face{font-family:"COPO Sans";font-weight:200 900;src:local("Source Sans 3"),url("lib/fonts/SourceSans3.ttf") format("truetype")}@font-face{font-family:"COPO Sans";font-style:italic;font-weight:200 900;src:local("Source Sans 3 Italic"),url("lib/fonts/SourceSans3-Italic.ttf") format("truetype")}'
    + '@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:10pt/1.4 ' + tok('--sheet-font') + ';color:' + tok('--sheet-ink') + ';margin:0;padding:18px;background:' + tok('--sheet-paper') + '}'
    + 'header{display:flex;align-items:flex-start;gap:14px;border-bottom:2px solid ' + tok('--sheet-ink') + ';padding-bottom:8px;margin-bottom:12px}header svg{width:34px;height:34px;flex:none}header h1{font-size:17pt;margin:0;line-height:1.1}header .sub{color:' + tok('--sheet-muted') + '}header .meta{margin-left:auto;text-align:right;font-size:9pt;color:' + tok('--sheet-ink-2') + '}'
    + 'h2{font-size:11.5pt;margin:16px 0 6px;padding-bottom:3px;border-bottom:1px solid ' + tok('--sheet-rule') + ';break-after:avoid}'
    + '.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}table{border-collapse:collapse;width:100%}'
    + '.kv th{text-align:left;font-weight:600;color:' + tok('--sheet-th') + ';padding:3px 8px 3px 0;width:44%;vertical-align:top}.kv td{padding:3px 0;font-variant-numeric:tabular-nums}'
    + '.tb{font-size:8.4pt}.tb td:nth-child(2),.tb td:nth-child(5){min-width:22mm}.tb td:nth-child(4){min-width:20mm}.tb th{background:' + tok('--sheet-th-bg') + ';text-align:left;padding:4px 5px;border:1px solid ' + tok('--sheet-th-line') + ';font-weight:600}.tb td{padding:4px 5px;border:1px solid ' + tok('--sheet-td-line') + ';vertical-align:top;font-variant-numeric:tabular-nums}.tb td.n{text-align:right;white-space:nowrap}'
    + 'figure{margin:0;break-inside:avoid}figure .img{border:1px solid ' + tok('--sheet-box') + ';border-radius:4px;padding:4px;background:' + tok('--sheet-paper') + '}figure img,figure svg{display:block;width:100%;height:auto}figcaption{font-size:8.5pt;color:' + tok('--sheet-muted') + ';margin-top:3px}'
    + '.warn{border-left:3px solid ' + tok('--sheet-warn') + ';background:' + tok('--sheet-warn-bg') + ';padding:6px 10px;margin:4px 0;break-inside:avoid}.ok{color:' + tok('--sheet-green') + '}'
    + '.chk{list-style:none;padding:0;margin:0;columns:2;column-gap:20px}.chk li{padding:3px 0 3px 22px;position:relative;break-inside:avoid}.chk li::before{content:"";position:absolute;left:0;top:5px;width:12px;height:12px;border:1.5px solid ' + tok('--sheet-ink-2') + ';border-radius:2px}'
    + '.sign{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;margin-top:10px}.sign div{border-top:1px solid ' + tok('--sheet-ink-2') + ';padding-top:3px;font-size:8.5pt;color:' + tok('--sheet-muted') + ';height:34px}'
    + '.notes{border:1px solid ' + tok('--sheet-box') + ';border-radius:4px;padding:8px;min-height:50px;white-space:pre-wrap;break-inside:avoid}.leg span{display:inline-block;width:14px;height:3px;vertical-align:middle;margin:0 4px 0 10px}'
    + '.pb{break-before:page}footer{margin-top:14px;font-size:8pt;color:' + tok('--sheet-foot') + ';border-top:1px solid ' + tok('--sheet-foot-line') + ';padding-top:5px}'
    + '@media print{body{padding:0}}</style></head><body>';
  h += '<header><svg viewBox="0 0 32 32" fill="none" stroke="' + tok('--sheet-logo') + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 24h12"/><path d="M15 24c4.5 0 8-2.4 8.8-6 .8-3.7-1.6-7-5.2-7-3 0-5.2 2.4-4.8 5.1.3 2.3 2.5 3.6 4.5 2.8 1.7-.7 2.3-2.6 1.4-4"/><path d="M24 24h5"/></svg>'
    + '<div><h1>' + escH(meta.name || T('Projet COPO')) + '</h1><div class="sub">' + T('Fiche de gamme') + ' · ' + T('Usinage CNC') + '</div></div>'
    + '<div class="meta">' + escH(date) + '<br>' + T('Programme') + SEP() + escH(gcName()) + '<br>' + T('Post-processeur') + SEP() + escH(postL) + '</div></header>';
  h += '<div class="grid2"><div><h2>' + T('Brut et origine') + '</h2><table class="kv">'
    + kv('Matière', escH(meta.material || '—'))
    + kv('Dimensions', fn(st.w, 1) + ' × ' + fn(st.h, 1) + ' × ' + fn(st.t, 1) + ' mm')
    + kv('Origine X0 Y0', escH(cap1(T(originLabel(st)))))
    + kv('Zéro Z', zTxt)
    + (has2 ? kv('Retournement (face 2)', T(st.flip === 'y' ? 'Autour de l\'axe Y (gauche ↔ droite)' : 'Autour de l\'axe X (haut ↔ bas)')) : '')
    + kv('Z de sécurité', fn(M.safeZ, 1) + ' mm') + '</table></div>'
    + '<div><h2>' + T('Résumé') + '</h2><table class="kv">'
    + kv('Temps estimé', fmtTime(D.tot)) + kv('Parcours', String(D.rows.length)) + kv('Montages d’outil', String(D.changes))
    + kv('Profondeur maximale', fn(-D.zmin, 2) + ' mm' + (-D.zmin > st.t + 1e-6 ? ' <b style="color:' + tok('--sheet-err') + '">(' + T('traverse le brut') + ')</b>' : ''))
    + kv('Emprise usinée (depuis l’origine)', ext)
    + kv('Longueur de coupe', (UNIT.len === 'in' ? fn(D.cut / 304.8, 1) + ' ft' : fn(D.cut / 1000, 2) + ' m'))
    + (sim ? kv('Volume enlevé (simulation)', (UNIT.len === 'in' ? fn(sim.vol / 16387.064, 1) + ' in³' : fn(sim.vol / 1000, 1) + ' cm³')) : '') + '</table></div></div>';
  h += '<h2>' + T('Vues de la pièce') + '</h2><div class="grid2">' + fig(sheetSvg2D(1, D.tps), 'Face 1 (dessus) · dessin, parcours et origine') + (has2 ? fig(sheetSvg2D(2, D.tps), 'Face 2 (dessous) · pièce retournée, telle que sur la machine') : (sim ? fig('<img src="' + sim.f1 + '" alt="">', 'Face 1 · vue dimétrique de la simulation') : '')) + '</div>';
  h += '<p class="leg" style="font-size:8.5pt;color:' + tok('--sheet-muted') + ';margin:4px 0 0">' + T('Parcours') + ' :<span style="background:' + tok('--pf') + '"></span>' + T('Profil') + '<span style="background:' + tok('--pk') + '"></span>' + T('Poche') + '<span style="background:' + tok('--vc') + '"></span>V-carving<span style="background:' + tok('--dr') + '"></span>' + T('Perçage') + (S.tps.some(t => t.type === 'thread') ? '<span style="background:' + tok('--th') + '"></span>' + T('Filetage') : '') + '</p>';
  if (sim) h += '<div class="grid2" style="margin-top:10px">' + (has2 ? fig('<img src="' + sim.f1 + '" alt="">', 'Face 1 · vue dimétrique de la simulation') : '') + fig('<img src="' + sim.f2 + '" alt="">', 'Face 2 · vue dimétrique de la simulation (pièce retournée)') + '</div>';
  h += '<h2 class="pb">' + T('Ordre de montage des outils') + '</h2><table class="tb"><thead><tr><th>#</th><th>' + T('Outil') + '</th><th>T</th><th>' + T('Type') + '</th><th>Ø mm</th><th>' + T('Broche tr/min') + '</th><th>' + T('Avance mm/min') + '</th><th>' + T('Plongée mm/min') + '</th><th>' + T('Parcours') + '</th></tr></thead><tbody>';
  D.order.forEach((o, i) => { const t = o.tool; h += '<tr><td class="n">' + (i + 1) + '</td><td><b>' + escH(t.name) + '</b>' + (o.face === 2 ? ' <i>(F2)</i>' : '') + '</td><td class="n">' + (t.num || '—') + '</td><td>' + T(TOOLTYPE_LBL[t.type] || '') + (t.type === 'v' ? ' ' + (t.angle || 90) + '°' : '') + '</td><td class="n">' + fL(+t.dia || 0, 2) + '</td><td class="n">' + Math.round(t.rpm || 0) + '</td><td class="n">' + fFd(t.feed || 0) + '</td><td class="n">' + fFd(t.plunge || 0) + '</td><td>' + o.names.map(escH).join(', ') + '</td></tr>'; });
  h += '</tbody></table>';
  h += '<h2>' + T('Parcours d’outils') + '</h2><table class="tb"><thead><tr><th>#</th><th>' + T('Parcours') + '</th><th>F</th><th>' + T('Opération') + '</th><th>' + T('Outil') + '</th><th>' + T('Prof. mm') + '</th><th>' + T('Passes') + '</th><th>' + T('Surép.') + '</th><th>' + T('Entrée') + '</th><th>' + T('Ponts') + '</th><th>' + T('Avance / plongée') + '</th><th>' + T('Temps') + '</th></tr></thead><tbody>';
  for (const r of D.rows) h += '<tr><td class="n">' + r.n + '</td><td><b>' + escH(r.name) + '</b></td><td class="n">' + r.face + '</td><td>' + escH(r.kind) + '</td><td>' + escH(r.tool.name || '?') + ' <small>(T' + (r.tool.num || '—') + ')</small></td><td class="n">' + r.depth + '</td><td class="n">' + r.nP + '</td><td class="n">' + r.allow + '</td><td>' + escH(r.entry) + '</td><td class="n">' + r.tabs + '</td><td class="n">' + fFd(r.tool.feed || 0) + ' / ' + fFd(r.tool.plunge || 0) + '</td><td class="n">' + fmtTime(r.time) + '</td></tr>';
  h += '<tr><td colspan="11" style="text-align:right;font-weight:600">' + T('Total') + '</td><td class="n"><b>' + fmtTime(D.tot) + '</b></td></tr></tbody></table>';
  h += '<p style="font-size:8.5pt;color:' + tok('--sheet-muted') + ';margin:4px 0">' + T('Passes : nombre × profondeur de passe (mm). Ponts : nombre × longueur × épaisseur (mm). Temps estimé avec les rapides à ') + Math.round(M.rapid) + ' mm/min.</p>';
  h += '<h2>' + T('Points de vigilance') + '</h2>' + (D.warns.length ? D.warns.map(w => '<div class="warn">' + escH(w) + '</div>').join('') : '<p class="ok">' + T('Aucun point particulier détecté.') + '</p>');
  const ck = [T('Brut fixé, brides et vis hors des parcours'), T('Planche martyr en place si l’usinage traverse'), ...[...new Map(D.order.map(o => [o.tool.id, o.tool])).values()].map(t => T('Outil monté et serré') + SEP() + t.name), T('Zéro X Y pris au point') + SEP() + T(originLabel(st)), T('Zéro Z pris sur') + SEP() + zTxt.toLowerCase(), T('Aspiration en marche'), T('Passage à vide effectué, outil au-dessus du brut'), T('Lunettes et protection auditive')];
  if (has2) ck.splice(5, 0, T('Repères ou pions de centrage pour le retournement'));
  h += '<h2>' + T('Avant de lancer') + '</h2><ul class="chk">' + ck.map(c => '<li>' + escH(c) + '</li>').join('') + '</ul>';
  h += '<h2>' + T('Remarques') + '</h2><div class="notes">' + escH(meta.notes || '') + '</div>';
  h += '<div class="sign"><div>' + T('Préparé par') + '</div><div>' + T('Usiné par / date') + '</div><div>' + T('Contrôle') + '</div></div>';
  h += '<footer>COPO ' + COPO_VERSION + ' · ' + T('Fiche générée le') + ' ' + escH(date) + ' · ' + T('Vérifiez toujours le G-code par un passage à vide avant d\'usiner.') + '</footer></body></html>';
  const bi = h.indexOf('<body>'), fx = t => { if (uOn()) t = uConv(t); return LANG !== 'fr' ? t.replace(/(\d),(\d)/g, '$1.$2') : t; }; return uOn() || LANG !== 'fr' ? h.slice(0, bi) + h.slice(bi).replace(/>([^<]+)</g, (x, t) => '>' + fx(t) + '<') : h; // unités et, en anglais, point décimal (texte seulement, jamais les attributs ni le dessin)
}
function sheetOpen() {
  if (!gcTps().length) { toast('Aucun parcours à mettre dans la fiche : calculez d’abord un parcours.'); return; }
  S.meta = S.meta || {}; $('#shName').value = S.meta.name || ''; $('#shMat').value = S.meta.material || ''; $('#shNotes').value = S.meta.notes || '';
  $('#shPrint').hidden = !!window.claude; $('#sheet').hidden = false; closeMenus(); setTimeout(sheetRefresh, 30);
}
function sheetRefresh() {
  S.meta = { name: $('#shName').value.trim(), material: $('#shMat').value.trim(), notes: $('#shNotes').value }; autosave();
  const t0 = performance.now(); let html; try { html = sheetHTML(S.meta); } catch (e) { console.error(e); toast('La fiche n’a pas pu être créée.'); return; }
  sheetLast = html; $('#shFrame').srcdoc = html; $('#shInfo').textContent = ''; $('#shFrame').title = tr('Aperçu de la fiche de gamme') + ' (' + Math.round(performance.now() - t0) + ' ms)';
}
let sheetLast = '';
// ---------- fiche de gamme en PDF (A4, sans boîte d'impression) ----------
function loadScript(src) { return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); }); }
async function jsPdfLib() {
  if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
  try { await loadScript('lib/jspdf.umd.min.js'); } catch (e) { }
  return window.jspdf && window.jspdf.jsPDF;
}
async function sheetPdf() {
  if (!gcTps().length) { toast(tr('Aucun parcours à mettre dans la fiche : calculez d’abord un parcours.')); return; }
  closeMenus && closeMenus();
  if (!$('#sheet').hidden) S.meta = { name: $('#shName').value.trim(), material: $('#shMat').value.trim(), notes: $('#shNotes').value };
  toast(tr('Création du PDF…'));
  const JsPDF = await jsPdfLib(); if (!JsPDF) { toast(tr('Bibliothèque PDF introuvable : placez lib/jspdf.umd.min.js à côté de COPO ou connectez-vous à Internet.')); return; }
  let html; try { html = sheetHTML(S.meta || {}); } catch (e) { console.error(e); toast(tr('La fiche n’a pas pu être créée.')); return; }
  const MW = 186, MH = 273, MX = 12, MY = 12, scale = 2.4; let PX = 704, pageH = PX * MH / MW;
  const fr0 = document.createElement('iframe'); fr0.setAttribute('aria-hidden', 'true'); fr0.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + PX + 'px;height:1200px;border:0;visibility:hidden';
  document.body.appendChild(fr0);
  try {
    await new Promise(res => { fr0.onload = res; fr0.srcdoc = html.replace('</head>', '<style>@page{margin:0}html,body{margin:0!important;padding:0!important;background:' + tok('--sheet-paper') + '!important}body,body *{font-family:' + tok('--sheet-font-pdf') + '!important}.mono,code,kbd{font-family:' + tok('--sheet-mono-pdf') + '!important}</style></head>'); });
    const doc = fr0.contentDocument; await Promise.all([...doc.images].map(im => im.decode ? im.decode().catch(() => { }) : null)); if (doc.fonts && doc.fonts.ready) await doc.fonts.ready;
    // contenu plus large que la page (grand tableau) : on le met à l'échelle comme le ferait l'impression
    const wide = Math.ceil(doc.documentElement.scrollWidth); if (wide > PX) { PX = wide; pageH = PX * MH / MW; fr0.style.width = PX + 'px'; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }
    const total = Math.ceil(doc.documentElement.scrollHeight); fr0.style.height = total + 'px';
    // coupures possibles : entre les blocs, jamais au milieu d'une ligne de tableau, d'un titre, d'une image ou d'un bloc « insécable »
    const atoms = [], forced = []; const top = el => el.getBoundingClientRect().top + doc.defaultView.scrollY, bot = el => el.getBoundingClientRect().bottom + doc.defaultView.scrollY;
    doc.querySelectorAll('body *').forEach(el => { const cs = doc.defaultView.getComputedStyle(el); if (cs.display === 'none') return; if (cs.breakBefore === 'page' || cs.pageBreakBefore === 'always') forced.push(top(el)); if (/^(TR|IMG|SVG|CANVAS|H1|H2|H3|H4|P|LI|FIGURE|CAPTION|THEAD)$/i.test(el.tagName) || cs.breakInside === 'avoid' || cs.pageBreakInside === 'avoid') { const a = top(el), b = bot(el); if (b - a > 1) atoms.push([a, b]); } if (cs.breakAfter === 'avoid' && el.nextElementSibling) { const nx = el.nextElementSibling, nb = Math.min(bot(nx), top(nx) + 120); atoms.push([top(el), nb]); } });
    const okCut = y => !atoms.some(([a, b]) => a < y - 0.5 && b > y + 0.5 && b - a < pageH);
    const cuts = [0]; let y0 = 0; forced.sort((a, b) => a - b);
    while (y0 < total - 2) {
      const f = forced.find(v => v > y0 + 20 && v <= y0 + pageH); if (f !== undefined) { cuts.push(f); y0 = f; continue; }
      let y = Math.min(total, y0 + pageH); if (y < total) { let c = y; while (c > y0 + pageH * 0.4 && !okCut(c)) c -= 2; y = c > y0 + pageH * 0.4 ? c : y; }
      cuts.push(y); y0 = y;
    }
    // rendu de la page entière dans une image SVG (foreignObject), puis découpe
    const xml = new XMLSerializer().serializeToString(doc.documentElement);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + PX + '" height="' + total + '"><foreignObject x="0" y="0" width="100%" height="100%">' + xml + '</foreignObject></svg>';
    const img = new Image(); img.decoding = 'sync'; await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
    const pdf = new JsPDF({ unit: 'mm', format: 'a4', compress: true });
    const paper = tok('--sheet-paper'); for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1], h = b - a; if (h < 1) continue;
      const c = document.createElement('canvas'); c.width = Math.round(PX * scale); c.height = Math.round(h * scale); const g = c.getContext('2d');
      g.fillStyle = paper; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, a, PX, h, 0, 0, c.width, c.height);
      if (i) pdf.addPage('a4');
      pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', MX, MY, MW, h * MW / PX);
    }
    pdf.setProperties({ title: tr('Fiche de gamme') + ' — ' + ((S.meta && S.meta.name) || 'COPO'), creator: 'COPO ' + COPO_VERSION });
    const b = projBase();
    await saveFile((b ? b + '-fiche' : 'fiche-copo') + '.pdf', pdf.output('arraybuffer'), tr('Fiche de gamme'));
  } catch (e) { console.error(e); toast(tr('Le PDF n’a pas pu être créé.') + ' ' + tr('Utilisez « Imprimer » puis « Enregistrer au format PDF ».')); }
  finally { fr0.remove(); }
}
$('#shPdf').onclick = () => tpEnsure(sheetPdf, tr('la fiche de gamme'));
/* ---------- 1.725 (issue 122) : simulation volumique d'un projet rotatif ----------
   La grille de hauteurs (un rayon par angle) ne peut pas garder un surplomb : une fraise passée sous le bras d'une statuette (faces indexées) effaçait le bras.
   Ici la pièce est une grille de cubes (voxels) dans son propre repère (u le long de l'axe, p, q en travers) : chaque passe retire le volume balayé par la fraise,
   tenue verticale sur la face (faces indexées) ou dirigée vers l'axe (tour complet, parcours enroulés). Surface extraite par « surface nets », lissée. */
const vxIdx = tp => tp.type === 'relief' && tp.p && tp.p.rlAround && tp.p.rlIdx && tp.moves && tp.moves.some(m => m.a !== undefined);
function vxWant(tps) { return !!(wrapInfo() && tps.some(vxIdx)); }
function vxBuild(tps, q) {
  const st = S.stock, W = wrapInfo(), alongX = !W.ax, Rs = W.R, Lax = alongX ? st.w : st.h, target = [1e7, 2.2e7, 4e7][Math.max(0, Math.min(2, (q || 1) - 1))];
  const c = Math.max(0.15, Math.cbrt(Lax * (2 * Rs + 2) * (2 * Rs + 2) / target)), N0 = Math.ceil(Lax / c) + 1, N1 = Math.ceil((2 * Rs + 2 * c) / c) + 1, N2 = N1, o1 = -(Rs + c), N12 = N1 * N2;
  const G = new Uint8Array(N0 * N12); { const sl = new Uint8Array(N12); for (let j = 0; j < N1; j++) for (let k = 0; k < N2; k++) { const p = o1 + j * c, qq = o1 + k * c; if (p * p + qq * qq <= Rs * Rs) sl[j * N2 + k] = 1; } for (let i = 0; i < N0; i++) G.set(sl, i * N12); }
  let nSt = 0; const lim = V3.vxLim || null; /* 1.783 : matière jusqu'à la fin d'une face indexée */
  for (const tp of tps) { if (lim && lim.done) break; const tool = S.tools.find(x => x.id === tp.toolId); if (!tool || !tp.moves || (tp.face === 2)) continue; if (tool.type === 'thread') continue;
    const R0 = Math.max(c * 0.5, tool.dia / 2), pf = toolProf(tool), NT = 48, PT = new Float32Array(NT + 1); for (let k = 0; k <= NT; k++) PT[k] = pf(R0 * k / NT);
    const Hc = Math.max(tool.dia, 3 * c, PT[NT] + c), R2 = R0 * R0;
    const stamp = (u, l, h, phi) => { const sn = Math.sin(phi), cs = Math.cos(phi), tp_ = h * sn + l * cs, tq = h * cs - l * sn; nSt++;
      /* boîte : rectangle de la fraise dans le repère de la face (latéral ±R0, hauteur 0..Hc), tourné */
      let pmin = Infinity, pmax = -Infinity, qmin = Infinity, qmax = -Infinity; for (const dl of [-R0, R0]) for (const dh of [0, Hc]) { const pp = tp_ + dh * sn + dl * cs, qq = tq + dh * cs - dl * sn; if (pp < pmin) pmin = pp; if (pp > pmax) pmax = pp; if (qq < qmin) qmin = qq; if (qq > qmax) qmax = qq; }
      const i0 = Math.max(0, Math.ceil((u - R0) / c)), i1 = Math.min(N0 - 1, Math.floor((u + R0) / c)), j0 = Math.max(0, Math.ceil((pmin - o1) / c)), j1 = Math.min(N1 - 1, Math.floor((pmax - o1) / c)), k0 = Math.max(0, Math.ceil((qmin - o1) / c)), k1 = Math.min(N2 - 1, Math.floor((qmax - o1) / c));
      for (let i = i0; i <= i1; i++) { const du = i * c - u, du2 = du * du; if (du2 > R2) continue; const bi = i * N12;
        for (let j = j0; j <= j1; j++) { const P = o1 + j * c - tp_, bj = bi + j * N2;
          for (let k = k0; k <= k1; k++) { const q_ = bj + k; if (!G[q_]) continue; const Q = o1 + k * c - tq, dl = P * cs - Q * sn, rr = du2 + dl * dl; if (rr > R2) continue; const dh = P * sn + Q * cs; if (dh < 0 || dh > Hc) continue;
            const x = Math.sqrt(rr) / R0 * NT, kk = Math.min(NT - 1, x | 0), f = x - kk; if (dh >= PT[kk] * (1 - f) + PT[kk + 1] * f - 1e-6) G[q_] = 0; } } } };
    const idx = vxIdx(tp); let mv = idx ? tp.moves : (tp.dmoves || tp.moves); let pr = null;
    if (lim && lim.tp === tp.id && idx) { let e = -1; mv.forEach((m, i) => { if (m.a != null && Math.abs(m.a - lim.a) < 1e-6) e = i; }); if (e >= 0) mv = mv.slice(0, e + 1); lim.done = true; }
    for (const m of mv) { if (m.g === 4 || typeof m.x !== 'number') { continue; }
      let u, l, h, ph; if (idx) { u = alongX ? m.x : m.y; l = alongX ? m.y : m.x; h = m.z + Rs; ph = m.a / Rs; } else { u = alongX ? m.x : m.y; const v = alongX ? m.y : m.x; l = 0; h = m.z + Rs; ph = v / Rs; }
      const cur = { u, l, h, ph, g: m.g };
      if (pr && (cur.h < Rs + 1e-6 || pr.h < Rs + 1e-6) && Math.abs(cur.ph - pr.ph) < Math.PI) { const dv = (cur.ph - pr.ph) * Math.max(cur.h, pr.h), L = Math.hypot(cur.u - pr.u, cur.l - pr.l, cur.h - pr.h, dv), n = Math.max(1, Math.ceil(L / (0.6 * c)));
        for (let s = 1; s <= n; s++) { const f = s / n; stamp(pr.u + (cur.u - pr.u) * f, pr.l + (cur.l - pr.l) * f, pr.h + (cur.h - pr.h) * f, pr.ph + (cur.ph - pr.ph) * f); }
      }
      pr = cur; } }
  return { G, N0, N1, N2, c, o1, Rs, W, alongX, nSt };
}
/* surface nets sur la grille binaire, deux tranches en mémoire ; sommets lissés (Laplace) puis placés dans la vue (même angle que la vue enroulée) */
function vxMesh(V) {
  const { G, N0, N1, N2, c, o1, W, alongX } = V, N12 = N1 * N2, at = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= N0 || j >= N1 || k >= N2) ? 0 : G[i * N12 + j * N2 + k];
  const C1 = N1 + 1, C2 = N2 + 1; let prevS = new Int32Array(C1 * C2).fill(-1), curS = new Int32Array(C1 * C2).fill(-1);
  let P = new Float32Array(1 << 18), nv = 0; const Q = []; const grow = () => { const n = new Float32Array(P.length * 2); n.set(P); P = n; };
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], OF = [[0, 0, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1], [1, 0, 0], [1, 0, 1], [1, 1, 0], [1, 1, 1]];
  for (let i = -1; i < N0; i++) { curS.fill(-1);
    for (let j = -1; j < N1; j++) for (let k = -1; k < N2; k++) { let m = 0; for (let b = 0; b < 8; b++) if (at(i + OF[b][0], j + OF[b][1], k + OF[b][2])) m |= 1 << b; if (m === 0 || m === 255) continue;
      let sx = 0, sy = 0, sz = 0, ne = 0; for (const [a, b] of E) if (((m >> a) & 1) !== ((m >> b) & 1)) { sx += (OF[a][0] + OF[b][0]) / 2; sy += (OF[a][1] + OF[b][1]) / 2; sz += (OF[a][2] + OF[b][2]) / 2; ne++; }
      if ((nv + 1) * 3 > P.length) grow(); P[nv * 3] = i + sx / ne; P[nv * 3 + 1] = j + sy / ne; P[nv * 3 + 2] = k + sz / ne; const ci = (j + 1) * C2 + (k + 1); curS[ci] = nv++;
      /* arêtes partant du coin 0 (i, j, k) selon chaque axe : un quadrilatère avec les cellules voisines */
      const v0 = m & 1; if (j >= 0 && k >= 0 && (v0 !== ((m >> 4) & 1))) { const a = curS[ci], b = curS[ci - C2], d = curS[ci - 1], e = curS[ci - C2 - 1]; if (a >= 0 && b >= 0 && d >= 0 && e >= 0) Q.push(a, b, e, d); } /* axe u : cellules (i, j-1..j, k-1..k) */
      if (i >= 0 && k >= 0 && (v0 !== ((m >> 2) & 1))) { const a = curS[ci], b = prevS[ci], d = curS[ci - 1], e = prevS[ci - 1]; if (a >= 0 && b >= 0 && d >= 0 && e >= 0) Q.push(a, b, e, d); } /* axe p */
      if (i >= 0 && j >= 0 && (v0 !== ((m >> 1) & 1))) { const a = curS[ci], b = prevS[ci], d = curS[ci - C2], e = prevS[ci - C2]; if (a >= 0 && b >= 0 && d >= 0 && e >= 0) Q.push(a, b, e, d); } /* axe q */ }
    const t = prevS; prevS = curS; curS = t; }
  if (!nv) return null;
  /* lissage : 3 passes de Laplace (voisins le long des quadrilatères) */
  const nq = Q.length / 4; for (let it = 0; it < 4; it++) { const A = new Float32Array(nv * 3), Cn = new Uint16Array(nv);
    for (let f = 0; f < nq; f++) for (let e = 0; e < 4; e++) { const a = Q[f * 4 + e], b = Q[f * 4 + (e + 1) % 4]; A[a * 3] += P[b * 3]; A[a * 3 + 1] += P[b * 3 + 1]; A[a * 3 + 2] += P[b * 3 + 2]; Cn[a]++; A[b * 3] += P[a * 3]; A[b * 3 + 1] += P[a * 3 + 1]; A[b * 3 + 2] += P[a * 3 + 2]; Cn[b]++; }
    for (let v = 0; v < nv; v++) if (Cn[v]) for (let d = 0; d < 3; d++) P[v * 3 + d] = P[v * 3 + d] * 0.4 + A[v * 3 + d] / Cn[v] * 0.6; }
  /* vers la vue : u, p, q (mm) puis rotation de -c/R comme l'enroulement */
  const be = -W.c / W.R, cb = Math.cos(be), sb = Math.sin(be), out = new Float32Array(nv * 6);
  for (let v = 0; v < nv; v++) { const u = P[v * 3] * c, p = o1 + P[v * 3 + 1] * c, q = o1 + P[v * 3 + 2] * c, p2 = p * cb + q * sb, q2 = q * cb - p * sb; if (alongX) { out[v * 6] = u; out[v * 6 + 1] = W.c + p2; } else { out[v * 6] = W.c + p2; out[v * 6 + 1] = u; } out[v * 6 + 2] = q2 - W.R; }
  const ix = new Uint32Array(nq * 6); for (let f = 0; f < nq; f++) { const a = Q[f * 4], b = Q[f * 4 + 1], d = Q[f * 4 + 2], e = Q[f * 4 + 3]; ix.set([a, b, d, a, d, e], f * 6);
    for (const [x, y, z] of [[a, b, d], [a, d, e]]) { const ux = out[y * 6] - out[x * 6], uy = out[y * 6 + 1] - out[x * 6 + 1], uz = out[y * 6 + 2] - out[x * 6 + 2], vx = out[z * 6] - out[x * 6], vy = out[z * 6 + 1] - out[x * 6 + 1], vz = out[z * 6 + 2] - out[x * 6 + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const w of [x, y, z]) { out[w * 6 + 3] += nx; out[w * 6 + 4] += ny; out[w * 6 + 5] += nz; } } }
  return { vb: out, ix, nv, nt: nq * 2 };
}
function vxUpload(M) { const gl = V3.gl; if (V3.vx) { gl.deleteVertexArray(V3.vx.vao); V3.vx = null; } if (!M) return; const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, M.vb, gl.STATIC_DRAW);
  const P = V3.tprog; let l = gl.getAttribLocation(P, 'aP'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 24, 0); l = gl.getAttribLocation(P, 'aN2'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 24, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, M.ix, gl.STATIC_DRAW); gl.bindVertexArray(null); V3.vx = { vao, n: M.ix.length }; }
/* 1.783 : simulation volumique des faces indexées : matière à la fin d'une face choisie (avant de passer à la suivante) */
function v3IdxUi(tps, vox) { const row = $('#v3IdxRow'), sel = $('#v3Idx'); if (!row) return; const opts = [];
  if (vox) for (const tp of tps) { const F = typeof idxFaces === 'function' ? idxFaces(tp) : null; if (F) F.forEach((f, i) => opts.push([tp.id + '|' + f.a, trf('« {n} » : fin de la face {i} (A = {a}°)', { n: tp.name || '', i: i + 1, a: fr(f.deg, 0) })])); }
  row.hidden = !opts.length; const cur = V3.vxLim ? V3.vxLim.tp + '|' + V3.vxLim.a : ''; sel.innerHTML = '<option value="">' + escHtml(tr('Fin de l’usinage')) + '</option>' + opts.map(([v, l]) => '<option value="' + escHtml(v) + '"' + (v === cur ? ' selected' : '') + '>' + escHtml(l) + '</option>').join('');
  sel.onchange = () => { const v = sel.value, i = v.lastIndexOf('|'); V3.vxLim = v ? { tp: v.slice(0, i), a: +v.slice(i + 1) } : null; const S3 = V3.S3; if (!S3 || !S3.vox) return; const q = +$('#v3Q').value || 1, t1 = performance.now();
    try { const V = vxBuild(tps, q), Mx = vxMesh(V); vxUpload(Mx); S3.vox = { c: V.c, n: V.N0 * V.N1 * V.N2, ms: Math.round(performance.now() - t1), tri: Mx ? Mx.nt : 0 }; V.G = null; } catch (e) { console.error(e); }
    if (V3.vxLim) V3.vxLim.done = false; $('#v3Info').textContent = (v ? sel.options[sel.selectedIndex].textContent + ' · ' : '') + trf('Simulation volumique (faces indexées) : cubes de {c} mm, {t} triangles · calcul {ms} ms', { c: fr(S3.vox.c, 2), t: S3.vox.tri, ms: S3.vox.ms }); V3.dirty = true; v3Req(); }; }
function v3Open() {
  const tps = S.tps.filter(t => t.visible && !t.err && t.moves && t.moves.length);
  if (!tps.length) { toast('Aucun parcours à simuler : calculez d’abord un parcours.'); return; }
  v3HelpSync(); $('#v3d').hidden = false; { const sv = LS.get('copo.v3show'); if (sv && ['stock', 'both', 'paths'].includes(sv)) $('#v3Show').value = sv; } $('#v3OneRow').hidden = !S.activeTp; if (!S.activeTp) $('#v3One').checked = false;
  if (!v3Init()) { $('#v3d').hidden = true; toast('L’aperçu 3D demande WebGL 2, absent de ce navigateur. Essayez Chrome, Edge ou Firefox récents.'); return; }
  closeMenus && closeMenus();
  const t0 = performance.now(), q = +$('#v3Q').value || 1;
  V3.vxLim = null; const S3 = V3.S3 = makeSim(S.stock, tps, S.tools, S.machine.rapid, [500000, 1500000, 3500000][Math.max(0, Math.min(2, q - 1))]); V3.toolMesh.clear();
  S3.vox = null; if (vxWant(tps)) { try { const t1 = performance.now(); const V = vxBuild(tps, q), Mx = vxMesh(V); vxUpload(Mx); S3.vox = { c: V.c, n: V.N0 * V.N1 * V.N2, ms: Math.round(performance.now() - t1), tri: Mx ? Mx.nt : 0 }; V.G = null; } catch (e) { console.error(e); S3.vox = null; } } else vxUpload(null); /* 1.725 (issue 122) : faces indexées : simulation volumique (surplombs gardés) */
  v3BuildMesh(); v3BuildPaths(); v3BuildThreads(); v3ResetView(); V3.T = 0; v3IdxUi(tps, !!S3.vox);
  const info = () => { const ms = Math.round(performance.now() - t0); if (S3.vox) { $('#v3Info').textContent = trf('Simulation volumique (faces indexées) : cubes de {c} mm, {t} triangles · état final de la pièce · calcul {ms} ms', { c: fr(S3.vox.c, 2), t: S3.vox.tri, ms }); return; } $('#v3Info').textContent = S3.nx + ' × ' + S3.ny + ' points · ' + fr(S3.cx, 2) + ' mm' + (S3.ox || S3.oy || S3.nx * S3.cx < S3.w - 0.01 || S3.ny * S3.cy < S3.h - 0.01 ? ' (' + tr('zone usinée') + ')' : '') + ' · calcul ' + ms + ' ms'; };
  const fin = () => { V3.busy = false; v3Busy(false); V3.cur = simTo(S3, S3.total); V3.T = S3.total; V3.dirty = true; v3Play(false); v3Ui(); v3Req(); info(); };
  /* simulation longue : calcul en tâche de fond, la fenêtre 3D reste utilisable (brut affiché en attendant) ; résultat identique au calcul direct */
  if (S3.vox) { S3.idx = S3.segs.length; S3.frac = 0; fin(); return; } /* la matière est déjà calculée en volume : pas de grille de hauteurs */
  if (!WK.off && S3.segs.length > 20000) {
    const n = S3.segs.length, A = new Float64Array(n * 6), KI = new Int32Array(n), F = new Uint8Array(n), Ks = [];
    for (let i = 0; i < n; i++) { const g = S3.segs[i], o = i * 6; A[o] = g.a[0]; A[o + 1] = g.a[1]; A[o + 2] = g.a[2]; A[o + 3] = g.b[0]; A[o + 4] = g.b[1]; A[o + 5] = g.b[2]; let k = Ks.indexOf(g.K); if (k < 0) { k = Ks.length; Ks.push(g.K); } KI[i] = k; F[i] = g.face; }
    busyOn(tr('Calcul de la simulation…'), true); V3.busy = true; v3Busy(true); V3.cur = simTo(S3, 0); V3.dirty = true; v3Play(false); v3Ui(); v3Req(); $('#v3Info').textContent = tr('Calcul de la simulation…');
    wkCall('sim', { w: S3.w, h: S3.h, t: S3.t, nx: S3.nx, ny: S3.ny, cx: S3.cx, cy: S3.cy, ox: S3.ox, oy: S3.oy, floor: S3.floor, A, KI, F, Ks: Ks.map(K => ({ di: K.di, dj: K.dj, dz: K.dz, n: K.n })) }, [A.buffer, KI.buffer, F.buffer])
      .finally(() => busyOff()).then(r => { if (V3.S3 !== S3) return; S3.H.set(r.H); S3.B.set(r.B); S3.idx = S3.segs.length; S3.frac = 0; S3.last = null; fin(); }, () => { if (V3.S3 === S3) fin(); });
    return;
  }
  fin();
}
/* pendant le calcul en tâche de fond : lecture et déplacement dans le temps désactivés */
function v3Busy(on) { for (const id of ['v3First', 'v3Prev', 'v3Play', 'v3Next', 'v3Last', 'v3Pos', 'v3Q']) { const e = $('#' + id); if (e) e.disabled = !!on; } }
function v3Close() { v3Play(false); $('#v3d').hidden = true; }
// tablette (vues 3D) : 1 doigt = tourner (gestion normale) ; 2 doigts = déplacer la vue et pincer pour zoomer ; double tape = cadrer
function touch3d(c, ST, req, fit, dmin, dmax) {
  const T = new Map(); let two = null, tap = null, used = false;
  const mid = () => { const [a, b] = [...T.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])) }; };
  c.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; T.set(e.pointerId, [e.clientX, e.clientY]);
    if (T.size === 1) { used = false; } if (T.size >= 2) { e.stopImmediatePropagation(); try { c.setPointerCapture(e.pointerId); } catch (_) {} two = mid(); used = true; } }, true);
  c.addEventListener('pointermove', e => { if (e.pointerType !== 'touch' || !T.has(e.pointerId)) return; T.set(e.pointerId, [e.clientX, e.clientY]); if (T.size < 2 || !two) return; e.stopImmediatePropagation();
    const m = mid(), dx = m.x - two.x, dy = m.y - two.y, k = ST.dist / c.clientHeight * 0.75, cy = Math.cos(ST.yaw), sy = Math.sin(ST.yaw), sp = Math.sin(ST.pitch), right = [-sy, cy, 0], up = [-cy * sp, -sy * sp, Math.cos(ST.pitch)];
    for (let i = 0; i < 3; i++) ST.tgt[i] += (-dx * right[i] + dy * up[i]) * k;
    if (ST.mvp) camZoom(ST, { clientX: m.x, clientY: m.y }, c, ST.mvp, two.d / m.d, dmin, dmax); else ST.dist = Math.max(dmin, Math.min(dmax, ST.dist * two.d / m.d));
    two = m; req(); }, true);
  const up = e => { if (e.pointerType !== 'touch' || !T.has(e.pointerId)) return; const p0 = T.get(e.pointerId); T.delete(e.pointerId);
    if (used) { e.stopImmediatePropagation(); if (T.size < 2) two = null; if (e.type === 'pointerup') c.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: 'touch', clientX: e.clientX, clientY: e.clientY })); /* la vue oublie le doigt sans le prendre pour un clic */ return; }
    if (e.type === 'pointerup' && T.size === 0) { const now = performance.now(); if (tap && now - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) { tap = null; e.stopImmediatePropagation(); fit(); return; } tap = { t: now, x: p0[0], y: p0[1] }; } };
  c.addEventListener('pointerup', up, true); c.addEventListener('pointercancel', up, true);
  c.addEventListener('pointermove', e => { if (e.pointerType === 'touch' && used && T.size === 1) e.stopImmediatePropagation(); }, true); // après un geste à deux doigts : pas de rotation avec le dernier doigt
}
function v3Events(c) {
  touch3d(c, V3, () => v3Req(), () => v3ResetView(), 5, 20000);
  let drag = null; const pts = new Map(); let pinch = null;
  c.addEventListener('contextmenu', e => e.preventDefault());
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), dist: V3.dist }; drag = null; return; } const act = nav3dAct(e), r = c.getBoundingClientRect(); drag = act ? { x: e.clientX, y: e.clientY, pan: act === 'pan', sg: Math.cos(V3.pitch) < 0 ? -1 : 1 } : null; if (act === 'rot' && V3.S3) { const S3 = V3.S3, [ox, oy] = originOf(S.stock), RT = S.stock.rotary || {}, oz = RT.on ? (RT.z0 === 'axis' ? -S3.t / 2 : 0) : S.stock.originZ === 'bottom' ? -S3.t : 0, Wr = wrapInfo(); drag.P = orbitPivot(V3, V3.mvp, c.clientWidth, c.clientHeight, e.clientX - r.left, e.clientY - r.top, { planes: !Wr, x0: 0, x1: S3.w, y0: 0, y1: S3.h, z0: -S3.t, z1: 0, org: Wr ? wrapPt([ox, oy, oz]) : [ox, oy, oz] }, null); } });
  c.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  c.addEventListener('pointermove', e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; V3.dist = Math.max(5, pinch.dist * pinch.d / Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]))); v3Req(); return; }
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (drag.pan) { const k = V3.dist / c.clientHeight * 0.75, cy = Math.cos(V3.yaw), sy_ = Math.sin(V3.yaw), sp = Math.sin(V3.pitch), right = [-sy_, cy, 0], up = [-cy * sp, -sy_ * sp, Math.cos(V3.pitch)]; for (let i = 0; i < 3; i++) V3.tgt[i] += (-dx * right[i] + dy * up[i]) * k; }
    else camOrbit(V3, -dx * 0.008 * drag.sg, dy * 0.008, drag.P);
    v3Req();
  });
  const end = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; drag = null; };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  c.addEventListener('wheel', e => { e.preventDefault(); wheel3d(V3, e, c, 5, 20000); v3Req(); }, { passive: false }); gesturePinch(c, k => { V3.dist = Math.max(5, Math.min(20000, V3.dist / k)); v3Req(); });
  c.addEventListener('dblclick', v3ResetView);
  $('#v3Play').onclick = () => { if (!V3.playing && V3.T >= V3.S3.total - 1e-9) v3Seek(0); v3Play(!V3.playing); };
  $('#v3Pos').oninput = e => { v3Play(false); v3Seek(V3.S3.total * e.target.value / 1000); };
  $('#v3First').onclick = () => { v3Play(false); v3Seek(0); }; $('#v3Last').onclick = () => { v3Play(false); v3Seek(V3.S3.total); };
  $('#v3Prev').onclick = () => v3Step(-1); $('#v3Next').onclick = () => v3Step(1);
  document.addEventListener('keydown', e => { if ($('#v3d').hidden || e.target.closest('input,select,textarea')) return; const k = e.key;
    if (k === 'ArrowRight') { e.preventDefault(); v3Step(1); } else if (k === 'ArrowLeft') { e.preventDefault(); v3Step(-1); } else if (k === 'Home') { e.preventDefault(); $('#v3First').click(); } else if (k === 'End') { e.preventDefault(); $('#v3Last').click(); } else if (k === ' ') { e.preventDefault(); $('#v3Play').click(); } }, true);
  $('#v3Q').onchange = () => { LS.set('copo.simQ', $('#v3Q').value); busyRun(tr('Calcul de la simulation…'), v3Open); }; { const q = LS.get('copo.simQ'); if (q === '1' || q === '2' || q === '3') $('#v3Q').value = q; }
  $('#v3Tool').onchange = () => v3Req();
  try { $('#v3Draw').checked = LS.get('copo.v3draw') !== '0'; } catch { $('#v3Draw').checked = true; }
  $('#v3Draw').onchange = e => { try { LS.set('copo.v3draw', e.target.checked ? '1' : '0'); } catch { } v3Req(); };
  for (const [id, key, def] of [['v3Rel', 'copo.v3rel', '0'], ['v3Only', 'copo.v3only', '0']]) { let v = def; try { v = LS.get(key) || def; } catch { } $('#' + id).checked = v === '1'; $('#' + id).onchange = e => { try { LS.set(key, e.target.checked ? '1' : '0'); } catch { } V3.dirty = true; v3Req(); }; }
  $('#v3Show').onchange = () => { try { LS.set('copo.v3show', $('#v3Show').value); } catch { } v3Req(); };
  $('#v3One').onchange = () => { v3BuildPaths(); v3Req(); };
  $('#v3Face').onchange = () => v3Req();
  $('#v3Reset').onclick = v3ResetView; { const b = $('#v3Ortho'); if (b) { b.setAttribute('aria-pressed', String(v3OrthoOn())); b.onclick = () => { const on = !v3OrthoOn(); try { LS.set('copo.v3ortho', on ? '1' : '0'); } catch { } b.setAttribute('aria-pressed', String(on)); v3Req(); }; } }
  $('#v3Close').onclick = v3Close;
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#v3d').hidden) { e.stopPropagation(); v3Close(); } }, true);
  window.addEventListener('resize', () => { if (!$('#v3d').hidden) v3Req(); });
}


// bandeau des collisions : un clic place la simulation sur la première collision de la ligne
document.getElementById('v3Coll').addEventListener('click', e => { const b = e.target.closest('[data-ct]'); if (!b) return; v3Play(false); v3Seek(Math.max(0, +b.dataset.ct)); });
