// ---------- 1.752 : extension « Gravure d'une image en V » (façon PhotoVCarve) ----------
// L'image devient des rubans (vecteurs fermés) dont la largeur suit le sombre de l'image ; un parcours V-carve ordinaire les grave :
// dans un ruban étroit, la fraise en V descend d'autant plus que le ruban est large, donc le sombre est gravé plus profond. Le calcul des parcours n'est pas modifié.
const IV_DEF = () => ({ img: '', tool: '', pat: 'lignes', esp: 2, ang: 0, dmax: 0.9, dmin: 0.05, gam: 1, inv: false, amp: 0 });
function ivLoad() { try { return { ...IV_DEF(), ...JSON.parse(LS.get('copo.imgv') || '{}') }; } catch { return IV_DEF(); } }
function ivRead() { const n = id => parseFloat(String($('#iv_' + id).value).replace(',', '.')); return { img: $('#iv_img').value, tool: $('#iv_tool').value, pat: $('#iv_pat').value, esp: Math.max(0.2, n('esp') || 2), ang: n('ang') || 0, dmax: Math.max(0.02, n('dmax') || 0.9), dmin: Math.max(0, n('dmin') || 0), gam: Math.max(0.2, n('gam') || 1), inv: $('#iv_inv').checked, amp: Math.max(0, n('amp') || 0) }; }
const ivTool = o => S.tools.find(t => t.id === o.tool && t.type === 'v');
// largeur gravée par une fraise en V à la profondeur d (pointe plate éventuelle comprise)
const ivW = (t, d) => (+t.flat || 0) + 2 * d * Math.tan((+t.angle || 90) * Math.PI / 360);
function ivOpen() { closeMenus(); const o = ivLoad(), im = S.images || [], V = S.tools.filter(t => t.type === 'v');
  $('#iv_img').innerHTML = im.length ? im.map(x => '<option value="' + escHtml(x.id) + '">' + escHtml(x.name) + '</option>').join('') : '<option value="">' + escHtml(tr('(aucune image : importez-en une dans le dessin)')) + '</option>';
  if (im.some(x => x.id === o.img)) $('#iv_img').value = o.img; else { const s = im.find(x => S.ui.imgSel === x.id); if (s) $('#iv_img').value = s.id; }
  $('#iv_tool').innerHTML = V.length ? V.map(t => '<option value="' + escHtml(t.id) + '">' + escHtml(t.name || ('V ' + t.angle + '°')) + '</option>').join('') : '<option value="">' + escHtml(tr('(aucune fraise en V dans la bibliothèque)')) + '</option>';
  if (V.some(t => t.id === o.tool)) $('#iv_tool').value = o.tool;
  for (const k of ['pat', 'esp', 'ang', 'dmax', 'dmin', 'gam', 'amp']) $('#iv_' + k).value = o[k]; $('#iv_inv').checked = o.inv;
  if (!$('#ivWin')._b) { $('#ivWin')._b = 1; $('#ivWin').addEventListener('input', ivReq); $('#ivWin').addEventListener('change', ivReq); $('#ivGo').onclick = ivMake; $('#ivX').onclick = () => fwClose('ivWin'); }
  fwOpen('ivWin'); ivReq(); }
function ivReq() { clearTimeout(ivReq.t); ivReq.t = setTimeout(ivPrev, 150); }
// rubans : lignes guides (droites, ondulées, spirale, cercles) échantillonnées ; demi-largeur au point = largeur gravée à la profondeur voulue / 2
function ivBuild(o) { const im = (S.images || []).find(x => x.id === o.img), t = ivTool(o); if (!im) return { err: tr('Choisissez une image (importez-la d’abord dans le dessin).') }; if (!t) return { err: tr('Choisissez une fraise en V.') };
  const fr0 = imgFrame(im), loops = [fr0.corners], cl = selShapes().filter(s => s.closed && s.pts.length > 2); const reg = cl.length ? baseLoops(cl) : loops;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const l of reg) for (const p of l) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const bb = { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }, F = mvField('img:' + im.id, bb, 600); if (F === 'wait') return { wait: true }; if (typeof F !== 'function') return { err: tr('Image illisible.') };
  const esp = o.esp, wmax0 = ivW(t, o.dmax), wcap = esp * 0.96, dmaxE = wmax0 > wcap ? (wcap - (+t.flat || 0)) / (2 * Math.tan((+t.angle || 90) * Math.PI / 360)) : o.dmax;
  const dep = (x, y) => { let v = F(x, y); if (!isFinite(v)) return -1; v = o.inv ? v : 1 - v; v = Math.pow(Math.max(0, Math.min(1, v)), o.gam); return o.dmin + (Math.max(0.001, dmaxE) - o.dmin) * v; };
  const C = [(x0 + x1) / 2, (y0 + y1) / 2], A = o.ang * Math.PI / 180, rad = Math.hypot(bb.w, bb.h) / 2 + esp, step = Math.max(0.05, Math.min(esp / 4, 0.5)), guides = [];
  if (o.pat === 'spirale') { const P = []; for (let r = esp * 0.5, th = 0; r < rad; ) { P.push([C[0] + r * Math.cos(th + A), C[1] + r * Math.sin(th + A)]); const dt = Math.min(0.3, step / r); th += dt; r = esp * 0.5 + esp * th / (2 * Math.PI); } guides.push(P); }
  else if (o.pat === 'cercles') { for (let k = 1; k * esp < rad; k++) { const r = k * esp, m = Math.max(24, Math.ceil(2 * Math.PI * r / step)), P = []; for (let q = 0; q <= m; q++) P.push([C[0] + r * Math.cos(2 * Math.PI * q / m), C[1] + r * Math.sin(2 * Math.PI * q / m)]); guides.push(P); } }
  else { const N = Math.ceil(rad / esp); for (let k = -N; k <= N; k++) { const P = []; for (let x = -rad; x <= rad; x += step) P.push(mvRot([C[0] + x, C[1] + k * esp + (o.pat === 'ondes' ? o.amp * Math.sin(2 * Math.PI * x / Math.max(1, esp * 6)) : 0)], C, A)); guides.push(P); } }
  const polys = [], wmin = Math.max(0.02, (+t.flat || 0) + 0.02);
  for (const P of guides) { const n = P.length, run = [], flush = () => { if (run.length > 2) { const L = run.map(q => [q[0] + q[2] * q[3], q[1] + q[2] * q[4]]), R = run.map(q => [q[0] - q[2] * q[3], q[1] - q[2] * q[4]]).reverse(); polys.push(L.concat(R)); } run.length = 0; };
    for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, p = P[i];
      if (p[0] < x0 - esp || p[0] > x1 + esp || p[1] < y0 - esp || p[1] > y1 + esp) { flush(); continue; } const d = dep(p[0], p[1]); if (d < 0) { flush(); continue; } const w = ivW(t, d); if (w < wmin) { flush(); continue; } run.push([p[0], p[1], w / 2, -dy / l, dx / l]); }
    flush(); }
  const out = mvClipClosed(polys.map(P => mvDP(P, 0.005)), reg); return { polys: out, reg, bb, dmaxE, wmax: ivW(t, dmaxE), t, im, cut: dmaxE < o.dmax - 1e-6 }; }
