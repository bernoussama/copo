// ---------- 1.750 (issue 129) : outils de relief — fusionner la sélection, contour à une hauteur, coupe, miroir sur une ligne, copie en réseau ----------
var RELPICK = null; // choix d'un vecteur dans la vue 2D : { kind: 'mir' | 'sec', copy, ids }
const relSelItems = () => { const ids = relSelIds(); return S.relief.items.filter(i => ids.includes(i.id)); };
function relCorners(it) { const r = (it.rot || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), w = it.w / 2, h = it.h / 2; return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([a, b]) => [it.x + a * c - b * s, it.y + a * s + b * c]); }
function relBoxOf(items) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const it of items) for (const p of relCorners(it)) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }; }
function relUnlink(c) { if (c.gen) c.gen.link = false; if (c.kind === 'image') c.linked = false; }
// copie brute (sans annulation ni sélection) : grille, maillage STL et jumeau double face suivent
function relCloneRaw(it) { const g = relGrid[it.id]; if (!g) return null; const c = JSON.parse(JSON.stringify(it)); c.id = 'r' + Math.random().toString(36).slice(2, 9); relUnlink(c); delete c.grp;
  relStore(c.id, typeof structuredClone === 'function' ? structuredClone(g) : g); const m = relMesh[it.id]; if (m) { relMesh[c.id] = m; idbPutImg('relm_' + c.id, m).catch(() => { }); }
  S.relief.items.splice(S.relief.items.indexOf(it) + 1, 0, c); if (m && relTwo(c)) relTwinRaster(c, true); return c; }
function relDone(msg, ids) { if (ids && ids.length) { relMulti.clear(); ids.forEach(id => relMulti.add(id)); S.relSel = ids[ids.length - 1]; } relBump(); relDirty = true; commit(false); relPanel(); draw(); if (typeof rvReq === 'function') rvReq(); if (msg) toast(msg); }
function relSyncImg(it) { const im = relLinked(it); if (im) { im.x = it.x; im.y = it.y; im.w = it.w; im.h = it.h; im.rot = it.rot || 0; im.fx = !!it.fx; im.fy = !!it.fy; } }
// ----- miroir sur une ligne (A → B) : centre réfléchi, angle 2θ − r, miroir vertical basculé (monde = R(r)·D·local)
function relMirrorLine(A, B, copy) {
  const items = relSelItems(); if (!items.length) return toast(tr('Sélectionnez d’abord un relief.')); const th = Math.atan2(B[1] - A[1], B[0] - A[0]), c2 = Math.cos(2 * th), s2 = Math.sin(2 * th), out = [];
  for (const it of items) { if (!relGrid[it.id]) continue; const t = copy ? relCloneRaw(it) : it; if (!t) continue; const dx = t.x - A[0], dy = t.y - A[1];
    t.x = A[0] + dx * c2 + dy * s2; t.y = A[1] + dx * s2 - dy * c2; t.rot = normDeg(2 * th * 180 / Math.PI - (t.rot || 0)); t.fy = !t.fy; if (!copy && t.gen) t.gen.link = false; relSyncImg(t); out.push(t.id); }
  relDone(copy ? trf('{n} copie(s) en miroir créée(s).', { n: out.length }) : trf('{n} relief(s) retourné(s).', { n: out.length }), out);
}
// ----- coupe : profil du relief composé le long d'un vecteur → vecteur ouvert (longueur en X, hauteur en Y), posé sous le brut
function relSection(sh) {
  const st = S.stock, cell = Math.max(0.08, Math.max(st.w, st.h) / 1000), R = reliefCompose(cell, true); if (!R || !R.H) return toast(tr('Aucun relief à couper.'));
  const P = mvDens(sh.closed ? sh.pts.concat([sh.pts[0]]) : sh.pts, cell), at = p => { const i = Math.round((p[0] - R.ox) / R.cx - 0.5), j = Math.round((p[1] - R.oy) / R.cy - 0.5); if (i < 0 || j < 0 || i >= R.nx || j >= R.ny) return NaN; const q = j * R.nx + i; return R.M && !R.M[q] ? NaN : R.H[q]; };
  const smp = []; let s = 0, lo = Infinity, hi = -Infinity; for (let k = 0; k < P.length; k++) { if (k) s += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); const z = at(P[k]); smp.push([s, z]); if (z === z) { lo = Math.min(lo, z); hi = Math.max(hi, z); } }
  if (!(hi >= lo)) return toast(tr('La ligne de coupe ne passe sur aucun relief.'));
  const y0 = -10 - (hi - lo), runs = []; let cur = []; for (const [u, z] of smp) { if (z === z) cur.push([u, y0 + z - lo]); else { if (cur.length > 1) runs.push(cur); cur = []; } } if (cur.length > 1) runs.push(cur);
  const g = runs.length > 1 ? uid() : null, made = []; ensureActiveLayer(); for (const r of runs) { const m = mkShape(nodesFromPts(mvDP(r, cell * 0.08)), false, g ? { g } : undefined); if (m) made.push(m); }
  S.relSel = null; relMulti.clear(); S.sel = new Set(made.map(m => m.id)); commit(); renderSel(); setTab('dessin'); draw();
  toast(trf('Coupe créée sous le brut : {l} mm de long, {z} mm de haut (échelle 1).', { l: fr(s, 1), z: fr(hi - lo, 2) }));
}
// ----- choix du vecteur dans la vue 2D
function relPickStart(kind, copy) { const ids = relSelIds(); if (!ids.length && kind === 'mir') return toast(tr('Sélectionnez d’abord un relief.'));
  RELPICK = { kind, copy: !!copy, ids }; S.sel.clear(); renderSel(); if (S.ui.tool !== 'select') setTool('select'); draw();
  toast(kind === 'mir' ? tr('Cliquez la ligne qui sert d’axe dans la vue 2D (Échap : annuler).') : tr('Cliquez la ligne ou la courbe de coupe dans la vue 2D (Échap : annuler).')); }
