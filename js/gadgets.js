// COPO — boîte, graduations, touche de guitare, incrustations, signaler un bug
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ---------- gadget : boîte à entures (assemblage à tenons droits) ----------
const BOX_DEF = () => ({ v: 2, W: 180, D: 140, H: 100, t: null, jw: 20, gap: 0.1, tool: null, dog: true, lid: 'tabbed', faces: { lid: true, bottom: true, s1: true, s2: true, e1: true, e2: true } });
function boxLoad() { let o = BOX_DEF(); try { const sv = JSON.parse(LS.get('copo.box') || '{}'); if (!sv.v) delete sv.lid; o = { ...o, ...sv, v: 2 }; o.faces = { ...BOX_DEF().faces, ...(o.faces || {}) }; } catch { } if (!(o.t > 0)) o.t = S.stock.t; return o; }
const boxTools = () => S.tools.filter(t => t.type === 'flat' || t.type === 'ball');
function boxRead() {
  const n = id => +$(id).value, o = { W: n('#bxW'), D: n('#bxD'), H: n('#bxH'), t: n('#bxT'), jw: n('#bxJ'), gap: Math.max(0, n('#bxG') || 0), tool: $('#bxTool').value, dog: $('#bxDog').checked, lid: $('#bxLid').value, faces: {}, v: 2 };
  document.querySelectorAll('#box [data-face]').forEach(c => { o.faces[c.dataset.face] = c.checked; }); return o;
}
function boxFill(o) {
  $('#bxW').value = o.W; $('#bxD').value = o.D; $('#bxH').value = o.H; $('#bxT').value = o.t; $('#bxJ').value = o.jw; $('#bxG').value = o.gap; $('#bxDog').checked = !!o.dog; $('#bxLid').value = o.lid;
  const sel = $('#bxTool'); sel.innerHTML = ''; for (const t of boxTools()) { const op = document.createElement('option'); op.value = t.id; op.textContent = t.name; sel.appendChild(op); } if (o.tool && boxTools().some(t => t.id === o.tool)) sel.value = o.tool;
  document.querySelectorAll('#box [data-face]').forEach(c => { c.checked = o.faces[c.dataset.face] !== false; });
}
const boxOdd = (L, jw) => { let n = Math.max(3, Math.round(L / Math.max(1, jw))); if (n % 2 === 0) n += n * jw > L ? -1 : 1; return Math.max(3, n); };
const boxPat = (n, tabsAtEnds) => Array.from({ length: n }, (_, k) => (k % 2 === 0) === tabsAtEnds);
// contour d'un panneau w × h : bords bas, droite, haut, gauche (motifs symétriques) ; tenon = au bord, creux = enfoncé de t
function boxPanel(w, h, t, gap, E) {
  const edges = [{ L: w, P: (u, d) => [u, d] }, { L: h, P: (u, d) => [w - d, u] }, { L: w, P: (u, d) => [w - u, h - d] }, { L: h, P: (u, d) => [d, h - u] }];
  const dep = (k, i) => E[k][i] ? 0 : t, pts = [];
  for (let k = 0; k < 4; k++) {
    // tenons répartis entre les coins : la zone de coin (épaisseur t) n'existe que si un panneau s'assemble sur le bord voisin ; le premier et le dernier tenon la couvrent
    const st = E[k], n = st.length, L = edges[k].L, c0 = E[(k + 3) % 4].length > 1 ? t : 0, c1 = E[(k + 1) % 4].length > 1 ? t : 0, seg = (L - c0 - c1) / n, u0 = dep((k + 3) % 4, E[(k + 3) % 4].length - 1), u1 = L - dep((k + 1) % 4, 0);
    const bnd = [0]; for (let i = 1; i < n; i++) { let b = c0 + i * seg; if (st[i - 1] !== st[i]) b += st[i - 1] ? -gap / 2 : gap / 2; bnd.push(b); } bnd.push(L);
    for (let i = 0; i < n; i++) { const a = Math.max(bnd[i], u0), b = Math.min(bnd[i + 1], u1); if (b <= a + 1e-9) continue; const d = dep(k, i); pts.push(edges[k].P(a, d), edges[k].P(b, d)); }
  }
  const out = []; for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push(p); }
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
  // supprime les points alignés
  return out.filter((p, i) => { const a = out[(i - 1 + out.length) % out.length], b = out[(i + 1) % out.length]; return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 1e-9; });
}
function boxGeom(o) {
  // un bord n'a de tenons que si le panneau qui s'y assemble est usiné ; sinon il reste droit
  const t = o.t, f = o.faces, tab = o.lid === 'tabbed' && f.lid, nW = boxOdd(o.W - (f.e1 ? t : 0) - (f.e2 ? t : 0), o.jw), nD = boxOdd(o.D - (f.s1 ? t : 0) - (f.s2 ? t : 0), o.jw), nH = boxOdd(o.H - (f.bottom ? t : 0) - (tab ? t : 0), o.jw), plain = [true], P = [];
  const J = (on, n, ends) => on ? boxPat(n, ends) : plain;
  if (f.bottom) P.push({ k: 'bottom', name: 'Fond de boîte', w: o.W, h: o.D, E: [J(f.s1, nW, false), J(f.e2, nD, true), J(f.s2, nW, false), J(f.e1, nD, true)] });
  if (f.lid) P.push({ k: 'lid', name: 'Dessus', w: o.W, h: o.D, E: tab ? [J(f.s1, nW, false), J(f.e2, nD, true), J(f.s2, nW, false), J(f.e1, nD, true)] : [plain, plain, plain, plain] });
  for (const k of ['s1', 's2']) if (f[k]) P.push({ k, name: k === 's1' ? 'Côté 1' : 'Côté 2', w: o.W, h: o.H, E: [J(f.bottom, nW, true), J(f.e2, nH, true), J(tab, nW, true), J(f.e1, nH, true)] });
  for (const k of ['e1', 'e2']) if (f[k]) P.push({ k, name: k === 'e1' ? 'Bout 1' : 'Bout 2', w: o.D, h: o.H, E: [J(f.bottom, nD, false), J(f.s2, nH, false), J(tab, nD, false), J(f.s1, nH, false)] });
  for (const p of P) p.pts = boxPanel(p.w, p.h, t, o.gap, p.E);
  return { P, nW, nD, nH };
}
function boxMinSeg(o, G) { const f = o.faces, t = o.t, tab = o.lid === 'tabbed' && f.lid; let m = Infinity; const c = (L, a, b, n) => { if (n > 1) m = Math.min(m, (L - (a ? t : 0) - (b ? t : 0)) / n); }; if (f.bottom || tab) c(o.W, f.e1, f.e2, G.nW), c(o.D, f.s1, f.s2, G.nD); if (f.e1 || f.e2) c(o.H, f.bottom, tab, G.nH); return m; }
function boxValid(o) { return o.W > 3 * o.t && o.D > 3 * o.t && o.H > 3 * o.t && o.t > 0 && o.jw >= 1; }
// disposition en rangées sur le brut
function boxLayout(P, sp) { let x = sp, y = sp, rowH = 0; const W = Math.max(S.stock.w, ...P.map(p => p.w + 2 * sp)); for (const p of P) { if (x + p.w > W - sp + 1e-6 && x > sp) { x = sp; y += rowH + sp; rowH = 0; } p.ox = x; p.oy = y; x += p.w + sp; rowH = Math.max(rowH, p.h); } return { w: Math.max(...P.map(p => p.ox + p.w)) + sp, h: y + rowH + sp }; }
function boxOpen() { boxFill(boxLoad()); fwOpen('box'); requestAnimationFrame(boxDraw); }
function boxDraw() {
  const o = boxRead(), info = $('#bxInfo'), cv2 = $('#bxCv'); if (!boxValid(o)) { info.textContent = tr('Vérifiez les valeurs : dimensions supérieures à 3 × l’épaisseur, largeur des tenons d’au moins 1 mm.'); const c0 = cv2.getContext('2d'); c0.setTransform(1, 0, 0, 1, 0, 0); c0.clearRect(0, 0, cv2.width, cv2.height); return; }
  const G = boxGeom(o), tool = S.tools.find(x => x.id === o.tool), sp = Math.max(6, (tool ? tool.dia : 6) * 2 + 4), Lw = boxLayout(G.P, sp);
  const Wc = Math.max(200, cv2.parentElement.clientWidth - 30), k = Wc / Lw.w, Hc = Math.max(60, Math.round(Lw.h * k));
  cv2.width = Wc * devicePixelRatio; cv2.height = Hc * devicePixelRatio; cv2.style.height = Hc + 'px';
  const c = cv2.getContext('2d'); c.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); c.clearRect(0, 0, Wc, Hc);
  const pFill = tok('--pv-part-fill'), pEdge = tok('--pv-part-edge'), pInk = tok('--pv-wood-ink'), pFont = tok('--v-f-sys-sans'); for (const p of G.P) { c.beginPath(); p.pts.forEach((q, i) => { const X = (p.ox + q[0]) * k, Y = Hc - (p.oy + q[1]) * k; i ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.closePath(); c.fillStyle = pFill; c.fill(); c.strokeStyle = pEdge; c.lineWidth = 1; c.stroke();
    c.fillStyle = pInk; c.font = '600 11px ' + pFont; c.textAlign = 'center'; c.fillText(tr(p.name), (p.ox + p.w / 2) * k, Hc - (p.oy + p.h / 2) * k + 4); }
  const F = v => LANG === 'fr' ? fr(v, 1) : v.toFixed(1);
  info.textContent = trf('{n} panneaux · tenons : {a} × {b} × {c} · surface utile {w} × {h} mm', { n: G.P.length, a: G.nW, b: G.nD, c: G.nH, w: F(Lw.w), h: F(Lw.h) }) + (Lw.w > S.stock.w + 1e-6 || Lw.h > S.stock.h + 1e-6 ? ' · ' + tr('plus grand que le brut') : '') + (Math.abs(o.t - S.stock.t) > 1e-6 ? ' · ' + tr('épaisseur différente de celle du brut') : '') + (tool && boxMinSeg(o, G) < tool.dia * 1.05 ? ' · ' + tr('creux plus étroits que la fraise : augmentez la largeur des tenons') : '');
}
function boxMake() {
  const o = boxRead(); if (!boxValid(o)) return toast(tr('Vérifiez les valeurs.'));
  try { LS.set('copo.box', JSON.stringify(o)); } catch { }
  const G = boxGeom(o); if (!G.P.length) return toast(tr('Cochez au moins une face à usiner.'));
  const tool = S.tools.find(x => x.id === o.tool), D = tool ? tool.dia : 6, sp = Math.max(6, D * 2 + 4), Lw = boxLayout(G.P, sp);
  S.sel.clear(); S.imgSel = null; let nd = 0;
  for (const p of G.P) {
    const sh = mkShape(p.pts.map(q => NODE(p.ox + q[0], p.oy + q[1])), true); if (!sh) continue;
    if (o.dog && tool) { // dégagement aux coins rentrants (fonds des creux) pour que les tenons entrent
      let ar = 0; const pt = sh.nodes; for (let i = 0; i < pt.length; i++) { const a = pt[i], b = pt[(i + 1) % pt.length]; ar += a.x * b.y - b.x * a.y; }
      for (let i = sh.nodes.length - 1; i >= 0; i--) { const n = sh.nodes.length, a = sh.nodes[(i - 1 + n) % n], v = sh.nodes[i], b = sh.nodes[(i + 1) % n], cr = (v.x - a.x) * (b.y - v.y) - (v.y - a.y) * (b.x - v.x); if (cr * ar < 0 && applyDog(sh, i, 'dogbone', D)) nd++; }
    }
    S.sel.add(sh.id);
  }
  fwClose('box'); commit(); renderSel(); fit(); setTool('select');
  toast(trf('Boîte créée : {n} panneaux', { n: G.P.length }) + (nd ? ', ' + trf('{d} dégagements', { d: nd }) : '') + '. ' + tr('Usinez-les en profil extérieur, avec des ponts.') + (Lw.w > S.stock.w + 1e-6 || Lw.h > S.stock.h + 1e-6 ? ' ' + tr('Ils dépassent du brut : agrandissez-le ou déplacez-les.') : ''));
}

['#bxW', '#bxD', '#bxH', '#bxT', '#bxJ', '#bxG', '#bxTool', '#bxLid', '#bxDog'].forEach(id => { const el = document.querySelector(id); if (el) { el.addEventListener('input', () => boxDraw()); el.addEventListener('change', () => boxDraw()); } });
document.querySelectorAll('#box [data-face]').forEach(c => c.addEventListener('change', () => boxDraw()));
// ---------- graduations rotatives (traits équidistants sur le tour, 4ᵉ axe) ----------
const GR_DEF = () => ({ n: 36, span: 360, a0: 0, off: 0, ref: 's', pos: 0, L: 5, me: 5, mL: 7.5, le: 10, lL: 10 });
const GR_IDS = { n: '#grN', span: '#grSpan', a0: '#grA0', off: '#grOff', pos: '#grPos', L: '#grL', me: '#grMe', mL: '#grML', le: '#grLe', lL: '#grLL' };
function grLoad() { try { const o = JSON.parse(LS.get('copo.grad') || 'null'); if (o) return { ...GR_DEF(), ...o }; } catch { } return GR_DEF(); }
function grRead() { const o = { ref: S.ui.grRef || 's' }; for (const [k, id] of Object.entries(GR_IDS)) o[k] = +$(id).value || 0; return o; }
function grFill(o) { for (const [k, id] of Object.entries(GR_IDS)) $(id).value = o[k]; S.ui.grRef = o.ref || 's'; grPad(); }
/* repère du cylindre : ax = axe le long de Y ; u = coordonnée le long de l'axe, v = coordonnée enroulée */
function grRot() { const st = S.stock, R = st.rotary || {}; if (!R.on || !(st.t > 0)) return null; const ax = R.axis === 'y', o = originOf(st); return { ax, tour: Math.PI * st.t, D: +st.t, uo: ax ? o[1] : o[0], vo: ax ? o[0] : o[1], ulen: ax ? st.h : st.w, vlen: ax ? st.w : st.h }; }
function grPad() {
  const r = grRot(), ax = r ? r.ax : false, pad = $('#grRef'), ref = S.ui.grRef || 's';
  pad.classList.toggle('v', ax);
  /* axe le long de Y : début en bas, fin en haut ; on range les points de haut en bas */
  const order = ax ? ['e', 'c', 's'] : ['s', 'c', 'e'];
  order.forEach(a => pad.appendChild(pad.querySelector('[data-a="' + a + '"]')));
  const L = { s: ax ? 'Début du trait (bas)' : 'Début du trait (gauche)', c: 'Milieu du trait', e: ax ? 'Fin du trait (haut)' : 'Fin du trait (droite)' };
  pad.querySelectorAll('button').forEach(b => { const t = tr(L[b.dataset.a]); b.title = t; b.setAttribute('aria-label', t); b.setAttribute('aria-pressed', b.dataset.a === ref); });
  $('#grPosL').textContent = ax ? 'Y' : 'X';
  $('#grRefHint').textContent = trf('{a} : position du point « {p} » de chaque trait, par rapport à l’origine. Les traits plus longs partent du même point.', { a: ax ? 'Y' : 'X', p: tr({ s: 'début', c: 'milieu', e: 'fin' }[ref]) });
}
function grGeom(o, r) {
  const N = Math.max(1, Math.round(o.n)), span = Math.min(360, Math.max(0.001, o.span || 360)), full = span >= 360 - 1e-9, cnt = Math.min(3600, full ? N : N + 1), step = span / N;
  const md = (a, m) => ((a % m) + m) % m, off = Math.round(o.off || 0), me = Math.round(o.me || 0), le = Math.round(o.le || 0), segs = [];
  let out = 0, nM = 0, nL = 0;
  for (let i = 0; i < cnt; i++) {
    const k = i + off, lvl = le > 0 && md(k, le) === 0 ? 2 : me > 0 && md(k, me) === 0 ? 1 : 0, L = Math.max(0.01, [o.L, o.mL, o.lL][lvl] || o.L);
    const a = (o.a0 || 0) + i * step, v0 = md(r.vo + a / 360 * r.tour, r.tour), v = r.tour - v0 < 1e-3 ? 0 : v0, u = r.uo + (o.pos || 0), u0 = o.ref === 'c' ? u - L / 2 : o.ref === 'e' ? u - L : u, u1 = u0 + L;
    if (v > r.vlen + 1e-3 || u0 < -1e-3 || u1 > r.ulen + 1e-3) out++;
    if (lvl === 1) nM++; else if (lvl === 2) nL++;
    segs.push({ lvl, a, p: r.ax ? [[v, u0], [v, u1]] : [[u0, v], [u1, v]] });
  }
  return { segs, cnt, step, out, nM, nL, pitch: step / 360 * r.tour };
}
function grOpen() { grFill(grLoad()); fwOpen('grad'); requestAnimationFrame(grDraw); }
function grDraw() {
  const r = grRot(), cv2 = $('#grCv'), info = $('#grInfo');
  $('#grWarn').hidden = !!r; $('#grMakeB').disabled = !r; grPad();
  $('#grAxis').textContent = r ? trf('Traits parallèles à l’axe du cylindre ({a}), répartis sur le tour (Ø {d} mm, tour {c} mm) : graduations, vernier, cannelures, dents d’engrenage.', { a: r.ax ? 'Y' : 'X', d: LANG === 'fr' ? fr(r.D, 1) : r.D.toFixed(1), c: LANG === 'fr' ? fr(r.tour, 2) : r.tour.toFixed(2) }) : '';
  const c = cv2.getContext('2d');
  if (!r) { info.textContent = ''; cv2.style.height = '0px'; cv2.width = 1; cv2.height = 1; return; }
  const o = grRead(), G = grGeom(o, r), st = S.stock, W = Math.max(160, cv2.parentElement.clientWidth - 2), pad = 14, k = Math.min((W - 2 * pad - 30) / st.w, 380 / st.h), H = Math.round(st.h * k + 2 * pad);
  cv2.width = W * devicePixelRatio; cv2.height = H * devicePixelRatio; cv2.style.height = H + 'px';
  c.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); c.clearRect(0, 0, W, H);
  const X0 = (W - st.w * k) / 2 - 12, X = x => X0 + x * k, Y = y => H - pad - y * k;
  c.fillStyle = tok('--pv-stock'); c.fillRect(X(0), Y(st.h), st.w * k, st.h * k); c.strokeStyle = tok('--pv-stock-edge'); c.lineWidth = 1; c.strokeRect(X(0), Y(st.h), st.w * k, st.h * k);
  /* repères tous les 90°, comme dans la vue 2D */
  c.font = '600 10px ' + tok('--v-f-mono'); c.setLineDash([5, 4]);
  const tLine = tok('--pv-turn-line'), tLab = tok('--pv-turn-label'); for (let q = -8; q <= 8; q++) { const v = r.vo + q * r.tour / 4; if (v < -1e-6 || v > r.vlen + 1e-6) continue; c.strokeStyle = tLine; c.beginPath(); if (r.ax) { c.moveTo(X(v), Y(0)); c.lineTo(X(v), Y(st.h)); } else { c.moveTo(X(0), Y(v)); c.lineTo(X(st.w), Y(v)); } c.stroke(); c.fillStyle = tLab; const lb = (((q * 90) % 360) + 360) % 360 + '°'; if (r.ax) c.fillText(lb, X(v) + 3, Y(st.h) - 3); else c.fillText(lb, X(st.w) + 4, Y(v) + 3); }
  c.setLineDash([]); c.lineCap = 'round';
  const sg = [tok('--pv-seg-0'), tok('--pv-seg-1'), tok('--pv-seg-2')]; for (const g of G.segs) { c.strokeStyle = sg[g.lvl === 2 ? 2 : g.lvl === 1 ? 1 : 0]; c.lineWidth = g.lvl === 2 ? 1.8 : g.lvl === 1 ? 1.4 : 1.1; c.beginPath(); c.moveTo(X(g.p[0][0]), Y(g.p[0][1])); c.lineTo(X(g.p[1][0]), Y(g.p[1][1])); c.stroke(); }
  /* origine */
  const oo = originOf(st); c.fillStyle = tok('--pv-origin'); c.beginPath(); c.arc(X(oo[0]), Y(oo[1]), 3, 0, 7); c.fill();
  const F = (v, d) => LANG === 'fr' ? fr(v, d) : v.toFixed(d);
  info.textContent = trf('{n} traits (dont {m} moyens, {l} longs) · pas {a}° = {p} mm sur la surface', { n: G.cnt, m: G.nM, l: G.nL, a: F(G.step, 3).replace(/[.,]?0+$/, ''), p: F(G.pitch, 3) })
    + (G.out ? ' · ' + trf('{k} traits sortent du brut', { k: G.out }) : '')
    + (Math.abs(r.vlen - r.tour) > 0.01 ? ' · ' + tr('le brut n’a pas la longueur du tour (Projet › ajuster)') : '');
}
function grMake() {
  const r = grRot(); if (!r) return toast(tr('Passez le projet en rotatif (onglet Projet › Type de projet).'));
  const o = grRead(); if (!(o.n >= 1) || !(o.L > 0)) return toast(tr('Vérifiez les valeurs.'));
  try { LS.set('copo.grad', JSON.stringify(o)); } catch { }
  const G = grGeom(o, r), g = uid(); S.sel.clear(); S.imgSel = null; let n = 0;
  for (const sg of G.segs) { const sh = mkShape(sg.p.map(q => NODE(q[0], q[1])), false, { g }); if (sh) { S.sel.add(sh.id); n++; } }
  fwClose('grad'); commit(); renderSel(); setTool('select'); draw();
  toast(trf('{n} traits créés (groupe).', { n }) + (G.out ? ' ' + trf('{k} traits sortent du brut.', { k: G.out }) : ''));
}
$$('#grRef button').forEach(b => b.onclick = () => { S.ui.grRef = b.dataset.a; grDraw(); });
Object.values(GR_IDS).forEach(id => { const el = $(id); if (el) { el.addEventListener('input', () => grDraw()); el.addEventListener('change', () => grDraw()); } });
// ---------- surfaçage : un rectangle et une poche, rien de plus (issue 48) ----------
const SF_DEF = () => ({ anc: 'mc', w: S.stock.w, h: S.stock.h, over: true, D: 1, P: 1, step: 40, strat: 'zigzag', dir: 'climb', tool: '' });
function sfLoad() { let o = SF_DEF(); try { o = { ...o, ...JSON.parse(LS.get('copo.surf') || '{}') }; } catch { } return o; }
function sfRead() { return { anc: S.ui.sfAnc || 'mc', w: +$('#sfW').value, h: +$('#sfH').value, over: $('#sfOver').checked, D: +$('#sfD').value, P: +$('#sfP').value, step: +$('#sfStep').value, strat: $('#sfStrat').value, dir: $('#sfDir').value, tool: $('#sfTool').value }; }
function sfTools(sel) { const L = S.tools.filter(t => t.type === 'flat').sort((a, b) => b.dia - a.dia), box = $('#sfTool'); box.innerHTML = ''; for (const t of L) { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; box.appendChild(o); } if (!L.length) { const o = document.createElement('option'); o.value = ''; o.textContent = tr('Aucune fraise droite dans le projet : ajoutez-en une (onglet Projet › Outils)'); box.appendChild(o); } box.value = L.some(t => t.id === sel) ? sel : (L[0] ? L[0].id : ''); }
function sfOpen() { closeMenus(); const o = sfLoad(); S.ui.sfAnc = o.anc; sfTools(o.tool); $('#sfW').value = o.w; $('#sfH').value = o.h; $('#sfOver').checked = o.over; $('#sfD').value = o.D; $('#sfP').value = o.P; $('#sfStep').value = o.step; $('#sfStrat').value = o.strat; $('#sfDir').value = o.dir; fwOpen('surfWin'); sfInfo(); }
function sfRect(o, t) { const st = S.stock, m = o.over && t ? t.dia / 2 : 0, W = o.w + 2 * m, H = o.h + 2 * m, a = o.anc || 'mc', hx = a[1] === 'l' ? 0 : a[1] === 'r' ? 1 : 0.5, vy = a[0] === 'b' ? 0 : a[0] === 't' ? 1 : 0.5;
  /* la zone (sans le débord) se place sur le brut au point choisi : coin, milieu d'un côté ou centre */ const x0 = hx * (st.w - o.w) - m, y0 = vy * (st.h - o.h) - m; return { x0, y0, x1: x0 + W, y1: y0 + H, W, H }; }
