// COPO — calcul des parcours : profil, poche, V-carving, relief, filetage, perçage, ponts, arcs, imbrication
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ---------- PROFIL ----------
// dégagement des coins intérieurs : la fraise va toucher le coin vif (dogbone en diagonale, T-bone le long du côté le plus long)
// loop = trajectoire du centre (décalée de d), R = rayon de l'outil ; seuls les sommets vifs (coins que la fraise ne peut pas atteindre) sont traités
function cornerRelief(loop, d, R, mode, cnt) {
  if (!mode || mode === 'round' || loop.length < 3) return loop;
  const n = loop.length, out = [], nrm = v => { const l = Math.hypot(v[0], v[1]); return l > 1e-12 ? [v[0] / l, v[1] / l] : null; };
  for (let i = 0; i < n; i++) {
    const v = loop[i], a = loop[(i - 1 + n) % n], b = loop[(i + 1) % n], la = hyp(a, v), lb = hyp(b, v), ua = nrm([a[0] - v[0], a[1] - v[1]]), ub = nrm([b[0] - v[0], b[1] - v[1]]);
    if (!ua || !ub || la < R * 0.05 || lb < R * 0.05) { out.push(v); continue; }
    const cs = Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1])), phi = Math.acos(cs);
    if (phi > 150 * Math.PI / 180 || phi < 4 * Math.PI / 180) { out.push(v); continue; }
    const bis = nrm([ua[0] + ub[0], ua[1] + ub[1]]); if (!bis) { out.push(v); continue; }
    const dc = d / Math.sin(phi / 2), c = [v[0] - bis[0] * dc, v[1] - bis[1] * dc];
    let e;
    if (mode === 'tbone') { const u = la >= lb ? [-ua[0], -ua[1]] : [-ub[0], -ub[1]], t = -((v[0] - c[0]) * u[0] + (v[1] - c[1]) * u[1]); e = [v[0] + u[0] * t, v[1] + u[1] * t]; }
    else { const k = R / dc; e = [c[0] + (v[0] - c[0]) * k, c[1] + (v[1] - c[1]) * k]; }
    if (hyp(e, v) > 0.005) { out.push(v, e, v.slice()); if (cnt) cnt.n++; } else out.push(v);
  }
  return out;
}
/* surcote (surc, signée : toutes les passes ; négative = coupe plus loin, comme une fraise plus petite) et dernière passe séparée
   (allow = écart A ≥ 0, retiré selon finish : 'last' dernière passe, 'full' passe pleine hauteur ; 'none' = pas de passe séparée), comme Aspire.
   Anciens fichiers (une seule « surépaisseur ») : négative ou « ne pas enlever » → surcote ; positive → écart de dernière passe. */
function allowNorm(p) { if (!p || p.surc !== undefined) return p; const a = +p.allow || 0; if (a < 0 || p.finish === 'none') { p.surc = a; p.allow = 0; p.finish = 'none'; } else { p.surc = 0; if (a <= 0) p.finish = 'none'; } return p; }
function allowOf(p) { const q = allowNorm({ surc: p.surc, allow: p.allow, finish: p.finish }); return { surc: +q.surc || 0, fin: q.finish === 'none' ? 0 : Math.max(0, +q.allow || 0) }; }
/* 1.615 : chanfrein à la fraise en V. Largeur W (sur le dessus) et dégagement G de la pointe sous le bas du chanfrein.
   Profondeur de la pointe = W / tan(α/2) + G ; l'axe de la fraise passe à r(G) du bord (rayon du cône à la hauteur G), côté extérieur
   de la pièce ou dans le trou : le cône touche le bord au bas du chanfrein et coupe W sur le dessus. Calcul par le profil. */
const CH_TOOLS = ['v', 'engrave', 'taper', 'engball'];
function chamferGeom(p, tool) { const g = coneGeom(tool), W = Math.max(0, +p.chW || 0), G = Math.max(0, +p.chClr || 0), C = W / g.th, R = g.r(G); return { g, W, G, C, D: C + G, R, maxW: Math.max(0, g.R0 - R) }; }
function buildChamfer(p, tool, shapes, M) {
  if (!tool || !CH_TOOLS.includes(tool.type)) throw new Error('Choisissez une fraise en V pour le chanfrein.');
  const K = chamferGeom(p, tool); if (!(K.W > 0)) throw new Error('Indiquez la largeur du chanfrein.');
  const cl = shapes.filter(s => s.closed); if (!cl.length) throw new Error('Le chanfrein demande des vecteurs fermés.');
  const warns = []; if (K.W > K.maxW + 1e-6) warns.push(trf('Fraise trop petite pour ce chanfrein : avec ce dégagement, elle coupe au plus {m} mm de large. Prenez une fraise en V plus grosse, ou réduisez le dégagement.', { m: K.maxW.toFixed(2).replace('.', ',') }));
  if (shapes.length > cl.length) warns.push('Les vecteurs ouverts sont ignorés par ce parcours.');
  const r = buildProfile({ ...p, side: p.chSide === 'in' ? 'in' : 'out', depth: K.D, surc: K.R - tool.dia / 2, allow: 0, finish: 'none', coneW: false, tabs: false, npass: 1, zFin: false, entry: 'plunge', proj: false }, tool, cl, M);
  return { ...r, warns: warns.concat(r.warns || []), tabs: [], info: trf('chanfrein {w} mm · pointe à {d} mm', { w: K.W.toFixed(2).replace('.', ','), d: K.D.toFixed(2).replace('.', ',') }) };
}
/* 1.641 : fil du bois. Direction du fil en un point (sens sans importance) : horizontale, verticale, angle, ou ligne la plus proche d'un calque */
/* 1.643 : ordre des contours d'un profil. Toujours : un contour n'est coupé qu'après tous ceux qu'il entoure (pièce dans un trou, trou dans une pièce : issue 87).
   Parmi les contours possibles : le plus proche (optimisé), l'ordre de clic des vecteurs, de gauche à droite ou de bas en haut. Chaque contour retrouve son vecteur (le plus proche) */
function profOrder(groups, p, shapes, R, warns) {
  if (!groups.length) return [];
  const cl = shapes.filter(s => s.closed && s.pts && s.pts.length > 2), ids = Array.isArray(p.orderIds) ? p.orderIds : [], rank = s => { const i = ids.indexOf(s.id); return i >= 0 ? i : ids.length + cl.indexOf(s); };
  for (const g of groups) { const q = g.nom[0]; let bs = null, bd = Infinity; for (const s of cl) { const d = edgeDistPts(s.pts, q); if (d < bd) { bd = d; bs = s; } } g.src = bs; g.cen = centroid(g.nom); g.ar = Math.abs(area(g.nom));
    g.st = bs && bs.nodes && bs.nodes.length ? (() => { const n0 = bs.nodes[0], P = bs.pts; let k = 0, kd = Infinity; for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i][0] - n0.x, P[i][1] - n0.y); if (d < kd) { kd = d; k = i; } } const a = P[(k - 1 + P.length) % P.length], b = P[(k + 1) % P.length], t = nrm(sub(b, a)), nn = [-t[1], t[0]], q1 = [n0.x + nn[0] * R, n0.y + nn[1] * R], q2 = [n0.x - nn[0] * R, n0.y - nn[1] * R]; return hyp(q1, g.nom[nearestIdx(g.nom, q1[0], q1[1])]) < hyp(q2, g.nom[nearestIdx(g.nom, q2[0], q2[1])]) ? q1 : q2; })() : null; }
  const inside = (a, b) => a !== b && a.ar < b.ar && pip(a.nom[0], b.nom) && pip(a.cen, b.nom) === pip(a.nom[0], b.nom);
  const need = new Map(groups.map(g => [g, groups.filter(x => inside(x, g))]));
  const mode = p.cutOrder || 'opt', key = g => mode === 'lr' ? [g.cen[0], g.cen[1]] : mode === 'rl' ? [-g.cen[0], g.cen[1]] : mode === 'bt' ? [g.cen[1], g.cen[0]] : mode === 'tb' ? [-g.cen[1], g.cen[0]] : mode === 'sel' ? [g.src ? rank(g.src) : 1e9, g.extra ? 1 : 0] : null;
  const done = new Set(), out = []; let cur = [0, 0], forced = 0;
  while (out.length < groups.length) { const ok = groups.filter(g => !done.has(g) && need.get(g).every(x => done.has(x))); const C = ok.length ? ok : groups.filter(g => !done.has(g));
    let best = null;
    if (key(C[0])) { const rem = groups.filter(g => !done.has(g)), byKey = L => L.slice().sort((a, b) => { const ka = key(a), kb = key(b); const d0 = ka[0] - kb[0], d1 = ka[1] - kb[1]; return Math.abs(d0) > 0.5 ? d0 : Math.abs(d1) > 0.5 ? d1 : a.ar - b.ar; })[0];
      let want = byKey(rem); best = want; for (let it = 0; it < groups.length; it++) { const d = need.get(best).filter(x => !done.has(x)); if (!d.length) break; best = byKey(d); } /* contour voulu encore entouré de contours non coupés : on coupe d'abord ceux-là */
      if (best !== want) forced++; }
    else { let bd = Infinity; for (const g of C) { const d = hyp(g.nom[nearestIdx(g.nom, cur[0], cur[1])], cur); if (d < bd) { bd = d; best = g; } } }
    done.add(best); out.push(best); cur = best.nom[0]; }
  if (forced) warns.push(tr('Ordre de coupe ajusté : les contours intérieurs passent avant le contour qui les entoure (la pièce reste tenue).'));
  return out;
}
function edgeDistPts(P, q) { let d = Infinity; for (let i = 0; i < P.length; i++) { const e = segDist(q, P[i], P[(i + 1) % P.length]); if (e < d) d = e; } return d; }
/* lignes ouvertes : ordre au choix ; optimisé : la plus proche, et sur la ligne une ligne peut être prise à l'envers (sauf « départ du vecteur ») */
function profOpenOrder(open, p, mb, os) {
  const mode = p.cutOrder || 'opt', ids = Array.isArray(p.orderIds) ? p.orderIds : [], L = open.map(s => Object.assign(Object.create(s), { _rev: false }));
  if (mode === 'sel') return L.sort((a, b) => { const i = ids.indexOf(a.id), j = ids.indexOf(b.id); return (i < 0 ? 1e6 + open.indexOf(a) : i) - (j < 0 ? 1e6 + open.indexOf(b) : j); });
  if (['lr', 'rl', 'bt', 'tb'].includes(mode)) { const k = mode === 'lr' || mode === 'rl' ? 0 : 1, rev = mode === 'rl' || mode === 'tb', c = s => rev ? -Math.max(...s.pts.map(q => q[k])) : Math.min(...s.pts.map(q => q[k])); return L.sort((a, b) => c(a) - c(b)); } /* 1.647 : aussi de droite à gauche et de haut en bas */
  const flip0 = os === 'on' && p.startAt !== 'vec', out = []; let cur = mb.x === null ? null : [mb.x, mb.y]; const rem = L.slice();
  while (rem.length) { if (!cur) { const s = rem.shift(); out.push(s); cur = s.pts[s.pts.length - 1]; continue; } /* première ligne : dans le sens du tracé */ const flip = flip0; let bi = 0, bd = Infinity, br = false; rem.forEach((s, i) => { const a = s.pts[0], b = s.pts[s.pts.length - 1], da = hyp(a, cur), db = flip ? hyp(b, cur) : Infinity; if (da < bd) { bd = da; bi = i; br = false; } if (db < bd) { bd = db; bi = i; br = true; } });
    const s = rem.splice(bi, 1)[0]; s._rev = br; out.push(s); const P = s.pts; cur = br ? P[0] : P[P.length - 1]; }
  return out;
}
function grainCtx(p, shapes, R) {
  const base = baseLoops(shapes); if (!base.length) return null; const out = p.side !== 'in', inPart = q => pipSet(q, base) === out;
  let gAt; if (p.grain === 'layer' && Array.isArray(p.grainLines) && p.grainLines.length) { const segs = []; for (const l of p.grainLines) for (let k = 1; k < l.length; k++) { const a = l[k - 1], b = l[k], L = hyp(a, b); if (L > 1e-6) segs.push([a, b, [(b[0] - a[0]) / L, (b[1] - a[1]) / L]]); }
    gAt = q => { let bd = Infinity, g = [1, 0]; for (const [a, b, d] of segs) { const e = segDist(q, a, b); if (e < bd) { bd = e; g = d; } } return g; }; }
  else { const a = (p.grain === 'v' ? 90 : p.grain === 'a' ? +p.grainA || 0 : 0) * Math.PI / 180, g = [Math.cos(a), Math.sin(a)]; gAt = () => g; }
  return { inPart, gAt, R, ref: base.flat(), minL: 5, ov: 1.5 };
}
/* contour d'outil → portions. Normale n : du bois vers l'outil. La fraise doit avancer vers le côté où les fibres sortent du bois : (avance · fil) × (n · fil) > 0.
   Le sens change là où le contour devient parallèle ou perpendiculaire au fil. Portions de moins de 5 mm fondues avec leurs voisines ; chacune déborde de 1,5 mm sur la suivante */
function grainSplit(loop, G) {
  const P = dedupe(loop, true), n = P.length; if (n < 3) return null; const seg = [];
  let lv = 0; for (let k = 0; k < Math.min(n, 12); k++) { const i = Math.floor(k * n / Math.min(n, 12)), a = P[i], b = P[(i + 1) % n], L = hyp(a, b); if (L < 1e-9) continue; const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; lv += G.inPart([m[0] - t[1] * G.R * 1.1, m[1] + t[0] * G.R * 1.1]) ? -1 : 1; }
  const sL = lv >= 0 ? 1 : -1; /* normale vers l'outil = sL × normale gauche */
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], L = hyp(a, b); if (L < 1e-9) { seg.push({ L: 0, f: null }); continue; } const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], nn = [-t[1] * sL, t[0] * sL], g = G.gAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), w = (t[0] * g[0] + t[1] * g[1]) * (nn[0] * g[0] + nn[1] * g[1]); seg.push({ L, f: Math.abs(w) < 0.01 ? null : w > 0 }); }
  let f0 = seg.find(x => x.f !== null); if (!f0) return null; { let cur = seg[seg.findIndex(x => x.f !== null)].f; for (let k = 0; k < 2 * n; k++) { const x = seg[k % n]; if (x.f === null) x.f = cur; else cur = x.f; } }
  const runs = () => { const st = seg.findIndex((x, i) => x.f !== seg[(i - 1 + n) % n].f); if (st < 0) return null; const R = []; let i = st; do { const r = { a: i, f: seg[i].f, L: 0, k: 0 }; while (r.k === 0 || (seg[i].f === r.f && i !== st)) { r.L += seg[i].L; r.k++; i = (i + 1) % n; if (i === st) break; } R.push(r); } while (i !== st); return R; };
  let RU = runs(); for (let it = 0; RU && RU.length > 1 && it < 4 * n; it++) { const sm = RU.reduce((m, r) => r.L < m.L ? r : m, RU[0]); if (sm.L >= G.minL) break; for (let k = 0; k < sm.k; k++) seg[(sm.a + k) % n].f = !sm.f; RU = runs(); }
  if (!RU || RU.length < 2) { const fwd = seg[0].f; return [{ pts: fwd ? P.concat([P[0]]) : P.concat([P[0]]).reverse(), climb: null, whole: true }].map(q => ({ ...q, climb: grainClimb(q.pts, sL, fwd) })); }
  return RU.map(r => { const ids = []; for (let k = 0; k <= r.k; k++) ids.push((r.a + k) % n); let pts = ids.map(i => P[i]); if (!r.f) pts = pts.reverse();
    /* débord sur la portion suivante (dans le sens de marche) */ { let rest = G.ov, j = r.f ? (r.a + r.k) % n : (r.a - 0 + n) % n; const step = r.f ? 1 : -1; let last = pts[pts.length - 1]; for (let g = 0; g < n && rest > 1e-6; g++) { const nx = P[(j + step + n) % n], L = hyp(last, nx); if (L >= rest) { pts.push([last[0] + (nx[0] - last[0]) * rest / L, last[1] + (nx[1] - last[1]) * rest / L]); rest = 0; } else { pts.push(nx); rest -= L; last = nx; j = (j + step + n) % n; } } }
    return { pts, climb: grainClimb(pts, sL, r.f) }; }); }
/* avalant (broche en sens horaire) : le bois à droite de la marche */
function grainClimb(pts, sL, fwd) { return fwd ? sL > 0 : sL < 0; }
const SNUG = 0.01; // tolérance d'une forme juste à la largeur de la fraise (mm par côté)
/* 1.696 : décalage intérieur du rayon de la fraise. Là où la forme a exactement la largeur de la fraise (rainure de 6 mm, fraise de 6), le décalage s'annule et la partie disparaît (toute la forme, ou un bras d'un L sans prévenir).
   On reprend alors le décalage à SNUG près : la fraise fait l'aller-retour sur l'axe, 0,01 mm de plus par côté au plus (Aspire : environ 0,03). Sinon, décalage exact. */
function snugIn(L, R) {
  const a = offLoops(L, -R); if (R <= SNUG) return a;
  const b = offLoops(L, -(R - SNUG)); if (!b.length || !a.length) return a.length ? a : b;
  const d = cBool2(ClipperLib.ClipType.ctDifference, b, offLoops(a, SNUG * 1.5));
  return d.reduce((s, l) => s + Math.abs(area(l)), 0) > 0.01 ? b : a;
}
/* 1.722 (issue 98) : rayon qui règle le décalage d'un profil : celui du bas pour une fraise quart de rond (pilote contre la pièce) ou de forme (pointe), le rayon de la fraise sinon */
function toolOffR(tool) { if (tool.type === 'round') return Math.max(0.01, tool.dia / 2 - Math.min(tool.dia / 2, +tool.tipR || 0)); if (tool.type === 'form' && Array.isArray(tool.prof) && tool.prof.length > 1) { let z0 = Infinity, r = 0; for (const q of tool.prof) z0 = Math.min(z0, q[1]); for (const q of tool.prof) if (q[1] <= z0 + 1e-6) r = Math.max(r, q[0]); return Math.max(0.01, r); } return tool.dia / 2; }
function buildProfile(p, tool, shapes, M) {
  /* fraise conique (option) : décalage de la demi-largeur de coupe à la profondeur, et non du rayon de la queue (isolation de circuit, chanfrein) */
  const AL = allowOf(p), coneW = !!p.coneW && tool.type === 'v' && p.side !== 'on', R = Math.max(1e-3, (coneW ? coneGeom(tool).r(Math.max(0, +p.depth || 0)) : toolOffR(tool)) + (p.side === 'on' ? 0 : AL.surc)), allow = p.side === 'on' ? 0 : AL.fin, o = commonOpts(p, tool), warns = []; /* surépaisseur négative : la fraise passe plus près, comme une fraise plus petite (fraise réaffûtée) */
  if (!(+p.depth >= 0) || p.depth === '') throw new Error('Indiquez une profondeur.');
  if (!(+p.depth > 0)) p = { ...p, depth: 0.001 }; // profondeur 0 : une passe à la profondeur de départ (surfaçage, ou fraise posée sur le relief projeté)
  const levels = depthLevelsP(+p.depth, +p.pass > 0 ? +p.pass : tool.pass, p);
  const mb = new MB(M); let groups = [];
  if (p.side === 'on') {
    for (const s of shapes) if (s.closed) groups.push({ nom: s.pts, rough: s.pts, hole: false });
    o.side = 1;
  } else {
    const base = baseLoops(shapes);
    if (!base.length && !shapes.some(s => !s.closed && s.pts.length > 1)) throw new Error('Sélectionnez au moins un vecteur.');
    if (base.length) {
    const sg = p.side === 'out' ? 1 : -1;
    /* 1.696 : une forme exactement à la largeur de la fraise (rainure de 6 mm, fraise de 6) disparaît au décalage du rayon : on la reprend à 0,01 mm près (aller-retour sur l'axe, 0,01 mm de plus par côté au plus ; Aspire : 0,03) */
    const nom = sg > 0 ? offLoops(base, R) : comps(base).flatMap(c => snugIn([c.outer, ...c.holes], R)), rough = allow > 0 ? (sg > 0 ? offLoops(base, R + allow) : offLoops(nom, -allow)) : nom; // intérieur : surépaisseur prise depuis le contour de la fraise (même résultat, rainures justes comprises)
    if (!nom.length) throw new Error("L'outil est trop gros pour ce contour intérieur.");
    const rev = p.side === 'out' ? o.climb : !o.climb, fix = l => rev ? l.slice().reverse() : l;
    for (const l of nom) {
      const h = area(l) < 0, cn = centroid(l); let best = null, bd = Infinity;
      for (const r of rough) { if ((area(r) < 0) !== h) continue; const d = hyp(centroid(r), cn) + Math.abs(Math.abs(area(r)) - Math.abs(area(l))) * 1e-3; if (d < bd) { bd = d; best = r; } }
      groups.push({ nom: fix(l), rough: fix(best || l), hole: h });
    }
    if (rough.length !== nom.length) warns.push('La surépaisseur referme certains passages étroits : ils ne seront pas usinés. Réduisez la surépaisseur ou prenez une fraise plus fine.');
    /* passes côte à côte : chaque passe de plus s'éloigne du contour de (1 − recouvrement) × largeur de coupe */
    const np = Math.max(1, Math.min(20, Math.round(+p.npass || 1)));
    if (np > 1) { const stp = 2 * R * Math.max(0.05, 1 - Math.max(0, Math.min(90, p.over === '' || p.over == null ? 40 : +p.over)) / 100);
      for (let k = 1; k < np; k++) for (const l of offLoops(base, sg * (R + k * stp))) { const f = fix(l); groups.push({ nom: f, rough: f, hole: area(l) < 0, extra: 1 }); } }
    }
  }
  const crn = { n: 0 }, cmode = 'round';
  if (cmode !== 'round') for (const g of groups) { g.nom0 = g.nom; const r0 = g.rough; g.nom = cornerRelief(g.nom, R, R, cmode, crn); g.rough = r0 === g.nom0 ? g.nom : cornerRelief(r0, R + allow, R, cmode); }
  if (o.entry === 'helix' && p.side !== 'on' && groups.length) { const all = groups.flatMap(g => g.nom); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of all) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); } const box = [[x0 - 1e4, y0 - 1e4], [x1 + 1e4, y0 - 1e4], [x1 + 1e4, y1 + 1e4], [x0 - 1e4, y1 + 1e4]]; o.region = p.side === 'out' ? [box, ...groups.map(g => g.nom)] : groups.map(g => g.nom); }
  const ordered = profOrder(groups, p, shapes, R, warns); /* 1.643 (issues 79, 87) : contours intérieurs toujours avant le contour qui les entoure ; ordre au choix ; départ au point de départ du vecteur */
  const last = levels.length - 1;
  const GR = p.dir === 'grain' && p.side !== 'on' && groups.length ? grainCtx(p, shapes, R) : null, grainOut = []; let gCl = 0, gCv = 0;
  if (p.dir === 'grain' && p.side === 'on') warns.push(tr('Suivre le fil du bois : sans effet sur la ligne (le bois est coupé des deux côtés) ; sens avalant.'));
  for (const g of ordered) {
    if (GR) { /* 1.641 : suivre le fil du bois : contour découpé en portions, chacune usinée dans le sens où la fraise avance vers la sortie des fibres */
      const sets = allow > 0 ? (p.finish === 'last' ? [[g.rough, levels.slice(0, last)], [g.nom, [levels[last]]]] : p.finish === 'full' ? [[g.rough, levels], [g.nom, [levels[last]]]] : [[g.rough, levels]]) : [[g.nom, levels]];
      sets.forEach(([loop, lvs], si) => { if (!lvs.length) return; const parts = grainSplit(loop, GR); if (!parts) { lvs.forEach((z, i) => emitLoop(mb, loop, i ? lvs[i - 1] : 0, z, o, i > 0)); return; }
        const fin = si > 0, oo = fin ? { ...o, entry: (o.entry === 'arc' || o.entry === 'arcramp') ? 'arc' : 'plunge', clearZ: M.clearZ } : { ...o, clearZ: M.clearZ };
        for (const pt of orderNN(parts, q => q.pts[0], mb.x === null ? [0, 0] : [mb.x, mb.y])) { mb.up(M.clearZ); emitOpen(mb, pt.pts, lvs, oo, true, GR.ref); if (si === sets.length - 1) { grainOut.push({ pts: pt.pts, climb: pt.climb }); if (pt.climb) gCl++; else gCv++; } } });
      continue; }
    const lv = levels.map((z, i) => ({ z, zTop: i ? levels[i - 1] : 0, loop: (allow > 0 && !(p.finish === 'last' && i === last)) ? g.rough : g.nom }));
    if (allow > 0 && p.finish === 'full') lv.push({ z: levels[last], zTop: 0, loop: g.nom, fin: true });
    lv.forEach((L, i) => {
      let oo = L.fin ? { ...o, entry: (o.entry === 'arc' || o.entry === 'arcramp') ? 'arc' : 'plunge' } : o, loop = L.loop;
      if (g.st && p.startAt === 'vec') { const k = nearestIdx(loop, g.st[0], g.st[1]); loop = loop.slice(k).concat(loop.slice(0, k)); oo = { ...oo, fixStart: true }; }
      emitLoop(mb, loop, L.zTop, L.z, oo, i > 0 && !L.fin);
    });
  }
  const open = shapes.filter(s => !s.closed && s.pts.length > 1), osD = p.side === 'on' ? (p.openSide || 'on') : (p.side === 'out' ? 'right' : 'left'), os = p.side !== 'on' && p.f2 ? (osD === 'left' ? 'right' : 'left') : osD, allowO = AL.fin, lastL = levels.length - 1;
  if (p.dir === 'zz' && !open.length) warns.push(tr('Aller-retour : seulement pour les lignes ouvertes ; les contours fermés sont usinés en avalant.'));
  else if (p.dir === 'zz' && os !== 'on' && (o.entry === 'arc' || o.entry === 'arcramp')) warns.push(tr('Aller-retour : pas d’entrée en arc (la fraise ne remonte pas entre deux passes) ; entrée en rampe ou en plongée.'));
  if (open.length) {
    for (const s of profOpenOrder(open, p, mb, os)) {
      mb.up(M.clearZ);
      if (os === 'on') { emitOpen(mb, s._rev ? s.pts.slice().reverse() : s.pts, levels, o); continue; }
      const nom = sideOffset(s.pts, R, os), rough = allowO > 0 ? sideOffset(s.pts, R + allowO, os) : nom, orient = l => ((os === 'left') === o.climb) ? l : l.slice().reverse();
      if (nom.gouge) warns.push('Risque d’entaille : une ligne ouverte a une courbe plus serrée que le rayon de l’outil de ce côté. Vérifiez l’aperçu ou prenez une fraise plus fine.');
      emitOpen(mb, i => orient(allowO > 0 && !(p.finish === 'last' && i === lastL) ? rough : nom), levels, { ...o, clearZ: M.clearZ }, p.dir !== 'zz', s.pts); // 1.703 : « Aller-retour » : aller à une profondeur, retour à la suivante, sans remonter (pas d'entrée en arc)
      if (allowO > 0 && p.finish === 'full') emitOpen(mb, () => orient(nom), [levels[lastL]], { ...o, clearZ: M.clearZ, entry: o.entry === 'arc' || o.entry === 'arcramp' ? 'arc' : 'plunge' }, true, s.pts);
    }
  }
  let tabs = [];
  if (p.tabs) {
    const tH = +p.tabH || 0, tN = Math.max(1, Math.round(+p.tabN || 0));
    if (!(tH > 0) || tH >= +p.depth) warns.push('Ponts ignorés : la pièce ne sera pas tenue en fin de coupe. Donnez-leur une épaisseur entre 0 et la profondeur de coupe.');
    else { if (p.tabMode === 'manual' && Array.isArray(p.tabPts)) { const lp = groups.map(g => g.nom0 || g.nom); for (const q of p.tabPts) { const pr = projectOnLoops(lp, q); if (pr) tabs.push({ x: pr.x, y: pr.y, a: pr.a }); } } else for (const g of groups.filter(g => !g.extra)) tabs.push(...placeTabs(g.nom0 || g.nom, tN)); mb.m = applyTabs(mb.m, tabs, (Math.max(0, +p.tabL || 0) + tool.dia) / 2, -(+p.depth), tH, p.tabShape === 'tri', tool.plunge); }
  }
  mb.up(M.safeZ);
  if (GR) warns.push(trf('Suivre le fil du bois : {n} portions, {a} en avalant et {b} en opposition (flèches vertes et noires sur la vue 2D).', { n: gCl + gCv, a: gCl, b: gCv }));
  return { grain: GR ? grainOut : null, moves: zFinFeed(mb.m, levels, p, M), warns, tabs, loops: groups.map(g => g.nom0 || g.nom), info: (coneW ? trf('largeur de coupe {w} mm', { w: LANG === 'fr' ? fr(2 * R, 3) : (2 * R).toFixed(3) }) + ' · ' : '') + levels.length + ' passe' + (levels.length > 1 ? 's' : '') + (tabs.length ? ' · ' + tabs.length + ' pont' + (tabs.length > 1 ? 's' : '') : '') + (crn.n ? ' · ' + crn.n + ' ' + (cmode === 'tbone' ? 'T-bone' : 'dogbone') : '') };
}

// ---------- POCHE ----------
function ringResidual(work, raw, R) { // zones que les anneaux ne balaient pas (souvent un fil au milieu d'une bande)
  const CT = ClipperLib.ClipType; let cov = [];
  for (const r of raw) { const band = cBool2(CT.ctDifference, offLoops(r, R * 0.995), offLoops(r, -R * 0.995)); cov = cov.length ? cBool2(CT.ctUnion, cov, band) : band; }
  let res = cBool2(CT.ctDifference, offLoops(work, R * 0.99), cov); res = offLoops(offLoops(res, -0.02), 0.02);
  return res.filter(l => Math.abs(area(l)) > 0.02);
}
/* 1.689 : anneaux plus fluides (poches et dégagements en anneaux).
   1) Liaison d'un anneau au suivant : courbe tangente aux deux anneaux au lieu de deux virages à 90° (le contrôleur ne ralentit plus à chaque anneau).
   2) Coins saillants des anneaux intérieurs arrondis (la paroi, anneau extérieur, garde ses coins vifs) : rayon au plus le pas latéral, et assez petit pour que
      l'anneau voisin enlève toute la matière du coin (écart entre deux anneaux dans la diagonale du coin ≤ 0,9 × Ø). */
function ringFillet(l, rMax, st, R, inSet) {
  const n = l.length; if (n < 3 || !(rMax > 0.2)) return l;
  // côté de la matière à vider : à gauche ou à droite du sens de parcours (sondé au milieu du plus long segment)
  let bi = 0, bl = 0; for (let i = 0; i < n; i++) { const d = hyp(l[i], l[(i + 1) % n]); if (d > bl) { bl = d; bi = i; } }
  const A0 = l[bi], B0 = l[(bi + 1) % n], u0 = [(B0[0] - A0[0]) / bl, (B0[1] - A0[1]) / bl], mid = [(A0[0] + B0[0]) / 2, (A0[1] + B0[1]) / 2], e = Math.min(0.05, bl / 4);
  const left = inSet([mid[0] - u0[1] * e, mid[1] + u0[0] * e]), sg = left ? 1 : -1;
  const out = []; let changed = false;
  for (let i = 0; i < n; i++) {
    const a = l[(i - 1 + n) % n], v = l[i], b = l[(i + 1) % n], la = hyp(a, v), lb = hyp(v, b);
    if (la < 1e-6 || lb < 1e-6) { out.push(v); continue; }
    const u1 = [(v[0] - a[0]) / la, (v[1] - a[1]) / la], u2 = [(b[0] - v[0]) / lb, (b[1] - v[1]) / lb], cr = u1[0] * u2[1] - u1[1] * u2[0], dt = u1[0] * u2[0] + u1[1] * u2[1];
    const turn = Math.atan2(Math.abs(cr), dt); // angle du virage
    if (turn < 30 * Math.PI / 180 || turn > 170 * Math.PI / 180 || cr * sg <= 0) { out.push(v); continue; } // virage doux, demi-tour, ou coin rentrant : inchangé
    const sh = Math.cos(turn / 2), tg = Math.tan(turn / 2), rOK = sh < 1 - 1e-9 ? (1.8 * R - st / sh) / (1 / sh - 1) : rMax;
    const r = Math.min(rMax, rOK, 0.45 * la / tg, 0.45 * lb / tg); if (!(r > 0.2)) { out.push(v); continue; }
    const t = r * tg, T1 = [v[0] - u1[0] * t, v[1] - u1[1] * t], nv = [-u1[1] * sg, u1[0] * sg], C = [T1[0] + nv[0] * r, T1[1] + nv[1] * r];
    const a0 = Math.atan2(T1[1] - C[1], T1[0] - C[0]), k = Math.max(2, Math.ceil(turn / (8 * Math.PI / 180)));
    for (let j = 0; j <= k; j++) { const an = a0 + sg * turn * j / k; out.push([C[0] + r * Math.cos(an), C[1] + r * Math.sin(an)]); }
    changed = true;
  }
  return changed ? out : l;
}
function nearOnLoop(l, p) { let best = null; for (let i = 0, n = l.length; i < n; i++) { const A = l[i], B = l[(i + 1) % n], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy; let t = L2 ? ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const q = [A[0] + dx * t, A[1] + dy * t], d = hyp(q, p); if (!best || d < best.d) best = { i, t, q, d }; } return best; }
// liaison douce vers l'anneau l : renvoie l'anneau qui commence au point d'arrivée (null : liaison droite habituelle)
function smoothLink(mb, l, region, dia) {
  const n = l.length; if (n < 3 || mb.x === null) return null; const E = [mb.x, mb.y];
  let pv = null; for (let k = mb.m.length - 2; k >= 0 && k >= mb.m.length - 6; k--) { const m = mb.m[k]; if (m.x === undefined || Math.abs(m.z - mb.z) > 1e-9) break; if (hyp([m.x, m.y], E) > 1e-4) { pv = [m.x, m.y]; break; } }
  if (!pv) return null; const tA = nrm(sub(E, pv)), near = nearOnLoop(l, E); if (!near || near.d < 1e-3) return null;
  // point d'arrivée : un peu plus loin sur l'anneau, dans son sens de parcours (le bout sauté est usiné en fin de tour)
  const d = Math.max(2 * near.d, 0.5 * dia); let i = near.i, P = near.q, left = d, S = null, tB = null;
  for (let c = 0; c < n + 1 && !S; c++) { const B = l[(i + 1) % n], sl = hyp(P, B); if (sl >= left && sl > 1e-9) { const u = nrm(sub(B, P)); S = [P[0] + u[0] * left, P[1] + u[1] * left]; tB = u; } else { left -= sl; P = B; i = (i + 1) % n; } }
  if (!S || tA[0] * tB[0] + tA[1] * tB[1] < 0.2) return null; // sens opposés : la courbe ferait une boucle
  const h = hyp(E, S) * 0.4, P1 = [E[0] + tA[0] * h, E[1] + tA[1] * h], P2 = [S[0] - tB[0] * h, S[1] - tB[1] * h], m = Math.max(4, Math.ceil(hyp(E, S) / 0.3)), pts = [];
  for (let k = 1; k <= m; k++) { const t = k / m, a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, c = 3 * (1 - t) * t * t, e3 = t ** 3; pts.push([a * E[0] + b * P1[0] + c * P2[0] + e3 * S[0], a * E[1] + b * P1[1] + c * P2[1] + e3 * S[1]]); }
  let q0 = E; for (const q of pts) { if (!linkOK(q0, q, region, 1e9)) return null; q0 = q; }
  for (const q of pts.slice(0, -1)) mb.g1(q[0], q[1], mb.z, mb._f);
  const rot = [S]; for (let c = 1; c <= n; c++) { const v = l[(i + c) % n]; if (hyp(v, S) > 1e-6) rot.push(v); } // l'anneau, à partir du point d'arrivée
  return rot;
}
/* 1.692 : zone par zone. Quand les anneaux forment plusieurs zones séparées (coins d'une gravure en V repris par la fraise en V, poche en plusieurs morceaux),
   chaque zone est finie (tous ses anneaux) avant de passer à la plus proche. Avant : un anneau de chaque zone, puis l'anneau suivant de chaque zone…
   (Gecko : 12 anneaux × une vingtaine de coins, une remontée et une plongée à chaque fois). */
function ringGroups(rings) {
  const lv0 = rings[0] || []; if (rings.length < 2 && lv0.length < 2) return [rings];
  const pin = (q, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i], b = l[j]; if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const roots = lv0.filter(l => !lv0.some(m => m !== l && pin(l[0], m))); if (roots.length < 2) return [rings];
  const G = roots.map(() => rings.map(() => []));
  rings.forEach((R, k) => R.forEach(l => { let gi = roots.findIndex(r => r === l || pin(l[0], r)); if (gi < 0) { let bd = Infinity; roots.forEach((r, i) => { const d = hyp(nearestPt(r, l[0]), l[0]); if (d < bd) { bd = d; gi = i; } }); } G[gi][k].push(l); }));
  return G.map(g => g.filter(R => R.length));
}
function emitRings(mb, rings, zTop, z, o, region, dia, inward) {
  const G = ringGroups(rings); if (G.length < 2) return emitRings1(mb, rings, zTop, z, o, region, dia, inward);
  const left = G.slice(); while (left.length) { const P0 = mb.x === null ? [0, 0] : [mb.x, mb.y]; let bi = 0, bd = Infinity;
    left.forEach((g, i) => { for (const R of g) for (const l of R) { const d = hyp(nearestPt(l, P0), P0); if (d < bd) { bd = d; bi = i; } } });
    emitRings1(mb, left.splice(bi, 1)[0], zTop, z, o, region, dia, inward); }
}
function emitRings1(mb, rings, zTop, z, o, region, dia, inward) {
  const st = +o.ringSt || 0, R = +o.ringR || 0, smooth = o.ringSmooth !== false;
  for (let n = 0; n < rings.length; n++) { const k = inward ? n : rings.length - 1 - n; // par défaut du milieu vers le bord ; « inward » : du bord vers le milieu
    let ring = rings[k]; if (smooth && k > 0 && st > 0 && R > 0) { const set = rings[k]; ring = ring.map(l => ringFillet(l, st, st, R, q => pipSet(q, set))); }
    const ord = orderNN(ring, nearestPt, mb.x === null ? [0, 0] : [mb.x, mb.y]);
    for (const l of ord) {
      let cont = false;
      if (mb.x !== null && mb.z <= zTop + 1e-9) { const q = nearestPt(l, [mb.x, mb.y]); cont = linkOK([mb.x, mb.y], q, region, dia * 2.5); }
      if (cont && smooth && Math.abs(mb.z - z) < 1e-9) { mb._f = o.feed; const L2 = smoothLink(mb, l, o.region || region, dia); if (L2) { emitLoop(mb, L2, zTop, z, { ...o, region: o.region || region, fixStart: true }, true); continue; } }
      if (!cont && o.airPick) { /* 1.692 : commencer l'anneau dans la zone déjà vidée par le dégagement : la descente s'y fait dans le vide (voir buildVcarve) */
        let bk = -1, bd = Infinity; const P0 = mb.x === null ? [0, 0] : [mb.x, mb.y]; for (let k = 0; k < l.length; k++) if (pipSet(l[k], o.airPick)) { const d = hyp(l[k], P0); if (d < bd) { bd = d; bk = k; } }
        if (bk >= 0) { emitLoop(mb, l.slice(bk).concat(l.slice(0, bk)), zTop, z, { ...o, region: o.region || region, fixStart: true }, false); continue; }
        // sinon : descente au point le plus proche de la zone vidée (à moins de 3 mm), puis on rejoint l'anneau au fond, en ligne droite dans la zone permise
        const k0 = nearestIdx(l, P0[0], P0[1]), q = l[k0]; let best = null; for (const A of o.airPick) { const nb = nearOnLoop(A, q); if (nb && (!best || nb.d < best.d)) best = nb; }
        if (best && best.d < 8) { const u = best.d > 1e-6 ? [(best.q[0] - q[0]) / best.d, (best.q[1] - q[1]) / best.d] : [0, 0], a = [best.q[0] + u[0] * 0.05, best.q[1] + u[1] * 0.05];
          if (pipSet(a, o.airPick) && linkOK(a, q, region, 1e9)) { mb.approach(a[0], a[1], zTop, o.plunge); mb.g1(a[0], a[1], z, o.plunge); mb.g1(q[0], q[1], z, o.feed); emitLoop(mb, l.slice(k0).concat(l.slice(0, k0)), zTop, z, { ...o, region: o.region || region, fixStart: true }, true); continue; } } }
      emitLoop(mb, l, zTop, z, { ...o, region: o.region || region }, cont);
    }
  }
}
function cBool2(type, a, b) { const c = new ClipperLib.Clipper(); c.AddPaths(a.map(toCP), ClipperLib.PolyType.ptSubject, true); c.AddPaths(b.map(toCP), ClipperLib.PolyType.ptClip, true); const r = []; c.Execute(type, r, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero); return loopsOf(r); }
// lignes de balayage dans une zone (centres d'outil), à l'angle donné
function rasterSegs(region, step, angDeg) {
  const th = angDeg * Math.PI / 180, c = Math.cos(th), s = Math.sin(th), rot = q => [q[0] * c + q[1] * s, -q[0] * s + q[1] * c], un = q => [q[0] * c - q[1] * s, q[0] * s + q[1] * c];
  const L = region.map(l => l.map(rot)); let y0 = Infinity, y1 = -Infinity; for (const l of L) for (const q of l) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const n = Math.max(1, Math.ceil((y1 - y0) / step - 1e-9)), segs = [];
  for (let k = 0; k < n; k++) {
    const y = y0 + (y1 - y0) * (k + 0.5) / n, xs = [];
    for (const l of L) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 0.01) segs.push({ k, a: un([xs[i], y]), b: un([xs[i + 1], y]) });
  }
  return segs;
}
function emitRaster(mb, region, step, ang, zTop, z, o, allowed, dia) {
  const rem = rasterSegs(region, step, ang); if (!rem.length) return;
  while (rem.length) {
    const cur = mb.x === null ? rem[0].a : [mb.x, mb.y]; let bi = 0, bd = Infinity, rev = false;
    rem.forEach((g, i) => { const da = hyp(g.a, cur), db = hyp(g.b, cur); if (da < bd) { bd = da; bi = i; rev = false; } if (db < bd) { bd = db; bi = i; rev = true; } });
    const g = rem.splice(bi, 1)[0], A = rev ? g.b : g.a, B = rev ? g.a : g.b;
    if (mb.x !== null && mb.z <= z + 1e-9 && linkOK(cur, A, allowed, step * 2.2)) mb.g1(A[0], A[1], z, o.feed);
    else {
      mb.approach(A[0], A[1], zTop, o.plunge);
      const len = hyp(A, B), ent = o.entry;
      if (ent === 'helix' && helixEntry(mb, A, z, o, allowed, null)) { }
      else if ((ent === 'ramp' || ent === 'rampzz' || ent === 'helix') && len > 1) { const L = Math.min(Math.max(o.rampLen, 10), len), z0 = mb.z, E = [A[0] + (B[0] - A[0]) * L / len, A[1] + (B[1] - A[1]) * L / len]; mb.g1e(E[0], E[1], z, o.rf || o.feed); mb.g1(A[0], A[1], z, o.feed); }
      else mb.g1(A[0], A[1], z, o.plunge);
    }
    mb.g1(B[0], B[1], z, o.feed);
  }
}
/* 1.591 : ébauche adaptative — moteur « Adaptive » de FreeCAD (Kresimir Tusek, LGPL 2.1+) sur Clipper2 (Angus Johnson, licence Boost),
   compilé en WebAssembly (lib/adaptive-wasm.js, sources dans tools/adaptive). La fraise garde un engagement limité : pas de surcharge dans les coins. */
let ADP = null, ADP_P = null;
function adpInit(sync) {
  if (ADP || typeof ADP_WASM_B64 === 'undefined' || typeof WebAssembly === 'undefined') return ADP;
  let I = null; const st = () => 0, mem = () => I.exports.memory.buffer;
  const imp = { env: { now_ms: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) }, wasi_snapshot_preview1: { environ_get: st, environ_sizes_get: (a, b) => { const v = new Uint32Array(mem()); v[a >> 2] = 0; v[b >> 2] = 0; return 0; }, fd_close: st, fd_fdstat_get: st, fd_prestat_get: () => 8, fd_prestat_dir_name: st, fd_read: st, fd_seek: st,
    fd_write: (fd, iov, n, nw) => { const v = new Uint32Array(mem()); let t = 0; for (let k = 0; k < n; k++) t += v[(iov >> 2) + 2 * k + 1]; v[nw >> 2] = t; return 0; }, proc_exit: c => { throw new Error('adaptive exit ' + c); } } };
  const done = inst => { I = inst; inst.exports.__wasm_call_ctors(); ADP = inst.exports; return ADP; };
  let bytes; try { bytes = Uint8Array.from(atob(ADP_WASM_B64), c => c.charCodeAt(0)); } catch (e) { return null; }
  if (sync) { try { return done(new WebAssembly.Instance(new WebAssembly.Module(bytes), imp)); } catch (e) { } }
  if (!ADP_P) ADP_P = WebAssembly.instantiate(bytes, imp).then(r => done(r.instance)).catch(() => null);
  return ADP;
}
/* contours de la poche (îlots compris) → chemins : [{ helix:[x,y], start:[x,y], paths:[{ t, pts }] }] ; t : 0 coupe, 1 liaison dans le vidé, 2 liaison à remonter */
function adaptiveRun(loops, dia, stepF, allow, cleared) {
  const X = adpInit(true); if (!X) throw new Error('Ébauche adaptative indisponible : module non chargé.');
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const l of loops) for (const q of l) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const m = dia * 2 + 5, stock = [[[x0 - m, y0 - m], [x1 + m, y0 - m], [x1 + m, y1 + m], [x0 - m, y1 + m]]], enc = ps => [ps.length, ...ps.flatMap(p => [p.length, ...p.flatMap(q => [q[0], q[1]])])];
  const inp = [dia, Math.max(0.02, Math.min(1, stepF)), 0.25, dia * 0.8, dia * 0.05, Math.max(0, allow || 0), 1, 3, 1, 0, ...enc(stock), ...enc(loops), ...enc(cleared || [])];
  const p = X.ain(inp.length); new Float64Array(X.memory.buffer, p, inp.length).set(inp); const n = X.arun(), o = new Float64Array(X.memory.buffer, X.aout(), n).slice(); let k = 0; const out = [], nr = o[k++];
  for (let r = 0; r < nr; r++) { const R = { helix: [o[k], o[k + 1]], start: [o[k + 2], o[k + 3]], flags: o[k + 4], paths: [] }; k += 6; const np = o[k++];
    for (let i = 0; i < np; i++) { const t = o[k++], mm = o[k++], pts = []; for (let j = 0; j < mm; j++) { pts.push([o[k], o[k + 1]]); k += 2; } R.paths.push({ t, pts }); } out.push(R); }
  return out;
}
function emitAdaptive(mb, res, zTop, z, o, M) {
  for (const R of res) {
    const C = R.helix, S0 = R.start, rh = Math.max(0.05, hyp(C, S0)), a0 = Math.atan2(S0[1] - C[1], S0[0] - C[0]);
    mb.approach(S0[0], S0[1], zTop, o.plunge);
    const z0 = mb.z, drop = z0 - z, pitch = Math.max(0.05, 2 * Math.PI * rh * Math.tan(rampAng() * Math.PI / 180)), turns = Math.max(1, Math.ceil(drop / pitch)), n = turns * 36;
    if (drop > 1e-9) for (let i = 1; i <= n; i++) { const a = a0 + 2 * Math.PI * i / 36; mb.g1e(C[0] + rh * Math.cos(a), C[1] + rh * Math.sin(a), z0 - drop * i / n, o.rf || o.feed); }
    for (let i = 1; i <= 36; i++) { const a = a0 + 2 * Math.PI * i / 36; mb.g1(C[0] + rh * Math.cos(a), C[1] + rh * Math.sin(a), z, o.feed); }
    for (const P of R.paths) {
      if (!P.pts.length) continue;
      if (P.t === 0) { const A = P.pts[0]; if (mb.x !== null && hyp([mb.x, mb.y], A) > 1e-3 && mb.z > z + 1e-6) { mb.g0(A[0], A[1], mb.z); mb.g1(A[0], A[1], z, o.plunge); } for (const q of P.pts) mb.g1(q[0], q[1], z, o.feed); }
      else if (P.t === 1) { const zl = Math.min(z + 0.5, zTop + 0.5); mb.g0(mb.x, mb.y, Math.max(mb.z, zl)); for (const q of P.pts) mb.g0(q[0], q[1], Math.max(mb.z, zl)); const E = P.pts[P.pts.length - 1]; mb.g1(E[0], E[1], z, o.plunge); }
      else { const E = P.pts[P.pts.length - 1]; mb.up(mb.lift ? mb.lift(mb.x, mb.y, E[0], E[1]) : M.clearZ); mb.g0(E[0], E[1], mb.z); const zz = zTop + 0.5; if (zz < mb.z) mb.g0(E[0], E[1], zz); mb.g1(E[0], E[1], z, o.plunge); }
    }
  }
}
function buildPocket(p, tool, shapes, M) {
  const AL = allowOf(p), R = Math.max(1e-3, tool.dia / 2 + AL.surc), o = commonOpts(p, tool), warns = []; /* surépaisseur négative : parois creusées plus loin, comme avec une fraise plus petite */
  if (!(+p.depth >= 0) || p.depth === '') throw new Error('Indiquez une profondeur.');
  if (!(+p.depth > 0)) p = { ...p, depth: 0.001 }; // profondeur 0 : une passe à la profondeur de départ (surfaçage, ou fraise posée sur le relief projeté)
  const rest = !!p.rest && +p.restDia > tool.dia + 1e-6, raster = (p.strategy === 'raster' || p.strategy === 'zigzag') && !rest, contour = p.strategy !== 'zigzag', inward = p.strategy === 'ringsIn', allow = raster && !contour ? 0 : AL.fin;
  if (p.rest && !rest) warns.push('Reprise ignorée : les coins ne seront pas repris. Choisissez une fraise précédente plus grosse que celle-ci.');
  const levels = depthLevelsP(+p.depth, +p.pass > 0 ? +p.pass : tool.pass, p), last = levels.length - 1;
  const step = +p.stepPct > 0 ? stepBase(tool) * Math.max(5, Math.min(95, +p.stepPct)) / 100 : stepBase(tool) * Math.max(0.05, 1 - (+tool.over || 0) / 100); // pas latéral du parcours, sinon celui de l'outil
  const base = baseLoops(shapes); if (!base.length) throw new Error('Sélectionnez au moins une forme fermée.');
  const fix = l => o.climb ? l : l.slice().reverse();
  const ent = o.entry, oR0 = { ...o, entry: ent === 'rampzz' ? 'rampzz' : (ent === 'ramp' || ent === 'arcramp') ? 'ramp' : ent === 'helix' ? 'helix' : 'plunge' };
  const oF = { ...o, entry: (ent === 'arc' || ent === 'arcramp') ? 'arc' : 'plunge' };
  const mb = new MB(M); let nRest = 0; const crn = { n: 0 }, cmode = 'round';
  for (const cp of orderNN(comps(base), c => centroid(c.outer))) {
    const loops = [cp.outer, ...cp.holes], region = snugIn(loops, R); // 1.696 : parties exactement à la largeur de la fraise
    if (!region.length) { warns.push('Une poche plus étroite que l’outil n’est pas usinée : prenez une fraise plus fine.'); continue; }
    const oR = { ...oR0, region };
    const regionF0 = () => region.map(fix);
    let work = allow > 0 ? offLoops(loops, -(R + allow)) : region; // 1.696 : sans surépaisseur, la zone des centres est la région (rainures juste à la largeur de la fraise comprises)
    if (rest) {
      // la grosse fraise s'est arrêtée à la surépaisseur des parois : elle a balayé (contour − (Rb + surép.)) + Rb
      const Rb = +p.restDia / 2, aB = p.restAllow == null ? allow : Math.max(0, +p.restAllow || 0), opened = offLoops(offLoops(loops, -(Rb + aB)), Rb), inner = allow > 0 ? offLoops(loops, -allow) : loops;
      let left = opened.length ? cBool2(ClipperLib.ClipType.ctDifference, inner, opened) : inner;
      left = offLoops(offLoops(left, -0.03), 0.03);
      const wR = allow > 0 ? offLoops(loops, -(R + allow)) : region;
      work = left.length && wR.length ? cBool2(ClipperLib.ClipType.ctIntersection, wR, offLoops(left, R * 0.98)) : [];
      if (left.length && !work.length) warns.push('Reprise : certains coins restent trop étroits pour cette fraise et ne sont pas usinés. Ajoutez une reprise avec une fraise plus fine.');
      if (work.length) nRest += left.length;
      if (!work.length && !(allow > 0 && p.finish !== 'none')) continue; // sinon : rien à reprendre, mais la petite fraise finit les parois
    }
    if (!work.length && !rest) work = region;
    const workC = allow > 0 && work.length ? offLoops(work, -allow) : work; /* 1.683 : retrait entre passes seulement au-dessus de ce qui est vraiment vidé (centres à la surépaisseur des parois) ; avant : la zone des centres sans la surépaisseur, la fraise passait en rapide dans la surépaisseur laissée contre les parois */
    let adRes = null; if (p.strategy === 'adaptive' && !rest) { try { adRes = adaptiveRun(loops, tool.dia, (+p.stepPct > 0 ? step : stepBase(tool) * 0.2) / tool.dia, allow, null).filter(r => !(r.flags & 1) && r.paths.some(P => P.t === 0 && P.pts.length > 1)); } catch (e) { adRes = null; } if (adRes && !adRes.length) adRes = null; } // zone trop étroite pour l'hélice : anneaux classiques
    if (adRes) { const res = adRes; if (res.some(r => r.flags & 8)) warns.push('Ébauche adaptative : de la matière reste dans des zones trop étroites pour la fraise.');
      levels.forEach((z, i) => { const zTop = i ? levels[i - 1] : 0; mb.lift = workC.length ? liftIn(M, workC, zTop) : null; if (mb.x !== null && !mb.lift) mb.up(M.clearZ); emitAdaptive(mb, res, zTop, z, oR, M);
        if (allow > 0 && p.finish === 'last' && i === last) for (const l of regionF0()) { const cont = mb.x !== null && mb.z <= z + 1e-9 && linkOK([mb.x, mb.y], nearestPt(l, [mb.x, mb.y]), region, tool.dia * 2.5); emitLoop(mb, l, zTop, z, { ...oR, entry: 'plunge' }, cont); } });
      mb.lift = null; if (allow > 0 && p.finish === 'full') for (const l of regionF0()) emitLoop(mb, l, 0, levels[last], oF, false); continue; }
    const raw = []; if (!raster) for (let k = 0; k < 4000; k++) { const r = k ? offLoops(work, -k * step) : work; if (!r.length) break; raw.push(r); }
    if (raw.length) { const res = ringResidual(work, raw, R); if (res.length) raw.push(res); } // matière restée entre le dernier anneau et le milieu (bande trop large pour un seul passage)
    const rings = raw.map(r => r.map(fix));
    const CR = (l, d, c) => cornerRelief(l, d, R, cmode, c);
    if (cmode !== 'round' && rings.length) rings[0] = rings[0].map(l => CR(l, R + allow, allow > 0 ? null : crn));
    const regionF = cmode !== 'round' ? region.map(l => fix(l)).map(l => CR(l, R, allow > 0 ? crn : null)) : region.map(fix), workF = cmode !== 'round' ? work.map(fix).map(l => CR(l, R + allow, raster && !(allow > 0) ? crn : null)) : work.map(fix);
    /* 1.695 : zone par zone aussi en profondeur. Quand la poche (ou la reprise des coins) forme plusieurs zones séparées, chaque zone est finie à toutes les passes avant de passer à la plus proche.
       Avant : la 1re passe de toutes les zones, puis la 2e passe de toutes les zones… (reprise 2 mm de « matantemomo » : 300 retours dans une zone déjà commencée). */
    const GZ = !raster && levels.length > 1 ? ringGroups(rings) : [];
    if (GZ.length > 1) {
      const oRR = { ...oR, ringSt: step, ringR: R, ringSmooth: !p.ringSharp }, left = GZ.slice();
      while (left.length) { const P0 = mb.x === null ? [0, 0] : [mb.x, mb.y]; let bi = 0, bd = Infinity; left.forEach((g, k) => { for (const Rg of g) for (const l of Rg) { const d = hyp(nearestPt(l, P0), P0); if (d < bd) { bd = d; bi = k; } } });
        const g = left.splice(bi, 1)[0], wz = allow > 0 ? offLoops(g[0], -allow) : g[0]; // retrait entre passes : au-dessus de cette zone seulement
        mb.lift = null; if (mb.x !== null) mb.up(M.clearZ);
        levels.forEach((z, i) => { const zTop = i ? levels[i - 1] : 0; mb.lift = wz.length ? liftIn(M, wz, zTop) : null; if (mb.x !== null && !mb.lift) mb.up(M.clearZ); emitRings1(mb, g, zTop, z, oRR, region, tool.dia, inward); }); }
      mb.lift = null;
      if (allow > 0 && p.finish === 'last') { const z = levels[last], zTop = last ? levels[last - 1] : 0; for (const l of regionF) { const cont = mb.x !== null && mb.z <= z + 1e-9 && linkOK([mb.x, mb.y], nearestPt(l, [mb.x, mb.y]), region, tool.dia * 2.5); emitLoop(mb, l, zTop, z, { ...oR, entry: 'plunge' }, cont); } }
    } else
    levels.forEach((z, i) => {
      const zTop = i ? levels[i - 1] : 0;
      mb.lift = workC.length ? liftIn(M, workC, zTop) : null; /* entre deux passes de la même poche : retrait au-dessus du fond de la passe précédente, pas au Z de dégagement */
      if (mb.x !== null && !mb.lift) mb.up(M.clearZ);
      if (raster) {
        emitRaster(mb, work, step, +p.rasterAng || 0, zTop, z, oR, region, tool.dia);
        if (contour) for (const l of workF) { const cont = mb.x !== null && mb.z <= z + 1e-9 && linkOK([mb.x, mb.y], nearestPt(l, [mb.x, mb.y]), region, tool.dia * 2.5); emitLoop(mb, l, zTop, z, { ...oR, entry: 'plunge' }, cont); }
      } else emitRings(mb, rings, zTop, z, { ...oR, ringSt: step, ringR: R, ringSmooth: !p.ringSharp }, region, tool.dia, inward);
      if (allow > 0 && p.finish === 'last' && i === last) for (const l of regionF) { const cont = mb.x !== null && mb.z <= z + 1e-9 && linkOK([mb.x, mb.y], nearestPt(l, [mb.x, mb.y]), region, tool.dia * 2.5); emitLoop(mb, l, zTop, z, { ...oR, entry: 'plunge' }, cont); }
    });
    mb.lift = null;
    if (allow > 0 && p.finish === 'full') for (const l of regionF) emitLoop(mb, l, 0, levels[last], oF, false);
  }
  if (rest && !mb.m.length) warns.push('Aucune matière à reprendre : la fraise précédente atteint déjà tous les coins.');
  mb.up(M.safeZ);
  return { moves: zFinFeed(mb.m, levels, p, M), warns, info: levels.length + ' passe' + (levels.length > 1 ? 's' : '') + (rest ? ' · reprise de ' + nRest + ' zone(s)' : raster ? ' · aller-retour ' + (+p.rasterAng || 0) + '°' + (contour ? ' + contour' : '') : inward ? ' · spirale ext. → int.' : p.strategy === 'adaptive' ? ' · adaptative' : ' · spirale int. → ext.') + ' · pas latéral ' + step.toFixed(2).replace('.', ',') + ' mm' + (crn.n ? ' · ' + crn.n + ' ' + (cmode === 'tbone' ? 'T-bone' : 'dogbone') : '') };
}

// ---------- V-CARVING (repli par décalages) ----------
function buildVcarveRings(p, tool, shapes, M) {
  if (tool.type !== 'v') throw new Error('Le V-carving demande une fraise en V.');
  const gR = coneGeom(tool), th = gR.th, vs = Math.max(0.02, +p.vstep || 0.1), warns = [];
  const flute = gR.h(gR.R0);
  let maxD = +p.depth > 0 ? +p.depth : Infinity; let flat = false;
  if (maxD > flute) maxD = flute;
  const S0 = Math.max(0, Math.min(+p.vstart || 0, maxD));
  const o = commonOpts(p, tool), fix = l => o.climb ? l : l.slice().reverse();
  const base = baseLoops(shapes); if (!base.length) throw new Error('Sélectionnez au moins une forme fermée.');
  const mb = new MB(M); let n = 0, deepest = 0;
  for (const cp of orderNN(comps(base), c => centroid(c.outer))) {
    const loops = [cp.outer, ...cp.holes];
    for (let k = S0 > 0 ? 0 : 1; k < 5000; k++) {
      const d = k * vs; if (d < gR.rho - 1e-9) continue; const r = k ? offLoops(loops, -d) : loops; if (!r.length) break;
      const zr = -Math.min(S0 + gR.h(d), maxD); if (S0 + gR.h(d) > maxD) flat = true; deepest = Math.min(deepest, zr);
      for (const l of orderNN(r.map(fix), nearestPt, mb.x === null ? [0, 0] : [mb.x, mb.y])) {
        let cont = false;
        if (mb.x !== null && mb.z <= 1e-9) { const q = nearestPt(l, [mb.x, mb.y]); cont = hyp(q, [mb.x, mb.y]) <= Math.max(3 * vs, 0.6); }
        emitLoop(mb, l, 0, zr, { ...o, entry: 'plunge' }, cont); n++;
      }
    }
  }
  if (!n) throw new Error('Formes trop fines pour ce pas : réduisez le pas entre passes.');
  if (flat && maxD === flute && !(+p.depth > 0 && +p.depth <= flute)) warns.push('Fond plat imposé par la taille de la fraise (' + flute.toFixed(1).replace('.', ',') + ' mm max).');
  mb.up(M.safeZ);
  return { moves: mb.m, warns, info: n + ' contours · prof. max ' + (-deepest).toFixed(2).replace('.', ',') + ' mm' };
}


// ---------- V-CARVING par axe médian (comme Aspire) ----------
function sharpCorners(loops) {
  const out = [];
  for (const l of loops) { const n = l.length; for (let i = 0; i < n; i++) { const P = l[(i - 1 + n) % n], V = l[i], N = l[(i + 1) % n]; const a = sub(V, P), b = sub(N, V); if (a[0] * b[1] - a[1] * b[0] > 1e-9 && cornerTh(l, true, i) < Math.PI * 0.94) out.push({ p: V, th: cornerTh(l, true, i) }); } }
  return out;
}
/* 1.590 : axe médian exact par le diagramme de Voronoï des segments du contour (Boost.Polygon compilé en WebAssembly, lib/vor-wasm.js).
   Avant : points posés tous les h sur le contour et triangulation de Delaunay (approché, lourd, fragile sur les points cocycliques). L'ancien calcul reste en secours (module absent, ou S.ui.vorOld). */
let VOR = null, VOR_P = null;
function vorInit(sync) {
  if (VOR || typeof VOR_WASM_B64 === 'undefined' || typeof WebAssembly === 'undefined') return VOR;
  const st = () => 0, imp = { wasi_snapshot_preview1: { fd_close: st, fd_seek: st, fd_write: st } }, done = I => { I.exports.__wasm_call_ctors(); VOR = I.exports; return VOR; };
  let bytes; try { bytes = Uint8Array.from(atob(VOR_WASM_B64), c => c.charCodeAt(0)); } catch (e) { return null; }
  if (sync) { try { return done(new WebAssembly.Instance(new WebAssembly.Module(bytes), imp)); } catch (e) { } } // permis dans un travailleur ; refusé sur le fil principal au-delà de 4 Ko (compilation asynchrone)
  if (!VOR_P) VOR_P = WebAssembly.instantiate(bytes, imp).then(r => done(r.instance)).catch(() => null);
  return VOR;
}
function medialAxisV(loops, h) {
  const X = vorInit(true); if (!X) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const l of loops) for (const q of l) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
  if (!(x1 > x0)) return [];
  const K = Math.min(1e4, 4e8 / Math.max(x1 - x0, y1 - y0, 1)), I = [], SA = [], SB = [], SL = [], SS = [], per = [];
  loops.forEach((l, li) => { let s = 0; const n = l.length; for (let i = 0; i < n; i++) { const a = l[i], b = l[(i + 1) % n], ia = [Math.round((a[0] - x0) * K), Math.round((a[1] - y0) * K)], ib = [Math.round((b[0] - x0) * K), Math.round((b[1] - y0) * K)], len = hyp(a, b);
    if (ia[0] !== ib[0] || ia[1] !== ib[1]) { I.push(ia[0], ia[1], ib[0], ib[1]); SA.push([ia[0] / K + x0, ia[1] / K + y0]); SB.push([ib[0] / K + x0, ib[1] / K + y0]); SL.push(li); SS.push(s); } s += len; } per[li] = s; });
  const ns = SA.length; if (ns < 3) return [];
  let ne; try { const p = X.vin(I.length); new Int32Array(X.memory.buffer, p, I.length).set(I); ne = X.vbuild(ns); } catch (e) { return null; }
  const O = new Float64Array(X.memory.buffer, X.vout(), ne * 9).slice(), inside = pipIndex(loops);
  const site = (c, i) => c === 2 ? { a: SA[i], b: SB[i], i } : { p: c === 0 ? SA[i] : SB[i], i, c };
  const foot = (S, q) => { if (S.p) return { f: S.p, s: SS[S.i] + (S.c === 1 ? hyp(SA[S.i], SB[S.i]) : 0), l: SL[S.i] }; const dx = S.b[0] - S.a[0], dy = S.b[1] - S.a[1], L2 = dx * dx + dy * dy; let t = L2 ? ((q[0] - S.a[0]) * dx + (q[1] - S.a[1]) * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; return { f: [S.a[0] + dx * t, S.a[1] + dy * t], s: SS[S.i] + t * Math.sqrt(L2), l: SL[S.i] }; };
  const E = [], nodes = new Map(), nk = q => Math.round(q[0] * 1e5) + ',' + Math.round(q[1] * 1e5), addN = (k, e) => { if (!nodes.has(k)) nodes.set(k, []); nodes.get(k).push(e); };
  for (let e = 0; e < ne; e++) {
    const o = 9 * e, p0 = [O[o] / K + x0, O[o + 1] / K + y0], p1 = [O[o + 2] / K + x0, O[o + 3] / K + y0], A = site(O[o + 5], O[o + 6]), B = site(O[o + 7], O[o + 8]);
    const len = hyp(p0, p1); if (len < 1e-9) continue;
    let pts;
    if (O[o + 4]) { const P = A.p ? A : B, G = A.p ? B : A, dx = G.b[0] - G.a[0], dy = G.b[1] - G.a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L; let nx = -uy, ny = ux; if ((P.p[0] - G.a[0]) * nx + (P.p[1] - G.a[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const tp = q => (q[0] - G.a[0]) * ux + (q[1] - G.a[1]) * uy, t0 = tp(p0), t1 = tp(p1), k = Math.max(2, Math.ceil(Math.abs(t1 - t0) / h)); pts = [p0];
      for (let j = 1; j < k; j++) { const t = t0 + (t1 - t0) * j / k, Lx = G.a[0] + ux * t, Ly = G.a[1] + uy * t, wx = Lx - P.p[0], wy = Ly - P.p[1], un = wx * nx + wy * ny; if (un >= -1e-12) continue; const d = -(wx * wx + wy * wy) / (2 * un); pts.push([Lx + nx * d, Ly + ny * d]); }
      pts.push(p1);
    } else if (A.p && B.p) { const k = Math.max(1, Math.ceil(len / h)); pts = []; for (let j = 0; j <= k; j++) pts.push([p0[0] + (p1[0] - p0[0]) * j / k, p0[1] + (p1[1] - p0[1]) * j / k]); }
    else pts = [p0, p1];
    const mid = pts.length > 2 ? pts[pts.length >> 1] : [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
    if (!inside(mid[0], mid[1])) continue;
    const fa = foot(A, mid), fb = foot(B, mid); if (fa.l === fb.l) { const ds = Math.abs(fa.s - fb.s), arc = Math.min(ds, per[fa.l] - ds); if (arc <= hyp(fa.f, fb.f) * 1.02 + 1e-9) continue; }
    const P3 = pts.map(q => { const f = foot(A, q).f; return [q[0], q[1], hyp(q, f)]; }); P3[0][2] = Math.min(P3[0][2], hyp(p0, foot(B, p0).f)); P3[P3.length - 1][2] = Math.min(P3[P3.length - 1][2], hyp(p1, foot(B, p1).f));
    const id = E.length; E.push({ pts: P3, k0: nk(p0), k1: nk(p1) }); addN(E[id].k0, id); addN(E[id].k1, id);
  }
  // chaînage : on suit les nœuds de degré 2
  const used = new Uint8Array(E.length), chains = [], deg = k => nodes.get(k).length;
  const walk = (start, e0) => { let pts = [], k = start, e = e0; for (;;) { used[e] = 1; const ed = E[e], fw = ed.k0 === k, seg = fw ? ed.pts : ed.pts.slice().reverse(); pts = pts.length ? pts.concat(seg.slice(1)) : seg.slice(); k = fw ? ed.k1 : ed.k0; if (deg(k) !== 2 || k === start) break; const nx = nodes.get(k).find(x => !used[x]); if (nx === undefined) break; e = nx; } return pts; };
  for (const [k, es] of nodes) if (es.length !== 2) for (const e of es) if (!used[e]) chains.push(walk(k, e));
  for (const [k, es] of nodes) for (const e of es) if (!used[e]) chains.push(walk(k, e));
  return chains.filter(c => c.length > 1);
}
function medialAxis(loops, h, Delaunay) {
  if (!(typeof S !== 'undefined' && S && S.ui && S.ui.vorOld)) { const v = medialAxisV(loops, h); if (v) return v; }
  const P = [], L = [], Sx = [], per = [];
  loops.forEach((l, li) => {
    const n = l.length; let s = 0, tot = 0; for (let i = 0; i < n; i++) tot += hyp(l[i], l[(i + 1) % n]); per[li] = tot;
    for (let i = 0; i < n; i++) { const a = l[i], b = l[(i + 1) % n], len = hyp(a, b), k = Math.max(1, Math.ceil(len / h)); for (let j = 0; j < k; j++) { const t = j / k; P.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); L.push(li); Sx.push(s + len * t); } s += len; }
  });
  const N = L.length; if (N < 3) return [];
  const D = new Delaunay(Float64Array.from(P)), T = D.triangles, HE = D.halfedges, nt = T.length / 3;
  const cx = new Float64Array(nt), cy = new Float64Array(nt), rr = new Float64Array(nt), ok = new Uint8Array(nt), inside = pipIndex(loops);
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity; for (let i = 0; i < N; i++) { bx0 = Math.min(bx0, P[2 * i]); bx1 = Math.max(bx1, P[2 * i]); by0 = Math.min(by0, P[2 * i + 1]); by1 = Math.max(by1, P[2 * i + 1]); }
  for (let t = 0; t < nt; t++) {
    const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2]; const ax = P[2 * a], ay = P[2 * a + 1];
    const bxr = P[2 * b] - ax, byr = P[2 * b + 1] - ay, cxr = P[2 * c] - ax, cyr = P[2 * c + 1] - ay;
    const d = 2 * (bxr * cyr - byr * cxr); if (Math.abs(d) < 1e-12) continue;
    const b2 = bxr * bxr + byr * byr, c2 = cxr * cxr + cyr * cyr; const ux = (cyr * b2 - byr * c2) / d, uy = (bxr * c2 - cxr * b2) / d;
    const X = ax + ux, Y = ay + uy; if (X < bx0 || X > bx1 || Y < by0 || Y > by1) continue;
    if (!inside(X, Y)) continue;
    cx[t] = X; cy[t] = Y; rr[t] = Math.hypot(ux, uy); ok[t] = 1;
  }
  const adj = new Map(), link = (u, v) => { if (!adj.has(u)) adj.set(u, []); adj.get(u).push(v); };
  for (let e = 0; e < HE.length; e++) {
    const o = HE[e]; if (o < e) continue; const t1 = (e / 3) | 0, t2 = (o / 3) | 0; if (!ok[t1] || !ok[t2] || t1 === t2) continue;
    const i = T[e], j = T[e % 3 === 2 ? e - 2 : e + 1];
    let arc = Infinity; if (L[i] === L[j]) { const ds = Math.abs(Sx[i] - Sx[j]); arc = Math.min(ds, per[L[i]] - ds); }
    const chord = Math.hypot(P[2 * i] - P[2 * j], P[2 * i + 1] - P[2 * j + 1]);
    if (arc <= chord * 1.02 + 1e-9) continue;
    link(t1, t2); link(t2, t1);
  }
  // chaînage du graphe en polylignes
  const seen = new Set(), key = (u, v) => u < v ? u + ',' + v : v + ',' + u, deg = u => adj.get(u).length, chains = [];
  const walk = (start, nb) => { const path = [start]; let prev = start, cur = nb; seen.add(key(start, nb)); while (deg(cur) === 2 && cur !== start) { path.push(cur); const nx = adj.get(cur).find(v => v !== prev && !seen.has(key(cur, v))); if (nx === undefined) { cur = null; break; } seen.add(key(cur, nx)); prev = cur; cur = nx; } if (cur !== null) path.push(cur); return path; };
  for (const [u, ns] of adj) if (ns.length !== 2) for (const v of ns) if (!seen.has(key(u, v))) chains.push(walk(u, v));
  for (const [u, ns] of adj) for (const v of ns) if (!seen.has(key(u, v))) chains.push(walk(u, v));
  let out = chains.map(c => ({ pts: c.map(t => [cx[t], cy[t], rr[t]]), d0: deg(c[0]), d1: deg(c[c.length - 1]) }));
  // prolonge les branches jusqu'à la pointe exacte des coins vifs
  for (const k of sharpCorners(loops)) {
    let best = null, bd = Infinity;
    for (const ch of out) for (const end of [0, 1]) { if ((end ? ch.d1 : ch.d0) !== 1) continue; const q = end ? ch.pts[ch.pts.length - 1] : ch.pts[0]; const lim = q[2] / Math.sin(k.th / 2) * 1.6 + 3 * h; const dd = hyp(q, k.p); if (dd < lim && dd < bd) { bd = dd; best = [ch, end]; } }
    if (best) { const [ch, end] = best; if (end) { ch.pts.push([k.p[0], k.p[1], 0]); ch.d1 = 0; } else { ch.pts.unshift([k.p[0], k.p[1], 0]); ch.d0 = 0; } }
  }
  return out.filter(c => c.pts.length > 1).map(c => c.pts);
}
function rdp3(pts, tol) {
  if (pts.length < 3) return pts; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  const d3s = (p, a, b) => { const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]; const L = v[0] * v[0] + v[1] * v[1] + v[2] * v[2]; let t = L ? (w[0] * v[0] + w[1] * v[1] + w[2] * v[2]) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(w[0] - t * v[0], w[1] - t * v[1], w[2] - t * v[2]); };
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; for (let i = a + 1; i < b; i++) { const d = d3s(pts[i], pts[a], pts[b]); if (d > md) { md = d; mi = i; } } if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return pts.filter((_, i) => keep[i]);
}
function vcSplit(c, prev, lvl) { // garde les parties plus profondes que le palier précédent, limitées au palier courant
  const cl = q => [q[0], q[1], Math.max(q[2], -lvl)];
  { const o = [c[0]]; for (let i = 1; i < c.length; i++) { const a = c[i - 1], q = c[i]; if ((a[2] < -lvl) !== (q[2] < -lvl)) { const t = (-lvl - a[2]) / (q[2] - a[2]); o.push([a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t, -lvl]); } o.push(q); } c = o; } // sommet ajouté là où le trait passe sous le palier
  if (!(prev > 0)) return [c.map(cl)];
  const deep = q => -q[2] > prev + 1e-9, out = []; let cur = null;
  for (let i = 0; i < c.length; i++) {
    const q = c[i];
    if (i) { const a = c[i - 1]; if (deep(a) !== deep(q)) { const t = (-prev - a[2]) / (q[2] - a[2]), x = [a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t, -prev]; if (cur) { cur.push(cl(x)); if (cur.length > 1) out.push(cur); cur = null; } else cur = [cl(x)]; } }
    if (deep(q)) { if (!cur) cur = []; cur.push(cl(q)); }
  }
  if (cur && cur.length > 1) out.push(cur); return out;
}
const fstepC = th => Math.max(0.1, 0.2 * th);
// géométrie d'une fraise conique (outil du projet : type 'v', avec flat = Ø du plat, tipR = rayon du bout) :
// r(h) = rayon de coupe à la hauteur h au-dessus de la pointe, h(r) = son inverse, rho = rayon minimal atteignable en surface
/* diamètre de référence du pas latéral (comme Aspire) : la pointe pour une fraise de gravure (plat) ou conique à bout rond (2 × rayon), sinon le diamètre */
function stepBase(t) { if (!t) return 1; const f = +t.flat || 0, r = +t.tipR || 0, ty = t.type; if ((ty === 'engrave' || ty === 'v') && f > 0) return Math.min(f, t.dia); if ((ty === 'taper' || ty === 'engball' || ty === 'v') && r > 0) return Math.min(2 * r, t.dia); return t.dia; }
/* 1.574 : pas de la dernière passe (vidage d'un fond plat au V-carving), par défaut selon la pointe : V pointue 2 % du Ø (comme Aspire), javelot 80 % du plat, bout rond 30 % de 2 × rayon */
function stepFDef(t) { const B = stepBase(t), f = +t.flat || 0, r = +t.tipR || 0; if ((t.type === 'v' || t.type === 'engrave') && f > 0) return B * 0.8; if ((t.type === 'taper' || t.type === 'engball' || t.type === 'v') && r > 0) return B * 0.3; if (t.type === 'v' || t.type === 'engrave') return Math.min(B * 0.02, Math.max(0.1, 0.2 * Math.tan((+t.angle || 90) * Math.PI / 360))); return B * 0.2; } // V pointue : 2 % du Ø, sans dépasser le pas déjà utilisé avant (grosses fraises en V)
/* hauteur de crête laissée sur un fond plat entre deux passages écartés de s */
function crestOf(t, s) { const A = (+t.angle || 90) * Math.PI / 360, f = +t.flat || 0, r = +t.tipR || 0, ty = t.type;
  if (ty === 'flat') return s <= t.dia ? 0 : Infinity; if (ty === 'ball') { const R = t.dia / 2; return s / 2 >= R ? R : R - Math.sqrt(R * R - s * s / 4); }
  if (f > 0) return s <= f ? 0 : (s - f) / 2 / Math.tan(A);
  if (r > 0) { const hs = s / 2, rs = r * Math.cos(A); if (hs <= rs) return r - Math.sqrt(r * r - hs * hs); return (r - r * Math.sin(A)) + (hs - rs) / Math.tan(A); }
  return s / 2 / Math.tan(A); }
/* 1.709 : hauteur de la surface de la fraise à la distance r de son axe, au-dessus de son bout (droite : 0 ; hémisphérique : calotte ; V et V à bout rond : cône) */
function toolProfH(tool) { const R = (+tool.dia || 0) / 2; if (tool.type === 'flat') return () => 0; if (tool.type === 'ball') return r => R - Math.sqrt(Math.max(0, R * R - Math.min(R, r) ** 2)); const g = coneGeom(tool); return r => g.h(r); }
function coneGeom(tool) {
  const R0 = (+tool.dia || 0) / 2, a = (+tool.angle || 90) * Math.PI / 360, th = Math.tan(a), Rb = Math.min(R0, Math.max(0, +tool.tipR || 0)), p = Math.min(R0, Math.max(0, +tool.flat || 0) / 2);
  if (Rb > 0) { const hj = Rb * (1 - Math.sin(a)), rj = Rb * Math.cos(a); return { kind: 'ball', th, R0, rho: rj, Rb, r: h => Math.min(R0, h <= 0 ? 0 : h <= hj ? Math.sqrt(Math.max(0, Rb * Rb - (Rb - h) ** 2)) : rj + (h - hj) * th), h: r => r <= rj ? Rb - Math.sqrt(Math.max(0, Rb * Rb - r * r)) : hj + (r - rj) / th }; }
  if (p > 0) return { kind: 'flat', th, R0, rho: p, r: h => Math.min(R0, p + Math.max(0, h) * th), h: r => r <= p ? 0 : (r - p) / th };
  return { kind: 'v', th, R0, rho: 0, r: h => Math.min(R0, Math.max(0, h) * th), h: r => r / th };
}
// largeur du bout pour vider un fond plat (bout rond : largeur à la hauteur de crête admise)
function coneFlatStep(g) { if (g.kind === 'ball') { const c = Math.min(0.05, g.Rb * 0.2); return Math.max(0.02, 2 * g.r(c) * 0.8); } return Math.max(0.02, 2 * g.rho * 0.8); }
// garde les tronçons d'axe médian où la fraise entre (rayon inscrit >= rho)
function vcRhoSplit(c, rho) { if (!(rho > 0)) return [c]; const out = []; let cur = null, ok = q => q[2] >= rho - 1e-9;
  for (let i = 0; i < c.length; i++) { const q = c[i]; if (i) { const a = c[i - 1]; if (ok(a) !== ok(q)) { const t = (rho - a[2]) / ((q[2] - a[2]) || 1e-12), x = [a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t, rho]; if (cur) { cur.push(x); if (cur.length > 1) out.push(cur); cur = null; } else cur = [x]; } } if (ok(q)) { if (!cur) cur = []; cur.push(q); } }
  if (cur && cur.length > 1) out.push(cur); return out; }
function cInterEO(a, b) { const c = new ClipperLib.Clipper(); c.AddPaths(a.map(toCP), ClipperLib.PolyType.ptSubject, true); c.AddPaths(b.map(toCP), ClipperLib.PolyType.ptClip, true); const r = []; c.Execute(ClipperLib.ClipType.ctIntersection, r, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftEvenOdd); return loopsOf(r); }
// reste laissé par la fraise de dégagement de rayon rc dans la zone Z (coins et passages trop étroits pour elle), élargi de ov vers la zone déjà vidée
function clrLeft(Z, rc, ov, keep) { const e = Math.max(0.02, Math.min(0.1, rc * 0.05)); let U = cDiffEO(Z, offLoops(offLoops(Z, -rc), rc)).filter(l => Math.abs(area(l)) > 1e-4); if (U.length) U = offLoops(offLoops(U, -e), e).filter(l => Math.abs(area(l)) > 1e-4); /* sans les filets de quelques microns laissés par l'arrondi des décalages le long des bords droits : sinon, grossis du pas, ils donnaient des boucles inutiles au fond */ if (!U.length) return []; const K = keep ? cInterEO(U, keep) : U; return K.length ? cInterEO(offLoops(K, ov), Z) : []; }
function ringsIn(Z, st, fix) { const out = []; let r = Z; for (let k = 0; k < 4000 && r.length; k++) { if (k) r = offLoops(r, -st); if (r.length) out.push(r.map(fix)); } return out; }
function cDiffEO(a, b) { const c = new ClipperLib.Clipper(); c.AddPaths(a.map(toCP), ClipperLib.PolyType.ptSubject, true); c.AddPaths(b.map(toCP), ClipperLib.PolyType.ptClip, true); const r = []; c.Execute(ClipperLib.ClipType.ctDifference, r, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftEvenOdd); return loopsOf(r); }
function vcMaxD(p, tool) { const g = coneGeom(tool), th = g.th, flute = g.h(g.R0); return { g, th, flute, maxD: +p.depth > 0 ? Math.min(+p.depth, flute) : flute }; }
// ordre des branches de l'axe médian : plus proche voisin (chaque branche dans le sens le plus court), puis 2-opt (inverser une suite de branches quand cela raccourcit les déplacements)
function vcOrder(rem, cur) {
  const A = [], R = rem.slice(); let c0 = cur;
  while (R.length) { let bi = 0, bd = Infinity, rv = false; R.forEach((c, i) => { const a = hyp(c[0], c0), b = hyp(c[c.length - 1], c0); if (a < bd) { bd = a; bi = i; rv = false; } if (b < bd) { bd = b; bi = i; rv = true; } });
    let c = R.splice(bi, 1)[0]; if (rv) c = c.slice().reverse(); A.push(c); c0 = c[c.length - 1]; }
  const n = A.length, E = c => c[c.length - 1], t0 = Date.now(); if (n < 3) return A;
  for (let pass = 0, imp = true; imp && pass < 60 && Date.now() - t0 < 400; pass++) { imp = false;
    for (let i = 0; i < n - 1; i++) { const a = i ? E(A[i - 1]) : cur, b = A[i][0];
      for (let j = i + 1; j < n; j++) { const c = E(A[j]), d = j + 1 < n ? A[j + 1][0] : null, dl = hyp(a, c) - hyp(a, b) + (d ? hyp(b, d) - hyp(c, d) : 0);
        if (dl < -1e-6) { const seg = A.slice(i, j + 1).reverse().map(q => q.slice().reverse()); A.splice(i, j - i + 1, ...seg); imp = true; break; } } } }
  return A;
}
// contour simplifié à 0,01 mm avant le V-carving : les petits zigzags d'un contour décalé ou très découpé (points en double, allers-retours de quelques centièmes) créent des branches parasites de l'axe médian, donc des remontées et descentes inutiles
function vcSimpShapes(shapes) { return shapes.map(s => { if (!s || !s.closed || !s.pts || s.pts.length < 5) return s; const q = s.pts.map(p => [p[0], p[1], 0]); q.push(q[0]); const r = rdp3(q, 0.01); r.pop(); return r.length >= 3 ? { ...s, pts: r.map(p => [p[0], p[1]]) } : s; }); }
/* buildVcarveComp : partie de buildVcarve (1.739, audit du code : fonction découpée en étapes ; même calcul, mêmes variables, reçues dans K). */
function buildVcarveComp(K) {
  const { Del, M, S0, airRegs, box_deepest, box_flat, box_nCh, cp, ct, fix, fstep, fstepG, g, h, lv, maxD, mb, narrow, o, p, pass, rc, stF, stTool, th, tool } = K;
    const loops = [cp.outer, ...cp.holes];
    const ma = medialAxis(loops, h, Del); let maxR = 0; for (const c of ma) for (const q of c) if (q[2] > maxR) maxR = q[2];
    const SG = []; for (const L of loops) for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; SG.push(a[0], a[1], b[0], b[1]); }
    const dB = (x, y) => { let m = Infinity; for (let i = 0; i < SG.length; i += 4) { const ax = SG[i], ay = SG[i + 1], dx = SG[i + 2] - ax, dy = SG[i + 3] - ay, l2 = dx * dx + dy * dy; let t = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = ax + t * dx - x, ey = ay + t * dy - y, d = ex * ex + ey * ey; if (d < m) m = d; } return Math.sqrt(m); };
    /* axe médian redécoupé tous les 0,25 mm avec la vraie distance au bord : sans cela, un long segment entre un point du bord et un point profond donnait une rampe trop peu profonde (inutile là où la fraise de dégagement a déjà vidé) */
    /* « poils » de l'axe médian : branches qui finissent sur un sommet presque plat du contour (courbe découpée en segments) ; le coin n'existe pas, l'anneau de la paroi suffit */
    const VX = []; for (const L of loops) for (let i = 0; i < L.length; i++) { const a = L[(i + L.length - 1) % L.length], b = L[i], c = L[(i + 1) % L.length], u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]], nu = Math.hypot(...u), nv = Math.hypot(...v); VX.push([b[0], b[1], nu && nv ? Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (nu * nv)))) : Math.PI]); }
    const flatTip = q => { if (q[2] > 0.05) return false; let bd = Infinity, an = 0; for (const v of VX) { const d = Math.hypot(v[0] - q[0], v[1] - q[1]); if (d < bd) { bd = d; an = v[2]; } } return bd < 0.1 && an > 155 * Math.PI / 180; };
    const cLen = c => { let L = 0, R = 0; for (let i = 0; i < c.length; i++) { if (i) L += hyp(c[i - 1], c[i]); R = Math.max(R, c[i][2] || 0); } return [L, R]; };
    const hair = c => { if (!(flatTip(c[0]) || flatTip(c[c.length - 1]))) return false; if (ma.length < 2) return false; const [L, R] = cLen(c); return L < 3 * Math.max(0.2, R); }; // seulement les petits poils : une feuille fine à bouts arrondis n'a qu'une branche, qu'il faut garder
    const dens = c => { const o = [c[0]]; for (let i = 1; i < c.length; i++) { const a = c[i - 1], b = c[i], n = Math.ceil(hyp(a, b) / 0.25); for (let j = 1; j < n; j++) { const x = a[0] + (b[0] - a[0]) * j / n, y = a[1] + (b[1] - a[1]) * j / n; o.push([x, y, pipSet([x, y], loops) ? dB(x, y) : 0]); } /* hors du motif : profondeur 0 */ o.push(b); } return o; };
    /* un « poil » n'est retiré que si les autres branches couvrent déjà sa zone (largeur à 0,05 mm près) : le bout arrondi d'une virgule finit aussi sur un sommet presque plat, mais sans sa branche il resterait de la matière */
    const hairC = ma.map(hair), Wc = g.r(Math.max(0, maxD - S0)), keptP = ma.filter((c, i) => !hairC[i]).flatMap(dens);
    const covered = c => dens(c).every(q => { const wq = Math.min(q[2] || 0, Wc); if (wq < 0.05) return true; let cv = -Infinity; for (const p of keptP) { const v = Math.min(p[2] || 0, Wc) - Math.hypot(p[0] - q[0], p[1] - q[1]); if (v > cv) { cv = v; if (cv >= wq - 0.05) return true; } } return false; });
    const isHair = ma.map((c, i) => hairC[i] && covered(c));
    const chains = (isHair.some(h => !h) ? ma.filter((c, i) => !isHair[i]) : ma).map(dens).flatMap(c => vcRhoSplit(c, g.rho)).map(c => rdp3(c.map(q => [q[0], q[1], -Math.min(S0 + g.h(q[2]), maxD)]), 0.01)); // profondeur h(w) ; là où w < rho la fraise n'entre pas
    if (g.rho > 0) { const op = offLoops(offLoops(loops, -g.rho), g.rho); narrow.push(...cDiffEO(loops, op).filter(l => Math.abs(area(l)) > 12 * g.rho * g.rho)); }
    /* rayon du plus grand cercle inscrit (axe médian) : inutile de décaler le contour (calcul lent) si aucune zone n'est assez large pour un fond plat */
    const offC = new Map(), offAt = d => { if (d > maxR + 2 * h + 0.05) return []; const k = d.toFixed(6); if (!offC.has(k)) offC.set(k, offLoops(loops, -d)); return offC.get(k); };
    const W = g.r(maxD - S0); if (ct && p.airFloor && S0 < 1e-9 && offAt(W).length) airRegs.push(...offLoops(offLoops(offLoops(offAt(W), -rc), rc - 0.02), -(g.r(maxD) + 0.05))); /* 1.692 : là où le dégagement a déjà tout vidé jusqu'au fond, le cône entier de la fraise en V y descend dans le vide */
    if (offAt(W).length) { box_flat.v = true;
      if (!ct && !(g.rho > 0) && stF / (2 * th) > 0.5) throw new Error(tr('Une fraise en V pointue ne peut pas vider un fond plat avec ce pas de dernière passe (crêtes de plus de 0,5 mm) : réduisez-le dans la bibliothèque d’outils, ajoutez une fraise de dégagement ou choisissez une fraise javelot ou à bout rond.'));
      if (!ct && maxR / stF > 1500) throw new Error(trf('Fond plat trop large pour le bout de cette fraise ({n} passes) : ajoutez une fraise de dégagement.', { n: Math.round(maxR / fstepG) }));
      if (!ct) { /* longueur de vidage des fonds plats par la pointe seule : au-delà de 400 m, refus (calcul de plusieurs minutes, mémoire saturée) */ let a = 0; for (const l of offAt(W)) { for (let i = 0, j = l.length - 1; i < l.length; j = i++) a += (l[j][0] + l[i][0]) * (l[j][1] - l[i][1]) / 2; }
        const len = Math.abs(a) / stF * lv.length; if (len > 4e5) throw new Error(trf('Fonds plats trop grands pour la pointe de cette fraise : environ {l} m de parcours. Ajoutez une fraise de dégagement (fraise droite) pour vider les fonds.', { l: Math.round(len / 1000) })); } }
    /* liaison sans remonter : d'une fin de branche à la suivante, la fraise peut aller tout droit à une profondeur où son cône reste dans la gravure (distance au bord le long du trajet) ; sinon remontée au Z de dégagement */
    const rapid = +M.rapid || 3000, cz = +M.clearZ || 2;
    const inR = (x, y) => { let c = false; for (let i = 0; i < SG.length; i += 4) { const ay = SG[i + 1], by = SG[i + 3]; if ((ay > y) !== (by > y) && x < SG[i] + (y - ay) * (SG[i + 2] - SG[i]) / (by - ay)) c = !c; } return c; };
    /* { z } : liaison en avance de travail à cette profondeur ; { hop } : petit saut à 0,5 mm au-dessus de la surface (trajet entièrement dans la gravure) ; null : remontée au Z de dégagement */
    const linkZ = (A, B, zA, zB, lvl) => { const L = hyp(A, B); if (L > 20 * tool.dia) return null; const n = Math.max(2, Math.ceil(L / Math.min(0.25, Math.max(0.05, h)))); let need = -Infinity, ins = true;
      for (let k = 1; k < n; k++) { const t = k / n, x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t; if (!inR(x, y)) { ins = false; break; } need = Math.max(need, -Math.min(maxD, lvl, S0 + g.h(Math.max(0, dB(x, y) - g.rho - 0.02)))); }
      if (!ins) return L <= Math.max(5, tool.dia) ? { hop: true } : null; const zl = Math.max(zA, zB, need), tH = (0.5 - zA) / rapid + L / rapid + (0.5 - zB) / o.plunge, tR = (cz - zA) / rapid + L / rapid + (cz - 0.5) / rapid + (0.5 - zB) / o.plunge;
      if (zl < -0.01) { const tL = (zl - zA) / o.feed + L / o.feed + (zl - zB) / o.plunge; if (tL <= tH) return { z: zl }; }
      return tH < tR ? { hop: true } : null; };
    /* 1) par palier : anneaux (paroi, fond plat) et morceaux de l'axe médian, chacun rattaché à sa branche */
    const P = []; let prev = 0;
    for (const lvl of lv) {
      // fond plat à ce palier : zones plus larges que ce que la fraise couvre à cette profondeur (avec fraise de dégagement : seulement le bord qu'elle n'atteint pas)
      /* projeté sur un relief : aux paliers intermédiaires, le fond plat commence au bord du fond final (décalage W) et non au bord du palier ; sinon chaque palier pose sa paroi
         à un autre endroit de la pente, ses flancs ne se recouvrent plus et laissent une marche le long du contour */
      const wl0 = g.r(lvl - S0), wl = p.proj && lvl < maxD - 1e-9 && wl0 > 1e-6 ? Math.max(wl0, W) : wl0, dmax = ct ? W + rc + fstep : Infinity, frg = wl > 1e-6 ? offAt(wl) : loops;
      let ringed = null, rings = [];
      if (frg.length) {
        const last = lvl >= maxD - 1e-9, st = last ? (ct ? Math.max(stF, fstep) : stF) : Math.max(fstep, wl0 * 0.8, pass > 0 ? 1.8 * pass * th : 0, stTool); /* 1.576 : paliers intermédiaires au « pas latéral » de l'outil (comme le recouvrement d'Aspire, 20 % par défaut chez lui) quand il est plus grand ; le dernier palier au pas de la dernière passe */ /* avec fraise de dégagement, la V ne reprend que les coins : pas d'avant, sinon beaucoup de petits morceaux */ /* palier intermédiaire : crêtes de moins d'une passe, reprises au palier suivant (1.574) */ let r = frg; /* anneaux successifs : chacun décalé du précédent (même résultat, bien plus rapide) */ if (last && ct) rings.push(frg.map(fix), ...ringsIn(clrLeft(frg, rc, st), st, fix)); /* l'anneau du bord fait la paroi ; le reste seulement là où le dégagement n'est pas passé */ else for (let k = 0; k < 4000; k++) { const d = wl + k * st; if (d > (last ? dmax : ct ? W + st : Infinity)) break; if (k) r = offLoops(r, -st); if (!r.length) break; rings.push(r.map(fix)); }
        if (rings.length) { const A = ct ? offLoops(offLoops(offAt(W), -rc), rc - 0.02) : null, Bd = ct && !last ? offAt(W + st) : null; /* zone déjà vidée : sans dégagement, toute la zone des anneaux ; avec dégagement, ce que sa fraise a vidé (et, aux paliers intermédiaires, la bande des anneaux) */
          ringed = !ct ? (q => pipSet(q, frg)) : last ? (q => pipSet(q, A)) : (q => pipSet(q, A) || (pipSet(q, frg) && !pipSet(q, Bd))); }
      }
      // axe médian : la fraise remonte jusqu'à la pointe des coins
      const fl = lvl - 1e-6, isIn = (a, q) => [0.25, 0.5, 0.75].every(t => ringed([a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t]));
      const Lmin = 1; /* parties plates de l'axe médian (au palier) dans une zone vidée par les anneaux de ce palier ou par la fraise de dégagement : retirées, seulement les morceaux assez longs (couper une branche pour un court morceau coûte plus qu'il ne fait gagner) */
      const trim = c0 => { if (!ringed) return [c0]; const c = [c0[0]]; for (let i = 1; i < c0.length; i++) { const a = c0[i - 1], b = c0[i], m = Math.ceil(hyp(a, b) / 0.5); for (let j = 1; j < m; j++) c.push([a[0] + (b[0] - a[0]) * j / m, a[1] + (b[1] - a[1]) * j / m, a[2] + (b[2] - a[2]) * j / m]); c.push(b); } /* longs segments redécoupés : on ne garde que la partie hors de la zone vidée */ const n = c.length, dr = new Uint8Array(n); for (let i = 1; i < n; i++) if (-c[i - 1][2] >= fl && -c[i][2] >= fl && isIn(c[i - 1], c[i])) dr[i] = 1;
        for (let i = 1; i < n;) { if (!dr[i]) { i++; continue; } let j = i, L = 0; while (j < n && dr[j]) { L += hyp(c[j - 1], c[j]); j++; } if (L < Lmin && i > 1 && j < n) for (let k = i; k < j; k++) dr[k] = 0; i = j; } /* au bout d'un morceau (ou le morceau entier), toujours retiré : cela ne coupe pas la branche */
        const out = []; let cur = [c[0]]; for (let i = 1; i < n; i++) { if (dr[i]) { if (cur.length > 1) out.push(cur); cur = [c[i]]; } else cur.push(c[i]); } if (cur.length > 1) out.push(cur); return out.map(q => rdp3(q, 0.01)); };
      const pcs = chains.map(c => vcSplit(c, prev, lvl).flatMap(trim));
      P.push({ lvl, prev, rings, frg, pcs, ringed }); prev = lvl;
    }
    /* 1.692 : départ d'un morceau par la zone déjà vidée : descente rapide (voir plus bas) au point le plus proche de cette zone (à moins de 8 mm), puis on rejoint le départ au fond, en ligne droite là où le cône passe */
    const airVia = q => { if (!airRegs.length || q[2] > -0.6) return false; let best = null; for (const A of airRegs) { const nb = nearOnLoop(A, q); if (nb && (!best || nb.d < best.d)) best = nb; } if (!best || best.d > 8) return false;
      const u = best.d > 1e-6 ? [(best.q[0] - q[0]) / best.d, (best.q[1] - q[1]) / best.d] : [0, 0], a = [best.q[0] + u[0] * 0.05, best.q[1] + u[1] * 0.05]; if (!pipSet(a, airRegs)) return false;
      const reg = offAt(Math.max(0, g.r(-q[2] - S0)) + 0.02); if (!reg.length || !linkOK(a, q, reg, 1e9)) return false;
      mb.approach(a[0], a[1], 0, o.plunge); mb.g1(a[0], a[1], q[2], o.plunge); mb.g1(q[0], q[1], q[2], o.feed); return true; };
    const emitChain = (c, lvl, prev) => {
        const bd = mb.x === null ? Infinity : hyp(c[0], [mb.x, mb.y]), s0 = c[0];
        let zl = null;
        if (mb.x !== null && mb.z <= 1e-9 && bd < 3 * h) { mb.g1(s0[0], s0[1], Math.max(mb.z, s0[2]), o.feed); mb.g1(s0[0], s0[1], s0[2], o.plunge); }
        else if (mb.x !== null && mb.z <= 1e-9 && (zl = linkZ([mb.x, mb.y], s0, mb.z, s0[2], lvl)) !== null) {
          if (zl.hop) { mb.g0(mb.x, mb.y, 0.5); mb.g0(s0[0], s0[1], 0.5); mb.g1(s0[0], s0[1], s0[2], o.plunge); } /* 1.683 : plus de descente rapide jusqu'au palier précédent (la matière n'y était pas toujours creusée : rapide dans 1 mm de bois sur l'inlay soleil) */ /* la matière y est déjà creusée au palier précédent : descente rapide jusqu'à 0,2 mm au-dessus */
          else { if (zl.z > mb.z + 1e-9) mb.g1(mb.x, mb.y, zl.z, o.feed); { const k = mb.m.length; mb.g1(s0[0], s0[1], zl.z, o.feed); if (mb.m.length > k) mb.m[k].lk = 1; } /* liaison : tracée comme un déplacement */ if (s0[2] < zl.z - 1e-9) mb.g1(s0[0], s0[1], s0[2], o.plunge); } }
        else if (!airVia(s0)) { mb.approach(s0[0], s0[1], 0, o.plunge); mb.g1(s0[0], s0[1], s0[2], o.plunge); }
        for (let i = 1; i < c.length; i++) mb.g1(c[i][0], c[i][1], c[i][2], o.feed);
        for (const q of c) box_deepest.v = Math.min(box_deepest.v, q[2]);
        box_nCh.v++; };
    const emitLvlRings = L => { if (!L.rings.length) return; mb.up(M.clearZ); emitRings(mb, L.rings, 0, -L.lvl, { ...o, entry: 'plunge', airPick: airRegs.length && L.lvl >= maxD - 1e-9 ? airRegs : null }, L.frg, tool.dia); box_deepest.v = Math.min(box_deepest.v, -L.lvl); };
    /* 2) avec fraise de dégagement (ou sans fond plat) : chaque coin, chaque branche, nettoyé sur tous ses paliers d'un coup, puis les contours (parois) palier par palier ;
          sinon, palier par palier : anneaux puis axe médian (les anneaux vident d'abord le fond plat) */
    /* 2) palier par palier : avec fraise de dégagement (fond déjà vidé), d'abord les coins et les branches de l'axe médian, puis le contour (paroi) de ce palier ;
          sans dégagement, d'abord les anneaux (ils vident le fond plat), puis l'axe médian */
    /* 1.574 : la paroi de chaque palier (premier anneau) est faite en un seul tour avec les pointes des coins : chaque morceau d'axe médian qui part de la paroi
       est parcouru en aller-retour depuis son point de départ sur la paroi (comme Aspire), au lieu d'être un morceau séparé avec sa remontée et sa plongée */
    const spliceWalls = L => { const pcs = L.pcs.flat(); if (!L.rings.length) return { walls: [], rest: pcs, inner: L.rings }; const z0 = -L.lvl, tolS = Math.max(0.12, 2.5 * h), Lmax = o.feed * (L.lvl + 0.5 + (+M.clearZ || 2) * o.plunge / (+M.rapid || 3000)) / o.plunge; /* aller-retour seulement si le retour coûte moins qu'une remontée et une plongée */
      const walls = L.rings[0].map(l => ({ l, ins: [] })), rest = [];
      for (const c of pcs) { let best = null; for (const [e, c2] of [[c[0], c], [c[c.length - 1], c.slice().reverse()]]) { if (Math.abs(e[2] - z0) > 1e-3) continue;
          for (const W2 of walls) { const l = W2.l; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t = L2 > 0 ? Math.max(0, Math.min(1, ((e[0] - a[0]) * dx + (e[1] - a[1]) * dy) / L2)) : 0, d = Math.hypot(a[0] + dx * t - e[0], a[1] + dy * t - e[1]);
            if (d <= tolS && (!best || d < best.d)) best = { d, W2, i, t, c: c2 }; } } }
        if (best && cumLen(c)[c.length - 1] <= Lmax) best.W2.ins.push(best); else rest.push(c); }
      const used = walls.filter(w => w.ins.length), paths = used.map(({ l, ins }) => { ins.sort((u, v) => u.i - v.i || u.t - v.t); const out = []; let k = 0;
        for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; out.push([a[0], a[1], z0]);
          while (k < ins.length && ins[k].i === i) { const q = ins[k], px = a[0] + (b[0] - a[0]) * q.t, py = a[1] + (b[1] - a[1]) * q.t; out.push([px, py, z0], ...q.c, ...q.c.slice(0, -1).reverse(), [px, py, z0]); k++; } }
        out.push([l[0][0], l[0][1], z0]); return out; });
      if (!used.length) return { walls: [], rest: pcs, inner: L.rings }; const inner = [walls.filter(w => !w.ins.length).map(w => w.l), ...L.rings.slice(1)].filter(r => r.length); /* parois sans pointe : faites comme avant, avec les autres anneaux */
      return { walls: paths, rest, inner }; };
    for (const L of P) { const { walls, rest, inner } = spliceWalls(L), doW = () => { { const R = walls.slice(); while (R.length) { const cur = mb.x === null ? [0, 0] : [mb.x, mb.y]; let bi = 0, bd = Infinity; R.forEach((c, i) => { const d = hyp(c[0], cur); if (d < bd) { bd = d; bi = i; } }); emitChain(R.splice(bi, 1)[0], L.lvl, 0); } } /* parois dans leur sens (avalant / opposition) : jamais retournées */ if (inner.length) emitLvlRings({ ...L, rings: inner }); };
      /* 1.692 : morceaux en double (mêmes points à 0,005 mm près, dans un sens ou dans l'autre) : un seul */
      const same = (a, b) => a.length === b.length && a.every((q, k) => Math.hypot(q[0] - b[k][0], q[1] - b[k][1]) < 0.005 && Math.abs(q[2] - b[k][2]) < 0.005), rest2 = [];
      for (const c of rest) { const r = c.slice().reverse(); if (!rest2.some(k => same(k, c) || same(k, r))) rest2.push(c); }
      if (!ct) doW(); for (const c of vcOrder(rest2, mb.x === null ? [0, 0] : [mb.x, mb.y])) emitChain(c, L.lvl, L.prev); if (ct) doW(); }
  }
/* buildVcarveChamfer : partie de buildVcarve (1.739, audit du code : fonction découpée en étapes ; même calcul, mêmes variables, reçues dans K). */
function buildVcarveChamfer(K) {
  const { Del, M, ct, fix, fstepG, g, h, maxD, o, p, pass, rc, shapes, th } = K; // mâle d'incrustation avec dégagement : la fraise en V ne suit que le motif (paroi en pente), à W = profondeur × tan du bord ; le cadre et le fond plat sont laissés au dégagement
    const base = baseLoops(shapes); if (!base.length) throw new Error('Sélectionnez au moins une forme fermée.');
    const S1 = Math.max(0, +p.vS0 || 0), W = g.r(maxD), mbc = new MB(M), oc = { ...o, entry: 'plunge' }, ring = d => offLoops(base, d).map(fix);
    const zs = depthLevels(S1 + maxD, pass > 0 ? pass : S1 + maxD); // paliers depuis la surface, en z réels (pas de décalage de départ ensuite)
    /* passages étroits (pièces à moins de 2W l'une de l'autre) et coins rentrants : l'anneau à W n'y passe pas et la fraise de dégagement non plus ; on y suit l'axe médian de l'extérieur du motif, à la profondeur donnée par la largeur (comme le V-carve normal du mâle) */
    const SGb = []; for (const L of base) for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; SGb.push(a[0], a[1], b[0], b[1]); }
    const dBb = (x, y) => { let m = Infinity; for (let i = 0; i < SGb.length; i += 4) { const ax = SGb[i], ay = SGb[i + 1], dx = SGb[i + 2] - ax, dy = SGb[i + 3] - ay, l2 = dx * dx + dy * dy; let t = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = ax + t * dx - x, ey = ay + t * dy - y, d = ex * ex + ey * ey; if (d < m) m = d; } return Math.sqrt(m); };
    const VXb = []; for (const L of base) for (let i = 0; i < L.length; i++) { const a = L[(i + L.length - 1) % L.length], b = L[i], c = L[(i + 1) % L.length], u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]], nu = Math.hypot(...u), nv = Math.hypot(...v); VXb.push([b[0], b[1], nu && nv ? Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (nu * nv)))) : Math.PI]); }
    const gaps = []; if (Del && W > 0.05) { try { for (const cp of comps(cDiffEO(offLoops(base, 2 * W + 1), base))) { const ma = medialAxis([cp.outer, ...cp.holes], h, Del);
      /* « poils » de l'axe médian : branches qui finissent sur un sommet presque plat du motif (courbe découpée en segments) ; ce n'est ni un passage étroit ni un coin, l'anneau à W suffit */
      const hairM = c => { const e = [c[0], c[c.length - 1]].find(q => dBb(q[0], q[1]) < 0.05); if (!e) return false; let bd = Infinity, an = Math.PI; for (const v of VXb) { const d = Math.hypot(v[0] - e[0], v[1] - e[1]); if (d < bd) { bd = d; an = v[2]; } } if (!(bd < 0.15 && an > 150 * Math.PI / 180)) return false;
        let L = 0, R = 0; for (let i = 0; i < c.length; i++) { if (i) L += hyp(c[i - 1], c[i]); R = Math.max(R, dBb(c[i][0], c[i][1])); } return L < 3 * Math.max(0.2, R); };
      /* vrai passage étroit ou coin rentrant : le point est à égale distance de deux parties du bord qui se font face (pieds écartés de plus de 60°) ; sur une courbe découpée en segments, l'axe médian a des « poils » qui ne touchent qu'un côté */
      const twoSided = (x, y, r) => { let a0 = null, sp = 0; const lim = r + Math.max(0.02, 0.03 * r); for (let i = 0; i < SGb.length; i += 4) { const ax = SGb[i], ay = SGb[i + 1], dx = SGb[i + 2] - ax, dy = SGb[i + 3] - ay, l2 = dx * dx + dy * dy; let t = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = ax + t * dx - x, ey = ay + t * dy - y; if (ex * ex + ey * ey > lim * lim) continue; const an = Math.atan2(ey, ex); if (a0 === null) a0 = an; else { let d = Math.abs(an - a0); if (d > Math.PI) d = 2 * Math.PI - d; if (d > sp) sp = d; } } return sp > Math.PI / 3; };
      for (const c of ma) { if (hairM(c)) continue; let run = []; const flush = () => { if (run.length > 1) gaps.push(rdp3(run, 0.01)); run = []; };
        for (let i = 0; i < c.length; i++) { const a = i ? c[i - 1] : c[0], b = c[i], n = i ? Math.max(1, Math.ceil(hyp(a, b) / 0.25)) : 1;
          for (let j = i ? 1 : 0; j <= (i ? n : 0); j++) { const x = a[0] + (b[0] - a[0]) * (i ? j / n : 0), y = a[1] + (b[1] - a[1]) * (i ? j / n : 0), r = dBb(x, y); if (r < 0.97 * W && twoSided(x, y, r)) run.push([x, y, -(S1 + g.h(r))]); else flush(); } }
        flush(); } } } catch (e) { console.warn('COPO : passages étroits du mâle', e); } }
    /* 1.692 : morceaux de passage étroit en double (mêmes points, à 0,005 mm près) : plusieurs branches de l'axe médian aboutissent au même coin et donnaient chacune le même morceau,
       avec sa remontée et sa plongée (Gecko : jusqu'à trois fois au même point) */
    { const same = (a, b) => a.length === b.length && a.every((q, k) => Math.hypot(q[0] - b[k][0], q[1] - b[k][1]) < 0.005 && Math.abs(q[2] - b[k][2]) < 0.005), keep = [];
      for (const c of gaps) { const r = c.slice().reverse(); if (!keep.some(k => same(k, c) || same(k, r))) keep.push(c); } gaps.length = 0; gaps.push(...keep); }
    /* 1.693 : zone par zone. Chaque morceau du motif (anneau de la paroi) est fini, toutes ses passes puis ses passages étroits, avant de passer au plus proche.
       Avant : la paroi de tous les morceaux à la 1re passe, puis tous les passages étroits, puis tout à la 2e passe… (traversées et remontées en plus) */
    const emitGaps = (list, z) => { let prevGap = false; // enchaînement sans remonter seulement d'un morceau de passage étroit à un autre (pas depuis la paroi)
      for (const c of orderNN(list, (c, cur) => hyp(c[0], cur) <= hyp(c[c.length - 1], cur) ? c[0] : c[c.length - 1], mbc.x === null ? [0, 0] : [mbc.x, mbc.y])) { const cur = [mbc.x, mbc.y], P = hyp(c[0], cur) <= hyp(c[c.length - 1], cur) ? c : c.slice().reverse(), zz = q => Math.max(z, q[2]);
        const okLat = (A, B, zl) => { for (let k = 0; k <= 6; k++) { const x = A[0] + (B[0] - A[0]) * k / 6, y = A[1] + (B[1] - A[1]) * k / 6; if (zl < -(S1 + g.h(dBb(x, y))) - 1e-3) return false; } return true; }; // le cône reste hors du motif tout le long
        if (prevGap && mbc.x !== null && mbc.z < -1e-9 && hyp(P[0], cur) < 0.25 && okLat(cur, P[0], Math.max(mbc.z, zz(P[0])))) { /* 1.692 : morceau qui commence à moins de 0,25 mm (plusieurs bouts d'axe médian au fond du même coin) : on y passe sans remonter, à la moins profonde des deux hauteurs ; avant : remontée et plongée pour chacun (Gecko : jusqu'à trois fois au même coin) */
          const zl = Math.max(mbc.z, zz(P[0])); if (zl > mbc.z + 1e-9) mbc.g1(mbc.x, mbc.y, zl, o.feed); mbc.g1(P[0][0], P[0][1], zl, o.feed); if (zz(P[0]) < zl - 1e-9) mbc.g1(P[0][0], P[0][1], zz(P[0]), o.plunge); }
        else { mbc.approach(P[0][0], P[0][1], 0, o.plunge); mbc.g1(P[0][0], P[0][1], zz(P[0]), o.plunge); }
        for (let k = 1; k < P.length; k++) mbc.g1(P[k][0], P[k][1], zz(P[k]), o.feed); prevGap = true; } };
    const walls = ring(W), G = walls.map(l => ({ l, gaps: [] }));
    if (!G.length) { for (const z of zs) emitGaps(gaps, z); }
    else { for (const c of gaps) { const q = c[c.length >> 1]; let bi = 0, bd = Infinity; walls.forEach((l, i) => { const d = hyp(nearestPt(l, q), q); if (d < bd) { bd = d; bi = i; } }); G[bi].gaps.push(c); }
      const left = G.slice(); while (left.length) { const P0 = mbc.x === null ? [0, 0] : [mbc.x, mbc.y]; let bi = 0, bd = Infinity; left.forEach((g, i) => { const d = Math.min(hyp(nearestPt(g.l, P0), P0), ...g.gaps.map(c => Math.min(hyp(c[0], P0), hyp(c[c.length - 1], P0)))); if (d < bd) { bd = d; bi = i; } });
        const gz = left.splice(bi, 1)[0]; zs.forEach((z, k) => emitLoop(mbc, gz.l, 0, z, oc, k > 0)); for (const z of zs) emitGaps(gz.gaps, z); } } // passes de la paroi enchaînées sur place (plongée au même point), puis les passages étroits, passe par passe
    if (rc > 0) { const st = g.rho > 0 ? Math.min(fstepG, Math.max(0.2, 0.4 * W)) : Math.max(fstepC(th), 0.4 * W, 0.2), bb = bbox([{ pts: base.flat() }]), m = W + 4 * rc + 2, box = [[bb.x0 - m, bb.y0 - m], [bb.x1 + m, bb.y0 - m], [bb.x1 + m, bb.y1 + m], [bb.x0 - m, bb.y1 + m]], C = cDiffEO([box], offLoops(base, W));
      for (const rr of ringsIn(clrLeft(C, rc, st, offLoops(base, W + 2 * rc)), st, fix)) for (const l of rr) emitLoop(mbc, l, 0, -(S1 + maxD), oc, false); } // coins que la fraise de dégagement n'atteint pas
    mbc.up(M.safeZ); if (!mbc.m.length) throw new Error('Formes trop petites pour cette précision : réduisez la valeur.');
    return { noShift: true, moves: mbc.m, warns: ct ? [trf('Fonds plats et cadre vidés à la fraise « {n} » (parcours de dégagement) ; la fraise en V ne fait que la paroi du motif.', { n: ct.name })] : [], info: tr('paroi du motif') + ' · ' + zs.length + ' ' + tr(zs.length > 1 ? 'paliers' : 'palier') };
  }
function buildVcarve(p, tool, shapes, M) {
  shapes = vcSimpShapes(shapes);
  const Del = (typeof d3 !== 'undefined' && d3.Delaunay) ? d3.Delaunay : (typeof globalThis !== 'undefined' && globalThis.TestDelaunay);
  if (tool.type !== 'v') throw new Error('Le V-carving demande une fraise en V.');
  if (!Del) return buildVcarveRings(p, tool, shapes, M);
  const h = Math.min(2, Math.max(0.05, +p.vstep || 0.1)), warns = [];
  const { g, th, flute, maxD: mD } = vcMaxD(p, tool); let maxD = mD; const narrow = [];
  const S0 = Math.max(0, Math.min(+p.vstart || 0, maxD));
  const pass = +p.pass > 0 ? +p.pass : (+tool.pass || 0), lv = []; { const n = pass > 0 ? Math.max(1, Math.ceil((maxD - S0) / pass - 1e-6)) : 1; for (let k = 1; k < n; k++) lv.push(S0 + (maxD - S0) * k / n); lv.push(maxD); } // 1.574 : paliers de profondeur égale (4 mm en passes de 1,587 : 3 × 1,333 au lieu de 1,587 + 1,587 + 0,826)
  const cts = typeof S !== 'undefined' ? vcClrTools(p) : [], ct = cts[cts.length - 1] || null, rc = ct ? ct.dia / 2 : 0;
  const o = commonOpts(p, tool), fix = l => o.climb ? l : l.slice().reverse();
  const fstepG = g.rho > 0 ? coneFlatStep(g) : Math.max(0.1, 0.2 * th);
  /* 1.574 : réglages de l'outil (bibliothèque) : pas de la dernière passe pour le fond plat final, pas latéral pour les fonds des paliers intermédiaires */
  const stTool = stepBase(tool) * Math.max(0.05, 1 - (+tool.over || 0) / 100), stF = Math.max(0.005, +tool.stepF > 0 ? +tool.stepF : stepFDef(tool));
  if (p.vChamfer) { return buildVcarveChamfer({ Del, M, ct, fix, fstepG, g, h, maxD, o, p, pass, rc, shapes, th }); }
  const base = baseLoops(shapes); if (!base.length) throw new Error('Sélectionnez au moins une forme fermée.');
  const mb = new MB(M); let box_nCh = { v: 0 }, box_deepest = { v: 0 }, box_flat = { v: false }; const airRegs = [];
  const fstep = Math.max(0.1, 0.2 * th);
  for (const cp of orderNN(comps(base), c => centroid(c.outer))) { buildVcarveComp({ Del, M, S0, airRegs, box_deepest, box_flat, box_nCh, cp, ct, fix, fstep, fstepG, g, h, lv, maxD, mb, narrow, o, p, pass, rc, stF, stTool, th, tool }); }
  if (!box_nCh.v && !mb.m.some(m => m.z < -1e-6)) throw new Error('Formes trop petites pour cette précision : réduisez la valeur.'); // une forme ronde n'a pas d'axe médian (pas de coins) : seulement des anneaux
  if (narrow.length) warns.push(trf('{n} zone(s) plus étroite(s) que le bout de la fraise (Ø {w} mm) : non usinée(s), en rouge dans la vue 2D.', { n: narrow.length, w: fr(2 * g.rho, 2) }));
  if (box_flat.v) warns.push(ct ? trf('Fonds plats vidés à la fraise « {n} » (parcours de dégagement).', { n: ct.name }) : maxD < flute - 1e-9 ? 'Fond plat à ' + maxD.toFixed(2).replace('.', ',') + ' mm (profondeur max demandée).' : 'Fond plat imposé par la taille de la fraise (' + flute.toFixed(1).replace('.', ',') + ' mm max).');
  mb.up(M.safeZ);
  /* 1.692 : descentes dans le vide (point 3, Gecko) : le parcours de dégagement, placé AVANT celui-ci dans la liste (vérifié par le programme, sinon rien ne change), a vidé le fond plat jusqu'à la profondeur maximale.
     Une plongée qui commence au-dessus du brut, à un endroit où tout le cône de la fraise reste dans cette zone vidée, descend à la vitesse d'avance jusqu'à 0,5 mm du fond, puis plonge à la vitesse de plongée.
     Avant : toute la descente (4 mm et plus) à la vitesse de plongée, à chaque reprise d'un coin. */
  let nAir = 0;
  if (airRegs.length) { const zF = -maxD + 0.5, out = []; let px = null, py = null, pz = null;
    for (const m of mb.m) { const nx = m.x ?? px, ny = m.y ?? py, nz = m.z ?? pz;
      if (m.g === 1 && px !== null && Math.abs(nx - px) < 1e-9 && Math.abs(ny - py) < 1e-9 && nz < pz - 1e-6 && pz >= -1e-6 && nz < zF - 1e-6 && Math.abs((m.f || 0) - o.plunge) < 1e-9 && pipSet([nx, ny], airRegs)) {
        out.push({ ...m, z: zF, f: o.feed }); out.push({ ...m }); nAir++; }
      else out.push(m);
      px = nx; py = ny; pz = nz; }
    mb.m = out; if (nAir) warns.push(trf('{n} descentes à la vitesse d’avance dans les zones déjà vidées par le dégagement (plongée lente sur les 0,5 derniers mm) : usinez le dégagement avant ce parcours.', { n: nAir })); }
  return { narrow, moves: mb.m, warns, info: 'axe médian' + (lv.length > 1 ? ' · ' + lv.length + ' paliers' : '') + (S0 > 0 ? ' · départ ' + S0.toFixed(2).replace('.', ',') + ' mm' : '') + ' · prof. max ' + (-box_deepest.v).toFixed(2).replace('.', ',') + ' mm' };
}
// parcours de dégagement lié à un V-carve : poche à la fraise droite dans les zones où le V atteint sa profondeur maximale
function vcClrIds(p) { return (p.clrTools && p.clrTools.length ? p.clrTools.slice() : p.clrTool ? [p.clrTool] : []); }
function vcClrTools(p) { const seen = new Set(); return vcClrIds(p).map(id => S.tools.find(t => t.id === id && t.type === 'flat')).filter(Boolean).sort((a, b) => b.dia - a.dia).filter(t => { const k = t.dia.toFixed(3); if (seen.has(k)) return false; seen.add(k); return true; }); }
function vclrShapes(par) {
  const vt = S.tools.find(t => t.id === par.toolId); if (!vt || vt.type !== 'v') return { shapes: [], maxD: 0 };
  const { g, maxD } = vcMaxD(par.p, vt), loops = baseLoops(par.shapeIds.map(shapeById).filter(Boolean));
  return { shapes: offLoops(loops, -g.r(maxD)).map((l, i) => ({ id: 'vclr' + i, pts: l, closed: true })), maxD };
}
// reprise : « Après le parcours » ; « Faire un parcours… » ouvre la bibliothèque (grosse fraise) et créera une ébauche liée
document.addEventListener('change', e => { if (e.target.id !== 'fRestFrom' || !S.form) return; e.stopImmediatePropagation(); const v = e.target.value;
  if (v === '__pick') { e.target.value = S.form.restFrom || ''; $('#fRoughPick').click(); return; }
  S.form.restFrom = v; if (v !== '__new' && !(S.editTp && (S.tps.find(x => x.vclrOf === S.editTp) || {}).id === v)) S.form.roughTool = ''; restCopy(S.form); renderForm(); }, true);
// la reprise reprend d'abord la profondeur, la surépaisseur et son retrait du parcours de départ (modifiables ensuite)
function restCopy(F) { const src = S.tps.find(t => t.id === F.restFrom); if (!src || F._restCopied === src.id) return; F._restCopied = src.id; F.depth = src.p.depth; F.vstart = src.p.vstart || 0; const sa = allowNorm({ surc: src.p.surc, allow: src.p.allow, finish: src.p.finish }); F.surc = sa.surc; F.allow = sa.allow || 0; F.finish = sa.finish || 'none'; }
function restLink(tp) { const c = tp.p && tp.p.roughTool && S.tps.find(x => x.vclrOf === tp.id); if (c && tp.p.restFrom !== c.id) { tp.p.restFrom = c.id; if (S.form && S.editTp === tp.id) { S.form.restFrom = c.id; S.form._restCopied = c.id; } } }
function vclrSync(tp) {
  const kids = S.tps.filter(x => x.vclrOf === tp.id).sort((a, b) => (a.clrIdx || 0) - (b.clrIdx || 0));
  const T = tp.type === 'vcarve' ? (tp.p.clrExt ? [] : vcClrTools(tp.p)) : tp.type === 'pocket' && tp.p.roughTool ? [S.tools.find(t => t.id === tp.p.roughTool)].filter(Boolean) : [];
  for (const c of kids.slice(T.length)) S.tps = S.tps.filter(x => x !== c);
  const cs = T.map((t, k) => { let c = kids[k]; if (!c) { c = { id: uid(), type: 'pocket', shapeIds: [], vclrOf: tp.id, toolId: t.id, p: { ...newForm(), type: 'pocket', allow: 0, zrel: 1 }, visible: true, face: tp.face }; const i = S.tps.indexOf(tp); S.tps.splice(i < 0 ? S.tps.length : i, 0, c); }
    c.clrIdx = k; c.toolId = t.id; if (c.nameAuto !== false) c.name = tpAutoName(tp.type === 'pocket' ? 'rough' : 'clr', tpnLayer(tp.shapeIds, tp.relIds), t, tp.face, c); return c; });
  cs.forEach(computeTP);
}
// garder les parcours liés comme parcours indépendants (suppression ou renommage du parcours principal) : vrais vecteurs, réglages figés
function vclrDetach(par) {
  const kids = S.tps.filter(x => x.vclrOf === par.id).sort((a, b) => (a.clrIdx || 0) - (b.clrIdx || 0)); if (!kids.length) return 0;
  let ids = (par.shapeIds || []).slice();
  if (par.type === 'vcarve') { const lay = (S.shapes.find(x => x.id === ids[0]) || {}).layer, sh = vclrShapes(par).shapes.map(v => mkShape(nodesFromPts(v.pts), true, lay ? { layer: lay } : undefined)).filter(Boolean); ids = sh.map(x => x.id); }
  for (const c of kids) { c.shapeIds = ids.slice(); c.ownShapes = par.type === 'vcarve'; delete c.vclrOf; delete c.clrIdx; c.p = { ...c.p }; }
  if (par.type === 'vcarve') par.p = { ...par.p, clrExt: true }; else par.p = { ...par.p, roughTool: '', restFrom: kids[kids.length - 1].id };
  return kids.length;
}

// ---------- USINAGE DU RELIEF (ébauche par niveaux, finition en balayage) ----------
// surface compensée : pour chaque nœud, Z le plus bas de la pointe sans entamer le relief (max sur l'empreinte de l'outil)
// courbes de niveau d'une grille (marching squares) : cellules qui touchent le masque ; polylignes ouvertes ou fermées
function isoLines(V, Mk, nx, ny, cx, cy, lev) {
  const P = new Map(), A = new Map(), add = (k1, k2) => { (A.get(k1) || A.set(k1, []).get(k1)).push(k2); (A.get(k2) || A.set(k2, []).get(k2)).push(k1); };
  const pt = (key, ia, ib) => { if (!P.has(key)) { const va = V[ia], vb = V[ib], t = Math.max(0, Math.min(1, (lev - va) / ((vb - va) || 1e-12))), xa = (ia % nx) * cx, ya = Math.floor(ia / nx) * cy, xb = (ib % nx) * cx, yb = Math.floor(ib / nx) * cy; P.set(key, [xa + (xb - xa) * t, ya + (yb - ya) * t]); } return key; };
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const c0 = j * nx + i, c1 = c0 + 1, c2 = c0 + nx + 1, c3 = c0 + nx; if (!(Mk[c0] || Mk[c1] || Mk[c2] || Mk[c3])) continue; // cellule touchant la limite : les nœuds hors limite valent le fond
    const b0 = V[c0] > lev, b1 = V[c1] > lev, b2 = V[c2] > lev, b3 = V[c3] > lev; if (b0 === b1 && b1 === b2 && b2 === b3) continue;
    const e = []; if (b0 !== b1) e[0] = pt('b' + c0, c0, c1); if (b1 !== b2) e[1] = pt('l' + c1, c1, c2); if (b2 !== b3) e[2] = pt('b' + c3, c3, c2); if (b3 !== b0) e[3] = pt('l' + c0, c0, c3);
    const ks = [0, 1, 2, 3].filter(k => e[k] !== undefined);
    if (ks.length === 2) add(e[ks[0]], e[ks[1]]);
    else if (ks.length === 4) { const ctr = (V[c0] + V[c1] + V[c2] + V[c3]) / 4 > lev; if (b0 === ctr) { add(e[0], e[1]); add(e[2], e[3]); } else { add(e[3], e[0]); add(e[1], e[2]); } } }
  const out = [], seen = new Set(), walk = s0 => { const pl = [s0]; seen.add(s0); let prev = null, cur = s0; while (true) { const nb = (A.get(cur) || []).find(k => k !== prev && !seen.has(k)); if (nb === undefined) { const back = (A.get(cur) || []).includes(s0) && pl.length > 2; if (back) pl.push(s0); break; } pl.push(nb); seen.add(nb); prev = cur; cur = nb; } return pl.map(k => P.get(k)); };
  for (const [k, nb] of A) if (nb.length === 1 && !seen.has(k)) out.push(walk(k));
  for (const k of A.keys()) if (!seen.has(k)) out.push(walk(k));
  return out.filter(pl => pl.length > 1);
}
const CUT_HOLE_CW = false; // sens des contours de détourage (vérifié sur un carré : comme le profil extérieur en avalant)
/* 1.707 (issues 122, 123) : usinage rotatif 3D à 360° d'un modèle STL tourné sur l'axe A (comme DeskProto), dans un projet rotatif.
   Le modèle est placé sur l'axe du cylindre : son axe long suit l'axe du cylindre (X ou Y du projet), centré dans sa section ; sa longueur est celle du relief dans l'onglet Relief.
   Pour chaque angle φ, le modèle est tourné pour que la direction φ soit vers le haut ; une bande de carte de hauteurs (largeur de la fraise) donne, comme en 3D à plat,
   le rayon le plus bas où peut descendre le bout de la fraise le long de l'axe (forme de la fraise prise en compte). Les mouvements sont écrits « déroulés » (le long de l'axe,
   le long de la circonférence du brut, profondeur sous la surface du brut) : COPO les enroule ensuite en A comme les autres parcours rotatifs.
   Finition : lignes le long de l'axe, en aller-retour, angle après angle. Ébauche : par couches cylindriques, seulement là où il reste de la matière. */
/* 1.709 (issue 8) : parcours « Moulure », comme celui d'Aspire : une section (profil ouvert, le dernier vecteur sélectionné) balayée le long d'un ou plusieurs rails,
   sans relief 3D. Le début du profil est posé sur le rail ; sa distance horizontale au début = décalage depuis le rail, sa hauteur = profondeur (le haut du profil au
   dessus du brut, plus le décalage Z). Section calculée à la fraise près (forme de la fraise, prolongée aux bouts) ; chaque passe = rail décalé à la distance de la
   fraise, à sa hauteur. Finition : passes du haut vers le bas du profil (une passe après sa voisine plus haute), aller-retour sur un rail ouvert ; ébauche : paliers en Z,
   bandes vidées en passes parallèles au rail, en laissant la surépaisseur. */
function buildMoulding(p, tool, shapes, M) {
  const open = shapes.filter(s => !s.closed && s.pts && s.pts.length > 1); if (!open.length) throw new Error(tr('Moulure : sélectionnez le ou les rails puis, en dernier, le profil (une ligne ouverte).'));
  const prof = open[open.length - 1], rails = shapes.filter(s => s !== prof && s.pts && s.pts.length > 1); if (!rails.length) throw new Error(tr('Moulure : il manque le rail (vecteur que suit la moulure). Sélectionnez le rail, puis le profil en dernier.'));
  const fin = p.mlOp !== 'rough', D = +tool.dia, R0 = Math.max(0.05, D / 2), g = { h: toolProfH(tool) }, warns = [], side = p.mlSide === 'left' ? 'left' : 'right', sharp = !!p.mlSharp;
  const allow = fin ? 0 : Math.max(0, +p.mlAllow || 0), stepPct = +p.mlStep || (fin ? 10 : 40), step = Math.max(0.02, stepBase(tool) * stepPct / 100), zOff = +p.mlZ || 0;
  const off = p.mlOff === '' || p.mlOff == null ? R0 * 1.1 : Math.max(0, +p.mlOff || 0);
  /* section : d = distance au rail (depuis le début du profil), z = hauteur (haut du profil à 0 + décalage) */
  const P0 = prof.pts[0], PE = prof.pts[prof.pts.length - 1], sx = PE[0] >= P0[0] ? 1 : -1; let ymax = -Infinity; for (const q of prof.pts) if (q[1] > ymax) ymax = q[1];
  const sec = []; for (let i = 0; i < prof.pts.length; i++) { const a = prof.pts[i], b = prof.pts[i + 1]; const pa = [sx * (a[0] - P0[0]), a[1] - ymax + zOff]; sec.push(pa); if (!b) break; const pb = [sx * (b[0] - P0[0]), b[1] - ymax + zOff], n = Math.ceil(Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) / 0.02); for (let k = 1; k < n; k++) sec.push([pa[0] + (pb[0] - pa[0]) * k / n, pa[1] + (pb[1] - pa[1]) * k / n]); }
  let dmin = Infinity, dmax = -Infinity, zlo = 0; for (const q of sec) { if (q[0] < dmin) dmin = q[0]; if (q[0] > dmax) dmax = q[0]; if (q[1] < zlo) zlo = q[1]; }
  if (!(dmax - dmin > 0.05)) throw new Error(tr('Moulure : le profil doit avoir une largeur (il est vertical).'));
  if (-zlo > (+S.stock.t || 0) + 1e-6) warns.push(trf('Le profil descend à {z} mm, plus que l’épaisseur du brut ({t} mm).', { z: fr(-zlo, 2), t: fr(+S.stock.t || 0, 2) }));
  const zS = sec[0][1], zE = sec[sec.length - 1][1], dS = sec[0][0], dE = sec[sec.length - 1][0];
  for (let k = 1; k <= Math.ceil((R0 + off + allow) / 0.05) + 1; k++) { sec.push([dS + k * 0.05 * Math.sign(dS - dE || -1), zS]); sec.push([dE + k * 0.05 * Math.sign(dE - dS || 1), zE]); } // prolongé à plat aux deux bouts
  sec.sort((a, b) => a[0] - b[0]); const sd = sec.map(q => q[0]);
  const lowerB = v => { let lo = 0, hi = sd.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sd[m] < v) lo = m + 1; else hi = m; } return lo; };
  const zTip = (dc, al) => { const RR = R0 + al; let m = -Infinity; for (let i = lowerB(dc - RR); i < sec.length && sec[i][0] <= dc + RR; i++) { const dd = Math.max(0, Math.abs(sec[i][0] - dc) - al), z = sec[i][1] + al - g.h(Math.min(R0, dd)); if (z > m) m = z; } return Math.min(0, m); };
  const c0 = Math.min(dS, dE) - off, c1 = Math.max(dS, dE) + off, nF = Math.max(2, Math.ceil((c1 - c0) / 0.02) + 1), FD = [], FZ = [];
  for (let i = 0; i < nF; i++) { const dc = c0 + (c1 - c0) * i / (nF - 1); FD.push(dc); FZ.push(zTip(dc, allow)); }
  /* chemins d'une passe : le rail décalé de dc du côté du profil (fermé : extérieur à droite du sens trigonométrique) */
  const railPaths = (r, dc) => { if (r.closed) { let L = r.pts.slice(); if (area(L) < 0) L.reverse(); const sg = side === 'right' ? 1 : -1, dd = sg * dc; if (Math.abs(dd) < 1e-6) return [L.concat([L[0]])]; return loopsOf(cOffsetJ([toCP(L)], dd, sharp)).map(l => { if (area(l) < 0) l = l.slice().reverse(); return l.concat([l[0]]); }); }
    if (Math.abs(dc) < 1e-6) return [r.pts.slice()]; const sd2 = dc > 0 ? side : (side === 'right' ? 'left' : 'right'); return [sideOffset(r.pts, Math.abs(dc), sd2, sharp)]; };
  const mb = new MB(M), feed = +tool.feed || 1000, plunge = +tool.plunge || feed / 3; let nP = 0, zmin = 0;
  const nearStart = (L, at, closed) => { if (!at) return L; if (!closed) { const a = Math.hypot(L[0][0] - at[0], L[0][1] - at[1]), b = Math.hypot(L[L.length - 1][0] - at[0], L[L.length - 1][1] - at[1]); return b < a ? L.slice().reverse() : L; }
    let bi = 0, bd = Infinity; for (let i = 0; i < L.length - 1; i++) { const d = Math.hypot(L[i][0] - at[0], L[i][1] - at[1]); if (d < bd) { bd = d; bi = i; } } const C = L.slice(0, -1); const R = C.slice(bi).concat(C.slice(0, bi)); R.push(R[0]); return R; };
  let zTopMat = 0; const run = (L, z, at, near, lift) => { /* une passe à la hauteur z ; liaison courte (voisine) : on remonte de lift, on se décale, on redescend ; sinon dégagement */
    const S0 = L[0]; if (mb.x !== null && near && at) { const zu = Math.min(M.clearZ, Math.max(mb.z, z) + lift); mb.g1(mb.x, mb.y, zu, plunge); mb.g1(S0[0], S0[1], zu, feed); mb.g1(S0[0], S0[1], z, plunge); }
    else { if (mb.x !== null) mb.up(M.clearZ); mb.approach(S0[0], S0[1], Math.max(z, Math.min(0, zTopMat)), plunge); mb.g1(S0[0], S0[1], z, plunge); } // descente en vitesse de plongée depuis le dessus de la matière
    for (let i = 1; i < L.length; i++) mb.g1(L[i][0], L[i][1], z, feed); nP++; if (z < zmin) zmin = z; };
  for (const r of rails) {
    if (fin) {
      /* postes le long du profil : pas mesuré sur la surface (pas variable) ou à l'horizontale */
      const st = [0]; let acc = 0; for (let i = 1; i < nF; i++) { acc += p.mlVary === false ? FD[i] - FD[i - 1] : Math.hypot(FD[i] - FD[i - 1], FZ[i] - FZ[i - 1]); if (acc >= step - 1e-9) { st.push(i); acc = 0; } } if (st[st.length - 1] !== nF - 1) st.push(nF - 1);
      const zs = st.map(i => FZ[i]), tolZ = Math.max(0.02, step * 0.1), done = new Uint8Array(st.length); let last = -9, at = null, fw = true;
      /* 1.729 (issue 8) : une passe est prête si c'est un sommet du profil, ou si une voisine est déjà faite (qu'elle monte ou qu'elle descende : elle n'enlève qu'une bande d'un côté) ; seule la 1re passe d'une zone part d'un sommet, puis la fraise balaie le profil sans revenir en haut */
      const ready = k => { const a = k > 0 ? zs[k - 1] : -Infinity, b = k + 1 < zs.length ? zs[k + 1] : -Infinity; return (a <= zs[k] + tolZ && b <= zs[k] + tolZ) || (k > 0 && done[k - 1]) || (k + 1 < zs.length && done[k + 1]); };
      for (let left = st.length; left > 0; left--) { let cand = []; for (let k = 0; k < st.length; k++) if (!done[k] && ready(k)) cand.push(k); if (!cand.length) for (let k = 0; k < st.length; k++) if (!done[k]) cand.push(k);
        const nb = cand.filter(k => Math.abs(k - last) === 1); let k; if (nb.length) k = nb[0]; else { let zt = -Infinity; for (const q of cand) if (zs[q] > zt) { zt = zs[q]; k = q; } }
        done[k] = 1; const z = zs[k]; if (z > -1e-4) { last = k; continue; } // au ras du brut : rien à couper
        for (const L0 of railPaths(r, FD[st[k]])) { if (L0.length < 2) continue; const L = nearStart(L0, at, r.closed); run(L, z, at, Math.abs(k - last) === 1, Math.max(step, 0.5)); at = L[L.length - 1]; }
        last = k; } }
    else {
      const pass = Math.max(0.1, p.pass === '' || p.pass == null ? (+tool.pass || D / 2) : +p.pass); let lo = 0; for (const z of FZ) if (z < lo) lo = z; const lv = []; for (let z = -pass; z > lo + 1e-6; z -= pass) lv.push(z); if (lo < -1e-6) lv.push(lo);
      let at = null;
      const zAtD = dc => { const t = (dc - c0) / (c1 - c0) * (nF - 1), i = Math.max(0, Math.min(nF - 2, Math.floor(t))), f = t - i; return Math.max(FZ[i], FZ[i + 1]) + 0 * f; }; // jamais sous la section (plus haut des deux échantillons voisins)
      lv.forEach((zk, ki) => { zTopMat = ki ? lv[ki - 1] : 0; const iv = []; let a0 = -1; for (let i = 0; i <= nF; i++) { const cut = i < nF && FZ[i] < zTopMat - 0.01; /* reste de la matière sous le palier précédent */ if (cut && a0 < 0) a0 = i; if (!cut && a0 >= 0) { iv.push([a0, i - 1]); a0 = -1; } }
        for (const [i0, i1] of iv) { const a = FD[i0], b = FD[i1], n = Math.max(0, Math.ceil((b - a) / step - 1e-9)), ds = []; for (let k = 0; k <= n; k++) ds.push(n ? a + (b - a) * k / n : (a + b) / 2);
          let first = true; for (const dc of ds) { for (const L0 of railPaths(r, dc)) { if (L0.length < 2) continue; const L = nearStart(L0, at, r.closed); run(L, Math.max(zk, zAtD(dc)), at, !first, 0); at = L[L.length - 1]; first = false; } } } }); }
    mb.up(M.clearZ);
  }
  if (!nP) throw new Error(tr('Moulure : rien à usiner (le profil est au-dessus du brut ? vérifiez le décalage Z).'));
  const info = trf('Moulure : {n} passes · profil {w} mm de large, {h} mm de profondeur · {r} rail(s).', { n: nP, w: fr(Math.abs(dE - dS), 1), h: fr(-zlo, 2), r: rails.length });
  return { moves: mb.m, warns, info, stats: { min: zmin } };
}
/* 1.775 : mouvements rotatifs sur plusieurs tours (coordonnée enroulée au-delà d'un tour) → position dans le cylindre déroulé, pour la vue et la simulation :
   coupés tous les 5° (la vue 3D les pose sur le cylindre) et à la couture (la fraise y remonte en g0 marqué sm, que la vue 2D ne dessine pas) */
function rotWrapDm(mv, alongX, Lc, top) { const K = alongX ? 'y' : 'x', w = v => v - Math.floor(v / Lc) * Lc, out = [], stepV = Lc / 72; let p = null;
  for (const m of mv) { if (m.x == null) { out.push(m); continue; } if (!p) { out.push({ ...m, [K]: w(m[K]) }); p = m; continue; }
    if (m.g !== 1) { out.push({ ...m, [K]: w(m[K]) }); p = m; continue; }
    const n = Math.max(1, Math.ceil(Math.abs(m[K] - p[K]) / stepV)); let a = p;
    for (let k = 1; k <= n; k++) { const t = k / n, q = { ...m, x: p.x + (m.x - p.x) * t, y: p.y + (m.y - p.y) * t, z: p.z + (m.z - p.z) * t }, fa = Math.floor(a[K] / Lc), fq = Math.floor(q[K] / Lc);
      if (fa !== fq) { const vb = (q[K] > a[K] ? fq : fa) * Lc, ts = (vb - a[K]) / (q[K] - a[K]), b = { ...m, x: a.x + (q.x - a.x) * ts, y: a.y + (q.y - a.y) * ts, z: a.z + (q.z - a.z) * ts }, up = q[K] > a[K], zt = Math.max(b.z, top);
        out.push({ ...b, [K]: up ? Lc : 0 }); out.push({ g: 0, x: b.x, y: b.y, z: zt, [K]: up ? Lc : 0 }); out.push({ g: 0, x: b.x, y: b.y, z: zt, [K]: up ? 0 : Lc, sm: 1 }); out.push({ ...b, f: +m.f || undefined, [K]: up ? 0 : Lc }); }
      out.push({ ...q, [K]: w(q[K]) }); a = q; } p = m; }
  return out; }
/* 1.775 : filetage autour de l'axe (projet rotatif) : hélice exacte (X et A ensemble, une ligne G1 par passe), sur la longueur des vecteurs sélectionnés ; passes radiales de plus en plus fines, une passe dans un sens, la suivante dans l'autre */
function buildRotThread(p, tool, shapes, M) {
  const st = S.stock, RT = st.rotary || {}, alongX = RT.axis !== 'y', Dw = +st.t || 0, Rs = Dw / 2, Lax = alongX ? st.w : st.h, Lc = alongX ? st.h : st.w, warns = [];
  if (!(Rs > 0)) throw new Error(tr('Diamètre du brut nul.'));
  if (!tool || !['v', 'engrave', 'taper', 'ball', 'flat', 'thread'].includes(tool.type)) throw new Error(tr('Filetage autour de l’axe : prenez une fraise en V (60° pour un filet métrique), hémisphérique ou droite.'));
  let ua = Infinity, ub = -Infinity; for (const s of shapes) for (const q of s.pts || []) { const u = alongX ? q[0] : q[1]; if (u < ua) ua = u; if (u > ub) ub = u; }
  if (!(ub > ua)) throw new Error(tr('Filetage autour de l’axe : sélectionnez un vecteur (rectangle ou trait) qui couvre la longueur à fileter le long de l’axe.'));
  ua = Math.max(0, ua); ub = Math.min(Lax, ub); const P = +p.thPitch; if (!(P > 0)) throw new Error(tr('Indiquez le pas du filet.'));
  if (ub - ua < P) throw new Error(tr('Filetage autour de l’axe : la longueur à fileter est plus courte que le pas.'));
  const depth = +p.depth; if (!(depth > 0)) throw new Error(tr('Indiquez la profondeur du filet.'));
  const NS = Math.max(1, Math.min(8, Math.round(+p.thStarts || 1))), lead = P * NS, RH = p.thHand !== 'L', n = Math.max(1, Math.min(10, Math.round(+p.thPasses || 1))), dTot = depth + Math.max(0, +p.thClear || 0);
  const Dn = +p.thD > 0 ? +p.thD : Dw, zTop = Dn / 2 - Rs; if (Dn > Dw + 1e-6) warns.push(trf('Le diamètre du filet (Ø{d}) dépasse celui du brut (Ø{b}) : le haut du filet sera rogné.', { d: fr(Dn, 2), b: fr(Dw, 2) }));
  const dvdu = (RH ? 1 : -1) * Lc / lead, XY = (u, v) => alongX ? [u, v] : [v, u], mb = new MB(M), feed = +tool.feed || 1000, plunge = +tool.plunge || feed / 3;
  const g1 = (u, v, z, f) => { const [x, y] = XY(u, v); mb.g1(x, y, z, f); }, at = (u, v, z) => { const [x, y] = XY(u, v); mb.approach(x, y, Math.max(zTop, z), plunge); if (z < Math.max(zTop, z) - 1e-9) mb.g1(x, y, z, plunge); };
  const lv = []; for (let k = 1; k <= n; k++) lv.push(dTot * Math.sqrt(k / n)); /* passes de section à peu près égale : la première est la plus profonde */
  let side = 0; /* 0 : côté ua, 1 : côté ub */
  for (let s = 0; s < NS; s++) { const v0 = s * Lc / NS, vOf = u => v0 + (u - ua) * dvdu;
    lv.forEach((d, k) => { const z = zTop - d, uS = side ? ub : ua, uE = side ? ua : ub;
      if (!k) at(uS, vOf(uS), z); else g1(uS, vOf(uS), z, plunge);
      g1(uE, vOf(uE), z, feed); side = 1 - side; });
    mb.up(M.clearZ); }
  mb.up(M.safeZ);
  const ang = +tool.angle || 0, isV = ['v', 'engrave', 'taper', 'thread'].includes(tool.type), wTop = isV ? 2 * dTot * Math.tan(ang / 2 * Math.PI / 180) + (+tool.flat || 0) : tool.type === 'flat' ? tool.dia : 2 * Math.sqrt(Math.max(0, dTot * (tool.dia - dTot)));
  if (isV && Math.abs(ang - 60) > 0.5) warns.push(trf('Fraise en V de {a}° : les flancs du filet seront à {a}° (filet métrique ISO : 60°).', { a: fr(ang, 0) }));
  if (tool.type === 'ball') warns.push(tr('Fraise hémisphérique : fond de filet rond (filet rond, filet à bois).'));
  if (tool.type === 'flat') warns.push(tr('Fraise droite : filet carré, aussi large que la fraise.'));
  if (wTop > P - 0.02) warns.push(trf('À cette profondeur, la fraise coupe {w} mm de large pour un pas de {p} mm : les filets voisins se rejoignent et le sommet du filet disparaît. Réduisez la profondeur.', { w: fr(wTop, 2), p: fr(P, 2) }));
  warns.push(tr('Hélice : X et A bougent ensemble. Selon le contrôleur, l’avance F est appliquée à un mélange de mm et de degrés : vérifiez la vitesse réelle au premier essai. Vérifiez aussi le sens du filet sur une chute : il dépend du sens de rotation de votre axe A.'));
  const info = trf('Filetage autour de l’axe : Ø{d} au pas de {p} mm{h}, {t} tours sur {l} mm, profondeur {z} mm en {n} passe(s){s}.', { d: fr(Dn, 2).replace(/,?0+$/, ''), p: String(+P.toFixed(3)).replace('.', ','), h: RH ? '' : ' ' + tr('à gauche'), t: fr((ub - ua) / lead, 1), l: fr(ub - ua, 1), z: fr(dTot, 2), n, s: NS > 1 ? ' · ' + NS + ' ' + tr('filets') : '' });
  return { moves: mb.m, dmoves: rotWrapDm(mb.m, alongX, Lc, 0.5), warns, info }; }
function buildRot3d(p, tool, M) {
  const st = S.stock, RT = st.rotary || {}, alongX = RT.axis !== 'y', Dw = +st.t || 0, Rs = Dw / 2, Lax = alongX ? st.w : st.h, Lc = alongX ? st.h : st.w;
  if (!(Rs > 0)) throw new Error(tr('Diamètre du brut nul.'));
  const sel = Array.isArray(p.rlItems) ? p.rlItems : null, it = S.relief.items.find(i => i.visible && i.kind === 'stl' && relMesh[i.id] && (!sel || sel.includes(i.id)));
  if (!it) throw new Error(tr('Usinage autour de l’axe : il faut un relief STL (modèle 3D) coché dans « Reliefs à usiner ».'));
  const fin = p.rlOp === 'finish', D = tool.dia, g = { h: toolProfH(tool) }, R0 = Math.max(0.05, D / 2), allow = fin ? 0 : Math.max(0, +p.rlAllow || 0), warns = [];
  const step = Math.max(0.02, stepBase(tool) * (+p.rlStep || (fin ? 10 : 40)) / 100), core = Math.max(0, (p.rlCore === '' || p.rlCore == null ? 6 : +p.rlCore) / 2);
  /* sommets du modèle dans l'orientation de l'onglet Relief (∠X, ∠Y), puis à l'échelle et sur l'axe */
  const T = relMesh[it.id], f0 = STL_OR[it.orient || 'z'] || STL_OR.z, ax = (+it.rx || 0) * Math.PI / 180, ay = (+it.ry || 0) * Math.PI / 180, cxr = Math.cos(ax), sxr = Math.sin(ax), cyr = Math.cos(ay), syr = Math.sin(ay), n = T.length / 9;
  const V = new Float64Array(T.length); let b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let k = 0; k < n * 3; k++) { let [x, y, z] = f0(T[k * 3], T[k * 3 + 1], T[k * 3 + 2]); [y, z] = [y * cxr - z * sxr, y * sxr + z * cxr]; [x, z] = [x * cyr + z * syr, -x * syr + z * cyr]; V[k * 3] = x; V[k * 3 + 1] = y; V[k * 3 + 2] = z; for (let a = 0; a < 3; a++) { const v = V[k * 3 + a]; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; } }
  const ia = alongX ? 0 : 1, ip = alongX ? 1 : 0, sc = (alongX ? it.w : it.h) / Math.max(1e-9, b[ia + 3] - b[ia]), ca = (b[ia] + b[ia + 3]) / 2, cp = (b[ip] + b[ip + 3]) / 2, cq = (b[2] + b[5]) / 2, uc = alongX ? it.x : it.y;
  const U = new Float64Array(n * 3), P = new Float64Array(n * 3), Q = new Float64Array(n * 3); let Rm = 0;
  for (let k = 0; k < n * 3; k++) { U[k] = uc + (V[k * 3 + ia] - ca) * sc; P[k] = (V[k * 3 + ip] - cp) * sc; Q[k] = (V[k * 3 + 2] - cq) * sc; const r = Math.hypot(P[k], Q[k]); if (r > Rm) Rm = r; }
  const um0 = uc - (b[ia + 3] - b[ia]) * sc / 2, um1 = uc + (b[ia + 3] - b[ia]) * sc / 2;
  if (Rm > Rs + 1e-6) warns.push(trf('Le modèle dépasse le brut : Ø {m} mm pour un brut de Ø {d} mm (il sera rogné). Réduisez le relief ou agrandissez le diamètre du brut.', { m: fr(2 * Rm, 1), d: fr(Dw, 1) }));
  const u0 = Math.max(0, um0 - R0), uW = um1 + R0, u1 = uW <= Lax ? uW : p.rlPastEnd !== false ? Math.min(uW, Lax + R0) + 1 : Lax; /* 1.791 : la fraise peut dépasser le bout du brut (côté X ou Y maxi, dans le vide) pour finir la face du bout ; le côté 0 (mandrin) reste borné */ if (!(u1 > u0)) throw new Error(tr('Le modèle est en dehors de la longueur du brut.'));
  /* grille : pas le long de l'axe, bande latérale de la largeur de la fraise */
  const c = Math.max(0.08, Math.min(0.35, R0 / 6, step / 2)), nu = Math.max(2, Math.ceil((u1 - u0) / c) + 1), cu = (u1 - u0) / (nu - 1), nl = Math.ceil((R0 + c) / c), NL = 2 * nl + 1, latMax = (nl + 0.5) * c;
  const OFF = []; for (let dl = -nl; dl <= nl; dl++) for (let di = -Math.ceil(R0 / cu); di <= Math.ceil(R0 / cu); di++) { const d = Math.hypot(di * cu, dl * c); if (d <= R0 + 1e-9) OFF.push([di, dl, g.h(d)]); }
  const rad = (phi, out) => { /* rayon le plus bas du bout de la fraise le long de l'axe, à l'angle phi */
    const sn = Math.sin(phi), cs = Math.cos(phi), Hs = new Float32Array(nu * NL).fill(-Infinity);
    for (let t = 0; t < n; t++) { const o = t * 3; let lmin = Infinity, lmax = -Infinity; const A = [], Lt = [], Ut = [];
      for (let v = 0; v < 3; v++) { const p_ = P[o + v], q_ = Q[o + v], l = p_ * cs - q_ * sn; A.push(p_ * sn + q_ * cs); Lt.push(l); Ut.push((U[o + v] - u0) / cu); if (l < lmin) lmin = l; if (l > lmax) lmax = l; }
      if (lmax < -latMax || lmin > latMax) continue;
      const ax_ = Ut[0], ay_ = Lt[0] / c + nl, bx = Ut[1], by = Lt[1] / c + nl, qx = Ut[2], qy = Lt[2] / c + nl, den = (by - qy) * (ax_ - qx) + (qx - bx) * (ay_ - qy); if (Math.abs(den) < 1e-12) continue;
      const i0 = Math.max(0, Math.ceil(Math.min(ax_, bx, qx) - 1e-9)), i1 = Math.min(nu - 1, Math.floor(Math.max(ax_, bx, qx) + 1e-9)), j0 = Math.max(0, Math.ceil(Math.min(ay_, by, qy) - 1e-9)), j1 = Math.min(NL - 1, Math.floor(Math.max(ay_, by, qy) + 1e-9));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const l1 = ((by - qy) * (i - qx) + (qx - bx) * (j - qy)) / den, l2 = ((qy - ay_) * (i - qx) + (ax_ - qx) * (j - qy)) / den, l3 = 1 - l1 - l2; if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue; const z = l1 * A[0] + l2 * A[1] + l3 * A[2], q = i * NL + j; if (z > Hs[q]) Hs[q] = z; } }
    for (let i = 0; i < nu; i++) { let m = core; for (const [di, dl, h] of OFF) { const ii = i + di; if (ii < 0 || ii >= nu) continue; const z = Hs[ii * NL + nl + dl] - h; if (z > m) m = z; } out[i] = Math.min(Rs + 1, m); } };
  if (p.rlIdx) return rotIdx();
  /* 1.714 (issue 122) : faces indexées (4 axes « 3+1 ») : A bloqué sur chaque angle, la fraise reste verticale et se décale sur l'axe linéaire latéral ;
     elle descend dans les creux que le tour complet ne voit pas (intérieur des bras d'une statuette). Mouvements machine : x/y = linéaires (latéral sans origine,
     0 = plan de l'axe), a = angle déroulé (comme y du tour complet), z = hauteur − rayon du brut ; dmoves = position du bout dans le cylindre déroulé (vue, simulation).
     Reprise : seulement là où le centre de la fraise descend plus bas que le tour complet avec la même fraise (même rayon, même angle). */
  function rotIdx() {
    const NF = Math.max(1, Math.min(24, Math.round(+p.rlIdxN || 4))), a0 = (+p.rlIdxA || 0) * Math.PI / 180, fl = +tool.flen || 0, rsh = Math.max(R0, (+tool.shank || 0) / 2), restOnly = p.rlIdxRest === true;
    const Wl = Math.min(Rs, Rm + R0 + c), nlf = Math.ceil(Wl / c), NLf = 2 * nlf + 1, lat = jl => (jl - nlf) * c;
    const nW = Math.min(720, Math.max(90, Math.ceil(2 * Math.PI * Math.max(Rm, 1) / Math.max(0.3, R0 / 2)))), RW = []; for (let j = 0; j < nW; j++) { const a = new Float32Array(nu); rad(j / nW * 2 * Math.PI, a); RW.push(a); }
    const tipW = (i, ph) => { let t = ph / (2 * Math.PI) * nW; t = ((t % nW) + nW) % nW; const j0 = Math.floor(t) % nW, f = t - Math.floor(t), j1 = (j0 + 1) % nW; return RW[j0][i] * (1 - f) + RW[j1][i] * f; };
    const OFF2 = []; if (fl > 0) for (let dl = -Math.ceil(rsh / c); dl <= Math.ceil(rsh / c); dl++) for (let di = -Math.ceil(rsh / cu); di <= Math.ceil(rsh / cu); di++) if (Math.hypot(di * cu, dl * c) <= rsh + 1e-9) OFF2.push([di, dl]);
    const under = p.rlUnder ? Math.max(0, p.rlUnderD === '' || p.rlUnderD == null ? R0 : +p.rlUnderD || 0) : 0; /* 1.776 : la fraise peut descendre sous le plan de l'axe (flancs finis jusqu'en bas), sans toucher le noyau */
    const hFl = l => { const R = core + R0; return Math.max(-under, Math.abs(l) < R ? Math.sqrt(R * R - l * l) - R0 : -under); };
    const zbuf = phi => { const sn = Math.sin(phi), cs = Math.cos(phi), Hs = new Float32Array(nu * NLf).fill(-Infinity);
      for (let t = 0; t < n; t++) { const o = t * 3, A = [], Lt = [], Ut = [];
        for (let v = 0; v < 3; v++) { const p_ = P[o + v], q_ = Q[o + v]; A.push(p_ * sn + q_ * cs); Lt.push((p_ * cs - q_ * sn) / c + nlf); Ut.push((U[o + v] - u0) / cu); }
        if (A[0] < 0 && A[1] < 0 && A[2] < 0) continue;
        for (let e = 0; e < 3; e++) { const e2 = (e + 1) % 3, ns = Math.ceil(2 * Math.max(Math.abs(Ut[e2] - Ut[e]), Math.abs(Lt[e2] - Lt[e]))) + 1; /* arêtes posées sur les 4 cases voisines : une paroi verticale (vue de la face) n'est jamais manquée entre deux cases (au pire 1 case de trop : matière laissée, jamais d'entaille) */
          for (let k = 0; k <= ns; k++) { const t = k / ns, fi = Ut[e] + (Ut[e2] - Ut[e]) * t, fj = Lt[e] + (Lt[e2] - Lt[e]) * t, z = A[e] + (A[e2] - A[e]) * t;
            for (const i of [Math.floor(fi), Math.ceil(fi)]) for (const j of [Math.floor(fj), Math.ceil(fj)]) if (i >= 0 && i < nu && j >= 0 && j < NLf) { const q = i * NLf + j; if (z > Hs[q]) Hs[q] = z; } } }
        const [ax_, bx, qx] = Ut, [ay_, by, qy] = Lt, den = (by - qy) * (ax_ - qx) + (qx - bx) * (ay_ - qy); if (Math.abs(den) < 1e-12) continue;
        const i0 = Math.max(0, Math.ceil(Math.min(ax_, bx, qx) - 1e-9)), i1 = Math.min(nu - 1, Math.floor(Math.max(ax_, bx, qx) + 1e-9)), j0 = Math.max(0, Math.ceil(Math.min(ay_, by, qy) - 1e-9)), j1 = Math.min(NLf - 1, Math.floor(Math.max(ay_, by, qy) + 1e-9));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const l1 = ((by - qy) * (i - qx) + (qx - bx) * (j - qy)) / den, l2 = ((qy - ay_) * (i - qx) + (ax_ - qx) * (j - qy)) / den, l3 = 1 - l1 - l2; if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue; const z = l1 * A[0] + l2 * A[1] + l3 * A[2], q = i * NLf + j; if (z > Hs[q]) Hs[q] = z; } }
      return Hs; };
    const drop = (Hs, jl, out) => { const l = lat(jl), f0 = hFl(l); let nh = 0; for (let i = 0; i < nu; i++) { let m = f0; for (const [di, dl, h] of OFF) { const ii = i + di, jj = jl + dl; if (ii < 0 || ii >= nu || jj < 0 || jj >= NLf) continue; const z = Hs[ii * NLf + jj] - h; if (z > m) m = z; }
        if (fl > 0) { let mh = -Infinity; for (const [di, dl] of OFF2) { const ii = i + di, jj = jl + dl; if (ii < 0 || ii >= nu || jj < 0 || jj >= NLf) continue; const z = Hs[ii * NLf + jj] - fl; if (z > mh) mh = z; } if (mh > m + 1e-3) { m = mh; nh++; } }
        out[i] = Math.min(Rs + 1, m); } return nh; };
    const XY = (u, v) => alongX ? [u, v] : [v, u];
    const mv = [], dm = [], Lc2 = Lc / (2 * Math.PI), feed = +tool.feed || 1000, plunge = +tool.plunge || feed / 3, top = 0.5, safe = M.safeZ;
    let phi = 0, aF = 0, cz = null, cl = 0, cu_ = 0, prevV = null, rmin = Infinity, nHold = 0, nCut = 0;
    const dmPush = (g, u, l, z, f) => { const h = z + Rs, r = Math.hypot(l, h), v = (phi + Math.atan2(l, h)) * Lc2, vw = ((v % Lc) + Lc) % Lc, zz = r - Rs, [x, y] = XY(u, vw);
      if (prevV !== null && Math.abs(vw - prevV.v) > Lc / 2 && g === 1) { const pz = Math.max(prevV.z, zz, top); const [px, py] = XY(prevV.u, prevV.v); dm.push({ g: 0, x: px, y: py, z: pz }); dm.push({ g: 0, x, y, z: pz, sm: 1 }); dm.push({ g: 1, x, y, z: zz, f: plunge }); }
      else dm.push(f ? { g, x, y, z: zz, f, af: phi } : { g, x, y, z: zz, af: phi }); prevV = { u, v: vw, z: zz }; }; /* af : angle de la face, pour dessiner la fraise dans sa vraie direction (vue, simulation) */
    const put = (g, u, l, h, f) => { const z = h - Rs, [x, y] = XY(u, l), m = f ? { g, x, y, z, f, a: aF } : { g, x, y, z, a: aF }; mv.push(m); dmPush(g, u, l, z, f); cz = z; cl = l; cu_ = u; if (g === 1) rmin = Math.min(rmin, Math.hypot(l, h) - Rs); };
    const putZ = (g, z, f) => put(g, cu_, cl, z + Rs, f);
    const goTo = (u, l, h) => { if (cz === null || cz < top) putZ(0, Math.max(cz === null ? safe : cz, top)); put(0, u, l, Math.max(cz, top) + Rs); if (cz > top) putZ(0, top); put(1, u, l, h, plunge); };
    const fin = p.rlOp === 'finish', allowI = fin ? 0 : allow, tolN = Math.max(0.08, 0.02 * D);
    const lines = []; { const k = Math.floor(Wl / step); for (let t = -k; t <= k; t++) lines.push(Math.max(0, Math.min(NLf - 1, Math.round(t * step / c) + nlf))); }
    const T = new Float32Array(nu), need = new Uint8Array(nu), dil = Math.max(1, Math.ceil(R0 / cu));
    const spanRun = (segs, hAt, fw, ln) => { const l = lat(ln); segs.forEach(([a0_, a1_], si) => { const idx = k => fw ? k : nu - 1 - k, i0 = idx(a0_);
        if (si && (a0_ - segs[si - 1][1]) * cu < 2 * D) { let hi = -Infinity; for (let k = segs[si - 1][1]; k <= a0_; k++) hi = Math.max(hi, hAt(idx(k)) + 0.3); hi = Math.min(Rs + top, Math.max(hi, cz + Rs)); put(1, cu_, l, hi, plunge); put(1, u0 + i0 * cu, l, hi, feed); put(1, u0 + i0 * cu, l, hAt(i0), plunge); }
        else goTo(u0 + i0 * cu, l, hAt(i0));
        for (let k = a0_ + 1; k <= a1_; k++) { const i = idx(k); if (k < a1_ && Math.abs(hAt(idx(k - 1)) + hAt(idx(k + 1)) - 2 * hAt(i)) < 5e-4) continue; put(1, u0 + i * cu, l, hAt(i), feed); } nCut++; }); };
    const oW = (typeof originOf === 'function' ? originOf(st) : [0, 0])[alongX ? 1 : 0], Adeg = f => a0 * 180 / Math.PI + f * 360 / NF; /* angle A écrit dans le G-code = angle de la face (origine de l'enroulement comprise) */
    for (let f = 0; f < NF; f++) { aF = oW + Adeg(f) / 360 * Math.PI * Dw; phi = aF / Lc2; const Hs = zbuf(phi);
      if (cz !== null) { putZ(0, Math.max(cz, safe)); } prevV = null;
      { const [x, y] = XY(cu_, cl); const z = Math.max(cz === null ? safe : cz, safe); mv.push({ g: 0, x, y, z, a: aF }); cz = z; }
      const Tl = lines.map(jl => { const a = new Float32Array(nu); nHold += drop(Hs, jl, a); return a; });
      if (fin) { lines.forEach((jl, li) => { const Tj = Tl[li], l = lat(jl); need.fill(0);
          for (let i = 0; i < nu; i++) { const hc = Tj[i] + R0, rc = Math.hypot(l, hc); if (!restOnly || rc < tipW(i, phi + Math.atan2(l, hc)) + R0 - tolN) for (let d = -dil; d <= dil; d++) { const ii = i + d; if (ii >= 0 && ii < nu) need[ii] = 1; } }
          const fw = li % 2 === 0, segs = []; let s0 = -1; for (let k = 0; k <= nu; k++) { const i = fw ? k : nu - 1 - k, on = k < nu && need[i]; if (on && s0 < 0) s0 = k; if (!on && s0 >= 0) { if (k - 1 > s0) segs.push([s0, k - 1]); s0 = -1; } }
          if (segs.length) spanRun(segs, i => Tj[i], fw, jl); }); }
      else { const pass = Math.max(0.1, p.pass === '' || p.pass == null ? (+tool.pass || D / 2) : +p.pass), dh = Math.max(c, 0.2);
        const MT = lines.map(jl => { const l = lat(jl), a = new Float32Array(nu), h0 = Math.abs(l) < Rs ? Math.sqrt(Rs * Rs - l * l) : -Infinity; for (let i = 0; i < nu; i++) { let m = -Infinity; if (!restOnly) m = h0; /* 1.776 : sans reprise, toute la matière du brut est à enlever (avant : toujours d'après le tour complet) */ else for (let h = h0; h > hFl(l) - 1e-9; h -= dh) { if (Math.hypot(l, h) < tipW(i, phi + Math.atan2(l, h)) - 1e-6) { m = h; break; } } a[i] = m; } return a; });
        let hi = -Infinity, lo = Infinity; MT.forEach((a, li) => { for (let i = 0; i < nu; i++) if (a[i] > Tl[li][i] + allowI + 0.01) { hi = Math.max(hi, a[i]); lo = Math.min(lo, Tl[li][i] + allowI); } });
        if (hi > lo) { const lv = []; for (let h = hi - pass; h > lo + 1e-6; h -= pass) lv.push(h); lv.push(lo);
          lv.forEach((hk, k) => { const hp = k ? lv[k - 1] : Infinity; lines.forEach((jl, li) => { const Tj = Tl[li], Mj = MT[li], fw = (k * lines.length + li) % 2 === 0, tgt = i => Math.max(hk, Tj[i] + allowI), segs = []; let s0 = -1;
              for (let kk = 0; kk <= nu; kk++) { const i = fw ? kk : nu - 1 - kk, on = kk < nu && tgt(i) < Math.min(Mj[i], Math.max(hp, Tj[i] + allowI)) - 0.01; if (on && s0 < 0) s0 = kk; if (!on && s0 >= 0) { segs.push([s0, kk - 1]); s0 = -1; } }
              if (segs.length) spanRun(segs, tgt, fw, jl); }); }); } }
      if (cz !== null) putZ(0, Math.max(cz, safe)); }
    if (!nCut) throw new Error(restOnly ? tr('Faces indexées : rien à reprendre, le tour complet atteint déjà toute la surface avec cette fraise.') : tr('Faces indexées : rien à usiner.'));
    if (nHold) warns.push(trf('Faces indexées : à {n} endroits, le creux est plus profond que la longueur de coupe ({l} mm) : la fraise est remontée pour que le porte-outil ne touche pas la pièce. Une fraise plus longue irait plus loin.', { n: nHold, l: fr(fl, 1) }));
    else if (!(fl > 0)) warns.push(tr('Faces indexées : la longueur de coupe de la fraise n’est pas renseignée : COPO ne vérifie pas que le porte-outil passe dans les creux profonds.'));
    if (restOnly) warns.push(tr('Faces indexées : reprise après le tour complet calculée avec cette même fraise ; usinez d’abord le tour complet.'));
    if (fin && restOnly) warns.push(tr('Faces indexées : là où le tour complet a laissé beaucoup de matière, faites d’abord une ébauche en faces indexées.'));
    const info = trf('Faces indexées : {n} faces (A bloqué à {a}), {w} mm de large, {l} mm le long de l’axe.', { n: NF, a: Array.from({ length: NF }, (_, k) => fr(Adeg(k), 1).replace(/[,.]0$/, '') + '°').join(', '), w: fr(2 * Wl, 1), l: fr(u1 - u0, 1) });
    return { moves: mv, dmoves: dm, rotIdx: true, warns, info, stats: { min: rmin } }; }
  /* angles : pas latéral mesuré sur le modèle (finition) ou sur le brut (ébauche) */
  const Rref = fin ? Math.max(core + 0.5, Math.min(Rs, Rm)) : Rs, nA = Math.max(8, Math.ceil(2 * Math.PI * Rref / step)), dv = Lc / nA, RR = []; for (let j = 0; j < nA; j++) { const a = new Float32Array(nu); rad(j / nA * 2 * Math.PI, a); RR.push(a); }
  const mb = new MB(M), feed = +tool.feed || 1000, plunge = +tool.plunge || feed / 3, XY = (u, v) => alongX ? [u, v] : [v, u], Z = r => r - Rs, top = 0.5;
  const g1 = (u, v, r, f) => { const [x, y] = XY(u, v); mb.g1(x, y, Z(r), f); }, g0 = (u, v, z) => { const [x, y] = XY(u, v); mb.g0(x, y, z); };
  const goTo = (u, v, r) => { const [x, y] = XY(u, v); if (mb.x === null) { mb.m.push({ g: 0, x, y, z: mb.z }); mb.x = x; mb.y = y; } else { mb.up(Math.max(mb.z, top)); mb.g0(x, y, mb.z); } if (mb.z > top) mb.g0(x, y, top); mb.g1(x, y, Z(r), plunge); };
  const uAt = i => u0 + i * cu; let rmin = Infinity;
  if (p.rlSpiral) { /* 1.775 : enroulement en spirale : A tourne sans s'arrêter pendant que la fraise avance le long de l'axe (un tour = un pas latéral) ; ébauche : une spirale par niveau, A dans un sens puis dans l'autre */
    const spd = step, lerpU = (a, uu) => { const x = (uu - u0) / cu, i = Math.max(0, Math.min(nu - 2, Math.floor(x))), f = Math.max(0, Math.min(1, x - i)); return a[i] * (1 - f) + a[i + 1] * f; };
    let nT = 0, v = 0, nLin = 0;
    if (fin) { const K = Math.max(nA, Math.ceil((u1 - u0) / spd * nA)); nT = K / nA;
      for (let k = 0; k <= K; k++) { const uu = u0 + (u1 - u0) * k / K, r = lerpU(RR[k % nA], uu); v = k * dv; if (!k) goTo(uu, v, r); else g1(uu, v, r, feed); if (r < rmin) rmin = r; } }
    else { const pass = Math.max(0.1, p.pass === '' || p.pass == null ? (+tool.pass || D / 2) : +p.pass); let lo = Infinity; for (const a of RR) for (const r of a) if (r + allow < lo) lo = r + allow;
      const lv = []; for (let r = Rs - pass; r > lo + 1e-6; r -= pass) lv.push(r); lv.push(Math.max(lo, core));
      let sA = 1, jc = 0, fw = true;
      for (let k = 0; k < lv.length; k++) { const rk = lv[k], rp = k ? lv[k - 1] : Rs; let iA = nu, iB = -1;
        for (let j = 0; j < nA; j++) { const a = RR[j]; for (let i = 0; i < nu; i++) if (Math.max(rk, a[i] + allow) < Math.max(rp, a[i] + allow) - 0.01) { if (i < iA) iA = i; if (i > iB) iB = i; } }
        if (iB < iA) continue;
        { let nc = 0, ns = 0; for (let j = 0; j < nA; j++) { const a = RR[j]; let w = false; for (let i = 0; i < nu; i++) { const c_ = Math.max(rk, a[i] + allow) < Math.max(rp, a[i] + allow) - 0.01; if (c_) nc++; if (c_ && !w) ns++; w = c_; } }
          const cS = Math.max(nA, (uAt(iB) - uAt(iA)) / spd * nA) * dv, cL = nc * cu + ns * (2 * (Rs + top - rk) + 2 * D) + nA * dv; /* longueurs estimées : spirale sur toute la bande contre lignes seulement où il y a à couper (+ remontées) */
          if (cL < cS) { /* 1.791 : couche où il reste peu de matière (creux étroits) : en lignes le long de l'axe, seulement là où il y a à couper ; la spirale ferait le tour pour rien */ let lastJ = 0; nLin++;
            for (let jj = 0; jj < nA; jj++) { const j = (jc + jj) % nA, a = RR[j], vv = v + jj * dv, fw2 = (k + jj) % 2 === 0, segs = []; let s0 = -1;
              for (let kk = 0; kk <= nu; kk++) { const i = fw2 ? kk : nu - 1 - kk, cut = kk < nu && Math.max(rk, a[i] + allow) < Math.max(rp, a[i] + allow) - 0.01; if (cut && s0 < 0) s0 = kk; if (!cut && s0 >= 0) { segs.push([s0, kk - 1]); s0 = -1; } }
              if (!segs.length) continue; const idx = kk => fw2 ? kk : nu - 1 - kk;
              segs.forEach(([a0, a1], si) => { const i0 = idx(a0); if (si && (a0 - segs[si - 1][1]) * cu < 2 * D) { let hi = 0; for (let kk = segs[si - 1][1]; kk <= a0; kk++) { const i = idx(kk); hi = Math.max(hi, Math.max(rp, a[i] + allow)); } g1(uAt(idx(segs[si - 1][1])), vv, Math.min(Rs + top, hi + 0.3), plunge); g1(uAt(i0), vv, Math.min(Rs + top, hi + 0.3), feed); g1(uAt(i0), vv, Math.max(rk, a[i0] + allow), plunge); }
                else goTo(uAt(i0), vv, Math.max(rk, a[i0] + allow));
                for (let kk = a0; kk <= a1; kk++) { const i = idx(kk), r = Math.max(rk, a[i] + allow); g1(uAt(i), vv, r, feed); if (r < rmin) rmin = r; } }); lastJ = jj; }
            v += lastJ * dv; jc = (jc + lastJ) % nA; continue; } }
        const ua = uAt(iA), ub = uAt(iB), K = Math.max(nA, Math.ceil((ub - ua) / spd * nA)); nT += K / nA;
        for (let kk = 0; kk <= K; kk++) { const uu = fw ? ua + (ub - ua) * kk / K : ub - (ub - ua) * kk / K, j = ((jc + sA * kk) % nA + nA) % nA, r = Math.max(rk, lerpU(RR[j], uu) + allow), vv = v + sA * kk * dv;
          if (!kk) goTo(uu, vv, r); else g1(uu, vv, r, feed); if (r < rmin) rmin = r; }
        jc = ((jc + sA * K) % nA + nA) % nA; v += sA * K * dv; sA = -sA; fw = !fw; } }
    mb.up(M.safeZ); if (!mb.m.length) throw new Error(tr('Rien à usiner autour de l’axe.'));
    warns.push(tr('Spirale : X et A bougent ensemble. Selon le contrôleur, l’avance F est appliquée à un mélange de mm et de degrés : vérifiez la vitesse réelle au premier essai.'));
    if (fin && p.rlFStrat && p.rlFStrat !== 'raster') warns.push(tr('Autour de l’axe : la finition se fait en spirale (stratégie choisie ignorée).'));
    const info = trf('Autour de l’axe en spirale : {t} tours au pas de {s} mm, {l} mm le long de l’axe · modèle Ø {m} mm · noyau Ø {c} mm.', { t: Math.round(nT), s: fr(spd, 2), l: fr(u1 - u0, 1), m: fr(2 * Rm, 1), c: fr(2 * core, 1) }) + (nLin ? ' ' + trf('{n} couche(s) presque vides faites en lignes, seulement là où il reste de la matière.', { n: nLin }) : '');
    return { moves: mb.m, dmoves: rotWrapDm(mb.m, alongX, Lc, top), warns, info, stats: { min: rmin - Rs } }; }
  if (fin) {
    for (let j = 0; j < nA; j++) { const a = RR[j], v = j * dv, fw = j % 2 === 0, idx = i => fw ? i : nu - 1 - i;
      if (j === 0) goTo(uAt(idx(0)), v, a[idx(0)]); else { const i = idx(0), up = Math.max(a[i], RR[j - 1][i]) + 0.2; const [x, y] = XY(uAt(i), (j - 1) * dv); mb.g1(x, y, Math.min(top, Z(up)), plunge); g1(uAt(i), v, Math.min(Rs + top, up), feed); g1(uAt(i), v, a[i], plunge); }
      for (let k = 0; k < nu; k++) { const i = idx(k); g1(uAt(i), v, a[i], feed); if (a[i] < rmin) rmin = a[i]; } }
    { const i = (nA - 1) % 2 === 0 ? nu - 1 : 0, up = Math.max(RR[nA - 1][i], RR[0][i]) + 0.2; g1(uAt(i), (nA - 1) * dv, Math.min(Rs + top, up), plunge); }
  } else {
    const pass = Math.max(0.1, p.pass === '' || p.pass == null ? (+tool.pass || D / 2) : +p.pass); let lo = Infinity; for (const a of RR) for (const r of a) if (r + allow < lo) lo = r + allow;
    const lv = []; for (let r = Rs - pass; r > lo + 1e-6; r -= pass) lv.push(r); lv.push(Math.max(lo, core));
    for (let k = 0; k < lv.length; k++) { const rk = lv[k], rp = k ? lv[k - 1] : Rs;
      for (let j = 0; j < nA; j++) { const a = RR[j], v = j * dv, fw = (k * nA + j) % 2 === 0, segs = []; let s0 = -1;
        for (let kk = 0; kk <= nu; kk++) { const i = fw ? kk : nu - 1 - kk, cut = kk < nu && Math.max(rk, a[i] + allow) < Math.max(rp, a[i] + allow) - 0.01; if (cut && s0 < 0) s0 = kk; if (!cut && s0 >= 0) { segs.push([s0, kk - 1]); s0 = -1; } }
        if (!segs.length) continue; const idx = kk => fw ? kk : nu - 1 - kk;
        segs.forEach(([a0, a1], si) => { const i0 = idx(a0); if (si && (a0 - segs[si - 1][1]) * cu < 2 * D) { let hi = 0; for (let kk = segs[si - 1][1]; kk <= a0; kk++) { const i = idx(kk); hi = Math.max(hi, Math.max(rp, a[i] + allow)); } g1(uAt(idx(segs[si - 1][1])), v, Math.min(Rs + top, hi + 0.3), plunge); g1(uAt(i0), v, Math.min(Rs + top, hi + 0.3), feed); g1(uAt(i0), v, Math.max(rk, a[i0] + allow), plunge); }
          else goTo(uAt(i0), v, Math.max(rk, a[i0] + allow));
          for (let kk = a0; kk <= a1; kk++) { const i = idx(kk), r = Math.max(rk, a[i] + allow); g1(uAt(i), v, r, feed); if (r < rmin) rmin = r; } }); } }
  }
  mb.up(M.safeZ); if (!mb.m.length) throw new Error(tr('Rien à usiner autour de l’axe.'));
  const info = trf('Autour de l’axe : {a} angles ({s} mm au {r}), {l} mm le long de l’axe · modèle Ø {m} mm · noyau Ø {c} mm.', { a: nA, s: fr(dv, 2), r: fin ? tr('modèle') : tr('brut'), l: fr(u1 - u0, 1), m: fr(2 * Rm, 1), c: fr(2 * core, 1) });
  if (fin && p.rlFStrat && p.rlFStrat !== 'raster') warns.push(tr('Autour de l’axe : la finition se fait en lignes le long de l’axe (stratégie choisie ignorée).'));
  return { moves: mb.m, warns, info, stats: { min: rmin - Rs } };
}
/* buildReliefEbauche : partie de buildRelief (1.739, audit du code : fonction découpée en étapes ; même calcul, mêmes variables, reçues dans K). */
function buildReliefEbauche(K) {
  const { Bm, D, Lmax, M, N, bound, box_nl, box_nlev, box_nlift, c, cx, cy, feed, floor, hc, inB, isoSmooth, lines, link, mb, nx, ny, p, rampL, sample, simp, tool, zAt } = K;
    const allow = Math.max(0, +p.rlAllow || 0), pass = Math.max(0.05, +p.pass > 0 ? +p.pass : (+tool.pass || D / 2)), L = lines(+p.rlAng || 0);
    /* 1.673 (ébauche de l'œuf) : lignes gardées ligne par ligne (k = rang de la ligne), points dans le sens croissant de t, pour l'ordre par zones ci-dessous */
    const rowsK = L.map(ln => ln.sp.map(([t0, t1]) => sample(ln, Math.min(t0, t1), Math.max(t0, t1)).map(q => [q[0], q[1], Math.min(0, q[2] + allow)])));
    let zmin = 0; for (const r of rowsK) for (const P of r) for (const q of P) if (q[2] < zmin) zmin = q[2];
    const tOf = (k, q) => (q[0] - L[k].A[0]) * L[k].u[0] + (q[1] - L[k].A[1]) * L[k].u[1];
    /* ordre par zones (balayage en « boustrophédon ») : les tronçons des lignes voisines qui se recouvrent un à un forment une zone (au-dessus de l'œuf, à gauche,
       à droite, en dessous…) ; chaque zone est faite en entier en zigzag, ligne après ligne, avant la suivante (la plus proche). Chaque passe longe la précédente :
       la fraise ne prend que le pas latéral, sauf à la première passe d'une zone. Avant : tronçon le plus proche à chaque fois, la fraise sautait d'une zone à
       l'autre, taillait en pleine largeur en laissant une bande, et revenait la prendre. */
    const zoneOrder = (perK, from) => { const cells = []; let prev = [];
      perK.forEach((runs, k) => { const cur = runs.map(P => ({ P, k, a: tOf(k, P[0]), b: tOf(k, P[P.length - 1]), cell: null })); const ov = (x, y) => Math.min(x.b, y.b) - Math.max(x.a, y.a) > -1e-6;
        for (const r of cur) { const up = prev.filter(q => ov(q, r)); if (up.length === 1 && cur.filter(q => ov(q, up[0])).length === 1 && prev.length && up[0].cell.last === k - 1) { r.cell = up[0].cell; r.cell.runs.push(r); r.cell.last = k; } else { r.cell = { runs: [r], last: k }; cells.push(r.cell); } }
        prev = cur; });
      const out = []; let at = from; const left = new Set(cells);
      while (left.size) { let best = null;
        for (const C of left) for (const rev of [false, true]) { const R0 = rev ? C.runs[C.runs.length - 1] : C.runs[0]; for (const fl of [false, true]) { const q = fl ? R0.P[R0.P.length - 1] : R0.P[0], d = at ? Math.hypot(q[0] - at[0], q[1] - at[1]) : (rev || fl ? 1 : 0) + R0.k * 1e-3; if (!best || d < best.d) best = { d, C, rev, fl }; } }
        left.delete(best.C); const seq = best.rev ? best.C.runs.slice().reverse() : best.C.runs;
        seq.forEach((r, i) => { let P = r.P; if (i === 0 ? best.fl : Math.hypot(P[P.length - 1][0] - at[0], P[P.length - 1][1] - at[1]) < Math.hypot(P[0][0] - at[0], P[0][1] - at[1])) P = P.slice().reverse(); out.push(P); at = P[P.length - 1]; }); }
      return out; };
    /* 1.639 : contour à chaque niveau, au ras de la matière (relief plus surépaisseur), après les lignes parallèles. Les lignes seules ratent une bande libre plus étroite
       que le pas latéral là où elles la longent : au pied d'une sphère (bande de 0,5 mm autour d'elle), sur les côtés parallèles aux lignes, la fraise ne descendait
       pas et laissait 7 à 12 mm de matière au-dessus du joint (là où il n'y a pas de pont) */
    const outerC = bound !== 'stock', inBn = (x, y) => inB(x, y) || inB(x + cx, y) || inB(x - cx, y) || inB(x, y + cy) || inB(x, y - cy); const VL = new Float32Array(N), tolC = Math.max(0.02, allow * 0.5); { const lowV = zmin - 1e3; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; VL[q] = Bm[q] ? Math.min(0, Math.max(floor, hc(i, j)) + allow) : outerC ? 0 : lowV; } } /* 1.683 : hors de la limite, brut entier (0) : le contour de chaque niveau longe aussi le bord de la limite (détourage extérieur) */
    const zMat = (x, y) => Math.min(0, Math.max(floor, zAt(x, y)) + allow);
    const levelLoops = zk => { const out = [], ds = Math.max(0.05, Math.min(0.5, c)), climb = p.rlDir !== 'conv';
      for (const pl0 of isoLines(VL, Bm, nx, ny, cx, cy, zk)) { if (pl0.length < 3) continue; const closed = Math.hypot(pl0[0][0] - pl0[pl0.length - 1][0], pl0[0][1] - pl0[pl0.length - 1][1]) < 1e-6;
        const sm = isoSmooth(pl0, closed), P = []; for (let k = 0; k + 1 < sm.length; k++) { const A = sm[k], B = sm[k + 1], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / ds)); for (let t = 0; t < n; t++) P.push([A[0] + (B[0] - A[0]) * t / n, A[1] + (B[1] - A[1]) * t / n]); } if (sm.length) P.push(sm[sm.length - 1].slice(0, 2));
        // points gardés : dans la limite, et la fraise au niveau ne mord pas la matière (au-delà de la tolérance) ; sinon le contour est coupé là
        const ok = P.map(q => (outerC ? inBn(q[0], q[1]) : inB(q[0], q[1])) && zMat(q[0], q[1]) <= zk + tolC); let st0 = 0; if (closed) { const k = ok.indexOf(false); if (k > 0) st0 = k; }
        const Q = closed && st0 ? [...P.slice(st0, P.length - 1), ...P.slice(0, st0 + 1)] : P, okQ = closed && st0 ? [...ok.slice(st0, ok.length - 1), ...ok.slice(0, st0 + 1)] : ok;
        let cur = []; const flush = () => { let L = 0; for (let k = 1; k < cur.length; k++) L += Math.hypot(cur[k][0] - cur[k - 1][0], cur[k][1] - cur[k - 1][1]); if (cur.length >= 2 && L > Math.max(1, D * 0.5)) out.push(cur); cur = []; };
        for (let k = 0; k < Q.length; k++) { if (okQ[k]) cur.push([Q[k][0], Q[k][1], zk]); else flush(); } flush(); }
      // sens : avalant = matière à droite de l'outil (comme la finition en niveaux Z)
      return out.map(pl => { let m = 0; while (m + 1 < pl.length && Math.hypot(pl[m + 1][0] - pl[m][0], pl[m + 1][1] - pl[m][1]) < 1e-6) m++; const A = pl[m], B = pl[Math.min(pl.length - 1, m + 1)], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, e = Math.max(cx, 0.1);
        const left = zMat((A[0] + B[0]) / 2 - (B[1] - A[1]) / L * e, (A[1] + B[1]) / 2 + (B[0] - A[0]) / L * e) > zk; return left === climb ? pl.slice().reverse() : pl; }); };
    // contours d'un niveau enchaînés au plus proche ; une boucle fermée commence au point le plus proche de la fraise
    const eachLoop = (zk, from, go) => { const Ls = levelLoops(zk); let at = from;
      while (Ls.length) { let bi = 0, bd = Infinity; Ls.forEach((pl, k) => { const d = at ? Math.hypot(pl[0][0] - at[0], pl[0][1] - at[1]) : 0; if (d < bd) { bd = d; bi = k; } }); let pl = Ls.splice(bi, 1)[0];
        const cl = Math.hypot(pl[0][0] - pl[pl.length - 1][0], pl[0][1] - pl[pl.length - 1][1]) < Math.max(0.6, c * 1.5); if (cl && at) { let bj = 0, bd2 = Infinity; for (let k = 0; k < pl.length - 1; k++) { const d = Math.hypot(pl[k][0] - at[0], pl[k][1] - at[1]); if (d < bd2) { bd2 = d; bj = k; } } if (bj) pl = [...pl.slice(bj, pl.length - 1), ...pl.slice(0, bj + 1)]; }
        go(simp(pl)); at = pl[pl.length - 1]; box_nl.v++; } return at; };
    for (let z = -pass; z > zmin - pass + 1e-6; z -= pass) {
      const zk = Math.max(z, zmin), zPrev = zk + pass; box_nlev.v++;
      if (p.rlRStrat === 'raster') { // balayage 3D : chaque ligne suit la surface (plus surépaisseur) sans descendre sous le niveau
        const zr = (x, y) => Math.max(zk, Math.min(0, zAt(x, y) + allow)); let last = null;
        for (const P of zoneOrder(rowsK.map(r => r.filter(P => P.some(q => q[2] < zk - 1e-6))), null)) { box_nl.v++; const f0 = [P[0][0], P[0][1], Math.max(zk, P[0][2])]; link(last, f0, zr, Math.min(0, zPrev), rampL > 0 ? P.map(q => [q[0], q[1], Math.max(zk, q[2])]) : null); for (let i = 1; i < P.length; i++) mb.g1(P[i][0], P[i][1], Math.max(zk, P[i][2]), feed); last = [P[P.length - 1][0], P[P.length - 1][1], Math.max(zk, P[P.length - 1][2])]; }
        last = eachLoop(zk, last, P => { link(last, P[0], zr, Math.min(0, zPrev), rampL > 0 ? P : null); for (let i = 1; i < P.length; i++) mb.g1(P[i][0], P[i][1], P[i][2], feed); last = P[P.length - 1]; });
        mb.up(M.clearZ);
        if (zk <= zmin) break; continue;
      }
      // niveaux Z : la fraise reste à plat au niveau ; là où le relief (plus surépaisseur) dépasse, elle s'arrête, remonte juste au-dessus de la matière et redescend plus loin
      const zrz = (x, y) => Math.max(zk, Math.min(0, zAt(x, y) + allow)); let lastR = null;
      const topAt = (x, y) => { if (!inB(x, y)) return 0; /* 1.682 : hors de la limite, le brut n'est pas entamé (avant : passage au-dessus du niveau précédent seulement, en plein brut) */ const s2 = Math.min(0, zAt(x, y) + allow); if (s2 < zk - 1e-6) return zPrev; return Math.min(0, Math.max(zPrev, -pass * Math.floor(-s2 / pass + 1e-9))); }; // haut de la matière restante (déjà vidé jusqu'au niveau précédent)
      const zlink = (from, to, run) => { const L = Math.hypot(to[0] - from[0], to[1] - from[1]), n = Math.max(1, Math.ceil(L / c)); let ok = L <= Lmax, hm = Math.max(zPrev, from[2]);
        for (let i = 1; i < n; i++) { const x = from[0] + (to[0] - from[0]) * i / n, y = from[1] + (to[1] - from[1]) * i / n; if (ok && (!inB(x, y) || zAt(x, y) + allow > zk + Math.max(0.02, allow * 0.5))) ok = false; hm = Math.max(hm, topAt(x, y)); }
        if (ok) { mb.g1(to[0], to[1], to[2], feed); return; } const h = Math.min(M.clearZ, hm + 1); mb.up(h); mb.lift = () => h; link(null, to, zrz, Math.min(0, zPrev), run); mb.lift = null; box_nlift.v++; };
      // tronçons où la surface (plus surépaisseur) est sous le niveau, coupés dès qu'elle dépasse ; puis enchaînés au plus proche (zigzag sur le même niveau, sans remonter)
      const perK = rowsK.map(r => { const out = []; for (const P of r) { let run = null; for (const q of P) { if (q[2] < zk - 1e-6) (run = run || []).push([q[0], q[1], zk]); else { if (run && run.length >= 2) out.push(run); run = null; } } if (run && run.length >= 2) out.push(run); } return out; });
      const tolZ = Math.max(0.02, allow * 0.5), direct = (a, b) => { const L2 = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L2 > Lmax) return false; const n = Math.max(1, Math.ceil(L2 / c)); for (let i = 1; i < n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n; if (!inB(x, y) || zAt(x, y) + allow > zk + tolZ) return false; } return true; };
      /* passage à la ligne voisine sans remonter : en biais si possible, sinon en escalier (le long d'une des deux lignes puis à travers), qui reste dans la limite au bord */
      const uu = L.length ? L[0].u : [1, 0], step2 = (E, S) => { if (direct(E, S)) return [S]; const dt = (S[0] - E[0]) * uu[0] + (S[1] - E[1]) * uu[1];
        const V1 = [S[0] - uu[0] * dt, S[1] - uu[1] * dt, zk], V2 = [E[0] + uu[0] * dt, E[1] + uu[1] * dt, zk];
        for (const V of [V1, V2]) if (inB(V[0], V[1]) && zAt(V[0], V[1]) + allow <= zk + tolZ && direct(E, V) && direct(V, S)) return [V, S]; return null; }; /* 1.682 : le coin de l'escalier est vérifié lui aussi */
      for (const run of zoneOrder(perK, lastR)) { box_nl.v++; const st = lastR && step2(lastR, run[0]);
        if (st) for (const q of st) mb.g1(q[0], q[1], q[2], feed); else if (lastR) zlink(lastR, run[0], run); else link(null, run[0], zrz, Math.min(0, zPrev), run);
        for (let i = 1; i < run.length; i++) mb.g1(run[i][0], run[i][1], run[i][2], feed); lastR = run[run.length - 1];
      }
      lastR = eachLoop(zk, lastR, P => { if (lastR) zlink(lastR, P[0], P); else link(null, P[0], zrz, Math.min(0, zPrev), P); for (let i = 1; i < P.length; i++) mb.g1(P[i][0], P[i][1], P[i][2], feed); lastR = P[P.length - 1]; });
      if (zk <= zmin) break;
    }
  }
/* buildReliefAlong : partie de buildRelief (1.739, audit du code : fonction découpée en étapes ; même calcul, mêmes variables, reçues dans K). */
function buildReliefAlong(K) {
  const { D, bound, box_nl, c, fc, feed, floor, inB, its, link, mb, p, simp, step, under, zAt, zSurf } = K;
    // balayage le long du relief (extrusion, lissage) : chaque passe garde la même place sur le profil et suit le rail ; écart entre passes = pas mesuré sur la surface
    const exA = bound === 'model' ? (+p.rlOff || 0) + (under > 0 || p.rlEdge === 'outside' ? D / 2 : p.rlEdge === 'inside' ? -D / 2 : 0) : null; /* limite « modèle » : bornes des passes calculées exactement sur le profil (pas de coupure en escalier par la grille) */
    const PL = relAlongPasses(its.filter(i => relFace(i) === fc), fc === 2, (x, y) => Math.max(floor, Math.min(0, zAt(x, y))), step, D, exA);
    if (!PL.length) throw new Error(tr('« Le long du relief » : aucun relief fait par extrusion ou lissage parmi les reliefs usinés. Choisissez « Angle ».'));
    const runs = [];
    const runPi = []; for (let pi = 0; pi < PL.length; pi++) { const pl = PL[pi]; let cur = []; const put = () => { if (cur.length >= 2) { runs.push(simp(cur)); runPi.push(pi); } cur = []; };
      for (let k = 0; k + 1 < pl.length; k++) { const A = pl[k], B = pl[k + 1], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / c)); for (let s2 = k ? 1 : 0; s2 <= n; s2++) { const x = A[0] + (B[0] - A[0]) * s2 / n, y = A[1] + (B[1] - A[1]) * s2 / n; if (exA !== null || inB(x, y)) cur.push([x, y, Math.max(floor, Math.min(0, zAt(x, y)))]); else put(); } } put(); }
    /* 1.708 (issue 8) : ordre des passes par hauteur, de la plus haute à la plus basse (comme des niveaux Z), et au plus proche entre passes de même hauteur.
       Avant : au plus proche de l'origine, la 1re passe pouvait être au fond (chanfrein en V : au fond du V) et creuser toute la profondeur d'un coup, la fraise risquait de casser.
       Maintenant chaque passe n'enlève que la tranche sous les passes voisines déjà faites. */
    const zMean = runs.map(P => P.reduce((a, q) => a + q[2], 0) / P.length), tolZ = Math.max(0.05, Math.min(0.3, step * 0.2)), zPL = PL.map(() => -Infinity), doneP = new Uint8Array(PL.length);
    { const sm = PL.map(() => [0, 0]); runs.forEach((P, k) => { sm[runPi[k]][0] += zMean[k] * P.length; sm[runPi[k]][1] += P.length; }); sm.forEach((a, i) => { if (a[1]) zPL[i] = a[0] / a[1]; }); }
    /* une passe est prête si sa voisine plus haute sur le profil est faite (ou si c'est un sommet du profil) : un V se fait bord puis fond, un côté après l'autre ; un jonc, le haut puis chaque flanc */
    /* 1.729 (issue 8) : prête aussi si une voisine est faite, même plus basse : on remonte l'autre flanc d'un creux sans repartir du haut */
    const ready = pi => { const a = pi > 0 ? zPL[pi - 1] : -Infinity, b = pi + 1 < PL.length ? zPL[pi + 1] : -Infinity, z = zPL[pi]; return (a <= z + tolZ && b <= z + tolZ) || (pi > 0 && doneP[pi - 1]) || (pi + 1 < PL.length && doneP[pi + 1]); };
    const used = new Uint8Array(runs.length); let last = null;
    for (let left = runs.length; left > 0; left--) { let bi = -1, bd = Infinity, rv = false; const at = last || [0, 0]; const lastPi = last ? runPi[used.lastK] : -9; let cand = []; for (let k = 0; k < runs.length; k++) if (!used[k] && ready(runPi[k])) cand.push(k); if (!cand.length) for (let k = 0; k < runs.length; k++) if (!used[k]) cand.push(k);
      { const nb = cand.filter(k => Math.abs(runPi[k] - lastPi) <= 1); if (nb.length) cand = nb; else { let zt = -Infinity; for (const k of cand) if (zMean[k] > zt) zt = zMean[k]; cand = cand.filter(k => zMean[k] >= zt - tolZ); } }
      for (const k of cand) { const P = runs[k], d0 = Math.hypot(P[0][0] - at[0], P[0][1] - at[1]), d1 = Math.hypot(P[P.length - 1][0] - at[0], P[P.length - 1][1] - at[1]); if (d0 < bd) { bd = d0; bi = k; rv = false; } if (d1 < bd) { bd = d1; bi = k; rv = true; } }
      used[bi] = 1; used.lastK = bi; doneP[runPi[bi]] = 1; const P = rv ? runs[bi].slice().reverse() : runs[bi]; box_nl.v++; if (last && exA !== null && bd <= Math.max(3 * step, D) && (() => { const lo = Math.min(last[2], P[0][2]) - 0.05, n = Math.max(1, Math.ceil(bd / c)); for (let i = 1; i < n; i++) if (zSurf(last[0] + (P[0][0] - last[0]) * i / n, last[1] + (P[0][1] - last[1]) * i / n) < lo) return false; return true; })()) { /* 1.708 : on ne glisse pas à travers un creux pas encore usiné (fond du V) : on remonte */ const n = Math.max(1, Math.ceil(bd / c)); for (let i = 1; i <= n; i++) { const x = last[0] + (P[0][0] - last[0]) * i / n, y = last[1] + (P[0][1] - last[1]) * i / n; mb.g1(x, y, i === n ? P[0][2] : zSurf(x, y), feed); } } /* passe voisine au bout de la moulure : on y glisse sur la surface, sans remonter */ else link(last, P[0], zSurf); for (let i = 1; i < P.length; i++) mb.g1(P[i][0], P[i][1], P[i][2], feed); last = P[P.length - 1]; }
  }
/* buildReliefWaterline : partie de buildRelief (1.739, audit du code : fonction découpée en étapes ; même calcul, mêmes variables, reçues dans K). */
function buildReliefWaterline(K) {
  const { Bm, D, M, N, TR, box_nl, box_nlev, c, cx, cy, feed, floor, hc, inB, mb, nx, ny, p, plunge, simp, step, warns, zAt } = K;
    // finition à niveau Z constant (waterline) : courbes de niveau de la hauteur de l'outil posé (hc), de haut en bas ; la fraise tourne à Z fixe
    // et ne descend jamais sous la surface (Z relevé au point exact si besoin) ; liaisons : remontée juste au-dessus du relief
    const V = new Float32Array(N).fill(floor); let vmax = floor; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!Bm[q]) continue; V[q] = Math.max(floor, Math.min(0, hc(i, j))); if (V[q] > vmax) vmax = V[q]; }
    // niveaux adaptés : écart vertical = pas latéral, resserré là où deux courbes voisines s'écartent trop à plat (dessus arrondi, pentes douces)
    const zConst = p.rlZMode === 'const', dz = zConst && +p.rlZStep > 0 ? Math.max(0.02, +p.rlZStep) : step, isoAt = new Map(), iso = z => { if (!isoAt.has(z)) isoAt.set(z, isoLines(V, Bm, nx, ny, cx, cy, z)); return isoAt.get(z); };
    const smp = (pl, z) => { const o = []; for (const l of pl) { const st2 = Math.max(1, Math.floor(l.length / 60)); for (let k = 0; k < l.length; k += st2) o.push([l[k][0], l[k][1], z]); } return o; };
    const gap = (A, pl, z0) => { if (!A.length || !pl.length) return 0; let mx = 0; for (const a of A) { let mn = Infinity; for (const l of pl) for (let k = 1; k < l.length; k++) { const p = l[k - 1], q = l[k], ux = q[0] - p[0], uy = q[1] - p[1], L2 = ux * ux + uy * uy; let t = L2 > 1e-12 ? ((a[0] - p[0]) * ux + (a[1] - p[1]) * uy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const d = (p[0] + t * ux - a[0]) ** 2 + (p[1] + t * uy - a[1]) ** 2; if (d < mn) mn = d; } if (mn < (2 * D) ** 2 && mn > mx) mx = mn; } return Math.sqrt(mx + (A[0][2] - z0) ** 2); }; // les formes qui apparaissent (sans voisine) ne comptent pas
    let zcGap = 0; const levs = []; { let z = vmax - Math.min(dz / 2, 0.05), prev = null; const zEnd = floor + 0.02; const nMax = Math.ceil((z - zEnd) / dz * 6) + 2; while (z > zEnd - 1e-9 && levs.length < nMax) { levs.push(z); let nz = Math.max(zEnd, z - dz); const P0 = iso(z);
        { const ok = t => { const S1 = smp(iso(t), t); return !S1.length || gap(S1, P0, z) <= step * 1.1; };
          if (zConst) { const S1 = smp(iso(nz), nz), g0 = S1.length ? gap(S1, P0, z) : 0; if (g0 > zcGap) zcGap = g0; } /* 1.640 : pas en Z constant : pas de resserrement, on mesure seulement le plus grand écart */
          else if (!ok(nz)) { let a = z - dz / 32, b = nz; for (let it = 0; it < 6; it++) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; } nz = a; } }
        if (nz >= z - 1e-6) break; if (z <= zEnd + 1e-9) break; z = nz; } if (levs[levs.length - 1] > zEnd + 1e-6) levs.push(zEnd); }
    if (zConst) { warns.push(trf('Niveaux Z à pas constant ({d} mm).', { d: fr(dz, 2) })); if (zcGap > step * 1.15) warns.push(trf('Pas constant : sur les zones plates, deux tours voisins sont jusqu’à {g} mm l’un de l’autre (pas latéral {s} mm) : finition moins bonne à plat.', { g: fr(zcGap, 2), s: fr(step, 2) })); }
    const zc = TR.zAt, segMax = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / Math.max(c, 0.5))); let m = -Infinity; for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; m = Math.max(m, inB(x, y) ? Math.min(0, zc(x, y)) : 0); } return m; }; /* 1.682 : hors de la limite, brut entier (0) */
    let last = null, nloop = 0; const zoneO = p.rlOrder !== 'level', bothW = p.rlDir === 'zz', items = [], levLi = []; /* les morceaux sont d'abord tous calculés, puis enchaînés : par zone (pente par pente, par défaut) ou niveau par niveau */
    const inBt = (x, y) => inB(x, y) || inB(x + cx, y) || inB(x - cx, y) || inB(x, y + cy) || inB(x, y - cy); // dans la limite (à une maille près)
    for (const lev of levs) {
      let polys = iso(lev).slice(); if (!polys.length) continue; box_nlev.v++; levLi.push([lev, box_nlev.v]);
      polys = polys.filter(pl => { let L = 0; for (let k = 1; k < pl.length; k++) L += Math.hypot(pl[k][0] - pl[k - 1][0], pl[k][1] - pl[k - 1][1]); return L > Math.max(0.3, D * 0.15); });
      while (polys.length) { const cur = last || [0, 0]; let bi = 0, bd = Infinity, rev = false;
        polys.forEach((pl, k) => { const d0 = Math.hypot(pl[0][0] - cur[0], pl[0][1] - cur[1]), d1 = Math.hypot(pl[pl.length - 1][0] - cur[0], pl[pl.length - 1][1] - cur[1]); if (d0 < bd) { bd = d0; bi = k; rev = false; } if (d1 < bd) { bd = d1; bi = k; rev = true; } });
        let pl = polys.splice(bi, 1)[0]; const closed = Math.hypot(pl[0][0] - pl[pl.length - 1][0], pl[0][1] - pl[pl.length - 1][1]) < 1e-6;
        { // sens : avalant = matière à droite de l'outil
          let m = 0; while (m + 1 < pl.length && Math.hypot(pl[m + 1][0] - pl[m][0], pl[m + 1][1] - pl[m][1]) < 1e-6) m++; const A = pl[m], B = pl[Math.min(pl.length - 1, m + 1)], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, e = Math.max(cx, 0.1);
          const left = zc((A[0] + B[0]) / 2 - (B[1] - A[1]) / L * e, (A[1] + B[1]) / 2 + (B[0] - A[0]) / L * e) > lev; if (left === (p.rlDir !== 'conv')) pl = pl.slice().reverse(); else if (!closed && rev) { /* sens imposé : on garde */ } }
        if (closed && last) { let bj = 0, bd2 = Infinity; for (let k = 0; k < pl.length - 1; k++) { const dd = Math.hypot(pl[k][0] - last[0], pl[k][1] - last[1]); if (dd < bd2) { bd2 = dd; bj = k; } } pl = [...pl.slice(bj, pl.length - 1), ...pl.slice(0, bj + 1)]; }
        // le contour vient de la grille grossière : on le recale à plat sur la surface fine, en déplaçant chaque point le long de la pente (vers le bas)
        // jusqu'à ce que la fraise ne touche plus au-dessus du niveau ; la fraise reste ainsi toujours au même Z (pas de montée ni de descente)
        const zF = (x, y) => Math.max(floor, Math.min(0, zAt(x, y))), tolZ = 0.005, levC = Math.max(lev, floor) /* sous le fond (fraise qui déborde) : on compare au fond */, slide = q => { const r = slide0(q); return r && inBt(r[0], r[1]) ? r : null; } /* un point poussé hors de la limite coupe le contour */, slide0 = q => { const x = q[0], y = q[1], z0 = zF(x, y); if (z0 <= levC + tolZ) return [x, y, lev];
            const e = Math.max(cx, cy); let gx = zc(x + e, y) - zc(x - e, y), gy = zc(x, y + e) - zc(x, y - e), gl = Math.hypot(gx, gy); if (gl < 1e-6) { gx = zF(x + e, y) - zF(x - e, y); gy = zF(x, y + e) - zF(x, y - e); gl = Math.hypot(gx, gy); } /* grille grossière à plat (pied du relief) : pente lue sur la surface fine */ if (gl < 1e-9) return null;
            const ux = -gx / gl, uy = -gy / gl, sl = Math.max(0.05, gl / (2 * e)), tMax = D * 1.5; let lo = 0, flo = z0 - levC, hi = 0, t = Math.min(tMax, Math.max(0.01, flo / sl * 1.2));
            for (let k = 0; k < 8 && t <= tMax; k++) { const f = zF(x + ux * t, y + uy * t) - levC; if (f <= tolZ) { hi = t; break; } lo = t; flo = f; t = Math.min(tMax * 1.0001, t * 1.8 + 0.02); }
            if (!hi) return null; for (let it = 0; it < 5 && hi - lo > 0.004; it++) { const m = (lo + hi) / 2; if (zF(x + ux * m, y + uy * m) - levC <= tolZ) hi = m; else lo = m; } return [x + ux * hi, y + uy * hi, lev]; };
        // contour simplifié d'abord (à plat), puis chaque point recalé ; un point impossible à recaler (creux) coupe le contour : la fraise se dégage et reprend après
        const pcs = []; { const Q0 = simp(pl.map(q => [q[0], q[1], lev])).map(slide), Q = []; if (closed && Q0.length > 2 && Q0[0] && Q0[Q0.length - 1] && Math.hypot(Q0[0][0] - Q0[Q0.length - 1][0], Q0[0][1] - Q0[Q0.length - 1][1]) > 1e-6) Q0.push(Q0[0]); /* boucle : on la referme (la corde de fermeture est vérifiée comme les autres) */ /* entre deux points recalés, la corde peut mordre (contour bombé) : point milieu recalé ajouté si besoin */
          const sub = (a, b, d) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) return; const ns = Math.max(2, Math.ceil(L / 0.05)); let wt = -1, wv = levC + 0.015; for (let k = 1; k < ns; k++) { const t = k / ns, v = zF(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); if (v > wv) { wv = v; wt = t; } } if (wt < 0) return; /* le point le plus haut de la corde touche : on le recale ; s'il ne peut pas l'être, le contour est coupé là (la fraise se dégage) */ const r = d > 6 ? null : slide([a[0] + (b[0] - a[0]) * wt, a[1] + (b[1] - a[1]) * wt]); if (!r) { Q.push(null); return; } sub(a, r, d + 1); Q.push(r); sub(r, b, d + 1); };
          for (let k = 0; k < Q0.length; k++) { if (k && Q0[k] && Q0[k - 1]) sub(Q0[k - 1], Q0[k], 0); Q.push(Q0[k]); } let cur = []; for (const r of Q) { if (r) cur.push(r); else { if (cur.length >= 2) pcs.push(cur); cur = []; } } if (cur.length >= 2) pcs.push(cur);
          if (closed && pcs.length > 1 && Q[0] && Q[Q.length - 1]) { const A = pcs[0], B = pcs[pcs.length - 1], e2 = B[B.length - 1], s2 = A[0]; if (Math.hypot(e2[0] - s2[0], e2[1] - s2[1]) < 1e-6) { pcs.pop(); pcs[0] = B.concat(A.slice(1)); } } } /* boucle coupée : on ne rejoint la fin au début que s'ils se touchent (sinon la fraise traverserait le relief) */
        for (const P of pcs) { let L = 0; for (let k = 1; k < P.length; k++) L += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (L < D * 0.5) continue; /* bouts trop courts (face verticale, coin) : rien à finir */
          items.push({ lev, li: box_nlev.v, P, cl: closed && pcs.length === 1 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 1e-6 }); } }
    }
    /* 1.701 : finir les zones plates (option, cochée par défaut). Un replat (fond de case, plateau, dessus) n'a qu'une hauteur : sa courbe de niveau n'est que son tour, le milieu restait à la surépaisseur de l'ébauche.
       On repère les replats sur la hauteur de l'outil posé (V : écart < 0,01 mm d'une maille à l'autre, et < 0,02 mm sur tout le replat), puis on les remplit de tours concentriques au pas latéral,
       du bord (un pas à l'intérieur : le bord est déjà fait par les niveaux) vers le centre, à la hauteur la plus haute du replat (l'outil ne descend jamais sous la surface). */
    let nFlat = 0, aFlat = 0;
    if (p.rlFlat !== false) { const tF = 0.01, tA = 0.02, lab = new Int32Array(N).fill(-1), flat = new Uint8Array(N);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!Bm[q]) continue; let ok = 1; for (let dj = -1; dj <= 1 && ok; dj++) for (let di = -1; di <= 1 && ok; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue; const r = jj * nx + ii; if (Bm[r] && Math.abs(V[r] - V[q]) > tF) ok = 0; } flat[q] = ok; }
      const minA = Math.max(4 * step * step, D * D / 4), regs = [];
      for (let q0 = 0; q0 < N; q0++) { if (!flat[q0] || lab[q0] >= 0) continue; const id = regs.length, h0 = V[q0], st3 = [q0], cells = []; lab[q0] = id; let hmax = -Infinity;
        while (st3.length) { const q = st3.pop(); cells.push(q); if (V[q] > hmax) hmax = V[q]; const i = q % nx, j = (q - i) / nx; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue; const r = jj * nx + ii; if (flat[r] && lab[r] < 0 && Math.abs(V[r] - h0) <= tA) { lab[r] = id; st3.push(r); } } }
        regs.push({ cells, hmax }); }
      for (const R0 of regs) { if (R0.cells.length * cx * cy < minA || R0.hmax >= -0.01) continue; /* replat au ras du brut (relief rogné par le brut) : rien à usiner */ const g = new Float32Array(N); for (const q of R0.cells) g[q] = 1;
        let L; try { L = vzTrace({ W: nx, H: ny, g, blur: new Map() }, 0.5, true, 2, true).map(l => l.map(q => [(q[0] - 0.5) * cx, (q[1] - 0.5) * cy])).filter(l => l.length > 2); } catch { L = []; } if (!L.length) continue;
        L = L.map(l => { const d = L.filter(o => o !== l && Math.abs(area(o)) > Math.abs(area(l)) && pip(l[0], o)).length; return (d % 2 === 0) === (area(l) > 0) ? l : l.slice().reverse(); }); // trous du replat (cases sous un dessus) : sens inverse du contour, sinon l'offset les remplit
        const z = Math.min(0, R0.hmax), li = (levLi.find(e => e[0] <= z + 1e-9) || levLi[levLi.length - 1] || [0, 1])[1]; let any = 0;
        for (let k = 1; k < 5000; k++) { const ring = offLoops(L, -k * step); if (!ring.length) break; for (const l of ring) { if (l.length < 3) continue; const P = l.map(q => [q[0], q[1], z]); P.push(P[0].slice()); if (p.rlDir === 'conv') P.reverse(); items.push({ lev: z, li, P, cl: true }); any = 1; } }
        if (any) { nFlat++; aFlat += R0.cells.length * cx * cy; } } }
    if (items.length) { // par zone : on descend sur la même zone (morceau voisin du niveau suivant) ; zone finie : on reprend au plus haut. Par niveau : tout un niveau, puis le suivant
      const zF = (x, y) => Math.max(floor, Math.min(0, zAt(x, y))), thr = Math.max(D, 4 * step), used = new Uint8Array(items.length);
      const free = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(L / 0.05)); for (let k = 1; k < n; k++) { const t = k / n, z = a[2] + (b[2] - a[2]) * t, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; if (!inBt(x, y) || zF(x, y) > Math.max(z, floor) + 0.015) return false; } return true; };
      const near = (it, E) => { const P = it.P; if (it.cl) { let bj = 0, bd = Infinity; for (let k = 0; k < P.length - 1; k++) { const d = Math.hypot(P[k][0] - E[0], P[k][1] - E[1]); if (d < bd) { bd = d; bj = k; } } return { d: bd, pts: () => [...P.slice(bj, P.length - 1), ...P.slice(0, bj + 1)] }; }
        const d0 = Math.hypot(P[0][0] - E[0], P[0][1] - E[1]), d1 = Math.hypot(P[P.length - 1][0] - E[0], P[P.length - 1][1] - E[1]); return bothW && d1 < d0 ? { d: d1, pts: () => P.slice().reverse() } : { d: d0, pts: () => P }; };
      let cur = null;
      for (let left = items.length; left > 0; left--) {
        let pick = -1, how = null;
        if (cur && zoneO) { for (let k = 0; k < items.length; k++) { if (used[k]) continue; const it = items[k]; if (it.li < cur.li || it.li > cur.li + 2) continue; const r = near(it, last), sc = r.d + (it.li - cur.li === 1 ? 0 : step); if (r.d <= thr && (!how || sc < how.d)) { pick = k; how = { d: sc, pts: r.pts }; } } }
        if (pick < 0) { let bl = Infinity, bd = Infinity; for (let k = 0; k < items.length; k++) { if (used[k]) continue; const it = items[k]; if (it.li > bl) continue; const d = last ? near(it, last).d : 0; if (it.li < bl || d < bd) { bl = it.li; bd = d; pick = k; } } how = last ? near(items[pick], last) : { pts: () => items[pick].P }; }
        used[pick] = 1; const it = items[pick], P = how.pts(); cur = it;
        if (last && Math.hypot(P[0][0] - last[0], P[0][1] - last[1]) <= thr && free(last, P[0])) mb.g1(P[0][0], P[0][1], P[0][2], feed);
        else { if (last) { const h = Math.min(M.clearZ, Math.max(segMax(last, P[0]), last[2], P[0][2]) + 1); mb.lift = () => h; } mb.approach(P[0][0], P[0][1], P[0][2], plunge); mb.lift = null; }
        for (let k = 1; k < P.length; k++) mb.g1(P[k][0], P[k][1], P[k][2], feed); last = P[P.length - 1]; box_nl.v++; nloop++;
      }
    }
    if (!nloop) throw new Error(tr('Aucune courbe de niveau dans la limite choisie.'));
    if (p.rlFlat === false) warns.push(tr('Niveaux Z : les replats horizontaux (fond, plateaux) ne sont pas usinés. Complétez par une finition en balayage si besoin.'));
    else if (nFlat) warns.push(trf('Zones plates finies : {n} replat(s), {a} cm², en tours concentriques.', { n: nFlat, a: fr(aFlat / 100, 1) }));
  }
/* buildReliefOffset : partie de buildRelief (1.739, audit du code : fonction découpée en étapes ; même calcul, mêmes variables, reçues dans K). */
function buildReliefOffset(K) {
  const { Bm0, N, bound, box_nl, cx, cy, fc, feed, floor, isoSmooth, its, link, mb, nx, ny, off, p, shapes, simp, st, step, under, zAt, zSmooth, zSurf } = K;
    // courbes de niveau de la distance au bord de la limite (pas = pas latéral), suivies sur la surface
    const f = new Float64Array(N); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; f[q] = Bm0[q] && i > 0 && j > 0 && i < nx - 1 && j < ny - 1 ? Infinity : 0; } relEDT(f, nx, ny);
    { // distance signée (aussi à l'extérieur) puis floutée : le bord en marches de la grille ne laisse plus de festons sur les contours
      const g2 = new Float64Array(N); for (let q = 0; q < N; q++) g2[q] = f[q] > 0 ? 0 : Infinity; relEDT(g2, nx, ny); for (let q = 0; q < N; q++) f[q] = f[q] > 0 ? f[q] : 1 - g2[q];
      const tmp = new Float64Array(N), R2 = 2; for (let it = 0; it < 2; it++) { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let sm = 0, c2 = 0; for (let k = -R2; k <= R2; k++) { const ii = i + k; if (ii < 0 || ii >= nx) continue; sm += f[j * nx + ii]; c2++; } tmp[j * nx + i] = sm / c2; }
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let sm = 0, c2 = 0; for (let k = -R2; k <= R2; k++) { const jj = j + k; if (jj < 0 || jj >= ny) continue; sm += tmp[jj * nx + i]; c2++; } f[j * nx + i] = sm / c2; } }
      const so = off / cx; if (so) for (let q = 0; q < N; q++) f[q] += so; // bord de l'outil : décalage de la distance
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) f[j * nx + i] = Math.min(f[j * nx + i], 0); }
    let dmax = 0; for (let i = 0; i < N; i++) if (f[i] !== Infinity && f[i] > dmax) dmax = f[i];
    const lv = []; for (let v = 0.5; v < dmax; v += step / cx) lv.push(v);
    const v0 = 0.5, dv = step / cx, buckets = lv.map(() => []); // segments par niveau, en une passe sur la grille
    const Pt = (e, v) => { const [t, i, j] = e; const a = f[j * nx + i], b = t === 'h' ? f[j * nx + i + 1] : f[(j + 1) * nx + i], u = (v - a) / ((b - a) || 1e-9); return t === 'h' ? [(i + u) * cx, j * cy] : [i * cx, (j + u) * cy]; };
    for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
      const a = f[j * nx + i], b = f[j * nx + i + 1], c2 = f[(j + 1) * nx + i + 1], d = f[(j + 1) * nx + i], lo = Math.min(a, b, c2, d), hi = Math.max(a, b, c2, d); if (hi < v0) continue;
      for (let k = Math.max(0, Math.ceil((lo - v0) / dv)); k < lv.length && v0 + k * dv <= hi; k++) { const v = lv[k], cs = (a > v ? 1 : 0) | (b > v ? 2 : 0) | (c2 > v ? 4 : 0) | (d > v ? 8 : 0); if (cs === 0 || cs === 15) continue;
        const ctr = (a + b + c2 + d) / 4 > v, tab = { 1: ['LB'], 2: ['BR'], 3: ['LR'], 4: ['RT'], 5: ctr ? ['LT', 'BR'] : ['LB', 'RT'], 6: ['BT'], 7: ['LT'], 8: ['TL'], 9: ['BT'], 10: ctr ? ['BL', 'TR'] : ['BR', 'TL'], 11: ['RT'], 12: ['LR'], 13: ['BR'], 14: ['LB'] }[cs];
        for (const pr of tab) { const E = c => c === 'B' ? ['h', i, j] : c === 'R' ? ['v', i + 1, j] : c === 'T' ? ['h', i, j + 1] : ['v', i, j]; buckets[k].push([E(pr[0]), E(pr[1])]); } }
    }
    const iso = k => { const v = lv[k], segs = buckets[k].map(([e1, e2]) => [e1.join(','), e2.join(','), e1, e2]), key = new Map();
      segs.forEach((sg, id) => { for (const kk of [sg[0], sg[1]]) { if (!key.has(kk)) key.set(kk, []); key.get(kk).push(id); } });
      const used = new Uint8Array(segs.length), out = [];
      for (let s0 = 0; s0 < segs.length; s0++) { if (used[s0]) continue; used[s0] = 1; const ch = [segs[s0][2], segs[s0][3]], ks = [segs[s0][0], segs[s0][1]];
        for (const dir of [1, 0]) { let kk = dir ? ks[1] : ks[0]; while (true) { const nxt = (key.get(kk) || []).find(id => !used[id]); if (nxt === undefined) break; used[nxt] = 1; const sg = segs[nxt], fwd = sg[0] === kk; const e = fwd ? sg[3] : sg[2]; kk = fwd ? sg[1] : sg[0]; if (dir) ch.push(e); else ch.unshift(e); } }
        out.push(ch.map(e => Pt(e, v))); }
      return out; };
    // contour exact connu (vecteurs, brut, relief généré) : décalages géométriques (cercle = cercles parfaits), sinon courbes de niveau de la grille
    const EXP = bound === 'sel' ? shapes.filter(sh => sh.closed && sh.pts.length > 2).map(sh => sh.pts) : bound === 'stock' ? [[[0, 0], [st.w, 0], [st.w, st.h], [0, st.h]]] : relOutlines(its.filter(i => relFace(i) === fc), fc === 2);
    let exact = null; if (EXP && window.ClipperLib) { try { const base = cUnion(EXP.map(toCP)), ds = Math.max(0.05, Math.min(0.3, cx)); exact = [];
      const offAt = d => { const co = new ClipperLib.ClipperOffset(2, 0.002 * SC); co.AddPaths(base, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon); const sol = []; co.Execute(sol, -d * SC); return sol.map(fromCP).filter(l => l.length > 2); };
      const rs = L => L.map(l => { const o = []; const a2 = [...l, l[0]]; for (let q = 0; q + 1 < a2.length; q++) { const A = a2[q], B = a2[q + 1], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / ds)); for (let t = 0; t < n; t++) o.push([A[0] + (B[0] - A[0]) * t / n, A[1] + (B[1] - A[1]) * t / n]); } o.push(o[0].slice()); return o; });
      // pas latéral mesuré sur la surface (en 3D) : sur les flancs raides (bas d'un dôme, d'une sphère), les contours se resserrent, sinon la fraise y laisse de grosses crêtes (pièce trop grosse)
      const smp = L => { const o = []; for (const l of L) { let per = 0; for (let q = 1; q < l.length; q++) per += Math.hypot(l[q][0] - l[q - 1][0], l[q][1] - l[q - 1][1]); const m = Math.max(8, Math.min(40, Math.ceil(per / Math.max(step, 1)))); for (let q = 0; q < m; q++) { const P = l[Math.floor(q * l.length / m)]; o.push([P[0], P[1], Math.max(floor, Math.min(0, zAt(P[0], P[1])))]); } } return o; };
      const gap = (A, B) => { let mx = 0; for (const a of A) { let mn = Infinity; for (const b of B) { const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d < mn) mn = d; } if (mn > mx) mx = mn; } return mx; };
      // contour précédent échantillonné finement (pas/4) : l'écart se mesure jusqu'à la courbe, pas jusqu'à quelques points espacés
      // (avant : au plus 40 points par contour, l'écart paraissait toujours trop grand sur un grand contour → centaines de contours très serrés, calcul très long)
      const smpD = L => { const o = [], ds2 = Math.max(0.05, step / 4); for (const l of L) { const a2 = [...l, l[0]]; for (let q = 0; q + 1 < a2.length; q++) { const A = a2[q], B = a2[q + 1], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / ds2)); for (let t = 0; t < n; t++) { const x = A[0] + (B[0] - A[0]) * t / n, y = A[1] + (B[1] - A[1]) * t / n; o.push([x, y, Math.max(floor, Math.min(0, zAt(x, y)))]); } } } return o; };
      let d = -off - (under > 0 ? 0.05 : 0), L = offAt(d); /* contour exact : premier contour exactement au rayon de l'outil (avant : un demi-pas de grille en dedans, la fraise ne descendait pas au pied d'un flanc vertical : sphère trop grosse) */
      /* 1.635 : écart mesuré sur tout le contour (points fins, grille de recherche) : avant, au plus 40 points par contour ne voyaient pas les pointes
         des contours (bosses du bord, attaches) : là, deux contours voisins s'écartaient de bien plus qu'un pas et laissaient des crêtes jusqu'au sommet */
      const gridOf = P => { const g = new Map(), h = step * 1.15; for (const q of P) { const k = Math.floor(q[0] / h) + ',' + Math.floor(q[1] / h); let a = g.get(k); if (!a) g.set(k, a = []); a.push(q); } return { g, h, P }; };
      const over = (A, G) => { const h = G.h, h2 = h * h; for (const a of A) { const i0 = Math.floor(a[0] / h), j0 = Math.floor(a[1] / h); let ok = false;
          for (let di = -1; di <= 1 && !ok; di++) for (let dj = -1; dj <= 1 && !ok; dj++) { const c = G.g.get((i0 + di) + ',' + (j0 + dj)); if (c) for (const b of c) { const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]; if (dx * dx + dy * dy + dz * dz <= h2) { ok = true; break; } } }
          if (!ok) return true; } return false; };
      if (L.length) { exact.push(rs(L)); let prev = gridOf(smpD(L));
        for (let k = 0; k < 4000; k++) { let hi = d + step, Lh = offAt(hi); if (!Lh.length) break; let Sh = smpD(Lh);
          if (over(Sh, prev)) { let lo = d; const dmin = Math.max(0.01, step / 40); for (let it = 0; it < 8 && hi - lo > dmin; it++) { const md = (lo + hi) / 2, Lm = offAt(md), Sm = Lm.length ? smpD(Lm) : null; if (Sm && !over(Sm, prev)) { lo = md; } else { hi = md; Lh = Lm; Sh = Sm; } }
            if (lo - d >= dmin) { hi = lo; Lh = offAt(lo); Sh = smpD(Lh); } else { hi = d + dmin; Lh = offAt(hi); if (!Lh.length) break; Sh = smpD(Lh); } }
          d = hi; exact.push(rs(Lh)); prev = gridOf(Sh); } } } catch (e) { exact = null; } }
    let last = null; const nK = exact ? exact.length : lv.length;
    for (let kk = 0; kk < nK; kk++) { const k = p.rlFrom === 'in' ? nK - 1 - kk : kk, loops = exact ? exact[k] : iso(k); // départ du centre : contours du plus petit (le haut) au plus grand
      for (let pl of loops) { if (pl.length < 2) continue; const closed = Math.hypot(pl[0][0] - pl[pl.length - 1][0], pl[0][1] - pl[pl.length - 1][1]) < cx * 1.5; let ar = 0; for (let k = 0; k + 1 < pl.length; k++) ar += pl[k][0] * pl[k + 1][1] - pl[k + 1][0] * pl[k][1];
        if (closed && ((p.rlDir !== 'conv') === (ar > 0))) pl = pl.reverse(); // avalant : sens horaire
        if (closed && last) { let bi = 0, bd = Infinity; for (let k = 0; k < pl.length; k++) { const d = Math.hypot(pl[k][0] - last[0], pl[k][1] - last[1]); if (d < bd) { bd = d; bi = k; } } pl = [...pl.slice(bi), ...pl.slice(1, bi + 1)]; }
        if (!exact) pl = isoSmooth(pl, closed); // courbe de niveau lissée (sinon marches de la grille : micro-vagues, fraise freinée)
        const Pz = simp(zSmooth(pl.map(q => [q[0], q[1], Math.max(floor, Math.min(0, zAt(q[0], q[1])))]))); box_nl.v++;
        link(last, Pz[0], zSurf); for (let k = 1; k < Pz.length; k++) mb.g1(Pz[k][0], Pz[k][1], Pz[k][2], feed); last = Pz[Pz.length - 1]; }
    }
  }
/* buildRelief : fonctions internes sorties au premier niveau (1.739, audit du code) — elles n’utilisent aucune variable de buildRelief. */
const buildReliefSimp = P => { if (P.length < 3) return P; const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st2 = [[0, P.length - 1]]; while (st2.length) { const [a, b] = st2.pop(); let md = 0, mi = -1; const A = P[a], B = P[b], d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-12; for (let i = a + 1; i < b; i++) { const q = P[i], t = Math.max(0, Math.min(1, ((q[0] - A[0]) * d[0] + (q[1] - A[1]) * d[1] + (q[2] - A[2]) * d[2]) / dd)), e = Math.hypot(q[0] - A[0] - d[0] * t, q[1] - A[1] - d[1] * t, q[2] - A[2] - d[2] * t); if (e > md) { md = e; mi = i; } } if (md > 0.005) { keep[mi] = 1; st2.push([a, mi], [mi, b]); } } return P.filter((q, i) => keep[i]); };
const buildReliefChainOrder = L => { const used = L.map(ln => ln.sp.map(() => false)), out = [];
    for (let k0 = 0; k0 < L.length; k0++) for (let j0 = 0; j0 < L[k0].sp.length; j0++) { if (used[k0][j0]) continue; let k = k0, j = j0, fwd = true;
      while (true) { used[k][j] = true; const [a, b] = L[k].sp[j]; out.push(fwd ? [L[k], a, b] : [L[k], b, a]); if (k + 1 >= L.length) break; let bj = -1, bo = 0;
        L[k + 1].sp.forEach(([c0, c1], jj) => { if (used[k + 1][jj]) return; const o = Math.min(b, c1) - Math.max(a, c0); if (o > bo) { bo = o; bj = jj; } }); if (bj < 0) break; k++; j = bj; fwd = !fwd; } }
    return out; };
const buildReliefZSmooth = P => { const n = P.length; if (n < 5) return P; const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const mean = s[n - 1] / (n - 1) || 1, k = Math.max(1, Math.min(12, Math.round(1.5 / mean)));
    // fenêtre arrêtée aux coins du contour (virage > 30°) : de part et d'autre d'un coin, la pente n'est plus la même
    const brk = new Uint8Array(n); for (let i = 1; i + 1 < n; i++) { const ax = P[i][0] - P[i - 1][0], ay = P[i][1] - P[i - 1][1], bx = P[i + 1][0] - P[i][0], by = P[i + 1][1] - P[i][1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by); if (la > 1e-9 && lb > 1e-9 && (ax * bx + ay * by) / (la * lb) < 0.866) brk[i] = 1; }
    return P.map((q, i) => { let a = i, b = i; while (a > Math.max(0, i - k) && !brk[a]) a--; while (b < Math.min(n - 1, i + k) && !brk[b]) b++; let S0 = 0, S1 = 0, S2 = 0, Z0 = 0, Z1 = 0; for (let j = a; j <= b; j++) { const u = s[j] - s[i]; S0++; S1 += u; S2 += u * u; Z0 += P[j][2]; Z1 += u * P[j][2]; }
      const den = S0 * S2 - S1 * S1, m = Math.abs(den) > 1e-12 ? (S0 * Z1 - S1 * Z0) / den : 0, c = (Z0 - m * S1) / S0; let e = -Infinity; for (let j = a; j <= b; j++) { const r = P[j][2] - (c + m * (s[j] - s[i])); if (r > e) e = r; }
      return [q[0], q[1], Math.max(q[2], Math.min(0, c + e))]; }); };
const buildReliefIsoSmooth = (pl, closed) => { const n = pl.length; if (n < 5) return pl; let P = pl.map(q => [q[0], q[1]]); if (closed && Math.hypot(P[0][0] - P[n - 1][0], P[0][1] - P[n - 1][1]) < 1e-9) P.pop();
    const m = P.length, it = 6;
    for (let r = 0; r < it; r++) { const Q = P.map(q => q.slice()); for (let i = 0; i < m; i++) { if (!closed && (i === 0 || i === m - 1)) continue; const a = P[(i - 1 + m) % m], b = P[(i + 1) % m]; Q[i][0] = (a[0] + 2 * P[i][0] + b[0]) / 4; Q[i][1] = (a[1] + 2 * P[i][1] + b[1]) / 4; } P = Q; }
    if (closed) P.push(P[0].slice()); return P; };
function buildRelief(p, tool, shapes, M) {
  if (S.stock.rotary && S.stock.rotary.on && p.rlAround) return buildRot3d(p, tool, M);
  let warnsF = [];
  if (!S.relief.items.some(i => i.visible && relGrid[i.id])) throw new Error(tr('Aucun relief : importez une image en niveaux de gris ou un STL dans l’onglet Relief.'));
  if (!tool) throw new Error("L'outil de ce parcours n'existe plus.");
  const fin = p.rlOp === 'finish', st = S.stock, D = tool.dia, step = Math.max(0.02, stepBase(tool) * (+p.rlStep || (fin ? 10 : 40)) / 100); /* 1.717 (issue 121) : pas en % du Ø utile (pointe d'une V à bout rond ou plate), comme les poches et Aspire */
  const pq = { 1: 1, 2: 1.5, 4: 2, 8: 3 }[typeof relPrecK === 'function' ? relPrecK() : 1] || 1; let c = Math.max(0.05 / pq, Math.min(0.3 / pq, D / 16, step / 2)); while ((st.w / c + 1) * (st.h / c + 1) > 7e6 * Math.min(pq, 2) ** 2) c *= 1.25; /* précision des reliefs : grille plus fine, jusqu'à 28 millions de points */
  const sel = Array.isArray(p.rlItems) ? p.rlItems.filter(id => S.relief.items.some(i => i.id === id && i.visible)) : null; if (sel && !sel.length) throw new Error(tr('Cochez au moins un relief à usiner.'));
  /* reliefs : à usiner (rlItems, null = tous), ignorés (rlIgnore : absents du calcul) ; les autres sont évités : gardés dans la surface, la fraise ne passe jamais au-dessus */
  const ign = Array.isArray(p.rlIgnore) ? p.rlIgnore.filter(id => !sel || !sel.includes(id)) : [];
  const fc = p.f2 ? 2 : 1, its = S.relief.items.filter(i => i.visible && relGrid[i.id] && (!sel || sel.includes(i.id)));
  const over = Array.isArray(p.rlOver) ? p.rlOver : []; /* 1.637 : « Dessus » : dans la surface (la fraise passe dessus), pas dans la zone usinée ni évité (attaches) */
  const avo = sel ? S.relief.items.filter(i => i.visible && relGrid[i.id] && relFace(i) === (p.f2 ? 2 : 1) && !sel.includes(i.id) && !ign.includes(i.id) && !over.includes(i.id)).map(i => i.id) : []; if (!its.some(i => relFace(i) === fc)) throw new Error(trf('Aucun relief de la face {f} : changez la face du relief (bouton F1 / F2 dans l’onglet Relief).', { f: fc }));
  if (its.some(i => relFace(i) !== fc)) warnsF = [trf('Les reliefs de l’autre face sont ignorés : ce parcours usine la face {f}.', { f: fc })];
  const R = relWith(fc, fc === 2, () => reliefCompose(c, true, sel, undefined, undefined, ign.length ? ign : null)), { nx, ny, cx, cy } = R, H = R.H.slice();
  const under = p.rlOp !== 'cut' && p.rlUnder ? (p.rlUnderD === '' || p.rlUnderD == null ? D / 2 : Math.max(0, +p.rlUnderD)) : 0; // descendre sous le bas du relief (martyr, ou joint en double face) pour finir les bords ; 1.637 : aussi en ébauche, pour que la finition n'ait pas tout à descendre
  /* 1.637 : double face : le bas du relief est au joint (pas au fond du brut) : « descendre sous le brut » descend alors sous le joint, pour finir l'équateur d'une sphère */
  const dbl = st.mode === 'double', zBase = dbl ? Math.min(-1e-3, Math.max(H[0], H[nx - 1], H[H.length - 1], H[H.length - nx])) : -st.t;
  const zUnd = zBase - under, warns = warnsF; let floor = zUnd; if (dbl) for (let q = 0; q < H.length; q++) if (H[q] < floor) floor = H[q]; /* 1.646 (issue 85) : double face : la surface vue de cette face peut descendre sous le joint (bord d'un bol plus haut que le joint) : la fraise n'est plus bloquée au joint */
  if (under > 0) for (let q = 0; q < H.length; q++) if (H[q] <= zBase + 0.01) { if (!dbl) H[q] = zUnd; else if (!(R.M && R.M[q]) && H[q] > zUnd) H[q] = zUnd; } /* 1.646 : double face : seulement autour de la pièce, et sans jamais remonter une surface plus basse (avant : le dessous d'un bord de bol plus bas que le joint était remonté au fond) */
  if (dbl && floor < zUnd - 1e-6 && R.M) { /* 1.646 (issue 85) : autour de la pièce, le fond ne doit pas retenir la fraise plus haut que le bord de la pièce voisin (bord d'un bol au-delà du joint, déjà dégagé par l'autre face) : fond abaissé au plus bas de la pièce à moins d'un rayon de fraise */
    const w = Math.max(1, Math.ceil((D / 2 + c) / cx)), NN = H.length, A = new Float32Array(NN), B = new Float32Array(NN); for (let q = 0; q < NN; q++) A[q] = R.M[q] ? H[q] : Infinity;
    const minWin = (src, dst, len, n, stp, base) => { for (let k = 0; k < n; k++) { const o = base(k), dq = []; let h0 = 0; for (let i = 0; i < len + w; i++) { if (i < len) { const v = src[o + i * stp]; while (dq.length > h0 && src[o + dq[dq.length - 1] * stp] >= v) dq.pop(); dq.push(i); } const c0 = i - w; if (c0 >= 0 && c0 < len) { while (dq[h0] < c0 - w) h0++; dst[o + c0 * stp] = src[o + dq[h0] * stp]; } } } };
    minWin(A, B, nx, ny, 1, j => j * nx); minWin(B, A, ny, nx, nx, i => i);
    for (let q = 0; q < NN; q++) if (!R.M[q] && H[q] <= zUnd + 0.01 && A[q] < H[q]) H[q] = A[q]; } if (under > 0) warns.push(dbl ? trf('Finition des bords : la fraise descend jusqu’à {d} mm sous le joint.', { d: fr(under, 2) }) : trf('Finition des bords : la fraise descend jusqu’à {d} mm sous le brut, dans le martyr.', { d: fr(under, 2) })); // fond du brut et autour du relief : la fraise peut descendre jusqu'à floor
  if (-R.min > st.t + 1e-6) warns.push(trf('Le relief ({d} mm) est plus épais que le brut ({t} mm) : le bas sera coupé. Augmentez l’épaisseur du brut.', { d: fr(-R.min, 1), t: fr(st.t, 1) }));
  const surf = S.relief.items.filter(i => i.visible && relGrid[i.id] && relFace(i) === fc && !ign.includes(i.id)); /* surface suivie : reliefs usinés et évités */
  const Hf = fin && surf.every(i => i.mode === 'sub' || (i.kind === 'gen' && i.gen && i.gen.box && !i.clip && i.mode !== 'min')) ? ((hf, ub) => ub ? (x, y) => { const v = hf(x, y); return v !== v || v <= zBase + 0.01 ? zUnd : v; } : hf)(relHeightFn(surf, fc === 2), under > 0) : null; // reliefs générés : hauteur lue sans la grille du calcul
  const alw0 = fin || p.rlOp === 'cut' ? 0 : Math.max(0, +p.rlAllow || 0), TR = toolOnRelief(R, H, alw0 > 0 ? { ...tool, dia: D + 2 * alw0 } : tool, floor, Hf), hc = TR.hc, zAt = fin ? TR.zAtFine : TR.zAt; // finition : outil posé exactement (pas de festons sur les pentes)
  // limite d'usinage : masque sur la grille (contour du modèle, du brut ou tracés sélectionnés), puis décalage
  const bound = p.rlBound || (shapes.some(sh => sh.closed) ? 'sel' : 'model'), N = nx * ny; let Bm = new Uint8Array(N);
  if (bound === 'stock') Bm.fill(1);
  else if (bound === 'sel') { const loops = shapes.filter(sh => sh.closed && sh.pts.length > 2).map(sh => sh.pts); if (!loops.length) throw new Error(tr('Limite « Vecteurs sélectionnés » : sélectionnez des formes fermées.'));
    for (let j = 0; j < ny; j++) { const y = j * cy, xs = []; for (const a of loops) for (let k = 0; k < a.length; k++) { const A = a[k], B = a[(k + 1) % a.length]; if ((A[1] <= y) !== (B[1] <= y)) xs.push(A[0] + (y - A[1]) * (B[0] - A[0]) / (B[1] - A[1])); } xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) { const i0 = Math.max(0, Math.ceil(xs[k] / cx)), i1 = Math.min(nx - 1, Math.floor(xs[k + 1] / cx)); for (let i = i0; i <= i1; i++) Bm[j * nx + i] = 1; } } }
  else Bm = R.M;
  const off = (+p.rlOff || 0) + (under > 0 || p.rlEdge === 'outside' ? D / 2 + (!fin && p.rlOp !== 'cut' ? alw0 + 0.5 : 0) : p.rlEdge === 'inside' ? -D / 2 : 0); /* 1.637 : ébauche, bord à l'extérieur : l'outil sort aussi de la surépaisseur (+0,5 mm) : il descend jusqu'au pied d'un flanc raide (avant : arrêté plusieurs mm au-dessus, la finition plongeait dans le reste) */ // bord de l'outil dans la limite : on rentre d'un rayon ; à l'extérieur : on sort d'un rayon (bord du relief fini proprement)
  if (p.rlOp === 'cut') { // détourage : la fraise tourne autour de la pièce, à l'extérieur, par paliers jusqu'au joint (ou à travers le brut), en laissant les ponts
    const Hs = (x, y) => { const i = Math.max(0, Math.min(nx - 1, Math.round(x / cx))), j = Math.max(0, Math.min(ny - 1, Math.round(y / cy))); return H[j * nx + i]; }, rT = D / 2, rOff = rT + Math.max(0.05, cx), through = p.rlCutD === 'through', mart = Math.max(0, +p.rlMart || 0), ovl = 0.5;
    const f = new Float64Array(N); for (let q = 0; q < N; q++) f[q] = R.M[q] ? 0 : Infinity; relEDT(f, nx, ny); const g = new Float32Array(N); let any = 0; for (let q = 0; q < N; q++) if (f[q] * cx <= rOff) { g[q] = 1; any = 1; } if (!any) throw new Error(tr('Ce relief n’a pas d’emprise sur le brut.'));
    let loops = vzTrace({ W: nx, H: ny, g, blur: new Map() }, 0.5, true, 2, true).map(l => l.map(q => [(q[0] - 0.5) * cx, (q[1] - 0.5) * cy])).filter(l => l.length > 2 && Math.abs(area(l)) > rT * rT);
    // ponts dans le repère de cette face : rectangle (élargi du rayon de l'outil) et hauteur du dessus
    const { tabs, tabZ } = relTabsZ(its, fc, rT);
    const twoAll = its.some(it => relFace(it) === fc && (relTwo(it) || it.twin));
    const zT = (x, y) => { let z = through ? -st.t - mart : Math.min(0, Hs(x, y)) - (twoAll ? ovl : 0); /* hors de la pièce : le fond (joint), lu sous le centre de l'outil */ const tz = tabZ(x, y); if (tz > z) z = tz; return Math.min(0, z); };
    // sens avalant autour de la pièce ; trous (pièce ajourée) dans l'autre sens
    const ds = Math.max(0.1, Math.min(0.5, D / 4)), res = l => { const o = []; for (let k = 0; k < l.length; k++) { const A = l[k], B = l[(k + 1) % l.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(1, Math.ceil(L / ds)); for (let j = 0; j < n; j++) o.push([A[0] + (B[0] - A[0]) * j / n, A[1] + (B[1] - A[1]) * j / n]); } return o; };
    loops = loops.map(l => { const inner = loops.some(o => o !== l && Math.abs(area(o)) > Math.abs(area(l)) && pip(l[0], o)), cw = area(l) < 0, want = inner ? CUT_HOLE_CW : !CUT_HOLE_CW; return res(cw === want ? l : l.slice().reverse()).map(q => [q[0], q[1], zT(q[0], q[1])]); });
    const ps = +p.pass > 0 ? +p.pass : (+tool.pass || D / 2); let zmin = 0; for (const l of loops) for (const q of l) zmin = Math.min(zmin, q[2]); const lv = depthLevels(-zmin, ps);
    const mb = new MB(M), feed = tool.feed, plunge = tool.plunge; let n = 0;
    for (const l of loops) { let started = false; for (const L of lv) { const P = l.map(q => [q[0], q[1], Math.max(L, q[2])]); if (P.every(q => q[2] > -1e-6) && L < 0) continue; if (!started) { mb.approach(P[0][0], P[0][1], P[0][2], plunge); started = true; } else mb.g1(P[0][0], P[0][1], P[0][2], plunge);
        for (let k = 1; k <= P.length; k++) { const q = P[k % P.length]; mb.g1(q[0], q[1], q[2], q[2] < mb.z - 1e-6 ? plunge : feed); } n++; }
      mb.up(M.clearZ); }
    if (tabs.length) warns.push(trf('{n} pont(s) d’attache laissé(s) : coupez-les à la fin pour libérer la pièce.', { n: tabs.length }));
    return { moves: mb.m, warns, info: tr('détourage') + ' · ' + loops.length + ' ' + tr('contour(s)') + ' · ' + lv.length + ' ' + tr('paliers') + ' · ' + tr('prof. max') + ' ' + fr(-zmin, 2) + ' mm' };
  }
  const Bm0 = Bm; // limite avant le décalage du bord de l'outil (contours décalés : décalage appliqué à la distance, sans marches)
  if (Math.abs(off) > 1e-6) { const f = new Float64Array(N); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, edge = i === 0 || j === 0 || i === nx - 1 || j === ny - 1; f[q] = (off > 0 ? Bm[q] : (!Bm[q] || edge)) ? 0 : Infinity; } relEDT(f, nx, ny); const r = Math.abs(off) / cx, B2 = new Uint8Array(N); for (let i = 0; i < N; i++) B2[i] = off > 0 ? (Bm[i] || f[i] <= r ? 1 : 0) : (Bm[i] && f[i] > r ? 1 : 0); Bm = B2; }
  const spans = (A, B) => { // intervalles [t0,t1] de la ligne A->B à l'intérieur de la limite
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(1, Math.ceil(L / c)), out = []; let t0 = null;
    for (let k = 0; k <= n; k++) { const t = L * k / n, x = A[0] + (B[0] - A[0]) * t / L, y = A[1] + (B[1] - A[1]) * t / L, i = Math.round(x / cx), j = Math.round(y / cy), on = i >= 0 && j >= 0 && i < nx && j < ny && Bm[j * nx + i] === 1; if (on && t0 === null) t0 = t; if ((!on || k === n) && t0 !== null) { out.push([t0, on ? t : Math.max(t0, t - L / n)]); t0 = null; } }
    return out.filter(iv => iv[1] - iv[0] > 1e-6);
  };
  /* 1.604 : bouts des passes sur un contour lisse de la limite (comme Aspire) : contour de la grille tracé en courbe (à mi-chemin entre cases dedans et dehors), et chaque passe coupée
     exactement sur ce contour ; avant, chaque passe s'arrêtait sur la dernière case « dedans » qu'elle croisait en biais : bouts en dents de scie. Un bout qui tomberait
     hors d'une case de la limite est ramené dedans (jamais de dépassement) ; sans contour exploitable, découpage case par case comme avant */
  const spansC = spans; let BLo = null;
  const bLoops = () => { if (BLo) return BLo; BLo = []; try { const g = new Float32Array(N); for (let q = 0; q < N; q++) g[q] = Bm[q] === 1 ? 1 : 0; let L = vzTrace({ W: nx, H: ny, g, blur: new Map() }, 0.5, true, 2, true).map(l => l.map(q => [(q[0] - 0.5) * cx, (q[1] - 0.5) * cy])).filter(l => l.length > 2); BLo = L; } catch { BLo = []; } return BLo; };
  const inBc = (x, y) => { const i = Math.round(x / cx), j = Math.round(y / cy); return i >= 0 && j >= 0 && i < nx && j < ny && Bm[j * nx + i] === 1; };
  const spansP = (A, B) => { const Lp = bLoops(); if (!Lp.length) return spansC(A, B); const L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (!(L > 0)) return []; const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, ts = [];
    for (const l of Lp) for (let k = 0; k < l.length; k++) { const P = l[k], Q = l[(k + 1) % l.length], ex = Q[0] - P[0], ey = Q[1] - P[1], den = ux * ey - uy * ex; if (Math.abs(den) < 1e-12) continue; const wx = P[0] - A[0], wy = P[1] - A[1], t = (wx * ey - wy * ex) / den, sg = (wx * uy - wy * ux) / den; if (sg >= 0 && sg < 1 && t >= 0 && t <= L) ts.push(t); }
    if (ts.length % 2) return spansC(A, B); ts.sort((a, b) => a - b); const out = [], at = t => [A[0] + ux * t, A[1] + uy * t], ok = t => { const q = at(t); return inBc(q[0], q[1]); };
    for (let k = 0; k + 1 < ts.length; k += 2) { let a = ts[k], b = ts[k + 1]; if (b - a < 1e-6) continue;
      if (!ok(a)) { let lo = a, hi = Math.min(b, a + 2 * c); if (!ok(hi)) continue; for (let it = 0; it < 8; it++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; } a = hi; }
      if (!ok(b)) { let hi = b, lo = Math.max(a, b - 2 * c); if (!ok(lo)) continue; for (let it = 0; it < 8; it++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } b = lo; }
      if (b - a > 1e-6) out.push([a, b]); }
    for (const iv of spansC(A, B)) if (!out.some(o => o[1] > iv[0] - c && o[0] < iv[1] + c)) out.push(iv); /* morceau que le contour lissé a manqué (pointe) : gardé case par case */
    return out.sort((a, b) => a[0] - b[0]); };
  // lignes de balayage à l'angle donné, couvrant le brut
  const lines = ang => { const a = ang * Math.PI / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]], cs = [[0, 0], [st.w, 0], [st.w, st.h], [0, st.h]], pu = cs.map(q => q[0] * u[0] + q[1] * u[1]), pv = cs.map(q => q[0] * v[0] + q[1] * v[1]), u0 = Math.min(...pu) - 1, u1 = Math.max(...pu) + 1, v0 = Math.min(...pv), v1 = Math.max(...pv), L = [];
    for (let w = v0 + step / 2; w < v1; w += step) { const A = [u[0] * u0 + v[0] * w, u[1] * u0 + v[1] * w], B = [u[0] * u1 + v[0] * w, u[1] * u1 + v[1] * w], sp = spansP(A, B); if (sp.length) L.push({ A, B, u, sp }); } return L; };
  // échantillonnage d'un intervalle (pas c) -> points [x, y, zSurface]
  const sampleR = (ln, t0, t1) => { const n = Math.max(1, Math.ceil(Math.abs(t1 - t0) / c)), P = []; for (let k = 0; k <= n; k++) { const t = t0 + (t1 - t0) * k / n, x = ln.A[0] + ln.u[0] * t, y = ln.A[1] + ln.u[1] * t; P.push([x, y, Math.max(floor, Math.min(0, zAt(x, y)))]); } return P; }, sample = sampleR;
  // simplification (Douglas-Peucker en 3D, tolérance 0,005 mm)
  
  const mb = new MB(M), feed = tool.feed, plunge = tool.plunge; let box_nl = { v: 0 }, box_nlev = { v: 0 }, box_nlift = { v: 0 };
  // liaison entre deux passes : si le trajet direct reste dans la limite et n'est pas trop long, on suit la surface (zf) ; sinon on remonte
  const inB = (x, y) => { const i = Math.round(x / cx), j = Math.round(y / cy); return i >= 0 && j >= 0 && i < nx && j < ny && Bm[j * nx + i] === 1; };
  const Lmax = Math.max(4 * D, 12 * step, 8);
  const rlEnt0 = p.rlOp !== 'finish' ? (p.rlEntry || 'plunge') : 'plunge', rlEnt = rlEnt0 === 'plunge' && tool.noCenter && p.rlOp !== 'finish' ? 'rampzz' : rlEnt0, rampL = rlEnt === 'rampzz' || rlEnt === 'helix' ? rampLenOf(p, tool) : 0;
  // entrée en hélice : alésage de 1,5 × Ø (centre de l'outil sur un cercle de 0,25 × Ø) près du début de la passe ; l'outil ne descend jamais sous
  // la profondeur permise (surface du relief + surépaisseur, forme de l'outil comprise) ; hors de la limite d'usinage, rampe à la place
  const hxR = p.helixD === undefined ? 0.25 * D : helixROf(p, tool), hxP = helixPitchOf(p, hxR), hxCW = p.rlDir === 'conv', rfE = Math.max(1, Math.round(feed * 0.6));
  const helixIn = (path, z0, zf) => { const N = 36, pt = (c, k) => { const a = (hxCW ? -1 : 1) * 2 * Math.PI * k / N; return [c[0] + hxR * Math.cos(a), c[1] + hxR * Math.sin(a)]; };
    // centre : le premier point de la passe où tout le cercle reste dans la limite et descend jusqu'au niveau de la passe
    let jc = -1, sd = 0; for (let j = 0; j < path.length && sd <= 6 * D; j++) { if (j) sd += Math.hypot(path[j][0] - path[j - 1][0], path[j][1] - path[j - 1][1]); const c = path[j]; let ok = true; for (let k = 0; k < N && ok; k++) { const q = pt(c, k); ok = inB(q[0], q[1]) && zf(q[0], q[1]) <= c[2] + 0.01; } if (ok) { jc = j; break; } }
    if (jc < 0) return false; const to = path[jc], zE = to[2], drop = z0 - zE, K = Math.max(N, Math.ceil(drop / hxP * N)), s0 = pt(to, 0); mb.approach(s0[0], s0[1], z0, plunge);
    for (let k = 1; k <= K + N; k++) { const q = pt(to, k), zl = k >= K ? zE : z0 - drop * k / K; if (k <= K) mb.g1e(q[0], q[1], Math.max(zl, zf(q[0], q[1])), rfE); else mb.g1(q[0], q[1], Math.max(zl, zf(q[0], q[1])), feed); } // descente puis un tour à plat
    mb.g1(to[0], to[1], zE, feed); for (let k = jc - 1; k >= 0; k--) mb.g1(path[k][0], path[k][1], path[k][2], feed); return true; }; // retour au début de la passe, à sa profondeur
  // entrée en rampe aller-retour : l'outil descend en suivant le début de la passe, puis revient à son départ à pleine profondeur
  const rampIn = (path, z0) => { const fw = [[path[0][0], path[0][1], 0, path[0][2]]]; let s0 = 0;
    for (let i = 1; i < path.length && s0 < rampL; i++) { const a = path[i - 1], b = path[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (s0 + d >= rampL) { const u = (rampL - s0) / (d || 1); fw.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, rampL, a[2] + (b[2] - a[2]) * u]); s0 = rampL; break; } s0 += d; fw.push([b[0], b[1], s0, b[2]]); }
    if (s0 < Math.max(0.5, D * 0.25)) return false; const zE = path[0][2]; mb.approach(path[0][0], path[0][1], z0, plunge);
    for (let k = 1; k < fw.length; k++) mb.g1e(fw[k][0], fw[k][1], Math.max(fw[k][3], z0 + (zE - z0) * fw[k][2] / s0), rfE);
    for (let k = fw.length - 2; k >= 0; k--) mb.g1(fw[k][0], fw[k][1], fw[k][3], feed); return true; };
  const link = (from, to, zf, zStart, path) => { const L = from ? Math.hypot(to[0] - from[0], to[1] - from[1]) : Infinity;
    if (from && L <= Lmax) { const n = Math.max(1, Math.ceil(L / c)), tol = Math.max(2, Math.ceil(step / c)); let outN = 0; for (let i = 1; i < n && outN <= tol; i++) if (!inB(from[0] + (to[0] - from[0]) * i / n, from[1] + (to[1] - from[1]) * i / n)) outN++; const ok = outN <= tol; // quelques points hors limite tolérés (bord en biais)
      if (ok) { for (let i = 1; i <= n; i++) { const x = from[0] + (to[0] - from[0]) * i / n, y = from[1] + (to[1] - from[1]) * i / n; mb.g1(x, y, i === n ? to[2] : zf(x, y), feed); } return; } 
    /* 1.604 : bouts exacts sur un bord en biais : le trajet direct d'un bout au suivant frôle l'extérieur ; détour par un point un peu à l'intérieur (en coin) plutôt que remonter */
    if (from && L <= 3 * step) { const inside = (P, Q) => { const m = Math.max(1, Math.ceil(Math.hypot(Q[0] - P[0], Q[1] - P[1]) / c)); for (let i = 1; i < m; i++) if (!inB(P[0] + (Q[0] - P[0]) * i / m, P[1] + (Q[1] - P[1]) * i / m)) return false; return true; }, nx2 = -(to[1] - from[1]) / L, ny2 = (to[0] - from[0]) / L, mx2 = (from[0] + to[0]) / 2, my2 = (from[1] + to[1]) / 2;
      for (let k = 1; k <= 6; k++) for (const sg of [1, -1]) { const d = k * 0.25 * step, M2 = [mx2 + sg * nx2 * d, my2 + sg * ny2 * d]; if (!inB(M2[0], M2[1]) || !inside(from, M2) || !inside(M2, to)) continue;
        for (const [P, Q, last] of [[from, M2, false], [M2, to, true]]) { const m = Math.max(1, Math.ceil(Math.hypot(Q[0] - P[0], Q[1] - P[1]) / c)); for (let i = 1; i <= m; i++) { const x = P[0] + (Q[0] - P[0]) * i / m, y = P[1] + (Q[1] - P[1]) * i / m; mb.g1(x, y, last && i === m ? to[2] : zf(x, y), feed); } } return; } } }
    if (zStart !== undefined && zStart < to[2]) zStart = to[2]; // jamais de descente sous le début de la passe (passe remontée sur le relief : trou sinon)
    if (from) { mb.up(M.clearZ); box_nlift.v++; } if (rampL > 0 && zStart !== undefined && zStart > to[2] + 1e-6 && path && path.length > 1 && ((rlEnt === 'helix' && helixIn(path, zStart, zf)) || rampIn(path, zStart))) return; mb.approach(to[0], to[1], zStart ?? to[2], plunge); if (zStart !== undefined && zStart !== to[2]) mb.g1(to[0], to[1], to[2], plunge); };
  const zSurf = (x, y) => Math.max(floor, Math.min(0, zAt(x, y)));
  // ordre des tronçons de balayage : chaînes en zigzag qui restent dans une même zone (comme Aspire), au lieu de traverser toute la ligne
  
  // finition en contours décalés : Z lissé le long de la passe sans jamais descendre sous la surface (maximum glissant puis moyenne glissante, ~1 mm) :
  // la fraise ne suit plus les petites marches de la grille (vagues, machine qui freine) ; au pire elle laisse quelques centièmes
  /* Z lissé sans descendre sous la surface : enveloppe haute des écarts à la droite de régression locale (±1,5 mm).
     1.635 : avant, enveloppe haute de Z lui-même : là où un contour monte ou descend la pente (contours déformés par une bosse du bord, des attaches),
     Z était relevé jusqu'au point le plus haut à 1,5 mm devant, jusqu'à plus d'1 mm au-dessus de la surface (crêtes de matière jusqu'au sommet) */
  
  // lissage d'une courbe de niveau : moyenne glissante (fenêtre ~4 mailles), plusieurs fois, puis points espacés régulièrement
  
  if (fin && p.rlFStrat === 'offset') { buildReliefOffset({ Bm0, N, bound, box_nl, cx, cy, fc, feed, floor, isoSmooth: buildReliefIsoSmooth, its, link, mb, nx, ny, off, p, shapes, simp: buildReliefSimp, st, step, under, zAt, zSmooth: buildReliefZSmooth, zSurf }); } else if (fin && p.rlFStrat === 'waterline') { buildReliefWaterline({ Bm, D, M, N, TR, box_nl, box_nlev, c, cx, cy, feed, floor, hc, inB, mb, nx, ny, p, plunge, simp: buildReliefSimp, step, warns, zAt }); } else if (fin && p.rlAlong) { buildReliefAlong({ D, bound, box_nl, c, fc, feed, floor, inB, its, link, mb, p, simp: buildReliefSimp, step, under, zAt, zSurf }); } else if (fin) {
    for (const ang of p.rlCross ? [+p.rlAng || 0, (+p.rlAng || 0) + 90] : [+p.rlAng || 0]) {
      const L = lines(ang); let last = null;
      for (const [ln, t0, t1] of buildReliefChainOrder(L)) { const P = buildReliefSimp(sample(ln, t0, t1)); box_nl.v++; link(last, P[0], zSurf); for (let i = 1; i < P.length; i++) mb.g1(P[i][0], P[i][1], P[i][2], feed); last = P[P.length - 1]; }
      if (p.rlCross) { mb.up(M.clearZ); last = null; }
    }
  } else { buildReliefEbauche({ Bm, D, Lmax, M, N, bound, box_nl, box_nlev, box_nlift, c, cx, cy, feed, floor, hc, inB, isoSmooth: buildReliefIsoSmooth, lines, link, mb, nx, ny, p, rampL, sample, simp: buildReliefSimp, tool, zAt }); }
  mb.up(M.safeZ);
  { const { tabs, tabZ } = relTabsZ(its, fc, D / 2); if (tabs.length) { const k0 = mb.m.length; mb.m = relTabLift(mb.m, tabZ, c, plunge); warns.push(trf('{n} pont(s) d’attache épargné(s) : la fraise passe au-dessus.', { n: tabs.length })); } } /* 1.633 : ébauche et finition passent au-dessus des ponts d'attache (avant : seul le détourage les gardait) */
  if (avo.length) { /* reliefs évités : zone interdite (empreinte, plus la marge), la fraise remonte et passe au-dessus en rapide */
    const A = relWith(fc, fc === 2, () => reliefCompose(c, true, avo, undefined, undefined, ign.length ? ign : null)).M; let Az = A;
    const mg = Math.max(0, +p.rlAvoidM || 0); if (mg > 0) { const f = new Float64Array(N); for (let q = 0; q < N; q++) f[q] = A[q] ? 0 : Infinity; relEDT(f, nx, ny); const r = mg / cx; Az = new Uint8Array(N); for (let q = 0; q < N; q++) Az[q] = f[q] <= r ? 1 : 0; }
    mb.m = relKeepOut(mb.m, (x, y) => { const i = Math.round(x / cx), j = Math.round(y / cy); return i >= 0 && j >= 0 && i < nx && j < ny && Az[j * nx + i] === 1; }, M.clearZ, plunge, c);
    if (!mb.m.some(m => m.g === 1)) throw new Error(tr('Rien à usiner : tout est dans les reliefs évités.')); }
  if (!mb.m.length) throw new Error(tr('Rien à usiner dans la limite choisie.'));
  if (-R.min > st.t + 1e-6) warns.push(tr('Le relief dépasse l’épaisseur du brut : il est coupé au fond. Augmentez l’épaisseur du brut ou réduisez la hauteur du relief.'));
  if (R.max > 1e-6) warns.push(tr('Une partie du relief dépasse le dessus du brut : elle n’est pas usinée. Abaissez le relief ou augmentez l’épaisseur du brut.'));
  if (fin && tool.type === 'flat') warns.push(tr('Finition avec une fraise droite : la surface sortira en marches. Préférez une fraise hémisphérique ou conique à bout sphérique.'));
  return { moves: mb.m, warns, info: (fin ? tr('finition') + ' · ' + (p.rlFStrat === 'waterline' ? box_nlev.v + ' ' + tr('niveaux Z') + ' · ' + box_nl.v + ' ' + tr('contours') : p.rlFStrat === 'offset' ? box_nl.v + ' ' + tr('contours décalés') : box_nl.v + ' ' + tr('lignes') + (p.rlCross ? ' ' + tr('croisées') : '')) : tr('ébauche') + ' · ' + (p.rlRStrat === 'raster' ? tr('balayage 3D') + ' · ' : '') + box_nlev.v + ' ' + tr('niveaux')) + ' · ' + tr('pas latéral') + ' ' + fr(step, 2) + ' mm' };
}

/* ponts d'attache des reliefs usinés, dans le repère de la face fc : rectangle élargi de rT (rayon de l'outil) et hauteur du dessus ; tabZ(x, y) : dessus du pont sous ce point (−∞ hors des ponts) */
function relTabsZ(its, fc, rT) { const st = S.stock, tabs = [], fy = st.flip === 'y';
  for (const it of its) { if (relFace(it) !== fc) continue; const m = relTabsAny(it); if (!m) continue;
    for (const T of relTabRects(m)) { const top = relTwo(m) ? (fc === 2 ? -st.t - T.zb : T.zt) : T.zt; let c0 = T.c, n = T.n, t = T.t; if (fc === 2) { c0 = flipPt(c0); n = fy ? [-n[0], n[1]] : [n[0], -n[1]]; t = fy ? [-t[0], t[1]] : [t[0], -t[1]]; } tabs.push({ c: c0, n, t, d0: T.d0 - rT, d1: T.d1 + rT, h: T.h + rT, top }); } }
  const tabZ = (x, y) => { let z = -Infinity; for (const T of tabs) { const px = x - T.c[0], py = y - T.c[1], d = px * T.n[0] + py * T.n[1], e = px * T.t[0] + py * T.t[1]; if (d >= T.d0 && d <= T.d1 && Math.abs(e) <= T.h && T.top > z) z = T.top; } return z; };
  return { tabs, tabZ }; }
/* 1.633 : les mouvements de coupe qui descendent sous le dessus d'un pont sont relevés à ce dessus : la fraise monte à la verticale avant le pont, le survole, et redescend après en plongée */
function relTabLift(mv, tabZ, c, plunge) {
  const out = [], st = Math.max(0.02, c / 2); let p = null;
  for (const m of mv) {
    if (m.g !== 1 || !p || m.x === undefined) { out.push(m); if (m.x !== undefined) p = m; continue; }
    const L = Math.hypot(m.x - p.x, m.y - p.y), n = Math.max(1, Math.ceil(L / st)); let hit = false;
    for (let k = 0; k <= n; k++) { const t = k / n, z = p.z + (m.z - p.z) * t; if (tabZ(p.x + (m.x - p.x) * t, p.y + (m.y - p.y) * t) > z + 1e-6) { hit = true; break; } }
    if (!hit) { out.push(m); p = m; continue; }
    let cz = Math.max(p.z, tabZ(p.x, p.y)), px = p.x, py = p.y; if (cz > p.z + 1e-6) out.push({ g: 1, x: px, y: py, z: cz, f: m.f });
    for (let k = 1; k <= n; k++) { const t = k / n, x = p.x + (m.x - p.x) * t, y = p.y + (m.y - p.y) * t, z0 = p.z + (m.z - p.z) * t, z = Math.max(z0, tabZ(x, y));
      if (z > cz + 1e-6) { out.push({ g: 1, x: px, y: py, z, f: m.f }); out.push({ g: 1, x, y, z, f: m.f }); }
      else if (z < cz - 1e-6 && cz > z0 + 1e-6) { out.push({ g: 1, x, y, z: cz, f: m.f }); out.push({ g: 1, x, y, z, f: plunge }); }
      else out.push({ g: 1, x, y, z, f: m.f });
      cz = z; px = x; py = y; }
    p = out[out.length - 1]; }
  return out;
}
/* zone interdite (reliefs évités) : chaque mouvement est découpé ; dans la zone, la fraise remonte à zc et passe au-dessus en rapide, puis redescend en plongée */
function relKeepOut(mv, inZ, zc, plunge, c) {
  const out = [], st = Math.max(0.02, c / 2); let px = null, py = 0, pz = 0, up = false, ax = null, ay = 0, az = 0;
  const put = m => { if (ax !== null && Math.abs(m.x - ax) < 1e-9 && Math.abs(m.y - ay) < 1e-9 && Math.abs(m.z - az) < 1e-9) return; out.push(m); ax = m.x; ay = m.y; az = m.z; };
  for (const m of mv) {
    if (px === null || (pz >= zc - 1e-6 && m.z >= zc - 1e-6)) { if (up && ax !== null && az < zc) put({ g: 0, x: ax, y: ay, z: zc }); put(m.g === 1 ? { g: 1, x: m.x, y: m.y, z: m.z, f: m.f } : m); up = false; px = m.x; py = m.y; pz = m.z; continue; }
    const L = Math.hypot(m.x - px, m.y - py), n = Math.max(1, Math.ceil(L / st)); let prev = [px, py, pz];
    for (let k = 1; k <= n; k++) { const t = k / n, q = [px + (m.x - px) * t, py + (m.y - py) * t, pz + (m.z - pz) * t], ins = q[2] < zc - 1e-6 && inZ(q[0], q[1]);
      if (!up && ins) { put(m.g === 1 ? { g: 1, x: prev[0], y: prev[1], z: prev[2], f: m.f } : { g: 0, x: prev[0], y: prev[1], z: prev[2] }); put({ g: 0, x: prev[0], y: prev[1], z: zc }); up = true; }
      else if (up && !ins) { put({ g: 0, x: q[0], y: q[1], z: zc }); if (q[2] + 0.5 < zc) put({ g: 0, x: q[0], y: q[1], z: q[2] + 0.5 }); put({ g: 1, x: q[0], y: q[1], z: q[2], f: plunge }); up = false; }
      prev = q; }
    if (!up) put(m.g === 1 ? { g: 1, x: m.x, y: m.y, z: m.z, f: m.f } : m);
    px = m.x; py = m.y; pz = m.z; }
  if (up && ax !== null && az < zc) put({ g: 0, x: ax, y: ay, z: zc });
  return out;
}

// ---------- FILETAGE (fraise à fileter monodent, interpolation hélicoïdale) ----------
// filet ISO à 60° : intérieur jusqu'au Ø nominal, extérieur jusqu'au Ø de fond d = D − 1,2269·P ; toujours en avalant :
// intérieur = G3 (vers le haut à droite, vers le bas à gauche), extérieur = G2 (vers le bas à droite, vers le haut à gauche)
function threadGeo(p, tool, d0) {
  const P = Math.max(0.2, +p.thPitch || 1.25), D = +p.thD > 0 ? +p.thD : d0, rt = tool.dia / 2, inner = p.thSide !== 'out';
  const D1 = D - 1.0825 * P, d3 = D - 1.2269 * P;
  const j = Math.max(0, Math.min(P, +p.thClear || 0)); // jeu radial (bois, impression) : taraudage plus profond, vis plus maigre
  return { P, D, rt, inner, D1, d3, j, tap: D - P, r0: inner ? D1 / 2 - rt : D / 2 + rt, rf: inner ? D / 2 - rt + j : d3 / 2 + rt - j };
}
function buildThread(p, tool, shapes, M) {
  if (S.stock.rotary && S.stock.rotary.on) return buildRotThread(p, tool, shapes, M); /* 1.775 */
  if (!tool || tool.type !== 'thread') throw new Error('Choisissez une fraise à fileter (type « Fraise à fileter » dans la bibliothèque).');
  const depth = +p.depth; if (!(depth > 0)) throw new Error('Indiquez la longueur filetée (profondeur de coupe).');
  const holes = shapes.filter(s => s.closed && s.pts.length > 2).map(s => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of s.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } return { c: [(x0 + x1) / 2, (y0 + y1) / 2], d: Math.max(x1 - x0, y1 - y0) }; });
  if (!holes.length) throw new Error('Sélectionnez des cercles : chaque filetage est centré sur un cercle.');
  const mb = new MB(M), warns = [], n = Math.max(1, Math.min(10, Math.round(+p.thPasses || 1))), RH = p.thHand !== 'L';
  const nSeg = (R, sweep) => Math.max(Math.ceil(sweep / (Math.PI / 18)), Math.ceil(sweep / (2 * Math.acos(Math.max(-1, 1 - 0.01 / Math.max(R, 0.02))))));
  let g0 = null; const threads = [];
  for (const h of orderNN(holes, o => o.c)) {
    const G = threadGeo(p, tool, h.d); g0 = g0 || G; const [x, y] = h.c, P = G.P, sg = G.inner ? 1 : -1, up = G.inner === RH;
    if (G.inner && G.r0 < 0.05) throw new Error(trf('Fraise trop grosse : Ø{t} pour un taraudage Ø{d} au pas de {p} (perçage préalable Ø{a}).', { t: fr(tool.dia).replace(/,?0+$/, ''), d: fr(G.D).replace(/,?0+$/, ''), p: fr(P).replace(/,?0+$/, ''), a: fr(G.D1) }));
    if (!G.inner && G.rf <= G.rt + 0.05) throw new Error('Diamètre de vis trop petit pour ce pas.');
    const NS = Math.max(1, Math.min(8, Math.round(+p.thStarts || 1))), Ld = P * NS; // plusieurs filets : avance du pas × nombre de filets par tour (le pas reste la distance entre deux filets voisins)
    const turns = Math.ceil(depth / Ld) + 1, zLo = -depth, zHi = zLo + turns * Ld, zS = up ? zLo : zHi, zE = up ? zHi : zLo;
    const radii = []; for (let k = 1; k <= n; k++) radii.push(G.r0 + (G.rf - G.r0) * k / n);
    const out = G.r0 + 2; // extérieur : départ à 2 mm du Ø nominal
    for (let st = 0; st < NS; st++) { const ph = 2 * Math.PI * st / NS, cR = Math.cos(ph), sR = Math.sin(ph), g1 = (px, py, z, f) => { const dx = px - x, dy = py - y; mb.g1(x + dx * cR - dy * sR, y + dx * sR + dy * cR, z, f); }, ap = (px, py, z, f) => { const dx = px - x, dy = py - y; mb.approach(x + dx * cR - dy * sR, y + dx * sR + dy * cR, z, f); }; // chaque filet : même trajet tourné de 360°/n (= décalé d'un pas)
    radii.forEach((r, ri) => {
      const fc = Math.max(10, Math.round(tool.feed * r / (G.inner ? r + G.rt : Math.max(0.1, r - G.rt)))); // avance au centre de l'outil, tranchant à l'avance de l'outil
      const zT = zS > 0 ? zS : 0;
      if (G.inner) { ap(x, y, zT, tool.plunge); g1(x, y, zS, tool.plunge); }
      else { ap(x + out, y, zT, tool.plunge); g1(x + out, y, zS, tool.plunge); }
      // entrée tangente en demi-cercle
      const rr = G.inner ? r / 2 : (out - r) / 2;
      const NL = nSeg(rr, Math.PI), N = nSeg(r, 2 * Math.PI);
      if (G.inner) for (let i = 1; i <= NL; i++) { const t = Math.PI + Math.PI * i / NL; g1(x + r / 2 + rr * Math.cos(t), y + rr * Math.sin(t), zS, fc); }
      else for (let i = 1; i <= NL; i++) { const t = Math.PI * i / NL; g1(x + (r + out) / 2 + rr * Math.cos(t), y + rr * Math.sin(t), zS, fc); }
      // hélice (la dernière passe porte les repères de temps de l'aperçu 3D)
      const last = ri === radii.length - 1 && st === NS - 1, k = threads.length;
      for (let i = 1; i <= turns * N; i++) { const a = sg * 2 * Math.PI * i / N; g1(x + r * Math.cos(a), y + r * Math.sin(a), zS + (zE - zS) * i / (turns * N), fc); if (last && i === 1) mb.m[mb.m.length - 1].thS = k + 1; if (last && i === turns * N) mb.m[mb.m.length - 1].thE = k + 1; }
      // sortie tangente
      if (G.inner) for (let i = 1; i <= NL; i++) { const t = Math.PI * i / NL; g1(x + r / 2 + rr * Math.cos(t), y + rr * Math.sin(t), zE, fc); }
      else for (let i = 1; i <= NL; i++) { const t = Math.PI + Math.PI * i / NL; g1(x + (r + out) / 2 + rr * Math.cos(t), y + rr * Math.sin(t), zE, fc); }
      mb.up(M.clearZ);
    });
    }
    threads.push({ c: [x, y], inner: G.inner, D: G.D, Dm: G.inner ? G.D1 : G.d3, P, ns: NS, zS, zE, zLo, sg, turns });
  }
  mb.up(M.safeZ);
  if (+tool.flen > 0 && depth > +tool.flen) warns.push(trf('Risque de casse : la longueur filetée ({l} mm) dépasse la longueur utile de la fraise ({f} mm). Réduisez la longueur filetée ou prenez une fraise plus longue.', { l: fr(depth, 1), f: fr(+tool.flen, 1) }));
  if (!g0.inner) warns.push(tr('Filetage extérieur : l’outil descend à côté du cylindre et casse s’il rencontre la matière. Videz d’abord le tour de la vis (poche).'));
  const nm = (g0.D % 1 ? fr(g0.D, 1) : String(g0.D)) + ' × ' + String(+g0.P.toFixed(3)).replace('.', ',');
  return { moves: mb.m, warns, threads, info: holes.length + ' × ' + (g0.inner ? 'M' : 'vis M') + nm + (RH ? '' : ' ' + tr('à gauche')) + (g0.inner ? ' · ' + tr('perçage préalable') + ' Ø' + fr(g0.tap, 2).replace(/,?0+$/, '') : '') + (n > 1 ? ' · ' + n + ' ' + tr('passes') : '') + (+p.thStarts > 1 ? ' · ' + Math.round(+p.thStarts) + ' ' + tr('filets') : '') };
}

// ---------- PERÇAGE ----------
// un trou au centre de chaque forme fermée ; débourrage écrit en G0/G1 (GRBL n'a pas de G83) ; chaque trou porte m.cy pour les cycles G81/G83
function buildDrill(p, tool, shapes, M) {
  const depth = +p.depth; if (!(depth > 0)) throw new Error('Indiquez une profondeur.');
  const holes = shapes.filter(s => s.closed && s.pts.length > 2).map(s => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of s.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } return { c: [(x0 + x1) / 2, (y0 + y1) / 2], d: Math.max(x1 - x0, y1 - y0) }; });
  if (!holes.length) throw new Error('Sélectionnez des cercles ou des formes fermées : chaque trou est percé en leur centre.');
  const peck = +p.peck > 0 ? +p.peck : depth, dwell = Math.max(0, +p.dwell || 0), up = Math.max(0.5, Math.min(M.clearZ, 2)), warns = [];
  const mb = new MB(M);
  const R = tool.dia / 2, climb = p.dir !== 'conv', stepH = tool.dia * Math.max(0.05, 1 - (+tool.over || 0) / 100); let nHel = 0;
  const helOK = h => p.helixHoles !== false && tool.type === 'flat' && h.d > tool.dia * 1.05;
  for (const h of orderNN(holes, o => o.c)) {
    const [x, y] = h.c;
    if (helOK(h)) {
      nHel++; const rF = h.d / 2 - R, radii = []; for (let r = rF; r > 1e-6; r -= stepH) radii.unshift(r); if (radii[0] > R * 0.9) radii.unshift(Math.min(R * 0.5, radii[0] / 2));
      const sg = climb ? 1 : -1, disk = []; for (let k = 0; k < 48; k++) { const a = 2 * Math.PI * k / 48; disk.push([x + (rF + 0.01) * Math.cos(a), y + (rF + 0.01) * Math.sin(a)]); } mb.lift = liftIn(M, [disk], 0); /* d'un rayon au suivant dans le même trou : retrait juste au-dessus du brut */
      for (const r of radii) {
        mb.approach(x + r, y, 0, tool.plunge); const pitch = helixPitchOf(p, r), turns = Math.max(1, Math.ceil(depth / pitch)), n = turns * 36;
        for (let i = 1; i <= n; i++) { const a = sg * 2 * Math.PI * i / 36; mb.g1(x + r * Math.cos(a), y + r * Math.sin(a), -depth * i / n, tool.feed); }
        for (let i = 1; i <= 36; i++) { const a = sg * 2 * Math.PI * i / 36; mb.g1(x + r * Math.cos(a), y + r * Math.sin(a), -depth, tool.feed); }
        mb.g1(x + r * 0.5, y, -depth, tool.feed);
      }
      mb.lift = null; mb.up(M.clearZ); continue;
    }
    const s0 = mb.m.length; mb.approach(x, y, 0, tool.plunge); let cur = 0;
    while (cur > -depth + 1e-9) {
      const nz = Math.max(-depth, cur - peck);
      if (cur < 0) mb.g0(x, y, cur + 0.5);
      mb.g1(x, y, nz, tool.plunge); cur = nz;
      if (cur > -depth + 1e-9) mb.g0(x, y, up);
    }
    if (dwell > 0) mb.m.push({ g: 4, x, y, z: mb.z, p: dwell });
    mb.up(M.clearZ);
    // cycle : G81 simple, G82 avec temporisation, G83 avec débourrage (G83 n'a pas de temporisation : ce cas reste écrit en G0/G1)
    if (!(+p.peck > 0 && dwell > 0)) { const cy = { x, y, zb: -depth, r: up, q: +p.peck > 0 ? +p.peck : 0, p: dwell, f: tool.plunge }; for (let i = s0; i < mb.m.length; i++) mb.m[i].cy = cy; }
  }
  mb.up(M.safeZ);
  const big = holes.filter(h => h.d > tool.dia * 1.05 && !helOK(h)).length, small = holes.filter(h => h.d < tool.dia * 0.95).length;
  if (big && tool.type === 'flat') warns.push(trf('{n} trou(s) plus grand(s) que la fraise : percé(s) à Ø{d} au lieu du diamètre dessiné (cochez l’usinage en hélice).', { n: big, d: String(+(+tool.dia).toFixed(3)).replace('.', ',') }));
  if (small) warns.push(trf('{n} trou(s) dessiné(s) plus petit(s) que l’outil : ils sortent au diamètre de l’outil. Prenez un foret ou une fraise plus fine.', { n: small }));
  return { moves: mb.m, warns, holes: holes.map(h => h.c), info: holes.length + ' trou' + (holes.length > 1 ? 's' : '') + (nHel ? ' · ' + nHel + ' en hélice' : '') + (+p.peck > 0 ? ' · débourrage ' + String(+p.peck).replace('.', ',') + ' mm' : '') };
}

// ---------- coins (chanfrein / congé) ----------
function cornerTh(pts, closed, i) {
  const n = pts.length; if (!closed && (i === 0 || i === n - 1)) return Math.PI;
  const P = pts[(i - 1 + n) % n], V = pts[i], N = pts[(i + 1) % n];
  const a = sub(P, V), b = sub(N, V), la = Math.hypot(...a), lb = Math.hypot(...b); if (la < 1e-6 || lb < 1e-6) return Math.PI;
  return Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (la * lb))));
}

// ---------- PONTS D'ATTACHE ----------
function placeTabs(loop, n) {
  const P = loop.concat([loop[0]]), c = cumLen(P), per = c[c.length - 1], out = []; if (per < 1e-6) return out;
  for (let k = 0; k < n; k++) {
    const s = per * (k + 0.5) / n; let i = 1; while (i < c.length - 1 && c[i] < s) i++;
    const a = P[i - 1], b = P[i], t = (s - c[i - 1]) / ((c[i] - c[i - 1]) || 1);
    out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, a: Math.atan2(b[1] - a[1], b[0] - a[0]) });
  }
  return out;
}
function projectOnLoops(loops, q) {
  let best = null;
  for (const l of loops) { const n = l.length; for (let i = 0; i < n; i++) { const a = l[i], b = l[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; if (L2 < 1e-12) continue; let t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); const x = a[0] + dx * t, y = a[1] + dy * t, d = Math.hypot(q[0] - x, q[1] - y); if (!best || d < best.d) best = { x, y, a: Math.atan2(dy, dx), d }; } }
  return best;
}
// relève les passes sous le dessus des ponts : forme plate (marche) ou triangulaire (rampe)
function applyTabs(mv, tabs, rad, zBot, tabH, tri, plungeF) {
  if (!tabs.length || !(tabH > 0)) return mv;
  const zTop = zBot + tabH, lim = (x, y) => { let z = -Infinity; for (const c of tabs) { const d = Math.hypot(x - c.x, y - c.y); if (d < rad) z = Math.max(z, zBot + (tri ? tabH * (1 - d / rad) : tabH)); } return z; };
  const out = []; let prev = null;
  for (const m of mv) {
    if (m.g !== 1 || !prev || Math.min(prev.z, m.z) >= zTop - 1e-9) { out.push(m); prev = m; continue; }
    const dx = m.x - prev.x, dy = m.y - prev.y, L2 = dx * dx + dy * dy, ts = [];
    if (L2 > 1e-12) for (const c of tabs) {
      const fx = prev.x - c.x, fy = prev.y - c.y, bq = 2 * (fx * dx + fy * dy), cq = fx * fx + fy * fy - rad * rad, D = bq * bq - 4 * L2 * cq; if (D <= 0) continue;
      const sq = Math.sqrt(D), t1 = (-bq - sq) / (2 * L2), t2 = (-bq + sq) / (2 * L2);
      for (const t of [t1, t2]) if (t > 1e-9 && t < 1 - 1e-9) ts.push(t);
      if (tri) { const n = Math.ceil(Math.sqrt(L2) / 0.5); for (let k = 1; k < n; k++) { const t = k / n, X = prev.x + dx * t, Y = prev.y + dy * t; if (Math.hypot(X - c.x, Y - c.y) < rad) ts.push(t); } }
    }
    ts.sort((a, b) => a - b);
    const Z = t => { const X = prev.x + dx * t, Y = prev.y + dy * t, zc = prev.z + (m.z - prev.z) * t; return Math.max(zc, lim(X, Y)); };
    let lastZ = Z(0);
    for (const t of ts) {
      const X = prev.x + dx * t, Y = prev.y + dy * t, z0 = Z(Math.max(0, t - 1e-7)), z1 = Z(Math.min(1, t + 1e-7));
      out.push({ g: 1, x: X, y: Y, z: z0, f: z0 < lastZ - 1e-9 ? plungeF : m.f });
      if (Math.abs(z1 - z0) > 1e-6) out.push({ g: 1, x: X, y: Y, z: z1, f: z1 < z0 ? plungeF : m.f });
      lastZ = z1;
    }
    const zf = Z(1); out.push({ ...m, z: zf, f: zf < lastZ - 1e-6 && ts.length ? m.f : m.f });
    prev = m;
  }
  return out;
}

// ---------- ARCS G2/G3 ----------
function circ3(a, b, c) { const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); if (Math.abs(d) < 1e-12) return null; const A = a[0] * a[0] + a[1] * a[1], B = b[0] * b[0] + b[1] * b[1], C = c[0] * c[0] + c[1] * c[1]; const x = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d, y = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d; return { x, y, r: Math.hypot(a[0] - x, a[1] - y) }; }
function arcFit(pts, tol) {
  const k = pts.length - 1, c = circ3(pts[0], pts[k >> 1], pts[k]); if (!c || c.r > 2000 || c.r < 0.05) return null;
  let sweep = 0, sg = 0;
  for (let i = 0; i <= k; i++) {
    if (Math.abs(Math.hypot(pts[i][0] - c.x, pts[i][1] - c.y) - c.r) > tol) return null;
    if (i) { let d = Math.atan2(pts[i][1] - c.y, pts[i][0] - c.x) - Math.atan2(pts[i - 1][1] - c.y, pts[i - 1][0] - c.x); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; if (Math.abs(d) > 0.45 || Math.abs(d) < 1e-9) return null; const s = Math.sign(d); if (sg && s !== sg) return null; sg = s; sweep += d; }
    if (i > 0) { /* 1.687 : flèche de chaque corde, la dernière comprise (avant : non vérifiée ; un petit groupe de points suivi d'une longue droite donnait un arc de rayon 1 m, 4 mm à côté de la droite) */ const mx = (pts[i - 1][0] + pts[i][0]) / 2, my = (pts[i - 1][1] + pts[i][1]) / 2; if (Math.abs(Math.hypot(mx - c.x, my - c.y) - c.r) > tol * 3) return null; }
  }
  if (Math.abs(sweep) > 5.9) return null;
  if (pts[0].length > 2 && Math.abs(pts[k][2] - pts[0][2]) > 1e-9) { let cum = 0; for (let i = 1; i <= k; i++) { let d = Math.atan2(pts[i][1] - c.y, pts[i][0] - c.x) - Math.atan2(pts[i - 1][1] - c.y, pts[i - 1][0] - c.x); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; cum += d; if (Math.abs(pts[i][2] - (pts[0][2] + (pts[k][2] - pts[0][2]) * cum / sweep)) > 0.005) return null; } }
  return { cx: c.x, cy: c.y, dir: sweep > 0 ? 3 : 2 };
}
// regroupe les suites de G1 à Z et avance constants posées sur un cercle
/* 1.586 : segments alignés fusionnés à l'écriture du G-code. Suite de G1 de même avance (sans arc ni cycle) : on ne garde que les points qui s'écartent de plus de tol de la droite (Douglas-Peucker en 3D). tol 0,002 mm : seuls les points alignés partent, la trajectoire ne change pas ; tol plus grand (« Lissage » de la machine) : retire aussi les points presque alignés */
function mergeLines(mv, tol) {
  if (!(tol > 0) || !mv || mv.length < 3) return mv; const out = []; let i = 0; const plain = m => m.g === 1 && m.i == null && !m.cy && m.x != null;
  const dseg = (P, A, B) => { const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], l2 = dx * dx + dy * dy + dz * dz; let t = l2 ? ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy + (P[2] - A[2]) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = A[0] + dx * t - P[0], ey = A[1] + dy * t - P[1], ez = A[2] + dz * t - P[2]; return Math.sqrt(ex * ex + ey * ey + ez * ez); };
  while (i < mv.length) {
    const m = mv[i], p = out.length ? out[out.length - 1] : null;
    if (!p || p.x == null || !plain(m)) { out.push(m); i++; continue; }
    let j = i; while (j + 1 < mv.length && plain(mv[j + 1]) && mv[j + 1].f === m.f) j++;
    if (j - i < 1) { out.push(m); i++; continue; }
    const P = [[p.x, p.y, p.z]]; for (let q = i; q <= j; q++) P.push([mv[q].x, mv[q].y, mv[q].z]);
    const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
    while (st.length) { const [a, b] = st.pop(); let md = -1, mk = -1; for (let k = a + 1; k < b; k++) { const d = dseg(P[k], P[a], P[b]); if (d > md) { md = d; mk = k; } } if (md > tol) { keep[mk] = 1; st.push([a, mk], [mk, b]); } }
    for (let k = 1; k < P.length; k++) if (keep[k]) out.push(mv[i + k - 1]);
    i = j + 1;
  }
  return out;
}
/* 1.688 : déplacements de moins de 0,01 mm entre deux mouvements à la même profondeur supprimés à l'écriture du G-code (souvent un pas d'un micron entre deux arcs).
   Un pas aussi court part dans n'importe quelle direction : le contrôleur y voit un virage brusque, ralentit presque à l'arrêt puis réaccélère (saccades, brûlures).
   L'arc suivant garde son centre (I J recalculés depuis le point précédent) : la trajectoire bouge de moins de 0,01 mm. */
function dropTiny(mv, tol = 0.01) {
  if (!mv || mv.length < 3) return mv; const out = []; let nx = null;
  for (let k = 0; k < mv.length; k++) {
    const m = nx || mv[k], p = out[out.length - 1], n = mv[k + 1]; nx = null;
    if (p && n && m.g === 1 && !m.cy && m.x != null && p.x != null && n.x != null && m.z === p.z && n.z === m.z && (n.g === 1 || n.g === 2 || n.g === 3) && !n.cy && Math.hypot(m.x - p.x, m.y - p.y) < tol) {
      if (n.g === 2 || n.g === 3) { /* 1.690 : centre recalculé pour que le nouveau départ et l'arrivée soient à la même distance du centre (GRBL refuse un arc dont les deux rayons diffèrent de plus de 0,005 mm et 0,1 % : error:33) ; même rayon, centre du même côté qu'avant */
        const ox = m.x + n.i, oy = m.y + n.j, r = Math.hypot(n.i, n.j), dx = n.x - p.x, dy = n.y - p.y, c = Math.hypot(dx, dy);
        if (!(c > 1e-6) || c / 2 > r) { out.push(m); continue; } // arc impossible avec ce départ : on garde le petit déplacement
        const mx = (p.x + n.x) / 2, my = (p.y + n.y) / 2, h = Math.sqrt(r * r - c * c / 4), ux = -dy / c, uy = dx / c, s = (ox - mx) * ux + (oy - my) * uy >= 0 ? 1 : -1;
        nx = { ...n, i: mx + s * h * ux - p.x, j: my + s * h * uy - p.y }; } // copie : les mouvements du parcours restent intacts
      continue;
    }
    out.push(m);
  }
  return out;
}
const gcTol = M => +M.smooth > 0 ? Math.min(0.5, +M.smooth) : 0.002;
/* 1.602 : parcours 3D (relief, mâle d'incrustation sur relief, projection sur relief) : points regroupés à 0,02 mm par défaut, comme Aspire et FreeCAD (1 point / 1 à 1,6 mm en finition) ;
   une ligne de G-code tous les 0,1 à 0,9 mm saturait la mémoire d'anticipation des contrôleurs (GRBL : 16 blocs) et la machine saccadait. Un réglage « Lissage du G-code » choisi garde la main. */
const tp3D = tp => !!(tp && (tp.type === 'relief' || (tp.p && (tp.p.ilRel || tp.p.proj))));
const gcTolTp = (M, tp) => +M.smooth > 0 ? Math.min(0.5, +M.smooth) : tp3D(tp) ? 0.02 : 0.002;
function tpStatsOf(tp) { const M = S.machine, acc = M.acc == null || M.acc === '' ? 400 : +M.acc; return moveStats(acc > 0 ? mergeLines(tp.moves, gcTolTp(M, tp)) : tp.moves, M.rapid, acc); } // temps estimé sur les mouvements envoyés à la machine (points regroupés), avec l'accélération
function fitArcs(mv, tol) {
  const out = []; let i = 0;
  while (i < mv.length) {
    const m = mv[i], p = i ? mv[i - 1] : null;
    if (!p || m.g !== 1 || p.g === 4) { out.push(m); i++; continue; }
    let best = -1, bc = null, j = i;
    while (j + 1 < mv.length && mv[j + 1].g === 1 && mv[j + 1].f === m.f) {
      j++; if (j - i + 2 < 5) continue;
      const pts = [[p.x, p.y, p.z]]; for (let q = i; q <= j; q++) pts.push([mv[q].x, mv[q].y, mv[q].z]);
      const f = arcFit(pts, tol); if (f) { best = j; bc = f; } else if (best >= 0 ? j - best > 2 : j - i > 6) break;
    }
    if (best >= 0) { const e = mv[best]; out.push({ g: bc.dir, x: e.x, y: e.y, z: e.z, f: m.f, i: bc.cx - p.x, j: bc.cy - p.y }); i = best + 1; }
    else { out.push(m); i++; }
  }
  return arcTanSnap(out);
}
// raccord ligne / arc au point de tangence exact : quand la ligne voisine est tangente au cercle (à 2 µm près), l'arc commence ou finit là où la ligne le touche (X-88 et non X-88,033 pour un coin de rayon 15), comme un arc dessiné
function arcTanSnap(out) {
  const plan = (a, b) => a && b && a.g === 1 && Math.abs(a.z - b.z) < 1e-9, tan = (A, B, cx, cy, r) => {
    const dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy; if (l2 < 0.01) return null;
    const t = ((cx - A.x) * dx + (cy - A.y) * dy) / l2, tx = A.x + dx * t, ty = A.y + dy * t;
    return t >= 0 && t <= 1 && Math.abs(Math.hypot(cx - tx, cy - ty) - r) < 2e-3 ? { x: tx, y: ty } : null; };
  for (let k = 2; k < out.length; k++) {
    const a = out[k]; if (a.g !== 2 && a.g !== 3) continue; const p = out[k - 1]; if (p.x === undefined || Math.abs(p.z - a.z) > 1e-9) continue;
    const cx = p.x + a.i, cy = p.y + a.j, r = Math.hypot(a.i, a.j);
    if (plan(p, out[k - 2])) { const T = tan(out[k - 2], p, cx, cy, r); if (T && Math.hypot(T.x - p.x, T.y - p.y) < 0.2) { out[k - 1] = { ...p, x: T.x, y: T.y }; a.i = cx - T.x; a.j = cy - T.y; } } // copie : les mouvements du parcours restent intacts
    const n = out[k + 1]; if (plan(n, a)) { const T = tan(a, n, cx, cy, r); if (T && Math.hypot(T.x - a.x, T.y - a.y) < 0.2) { a.x = T.x; a.y = T.y; } }
  }
  return out;
}

// ---------- IMBRICATION (forme réelle, grille + placement bas-gauche) ----------
function nestRaster(loops, lines, ang, cell) {
  const co = Math.cos(ang), si = Math.sin(ang), R = q => [q[0] * co - q[1] * si, q[0] * si + q[1] * co];
  const L = loops.map(l => l.map(R)), PL = lines.map(l => l.map(R)), P = PL.flat(); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of P) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  for (const l of L) for (const q of l) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  const w = Math.max(1, Math.floor((x1 - x0) / cell) + 1), h = Math.max(1, Math.floor((y1 - y0) / cell) + 1), bm = new Uint8Array(w * h);
  const mark = (x, y) => { const i = Math.min(w - 1, Math.max(0, Math.floor((x - x0) / cell))), j = Math.min(h - 1, Math.max(0, Math.floor((y - y0) / cell))); bm[j * w + i] = 1; };
  for (let j = 0; j < h; j++) {
    const y = y0 + (j + 0.5) * cell, xs = [];
    for (const l of L) for (let k = 0; k < l.length; k++) { const a = l[k], b = l[(k + 1) % l.length]; if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) { const i0 = Math.max(0, Math.floor((xs[k] - x0) / cell)), i1 = Math.min(w - 1, Math.floor((xs[k + 1] - x0) / cell)); for (let i = i0; i <= i1; i++) bm[j * w + i] = 1; }
  }
  const seg = (a, b) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell * 0.5))); for (let k = 0; k <= n; k++) mark(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); };
  for (const l of L) for (let k = 0; k < l.length; k++) seg(l[k], l[(k + 1) % l.length]);
  for (const l of PL) { for (let k = 1; k < l.length; k++) seg(l[k - 1], l[k]); if (l.length === 1) mark(l[0][0], l[0][1]); }
  const rows = []; for (let j = 0; j < h; j++) { const r = []; let st = -1; for (let i = 0; i <= w; i++) { const v = i < w && bm[j * w + i]; if (v && st < 0) st = i; if (!v && st >= 0) { r.push([st, i - 1]); st = -1; } } rows.push(r); }
  return { w, h, rows, ox: x0, oy: y0, area: bm.reduce((a, b) => a + b, 0) };
}
function mergeIv(iv) { iv.sort((a, b) => a[0] - b[0]); const o = []; for (const v of iv) { if (o.length && v[0] <= o[o.length - 1][1] + 1) o[o.length - 1][1] = Math.max(o[o.length - 1][1], v[1]); else o.push([v[0], v[1]]); } return o; }
function nestDilate(m, rs) {
  const rows = [];
  for (let j = -rs; j < m.h + rs; j++) { const iv = []; for (let dy = -rs; dy <= rs; dy++) { const r = m.rows[j + dy]; if (!r) continue; const e = Math.floor(Math.sqrt(Math.max(0, rs * rs - dy * dy))); for (const [a, b] of r) iv.push([a - e, b + e]); } rows.push(mergeIv(iv)); }
  return { rows, off: -rs };
}
// parts : [{ id, loops, pts }] ; sheet : { x0, y0, w, h } ; renvoie les placements et les pièces non placées
function nestParts(parts, sheet, o) {
  const cell = o.cell, rs = Math.max(0, Math.ceil(o.spacing / cell)), mg = Math.max(0, Math.ceil(o.margin / cell));
  const Gw = Math.floor(sheet.w / cell), Gh = Math.floor(sheet.h / cell), occ = Array.from({ length: Gh }, () => []);
  const prep = parts.map(p => ({ p, var: o.angles.map(a => { const m = nestRaster(p.loops, p.lines || (p.pts ? [p.pts] : []), a, cell); return { a, m, d: nestDilate(m, rs) }; }) }));
  prep.sort((A, B) => B.var[0].m.area - A.var[0].m.area);
  const placed = [], failed = []; let used = 0;
  for (const it of prep) {
    let best = null;
    for (const v of it.var) {
      const m = v.m, xmin = mg, xmax = Gw - mg - m.w, ymin = mg, ymax = Gh - mg - m.h; if (xmax < xmin || ymax < ymin) continue;
      for (let Y = ymin; Y <= ymax; Y++) {
        if (best && Y > best.Y) break;
        const forb = [];
        for (let k = 0; k < v.d.rows.length; k++) { const r = Y + k + v.d.off; if (r < 0 || r >= Gh) continue; const oc = occ[r]; if (!oc.length) continue; for (const [a, b] of v.d.rows[k]) for (const [pp, qq] of oc) forb.push([pp - b, qq - a]); }
        const fm = mergeIv(forb); let X = xmin;
        for (const [a, b] of fm) { if (b < X) continue; if (a > X) break; X = b + 1; }
        if (X <= xmax) { if (!best || Y < best.Y || (Y === best.Y && X < best.X)) best = { Y, X, v }; break; }
      }
    }
    if (!best) { failed.push(it.p.id); continue; }
    const m = best.v.m; for (let j = 0; j < m.h; j++) { const r = best.Y + j; occ[r] = mergeIv(occ[r].concat(m.rows[j].map(([a, b]) => [a + best.X, b + best.X]))); }
    used += m.area;
    placed.push({ id: it.p.id, ang: best.v.a, tx: sheet.x0 + best.X * cell - m.ox, ty: sheet.y0 + best.Y * cell - m.oy });
  }
  return { placed, failed, usage: used / Math.max(1, Gw * Gh) };
}

// ---------- incrustation en V sur relief : mâle calculé d'après la cavité réelle de la femelle ----------
// femelle : gravure en V projetée sur le relief. Cavité F = min(relief, enveloppe des cônes de la fraise le long du parcours femelle).
// Surface que le mâle doit épouser : Fm = max(min(relief + E, enveloppe), relief − D + J) (E : écart au support, D : profondeur, J : jeu au fond).
// Cible du mâle : −Fm en miroir (axe de l'extension), le haut de la cible au dessus de la planche, puis pente limitée à celle du flanc de la fraise
// (une fraise en V ne creuse pas plus raide) ; usinage en balayage avec la même fraise, posée sur la cible (paliers, puis passe finale).
/* 1.623 : résultat d'un autre parcours dont celui-ci dépend (femelle de l'incrustation, poches de dégagement de la femelle) : pris tel quel s'il est à jour,
   sinon calculé sur une copie et gardé (4 au plus) : le dégagement et le V-carve du mâle ne recalculent plus chacun la femelle */
const TP_MEMO = new Map();
function tpResultFor(t) {
  const sig = tpSig(t); if ((t.moves || t.dmoves) && !t.err && !t.stale && t._sig === sig) return { moves: t.moves, dmoves: t.dmoves, err: null };
  const h = TP_MEMO.get(t.id); if (h && h.sig === sig) return h.r;
  const fc = { ...JSON.parse(JSON.stringify({ ...t, moves: null, dmoves: null, loops: null, holes: null, tabs: null, threads: null, stats: null })) }; computeTP(fc);
  const r = { moves: fc.moves, dmoves: fc.dmoves, err: fc.err }; TP_MEMO.delete(t.id); TP_MEMO.set(t.id, { sig, r }); if (TP_MEMO.size > 4) TP_MEMO.delete(TP_MEMO.keys().next().value); return r;
}
var IL_RSTEP = 0.4, IL_RINGS = true; // pas du dégagement du mâle sur relief, en fraction du diamètre
/* ilRelMaleWall : partie de ilRelMale (1.739, audit du code : fonction découpée en étapes ; même calcul, mêmes variables, reçues dans K). */
function ilRelMaleWall(K) {
  const { D, E, IJ, M, c, feed, g, hR, hc, lineMax, mb, mb0, plunge, ps, th } = K;
    /* tours décalés du contour du motif, de l'intérieur (haut de la paroi) vers l'extérieur (pied), écartés d'une profondeur de passe (écart = passe × tan du demi-angle) ;
       la pointe suit la cible hc le long du tour : la paroi a la pente du flanc de la fraise, chaque tour la finit d'un coup. Seulement là où il reste de la matière
       (sans dégagement : partout dans la bande). Liaison d'un tour au suivant (ou d'un morceau au suivant) juste au-dessus de la matière, sinon remontée. */
    const rIn = g.r(D) + 0.6, rOut = g.r(E) + 0.6, dr = Math.max(c, Math.min(ps * th, 0.25)), nR = Math.max(1, Math.ceil((rIn + rOut) / dr)), ds = Math.max(c, 0.2);
    const zAt3 = q => { const [i, j] = IJ(q); return Math.min(0, hc(i, j)); }, mat = q => { const [i, j] = IJ(q); return !hR || hR(i, j) > hc(i, j) + 0.03; };
    const fLink = (i, j) => Math.max(hc(i, j), hR ? hR(i, j) : 0), wlink = (a, b) => (hR ? lineMax(a, b, fLink) : 0) + 0.3;
    // un groupe par motif (boucles extérieures du motif, trous compris) : tours de ce motif du haut vers le bas, puis le motif suivant le plus proche
    const groups = mb0.map(l => ({ l, bb: bbox([{ pts: l }]) })).filter(G => { let ar = 0; for (let k = 0; k < G.l.length; k++) { const P0 = G.l[k], P1 = G.l[(k + 1) % G.l.length]; ar += P0[0] * P1[1] - P1[0] * P0[1]; } return ar > 0; });
    const tours = groups.map(() => []); for (let k = 0; k <= nR; k++) { const r = -rIn + k * dr; for (const lp of offLoops(mb0, r)) { const bl = bbox([{ pts: lp }]), cxl = (bl.x0 + bl.x1) / 2, cyl = (bl.y0 + bl.y1) / 2; let gi = 0, gd = Infinity; groups.forEach((G, k2) => { const dx = Math.max(G.bb.x0 - cxl, 0, cxl - G.bb.x1), dy = Math.max(G.bb.y0 - cyl, 0, cyl - G.bb.y1), d = Math.hypot(dx, dy); if (d < gd) { gd = d; gi = k2; } });
        const P = []; for (let m = 0; m < lp.length; m++) { const A = lp[m], B = lp[(m + 1) % lp.length], n = Math.max(1, Math.ceil(hyp(A, B) / ds)); for (let t = 0; t < n; t++) P.push([A[0] + (B[0] - A[0]) * t / n, A[1] + (B[1] - A[1]) * t / n]); } P.push(P[0]); if (tours[gi]) tours[gi].push(P); } } /* trous du motif compris : décalages de tout le motif, chaque tour rangé avec le motif le plus proche */
    const done = new Uint8Array(groups.length); let cur = mb.x === null ? [0, 0] : [mb.x, mb.y];
    if (!groups.length) groups.push({ l: mb0[0], bb: bbox([{ pts: mb0.flat() }]) }), tours.push([]);
    for (let gk = 0; gk < groups.length; gk++) { let bi = -1, bd = Infinity; groups.forEach((G, k) => { if (done[k]) return; const d = Math.hypot((G.bb.x0 + G.bb.x1) / 2 - cur[0], (G.bb.y0 + G.bb.y1) / 2 - cur[1]); if (d < bd) { bd = d; bi = k; } }); done[bi] = 1;
      for (const P of tours[bi]) { let seg = []; const emitW = () => { if (seg.length < 2) { seg = []; return; } const p0 = seg[0];
          if (mb.x !== null && mb.z < 0 && Math.hypot(p0[0] - mb.x, p0[1] - mb.y) <= 25) { const zt = wlink([mb.x, mb.y], p0); /* 1.602 : jusqu'à 25 mm (hermine voisine) : passage juste au-dessus de la matière au lieu de remonter */ if (zt < 0) { const zu = Math.max(mb.z, zt); if (zu > mb.z) mb.g1(mb.x, mb.y, zu, plunge); mb.g1(p0[0], p0[1], zu, feed); mb.g1(p0[0], p0[1], p0[2], plunge); for (const q of seg.slice(1)) mb.g1(q[0], q[1], q[2], feed); seg = []; return; } }
          mb.up(M.clearZ); const [i0, j0] = IJ(p0), zs = Math.max(p0[2], Math.min(0, (hR ? hR(i0, j0) : 0))); mb.approach(p0[0], p0[1], zs, plunge); if (p0[2] < zs) mb.g1(p0[0], p0[1], p0[2], plunge); for (const q of seg.slice(1)) mb.g1(q[0], q[1], q[2], feed); seg = []; };
        for (const q of P) { if (mat(q)) seg.push([q[0], q[1], zAt3(q)]); else emitW(); } emitW(); cur = mb.x === null ? cur : [mb.x, mb.y]; } }
  }
function ilRelMale(tp, tool, M) {
  const P = tp.p, warns = [];
  const fem = S.tps.find(x => x !== tp && x.type === 'vcarve' && x.p && x.p.ilId === P.ilId && x.p.ilRole === 'fem');
  if (!fem) throw new Error(tr('Incrustation sur relief : le parcours femelle n’existe plus.'));
  const rough = P.ilRole === 'maleRough'; if (!rough && tool.type !== 'v') throw new Error('Le V-carving demande une fraise en V.');
  const fc = tpResultFor(fem);
  if (fc.err) throw new Error(trf('Incrustation sur relief : le parcours femelle a une erreur ({e}).', { e: fc.err }));
  const fm = fc.dmoves || fc.moves; if (!fm || !fm.length) throw new Error(tr('Incrustation sur relief : le parcours femelle est vide.'));
  const face = fem.face === 2 ? 2 : 1, items = S.relief.items.filter(i => i.visible && relGrid[i.id] && relFace(i) === face);
  if (!items.length) throw new Error(face === 2 ? tr('Projection sur le relief : aucun relief visible sur la face 2.') : tr('Projection sur le relief : aucun relief visible.'));
  let mxA = +P.ilMx; const D = Math.max(0.01, +P.ilD || 4), E = Math.max(0, +P.ilE || 0), J = Math.max(0, +P.ilJ || 0); // la femelle et la pente se calculent avec la fraise en V de l'incrustation
  const vt = rough ? (S.tools.find(t => t.id === fem.toolId) || tool) : tool, pf = toolProf(vt), g = coneGeom(vt), th = g.th, R = Math.max(vt.dia, tool.dia) / 2;
  const frames = (P.ilFrames || []).map(shapeById).filter(Boolean), mot = tp.shapeIds.map(shapeById).filter(s => s && !frames.includes(s));
  const reg = frames.length ? frames : mot; if (!reg.length) throw new Error('Les vecteurs de ce parcours ont été supprimés.');
  const bb = bbox(reg), regL = baseLoops(reg);
  // correspondance mâle → femelle d'après la position actuelle des deux motifs (le mâle a pu être déplacé) : x_f = mxA − x, y_f = y − dyA
  let dyA = 0; { const fs = fem.shapeIds.map(shapeById).filter(Boolean); if (fs.length && mot.length) { const bf = bbox(fs), bm = bbox(mot); mxA = (bf.x0 + bf.x1) / 2 + (bm.x0 + bm.x1) / 2; dyA = (bm.y0 + bm.y1) / 2 - (bf.y0 + bf.y1) / 2; } }
  // grille dans le repère du mâle, pas ≤ 0,1 mm ; la case (i, j) du mâle correspond au point (mxA − x, y) de la femelle
  const pad = R + 1, X0 = bb.x0 - pad, Y0 = bb.y0 - pad, W = bb.x1 - bb.x0 + 2 * pad, Hh = bb.y1 - bb.y0 + 2 * pad;
  let c = 0.1; while ((W / c + 1) * (Hh / c + 1) > 3.5e6) c *= 1.15;
  const nx = Math.ceil(W / c) + 1, ny = Math.ceil(Hh / c) + 1, N = nx * ny, XM = i => X0 + i * c, YM = j => Y0 + j * c, XF = i => mxA - XM(i);
  const hz = relHeightFn(items, false), ZR = new Float32Array(N); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = hz(XF(i), YM(j) - dyA); ZR[j * nx + i] = v === v ? v : 0; }
  // enveloppe des cônes de la fraise femelle (le bord de la fraise compte jusqu'à la hauteur utile : D + E + marge)
  const ENV = new Float32Array(N).fill(Infinity), rK = Math.min(R, g.r(D + E + 2) + c), nk = Math.ceil(rK / c) + 1, fx0 = mxA - XM(nx - 1); // x femelle de la case i = nx − 1
  let PF = pf, RK = rK, NK = nk; // fraise en cours d'empreinte (fraise en V, puis fraises de dégagement de la femelle)
  const stamp = (x, y, z) => { const pf = PF, rK = RK, nk = NK, ci = (mxA - x - X0) / c, cj = (y + dyA - Y0) / c; if (ci < -nk || cj < -nk || ci > nx + nk || cj > ny + nk) return;
    const i0 = Math.max(0, Math.ceil(ci - nk)), i1 = Math.min(nx - 1, Math.floor(ci + nk)), j0 = Math.max(0, Math.ceil(cj - nk)), j1 = Math.min(ny - 1, Math.floor(cj + nk));
    for (let j = j0; j <= j1; j++) { const dy = (j - cj) * c, dy2 = dy * dy, row = j * nx; for (let i = i0; i <= i1; i++) { const dx = (i - ci) * c, d2 = dx * dx + dy2; if (d2 > rK * rK) continue; const v = z + pf(Math.sqrt(d2)); if (v < ENV[row + i]) ENV[row + i] = v; } } };
  let nst = 0; const walk = mv => { let px = null, py = 0, pz = 0;
  for (const m of mv) { if ((m.g !== 0 && m.g !== 1) || typeof m.x !== 'number') continue;
    if (m.g === 1 && px !== null && (m.z < 0.5 || pz < 0.5)) { const L = Math.hypot(m.x - px, m.y - py), n = Math.max(1, Math.ceil(L / c)); for (let k = 1; k <= n; k++) { const t = k / n; stamp(px + (m.x - px) * t, py + (m.y - py) * t, pz + (m.z - pz) * t); } nst += n; }
    else if (m.g === 1 && m.z < 0.5) stamp(m.x, m.y, m.z);
    px = m.x; py = m.y; pz = m.z; } };
  walk(fm);
  /* poches de dégagement de la femelle (fraise droite au milieu du motif) : sans elles, le milieu de la cavité comptait comme non creusé et le mâle y était creusé d'autant.
     Ce sont les poches projetées de la même face, placées avant la femelle, dont les vecteurs sont dans le motif femelle (ou marquées ilRole 'femClr').
     1.697 : affichées ou non (masquer les parcours femelles pour enregistrer le G-code du mâle changeait le mâle) ; de même pour les dégagements du mâle plus bas */
  { const fs = fem.shapeIds.map(shapeById).filter(Boolean), bf = fs.length ? bbox(fs) : null, kF = S.tps.indexOf(fem);
    const inF = t => { if (t.p && t.p.ilId === P.ilId && t.p.ilRole === 'femClr') return true; if (t.p && t.p.ilId || !bf || !t.p || !t.p.proj || (t.face === 2 ? 2 : 1) !== face) return false; const ss = t.shapeIds.map(shapeById).filter(Boolean); if (!ss.length) return false; const b2 = bbox(ss); return b2.x0 >= bf.x0 - 0.01 && b2.x1 <= bf.x1 + 0.01 && b2.y0 >= bf.y0 - 0.01 && b2.y1 <= bf.y1 + 0.01; };
    for (const t of S.tps) { if (t === fem || t.type !== 'pocket' || !inF(t) || (S.tps.indexOf(t) > kF && !(t.p.ilRole === 'femClr'))) continue; const tl = S.tools.find(x => x.id === t.toolId); if (!tl) continue;
      const cc = tpResultFor(t); const mv = cc.dmoves || cc.moves; if (cc.err || !mv || !mv.length) continue;
      PF = toolProf(tl); RK = tl.dia / 2; NK = Math.ceil(RK / c) + 1; walk(mv); } }
  // surface que le mâle doit épouser, puis cible (retournée) : le haut de la cible au dessus de la planche
  const T = new Float32Array(N); let top = -Infinity; const inReg = new Uint8Array(N);
  // cases dans des contours (règle pair-impair), ligne par ligne
  const scan = (L, msk, v) => { for (let j = 0; j < ny; j++) { const y = YM(j), xs = []; for (const l of L) for (let k = 0; k < l.length; k++) { const a = l[k], b2 = l[(k + 1) % l.length]; if ((a[1] <= y) !== (b2[1] <= y)) xs.push(a[0] + (y - a[1]) * (b2[0] - a[0]) / (b2[1] - a[1])); } xs.sort((u, w) => u - w);
      for (let k = 0; k + 1 < xs.length; k += 2) { const i0 = Math.max(0, Math.ceil((xs[k] - X0) / c)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - X0) / c)); for (let i = i0; i <= i1; i++) msk[j * nx + i] = v; } } };
  scan(regL, inReg, 1); const inMot = new Uint8Array(N); scan(baseLoops(mot), inMot, 1);
  /* le dessus de la planche du mâle = le point le plus haut du motif et de ses flancs (là où la fraise femelle a creusé), pas du cadre : sur un relief bombé, le cadre descend loin sous le motif et creusait tout le mâle d'autant ; dans le cadre, la cible peut passer au-dessus de la planche (rien à couper) */
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, zr = ZR[q], fmv = Math.max(Math.min(zr + E, ENV[q]), zr - D + J); T[q] = -fmv; if (inReg[q] && (inMot[q] || ENV[q] < zr + E) && T[q] > top) top = T[q]; }
  if (!(top > -Infinity)) throw new Error(tr('Incrustation sur relief : le cadre du mâle est vide.'));
  for (let q = 0; q < N; q++) T[q] -= top;
  // pente limitée à celle du flanc : L(p) = min_q (T(q) + |p − q| / tan(demi-angle)), voisinage de 16 cases (écart < 2 % à la distance vraie)
  const k1 = c / th, OF = [[1, 0], [0, 1], [1, 1], [-1, 1], [2, 1], [1, 2], [-1, 2], [-2, 1]].map(([a, b]) => [a, b, Math.hypot(a, b) * k1]);
  for (let it = 0; it < 2; it++) {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; let v = T[q]; for (const [a, b, w] of OF) { const i2 = i - a, j2 = j - b; if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) continue; const u = T[j2 * nx + i2] + w; if (u < v) v = u; } T[q] = v; }
    for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const q = j * nx + i; let v = T[q]; for (const [a, b, w] of OF) { const i2 = i + a, j2 = j + b; if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) continue; const u = T[j2 * nx + i2] + w; if (u < v) v = u; } T[q] = v; } }
  // fraise posée sur la cible (pointe la plus basse sans entrer dans la cible)
  const drop = (tl, add) => { const K = toolKernel(tl, c, c, Math.min(0.05, c * 0.5)), memo = new Float32Array(N).fill(NaN); return (i, j) => { const q = j * nx + i; let v = memo[q]; if (v === v) return v; v = -Infinity; const { di, dj, dz, n } = K; for (let k = 0; k < n; k++) { const a = i + di[k], b = j + dj[k]; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const h = T[b * nx + a] - dz[k]; if (h > v) v = h; } return memo[q] = v + (typeof add === 'function' ? add(q) : add); }; };
  // dégagement du mâle (fraise droite) : la cible plus une surépaisseur, que la fraise en V finit ; mâle en V : ce qui reste après le dégagement
  // balayage en X, lignes espacées du pas ; seulement dans le cadre
  // pas fin (0,15 mm) dans la bande des parois du motif, où l'ajustement se joue ; pas large ailleurs (fond et support : jeu J et écart E)
  const band = new Uint8Array(N), mb0 = baseLoops(mot); if (mb0.length) { scan(offLoops(mb0, g.r(E) + 0.6), band, 1); scan(offLoops(mb0, -(g.r(D) + 0.6)), band, 0); }
  /* 1.572 : le fond du mâle autour du motif (scié après collage, il doit seulement rester à l'écart E de la femelle) est fini par le dégagement, sans surépaisseur ;
     la surépaisseur ne reste que sur le motif et la bande de ses parois (KEEP), que la fraise en V finit. Le mâle en V ne repasse que là où il reste de la matière. */
  const KEEP = new Uint8Array(N); for (let q = 0; q < N; q++) KEEP[q] = band[q] ? 1 : 0; /* 1.578 : surépaisseur seulement sur la bande des parois ; le dessus du motif aussi est fini par le dégagement (il doit seulement rester sous le fond de la femelle, au jeu J près) */
  const allow = Math.max(0.2, +P.ilAllow || 0.3), hc = drop(tool, rough ? (q => KEEP[q] ? allow : 0) : 0);
  /* dégagements du mâle placés avant ce parcours (1.573 : plusieurs fraises, de la plus grosse à la plus petite ; un dégagement plus petit ne reprend que ce que les précédents ont laissé) */
  const rtps = S.tps.filter(x => x !== tp && x.p && x.p.ilId === P.ilId && x.p.ilRole === 'maleRough' && S.tps.indexOf(x) < S.tps.indexOf(tp)).map(x => [x, S.tools.find(t => t.id === x.toolId)]).filter(a => a[1]);
  const tolF = rough ? 0.05 : Math.max(0.08, 0.5 * E), tolM = Math.max(0.05, 0.5 * J); // dessus du motif : au plus J/2 de matière laissée par le dégagement (il reste J/2 de jeu) // fond du mâle : la matière laissée par le dégagement peut dépasser la cible de la moitié de l'écart E (il reste E/2 de jeu avec la femelle)
  let hR = null; if (rtps.length) { const mods = rtps.map(([rtp, rTool]) => { const aR = Math.max(0.2, +rtp.p.ilAllow || 0.3) + 0.2; return { dR: drop(rTool, q => KEEP[q] ? aR : 0.05), sjR: Math.max(1, Math.round(Math.max(c, rTool.dia * IL_RSTEP) / c)), nR: Math.floor(rTool.dia / 2 / c) }; });
    // dessus de la matière laissée par les dégagements : sous la fraise droite de la ligne de dégagement la plus basse qui passe sur la case (lignes tous les sjR, comme le dégagement)
    hR = (i, j) => { let v = 0; for (const { dR, sjR, nR } of mods) for (let jr = Math.ceil((j - nR) / sjR) * sjR; jr <= j + nR; jr += sjR) { if (jr < 0 || jr >= ny || !inReg[jr * nx + i]) continue; const z = Math.min(0, dR(i, jr)); if (z < v) v = z; } return v; }; }
  const st = rough ? Math.max(c, tool.dia * IL_RSTEP) : Math.max(0.1, +P.ilStep || 0.6), stF = rough ? st : Math.min(st, Math.max(c, +P.ilStepF || 0.15)), sj = Math.max(1, Math.round(stF / c)), kc = Math.max(1, Math.round(st / (sj * c))), rows = []; let zmin = 0;
  for (let j = 0, r = 0, rr = 0; j < ny; j += sj, rr++) { const full = rough || rr % kc === 0, spans = []; let a = -1; for (let i = 0; i <= nx; i++) { const q = j * nx + i, ins = i < nx && inReg[q] && (full || band[q]); if (ins && a < 0) a = i; if (!ins && a >= 0) { spans.push([a, i - 1]); a = -1; } } r++;
    if (!spans.length) continue; const pts = spans.map(([a0, a1]) => { const L = []; for (let i = a0; i <= a1; i++) { const z = Math.min(0, hc(i, j)); if (z < zmin) zmin = z; const zr = hR ? hR(i, j) : 0; L.push([XM(i), YM(j), z, zr, !hR || (!rough && KEEP[j * nx + i]) || zr > z + (!rough && inMot[j * nx + i] ? tolM : tolF)]); } return L; }); const R2 = r % 2 ? pts.reverse().map(L => L.reverse()) : pts; R2.rr = rr; rows.push(R2); }
  if (!rows.length) throw new Error(tr('Incrustation sur relief : le cadre du mâle est vide.'));
  const mb = new MB(M), feed = tool.feed, plunge = tool.plunge, ps = +P.pass > 0 ? +P.pass : +tool.pass > 0 ? +tool.pass : 2; /* 1.602 : profondeur de passe du parcours d'abord (elle était ignorée : celle de la fraise seule comptait) */
  // liaison directe vers le début de la ligne suivante quand elle est proche : à la hauteur de la fraise la plus haute sur le trajet (pas de remontée à chaque ligne)
  const zLine = (a, b) => { const n = Math.max(1, Math.ceil(hyp(a, b) / c)); let z = -Infinity; for (let k = 0; k <= n; k++) { const t = k / n, i = Math.round((a[0] + (b[0] - a[0]) * t - X0) / c), j = Math.round((a[1] + (b[1] - a[1]) * t - Y0) / c); if (i >= 0 && j >= 0 && i < nx && j < ny) z = Math.max(z, hc(i, j)); } return Math.min(0, z); };
  const run = (L, zf, link, ztop) => { let on = false; for (const p of L) { const z = zf(p); if (!on) { if (link && mb.x !== null && mb.z < 0 && Math.hypot(p[0] - mb.x, p[1] - mb.y) <= 2.5 * st) { const zl = Math.max(zLine([mb.x, mb.y], p), z, mb.z); mb.g1(mb.x, mb.y, zl, feed); mb.g1(p[0], p[1], zl, feed); mb.g1(p[0], p[1], z, plunge); } else { const zs = ztop ? Math.max(z, Math.min(0, ztop(p))) : Math.max(z, 0); mb.approach(p[0], p[1], zs, plunge); if (z < zs) mb.g1(p[0], p[1], z, plunge); } on = true; } else mb.g1(p[0], p[1], z, feed); } };
  const lv = depthLevels(-zmin, ps); lv.pop(); // paliers, la passe finale suit la cible
  // ligne droite entre deux points : la plus haute des hauteurs données par f(i, j) sur le trajet
  const lineMax = (a, b, f) => { const n = Math.max(1, Math.ceil(hyp(a, b) / c)); let z = -Infinity; for (let k = 0; k <= n; k++) { const t = k / n, i = Math.round((a[0] + (b[0] - a[0]) * t - X0) / c), j = Math.round((a[1] + (b[1] - a[1]) * t - Y0) / c); if (i >= 0 && j >= 0 && i < nx && j < ny) z = Math.max(z, f(i, j)); } return z; };
  /* paliers : seulement là où il reste de la matière au-dessus du palier (p[3] : dessus après le dégagement) ; d'un morceau au suivant tout proche, la fraise passe juste au-dessus
     de la matière (au plus haut le palier précédent) au lieu de remonter à la hauteur de dégagement (1.572) */
  /* 1.572 : paliers ligne par ligne (tous les paliers d'une ligne avant la suivante, en aller-retour) au lieu de palier par palier sur tout le cadre :
     d'un morceau au suivant de la même ligne, la fraise passe juste au-dessus de la matière déjà enlevée au lieu de remonter et redescendre à chaque morceau */
  const emit = (seg, zl) => { const p0 = seg[0];
    if (mb.x !== null && mb.z < 0) { const same = Math.abs(p0[1] - mb.y) < c / 2, d = Math.hypot(p0[0] - mb.x, p0[1] - mb.y);
      if ((same && d <= 15) || d <= 6) { const zt = (hR ? lineMax([mb.x, mb.y], p0, same ? (i, j) => Math.max(hc(i, j), Math.min(hR(i, j), Math.max(zl + ps, hc(i, j) + ps))) : (i, j) => Math.max(hc(i, j), hR(i, j))) : 0) + 0.2; /* la pointe ne descend jamais sous la hauteur où la fraise en V touche la cible (hc) */ // même ligne : matière au plus au palier précédent ; d'une ligne à l'autre : crêtes jusqu'au dessus du dégagement
        if (zt < 0) { const zu = Math.max(mb.z, zt); if (zu > mb.z) mb.g1(mb.x, mb.y, zu, plunge); mb.g1(p0[0], p0[1], zu, feed); mb.g1(p0[0], p0[1], zl, plunge); for (const p of seg.slice(1)) mb.g1(p[0], p[1], zl, feed); return; } } }
    const ij = q => [Math.round((q[0] - X0) / c), Math.round((q[1] - Y0) / c)]; mb.up(M.clearZ); run(seg, p => zl, false, q => { const [i, j] = ij(q); return (hR ? Math.min(hR(i, j), Math.max(zl + ps, hc(i, j) + ps)) : Math.max(zl + ps, hc(i, j) + ps)) + 0.2; }); }; // descente rapide jusqu'au-dessus de la matière restante
  /* morceaux d'un palier : là où la cible est sous le palier ; les trous sans matière (déjà vidés) de moins de 3 mm sont traversés au palier, dans le vide, plutôt que de remonter et replonger */
  const lvSegs = (L, zl, out) => { let run0 = [], gap = 0; const end = () => { while (run0.length && !(run0[run0.length - 1][3] > zl + 1e-3)) run0.pop(); if (run0.length) out.push(run0); run0 = []; gap = 0; };
    for (let k = 0; k < L.length; k++) { const p = L[k]; if (!(p[2] < zl - 1e-3)) { end(); continue; } const mat = p[3] > zl + 1e-3;
      if (!run0.length) { if (mat) run0.push(p); continue; } if (mat) { gap = 0; run0.push(p); } else { gap += hyp(p, L[k - 1]); if (gap > 3) end(); else run0.push(p); } }
    end(); };
  /* 1.578 : paliers sur une ligne fine sur kLv : les crêtes laissées entre deux lignes (écart s, hauteur s / 2 / tan du demi-angle) restent sous une profondeur de passe, la passe finale les enlève ; fraise en V ouverte (90°) : bien moins de lignes, fraise pointue : toutes */
  const thV = Math.max(1e-3, (g.r(ps) - g.r(0)) / ps), kLv = rough ? 1 : Math.max(1, Math.min(kc, Math.floor(1.6 * ps * thV / (sj * c))));
  /* 1.579 : dégagement (ébauche) niveau par niveau en anneaux, comme une poche : à chaque niveau, la zone où la fraise peut descendre (et où il reste de la matière)
     est vidée par des anneaux décalés reliés dans la zone, sans remonter ; remontée seulement d'une zone à l'autre */
  const stLv = rough ? st : Math.max(sj * c, Math.min(st, 1.6 * ps * thV)); /* fraise en V : écart des anneaux d'un niveau tel que les crêtes restent sous une passe */
  if (rough || IL_RINGS) { let zPrev = 0; const ones = new Uint8Array(N).fill(1);
    for (const zl of lv) { const Vb = new Float32Array(N); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (inReg[q] && hc(i, j) < zl - 1e-3 && (!hR || hR(i, j) > zl + 0.05)) Vb[q] = 1; }
      const pl = isoLines(Vb, ones, nx, ny, c, c, 0.5).map(l => l.map(q => [q[0] + X0, q[1] + Y0])).filter(l => l.length > 3 && hyp(l[0], l[l.length - 1]) < c * 1.5);
      let reg = pl.length ? loopsOf(cUnion(pl.map(toCP))) : []; reg = offLoops(reg, -0.5 * c);
      if (reg.length) { const rings = []; let r = reg; for (let k = 0; k < 4000 && r.length; k++) { rings.push(r); r = offLoops(r, -stLv); }
        emitRings(mb, rings, Math.min(0, zPrev), zl, { feed, plunge, entry: 'ramp', rampLen: 10, arcR: 0, side: 1, region: reg }, reg, Math.min(tool.dia, 2)); } /* liaisons dans la zone d'au plus 5 mm (vérifiées finement) : au-delà, remontée */
      zPrev = zl; } }
  else for (const R2 of rows) { if (kLv > 1 && R2.rr % kLv) continue; lv.forEach((zl, li) => { const segs = []; for (const L of R2) lvSegs(L, zl, segs);
      if (li % 2) { segs.reverse(); segs.forEach(sg => sg.reverse()); } for (const sg of segs) emit(sg, zl); }); }
  // passe finale : la cible, seulement sur le motif, la bande des parois et là où le dégagement a laissé de la matière (p[4])
  const IJ = q => [Math.max(0, Math.min(nx - 1, Math.round((q[0] - X0) / c))), Math.max(0, Math.min(ny - 1, Math.round((q[1] - Y0) / c)))];
  const wallW = !rough && mb0.length; /* 1.579 : parois du motif suivies en tours (comme sans projection) au lieu d'être balayées en lignes */
  /* 1.602 : dégagement : la passe finale ne repasse que là où les paliers ont laissé plus que la tolérance (marche entre deux paliers), et pas dans la bande des parois,
     que la fraise en V finit de toute façon ; avant, elle balayait tout le cadre au pas fin (temps doublé) */
  const tolSkF = Math.max(0.08, 0.5 * E), roughNeed = p => { const [i, j] = IJ(p), q = j * nx + i; if (KEEP[q]) return false; const z = p[2]; let top = 0; for (const zl of lv) if (zl > z + 1e-3 && zl < top) top = zl; top = Math.min(top, p[3]); return top - z > (inMot[q] ? tolM : tolSkF); };
  for (const R2 of rows) for (const L of R2) { let seg = []; const flush = () => { if (seg.length) run(seg, p => p[2], true, q => { const [i, j] = IJ(q); return (lv.length ? Math.min(hR ? hR(i, j) : 0, q[2] + ps) : (hR ? hR(i, j) : 0)) + 0.2; }); seg = []; }; let gap = [], gl = 0; for (const p of L) { if ((rough ? roughNeed(p) : p[4]) && !(wallW && band[IJ(p)[1] * nx + IJ(p)[0]])) { if (gap.length && seg.length) seg.push(...gap); gap = []; gl = 0; seg.push(p); } else if (rough && seg.length && !(wallW && band[IJ(p)[1] * nx + IJ(p)[0]]) && (gl += gap.length ? hyp(p, gap[gap.length - 1]) : 0) < 10) gap.push(p); else { gap = []; gl = 0; flush(); } } flush(); } /* dégagement : trous de moins de 10 mm traversés sur la cible plutôt que remonter */
  if (wallW) { ilRelMaleWall({ D, E, IJ, M, c, feed, g, hR, hc, lineMax, mb, mb0, plunge, ps, th }); }
  mb.up(M.safeZ);
  // contrôles : pente du relief sous le contour, épaisseur de planche
  const half = Math.atan(th) * 180 / Math.PI; let smax = 0; const fl = baseLoops(mot);
  for (const l of fl) for (let k = 0; k < l.length; k++) { const a = l[k], b = l[(k + 1) % l.length], n = Math.max(1, Math.ceil(hyp(a, b) / 1)); for (let s = 0; s < n; s++) { const x = mxA - (a[0] + (b[0] - a[0]) * s / n), y = a[1] + (b[1] - a[1]) * s / n - dyA, e = 0.5, zx = (hz(x + e, y) - hz(x - e, y)) / (2 * e), zy = (hz(x, y + e) - hz(x, y - e)) / (2 * e); if (zx === zx && zy === zy) smax = Math.max(smax, Math.atan(Math.hypot(zx, zy)) * 180 / Math.PI); } }
  if (smax > half - 1) warns.push(trf('Incrustation sur relief : la pente du relief sous le motif atteint {a}°, plus que le demi-angle de la fraise ({h}°). L’ajustement sera moins bon : prenez une fraise plus pointue.', { a: Math.round(smax), h: Math.round(half) }));
  const need = -zmin; if (need > S.stock.t - 0.5) warns.push(trf('Incrustation sur relief : le mâle demande une planche d’au moins {e} mm d’épaisseur (brut : {t} mm).', { e: fr(need + 1, 1), t: fr(S.stock.t, 1) }));
  if (rough) return { moves: mb.m, warns, info: trf('dégagement du mâle · prof. max {d} mm · surépaisseur {a} mm laissée à la fraise en V', { d: LANG === 'fr' ? fr(-zmin, 2) : (-zmin).toFixed(2), a: LANG === 'fr' ? fr(allow, 2) : allow.toFixed(2) }) };
  const F2 = v => LANG === 'fr' ? fr(v, 2) : v.toFixed(2), info = trf('mâle calculé d’après la cavité de la femelle · prof. max {d} mm · pas {s} mm ({f} mm le long des parois) · après collage, refaites la finition du relief pour araser le mâle', { d: F2(need), s: F2(st), f: F2(sj * c) });
  return { moves: mb.m, warns, info };
}
try { vorInit(false); } catch (e) { } // 1.590 : module Voronoï préparé dès le chargement (compilation asynchrone sur le fil principal)
try { adpInit(false); } catch (e) { } // 1.591 : moteur adaptatif préparé dès le chargement

// ---------- 1.753 : cannelures — la fraise suit chaque vecteur, descend en rampe jusqu'à la profondeur puis remonte ----------
function buildFlute(p, tool, shapes, M) {
  const D = +p.depth; if (!(D > 0)) throw new Error(tr('Indiquez une profondeur.'));
  const z0 = -(+p.vstart || 0), ends = p.flEnds || 'both', pct = Math.max(0, Math.min(50, +p.flRamp || 0)) / 100, shp = p.flShape || 'round';
  const ease = t => shp === 'lin' ? t : shp === 's' ? t * t * (3 - 2 * t) : Math.sin(t * Math.PI / 2); /* arrondie : quart de cercle (bout net à la fraise hémisphérique) */
  const pass = +p.pass > 0 && +p.pass < D ? +p.pass : D, nP = Math.max(1, Math.ceil(D / pass - 1e-9)), warns = [];
  const paths = shapes.filter(s => s.pts && s.pts.length > 1).map(s => ({ P: s.closed ? s.pts.concat([s.pts[0]]) : s.pts.slice(), closed: !!s.closed })); if (!paths.length) throw new Error(tr('Sélectionnez les lignes à canneler.'));
  const mb = new MB(M); let n = 0, short = 0;
  for (const it of orderNN(paths, o => o.P[0])) {
    const P0 = it.P, cum = [0]; for (let i = 1; i < P0.length; i++) cum.push(cum[i - 1] + Math.hypot(P0[i][0] - P0[i - 1][0], P0[i][1] - P0[i - 1][1])); const L = cum[cum.length - 1]; if (L < 1e-6) continue;
    const hasC = p.flCurve && Array.isArray(p.flCurve.f) && p.flCurve.f.length > 1, r = hasC || ends === 'none' ? 0 : Math.min(L / (ends === 'both' ? 2 : 1), pct * L), st = hasC ? Math.max(0.05, Math.min(0.5, L / 400)) : Math.max(0.05, Math.min(0.5, r > 0 ? r / 24 : 0.5)), Q = [], S = [];
    for (let i = 0; i < P0.length; i++) { if (i) { const a = P0[i - 1], b = P0[i], m = Math.max(1, Math.ceil((cum[i] - cum[i - 1]) / st)); for (let k = 1; k < m; k++) { Q.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]); S.push(cum[i - 1] + (cum[i] - cum[i - 1]) * k / m); } } Q.push(P0[i]); S.push(cum[i]); }
    const fc = p.flCurve && Array.isArray(p.flCurve.f) && p.flCurve.f.length > 1 ? p.flCurve.f : null, fAt = s => { const u = Math.max(0, Math.min(1, s / L)) * (fc.length - 1), i = Math.min(fc.length - 2, Math.floor(u)); return Math.max(0, Math.min(1, fc[i] + (fc[i + 1] - fc[i]) * (u - i))); }; /* 1.773 (issue 133) : courbe de profondeur, 0 = surface, 1 = profondeur demandée (jamais plus bas) */
    const e = s => { if (r <= 1e-9) return 1; let k = 1; if (ends === 'both' || ends === 'start') k = Math.min(k, s / r); if (ends === 'both' || ends === 'end') k = Math.min(k, (L - s) / r); return ease(Math.max(0, Math.min(1, k))); };
    if (!fc && pct * L > r + 1e-6 && ends === 'both') short++;
    const zAt = (dk, s) => fc ? z0 - Math.min(dk, D * fAt(s)) : z0 - dk * e(s); // courbe : chaque passe coupe jusqu'à son palier, sans dépasser la courbe
    for (let k = 1; k <= nP; k++) { const dk = Math.min(D, k * pass), back = k % 2 === 0, idx = back ? Q.map((_, i) => Q.length - 1 - i) : Q.map((_, i) => i);
      const i0 = idx[0]; if (k === 1) mb.approach(Q[i0][0], Q[i0][1], zAt(dk, S[i0]), tool.plunge); else mb.g1(Q[i0][0], Q[i0][1], zAt(dk, S[i0]), tool.plunge);
      for (let j = 1; j < idx.length; j++) { const i = idx[j]; mb.g1(Q[i][0], Q[i][1], zAt(dk, S[i]), tool.feed); } }
    mb.up(M.clearZ); n++; }
  mb.up(M.safeZ); if (short) warns.push(trf('{n} cannelure(s) trop courte(s) pour la rampe demandée : rampe réduite à la moitié de la longueur.', { n: short }));
  if (tool.type === 'flat' && !(p.flCurve && p.flCurve.f)) warns.push(tr('Fraise droite : les bouts des cannelures seront en escalier. Une fraise hémisphérique ou en V donne des bouts nets.'));
  return { moves: mb.m, warns, info: trf('{n} cannelure(s)', { n }) + (nP > 1 ? ' · ' + trf('{n} passes', { n: nP }) : '') };
}