function relPickEnd() { const k = RELPICK; RELPICK = null; if (k && k.ids.length) { relMulti.clear(); k.ids.forEach(id => relMulti.add(id)); S.relSel = k.ids[k.ids.length - 1]; } relPanel(); draw(); }
function relPickShape(sh) { const k = RELPICK; if (!k || !sh || !sh.pts || sh.pts.length < 2) return;
  if (k.kind === 'mir') { if (sh.closed) return toast(tr('Choisissez une ligne (vecteur ouvert) : ses deux extrémités donnent l’axe.')); const A = sh.pts[0], B = sh.pts[sh.pts.length - 1]; if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 1e-6) return; relPickEnd(); relMirrorLine(A, B, k.copy); return; }
  RELPICK = null; relSection(sh); }
// ----- fusionner les reliefs sélectionnés (comme la fusion d'un groupe) ; relFuse sert aussi à la sculpture (un seul relief, marge jusqu'au dessus du brut)
function relFuse(M, name, sculpt) { const ids = M.map(i => i.id), f = relFace(M[0]);
  const R = relWith(f, false, () => relOnly(i => ids.includes(i.id), () => reliefCompose(w => Math.max(0.05, Math.max(w, 1) / 1023), true, ids, false, true))); if (!R) return null;
  let lo = Infinity, hi = -Infinity; for (let q = 0; q < R.H.length; q++) if (R.M[q]) { lo = Math.min(lo, R.H[q]); hi = Math.max(hi, R.H[q]); } if (!isFinite(lo)) return null; if (sculpt) hi = Math.max(hi, 0); if (!(hi > lo)) lo = Math.min(lo, hi - 0.05); /* sculpture : on peut ajouter de la matière jusqu'au dessus du brut */
  const rg = hi - lo, d = new Uint16Array(R.nx * R.ny); for (let j = 0; j < R.ny; j++) for (let i = 0; i < R.nx; i++) { const q = j * R.nx + i; d[(R.ny - 1 - j) * R.nx + i] = R.M[q] ? 1 + Math.round((R.H[q] - lo) / rg * 65534) : 0; }
  const A = S.relief.items, at = Math.min(...M.map(i => A.indexOf(i))), m0 = M[0], nw = { kind: 'fused', name, x: R.ox + R.dw / 2, y: R.oy + R.dh / 2, w: R.dw, h: R.dh, rot: 0, zH: +rg.toFixed(4), top: +(-hi).toFixed(4), z0: 0, invert: false, smooth: 0, mode: m0.mode === 'blend' ? 'add' : (m0.mode || 'add'), visible: true, face: f, ...(m0.grp && M.every(i => i.grp === m0.grp) ? { grp: m0.grp } : {}) };
  nw.id = 'r' + Math.random().toString(36).slice(2, 9); relStore(nw.id, { nx: R.nx, ny: R.ny, d });
  S.relief.items = A.filter(i => !ids.includes(i.id) && !ids.includes(i.twin)); for (const tp of S.tps) if (Array.isArray(tp.relIds) && tp.relIds.some(id => ids.includes(id))) tp.relIds = [...new Set(tp.relIds.map(id => ids.includes(id) ? nw.id : id))];
  S.relief.items.splice(Math.max(0, Math.min(at, S.relief.items.length)), 0, nw); relMulti.clear(); S.relSel = nw.id; relGrpClean(); return nw; }