function sfInfo() { const o = sfRead(), t = S.tools.find(x => x.id === o.tool), F = v => LANG === 'fr' ? fr(v, 1) : (+v).toFixed(1); $$('#sfAnc button').forEach(b => b.setAttribute('aria-pressed', b.dataset.a === o.anc));
  if (!t || !(o.w > 0 && o.h > 0)) { $('#sfInfo').textContent = ''; return; } const r = sfRect(o, t), step = t.dia * Math.max(5, Math.min(95, o.step || 40)) / 100, n = Math.max(1, Math.ceil((o.D || 0) / Math.max(0.01, o.P || o.D || 1)));
  $('#sfInfo').textContent = trf('Rectangle {w} × {h} mm · pas latéral {s} mm · {n} passe(s) · {f} mm/min, {r} tr/min (réglages de la fraise)', { w: F(r.W), h: F(r.H), s: F(step), n, f: Math.round(t.feed), r: Math.round(t.rpm) }); }
function sfMake() { const o = sfRead(), t = S.tools.find(x => x.id === o.tool);
  if (!t) return toast(tr('Choisissez une fraise droite.')); if (!(o.w > 0 && o.h > 0)) return toast(tr('Indiquez la taille de la zone.')); if (!(o.D > 0)) return toast(tr('Indiquez la profondeur.'));
  try { LS.set('copo.surf', JSON.stringify(o)); } catch { }
  const r = sfRect(o, t); let L = S.layers.find(l => l.name === tr('Surfaçage')); if (!L) { L = { id: uid(), name: tr('Surfaçage'), visible: true, locked: false, color: '#2f8f83' }; S.layers.push(L); }
  const sh = mkShape([NODE(r.x0, r.y0), NODE(r.x1, r.y0), NODE(r.x1, r.y1), NODE(r.x0, r.y1)], true, { layer: L.id }); if (!sh) return;
  const zz = o.strat !== 'rings', face = S.ui.faceView === '2' ? 2 : 1, tp = { id: uid(), name: tr('Surfaçage'), nameAuto: false, type: 'pocket', toolId: t.id, shapeIds: [sh.id], visible: true, face,
    p: { ...newForm(), type: 'pocket', toolId: t.id, depth: +o.D, pass: o.P > 0 && o.P < o.D ? +o.P : '', stepPct: Math.max(5, Math.min(95, +o.step || 40)), dir: o.dir, strategy: zz ? 'zigzag' : 'ringsIn', rasterAng: o.strat === 'zigzag90' ? 90 : 0, allow: 0, surc: 0, finish: 'none', tabs: false } };
  S.tps.unshift(tp); /* en tête : le surfaçage se fait avant le reste */ S.activeTp = tp.id; S.sel.clear(); S.sel.add(sh.id);
  fwClose('surfWin'); commit(); gcDirty = true; renderLayers(); renderSel(); renderTpList(); draw(); recomputeAll();
  toast(trf('Surfaçage créé : rectangle {w} × {h} mm sur le calque « {l} » et poche « {p} » en tête des parcours.', { w: LANG === 'fr' ? fr(r.W, 1) : r.W.toFixed(1), h: LANG === 'fr' ? fr(r.H, 1) : r.H.toFixed(1), l: L.name, p: tp.name })); }
$$('#sfAnc button').forEach(b => b.onclick = () => { S.ui.sfAnc = b.dataset.a; sfInfo(); });
['#sfW', '#sfH', '#sfOver', '#sfTool', '#sfD', '#sfP', '#sfStep', '#sfStrat', '#sfDir'].forEach(id => { const el = $(id); if (el) { el.addEventListener('input', sfInfo); el.addEventListener('change', sfInfo); } });
// ---------- touche de guitare ----------
const FB_DEF = () => ({ L: 648, N: 22, Wn: 43, ref: '12', Wr: 52, over: 6, m: 2, dots: '3, 5, 7, 9, 15, 17, 19, 21', dots2: '12, 24', dia: 6, scale: true, zf: false, zd: 5 });
const FB_IDS = { L: '#fbL', N: '#fbN', Wn: '#fbWn', ref: '#fbRef', Wr: '#fbWr', over: '#fbOver', m: '#fbM', dots: '#fbDots', dots2: '#fbDots2', dia: '#fbDia', scale: '#fbScale', zf: '#fbZf', zd: '#fbZd' };
function fbLoad() { try { const o = JSON.parse(LS.get('copo.fretboard') || 'null'); if (o) return { ...FB_DEF(), ...o }; } catch { } return FB_DEF(); }
function fbFill(o) { for (const [k, id] of Object.entries(FB_IDS)) { if (k === 'scale') $(id).checked = o[k] !== false; else if (k === 'zf') $(id).checked = !!o[k]; else $(id).value = o[k]; } $('#fbZdRow').hidden = !o.zf; }
function fbRead() { const o = {}; for (const [k, id] of Object.entries(FB_IDS)) { if (k === 'scale' || k === 'zf') { o[k] = $(id).checked; continue; } const v = $(id).value; o[k] = ['ref', 'dots', 'dots2'].includes(k) ? v : +v; } return o; }
const fbList = t => [...new Set(String(t || '').split(/[^\d]+/).map(Number).filter(n => n > 0))];
function fbGeom(o) {
  const L = +o.L, N = Math.max(1, Math.min(36, Math.round(+o.N))), xr = o.ref === 'L' ? L : L / 2, w = x => +o.Wn + (+o.Wr - +o.Wn) * x / xr;
  const fx = n => L - L / Math.pow(2, n / 12), xEnd = fx(N) + Math.max(0, +o.over || 0), m = Math.max(0, +o.m || 0);
  const frets = [], dots = [], r = Math.max(0.25, (+o.dia || 6) / 2), d1 = fbList(o.dots), d2 = fbList(o.dots2);
  const x0 = o.zf ? -Math.max(0, +o.zd || 0) : 0;
  for (let n = o.zf ? 0 : 1; n <= N; n++) { const x = fx(n), h = w(x) / 2 - m; if (h > 0.5) frets.push({ n, x, y0: -h, y1: h }); }
  for (let n = 1; n <= N; n++) { const x = (fx(n - 1) + fx(n)) / 2; if (d2.includes(n)) { const q = w(x) / 4; dots.push({ n, x, y: -q, r }, { n, x, y: q, r }); } else if (d1.includes(n)) dots.push({ n, x, y: 0, r }); }
  const scale = o.scale === false ? null : { line: [[0, 0], [L, 0]], tick: [[L, -w(L) / 2], [L, w(L) / 2]], nut: [[0, -o.Wn / 2 - 4], [0, o.Wn / 2 + 4]] };
  return { L, N, x0, xEnd, scale, wN: +o.Wn, w0: w(x0), wE: w(xEnd), w12: w(L / 2), outline: [[x0, -w(x0) / 2], [xEnd, -w(xEnd) / 2], [xEnd, w(xEnd) / 2], [x0, w(x0) / 2]], frets, dots, f12: fx(12) };
}
function fbValid(o) { return o.L >= 100 && o.N >= 1 && o.Wn > 5 && o.Wr > 5; }
function fbOpen() { fbFill(fbLoad()); fwOpen('fb'); requestAnimationFrame(fbDraw); }
function fbDraw() {
  const o = fbRead(), cv2 = $('#fbCv'), info = $('#fbInfo'); if (!fbValid(o)) { info.textContent = tr('Vérifiez les valeurs.'); return; }
  $('#fbZdRow').hidden = !o.zf;
  const G = fbGeom(o), ext = (G.scale ? Math.max(G.xEnd, G.L) : G.xEnd) - G.x0, W = Math.max(200, cv2.parentElement.clientWidth - 44), pad = 10, k = (W - 2 * pad) / ext, Hmax = Math.max(G.wN, G.wE, G.scale ? G.wN + 8 : 0, G.scale ? Math.abs(G.scale.tick[0][1]) * 2 : 0), H = Math.round(Hmax * k + 2 * pad);
  cv2.width = W * devicePixelRatio; cv2.height = H * devicePixelRatio; cv2.style.height = H + 'px';
  const c = cv2.getContext('2d'); c.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); c.clearRect(0, 0, W, H);
  const X = x => pad + (x - G.x0) * k, Y = y => H / 2 - y * k;
  c.beginPath(); G.outline.forEach((q, i) => i ? c.lineTo(X(q[0]), Y(q[1])) : c.moveTo(X(q[0]), Y(q[1]))); c.closePath(); c.fillStyle = tok('--pv-wood-ink'); c.fill(); c.strokeStyle = tok('--pv-neck-edge'); c.lineWidth = 1; c.stroke();
  c.strokeStyle = tok('--pv-fret'); c.lineWidth = Math.max(1, 0.6 * k); for (const f of G.frets) { c.beginPath(); c.moveTo(X(f.x), Y(f.y0)); c.lineTo(X(f.x), Y(f.y1)); c.stroke(); }
  c.fillStyle = tok('--pv-dot'); for (const d of G.dots) { c.beginPath(); c.arc(X(d.x), Y(d.y), Math.max(1.5, d.r * k), 0, 7); c.fill(); }
  if (G.scale) { c.strokeStyle = tok('--pv-origin'); c.lineWidth = 1.2; c.setLineDash([6, 4]); for (const ln of [G.scale.line, G.scale.tick, G.scale.nut]) { c.beginPath(); c.moveTo(X(ln[0][0]), Y(ln[0][1])); c.lineTo(X(ln[1][0]), Y(ln[1][1])); c.stroke(); } c.setLineDash([]); }
  const F = v => LANG === 'fr' ? fr(v, 1) : v.toFixed(1);
  info.textContent = trf('Longueur de la touche {l} mm · 12e frette à {f} mm · largeur au bout {w} mm', { l: F(G.xEnd - G.x0), f: F(G.f12), w: F(G.wE) }) + (G.x0 < 0 ? ' · ' + trf('largeur au début {w} mm', { w: F(G.w0) }) : '') + (G.xEnd - G.x0 > S.stock.w ? ' · ' + tr('plus longue que le brut') : (G.scale && G.L > S.stock.w ? ' · ' + tr('le trait du diapason dépasse du brut') : ''));
}
function fbMake() {
  const o = fbRead(); if (!fbValid(o)) return toast('Vérifiez les valeurs.');
  try { LS.set('copo.fretboard', JSON.stringify(o)); } catch { }
  const G = fbGeom(o), ext = (G.scale ? Math.max(G.xEnd, G.L) : G.xEnd) - G.x0, ox = (S.stock.w - (ext <= S.stock.w ? ext : G.xEnd - G.x0)) / 2 - G.x0, oy = S.stock.h / 2, T = (x, y) => [ox + x, oy + y];
  const gO = uid(), gF = uid(), gD = uid(); S.sel.clear(); S.imgSel = null;
  const add = sh => { if (sh) S.sel.add(sh.id); };
  add(mkShape(G.outline.map(q => NODE(...T(q[0], q[1]))), true, { g: G.frets.length || G.dots.length ? gO : null }));
  for (const f of G.frets) add(mkShape([NODE(...T(f.x, f.y0)), NODE(...T(f.x, f.y1))], false, { g: gF }));
  for (const d of G.dots) { const c = T(d.x, d.y), ns = arcNodes(c, d.r, 0, 2 * Math.PI); const l = ns.pop(); ns[0].i = l.i; ns.forEach(n => n.sm = true); add(mkShape(ns, true, { g: gD })); }
  if (G.scale) { const gS = uid(); for (const ln of [G.scale.line, G.scale.nut, G.scale.tick]) add(mkShape(ln.map(q => NODE(...T(q[0], q[1]))), false, { g: gS })); }
  fwClose('fb'); commit(); renderSel(); fit(); setTool('select');
  toast(trf(G.scale ? 'Touche créée : contour, {f} frettes, {d} repères et trait du diapason (quatre groupes).' : 'Touche créée : contour, {f} frettes, {d} repères (trois groupes).', { f: G.frets.length, d: G.dots.length }) + (G.xEnd > S.stock.w ? ' ' + tr('Elle dépasse du brut : agrandissez-le dans l’onglet Projet.') : ''));
}
$('#fbZf').addEventListener('change', () => { $('#fbZdRow').hidden = !$('#fbZf').checked; });
Object.values(FB_IDS).forEach(id => { const el = document.querySelector(id); if (el) { el.addEventListener('input', () => fbDraw()); el.addEventListener('change', () => fbDraw()); } });
// ---------- incrustation en V (inlay) ----------
function ilSel() { return selShapes().filter(s => s.closed && s.pts.length > 2); }
function ilFill(selId, type, pick) { const ft = S.tools.filter(t => t.type === type), sel = $(selId); sel.innerHTML = ''; if (!ft.length) { const o = document.createElement('option'); o.value = ''; o.textContent = tr('Aucune : choisissez dans la bibliothèque'); sel.appendChild(o); } for (const t of ft) { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; sel.appendChild(o); } if (pick && ft.some(t => t.id === pick)) sel.value = pick; }
function ilOpen() {
  const ss = ilSel(); if (!ss.length) return toast('Sélectionnez d’abord le motif à incruster (formes fermées).');
  let o = { D: 4, gap: 0.5, Sg: 1.5, name: tr('Incrustation V'), clr: false, margin: '', tp: true }; try { const q = JSON.parse(LS.get('copo.inlay') || '{}'); if (q.F != null && q.Sg == null) q.Sg = Math.max(0, q.F - (q.D || 4) + (q.gap || 0)); o = { ...o, ...q }; } catch { }
  ilFill('#ilTool', 'v', o.tool); ilClrIds = (o.clrTools || (o.clrTool ? [o.clrTool] : [])).filter(id => S.tools.some(t => t.id === id)); ilClrRender();
  $('#ilD').value = o.D; $('#ilGap').value = o.gap; $('#ilB').value = +(+o.Sg).toFixed(3); $('#ilName').value = o.name && o.name !== tr('Incrustation V') ? o.name : ''; $('#ilClr').checked = !!o.clr; $('#ilMargin').value = o.margin === '' || o.margin == null ? '' : o.margin; $('#ilTp').checked = o.tp !== false; $('#ilRel').checked = !!o.rel; ilShape = o.shape === 'follow' ? 'follow' : 'rect'; ilShapeUi();
  $('#ilSel').textContent = trf('{n} vecteur(s) sélectionné(s) comme motif.', { n: ss.length });
  $('#ilPrepH').value = o.prepH != null ? o.prepH : +(o.D / 2).toFixed(2); $('#ilPrepJ').value = o.prepJ != null ? o.prepJ : 0.05; ilPrepMark = null;
  gadSec('il'); ilInfo(); ilPrepInfo();
}
let ilClrIds = [], ilShape = 'rect';
function ilShapeUi() { document.querySelectorAll('#ilShapeB button').forEach(b => b.classList.toggle('on', b.dataset.v === ilShape)); }
function ilClrTools() { const seen = new Set(); return ilClrIds.map(id => S.tools.find(t => t.id === id)).filter(Boolean).sort((a, b) => b.dia - a.dia).filter(t => { const k = t.dia.toFixed(3); if (seen.has(k)) return false; seen.add(k); return true; }); } // une fraise par diamètre
function ilClrRender() { const L = $('#ilClrList'); if (!L) return; const T = ilClrTools(); ilClrIds = T.map(t => t.id); L.innerHTML = ''; T.forEach((t, i) => { const li = document.createElement('li'); li.innerHTML = '<b>' + (i + 1) + '</b><span></span><button type="button" title="Retirer" aria-label="Retirer">✕</button>'; li.querySelector('span').textContent = t.name; li.querySelector('button').onclick = () => { ilClrIds = ilClrIds.filter(x => x !== t.id); ilClrRender(); ilInfo(); }; L.appendChild(li); }); }
function ilVals() { const tool = S.tools.find(t => t.id === $('#ilTool').value), D = +$('#ilD').value, gap = Math.max(0, +$('#ilGap').value || 0), Sg = +$('#ilB').value || 0, clr = $('#ilClr').checked, clrTools = ilClrTools(), clrTool = clrTools[0], mg = $('#ilMargin').value; return { rel: $('#ilRel').checked, tool, D, gap, Sg, S: D - gap, F: D - gap + Sg, clr, clrTool, clrTools, margin: mg === '' ? null : Math.max(0, +mg || 0), name: $('#ilName').value.trim(), tp: $('#ilTp').checked, shape: ilShape }; }
function ilCheck(v) {
  if (!v.tool) return tr('Choisissez une fraise en V.'); if (!(v.D > 0)) return tr('Indiquez la profondeur de la poche femelle.');
  if (!(v.S > 0)) return tr('Le jeu doit être plus petit que la profondeur de la poche.'); if (!(v.Sg > 0)) return tr('Indiquez l’écart entre la pièce et le support (b) : au moins l’épaisseur du trait de scie.');
  const cg = coneGeom(v.tool), fl = cg.h(cg.R0); if (v.D > fl + 1e-6 || v.F > fl + 1e-6) return trf('Trop profond pour cette fraise ({f} mm max).', { f: fr(fl, 1) });
  if (v.clr && !v.clrTools.length) return tr('Ajoutez au moins une fraise de dégagement.');
  return '';
}
function pickSync() { document.querySelectorAll('[data-pickof]').forEach(sp => { const sel = document.getElementById(sp.dataset.pickof), o = sel && sel.selectedOptions[0]; sp.textContent = o && o.value ? o.textContent : tr('Choisir une fraise…'); sp.closest('.toolpick').classList.toggle('bad', !(o && o.value)); }); }
function ilInfo() { pickSync(); const v = ilVals(), e = ilCheck(v), F = x => LANG === 'fr' ? fr(x, 2) : x.toFixed(2); $('#ilClrRow').hidden = !$('#ilClr').checked; $('#ilRelHint').hidden = !$('#ilRel').checked; const sl = $('#ilSel'); if (sl) sl.textContent = trf('{n} vecteur(s) sélectionné(s) comme motif.', { n: ilSel().length }); $('#ilInfo').textContent = e || trf('Le mâle s’enfonce de {s} mm et laisse {g} mm de jeu au fond ; il reste {p} mm entre la pièce et le support (hauteur totale du mâle : {h} mm).', { s: F(v.S), g: F(v.gap), p: F(v.Sg), h: F(v.F) });
  /* 1.692 : jeu de chaque côté et sensibilité : avec une fraise fine (10°), le jeu au fond ne laisse presque rien sur les parois, et 0,1 mm d'écart sur une paroi (faux-rond, angle réel, fibres) fait remonter le mâle de plus d'1 mm */
  const ilW = $('#ilWarn'); if (ilW) { const a = v.tool && v.tool.type !== 'flat' ? (+v.tool.angle || 90) * Math.PI / 360 : 0, t = Math.tan(a), side = v.gap * t, up = t > 0 ? 0.1 / t : 0;
    ilW.hidden = !!e || !(t > 0); ilW.classList.toggle('warn', side < 0.05);
    if (!ilW.hidden) ilW.textContent = trf('Jeu sur chaque paroi : {j} mm. Avec cette fraise, 0,1 mm de trop sur une paroi (faux-rond, angle réel de la fraise, fibres relevées) fait remonter le mâle de {u} mm.', { j: F(side), u: F(up) }) + (side < 0.05 ? ' ' + trf('Prévoyez au moins {g} mm de jeu au fond, ou une fraise plus ouverte (30 à 60°).', { g: F(Math.min(v.D * 0.5, 0.1 / t)) }) : ''); } }