function ivPrev() { if ($('#ivWin').hidden) return; const o = ivRead(), r = ivBuild(o), cv = $('#ivPv'), g = cv.getContext('2d'), W = cv.width, H = cv.height; g.fillStyle = '#f4efe6'; g.fillRect(0, 0, W, H);
  const info = $('#ivInfo'); if (r.wait) { info.textContent = tr('Lecture de l’image…'); setTimeout(ivReq, 300); return; } if (r.err) { info.textContent = r.err; $('#ivGo').disabled = true; return; }
  const b = r.bb, k = Math.min((W - 12) / b.w, (H - 12) / b.h), ox = (W - k * b.w) / 2, oy = (H - k * b.h) / 2, X = x => ox + (x - b.x0) * k, Y = y => H - oy - (y - b.y0) * k;
  g.fillStyle = '#3a2a1a'; for (const P of r.polys) { g.beginPath(); P.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.closePath(); g.fill(); }
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.setLineDash([4, 3]); for (const l of r.reg) { g.beginPath(); l.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.closePath(); g.stroke(); } g.setLineDash([]);
  info.textContent = trf('{n} rubans · largeur maxi {w} mm à {d} mm de profondeur', { n: r.polys.length, w: fr(r.wmax, 2), d: fr(r.dmaxE, 2) }) + (r.cut ? ' · ' + tr('profondeur limitée : les rubans voisins se toucheraient (augmentez l’écart)') : ''); $('#ivGo').disabled = !r.polys.length; }
function ivMake() { const o = ivRead(), r = ivBuild(o); if (r.err || r.wait || !r.polys.length) return toast(r.err || tr('Rien à graver.')); try { LS.set('copo.imgv', JSON.stringify(o)); } catch { }
  let L = S.layers.find(l => l.name === tr('Gravure d’image')); if (!L) { L = { id: uid(), name: tr('Gravure d’image'), visible: true, locked: false, color: '#7a4a24' }; S.layers.push(L); }
  const g = uid(), ids = []; for (const P of r.polys) { const s = mkShape(nodesFromPts(P), true, { layer: L.id, g }); if (s) ids.push(s.id); }
  const face = S.ui.faceView === '2' ? 2 : 1, tp = { id: uid(), name: trf('Gravure de l’image « {n} »', { n: r.im.name }), nameAuto: false, type: 'vcarve', toolId: r.t.id, shapeIds: ids, visible: true, face, p: { ...newForm(), type: 'vcarve', toolId: r.t.id, depth: +(r.dmaxE + 0.2).toFixed(3), vstart: 0, vstep: +Math.min(0.3, Math.max(0.1, o.esp / 8)).toFixed(2) } }; /* pas de l'axe médian : assez fin pour des rubans de cette largeur, calcul rapide */
  S.tps.push(tp); S.activeTp = tp.id; S.sel = new Set(ids); fwClose('ivWin'); commit(); gcDirty = true; renderLayers(); renderSel(); renderTpList(); draw(); recomputeAll();
  toast(trf('{n} rubans créés sur le calque « {l} » et parcours V-carve « {p} ».', { n: ids.length, l: L.name, p: tp.name })); }
Object.assign(ACTS, { ivOpen: () => ivOpen() });