function relSelMerge() { const ids = relSelIds(), M = S.relief.items.filter(i => ids.includes(i.id)); if (M.length < 2) return toast(tr('Sélectionnez au moins deux reliefs (Maj+clic).'));
  if (M.some(i => !relGrid[i.id])) return toast(tr('Relief encore en chargement.')); const f = relFace(M[0]); if (M.some(i => relFace(i) !== f)) return toast(tr('Les reliefs à fusionner doivent être sur la même face.'));
  if (!confirm(trf('Fusionner les {n} reliefs sélectionnés en un seul relief ? Ils ne seront plus modifiables séparément (Ctrl+Z annule).', { n: M.length }))) return;
  const nw = relFuse(M, tr('Fusion') + ' (' + M.length + ')'); if (nw) relDone(trf('{n} reliefs fusionnés en un seul : « {m} ».', { n: M.length, m: nw.name })); }
// ----- copie en réseau des reliefs (réglages de Dessin › Copie en réseau : grille ou circulaire)
function relArray() { const items = relSelItems().filter(i => relGrid[i.id]); if (!items.length) return toast(tr('Sélectionnez d’abord un relief.')); const U = S.ui, b = relBoxOf(items), made = [];
  if (U.arrMode === 'path') return toast(tr('Pour les reliefs, la copie le long d’une courbe n’est pas disponible : utilisez la grille ou le cercle.'));
  const place = (it, fn) => { const c = relCloneRaw(it); if (!c) return; fn(c); relSyncImg(c); made.push(c.id); };
  if (U.arrMode === 'grid') { const nx = Math.max(1, Math.round(U.arrNx)), ny = Math.max(1, Math.round(U.arrNy)); if (nx * ny < 2) return toast(tr('Indiquez au moins 2 colonnes ou 2 lignes.'));
    const pt = U.arrSp === 'pitch', sx = pt ? (+U.arrGx || 0) : b.w + (+U.arrGx || 0), sy = pt ? (+U.arrGy || 0) : b.h + (+U.arrGy || 0);
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { if (!r && !c) continue; const dx = c * sx + (r % 2 ? +U.arrOffX || 0 : 0), dy = r * sy + (c % 2 ? +U.arrOffY || 0 : 0), fl = U.arrFlip && (r + c) % 2 === 1;
      for (const it of items) place(it, k => { if (fl) { k.x = 2 * b.cx - k.x; k.y = 2 * b.cy - k.y; k.rot = normDeg((k.rot || 0) + 180); } k.x += dx; k.y += dy; }); } }
  else { const n = Math.max(2, Math.round(U.arrN)), tot = +U.arrAng || 360, step = Math.abs(tot - 360) < 1e-6 ? 360 / n : tot / (n - 1), C = inXY(+U.arrCx || 0, +U.arrCy || 0);
    for (let j = 1; j < n; j++) { const a = step * j * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), R = q => [C[0] + (q[0] - C[0]) * co - (q[1] - C[1]) * si, C[1] + (q[0] - C[0]) * si + (q[1] - C[1]) * co];
      for (const it of items) place(it, k => { if (U.arrRot) { const p = R([k.x, k.y]); k.x = p[0]; k.y = p[1]; k.rot = normDeg((k.rot || 0) + step * j); } else { const p0 = R([b.cx, b.cy]); k.x += p0[0] - b.cx; k.y += p0[1] - b.cy; } }); } }
  relDone(trf('{n} copie(s) de relief créée(s).', { n: made.length }), items.map(i => i.id).concat(made)); }