document.getElementById('ilShapeB').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b) return; ilShape = b.dataset.v; ilShapeUi(); });
['#ilTool', '#ilD', '#ilGap', '#ilB', '#ilClr', '#ilMargin', '#ilRel'].forEach(id => { const el = document.querySelector(id); if (el) { el.addEventListener('input', ilInfo); el.addEventListener('change', ilInfo); } });
/* charge du vidage des fonds plats par la fraise en V seule (sans fraise de dégagement) : surface, longueur et durée estimées */
function ilLoad(v, ss, margin) { const cg = coneGeom(v.tool); if (!(cg.rho > 0)) return null;
  const sa = l => { let a = 0; for (let i = 0, j = l.length - 1; i < l.length; j = i++) a += (l[j][0] + l[i][0]) * (l[j][1] - l[i][1]); return a / 2; }, la = L => Math.abs(L.reduce((a, l) => a + sa(l), 0));
  const base = baseLoops(ss), bb = bbox(ss), fr = v.shape === 'follow' ? la(offLoops(base, margin)) : (bb.w + 2 * margin) * (bb.h + 2 * margin);
  const aF = la(offLoops(base, -cg.r(v.D))), aM = Math.max(0, fr - la(offLoops(base, cg.r(v.F)))), st = coneFlatStep(cg), ps = +v.tool.pass > 0 ? +v.tool.pass : 1;
  const len = aF / st * depthLevels(v.D, ps).length + aM / st * depthLevels(v.F, ps).length; return { a: aF + aM, st, len, min: len / Math.max(100, +v.tool.feed || 1000) }; }
function ilMake(force) {
  const v = ilVals(), e = ilCheck(v); if (e) return toast(e);
  if (v.rel && v.tp && !S.relief.items.some(i => i.visible && relGrid[i.id] && relFace(i) === (faceOf(ilSel()[0]) === 2 ? 2 : 1))) return toast(tr('Incrustation sur le relief : aucun relief visible sur cette face.'));
  if (!force && v.tp && !v.rel && !(v.clr && v.clrTools.length)) { const ss0 = ilSel(), cg0 = coneGeom(v.tool), m0 = v.margin != null ? v.margin : Math.max(3, 2 * cg0.r(v.Sg) + 1.5), L = ss0.length ? ilLoad(v, ss0, m0) : null;
    if (L && L.min > 45) return notice(trf('Sans fraise de dégagement, la fraise en V doit vider {a} cm² de fonds plats avec un pas de {s} mm : environ {l} m de parcours et {t} d’usinage, et un calcul très long. Activez une fraise de dégagement (par exemple une fraise droite de 6 mm) : elle vide les fonds, la fraise en V ne fait que les parois.', { a: Math.round(L.a / 100), s: fL(L.st, 2), l: Math.round(L.len / 1000), t: fmtTime(L.min) }), [
      { t: tr('Activer le dégagement'), primary: 1, fn: () => { const c = $('#ilClr'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); toast(tr('Choisissez la fraise de dégagement, puis cliquez de nouveau sur « Créer l’incrustation ».')); } },
      ...(L.len < 300000 ? [{ t: tr('Créer quand même'), fn: () => ilMake(true) }] : [])]); }
  try { LS.set('copo.inlay', JSON.stringify({ tool: v.tool.id, D: v.D, gap: v.gap, Sg: v.Sg, name: v.name, clr: v.clr, clrTools: v.clrTools.map(t => t.id), margin: v.margin == null ? '' : v.margin, shape: v.shape, tp: v.tp, rel: v.rel })); } catch { }
  const ss = ilSel(), cg = coneGeom(v.tool), rW = h => cg.r(h), bb = bbox(ss), margin = v.margin != null ? v.margin : Math.max(3, 2 * rW(v.Sg) + 1.5, v.clr && v.clrTools.length ? rW(v.Sg) + rW(v.F) + 1.5 : 0); // avec dégagement : assez de marge pour que la fraise en V ne grave pas le cadre du mâle
  const nf0 = { ...newForm(), type: 'vcarve', dir: 'climb', vstep: 0.1 }, face = faceOf(ss[0]) === 2 ? 2 : 1, out = [];
  const lay = (name, color, vis = true) => { let l = S.layers.find(x => x.name === name); if (l) l.visible = true; if (!l) { l = { id: uid(), name, visible: vis, locked: false, color }; S.layers.push(l); } return l; };
  const lm = lay(tr('mâle'), '#9b3ad1');
  const cx = bb.x0 + bb.w / 2, dx = bb.w + 2 * margin + 10, g = uid(), made = [];
  for (const sh of ss) { const n = mkShape(sh.nodes.map(cloneNode), true, { layer: lm.id, g }); if (!n) continue; transformShape(n, q => [2 * cx - q[0] + dx, q[1]]); made.push(n); }
  const mb = bbox(made), frames = v.shape === 'follow' ? comps(offLoops(baseLoops(made), margin)).map(c => mkShape(dedupe(c.outer, true).map(q => NODE(q[0], q[1])), true, { layer: lm.id })).filter(Boolean) : []; /* support qui suit le motif : contour décalé de c, coins arrondis, sans les trous (l'intérieur d'un O reste usiné) */
  if (!frames.length) frames.push(mkShape(rectNodes(mb.x0 - margin, mb.y0 - margin, mb.x1 + margin, mb.y1 + margin), true, { layer: lm.id })); /* le cadre (limite du mâle) n'est pas groupé avec le motif : on peut le modifier seul */
  // fraise à bout plat ou rond (rho > 0) : femelle et mâle usinés sur la même forme de travail R̃ = fermeture(ouverture(R)), pointes et coins arrondis au même rayon ; le dessin n'est pas modifié
  let femSh = ss, maleSh = made; const rho = cg.rho;
  if (v.tp && rho > 1e-9) { const lk = lay(tr('incrustation (calcul)'), '#999999'), rt = ipCommon(baseLoops(ss), rho), mk = L => L.map(l => mkShape(dedupe(simplifyLoop10(l), true).map(q => NODE(q[0], q[1])), true, { layer: lk.id })).filter(Boolean);
    femSh = mk(rt); maleSh = mk(rt.map(l => l.map(q => [2 * cx - q[0] + dx, q[1]]))); if (!femSh.length || !maleSh.length) { femSh = ss; maleSh = made; } }
  if (v.tp) {
    const pre = v.name ? v.name.replace(/\s+/g, '-') + '_' : '', fL = pre + tpnLayer(ss.map(x => x.id)), mL = pre + lm.name.replace(/\s+/g, '-'), ck = v.clr && v.clrTools.length ? { clrTools: v.clrTools.map(t => t.id), clrTool: v.clrTools[0].id, clrExt: true } : {}; // la fraise en V ne refait pas les fonds vidés par le dégagement
    const fem = { ...(femSh !== ss ? { ownShapes: true } : {}), id: uid(), name: tpAutoName('vcarve', fL, v.tool, face), nameAuto: false, type: 'vcarve', toolId: v.tool.id, shapeIds: femSh.map(x => x.id), p: { ...nf0, depth: v.D, vstart: 0, zrel: 1, ilId: g, ilRole: 'fem', ...ck, ...(v.rel ? { proj: true } : {}) }, visible: true, face };
    const male = { ownShapes: true, id: uid(), name: tpAutoName('vcarve', mL, v.tool, 1), nameAuto: false, type: 'vcarve', toolId: v.tool.id, shapeIds: [...frames.map(f => f.id), ...maleSh.map(x => x.id)], p: { ...nf0, depth: v.F, vstart: 0, vOff: v.S, zrel: 1, ilId: g, ilRole: 'male', ...ck }, visible: true, face: 1 };
    if (v.rel) { male.p = { ...male.p, ilRel: 1, ilD: v.D, ilE: v.Sg, ilJ: v.gap, ilMx: 2 * cx + dx, ilFrames: frames.map(f => f.id), ilStep: 0.6, vOff: 0, clrTools: [], clrTool: '', clrExt: false }; male.name = tpAutoName('vcarve', mL, v.tool, 1); } // sur relief : le mâle se calcule d'après la cavité de la femelle (balayage 3D), sans dégagement
    if (v.clr && v.clrTools.length) { // fonds plats vidés d'abord : la plus grosse fraise, puis chaque suivante en reprise de la précédente
      const lc = lay(tr('dégagement'), '#7a8a99'), n = v.clrTools.length;
      const chain = (L, base, depth, vis, fc, extra = []) => { const sh = [...extra, ...L.map(l => mkShape(dedupe(l, true).map(q => NODE(q[0], q[1])), true, { layer: lc.id })).filter(Boolean)]; if (!sh.length) return []; let prev = null;
        return v.clrTools.map((t, i) => { const tp = { ownShapes: true, id: uid(), name: tpAutoName('clr', base, t, fc), nameAuto: false, type: 'pocket', toolId: t.id, shapeIds: sh.map(x => x.id), p: { ...newForm(), type: 'pocket', depth, vstart: 0, zrel: 1, allow: 0, dir: 'climb', ...(prev ? { rest: true, restFrom: prev.id } : {}) }, visible: vis, face: fc }; prev = tp; return tp; }); };
      const cf = chain(offLoops(baseLoops(femSh), -rW(v.D)), fL, v.D, true, face); if (v.rel) cf.forEach(t => { t.p = { ...t.p, proj: true }; }); // sur relief : la poche suit aussi la surface
      // mâle : le dégagement va jusqu'au cadre (paroi droite) ; la fraise en V ne travaille qu'autour du motif, dans une bande qui finit dans la zone déjà vidée
      // mâle : le dégagement vide tout jusqu'au cadre, à la profondeur F, sauf la paroi du motif (largeur Sg × tan) que fait la fraise en V
      /* le cadre du calque « mâle » est la limite du dégagement : le modifier modifie le parcours ; les îlots (paroi du motif) vont sur le calque « dégagement » */
      const isl = offLoops(baseLoops(maleSh), rW(v.Sg)), fb = baseLoops(frames), inF = isl.every(l => l.every(q => pipSet(q, fb)));
      let mRough = []; if (v.rel) mRough = v.clrTools.slice().sort((a, b) => b.dia - a.dia).map(t0 => ({ id: uid(), name: tpAutoName('clr', mL, t0, 1), nameAuto: false, type: 'pocket', toolId: t0.id, shapeIds: male.shapeIds.slice(), p: { ...newForm(), type: 'pocket', depth: v.F, vstart: 0, zrel: 1, allow: 0, dir: 'climb', ilId: g, ilRole: 'maleRough', ilRel: 1, ilD: v.D, ilE: v.Sg, ilJ: v.gap, ilMx: male.p.ilMx, ilFrames: male.p.ilFrames, ilAllow: 0.3 }, visible: true, face: 1 })); /* 1.573 : un dégagement du mâle par fraise, de la plus grosse à la plus petite */ // mâle sur relief : dégagement par la plus grosse fraise, en balayage par paliers
      const cm = v.rel ? [] : inF ? chain(isl, mL, v.F, true, 1, frames) : chain(loopsOf(cUnion([...baseLoops(frames), ...isl].map(toCP))), mL, v.F, true, 1);
      if (cm.length) { male.shapeIds = maleSh.map(x => x.id); male.p = { ...male.p, vChamfer: true }; }
      out.push(...cf, fem, ...cm, ...mRough, male);
      if (!cf.length && !cm.length && !mRough.length) toast(tr('Pas de fond plat assez large pour la fraise de dégagement : seule la fraise en V travaille.'));
    } else out.push(fem, male);
    S.tps.push(...out); out.forEach(t => { t.stale = true; }); // calcul en tâche de fond (barre de progression, « Abandonner ») ; les reprises trouvent leur parcours de départ dans la liste, calculée dans l'ordre
  }
  S.sel.clear(); made.forEach(m => S.sel.add(m.id)); frames.forEach(f => S.sel.add(f.id));
  gadSec(null); commit(); gcDirty = true; renderLayers(); renderTpList(); renderSel(); draw();
  if (out.length) tpRunAsync(out); toast(tr(v.tp ? 'Incrustation créée : calques et parcours femelle et mâle, tous visibles.' : 'Incrustation créée : pièce mâle dessinée, sans parcours.') + (mb.x1 + margin > S.stock.w ? ' ' + tr('La pièce mâle dépasse du brut : déplacez-la si besoin.') : ''));
}
// ---------- inlay en poche (fraise droite) ----------
// contour commun : ouverture puis fermeture par le rayon de la fraise -> tous les angles ont au moins ce rayon,
// la poche (femelle) et la pièce rapportée (mâle) s'usinent alors exactement sur le même tracé
function ipCommon(base, r) { if (!base.length || !(r > 0)) return base; const o = offLoops(offLoops(base, -r), r); return offLoops(offLoops(o, r), -r); }
const ipArea = L => L.reduce((a, l) => a + area(l), 0);
const IP_FIG = { plug: '<svg class="ipfig" viewBox="0 0 132 80" aria-hidden="true" font-family="sans-serif" font-size="15" font-weight="600"><g transform="translate(0 8)"><path d="M24 44H44V58H88V44H108V70H24Z" fill="#bdb9ae" stroke="#1a1a1a" stroke-width="1.2" stroke-linejoin="round"/><path d="M26 14H106V26H88V58H44V26H26Z" fill="#c46a2b" stroke="#1a1a1a" stroke-width="1.2" stroke-linejoin="round"/><path d="M26 4L26 10" stroke="#262626" stroke-width="3.5"/><path d="M44 4L44 22" stroke="#262626" stroke-width="3.5"/><path d="M26 7L44 7" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M26 3.5L26 10.5" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M44 3.5L44 10.5" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M10 44L20 44" stroke="#262626" stroke-width="3.5"/><path d="M10 58L40 58" stroke="#262626" stroke-width="3.5"/><path d="M14 44L14 58" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M10.5 44L17.5 44" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M10.5 58L17.5 58" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M110 26L124 26" stroke="#262626" stroke-width="3.5"/><path d="M92 58L124 58" stroke="#262626" stroke-width="3.5"/><path d="M120 26L120 58" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M116.5 26L123.5 26" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M116.5 58L123.5 58" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M26 4L26 10" stroke="#8fb2ff" stroke-width="1.3"/><path d="M44 4L44 22" stroke="#8fb2ff" stroke-width="1.3"/><path d="M26 7L44 7" stroke="#8fb2ff" stroke-width="1.6"/><path d="M26 3.5L26 10.5" stroke="#8fb2ff" stroke-width="1.6"/><path d="M44 3.5L44 10.5" stroke="#8fb2ff" stroke-width="1.6"/><text x="35" y="1" text-anchor="middle" fill="#ffffff" stroke="#262626" stroke-width="3" paint-order="stroke">c</text><path d="M10 44L20 44" stroke="#8fb2ff" stroke-width="1.3"/><path d="M10 58L40 58" stroke="#8fb2ff" stroke-width="1.3"/><path d="M14 44L14 58" stroke="#8fb2ff" stroke-width="1.6"/><path d="M10.5 44L17.5 44" stroke="#8fb2ff" stroke-width="1.6"/><path d="M10.5 58L17.5 58" stroke="#8fb2ff" stroke-width="1.6"/><text x="5" y="56" text-anchor="middle" fill="#ffffff" stroke="#262626" stroke-width="3" paint-order="stroke">a</text><path d="M110 26L124 26" stroke="#8fb2ff" stroke-width="1.3"/><path d="M92 58L124 58" stroke="#8fb2ff" stroke-width="1.3"/><path d="M120 26L120 58" stroke="#8fb2ff" stroke-width="1.6"/><path d="M116.5 26L123.5 26" stroke="#8fb2ff" stroke-width="1.6"/><path d="M116.5 58L123.5 58" stroke="#8fb2ff" stroke-width="1.6"/><text x="128" y="46" text-anchor="middle" fill="#ffffff" stroke="#262626" stroke-width="3" paint-order="stroke">b</text></g></svg>', cut: '<svg class="ipfig" viewBox="0 0 132 62" aria-hidden="true" font-family="sans-serif" font-size="15" font-weight="600"><g transform="translate(0 0)"><path d="M26 30H46V46H86V30H106V58H26Z" fill="#bdb9ae" stroke="#1a1a1a" stroke-width="1.2" stroke-linejoin="round"/><path d="M46 14H86V46H46Z" fill="#c46a2b" stroke="#1a1a1a" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 30L22 30" stroke="#262626" stroke-width="3.5"/><path d="M12 46L42 46" stroke="#262626" stroke-width="3.5"/><path d="M16 30L16 46" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M12.5 30L19.5 30" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M12.5 46L19.5 46" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M90 14L122 14" stroke="#262626" stroke-width="3.5"/><path d="M90 46L122 46" stroke="#262626" stroke-width="3.5"/><path d="M118 14L118 46" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M114.5 14L121.5 14" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M114.5 46L121.5 46" stroke="#262626" stroke-width="3.8000000000000003"/><path d="M12 30L22 30" stroke="#8fb2ff" stroke-width="1.3"/><path d="M12 46L42 46" stroke="#8fb2ff" stroke-width="1.3"/><path d="M16 30L16 46" stroke="#8fb2ff" stroke-width="1.6"/><path d="M12.5 30L19.5 30" stroke="#8fb2ff" stroke-width="1.6"/><path d="M12.5 46L19.5 46" stroke="#8fb2ff" stroke-width="1.6"/><text x="6" y="43" text-anchor="middle" fill="#ffffff" stroke="#262626" stroke-width="3" paint-order="stroke">a</text><path d="M90 14L122 14" stroke="#8fb2ff" stroke-width="1.3"/><path d="M90 46L122 46" stroke="#8fb2ff" stroke-width="1.3"/><path d="M118 14L118 46" stroke="#8fb2ff" stroke-width="1.6"/><path d="M114.5 14L121.5 14" stroke="#8fb2ff" stroke-width="1.6"/><path d="M114.5 46L121.5 46" stroke="#8fb2ff" stroke-width="1.6"/><text x="127" y="34" text-anchor="middle" fill="#ffffff" stroke="#262626" stroke-width="3" paint-order="stroke">b</text></g></svg>' };
function ipTools(pick) { const ft = S.tools.filter(t => t.type === 'flat'), sel = $('#ipTool'); sel.innerHTML = ''; if (!ft.length) { const o = document.createElement('option'); o.value = ''; o.textContent = tr('Aucune : choisissez dans la bibliothèque'); sel.appendChild(o); } for (const t of ft) { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; sel.appendChild(o); } if (pick && ft.some(t => t.id === pick)) sel.value = pick; }
$('#ipSup').addEventListener('change', () => { $('#ipKind').value = $('#ipSup').checked ? 'plug' : 'cut'; ipInfo(); });
function gadSec(k) { if (k) { setTab('dessin'); if (S.ui.tool !== 'select') setTool('select'); } S.ui.dsec = k; dRefresh(); draw(); }
function ipOpen() {
  const ss = ilSel(); if (!ss.length) return toast(tr('Sélectionnez d’abord le motif à incruster (formes fermées).'));
  let o = { D: 3, gap: 0.1, kind: 'plug', c: '', tp: true }; try { const q = JSON.parse(LS.get('copo.inlayPocket') || '{}'); o = { ...o, ...q }; if (o.b == null) o.b = o.kind === 'cut' ? (o.th || o.D + 0.5) : o.D + (o.over || 1.5); } catch { o.b = 4.5; }
  ipTools(o.tool); $('#ipTp').checked = o.tp !== false; $('#ipSup').checked = o.kind !== 'cut'; $('#ipRough').checked = !!o.rough; $('#ipRoughBtn').dataset.id = o.roughTool || '';
  $('#ipD').value = o.D; $('#ipGap').value = o.gap; $('#ipKind').value = o.kind; $('#ipB').value = o.b; $('#ipC').value = o.c === '' || o.c == null ? '' : o.c; $('#ipCut').value = o.cut === '' || o.cut == null ? '' : o.cut;
  $('#ipSel').textContent = trf('{n} vecteur(s) sélectionné(s) comme motif.', { n: ss.length });
  gadSec('ip'); requestAnimationFrame(ipInfo);
}
function ipVals() { const D = +$('#ipD').value, b = +$('#ipB').value, cv = $('#ipC').value, kv = $('#ipCut').value; return { tool: S.tools.find(t => t.id === $('#ipTool').value), D, b, gap: Math.max(0, +$('#ipGap').value || 0), kind: $('#ipKind').value, over: b - D, th: b, c: cv === '' ? null : Math.max(0, +cv || 0), cut: kv === '' ? b : Math.max(0.1, +kv || b), cutSet: kv !== '', rough: $('#ipRough').checked, roughTool: S.tools.find(t => t.id === $('#ipRoughBtn').dataset.id && t.type === 'flat') }; }
function ipCheck(v) {
  if (!v.tool) return tr('Choisissez une fraise droite.'); if (!(v.D > 0)) return tr('Indiquez la profondeur de la poche.');
  if (v.kind === 'plug' && !(v.over > 0)) return tr('La hauteur du mâle sous le support (b) doit dépasser la profondeur de poche (a).');
  if (v.kind === 'cut' && !(v.th > 0)) return tr('Indiquez l’épaisseur de la pièce mâle (b).');
  if (v.kind === 'plug' && v.c != null && v.c < v.tool.dia + 0.2) return trf('Le débord du support (c) doit être plus grand que le diamètre de la fraise ({d} mm).', { d: fr(v.tool.dia, 2) });
  if (v.rough && !v.roughTool) return tr('Choisissez la fraise d’ébauche (bouton Changer…).');
  if (v.rough && v.roughTool.dia <= v.tool.dia + 1e-6) return tr('La fraise d’ébauche doit être plus grosse que la fraise droite principale.');
  const fl = +v.tool.flen || 0, need = v.kind === 'plug' ? v.D + v.over : v.cut; if (fl > 0 && Math.max(v.D, need) > fl + 1e-6) return trf('Trop profond pour cette fraise (longueur utile {f} mm).', { f: fr(fl, 1) });
  return '';
}
// largeur utile de la poche : rayon du plus grand cercle inscrit (recherche par décalages)
function ipInRadius(C) { let lo = 0, hi = 0; for (const l of C) for (const q of l) hi = Math.max(hi, Math.abs(q[0] - l[0][0]), Math.abs(q[1] - l[0][1])); hi = hi / 2 + 1; for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (offLoops(C, -m).length) lo = m; else hi = m; } return lo; }
function ipRoughAdvice(v, G) {
  const d1 = v.tool.dia, R = ipInRadius(G.C), W = 2 * R, F = x => LANG === 'fr' ? fr(x, 1) : x.toFixed(1), depth = v.kind === 'plug' ? Math.max(v.D, v.D + v.over) : v.D;
  if (W < 3 * d1) return { txt: trf('Dégrossissage peu utile : la poche est étroite (jusqu’à {w} mm de large), la fraise de {d} mm suffit.', { w: F(W), d: F(d1) }), R };
  const cap = Math.min(1.6 * R, Math.max(6, 4 * d1)), fit = t => t.type === 'flat' && t.dia >= 1.5 * d1 - 1e-6 && t.dia <= cap + 1e-6 && !(+t.flen > 0 && +t.flen < depth);
  let c = S.tools.filter(fit).sort((a, b) => b.dia - a.dia)[0], lib = null;
  if (!c && typeof LIB !== 'undefined' && LIB.tools) { const L = LIB.tools.filter(t => t.type === 'flat').map(t => ({ t, v: libProjVals(t, projMat()) })).filter(o => fit({ type: 'flat', dia: +o.v.dia, flen: o.v.flen })).sort((a, b) => b.v.dia - a.v.dia)[0]; if (L) { lib = L.t; c = { name: L.v.name || L.t.name, dia: +L.v.dia }; } }
  if (c) return { best: lib ? null : c, lib, R, txt: trf('Dégrossissage conseillé : la poche fait jusqu’à {w} mm de large. Avec « {n} », environ {k} fois moins de trajet ; la fraise de {d} mm ne reprend ensuite que les angles et les passages étroits.', { w: F(W), n: c.name, k: F(c.dia / d1), d: F(d1) }) };
  return { R, txt: trf('Dégrossissage conseillé : la poche fait jusqu’à {w} mm de large. Une fraise droite de {a} à {b} mm conviendrait : choisissez-la dans la bibliothèque (bouton Changer…).', { w: F(W), a: F(2 * d1), b: F(cap) }) };
}
function ipGeom(v) { const base = baseLoops(ilSel()), r = v.tool.dia / 2, C = ipCommon(base, r), M = v.gap > 0 ? offLoops(C, -v.gap) : C; return { base, C, M, r }; }
function ipInfo() { pickSync();
  const v = ipVals(); $('#ipSup').checked = v.kind === 'plug'; $('#ipCRow').hidden = v.kind !== 'plug'; $('#ipCutRow').hidden = v.kind !== 'cut'; $('#ipBL').textContent = tr(v.kind === 'plug' ? 'Hauteur du mâle sous le support (b) (mm)' : 'Épaisseur de la pièce mâle (b) (mm)'); { const f = $('#ipFig'); if (f.dataset.k !== v.kind) { f.innerHTML = IP_FIG[v.kind]; f.dataset.k = v.kind; } }
  $('#ipHelp').textContent = tr(v.kind === 'plug' ? 'Pièce mâle sur support : le motif est usiné en miroir, en relief, sur un support épais (pièce placée à droite, sur un calque à part). Collez-la retournée dans la poche, puis sciez ou rabotez le support le long du trait rouge.' : 'Pièce mâle sans support : le motif est découpé dans une planchette, avec des ponts d’attache (pièce placée à droite, sur un calque à part). Cassez les ponts, poncez, puis collez la pièce dans la poche.');
  $('#ipSel').textContent = trf('{n} vecteur(s) sélectionné(s) comme motif.', { n: ilSel().length }); if (!ilSel().length) { $('#ipInfo').textContent = tr('Sélectionnez dans la vue 2D le motif à incruster (formes fermées).'); return; }
  { const rt = v.roughTool; $('#ipRoughRow').hidden = !v.rough; $('#ipRoughName').textContent = rt ? rt.name : tr('Choisir une fraise…'); }
  if (v.tool) { const G0 = ipGeom(v), A = G0.C.length ? ipRoughAdvice(v, G0) : null; if (A && v.rough && !v.roughTool && (A.best || A.lib)) { const t = A.best || libToProject(A.lib, projMat()); $('#ipRoughBtn').dataset.id = t.id; v.roughTool = t; $('#ipRoughName').textContent = t.name; }
    $('#ipRoughHint').textContent = A ? A.txt + (v.rough && v.roughTool && v.roughTool.dia > 2 * A.R ? ' ' + tr('Attention : la fraise d’ébauche est plus large que la poche, elle n’usinera presque rien.') : '') : ''; } else $('#ipRoughHint').textContent = '';
  const e = ipCheck(v), info = $('#ipInfo'); if (e) { info.textContent = e; return; }
  const G = ipGeom(v), a0 = Math.abs(ipArea(G.base)), a1 = Math.abs(ipArea(G.C)), cv2 = $('#ipCv');
  // aperçu : motif d'origine en pointillés rouges, contour commun rempli
  const all = G.base.flat(); if (all.length) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of all) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const W = Math.max(160, cv2.parentElement.clientWidth || 300), pad = 8, k = Math.min((W - 2 * pad) / Math.max(1e-6, x1 - x0), 150 / Math.max(1e-6, y1 - y0)), H = Math.round((y1 - y0) * k + 2 * pad);
    cv2.width = W * devicePixelRatio; cv2.height = H * devicePixelRatio; cv2.style.height = H + 'px'; const c = cv2.getContext('2d'); c.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); c.clearRect(0, 0, W, H);
    const X = x => pad + (x - x0) * k + (W - 2 * pad - (x1 - x0) * k) / 2, Y = y => H - pad - (y - y0) * k, path = L => { c.beginPath(); for (const l of L) l.forEach((q, i) => i ? c.lineTo(X(q[0]), Y(q[1])) : c.moveTo(X(q[0]), Y(q[1]))); };
    path(G.C); c.closePath(); c.fillStyle = tok('--pv-inc-fill'); c.fill('evenodd'); c.strokeStyle = tok('--pv-inc-edge'); c.lineWidth = 1.5; c.stroke();
    c.setLineDash([4, 3]); c.strokeStyle = tok('--pv-inc-base'); c.lineWidth = 1; path(G.base); c.stroke(); c.setLineDash([]); }
  const F = x => LANG === 'fr' ? fr(x, 2) : x.toFixed(2), lost = a0 > 0 ? Math.abs(a0 - a1) / a0 * 100 : 0, gone = G.base.filter(l => area(l) > 0).length - G.C.filter(l => area(l) > 0).length;
  info.textContent = trf('Rayon de la fraise {r} mm : tous les angles sont arrondis à au moins {r} mm (en bleu ; en pointillés rouges, le dessin d’origine). Surface modifiée : {p} %.', { r: F(G.r), p: lost < 0.05 ? '0' : (LANG === 'fr' ? fr(lost, 1) : lost.toFixed(1)) })
    + (gone > 0 ? ' ' + trf('Attention : {n} partie(s) plus fine(s) que la fraise disparaissent.', { n: gone }) : '')
    + ' ' + (v.kind === 'plug' ? trf('Bouchon en relief de {h} mm.', { h: F(v.D + v.over) }) : trf('Pièce mâle découpée dans une planchette d’épaisseur b = {b} mm, à {h} mm de profondeur, avec des ponts.', { b: F(v.th), h: F(v.cut) }) + (v.cut < v.th - 1e-9 ? ' ' + tr('La découpe ne traverse pas la planchette : il faudra finir à la main.') : v.cut <= v.th + 1e-9 ? ' ' + tr('Pour traverser franchement, mettez un peu plus que b (par exemple b + 0,2 mm) si votre martyr le permet.') : '') + (v.th < v.D - 1e-9 ? ' ' + trf('Attention : b est plus petit que a, la pièce restera {d} mm sous la surface.', { d: F(v.D - v.th) }) : v.th > v.D + 1e-9 ? ' ' + trf('Elle dépassera de {d} mm : à poncer après collage.', { d: F(v.th - v.D) }) : ''));
}
['#ipTool', '#ipD', '#ipGap', '#ipKind', '#ipB', '#ipC', '#ipCut', '#ipRough'].forEach(id => { const el = document.querySelector(id); if (el) { el.addEventListener('input', ipInfo); el.addEventListener('change', ipInfo); } });
function ipMake() {
  const v = ipVals(), e = ipCheck(v); if (e) return toast(e);
  const wantTp = $('#ipTp').checked; try { LS.set('copo.inlayPocket', JSON.stringify({ tool: v.tool.id, D: v.D, gap: v.gap, kind: v.kind, b: v.b, c: v.c == null ? '' : v.c, cut: v.cutSet ? v.cut : '', rough: v.rough, roughTool: v.roughTool ? v.roughTool.id : '', tp: wantTp })); } catch { }
  const ss = ilSel(), G = ipGeom(v); if (!G.C.length) return toast(tr('Le motif est plus fin que la fraise : rien à usiner. Choisissez une fraise plus petite.'));
  const lay = (name, color) => { let l = S.layers.find(x => x.name === name); if (!l) { l = { id: uid(), name, visible: true, locked: false, color }; S.layers.push(l); } return l; };
  const lf = lay(tr('Incrustation en poche · femelle'), '#d18a3a'), lm = lay(tr('Incrustation en poche · mâle'), '#9b3ad1'), face = faceOf(ss[0]) === 2 ? 2 : 1;
  const toShapes = (L, layer, g, f) => L.map(l => { const n = mkShape(dedupe(l, true).map(q => { const p = f ? f(q) : q; return NODE(p[0], p[1]); }), true, { layer: layer.id, g }); return n; }).filter(Boolean);
  // femelle : poche sur le contour commun
  const fem = toShapes(G.C, lf, G.C.length > 1 ? uid() : null), nf = newForm();
  const tf = { ownShapes: true, id: uid(), name: tr('Incrustation en poche · femelle'), type: 'pocket', toolId: v.tool.id, shapeIds: fem.map(x => x.id), p: { ...nf, type: 'pocket', depth: v.D, vstart: 0, zrel: 1, allow: 0, dir: 'climb' }, visible: true, face };
  // mâle, placé à droite du motif
  const bb = bbox(ss), margin = v.c != null && v.kind === 'plug' ? v.c : Math.max(3, v.tool.dia * 1.6 + 1), cx = bb.x0 + bb.w / 2, dx = bb.w + 2 * margin + 10, g = uid();
  let tm, made;
  if (v.kind === 'plug') {
    made = toShapes(G.M, lm, g, q => [2 * cx - q[0] + dx, q[1]]); // miroir : la planche est retournée pour le collage
    const mb = bbox(made), frame = mkShape(rectNodes(mb.x0 - margin, mb.y0 - margin, mb.x1 + margin, mb.y1 + margin), true, { layer: lm.id, g }); made.push(frame);
    tm = { ownShapes: true, id: uid(), name: tr('Incrustation en poche · mâle (bouchon à araser)'), type: 'pocket', toolId: v.tool.id, shapeIds: made.map(x => x.id), p: { ...nf, type: 'pocket', depth: v.D + v.over, vstart: 0, zrel: 1, allow: 0, dir: 'climb' }, visible: true, face: 1 };
  } else {
    made = toShapes(G.M, lm, g, q => [q[0] + dx, q[1]]);
    tm = { ownShapes: true, id: uid(), name: tr('Incrustation en poche · mâle (pièce découpée)'), type: 'profile', toolId: v.tool.id, shapeIds: made.map(x => x.id), p: { ...nf, type: 'profile', side: 'out', depth: v.cut, vstart: 0, zrel: 1, allow: 0, tabs: true, tabMode: 'auto', tabN: 3, tabL: 6, tabH: Math.min(1.5, v.th / 2) }, visible: true, face: 1 };
  }
  const list = [], rt = v.rough && v.roughTool;
  const rough = (t, name) => { const r = { ...t, id: uid(), name, toolId: rt.id, p: { ...t.p } }; t.p = { ...t.p, rest: true, restTool: rt.id, restDia: rt.dia, restFrom: r.id }; return r; };
  if (rt) { list.push(rough(tf, tr('Incrustation en poche · femelle, ébauche'))); tf.name = tr('Incrustation en poche · femelle, finition'); } list.push(tf);
  if (rt && tm.type === 'pocket') { list.push(rough(tm, tr('Incrustation en poche · mâle, ébauche'))); tm.name = tr('Incrustation en poche · mâle, finition'); } list.push(tm);
  if (wantTp) { list.forEach(computeTP); S.tps.push(...list); } S.sel = new Set(made.map(x => x.id));
  gadSec(null); commit(); gcDirty = true; renderLayers(); renderTpList(); renderSel(); draw();
  const mb = bbox(made), err = wantTp && (list.find(t => t.err) || {}).err;
  toast(err ? err : tr(wantTp ? 'Incrustation créée : poche femelle et pièce rapportée (calque à part), les deux parcours sont visibles.' : 'Incrustation créée : contours de la poche et de la pièce rapportée, sans parcours (calques « Incrustation en poche »).') + (mb.x1 > S.stock.w ? ' ' + tr('La pièce rapportée dépasse du brut : déplacez-la si besoin.') : ''));
}
// ---------- signaler un bug ----------
const COPO_VERSION = '1.762', BUG_REPO = 'https://github.com/gbulleryahen-hash/copo';
const ERRLOG = [];
window.addEventListener('error', e => { ERRLOG.push((e.message || 'Erreur') + (e.filename ? ' @ ' + e.filename.split('/').pop() + ':' + e.lineno : '')); if (ERRLOG.length > 5) ERRLOG.shift(); });
window.addEventListener('unhandledrejection', e => { ERRLOG.push('Promise : ' + ((e.reason && e.reason.message) || e.reason)); if (ERRLOG.length > 5) ERRLOG.shift(); });
let bugPng = null;
function bugEnv() {
  const ua = navigator.userAgent, br = (ua.match(/(Edg|OPR|Firefox|Chrome|Version)\/([\d.]+)/g) || []).pop() || ua, os = /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : '?';
  const st = S.stock, tps = S.tps.map(t => '  - ' + (TYPE_LBL[t.type] || t.type) + ' F' + (t.face || 1) + ' · ' + ((S.tools.find(x => x.id === t.toolId) || {}).name || '?') + (t.err ? ' · ERREUR : ' + t.err : '') + ((t.warns || []).length ? ' · ' + t.warns.length + ' avertissement(s)' : ''));
  return ['COPO ' + COPO_VERSION + ' · ' + (location.protocol === 'file:' ? 'hors ligne (fichier local)' : location.host),
    'Navigateur : ' + br.replace('Version/', 'Safari/').replace('/', ' ') + ' · ' + os + ' · écran ' + innerWidth + '×' + innerHeight + ' · WebGL ' + (window.WebGLRenderingContext ? 'oui' : 'non'),
    'Langue : ' + LANG + ' · unités : ' + UNIT.len + ', ' + UNIT.feed + ' · post-processeur : ' + S.machine.post,
    'Bibliothèques : Clipper ' + (window.ClipperLib ? 'oui' : 'NON') + ', opentype ' + (window.opentype ? 'oui' : 'NON') + ', d3-delaunay ' + (window.d3 && d3.Delaunay ? 'oui' : 'NON'),
    'Brut : ' + st.w + ' × ' + st.h + ' × ' + st.t + ' mm · origine ' + st.originXY + '/' + st.originZ + (st.flip ? ' · double face (' + st.flip + ')' : ''),
    'Vecteurs : ' + S.shapes.length + ' · calques : ' + S.layers.length + ' · parcours : ' + S.tps.length].concat(tps, ERRLOG.length ? ['Erreurs récentes :'].concat(ERRLOG.map(e => '  - ' + e)) : []).join('\n');
}
{ const v = document.getElementById('aboutVer'); if (v) v.textContent = COPO_VERSION; }
let bugMode = 'bug';
function bugOpen(mode) {
  bugMode = mode === 'idea' ? 'idea' : 'bug'; const idea = bugMode === 'idea';
  $('#bugT').textContent = tr(idea ? 'Proposer une amélioration' : 'Signaler un bug');
  $('#bugSub').textContent = tr(idea ? 'La proposition s’ouvre sur GitHub, prête à être envoyée (compte GitHub gratuit nécessaire).' : 'Le rapport s\'ouvre sur GitHub, prêt à être envoyé (compte GitHub gratuit nécessaire).');
  $('#bugWhatL').textContent = tr(idea ? 'Votre proposition' : 'Que s\'est-il passé ?'); $('#bugStepsL').textContent = tr(idea ? 'À quoi cela servirait (exemple, logiciel qui le fait déjà…)' : 'Étapes pour le reproduire');
  $('#bugWhat').placeholder = tr(idea ? 'Décrivez la fonction ou l’amélioration souhaitée.' : 'Décrivez le problème.'); $('#bugSteps').placeholder = idea ? '' : '1. …\n2. …\n3. …';
  $('#bugTitle').placeholder = tr(idea ? 'Ex. : pouvoir coter un angle' : 'Ex. : le congé échoue entre un arc et une droite');
  $('#bugExpRow').hidden = idea; $('#bugShot').checked = !idea; $('[data-act="bugSend"]').textContent = tr(idea ? 'Ouvrir la proposition sur GitHub' : 'Ouvrir le rapport sur GitHub');
  try { draw(); bugPng = cv.toDataURL('image/png'); } catch { bugPng = null; }
  $('#bugImg').hidden = !bugPng; if (bugPng) $('#bugImg').src = bugPng; $('#bugShot').disabled = !bugPng; if (!bugPng) $('#bugShot').checked = false;
  $('#bugInfo').textContent = bugEnv(); $('#bug').hidden = false; setTimeout(() => $('#bugTitle').focus(), 30);
}
async function bugSend() {
  const T = x => tr(x), title = $('#bugTitle').value.trim(), what = $('#bugWhat').value.trim(), steps = $('#bugSteps').value.trim(), exp = $('#bugExp').value.trim();
  if (!title && !what) { toast('Donnez au moins un titre ou une description.'); $('#bugTitle').focus(); return; }
  let shotNote = '';
  if ($('#bugShot').checked && bugPng) {
    const blob = await (await fetch(bugPng)).blob(); let ok = false;
    try { if (navigator.clipboard && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); ok = true; } } catch { }
    if (!ok && !window.claude) { const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'capture-copo.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
    shotNote = ok ? T('_(La capture est dans le presse-papiers : cliquez ici puis Ctrl+V pour la coller.)_') : T('_(Glissez ici le fichier « capture-copo.png » qui vient d\'être téléchargé.)_');
  }
  let projNote = '';
  if ($('#bugProj').checked) { const o = JSON.parse(snapState()); await saveFile('projet-bug-copo.copo', JSON.stringify(o), T('Projet COPO')); projNote = T('_(Glissez ici le fichier « projet-bug-copo.copo » qui vient d\'être téléchargé.)_'); }
  const sec = (h, v) => '### ' + T(h) + '\n' + (v || '_' + T('(non renseigné)') + '_') + '\n\n';
  const idea = bugMode === 'idea'; let body = idea ? sec('Proposition', what) + sec('À quoi cela servirait', steps) : sec('Que s\'est-il passé ?', what) + sec('Étapes pour le reproduire', steps) + sec('Résultat attendu', exp);
  if (shotNote) body += '### ' + T('Capture') + '\n' + shotNote + '\n\n';
  if (projNote) body += '### ' + T('Projet') + '\n' + projNote + '\n\n';
  let env = bugEnv(); const mk = e => body + '### ' + T('Informations techniques') + '\n```\n' + e + '\n```\n';
  let full = mk(env); while (encodeURIComponent(full).length > 6500 && env.length > 200) { env = env.slice(0, Math.floor(env.length * 0.8)) + '\n…'; full = mk(env); }
  const url = BUG_REPO + '/issues/new?labels=' + (idea ? 'enhancement' : 'bug') + '&title=' + encodeURIComponent((idea ? '[' + tr('Proposition') + '] ' : '') + (title || what.slice(0, 80))) + '&body=' + encodeURIComponent(full);
  const w = window.open(url, '_blank', 'noopener'); if (!w && window.claude) showText(T('Signaler un bug'), url, T('Ouvrez ce lien dans votre navigateur.'));
  $('#bug').hidden = true; toast(T(idea ? 'Proposition ouverte sur GitHub : vérifiez-la puis cliquez sur « Create »/« Submit new issue ».' : 'Rapport ouvert sur GitHub : vérifiez-le puis cliquez sur « Create »/« Submit new issue ».'));
}
// enregistrement du projet : après le premier « Enregistrer », le même fichier est réécrit sans redemander le dossier (Chrome, Edge, Brave, Vivaldi)
var projHandle = null;
function projKeep(h) { projHandle = h; if (h && h.name) setCurFile(h.name); try { idbPutImg(WKY('proj_handle'), h || null).catch(() => { }); } catch { } } // mémorisé : Ctrl+S réécrit le même fichier même après avoir rechargé COPO
(async () => { try { const db = await idb(); const r = await new Promise((res, rej) => { const q = db.transaction('images').objectStore('images').get(WIN_LEGACY ? 'proj_handle' : WKY('proj_handle')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); if (r && r.src && r.src.kind === 'file' && !projHandle) projHandle = r.src; } catch { } })();
const COPO_TYPES = [{ description: 'Projet COPO', accept: { 'application/x-copo': ['.copo'] } }], TPL_TYPE = { description: 'Modèle COPO', accept: { 'application/x-copo-template': ['.copotpl'] } };
/* parcours calculés enregistrés dans le fichier (comme Vectric) : à l'ouverture, un parcours dont le dessin, l'outil, le brut et la machine n'ont pas changé est repris tel quel, sans recalcul */
/* parcours dans le fichier, en binaire compact : par colonne (x, y, z…), écarts successifs en entiers (0,1 µm), codés en octets variables puis en base64 (3 à 4 fois plus petit que du texte) */
const MV_Q = { x: 1e4, y: 1e4, z: 1e4, i: 1e4, j: 1e4, a: 1e4, b: 1e4, c: 1e4, f: 1e3, r: 1e4 };
const b64of = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const u8of = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const mvPack = M => { if (!Array.isArray(M) || !M.length || typeof M[0] !== 'object') return M; const K = []; for (const m of M) for (const k in m) if (!K.includes(k)) K.push(k); const out = { _mvb: 1, n: M.length, k: K, q: [], c: [], z: [], raw: {} };
  for (const k of K) { const col = M.map(m => m[k]); if (col.some(v => v !== undefined && v !== null && typeof v !== 'number')) { out.q.push(0); out.c.push(''); out.z.push(''); out.raw[k] = col; continue; }
    const q = MV_Q[k] || 1, buf = []; let prev = 0; const nul = new Uint8Array((M.length + 7) >> 3); let anyNul = false;
    for (let i = 0; i < col.length; i++) { const v = col[i]; let t = 0; if (v === undefined || v === null || !isFinite(v)) { nul[i >> 3] |= 1 << (i & 7); anyNul = true; } else { const iv = Math.round(v * q); t = iv - prev; prev = iv; }
      let zz = t >= 0 ? t * 2 : -t * 2 - 1; while (zz >= 128) { buf.push((zz % 128) | 128); zz = Math.floor(zz / 128); } buf.push(zz); }
    out.q.push(q); out.c.push(b64of(Uint8Array.from(buf))); out.z.push(anyNul ? b64of(nul) : ''); }
  return out; };
const mvUnpack = P => { if (!P) return P;
  if (P._mv) return P.v.map(a => { const m = {}; P.k.forEach((k, i) => { if (a[i] !== null) m[k] = a[i]; }); return m; });
  if (!P._mvb) return P; const M = Array.from({ length: P.n }, () => ({}));
  P.k.forEach((k, ki) => { if (P.raw && P.raw[k]) { P.raw[k].forEach((v, i) => { if (v !== undefined && v !== null) M[i][k] = v; }); return; }
    const q = P.q[ki], u = u8of(P.c[ki]), nul = P.z[ki] ? u8of(P.z[ki]) : null; let p = 0, prev = 0;
    for (let i = 0; i < P.n; i++) { let zz = 0, mul = 1, b; do { b = u[p++]; zz += (b & 127) * mul; mul *= 128; } while (b & 128); const t = zz % 2 ? -(zz + 1) / 2 : zz / 2; if (nul && (nul[i >> 3] >> (i & 7)) & 1) continue; prev += t; M[i][k] = prev / q; } });
  return M; };
function tpPackAll() { const out = {}; for (const tp of S.tps) { if (!tp.moves || tp.err || !tp._sig || tp.stale || tp._sig !== tpSig(tp)) continue; const r = {}, B = tp._rb ? tpRepBase(tp) : null; for (const k of TPC_K) { const v = B && k in B ? B[k] : tp[k]; if (v !== undefined) r[k] = k === 'moves' || k === 'dmoves' ? mvPack(v) : v; } /* 1.750 : mouvements de base, sans la répétition */ out[tp.id] = { sig: tp._sig, r }; } return Object.keys(out).length ? out : null; }
// parcours calculés gardés aussi par le navigateur avec le projet en cours (repris au prochain démarrage sans recalcul) ; écrits seulement s'ils ont changé
function tpIdbSave() { if (tpBoot || TP_BUSY) return; const key = S.tps.map(t => t.id + ':' + (t.moves ? t.moves.length : 0) + ':' + (t._sig ? t._sig.length : 0) + ':' + (t.stale ? 1 : 0)).join('|'); if (key === tpIdbKey) return; tpIdbKey = key; clearTimeout(tpIdbSave.t); tpIdbSave.t = setTimeout(async () => { try { const d = tpPackAll() || {}; const db = await idb(); const tx = db.transaction('images', 'readwrite'); tx.objectStore('images').put({ id: WKY('tp_data'), src: d, key }); } catch { } }, 1500); }
function tpUnpackAll(D) { if (!D) return; for (const [id, e] of Object.entries(D)) { if (!e || !e.r || !e.sig) continue; const r = {}; for (const k of TPC_K) r[k] = k === 'moves' || k === 'dmoves' ? mvUnpack(e.r[k]) : e.r[k]; TPC.set(id, { list: [{ sig: e.sig, r }], ms: 0 }); } }
function projJSON() { const o = JSON.parse(snapState()); { const td = tpPackAll(); if (td) o.tpData = td; } const d = {}; for (const im of S.images) if (imgData[im.id]) d[im.id] = imgData[im.id]; if (Object.keys(d).length) o.imgData = d; { const rd = {}; for (const it of S.relief.items) if (relGrid[it.id] && it.kind !== 'tex' && !(it.kind === 'gen' && it.gen && it.gen.polys && it.gen.gv === REL_GEN_V) && !(relPrecK() > 1 && it.kind === 'stl' && relMesh[it.id])) rd[it.id] = relPack(relGrid[it.id]); /* dôme, raccord, extrusion, lissage : grille refaite à l'ouverture depuis les vecteurs (fichier plus léger) */ if (Object.keys(rd).length) o.relData = rd; const rm = {}; for (const it of S.relief.items) if (it.kind === 'stl' && relMesh[it.id]) rm[it.id] = f32ToB64(relMesh[it.id]); if (Object.keys(rm).length) o.relMesh = rm; } return JSON.stringify(o); } // le maillage STL voyage avec le projet
/* 1.588 : « Enregistrer sous » renomme aussi le projet (nom affiché dans Projet et la fiche de gamme) s'il portait le nom de l'ancien fichier ou aucun nom */
function projRenameAs(newFile) { const b = n => String(n || '').replace(/^.*[\\/]/, '').replace(/\.(copo|json)$/i, '').trim(), nb = b(newFile); if (!nb || !S.meta) return false; const old = String(S.meta.name || '').trim(); if (old && old !== b(curFile) && old !== b(projFileName())) return false; if (old === nb) return false; S.meta.name = nb; try { const e = document.getElementById('shName'); if (e) e.value = nb; } catch { } return true; }
async function projSave(as) {
  let txt = projJSON();
  if (window.showSaveFilePicker && !window.claude) {
    try { if (!projHandle || as) { const h = await window.showSaveFilePicker({ suggestedName: projHandle ? projHandle.name : projFileName(), types: COPO_TYPES, id: 'copo-projet', ...(projHandle ? { startIn: projHandle } : { startIn: 'documents' }) });
        /* fichier existant qui n'est pas le projet ouvert : on demande avant de l'écraser (tous les systèmes ne le font pas) */ let same = false; try { same = !!(projHandle && await h.isSameEntry(projHandle)); } catch { } if (!same) { let sz = 0; try { sz = (await h.getFile()).size; } catch { } if (sz > 0 && !confirm(trf('« {f} » existe déjà. Le remplacer par le projet en cours ?', { f: h.name }))) return; }
        if (projRenameAs(h.name)) txt = projJSON(); projKeep(h); }
      else if (projHandle.queryPermission && (await projHandle.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await projHandle.requestPermission({ mode: 'readwrite' })) !== 'granted') { toast(tr('Autorisation refusée : choisissez où enregistrer.')); projKeep(await window.showSaveFilePicker({ suggestedName: projHandle.name, types: COPO_TYPES })); }
      const w = await projHandle.createWritable(); await w.write(txt); await w.close(); projDirty(false); recentAdd(projHandle.name, projHandle); toast(trf('Projet enregistré dans « {f} ».', { f: projHandle.name })); return; }
    catch (e) { if (e && e.name === 'AbortError') return; projKeep(null); setTimeout(() => toast(trf('Écriture directe dans le fichier impossible ({e}) : le projet est téléchargé.', { e: (e && (e.name + (e.message ? ' — ' + e.message : ''))) || '?' })), 1500); }
  }
  const fnm = /\.(copo|json)$/i.test(curFile || '') ? String(curFile).replace(/\.json$/i, '.copo') : projFileName(); // garde le nom du fichier ouvert (Firefox, Safari)
  /* 1.568 (issue 56) : Firefox, Safari : « Enregistrer sous » demande un nouveau nom avant le téléchargement (le dossier, c'est le navigateur qui le demande s'il est réglé pour) */
  if (as && !(window.showSaveFilePicker && !window.claude)) { let nm = window.prompt ? window.prompt(tr('Enregistrer sous : nom du fichier'), fnm.replace(/\.copo$/i, '')) : fnm; if (nm === null) return; nm = String(nm).trim().replace(/[\\/:*?"<>|]+/g, '-'); if (!nm) return; if (!/\.copo$/i.test(nm)) nm += '.copo';
    if (projRenameAs(nm)) txt = projJSON(); saveFile(nm, txt, 'Projet COPO'); setCurFile(nm); projDirty(false); recentAdd(nm); if (!projSave.told2) { projSave.told2 = true; setTimeout(() => toast(tr('Pour choisir aussi le dossier : dans les paramètres de Firefox, cochez « Toujours vous demander où enregistrer les fichiers ».')), 1500); } return; }
  saveFile(fnm, txt, 'Projet COPO'); setCurFile(fnm); projDirty(false); recentAdd(fnm); if (!window.showSaveFilePicker && !window.claude && !projSave.told && LS.get('copo.noFsa') !== '1') { projSave.told = true; setTimeout(() => { /* Brave cache cette fonction derrière un réglage que seule la personne peut activer : on lui donne l'adresse à coller */
    if (navigator.brave) { const u = 'brave://flags/#file-system-access-api'; toastAct(tr('Brave bloque la réécriture du fichier : le projet est téléchargé à chaque enregistrement. Pour que Ctrl+S réécrive le même fichier : collez l’adresse dans la barre d’adresse, mettez « File System Access API » sur Enabled, puis relancez Brave.'), tr('Copier l’adresse'), () => { try { navigator.clipboard.writeText(u).then(() => toast(tr('Adresse copiée : ') + u), () => toast(u)); } catch { toast(u); } }); }
    else toast(tr('Ce navigateur ne permet pas de réécrire le fichier : le projet est téléchargé à chaque enregistrement. Avec Chrome, Edge ou Vivaldi (ou Brave avec l’option « File System Access API » activée), Ctrl+S réécrit directement le même fichier.')); }, 1800); }
}
async function projOpen() {
  if (typeof projGuard === 'function' && !(await projGuard())) return; // projet en cours non enregistré : l'enregistrer d'abord ?
  if (window.showOpenFilePicker && !window.claude) { try { const [h] = await window.showOpenFilePicker({ id: 'copo-projet', startIn: 'documents', types: [{ description: 'Projet ou modèle COPO', accept: { 'application/x-copo': ['.copo', '.copotpl'] } }, TPL_TYPE, { description: 'JSON', accept: { 'application/json': ['.json'] } }], multiple: false }); if (/\.copo-?tpl$/i.test(h.name)) { tplFromFile(await (await h.getFile()).text(), h.name); return; } openProjectText(await (await h.getFile()).text()); projKeep(/\.copo$/i.test(h.name) ? h : null); setCurFile(h.name); recentAdd(h.name, h); } catch (e) { if (!(e && e.name === 'AbortError')) toast(e.message || tr('Fichier illisible.')); } return; }
  projKeep(null); $('#fOpen').click();
}
// nom de base des fichiers exportés : nom du fichier projet ouvert ou enregistré, sinon nom du projet ; '' s'il n'y en a pas
function projBase() { const f = /\.(copo|json)$/i.test(curFile || '') ? String(curFile).replace(/^.*[\\/]/, '').replace(/\.(copo|json)$/i, '') : String((S.meta && S.meta.name) || ''); return f.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim(); }
function projFileName() { const n = String((S.meta && S.meta.name) || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim(); return (n || 'projet-copo') + '.copo'; }
async function saveFile(name, data, title) {
  if (DL) { try { await DL.save({ filename: name, data }); toast('Fichier enregistré.'); return; } catch (e) { if (e && e.code === 'declined') return; if (e && e.code === 'rate_limited') { toast('Un enregistrement est déjà en attente.'); return; } } }
  // Chrome, Edge : fenêtre « Enregistrer sous » (choix du dossier, clé USB…), le dossier est retenu par type de fichier
  if (window.showSaveFilePicker && !window.claude) {
    const ext = (/\.([\w]+)$/.exec(name) || [])[1];
    try {
      const h = await window.showSaveFilePicker({ suggestedName: name, startIn: 'documents', id: 'copo-' + (ext || 'fichier').toLowerCase().slice(0, 20), types: ext ? [{ description: title || ext.toUpperCase(), accept: { 'application/octet-stream': ['.' + ext] } }] : undefined });
      const w = await h.createWritable(); await w.write(data); await w.close();
      toast('Fichier « ' + h.name + ' » enregistré.'); return;
    } catch (e) { if (e && e.name === 'AbortError') return; } // annulé : rien ; autre refus (geste perdu…) : téléchargement
  }
  if (!window.claude) { try { const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' })), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); toast('Fichier « ' + name + ' » téléchargé.'); return; } catch (e) { } }
  showText(title, data, 'Copiez ce contenu et collez-le dans un fichier « ' + name + ' ».');
}
// extension des fichiers G-code : celle du post-processeur, sauf si l'onglet G-code en impose une (issue 49)
const gcPostExt = () => S.machine.post === 'custom' ? ((S.machine.custom && S.machine.custom.ext) || 'nc') : postOf(S.machine).ext;
const gcExt = () => { const o = String(S.machine.extOv || '').replace(/[^\w]/g, ''); return o || gcPostExt(); };
const gcName = () => { const m = $('#gcFace') ? $('#gcFace').value : 'all', sfx = (m === '1' ? '-face1' : m === '2' ? '-face2' : '') + (typeof tileZones === 'function' && tileZones(S.stock) ? '_Z' + ((+S.ui.gcZone || 0) + 1) : ''); const ex = gcExt(); return (projBase() || 'programme-copo') + sfx + (window.claude ? '.txt' : ex ? '.' + ex : ''); };
function showText(title, text, hint) { $('#dlgTitle').textContent = title; $('#dlgHint').textContent = hint || ''; $('#dlgText').value = text; $('#dlg').hidden = false; }
$('#dlgClose').onclick = () => { $('#dlg').hidden = true; };
$('#dlgCopy').onclick = () => copyText($('#dlgText'));
function copyText(ta) { const v = ta.value; const fb = () => { ta.focus(); ta.select(); try { document.execCommand('copy'); toast('Copié.'); } catch { toast('Sélection prête : copiez avec Ctrl+C.'); } }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(() => toast('Copié dans le presse-papiers.'), fb); else fb(); }
function readFile(input, cb, binary) { input.onchange = () => { const f = input.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { cb(r.result, f); } catch (e) { toast(e.message || 'Fichier illisible.'); } input.value = ''; }; binary ? r.readAsArrayBuffer(f) : r.readAsText(f); }; }
function f32ToB64(a) { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
function b64ToF32(b) { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Float32Array(u.buffer); }
function openProjectText(txt) { if (typeof RV !== 'undefined') { RV.fitted = false; RV.touched = false; } const o = JSON.parse(txt); if (!o.shapes || !o.stock) throw new Error('Ce fichier n’est pas un projet COPO.'); if (o.imgData) { for (const [k, v] of Object.entries(o.imgData)) { imgData[k] = v; IMG.delete(k); idbPutImg(k, v).catch(() => { }); } delete o.imgData; txt = JSON.stringify(o); } if (o.relData) { for (const [k, v] of Object.entries(o.relData)) { relGrid[k] = relUnpack(v); relSm.delete(k); idbPutImg('rel_' + k, v).catch(() => { }); } delete o.relData; txt = JSON.stringify(o); } if (o.relMesh) { for (const [k, v] of Object.entries(o.relMesh)) { try { const T = b64ToF32(v); relMesh[k] = T; idbPutImg('relm_' + k, T).catch(() => { }); } catch { } } delete o.relMesh; txt = JSON.stringify(o); } let tpD = null; if (o.tpData) { tpD = o.tpData; delete o.tpData; txt = JSON.stringify(o); } S.imgSel = null; hist = []; hi = -1; S.sel.clear(); S.editTp = null; S.activeTp = null; S.ne = null; tpUnpackAll(tpD); { try { const o2 = JSON.parse(txt); S.relief.prec = (o2.relief && o2.relief.prec) || 1; /* 1.658 : grilles refaites à la précision du projet */ for (const it of (o2.relief && o2.relief.items) || []) if (it.kind === 'gen' && it.gen && it.gen.polys && !(o.relData && o.relData[it.id]) && it.gen.gv === REL_GEN_V) { const R = relGenGrid(it.gen); relStore(it.id, R.g); } } catch (e) { console.warn(e); } } restore(txt); for (const it of S.relief.items) if (it.kind === 'stl' && !it.twin && relMesh[it.id] && !relGrid[it.id]) { try { rvReraster(it, true); } catch (e) { console.warn(e); } } /* 1.658 : STL en précision Haute et plus : grille refaite depuis le maillage (pas enregistrée) */ if (relRegenOld()) { S.tps.filter(t => t.type === 'relief' || (t.p && t.p.proj)).forEach(computeTP); renderTpList(); } commit(false); if (typeof projDirty === 'function') projDirty(false); /* projet tel qu'enregistré */ S.form = newForm(); renderForm(); fit(); toast('Projet ouvert.'); }
readFile($('#fOpen'), (txt, f) => { if (f && /\.copo-?tpl$/i.test(f.name)) return tplFromFile(txt, f.name); projKeep(null); openProjectText(txt); setCurFile(f && f.name); recentAdd(f && f.name); });
// application installée : un double-clic sur un fichier .copo l'ouvre ici
if ('launchQueue' in window) launchQueue.setConsumer(async lp => { const h = lp.files && lp.files[0]; if (!h) return; if (typeof projGuard === 'function' && !(await projGuard(h.name))) return; if (/\.copo-?tpl$/i.test(h.name)) { tplFromFile(await (await h.getFile()).text(), h.name); return; } try { openProjectText(await (await h.getFile()).text()); projKeep(h); recentAdd(h.name, h); } catch (e) { toast(e.message || 'Fichier illisible.'); } });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => { });
let installEvt = null; addEventListener('beforeinstallprompt', e => { installEvt = e; });
addEventListener('appinstalled', () => { installEvt = null; toast(tr('COPO est installé : les fichiers .copo s’ouvrent maintenant d’un double-clic.')); });
readFile($('#fSvg'), (txt, f) => importVecText(txt, f));
function importVecText(txt, f) {
  if (/\.dxf$/i.test(f.name) || (!/<svg[\s>]/i.test(txt) && /^\s*0\s*\r?\n\s*SECTION/m.test(txt))) {
    const r = importDXF(txt); commit(); renderSel(); fit(); setTool('select');
    const sk = Object.entries(r.skip).map(([k, v]) => v + ' ' + k).join(', ');
    toast(trf('DXF importé : {n} vecteur(s) dont {c} fermé(s), {w} × {h} mm', { n: r.n, c: r.nc, w: LANG === 'fr' ? fr(r.w, 1) : r.w.toFixed(1), h: LANG === 'fr' ? fr(r.h, 1) : r.h.toFixed(1) }) + (r.unit ? ' (' + tr('unité du fichier') + ' : ' + r.unit + ')' : ' (' + tr('sans unité : lu en mm') + ')') + (r.layers > 1 ? ', ' + trf('{n} calques', { n: r.layers }) : '') + (sk ? '. ' + tr('Ignorés') + ' : ' + sk : '') + '.');
    return;
  }
  const n = importSVG(txt); commit(); renderSel(); fit(); setTool('select'); toast(n + ' vecteur(s) importé(s) en mm, courbes conservées' + (n > 1 ? ', groupés.' : '.'));
}
{ const fs = $('#fSvg'), txtHandler = fs.onchange; fs.onchange = e => { const f = fs.files[0]; if (f && /\.(pdf|ai)$/i.test(f.name)) { fs.value = ''; importPdfFile(f); return; } if (f && /\.(crv3d|crv|v2m)$/i.test(f.name)) { fs.value = ''; importVectricFile(f); return; } txtHandler.call(fs, e); }; }
/* 1.569 : fichiers Vectric (Aspire, VCarve, Cut2D) : vecteurs, calques et dimensions du brut */
async function importVectricFile(f) { try { const r = importVectric(await f.arrayBuffer(), f.name); commit(); renderSel(); fit(); setTool('select');
  toast(trf('Fichier Vectric importé : {n} vecteur(s) dont {c} fermé(s), {w} × {h} mm', { n: r.n, c: r.nc, w: LANG === 'fr' ? fr(r.w, 1) : r.w.toFixed(1), h: LANG === 'fr' ? fr(r.h, 1) : r.h.toFixed(1) }) + (r.layers > 1 ? ', ' + trf('{n} calques', { n: r.layers }) : '') + (r.adopt ? '. ' + trf('Brut repris du fichier : {w} × {h} × {t} mm', { w: fr(S.stock.w, 1), h: fr(S.stock.h, 1), t: fr(S.stock.t, 1) }) : r.box ? '. ' + trf('Brut du fichier : {w} × {h} mm (le brut du projet est gardé)', { w: fr(r.box.w, 1), h: fr(r.box.h, 1) }) : '') + '. ' + tr('Les parcours et les reliefs ne sont pas repris.'));
} catch (e) { toast(e.message || tr('Fichier Vectric illisible.')); } }
readFile($('#fTools'), function (txt) { return; /* remplacé par la bibliothèque */ }); void (txt => { const a = JSON.parse(txt); if (!Array.isArray(a) || !a.every(t => t && t.dia > 0)) throw new Error('Bibliothèque invalide.'); for (const t of a) { const i = S.tools.findIndex(x => x.id === t.id); if (i >= 0) S.tools[i] = t; else S.tools.push(t); } toolsChanged(); toast(a.length + ' outil(s) importé(s).'); });
$('#fFont').onchange = e => { const f = [...e.target.files]; e.target.value = ''; addFontFiles(f); };
$('#fFontDir').onchange = e => { const f = [...e.target.files]; e.target.value = ''; addFontFiles(f); };


// ---------- Aide › Historique des versions (historique.js, écrit par tools/historique.js à partir de git) ----------
const HIST = { q: '' };
function histOpen() {
  $('#histDlg').hidden = false; $('#histQ').value = HIST.q;
  if (window.COPO_HIST) { histRender(); setTimeout(() => $('#histQ').focus(), 0); return; }
  $('#histSub').textContent = ''; $('#histList').innerHTML = '<div class="hist-none">' + escHtml(tr('Chargement…')) + '</div>';
  const sc = document.createElement('script'); sc.src = 'historique.js?v=' + COPO_VERSION;
  sc.onload = () => { histRender(); $('#histQ').focus(); };
  sc.onerror = () => { $('#histList').innerHTML = '<div class="hist-none">' + escHtml(tr('Historique introuvable : vérifiez la connexion, ou consultez-le sur GitHub.')) + '</div>'; };
  document.head.appendChild(sc);
}
function histRender() {
  const H = window.COPO_HIST || [], loc = LANG === 'fr' ? 'fr-FR' : LANG === 'zh' ? 'zh-CN' : LANG === 'en' ? 'en-GB' : LANG;
  const nv = H.filter(e => e.v).length, first = H.length ? new Date(H[H.length - 1].d) : null, wk = Date.now() - 7 * 864e5;
  const n7 = H.filter(e => e.v && new Date(e.d) >= wk).length;
  $('#histSub').textContent = first ? trf('{n} versions depuis le {d} · {k} ces 7 derniers jours', { n: nv, d: first.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' }), k: n7 }) : '';
  const q = HIST.q.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
  const hit = e => words.every(w => (e.m + ' ' + (e.v || '') + ' ' + (e.a || '')).toLowerCase().includes(w));
  const mark = t => { let h = escHtml(t); for (const w of words) { const ew = escHtml(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); h = h.replace(new RegExp('(' + ew + ')(?![^<]*>)', 'gi'), '<mark>$1</mark>'); } return h; };
  let out = '', day = '', shown = 0;
  const groups = [];
  for (const e of H) {
    if (words.length && !hit(e)) continue;
    const dt = new Date(e.d), dk = dt.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (dk !== day) { day = dk; groups.push({ dk, items: [] }); }
    groups[groups.length - 1].items.push(e); shown++;
  }
  for (const g of groups) {
    const k = g.items.filter(e => e.v).length;
    out += '<div class="hist-day">' + escHtml(g.dk) + (k ? ' · ' + escHtml(k > 1 ? trf('{n} versions', { n: k }) : tr('1 version')) : '') + '</div>';
    for (const e of g.items) {
      const dt = new Date(e.d);
      out += '<div class="hist-it"><span class="t">' + dt.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }) + '</span><span class="v">' + (e.v ? mark(e.v) : '') + '</span><span>' + mark(e.m) + (e.a ? ' <span class="a">— ' + mark(e.a) + '</span>' : '') + '</span>'
        + '<a href="' + escHtml(e.u) + '" target="_blank" rel="noopener" title="' + escHtml(tr('Voir les changements du code sur GitHub')) + '">' + escHtml(tr('code')) + ' ↗</a></div>';
    }
  }
  $('#histList').innerHTML = out || '<div class="hist-none">' + escHtml(tr('Aucun résultat.')) + '</div>';
}
$('#histQ').addEventListener('input', () => { HIST.q = $('#histQ').value; histRender(); $('#histList').scrollTop = 0; });
$('#histQ').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); if ($('#histQ').value) { $('#histQ').value = HIST.q = ''; histRender(); } else $('#histDlg').hidden = true; } });
$('#histDlg').addEventListener('click', e => { if (e.target.id === 'histDlg') e.target.hidden = true; });

// ---------- 1.718 (issue 72) : entures entre deux bords de pièces quelconques ----------
/* On clique un bord droit d'une pièce fermée (A), puis le bord de l'autre pièce (B). Sur la longueur commune (la plus courte des deux), le bord est découpé en
   tronçons impairs : A garde les tronçons pairs (doigts aux deux bouts), B les impairs ; chaque creux a la profondeur de l'épaisseur du matériau (affleurant),
   élargi du jeu aux frontières. Creux en coin : le bord voisin est recoupé à la profondeur. Dégagements dogbone / T-bone au fond des creux (rayon de la fraise).
   Chaque enture garde la forme d'origine des deux pièces : on peut la retirer, et toutes se recalculent quand l'épaisseur du brut change (épaisseur « auto »). */
const JT_DEF = () => ({ t: '', jw: 20, m: 0, gap: 0.1, dog: 'dogbone', tool: null, inv: false });
let JT = { a: null, b: null };
function jtLoad() { let o = JT_DEF(); try { o = { ...o, ...JSON.parse(LS.get('copo.joint') || '{}') }; } catch { } return o; }
function jtRead() { const v = id => $(id).value; return { t: v('#jtT') === '' ? '' : Math.max(0.1, +v('#jtT')), jw: Math.max(1, +v('#jtJ') || 20), m: Math.max(0, +v('#jtM') || 0), gap: Math.max(0, +v('#jtG') || 0), dog: v('#jtDog'), tool: v('#jtTool'), inv: $('#jtInv').checked }; }
function jtFill(o) { $('#jtT').value = o.t; $('#jtT').placeholder = fr(+S.stock.t) + ' (' + tr('brut') + ')'; $('#jtJ').value = o.jw; $('#jtM').value = o.m; $('#jtG').value = o.gap; $('#jtDog').value = o.dog; $('#jtInv').checked = !!o.inv;
  const sel = $('#jtTool'); sel.innerHTML = ''; for (const t of S.tools.filter(t => t.type === 'flat' || t.type === 'ball')) { const op = document.createElement('option'); op.value = t.id; op.textContent = t.name; sel.appendChild(op); } if (o.tool && [...sel.options].some(x => x.value === o.tool)) sel.value = o.tool; }
const jtTh = o => +o.t > 0 ? +o.t : +S.stock.t;
const jtDia = o => { const t = S.tools.find(x => x.id === o.tool); return t ? +t.dia : 6; };
function jtArea(N) { let a = 0; for (let i = 0; i < N.length; i++) { const p = N[i], q = N[(i + 1) % N.length]; a += p.x * q.y - q.x * p.y; } return a / 2; }
function jtSegLine(N, k) { const a = N[k], b = N[(k + 1) % N.length]; return !a.o && !b.i; }
function jtBounds(L, o) { const m = Math.min(o.m, L / 3), jw = Math.max(1, o.jw); let n = Math.max(1, Math.round((L - 2 * m) / jw)); if (n % 2 === 0) n = (L - 2 * m) / jw > n ? n + 1 : Math.max(1, n - 1); const w = (L - 2 * m) / n, B = [0]; for (let i = 1; i < n; i++) B.push(m + i * w); B.push(L); return { n, w, B }; }
/* nouveaux nœuds de la pièce (N = nœuds avant l'enture), bord k, longueur commune L ; keepEven : A ; fromEnd : motif compté depuis la fin du bord */
function jtNodes(N, k, L, o, keepEven, fromEnd) {
  const n = N.length, P0 = N[k], P1 = N[(k + 1) % n], Le = Math.hypot(P1.x - P0.x, P1.y - P0.y); if (Le < 1e-6) return null;
  const u = [(P1.x - P0.x) / Le, (P1.y - P0.y) / Le], sg = jtArea(N) > 0 ? 1 : -1, ni = [-u[1] * sg, u[0] * sg], T = jtTh(o), P = (s, d) => [P0.x + u[0] * s + ni[0] * d, P0.y + u[1] * s + ni[1] * d], eps = 1e-6;
  const { n: nb, B } = jtBounds(Math.min(L, Le), o), cuts = [];
  for (let i = 0; i < nb; i++) { const kept = keepEven ? i % 2 === 0 : i % 2 === 1; if (kept) continue; let a = B[i], b = B[i + 1]; if (i > 0) a -= o.gap / 2; if (i < nb - 1) b += o.gap / 2; a = Math.max(0, a); b = Math.min(Le, b); if (fromEnd) [a, b] = [Le - b, Le - a]; cuts.push([a, b]); }
  cuts.sort((x, y) => x[0] - y[0]);
  const inner = (pa, pb) => { /* intersection de la droite pa-pb avec la parallèle au bord à la profondeur T */ const d = [pb[0] - pa[0], pb[1] - pa[1]], q = P(0, T), den = d[0] * u[1] - d[1] * u[0]; if (Math.abs(den) < 1e-9) return null; const t = ((q[0] - pa[0]) * u[1] - (q[1] - pa[1]) * u[0]) / den; return [pa[0] + d[0] * t, pa[1] + d[1] * t]; };
  const mid = [], dogs = []; let Q0 = null, Q1 = null;
  for (const [a, b] of cuts) {
    if (a <= eps) { const pv = N[(k - 1 + n) % n]; Q0 = jtSegLine(N, (k - 1 + n) % n) ? inner([pv.x, pv.y], [P0.x, P0.y]) : null; if (!Q0) Q0 = P(0, T); }
    else { mid.push(P(a, 0), P(a, T)); dogs.push(P(a, T)); }
    if (b >= Le - eps) { const nx = N[(k + 2) % n]; Q1 = jtSegLine(N, (k + 1) % n) ? inner([P1.x, P1.y], [nx.x, nx.y]) : null; if (!Q1) Q1 = P(Le, T); }
    else { mid.push(P(b, T), P(b, 0)); dogs.push(P(b, T)); } }
  const out = N.map(nd => ({ ...nd })); const k1 = (k + 1) % n;
  if (Q1) out[k1] = { ...out[k1], x: Q1[0], y: Q1[1], i: null }; if (Q0) out[k] = { ...out[k], x: Q0[0], y: Q0[1], o: null };
  out.splice(k + 1, 0, ...mid.map(q => NODE(q[0], q[1])));
  return { nodes: out.filter((nd, i, A) => { const q = A[(i + 1) % A.length]; return Math.hypot(nd.x - q.x, nd.y - q.y) > 1e-7; }), dogs };
}
function jtApplyTo(s, N, k, L, o, keepEven, fromEnd) { const r = jtNodes(N, k, L, o, keepEven, fromEnd); if (!r) return false; s.nodes = r.nodes; refresh(s);
  if (o.dog && o.dog !== 'none') { const D = jtDia(o), idx = r.dogs.map(q => s.nodes.findIndex(nd => Math.hypot(nd.x - q[0], nd.y - q[1]) < 1e-6)).filter(i => i >= 0).sort((a, b) => b - a); for (const i of idx) applyDog(s, i, o.dog, D); }
  return true; }
const jtSig = s => JSON.stringify(s.nodes.map(n => [+n.x.toFixed(4), +n.y.toFixed(4)]));
function jtLen(N, k) { const a = N[k], b = N[(k + 1) % N.length]; return Math.hypot(b.x - a.x, b.y - a.y); }
/* rejoue une liste d'entures depuis la forme d'origine de chaque pièce ; renvoie les nœuds calculés par pièce (sans toucher aux formes) */
function jtReplay(list) { const cur = new Map();
  for (const j of list) { const NA = cur.get(j.a.sid) || j.origA, NB = cur.get(j.b.sid) || j.origB; if (!NA || !NB) continue; const L = Math.min(jtLen(NA, j.a.k), jtLen(NB, j.b.k)), sa = { nodes: [], closed: true }, sb = { nodes: [], closed: true };
    jtApplyTo(sa, NA, j.a.k, L, j.o, true, false); jtApplyTo(sb, NB, j.b.k, L, j.o, false, !!j.o.inv); cur.set(j.a.sid, sa.nodes.map(n => ({ ...n }))); cur.set(j.b.sid, sb.nodes.map(n => ({ ...n }))); }
  return cur; }
function jtPreview() { if (!JT.a || !JT.b) return null; const o = jtRead(), A = shapeById(JT.a.sid), B = shapeById(JT.b.sid); if (!A || !B || A === B) return null;
  const L = Math.min(jtLen(A.nodes, JT.a.k), jtLen(B.nodes, JT.b.k)), sa = { nodes: [], closed: true }, sb = { nodes: [], closed: true };
  jtApplyTo(sa, A.nodes, JT.a.k, L, o, true, false); jtApplyTo(sb, B.nodes, JT.b.k, L, o, false, !!o.inv); return { a: sa, b: sb, L, o }; }
function jtInfo() { const el = $('#jtInfo'); if (!el) return; const pa = JT.a ? '✓ ' + tr('Bord 1 choisi') : tr('Bord 1 : à choisir'), pb = JT.b ? '✓ ' + tr('Bord 2 choisi') : tr('Bord 2 : à choisir'); let t = pa + ' · ' + pb;
  const pv = jtPreview(); if (pv) { const { n, w } = jtBounds(pv.L, pv.o); t += ' · ' + trf('{n} tronçons de {w} mm sur {l} mm, profondeur {t} mm', { n, w: fr(w, 2), l: fr(pv.L, 1), t: fr(jtTh(pv.o), 2) }); if (jtDia(pv.o) > w - 1e-6) t += ' · ' + tr('Tronçons plus étroits que la fraise : élargissez-les.'); }
  el.textContent = t; $('#jtMake').disabled = !pv; jtList(); }
function jtList() { const el = $('#jtList'); if (!el) return; const L = S.joints || []; el.innerHTML = L.length ? L.map((j, i) => '<div class="row" style="align-items:center;gap:6px"><span class="hint" style="flex:1">' + (trf('Enture {i} · épaisseur {t} mm{a}', { i: i + 1, t: fr(jtTh(j.o), 2), a: +j.o.t > 0 ? '' : ' (' + tr('brut') + ')' })) + '</span><button type="button" data-act="jtDel" data-i="' + i + '">' + tr('Retirer') + '</button></div>').join('') : '<p class="hint">' + tr('Aucune enture dans ce projet.') + '</p>'; }
function jtOpen() { JT = { a: null, b: null }; jtFill(jtLoad()); fwOpen('joint'); jtInfo(); draw(); }
function jtPickStart(w) { jtPick = w; setTool('select'); toast(tr(w === 1 ? 'Cliquez le bord de la première pièce (un segment droit d’un vecteur fermé).' : 'Cliquez le bord de la seconde pièce, celui qui vient contre le premier.')); draw(); }
function jtHit(p) { let best = null; for (const s of S.shapes) { if (!s.closed || !editable(s)) continue; const N = s.nodes, n = N.length; for (let k = 0; k < n; k++) { if (!jtSegLine(N, k)) continue; const a = N[k], b = N[(k + 1) % n], d = segDist(p, [a.x, a.y], [b.x, b.y]); if (d * S.view.s < 10 && (!best || d < best.d)) best = { sid: s.id, k, d }; } } return best; }
function jtPickClick(p) { const h = jtHit(p); if (!h) return toast(tr('Cliquez sur un bord droit d’un vecteur fermé.')); if (jtPick === 2 && JT.a && h.sid === JT.a.sid) return toast(tr('Choisissez un bord d’une autre pièce.'));
  if (jtPick === 1) { JT.a = { sid: h.sid, k: h.k }; jtPick = JT.b ? 0 : 2; if (jtPick) toast(tr('Cliquez le bord de la seconde pièce, celui qui vient contre le premier.')); } else { JT.b = { sid: h.sid, k: h.k }; jtPick = 0; }
  jtInfo(); draw(); }
function jtMake() { const pv = jtPreview(); if (!pv) return; const o = jtRead(); try { LS.set('copo.joint', JSON.stringify(o)); } catch { }
  const A = shapeById(JT.a.sid), B = shapeById(JT.b.sid), j = { id: uid(), a: { ...JT.a }, b: { ...JT.b }, o, origA: A.nodes.map(n => ({ ...n })), origB: B.nodes.map(n => ({ ...n })) };
  A.nodes = pv.a.nodes; refresh(A); B.nodes = pv.b.nodes; refresh(B); j.sigA = jtSig(A); j.sigB = jtSig(B); (S.joints = S.joints || []).push(j);
  JT = { a: null, b: null }; commit(); draw(); jtInfo(); toast(trf('Enture créée : {n} tronçons. Usinez les pièces en profil extérieur.', { n: jtBounds(pv.L, o).n })); }
/* dernière signature connue de chaque pièce, d'après les entures (la plus récente l'emporte) */
function jtLastSig(list) { const m = new Map(); for (const j of list) { m.set(j.a.sid, { j, k: 'sigA' }); m.set(j.b.sid, { j, k: 'sigB' }); } return m; }
function jtWrite(list, cur, touched) { const last = jtLastSig(S.joints || []), bad = [];
  for (const sid of touched) { const s = shapeById(sid), L = last.get(sid); if (!s) continue; if (L && jtSig(s) !== L.j[L.k]) { bad.push(sid); continue; } }
  if (bad.length) return bad;
  const firstOrig = new Map(); for (const j of S.joints || []) { if (!firstOrig.has(j.a.sid)) firstOrig.set(j.a.sid, j.origA); if (!firstOrig.has(j.b.sid)) firstOrig.set(j.b.sid, j.origB); }
  for (const sid of touched) { const s = shapeById(sid); if (!s) continue; s.nodes = (cur.get(sid) || firstOrig.get(sid)).map(n => ({ ...n })); refresh(s); }
  for (const j of list) { const a = shapeById(j.a.sid), b = shapeById(j.b.sid); if (a) j.sigA = jtSig(a); if (b) j.sigB = jtSig(b); }
  return null; }
function jtDel(i) { const L = S.joints || [], j = L[i]; if (!j) return; const rest = L.filter((_, k) => k !== i), touched = new Set([j.a.sid, j.b.sid, ...rest.flatMap(x => [x.a.sid, x.b.sid]).filter(sid => sid === j.a.sid || sid === j.b.sid)]);
  const cur = jtReplay(rest.filter(x => touched.has(x.a.sid) || touched.has(x.b.sid))); const bad = jtWrite(rest, cur, touched); if (bad) return toast(tr('Une des pièces a été modifiée depuis : l’enture ne peut pas être retirée automatiquement (Ctrl+Z, ou redessinez le bord).'));
  S.joints = rest; commit(); draw(); jtInfo(); toast(tr('Enture retirée : les bords ont repris leur forme d’origine.')); }
/* épaisseur du brut changée : les entures en épaisseur « brut » se recalculent */
function jtStock() { const L = S.joints || []; if (!L.some(j => !(+j.o.t > 0))) return; const touched = new Set(L.flatMap(j => [j.a.sid, j.b.sid])), cur = jtReplay(L), bad = jtWrite(L, cur, touched);
  if (bad) toast(tr('Épaisseur changée : certaines pièces à entures ont été modifiées depuis, leurs entures n’ont pas été mises à jour.')); else { draw(); toast(trf('{n} enture(s) mises à l’épaisseur {t} mm.', { n: L.length, t: fr(+S.stock.t, 2) })); } }
['#jtT', '#jtJ', '#jtM', '#jtG', '#jtDog', '#jtTool', '#jtInv'].forEach(id => { const el = document.querySelector(id); if (el) { el.addEventListener('input', () => { jtInfo(); draw(); }); el.addEventListener('change', () => { jtInfo(); draw(); }); } });

/* ---------- 1.719 (issues 73 et 74) : trancher un modèle 3D ----------
   couches à chants droits (empilage, issue 73) : sections planes du maillage, évidement, tourillons, numéros, imbrication, parcours ;
   tranches 3D (issue 74) : un relief par tranche (dessus et dessous coupés aux plans), en deux faces si le dessous n'est pas plat, contour et tourillons */
const SL_DEF = { mode: 'flat', by: 't', t: '', n: 3, last: 'top', list: '', sec: 'max', hollow: false, wall: 12, num: true, dow: true, dd: 8, dp: 12, tool: '', tp: true };
let SL = null; // { id : relief tranché }
function slLoad() { try { return { ...SL_DEF, ...JSON.parse(LS.get('copo.slice') || '{}') }; } catch { return { ...SL_DEF }; } }
function slRead() { const v = id => $(id).value, c = id => $(id).checked; return { mode: v('#slMode'), by: v('#slBy'), t: v('#slT') === '' ? '' : Math.max(0.5, +v('#slT')), n: Math.max(2, Math.min(200, Math.round(+v('#slN') || 3))), last: v('#slLast'), list: v('#slList'), sec: v('#slSec'), hollow: c('#slHollow'), wall: Math.max(1, +v('#slWall') || 12), num: c('#slNum'), dow: c('#slDow'), dd: Math.max(1, +v('#slDD') || 8), dp: Math.max(0.5, +v('#slDP') || 12), tool: v('#slTool'), tp: c('#slTp') }; }
function slFill(o) { const set = (id, x) => { $(id).value = x; }, chk = (id, x) => { $(id).checked = !!x; };
  set('#slMode', o.mode); set('#slBy', o.by); set('#slT', o.t); set('#slN', o.n); set('#slLast', o.last); set('#slList', o.list); set('#slSec', o.sec); set('#slWall', o.wall); set('#slDD', o.dd); set('#slDP', o.dp); chk('#slHollow', o.hollow); chk('#slNum', o.num); chk('#slDow', o.dow); chk('#slTp', o.tp);
  const sel = $('#slTool'); sel.innerHTML = ''; for (const t of S.tools.filter(t => t.type === 'flat' || t.type === 'ball')) { const op = document.createElement('option'); op.value = t.id; op.textContent = t.name; sel.appendChild(op); } if (o.tool && [...sel.options].some(x => x.value === o.tool)) sel.value = o.tool; }
function slIt() { return SL && S.relief.items.find(i => i.id === SL.id && i.kind === 'stl' && relMesh[i.id]) || null; }
function slThick(o) { return +o.t > 0 ? +o.t : Math.max(0.5, +S.stock.t || 18); }
/* plans de coupe : liste de [bas, haut] en mm depuis le bas du modèle (hauteur H) */
function slPlan(H, o) { if (!(H > 0)) return [];
  let cuts = [];
  if (o.by === 'n') { for (let k = 1; k < o.n; k++) cuts.push(H * k / o.n); }
  else if (o.by === 'list') { cuts = String(o.list || '').split(/[;\s]+/).map(x => +x.replace(',', '.')).filter(x => x > 0.2 && x < H - 0.2).sort((a, b) => a - b).filter((x, i, A) => !i || x - A[i - 1] > 0.2); }
  else { const t = slThick(o), n = Math.ceil(H / t - 1e-6); for (let k = 1; k < n; k++) cuts.push(o.last === 'bot' ? H - t * (n - k) : t * k); }
  const z = [0, ...cuts, H], out = []; for (let k = 0; k + 1 < z.length; k++) out.push([z[k], z[k + 1]]); return out; }
/* maillage dans le repère du projet : x, y en mm sur le dessin, z en mm depuis le bas du modèle */
function slMesh(it) { const T = relMesh[it.id]; if (!T || !T.length) return null;
  const f0 = STL_OR[it.orient || 'z'] || STL_OR.z, ax = (+it.rx || 0) * Math.PI / 180, ay = (+it.ry || 0) * Math.PI / 180, cxr = Math.cos(ax), sxr = Math.sin(ax), cyr = Math.cos(ay), syr = Math.sin(ay);
  const f = (ax || ay) ? (x, y, z) => { let [a, b, c] = f0(x, y, z); [b, c] = [b * cxr - c * sxr, b * sxr + c * cxr]; [a, c] = [a * cyr + c * syr, -a * syr + c * cyr]; return [a, b, c]; } : f0;
  const n = T.length / 9, P = new Float64Array(n * 9); let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n * 3; i++) { const q = f(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]); P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2]; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
  const W = x1 - x0, Hh = y1 - y0, Z = z1 - z0; if (!(W > 0 && Hh > 0 && Z > 0)) return null;
  const r = (it.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), kz = (+it.zH || Z) / Z;
  for (let i = 0; i < n * 3; i++) { const lu = ((P[i * 3] - x0) / W - 0.5) * it.w, lv = ((P[i * 3 + 1] - y0) / Hh - 0.5) * it.h; P[i * 3] = it.x + lu * cs - lv * sn; P[i * 3 + 1] = it.y + lu * sn + lv * cs; P[i * 3 + 2] = (P[i * 3 + 2] - z0) * kz; }
  return { P, n, H: Z * kz }; }
/* section du maillage par le plan z = h : boucles fermées (règle pair-impair, trous compris) */
function slSection(M, h) { const P = M.P, key = i => Math.round(P[i * 3] * 1e4) + ',' + Math.round(P[i * 3 + 1] * 1e4) + ',' + Math.round(P[i * 3 + 2] * 1e4);
  const hz = h + 1.234e-7, segs = [], at = new Map(), pt = new Map();
  const edge = (a, b) => { const ka = key(a), kb = key(b), k = ka < kb ? ka + '|' + kb : kb + '|' + ka; if (!pt.has(k)) { const za = P[a * 3 + 2], zb = P[b * 3 + 2], t = (hz - za) / (zb - za); pt.set(k, [P[a * 3] + (P[b * 3] - P[a * 3]) * t, P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * t]); } return k; };
  for (let t = 0; t < M.n; t++) { const v = [t * 3, t * 3 + 1, t * 3 + 2], up = v.map(i => P[i * 3 + 2] > hz); if (up[0] === up[1] && up[1] === up[2]) continue;
    const E = []; for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3]; if (up[k] !== up[(k + 1) % 3]) E.push(edge(a, b)); } if (E.length !== 2 || E[0] === E[1]) continue;
    const s = segs.length; segs.push(E); for (const e of E) { const l = at.get(e); if (l) l.push(s); else at.set(e, [s]); } }
  const used = new Uint8Array(segs.length), loops = [];
  for (let s0 = 0; s0 < segs.length; s0++) { if (used[s0]) continue; used[s0] = 1; const L = [pt.get(segs[s0][0])], start = segs[s0][0]; let e = segs[s0][1], guard = 0;
    while (e !== start && guard++ < 1e7) { L.push(pt.get(e)); const nx = (at.get(e) || []).find(s => !used[s]); if (nx === undefined) break; used[nx] = 1; e = segs[nx][0] === e ? segs[nx][1] : segs[nx][0]; }
    if (L.length > 2) loops.push(L); }
  if (!loops.length) return [];
  const c = new ClipperLib.Clipper(); c.AddPaths(loops.map(toCP), ClipperLib.PolyType.ptSubject, true); const r = []; c.Execute(ClipperLib.ClipType.ctUnion, r, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftEvenOdd);
  return loopsOf(ClipperLib.Clipper.CleanPolygons(r, 0.005 * SC)); }
const slU = (a, b) => !a.length ? b : !b.length ? a : cBool2(ClipperLib.ClipType.ctUnion, a, b), slI = (a, b) => !a.length || !b.length ? [] : cBool2(ClipperLib.ClipType.ctIntersection, a, b), slD = (a, b) => !a.length ? [] : !b.length ? a : cBool2(ClipperLib.ClipType.ctDifference, a, b);
const slArea = L => L.reduce((s, l) => s + area(l), 0);
/* îlots : chaque boucle extérieure avec ses trous */
function slIslands(L) { const out = L.filter(l => area(l) > 0), hol = L.filter(l => area(l) < 0); return out.map(o => [o, ...hol.filter(h => pip(h[0], o) && !out.some(o2 => o2 !== o && area(o2) < area(o) && pip(h[0], o2) && pip(o2[0], o)))]); }
/* points de tourillons dans une zone (déjà rétrécie du rayon et de la marge) : les deux points les plus éloignés de chaque îlot, un seul s'il est petit */
function slDowPts(Z, dd, F) { const pts = []; F = F || Z; const free = slIslands(F);
  for (const isl of slIslands(Z)) { if (slArea(isl) < 1e-3) continue; const mine = free.filter(f => slArea(slI(f, isl)) > slArea(f) * 0.5); let V = mine.flatMap(f => f[0]); if (!V.length) continue; if (V.length > 300) { const st = V.length / 300; V = Array.from({ length: 300 }, (_, k) => V[Math.floor(k * st)]); }
    let best = null; for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) { const d = hyp(V[i], V[j]); if (!best || d > best.d) best = { d, a: V[i], b: V[j] }; }
    const inF = c => mine.some(f => pipSet(c, f));
    if (best && best.d >= 3 * dd) { const pull = (p, q) => { const u = nrm(sub(q, p)), m = Math.min(best.d * 0.15, dd); const c = [p[0] + u[0] * m, p[1] + u[1] * m]; return inF(c) ? c : p; }; pts.push(pull(best.a, best.b), pull(best.b, best.a)); }
    else { const c = centroid(mine[0][0]); pts.push(inF(c) ? c : mine[0][0][0]); } }
  return pts; }
/* couches à chants droits */
function slFlatGeom(M, o, D) { const plan = slPlan(M.H, o), fr5 = o.sec === 'max' ? [0.02, 0.25, 0.5, 0.75, 0.98] : [0.5], L = [];
  for (const [lo, hi] of plan) { const S5 = fr5.map(f => slSection(M, lo + (hi - lo) * f)); let out = [], inn = null; for (const s of S5) { out = slU(out, s); inn = inn === null ? s : slI(inn, s); } L.push({ lo, hi, out, inn: inn || [], holes: [] }); }
  const n = L.length;
  const mrg = Math.max(1.5, o.dd * 0.2), wall = o.dow ? Math.max(o.wall, o.dd + 2 * mrg + 1) : o.wall; if (o.hollow) for (let k = 1; k < n - 1; k++) { const h = offLoops(L[k].inn, -wall); L[k].holes = slIslands(h).filter(isl => slArea(isl) > Math.pow(Math.max(3 * D, 10), 2)).flat(); }
  const r = o.dd / 2 + mrg, pairs = [];
  if (o.dow) for (let k = 0; k + 1 < n; k++) { const m0 = slD(L[k].out, L[k].holes), m1 = slD(L[k + 1].out, L[k + 1].holes), prev = (pairs[k - 1] || []).map(q => ellipseNodes(q, o.dd * 1.5 + mrg, o.dd * 1.5 + mrg)).map(nd => refresh({ nodes: nd, closed: true }).pts.map(q => [q[0], q[1]])), Z0 = offLoops(slI(m0, m1), -r), Z = slD(Z0, prev); pairs.push(Z.length ? slDowPts(Z0, o.dd, Z) : []); } /* loin des tourillons de la paire du dessous, qui sont aussi dans cette couche */
  for (let k = 0; k < n; k++) { const isl = slIslands(L[k].out); L[k].small = isl.filter(x => !offLoops(x, -2 * D).length).length; L[k].nIsl = isl.length; L[k].dn = (pairs[k - 1] || []); L[k].up = (pairs[k] || []); }
  return { L, plan, pairs }; }
function slReliefGeom(it, M, o) { const plan = slPlan(M.H, o), pairs = [];
  if (o.dow) for (let k = 0; k + 1 < plan.length; k++) { const Z = offLoops(slSection(M, plan[k][1]), -(o.dd / 2 + Math.max(3, o.dd * 0.5))); pairs.push(Z.length ? slDowPts(Z, o.dd) : []); }
  return { plan, pairs }; }
function slInfo() { const el = $('#slInfo'); if (!el) return; const it = slIt(), o = slRead();
  $('#slTRow').hidden = o.by !== 't'; $('#slLastRow').hidden = o.by !== 't'; $('#slNRow').hidden = o.by !== 'n'; $('#slListRow').hidden = o.by !== 'list'; $('#slFlat').hidden = o.mode !== 'flat'; $('#slDowRow').hidden = !o.dow; $('#slWall').disabled = !o.hollow;
  $('#slWho').textContent = it ? trf('Modèle : {n} · hauteur {h} mm', { n: it.name || 'STL', h: fr(+it.zH || 0, 2) }) : tr('Sélectionnez d’abord un relief tiré d’un modèle 3D (STL).');
  $('#slMake').disabled = !it; if (!it) { el.textContent = ''; return; }
  const plan = slPlan(+it.zH || 0, o); if (plan.length < 2) { el.textContent = tr('Le modèle tient dans une seule tranche : rien à trancher.'); $('#slMake').disabled = true; return; }
  const th = plan.map(p => p[1] - p[0]), mx = Math.max(...th), mn = Math.min(...th);
  let t = trf('{n} tranches de {a} mm', { n: plan.length, a: fr(mx, 2) }) + (mx - mn > 0.01 ? ' · ' + trf('la plus fine : {b} mm', { b: fr(mn, 2) }) : '');
  if (o.mode === 'flat' && mx > (+S.stock.t || 0) + 1e-6) t += ' · ' + tr('plus épaisses que le brut');
  if (o.mode === 'relief' && mx > (+S.stock.t || 0) + 1e-6) t += ' · ' + tr('plus épaisses que le brut : augmentez le nombre de tranches');
  el.textContent = t; }
function slOpen() { const it = relCur(); if (!it || it.kind !== 'stl' || !relMesh[it.id]) return toast(tr('Sélectionnez d’abord un relief tiré d’un modèle 3D (STL).'));
  SL = { id: it.id }; slFill(slLoad()); fwOpen('slice'); slInfo(); }
function slLay(name, color, face) { let l = S.layers.find(x => x.name === name); if (!l) { l = { id: uid(), name, visible: true, locked: false, color }; if (face === 2) l.face = 2; S.layers.push(l); } return l; }
function slShape(loop, layer, g, fit) { const pts = dedupe(loop, true); if (pts.length < 3) return null; const F = fit && typeof fitShape === 'function' ? fitShape({ pts, closed: true }, { type: 'arc', tol: 0.01, corner: true, ang: 20 }) : null; return mkShape(F ? F.nodes : pts.map(q => NODE(q[0], q[1])), true, { layer: layer.id, g }); }
function slCircle(c, d, layer, g) { return mkShape(ellipseNodes(c, d / 2, d / 2), true, { layer: layer.id, g }); }
async function slMake() { const it = slIt(); if (!it) return; const o = slRead(); if (o.num && !S.font) await copoFonts(); try { LS.set('copo.slice', JSON.stringify(o)); } catch { }
  const M = slMesh(it); if (!M) return toast(tr('Maillage du modèle absent : réimportez le fichier STL.'));
  const tool = S.tools.find(x => x.id === o.tool) || S.tools.find(x => x.type === 'flat'); if (!tool) return toast(tr('Ajoutez d’abord une fraise droite à la bibliothèque.'));
  if (o.mode === 'relief') return slMakeRelief(it, M, o, tool);
  const D = tool.dia, G = slFlatGeom(M, o, D), L = G.L, n = L.length, t = slThick(o); if (n < 2) return toast(tr('Le modèle tient dans une seule tranche : rien à trancher.'));
  const lyO = slLay(tr('Couches · détourage'), '#2f7fd4'), lyH = slLay(tr('Couches · évidements'), '#3c9a4a'), lyB = slLay(tr('Couches · tourillons borgnes'), '#a352c7'), lyT = slLay(tr('Couches · tourillons traversants'), '#c79a1e'), lyN = slLay(tr('Couches · numéros'), '#2a9d9d'), lyS = slLay(tr('Couches · pièces trop petites'), '#d42a2a');
  /* face des tourillons : couche du bas, trous dessus (borgnes) ; couche du haut retournée (miroir), trous de sa face de dessous, borgnes ; couches intérieures : trous traversants */
  const parts = [], blind = Math.min(o.dp, t), thru = o.dp >= t - 1e-6;
  const S0 = new Set(S.shapes.map(s => s.id));
  L.forEach((Lk, k) => { const g = uid(), mir = k === n - 1 && n > 1, cx = (() => { let a = Infinity, b = -Infinity; for (const l of Lk.out) for (const q of l) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); } return (a + b) / 2; })(), f = mir ? q => [2 * cx - q[0], q[1]] : q => q;
    const sh = { out: [], holes: [], blind: [], thru: [], num: [] };
    for (const isl of slIslands(Lk.out)) { const small = !offLoops(isl, -2 * D).length; for (const l of isl) { const s = slShape(l.map(f), small ? lyS : lyO, g, true); if (s) sh.out.push(s); } }
    for (const l of Lk.holes) { const s = slShape(l.map(f), lyH, g, true); if (s) sh.holes.push(s); }
    const inner = k > 0 && k < n - 1, dl = [...Lk.dn, ...Lk.up];
    for (const p of dl) { const s = slCircle(f(p), o.dd, inner || thru ? lyT : lyB, g); if (s) (inner || thru ? sh.thru : sh.blind).push(s); }
    const fnt = S.font || (typeof VF !== 'undefined' && VF.length ? vfFont(VF[0]) : null); if (o.num && fnt) { const f0 = S.font; S.font = fnt; const h = Math.max(4, Math.min(12, D * 1.5)), Z = offLoops(slD(Lk.out, Lk.holes).map(l => l.map(f)), -(h * 0.8 + D)); const isl = slIslands(Z).sort((a, b) => slArea(b) - slArea(a))[0];
      if (isl) { const c0 = centroid(isl[0]), c = pipSet(c0, isl) ? c0 : isl[0][0], lab = String(k + 1); try { const T = textNodes(lab, h, [0, 0]); let a = Infinity, b = -Infinity, u = Infinity, v = -Infinity; for (const l of T) for (const q of l) { a = Math.min(a, q.x); b = Math.max(b, q.x); u = Math.min(u, q.y); v = Math.max(v, q.y); }
        for (const l of T) { const nd = l.map(q => ({ ...q, x: q.x - (a + b) / 2 + c[0], y: q.y - (u + v) / 2 + c[1] })), s = mkShape(nd, !l.open, { layer: lyN.id, g }); if (s) sh.num.push(s); } } catch { } } S.font = f0; }
    parts.push({ k, g, sh, mir }); });
  /* imbrication sur le brut ; ce qui ne tient pas se range à droite */
  const st = S.stock, sp = Math.max(4, D * 2 + 2), cell = Math.max(0.5, Math.min(6, Math.sqrt(st.w * st.h) / 400)), all = p => [...p.sh.out, ...p.sh.holes, ...p.sh.blind, ...p.sh.thru, ...p.sh.num];
  const NP = parts.map(p => ({ id: String(p.k), loops: p.sh.out.map(s => s.pts.map(q => [q[0], q[1]])), lines: [] })).filter(p => p.loops.length);
  let R = { placed: [], failed: NP.map(p => ({ id: p.id })) }; try { R = nestParts(NP, { x0: 0, y0: 0, w: st.w, h: st.h }, { cell, spacing: sp, margin: Math.max(2, D), angles: [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2] }); } catch { }
  const done = new Set(); for (const pl of R.placed) { const p = parts[+pl.id], co = Math.cos(pl.ang), si = Math.sin(pl.ang); for (const s of all(p)) transformShape(s, q => [q[0] * co - q[1] * si + pl.tx, q[0] * si + q[1] * co + pl.ty]); done.add(+pl.id); }
  let x = st.w + sp * 2, y = 0, rowH = 0; for (const p of parts) { if (done.has(p.k)) continue; const ss = all(p); if (!ss.length) continue; const b = bbox(ss); if (y + b.h > st.h + 1e-6 && y > 0) { y = 0; x += rowH + sp; rowH = 0; } const dx = x - b.x0, dy = y - b.y0; for (const s of ss) transformShape(s, q => [q[0] + dx, q[1] + dy]); y += b.h + sp; rowH = Math.max(rowH, b.w); }
  const out = parts.flatMap(p => p.sh.out), holes = parts.flatMap(p => p.sh.holes), bl = parts.flatMap(p => p.sh.blind), th = parts.flatMap(p => p.sh.thru), nm = parts.flatMap(p => p.sh.num), list = [], nf = newForm();
  if (o.tp) { const mk = (name, type, ss, p) => { if (!ss.length) return; list.push({ ownShapes: true, id: uid(), name, type, toolId: tool.id, shapeIds: ss.map(s => s.id), p: { ...nf, type, vstart: 0, zrel: 1, allow: 0, ...p }, visible: true, face: 1 }); };
    mk(tr('Couches · numéros'), 'profile', nm, { side: 'on', depth: 0.5 });
    mk(tr('Couches · tourillons borgnes'), 'drill', bl, { depth: blind });
    mk(tr('Couches · tourillons traversants'), 'drill', th, { depth: t });
    mk(tr('Couches · évidements'), 'profile', holes, { side: 'in', depth: t });
    mk(tr('Couches · détourage'), 'profile', out, { side: 'out', depth: t, tabs: true, tabMode: 'auto', tabN: 3, tabL: Math.max(4, D), tabH: Math.min(2, t / 3) });
    list.forEach(tp => { tp.stale = true; }); S.tps.push(...list); }
  it.visible = false; /* le modèle laisse la place aux couches (il reste dans la liste des reliefs) */
  { const used = new Set(S.shapes.map(s => s.layer)); S.layers = S.layers.filter(l => ![lyO, lyH, lyB, lyT, lyN, lyS].includes(l) || used.has(l.id)); }
  S.sel = new Set(out.map(s => s.id)); slSum({ mode: 'flat', L, t, dd: o.dd, blind, thru, parts }); commit(); gcDirty = true; renderLayers(); if (typeof renderTpList === 'function') renderTpList(); renderSel(); setTab('dessin'); draw();
  const small = L.reduce((a, l) => a + l.small, 0), nd = G.pairs.reduce((a, p) => a + p.length, 0), miss = parts.length - done.size;
  toast(trf('{n} couches créées (modèle caché)', { n }) + (nd ? ' · ' + trf('{d} tourillons Ø{dd}', { d: nd, dd: fr(o.dd, 1) }) : '') + (small ? ' · ' + trf('{s} pièce(s) trop petite(s) pour être tenue(s), en rouge', { s: small }) : '') + (miss ? ' · ' + trf('{m} couche(s) hors du brut, à droite', { m: miss }) : '') + (o.num && !parts.some(p => p.sh.num.length) ? ' · ' + tr('numéros non gravés : pas de police ou pas la place') : '') + '.');
  fwClose('slice'); }
/* tranches 3D : un relief par tranche, côte à côte */
function slMakeRelief(it, M, o, tool) { const Gm = slReliefGeom(it, M, o), plan = Gm.plan, n = plan.length; if (n < 2) return toast(tr('Le modèle tient dans une seule tranche : rien à trancher.'));
  const H = M.H, gap = Math.max(10, tool.dia * 3 + 4), made = [], T = relMesh[it.id], base = JSON.parse(JSON.stringify(it)); delete base.id; delete base.two; delete base.tabs; delete base.grp; base.face = 1; base.top = 0; base.mode = 'add'; base.invert = false;
  const B0 = relBox(it), bw = B0.x1 - B0.x0, bh = B0.y1 - B0.y0, st = S.stock, cols = Math.max(1, Math.floor((st.w - gap) / (bw + gap))), sel0 = S.relSel;
  const at = k => { const c = k % cols, r = Math.floor(k / cols); return [gap + bw / 2 + c * (bw + gap), st.h - gap - bh / 2 - r * (bh + gap)]; }; /* grille sur le brut, de gauche à droite et de haut en bas */
  plan.forEach(([lo, hi], k) => { const c = JSON.parse(JSON.stringify(base)); c.slc = [lo / H, hi / H]; c.zH = hi - lo; delete c.nat; c.name = trf('{n} · tranche {k}/{t}', { n: it.name || 'STL', k: k + 1, t: n }); const P = at(k); c.x = P[0]; c.y = P[1]; c.visible = true;
    const R = stlRaster(T, c.orient || 'z', c.rx, c.ry, null, c.slc); c.nat = [R.W, R.H, R.Z]; relAdd(c, R.g); relMesh[c.id] = T; idbPutImg('relm_' + c.id, T).catch(() => { });
    if (R.low > 0.01) { c.two = { jz: 0.5, user: false, v: 2 }; c.face = 1; relTwinRaster(c, true); }
    made.push({ c, k, dx: P[0] - it.x, dy: P[1] - it.y, two: !!c.two }); });
  relTwinSync(); it.visible = false;
  /* contours et tourillons (face 1 : dessus de la tranche du dessous ; face 2 : dessous de la tranche du dessus) */
  const lyO = slLay(tr('Tranches · contours'), '#2f7fd4'), lyA = slLay(tr('Tranches · tourillons dessus'), '#a352c7'), lyB = slLay(tr('Tranches · tourillons dessous'), '#c79a1e', 2), outS = [], dA = [], dB = [];
  for (const m of made) { const g = uid(); for (const l of relOutLoops(m.c)) { const s = slShape(l, lyO, g, true); if (s) outS.push(s); }
    for (const p of Gm.pairs[m.k] || []) { const s = slCircle([p[0] + m.dx, p[1] + m.dy], o.dd, lyA, g); if (s) dA.push(s); }
    for (const p of Gm.pairs[m.k - 1] || []) { const s = slCircle([p[0] + m.dx, p[1] + m.dy], o.dd, lyB, g); if (s) dB.push(s); } }
  if (o.tp) { const nf = newForm(), mk = (name, ss, face) => { if (!ss.length) return; const tp = { ownShapes: true, id: uid(), name, type: 'drill', toolId: tool.id, shapeIds: ss.map(s => s.id), p: { ...nf, type: 'drill', vstart: 0, zrel: 1, allow: 0, depth: o.dp }, visible: true, face, stale: true }; S.tps.push(tp); };
    mk(tr('Tranches · tourillons dessus'), dA, 1); mk(tr('Tranches · tourillons dessous'), dB, 2); }
  S.relSel = made[0] ? made[0].c.id : sel0; slSum({ mode: 'relief', plan, made, dd: o.dd, dp: o.dp }); relDirty = true; commit(); gcDirty = true; renderLayers(); if (typeof renderTpList === 'function') renderTpList(); relPanel(); draw();
  const nTwo = made.filter(m => m.two).length, out = made.some(m => { const b = relBox(m.c); return b.x1 > st.w + 1e-6 || b.y0 < -1e-6; });
  toast(trf('{n} tranches créées sur le brut (modèle caché)', { n }) + (nTwo ? ' · ' + trf('{t} en deux faces', { t: nTwo }) : '') + ' · ' + trf('{c} contour(s)', { c: outS.length }) + (dA.length ? ' · ' + trf('{d} tourillons Ø{dd}', { d: dA.length, dd: fr(o.dd, 1) }) : '') + (out ? ' · ' + tr('elles dépassent du brut : agrandissez-le ou déplacez-les') : '') + '.');
  fwClose('slice'); }
/* récapitulatif pour l'assemblage (fenêtre de texte, à copier ou imprimer) */
function slSum(R) { const F = v => fr(v, 2), lines = [];
  if (R.mode === 'flat') { lines.push(tr('Empilage de bas en haut (couche 1 = en bas) :')); R.L.forEach((l, k) => lines.push(trf('Couche {k} : de {a} à {b} mm', { k: k + 1, a: F(l.lo), b: F(l.hi) }) + (l.hi - l.lo < R.t - 0.01 ? ' · ' + trf('épaisseur {e} mm (à raboter)', { e: F(l.hi - l.lo) }) : '') + (l.holes.length ? ' · ' + tr('évidée') : '') + (k === R.L.length - 1 && R.L.length > 1 ? ' · ' + tr('découpée retournée (miroir) : ses trous sont sur sa face de dessous') : '') + (l.small ? ' · ' + trf('{s} pièce(s) trop petite(s)', { s: l.small }) : '')));
    lines.push(trf('Tourillons Ø{d} : trous borgnes de {p} mm dans la couche du bas et celle du haut, traversants dans les couches intérieures.', { d: F(R.dd), p: F(R.blind) })); }
  else { lines.push(tr('Tranches de bas en haut (tranche 1 = en bas) :')); R.made.forEach(m => lines.push(trf('Tranche {k} : de {a} à {b} mm', { k: m.k + 1, a: F(R.plan[m.k][0]), b: F(R.plan[m.k][1]) }) + (m.two ? ' · ' + tr('deux faces') : ' · ' + tr('une face, dessous plat'))));
    lines.push(trf('Tourillons Ø{d} : trous de {p} mm sur le dessus de chaque tranche (face 1) et sur le dessous de la suivante (face 2).', { d: F(R.dd), p: F(R.dp) })); }
  setTimeout(() => showText(tr('Notice d’assemblage'), lines.join('\n'), tr('À copier ou imprimer : l’ordre et le sens des pièces au collage.')), 0); }
['#slMode', '#slBy', '#slT', '#slN', '#slLast', '#slList', '#slSec', '#slHollow', '#slWall', '#slNum', '#slDow', '#slDD', '#slDP', '#slTool', '#slTp'].forEach(id => { const el = document.querySelector(id); if (el) { el.addEventListener('input', slInfo); el.addEventListener('change', slInfo); } });
/* ---------- 1.721 (issue 116) : préparer le dessin d'une incrustation en V ----------
   largeur de la fraise à la profondeur minimale (+ jeu) : ouverture (pointes trop fines arrondies) puis fermeture (fentes trop étroites comblées) */
let ilPrepMark = null; // zones retouchées (boucles en mm), montrées en rouge tant que la section est ouverte
function ilPrepW() { const tool = S.tools.find(t => t.id === $('#ilTool').value), h = Math.max(0, +$('#ilPrepH').value || 0), j = Math.max(0, +$('#ilPrepJ').value || 0); if (!tool || !(h > 0)) return null;
  const a = (+tool.angle || 90) * Math.PI / 360, w = Math.min(+tool.dia || Infinity, 2 * Math.tan(a) * h + (+tool.flat || 0) + 2 * (+tool.tipR || 0) * (1 - Math.sin(a))); return { tool, h, j, w: w + j, wt: w }; }
function ilPrepInfo() { const el = $('#ilPrepInfo'); if (!el) return; const P = ilPrepW(); el.textContent = P ? trf('Largeur minimale : {w} mm (fraise {t} mm à {h} mm de profondeur, plus le jeu)', { w: fr(P.w, 3), t: fr(P.wt, 3), h: fr(P.h, 2) }) : tr('Indiquez la profondeur minimale.'); }
function ilPrepGeom(ss, w) { const R = loopsOf(cUnion(ss.map(s => toCP(s.pts)))), r = w / 2 + 1e-4;
  const op = offLoops(offLoops(R, -r), r), cl = offLoops(offLoops(op, r), -r);
  const diff = cBool2(ClipperLib.ClipType.ctXor, R, cl).filter(l => Math.abs(area(l)) > 1e-4);
  return { R, out: cl, diff }; }
function ilPrep() { const ss = ilSel(); if (!ss.length) return toast(tr('Sélectionnez d’abord le motif à incruster (formes fermées).')); const P = ilPrepW(); if (!P) return toast(tr('Indiquez la profondeur minimale.'));
  try { const q = JSON.parse(LS.get('copo.inlay') || '{}'); q.prepH = P.h; q.prepJ = P.j; LS.set('copo.inlay', JSON.stringify(q)); } catch { }
  const G = ilPrepGeom(ss, P.w); if (!G.out.length) return toast(tr('Tout le motif est plus fin que la fraise à cette profondeur : réduisez la profondeur minimale.'));
  if (Math.abs(G.diff.reduce((a, l) => a + area(l), 0)) < Math.max(1e-3, P.w * P.w * 0.01)) { ilPrepMark = null; draw(); return toast(trf('Rien à retoucher : aucune partie plus fine que {w} mm.', { w: fr(P.w, 3) })); }
  const lid = ss[0].layer, face = faceOf(ss[0]); let lo = S.layers.find(l => l.name === tr('Incrustation V · dessin d’origine')); if (!lo) { lo = { id: uid(), name: tr('Incrustation V · dessin d’origine'), visible: false, locked: false, color: '#9a9a9a' }; if (face === 2) lo.face = 2; S.layers.push(lo); }
  for (const s of ss) { s.layer = lo.id; S.sel.delete(s.id); }
  const g = G.out.length > 1 ? uid() : null, made = [];
  for (const l of G.out) { const pts = dedupe(l, true); if (pts.length < 3) continue; const F = typeof fitShape === 'function' ? fitShape({ pts, closed: true }, { type: 'arc', tol: Math.min(0.01, P.w / 20), corner: true, ang: 20 }) : null; const s = mkShape(F ? F.nodes : pts.map(q => NODE(q[0], q[1])), true, { layer: lid, g }); if (s) made.push(s); }
  ilPrepMark = G.diff; S.sel = new Set(made.map(s => s.id)); commit(); renderLayers(); renderSel(); ilInfo(); draw();
  const da = Math.abs(G.diff.reduce((a, l) => a + area(l), 0)), nz = G.diff.filter(l => area(l) > 0).length;
  toast(trf('Dessin préparé pour {w} mm : zones retouchées en rouge ({a} mm²). L’original est sur le calque masqué « {l} » ; le nouveau dessin est sélectionné.', { w: fr(P.w, 3), a: fr(da, 1), l: lo.name })); }
['#ilPrepH', '#ilPrepJ', '#ilTool'].forEach(id => { const el = document.querySelector(id); if (el) { el.addEventListener('input', ilPrepInfo); el.addEventListener('change', ilPrepInfo); } });
