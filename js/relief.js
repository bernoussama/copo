// COPO — images de fond, relief, vues 2D / 3D, vectorisation
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ======================================================================
// Images de fond (calque de référence, non usinées)
// ======================================================================
const IMG = new Map(); let imgData = {};
const imgById = id => S.images.find(i => i.id === id);
function ensureImg(id) { if (IMG.has(id) || !imgData[id]) return IMG.get(id); const im = new Image(); im.onload = () => draw(); im.src = imgData[id]; IMG.set(id, im); return im; }
function imgFrame(im) { const r = (im.rot || 0) * Math.PI / 180, u = [Math.cos(r), Math.sin(r)], v = [-Math.sin(r), Math.cos(r)], P = (a, b) => [im.x + u[0] * a + v[0] * b, im.y + u[1] * a + v[1] * b]; return { u, v, P, corners: [P(-im.w / 2, -im.h / 2), P(im.w / 2, -im.h / 2), P(im.w / 2, im.h / 2), P(-im.w / 2, im.h / 2)] }; }
function imgLocal(im, p) { const f = imgFrame(im), d = [p[0] - im.x, p[1] - im.y]; return [d[0] * f.u[0] + d[1] * f.u[1], d[0] * f.v[0] + d[1] * f.v[1]]; }
function imgHit(p) { for (let k = S.images.length - 1; k >= 0; k--) { const im = S.images[k]; if (!im.visible || im.locked) continue; const l = imgLocal(im, p); if (Math.abs(l[0]) <= im.w / 2 && Math.abs(l[1]) <= im.h / 2) return im; } return null; }
var IXF = false; // 2e clic sur l'image sélectionnée : poignées façon objets
function imgHandleAt(X, Y) {
  const im = S.imgSel && imgById(S.imgSel); if (!im || im.locked || !im.visible || !IXF) return null;
  let best = null, bd = 8; for (const h of relXfHandles(im)) { const d = Math.hypot(h.X - X, h.Y - Y); if (d < bd) { bd = d; best = h; } } if (!best) return null;
  if (best.k === 'r') return { kind: 'irot', im };
  const opp = [im.x - (best.w[0] - im.x), im.y - (best.w[1] - im.y)];
  return best.cx && best.cy ? { kind: 'iscale', im, sgn: [best.cx, best.cy], anchor: opp } : { kind: 'iedge', im, sgn: [best.cx, best.cy], anchor: opp };
}
function drawImages(C) {
  for (const im of S.images) {
    if (!im.visible) continue; const el = ensureImg(im.id), X = sx(im.x), Y = sy(im.y), w = im.w * S.view.s, h = im.h * S.view.s;
    ctx.save(); ctx.translate(X, Y); ctx.rotate(-(im.rot || 0) * Math.PI / 180); if (im.fx || im.fy) ctx.scale(im.fx ? -1 : 1, im.fy ? -1 : 1); /* 1.712 : miroir */ ctx.globalAlpha = im.opacity ?? 0.6;
    if (el && el.complete && el.naturalWidth) ctx.drawImage(el, -w / 2, -h / 2, w, h);
    else { ctx.strokeStyle = C.drawMuted; ctx.setLineDash([6, 4]); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.moveTo(w / 2, -h / 2); ctx.lineTo(-w / 2, h / 2); ctx.stroke(); }
    ctx.restore();
  }
}
// hauteur (0..1) du relief à un point local, NaN là où il n'a pas de matière (trou d'une extrusion, fond transparent…)
function relAtLocal(it, lu, lv) { const f = relSrc(it), g = relGrid[it.id]; if (!f || !g) return NaN; const su = it.fx ? 0.5 - lu / it.w : lu / it.w + 0.5, sv = it.fy ? 0.5 + lv / it.h : 0.5 - lv / it.h; if (it.kind === 'image') { const i = Math.round(Math.max(0, Math.min(1, su)) * (g.nx - 1)), j = Math.round(Math.max(0, Math.min(1, sv)) * (g.ny - 1)); if (!(relSample(relMaskF(it), g.nx, g.ny, su, sv) >= 0.5)) return NaN; } const v = relSample(f, g.nx, g.ny, su, sv); return v !== v ? NaN : (it.invert ? 1 - v : v); }
// matière du relief au point local ou tout près (rayon r) : un STL ajouré ou une fine gravure reste facile à attraper
function relNear(it, lu, lv, r) { if (relAtLocal(it, lu, lv) === relAtLocal(it, lu, lv)) return true; for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; for (const rr of [r * 0.5, r]) { const v = relAtLocal(it, lu + rr * Math.cos(a), lv + rr * Math.sin(a)); if (v === v) return true; } } return false; }
function relPickAt(p, r) { let best = null, ba = Infinity; // parmi les reliefs qui ont de la matière sous le curseur (ou tout près), le plus petit : souvent celui posé sur l'autre
  for (let k = S.relief.items.length - 1; k >= 0; k--) { const it = S.relief.items[k]; if (it.twin || !it.visible || !relGrid[it.id] || relLinked(it)) continue; const l = imgLocal(it, p); if (Math.abs(l[0]) > it.w / 2 || Math.abs(l[1]) > it.h / 2) continue; if (!relNear(it, l[0], l[1], r)) continue; const a = it.w * it.h; if (a < ba) { ba = a; best = it; } }
  return best; }
function relHit(p) { if (!S.relief || S.relief.show === false) return null; return relPickAt(p, Math.max(1.5, 6 / S.view.s)); }
var RXF = false; // 2e clic sur l'élément sélectionné : poignées de taille et de rotation
function relXfHandles(it) { const a = (it.rot || 0) * Math.PI / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]], H = [], pad = 7, rp = 18;
  for (const cx of [-1, 0, 1]) for (const cy of [-1, 0, 1]) { if (!cx && !cy) continue; const w = [it.x + u[0] * cx * it.w / 2 + v[0] * cy * it.h / 2, it.y + u[1] * cx * it.w / 2 + v[1] * cy * it.h / 2], dX = u[0] * cx + v[0] * cy, dY = u[1] * cx + v[1] * cy, dl = Math.hypot(dX, dY) || 1;
    H.push({ k: 's', cx, cy, w, X: sx(w[0]) + dX / dl * pad, Y: sy(w[1]) - dY / dl * pad }); if (cx && cy) H.push({ k: 'r', cx, cy, X: sx(w[0]) + dX / dl * rp, Y: sy(w[1]) - dY / dl * rp }); }
  return H; }
function relHandleAt(X, Y) {
  const it = typeof relCur === 'function' && relCur(); if (!it || !it.visible || S.relief.show === false || S.ui.tool !== 'select' || relLinked(it) || !RXF) return null;
  let best = null, bd = 8; for (const h of relXfHandles(it)) { const d = Math.hypot(h.X - X, h.Y - Y); if (d < bd) { bd = d; best = h; } } if (!best) return null;
  if (best.k === 'r') return { kind: 'irot', im: it, rel: true };
  const opp = [it.x - (best.w[0] - it.x), it.y - (best.w[1] - it.y)];
  return best.cx && best.cy ? { kind: 'iscale', im: it, sgn: [best.cx, best.cy], anchor: opp, rel: true } : { kind: 'iedge', im: it, sgn: [best.cx, best.cy], anchor: opp, rel: true };
}
var relLastSel = null, relClipPick = null;
let relMulti = new Set(); // reliefs choisis en plus (Maj + clic), pour aligner et répartir
function relSelIds() { const ids = [...relMulti]; if (S.relSel && !ids.includes(S.relSel)) ids.push(S.relSel); return ids.filter(id => S.relief.items.some(i => i.id === id)); }
function selectRel(id, keep) { id = relMain(id); if (!keep) { relMulti.clear(); if (id) S.ui.relGrp = null; } if (S.relSel !== id) RXF = false; S.relSel = id; if (id) relLastSel = id; if (id) { S.sel.clear(); S.selDim = null; if (S.imgSel) { S.imgSel = null; renderImgPanel(); } renderSel(); } relPanel(); dRefresh(); draw(); }
function drawRelHandles(C) {
  if (relMulti.size && S.relief.show !== false) { ctx.save(); ctx.strokeStyle = C.acc; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); for (const it of relItems()) { if (it.id === S.relSel || !it.visible) continue; const cs = imgFrame(it).corners.map(q => [sx(q[0]), sy(q[1])]); ctx.beginPath(); cs.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.stroke(); } ctx.restore(); }
  const it = typeof relCur === 'function' && relCur(); if (!it || !it.visible || S.relief.show === false || S.ui.tool !== 'select' || relLinked(it)) return;
  const f = imgFrame(it), cs = f.corners.map(q => [sx(q[0]), sy(q[1])]);
  ctx.save(); ctx.strokeStyle = C.acc; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.beginPath(); cs.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
  if (RXF) for (const h of relXfHandles(it)) { ctx.beginPath(); if (h.k === 's') ctx.rect(h.X - 4.5, h.Y - 4.5, 9, 9); else ctx.arc(h.X, h.Y, 5, 0, 7); ctx.fillStyle = h.k === 's' ? C.panel : C.acc; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = C.acc; ctx.stroke(); }
  ctx.restore();
}
function drawImgHandles(C) {
  const im = S.imgSel && imgById(S.imgSel); if (!im || !im.visible || S.ui.tool !== 'select') return;
  const f = imgFrame(im), cs = f.corners.map(q => [sx(q[0]), sy(q[1])]);
  ctx.save(); ctx.strokeStyle = C.acc; ctx.lineWidth = 1; ctx.setLineDash(im.locked ? [2, 3] : [4, 3]); ctx.beginPath(); cs.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
  if (IXF && !im.locked) for (const h of relXfHandles(im)) { ctx.beginPath(); if (h.k === 's') ctx.rect(h.X - 4.5, h.Y - 4.5, 9, 9); else ctx.arc(h.X, h.Y, 5, 0, 7); ctx.fillStyle = h.k === 's' ? C.panel : C.acc; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = C.acc; ctx.stroke(); }
  ctx.restore();
}
/* curseur d'agrandissement dans le sens réel de la poignée (objet pivoté) : dx, dy en pixels écran, du centre vers la poignée */
function resizeCur(dx, dy) { let a = Math.atan2(dy, dx) * 180 / Math.PI; a = ((a % 180) + 180) % 180; return a < 22.5 || a >= 157.5 ? 'ew-resize' : a < 67.5 ? 'nwse-resize' : a < 112.5 ? 'ns-resize' : 'nesw-resize'; }
function imgCursor(X, Y) { const h = relHandleAt(X, Y) || imgHandleAt(X, Y); if (!h) return null; if (h.kind === 'irot') return ROT_CUR; const im = h.im, w = [im.x + (im.x - h.anchor[0]), im.y + (im.y - h.anchor[1])]; return resizeCur(sx(w[0]) - sx(im.x), sy(w[1]) - sy(im.y)); }
/* agrandissement : le coin ou le bord tiré s'aimante aux points (brut, nœuds, milieux…) et, objet droit, aux lignes du brut (bords, milieu) et aux repères */
function imgSizeSnap(q, e, sq) { if ((e && e.altKey) || snapIsOff()) return { p: q }; /* 1.559 : l'aimant général et le bouton « Brut » de la barre d'accroche s'appliquent aussi aux images et aux reliefs */
  const tol = 8 / S.view.s, best = (v, L) => { let b = null; for (const c of L) { const d = Math.abs(c - v); if (d <= tol && (!b || d < b.d)) b = { c, d }; } return b; };
  if (sq) { /* objet droit : les bords et le milieu du brut, et les repères, passent avant les points (sinon un nœud proche l'emportait et le bord ne s'aimantait plus) */ const G = S.ui.snapGuide !== false ? S.guides || {} : {}, sk = S.ui.snapStock, W = S.stock.w, H = S.stock.h, bx = best(q[0], [...(sk ? [0, W, W / 2] : []), ...(G.x || [])]), by = best(q[1], [...(sk ? [0, H, H / 2] : []), ...(G.y || [])]); if (bx || by) { snapMark = null; return { p: [bx ? bx.c : q[0], by ? by.c : q[1]], bx, by }; } }
  const r = snap(q, e && e.excl); if (snapMark && snapMark.k !== 'gd') return { p: r, pt: true }; snapMark = null; return { p: q }; }
const imgSquare = im => Math.abs(((im.rot || 0) % 90 + 90) % 90) < 1e-6;
// déplacement d'une image ou d'un relief : le centre, les coins et les milieux des côtés s'accrochent aux points (brut, nœuds, milieux, intersections, centres…) ;
// sinon les bords et le centre s'alignent sur les repères et le brut, et le centre suit la grille
function imgMoveSnap(im, c0, excl) { return imgMoveSnap1(im, c0, excl); } // 1.559 : suit les réglages de la barre d'accroche (aimant général, Brut, Vecteurs, Repères) ; excl : vecteurs à ignorer (ceux qui bougent avec un relief lié)
function imgMoveSnap1(im, c0, excl) { if (snapIsOff()) { snapMark = null; return c0.slice(); }
  const r = (im.rot || 0) * Math.PI / 180, u = [Math.cos(r), Math.sin(r)], v = [-Math.sin(r), Math.cos(r)], L = (a, b) => [u[0] * a + v[0] * b, u[1] * a + v[1] * b], w = im.w / 2, h = im.h / 2;
  const A = [L(0, 0), L(-w, -h), L(w, -h), L(w, h), L(-w, h), L(0, -h), L(w, 0), L(0, h), L(-w, 0)];
  let best = null; for (const a of A) { const t = [c0[0] + a[0], c0[1] + a[1]], q = snap(t, excl); if (snapMark && snapMark.k !== 'gd') { const d = hyp(q, t); if (!best || d < best.d - 1e-9) best = { d, c: [q[0] - a[0], q[1] - a[1]], m: snapMark }; } }
  if (best) { snapMark = best.m; return best.c; }
  const q = snap(c0, excl); if (snapMark) return q; // repère sous le centre
  const cs = A.slice(1, 5).map(a => [q[0] + a[0], q[1] + a[1]]), b = { x0: Math.min(...cs.map(c => c[0])), x1: Math.max(...cs.map(c => c[0])), y0: Math.min(...cs.map(c => c[1])), y1: Math.max(...cs.map(c => c[1])) }, [dx, dy] = moveAlign(b, 0, 0);
  return [q[0] + dx, q[1] + dy];
}
function imgDragMove(D, p, e) {
  const im = D.im;
  if (D.mode === 'imove') { if (D.rel && !D.gm) relDragBegin(im); const c0 = [p[0] + D.off[0], p[1] + D.off[1]], gf = D.rel && relGenFollowIds(im), q = e && e.altKey ? (snapMark = null, c0) : imgMoveSnap(im, c0, gf ? new Set(gf) : null); im.x = q[0]; im.y = q[1]; if (gf) relGenFollow(D, im, gf); if (D.gm) { const ddx = im.x - D.gx0, ddy = im.y - D.gy0; for (const m of D.gm) { m.it.x = m.x + ddx; m.it.y = m.y + ddy; } relTwinSync(); } setCoords(p, 'Centre ' + fr(outXY(im.x, im.y)[0]) + ' / ' + fr(outXY(im.x, im.y)[1])); }
  else if (D.mode === 'iscale') {
    const r = (im.rot || 0) * Math.PI / 180, u = [Math.cos(r), Math.sin(r)], v = [-Math.sin(r), Math.cos(r)], d = [p[0] - D.anchor[0], p[1] - D.anchor[1]];
    let w = Math.max(1, (d[0] * u[0] + d[1] * u[1]) * D.sgn[0]), h = Math.max(1, (d[0] * v[0] + d[1] * v[1]) * D.sgn[1]), sk = null;
    { const cw = [D.anchor[0] + u[0] * D.sgn[0] * w + v[0] * D.sgn[1] * h, D.anchor[1] + u[1] * D.sgn[0] * w + v[1] * D.sgn[1] * h], S2 = imgSizeSnap(cw, e, imgSquare(im)); /* coin tiré : aimanté */
      if (S2.pt || (imgSquare(im) && (S2.bx || S2.by))) { const dd = [S2.p[0] - D.anchor[0], S2.p[1] - D.anchor[1]], ws = Math.max(1, (dd[0] * u[0] + dd[1] * u[1]) * D.sgn[0]), hs = Math.max(1, (dd[0] * v[0] + dd[1] * v[1]) * D.sgn[1]);
        if (e.shiftKey) { if (S2.pt) { w = ws; h = hs; } else { const ax = Math.abs(u[0]) > 0.5; if (S2.bx) { if (ax) w = ws; else h = hs; } if (S2.by) { if (ax) h = hs; else w = ws; } } }
        else { const kw = ws / D.w0, kh = hs / D.h0, k0 = Math.max(w / D.w0, h / D.h0), useW = S2.pt ? Math.abs(kw - k0) <= Math.abs(kh - k0) : (Math.abs(u[0]) > 0.5 ? !!S2.bx && (!S2.by || S2.bx.d <= S2.by.d) : !!S2.by && (!S2.bx || S2.by.d <= S2.bx.d)); sk = useW ? kw : kh; } } }
    if (!e.shiftKey) { let k = sk || Math.max(w / D.w0, h / D.h0); if (e.ctrlKey || e.metaKey) { const big = Math.max(D.w0, D.h0); k = Math.max(1, Math.round(big * k)) / big; } w = D.w0 * k; h = D.h0 * k; } else if (e.ctrlKey || e.metaKey) { w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); }
    if (D.rel && !e.shiftKey && (!$('#rlLock') || $('#rlLock').checked)) im.zH = D.zH0 * w / D.w0;
    im.w = w; im.h = h; im.x = D.anchor[0] + u[0] * D.sgn[0] * w / 2 + v[0] * D.sgn[1] * h / 2; im.y = D.anchor[1] + u[1] * D.sgn[0] * w / 2 + v[1] * D.sgn[1] * h / 2;
    setCoords(p, fr(im.w) + ' × ' + fr(im.h) + ' mm' + (e.shiftKey ? ' (libre)' : ''));
  } else if (D.mode === 'iedge') { // poignée de côté : une seule dimension, côté opposé fixe
    const r = (im.rot || 0) * Math.PI / 180, u = [Math.cos(r), Math.sin(r)], v = [-Math.sin(r), Math.cos(r)], d = [p[0] - D.anchor[0], p[1] - D.anchor[1]], ax = D.sgn[0] ? u : v, sg = D.sgn[0] || D.sgn[1];
    const ds = (d[0] * ax[0] + d[1] * ax[1]) * sg; if (D.off === undefined) { const d0 = [D.p0[0] - D.anchor[0], D.p0[1] - D.anchor[1]]; D.off = (d0[0] * ax[0] + d0[1] * ax[1]) * sg - (D.sgn[0] ? D.w0 : D.h0); } let L = Math.max(1, ds - D.off); if (e.ctrlKey || e.metaKey) L = Math.max(1, Math.round(L));
    else { const ew = [D.anchor[0] + ax[0] * sg * L, D.anchor[1] + ax[1] * sg * L], S2 = imgSizeSnap(ew, e, imgSquare(im)), wx = Math.abs(ax[0]) > 0.5; /* bord tiré : aimanté au brut, aux repères, aux points */
      if (S2.pt) { const dd = [S2.p[0] - D.anchor[0], S2.p[1] - D.anchor[1]]; L = Math.max(1, (dd[0] * ax[0] + dd[1] * ax[1]) * sg); }
      else if (imgSquare(im) && (wx ? S2.bx : S2.by)) { const dd = [S2.p[0] - D.anchor[0], S2.p[1] - D.anchor[1]]; L = Math.max(1, (dd[0] * ax[0] + dd[1] * ax[1]) * sg); } else snapMark = null; }
    if (D.sgn[0]) im.w = L; else im.h = L; // poignée de côté : seule cette dimension change
    im.x = D.anchor[0] + ax[0] * sg * L / 2; im.y = D.anchor[1] + ax[1] * sg * L / 2; setCoords(p, fr(im.w) + ' × ' + fr(im.h) + ' mm');
  } else if (D.mode === 'irot') {
    let a = D.rot0 + (Math.atan2(p[1] - im.y, p[0] - im.x) - D.a0) * 180 / Math.PI; { const q = rotStep(e); if (q) a = Math.round(a / q) * q; else { const r90 = Math.round(a / 90) * 90; if (Math.abs(a - r90) < 2.5) a = r90; } /* sans touche : aimanté à 0, 90, 180, 270° */ }
    im.rot = ((a % 360) + 540) % 360 - 180; setCoords(p, 'Angle ' + fr(im.rot, 1) + '°');
  }
  D.moved = true; if (D.rel) { const now = performance.now(); if (!D.tR || now - D.tR > 70) { relDirty = true; D.tR = now; } relPanel(true); } else renderImgPanel(true); draw();
}
function selectImg(id) { if (S.imgSel !== id) IXF = false; S.imgSel = id; if (id) { S.sel.clear(); S.selDim = null; S.relSel = null; renderSel(); relPanel(); } renderImgPanel(); dRefresh(); draw(); }
async function insertImageFile(file, at) {
  if (!file || !/^image\//.test(file.type)) { toast('Choisissez une image (JPG, PNG, WebP, GIF, BMP).'); return; }
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const el = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('img')); i.src = url; }).catch(() => null);
  if (!el) { toast('Cette image ne peut pas être lue.'); return; }
  let src = url; const MAX = 2600, nw = el.naturalWidth, nh = el.naturalHeight;
  if (Math.max(nw, nh) > MAX || file.size > 3e6) { const k = Math.min(1, MAX / Math.max(nw, nh)), c = document.createElement('canvas'); c.width = Math.round(nw * k); c.height = Math.round(nh * k); c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); src = /png|gif|webp/.test(file.type) ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9); }
  const id = uid(); imgData[id] = src; try { await idbPutImg(id, src); } catch (e) { }
  const st = S.stock, ratio = nh / nw; let w = st.w * 0.8, h = w * ratio; if (h > st.h * 0.8) { h = st.h * 0.8; w = h / ratio; }
  const c = at || [st.w / 2, st.h / 2];
  S.images.push({ id, name: file.name || 'image', x: c[0], y: c[1], w, h, rot: 0, opacity: 0.6, locked: false, visible: true });
  selectImg(id); commit(false); setTool('select'); toast('Image insérée. Poignées : coins pour redimensionner, rond pour pivoter.');
}
function renderImgPanel(soft) {
  const box = $('#imgProps'), ul = $('#imgList'); if (!box) return;
  const im = S.imgSel && imgById(S.imgSel); box.hidden = !im;
  if (im) {
    const o = outXY(im.x, im.y), set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v; };
    set('#imX', +o[0].toFixed(2)); set('#imY', +o[1].toFixed(2)); set('#imW', +im.w.toFixed(2)); set('#imH', +im.h.toFixed(2)); set('#imR', +(im.rot || 0).toFixed(1)); set('#imO', Math.round((im.opacity ?? 0.6) * 100));
    $('#imOv').textContent = Math.round((im.opacity ?? 0.6) * 100) + ' %'; { const lb = $('#imLockBtn'), lt = tr(im.locked ? 'Déverrouiller' : 'Verrouiller'); lb.title = lt; lb.setAttribute('aria-label', lt); lb.setAttribute('aria-pressed', !!im.locked); lb.querySelector('path').setAttribute('d', im.locked ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V8a4 4 0 0 1 7.5-2'); }
    if (!soft) vzSync(im);
  }
  if (soft) return;
  ul.innerHTML = ''; if (!S.images.length) { ul.innerHTML = '<li class="hint">Aucune image. Insérez une photo ou un croquis pour dessiner par-dessus.</li>'; return; }
  for (const it of S.images.slice().reverse()) {
    const li = document.createElement('li'); li.className = 'imgrow' + (it.id === S.imgSel ? ' on' : '');
    li.innerHTML = '<img alt=""><span></span><button class="iconbtn" data-i="vis" aria-label="Visibilité" title="' + (it.visible ? 'Masquer' : 'Afficher') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>' + (it.visible ? '' : '<path d="M4 4l16 16"/>') + '</svg></button><button class="iconbtn" data-i="lock" aria-label="Verrou" title="' + (it.locked ? 'Déverrouiller' : 'Verrouiller') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="9" rx="1.5"/>' + (it.locked ? '<path d="M8 11V8a4 4 0 0 1 8 0v3"/>' : '<path d="M8 11V8a4 4 0 0 1 7.5-2"/>') + '</svg></button>';
    if (imgData[it.id]) li.querySelector('img').src = imgData[it.id]; li.querySelector('span').textContent = it.name;
    li.onclick = e => { if (!e.target.closest('[data-i]')) { S.ui.relGrp = null; relMulti.clear(); } /* 1.627 : un relief d'un groupe choisi dans la liste se modifie seul */ const b = e.target.closest('[data-i]'); if (b) { e.stopPropagation(); if (b.dataset.i === 'vis') it.visible = !it.visible; else it.locked = !it.locked; commit(false); renderImgPanel(); draw(); return; } selectImg(it.id); };
    ul.appendChild(li);
  }
}
// ---------- RELIEF (modélisation 2,5D : carte des hauteurs) ----------
// chaque élément garde sa grille source (Uint16 : 0 = vide, 1..65535 = hauteur 0..1), posée dans un cadre x, y, w, h, rot comme une image
var relGrid = {}, relMesh = {}, relSm = new Map(), relDirty = true, relCache = null;
// 1.770 (issue 129) : hauteur de la surface en (x, y) — reliefs combinés (aperçu 2D, sinon vue 3D), sinon dessus du brut ; null hors du brut. relZOut : dans le repère Z du G-code (dessus ou dessous du brut)
function relZAt(x, y) { const st = S.stock; if (!st || (st.rotary && st.rotary.on) || x < 0 || y < 0 || x > st.w || y > st.h) return null;
  const look = (R, node) => { if (!R || !R.H || !R.nx) return undefined; const kx = R.cx || R.dw / R.nx, ky = R.cy || R.dh / R.ny, rd = node ? Math.round : Math.floor, i = rd((x - R.ox) / kx), j = rd((y - R.oy) / ky); /* aperçu 2D : cellules ; vue 3D : sommets */ if (i < 0 || j < 0 || i >= R.nx || j >= R.ny) return null; const q = j * R.nx + i; return R.M && !R.M[q] ? null : R.H[q]; };
  if (S.relief && S.relief.show !== false && S.relief.items.some(i => i.visible !== false)) { const z = relCache && !relDirty ? look(relCache.R) : typeof RV !== 'undefined' && RV.hf ? look(RV.hf, true) : undefined; if (z != null) return z; }
  return 0; }
function relZOut(x, y) { const z = relZAt(x, y); if (z == null) return null; return z + (S.stock.originZ === 'bottom' ? +S.stock.t || 0 : 0); }
var relCur = () => { const id = S.relSel && relMain(S.relSel); return id && S.relief.items.find(i => i.id === id); };
function relPack(g) { const b = new Uint8Array(g.d.buffer, g.d.byteOffset, g.d.byteLength); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return g.tsig ? { nx: g.nx, ny: g.ny, b64: btoa(s), ts: g.tsig } : { nx: g.nx, ny: g.ny, b64: btoa(s) }; } // ts : signature d'une texture (1.747)
function relUnpack(o) { if (!o || !o.b64) return null; const s = atob(o.b64), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); const g = { nx: o.nx, ny: o.ny, d: new Uint16Array(b.buffer) }; if (o.ts) g.tsig = o.ts; return g; }
// identifiant de la grille d'un relief : change quand la grille est refaite (profil d'un dôme, d'une extrusion…), pour que les vues se mettent à jour
const relGid = (() => { const W = new WeakMap(); let n = 0; return g => { if (!g) return 0; let v = W.get(g); if (!v) { v = ++n; W.set(g, v); } return v; }; })();
function relStore(id, g) { relGrid[id] = g; relSm.delete(id); idbPutImg('rel_' + id, relPack(g)).catch(() => { }); }
// grille lissée (flou en boîte, 2 passes), en Float32 avec NaN pour le vide
function relSrc(it) {
  const g = relGrid[it.id]; if (!g) return null; const cut = it.kind === 'image' ? (+it.cut || 0) / 100 : 0, im = it.kind === 'image' && it.im ? it.im : null, k = it.id + ':' + (it.smooth || 0) + ':' + cut + ':' + relGid(g) + (im ? JSON.stringify(im) : ''); if (relSm.has(it.id) && relSm.get(it.id).k === k) return relSm.get(it.id).f;
  const { nx, ny, d } = g, f = new Float32Array(nx * ny), img = it.kind === 'image'; for (let i = 0; i < f.length; i++) f[i] = d[i] ? (d[i] - 1) / 65534 : img ? 0 : NaN; // image : le transparent compte comme du noir
  if (cut > 0) for (let i = 0; i < f.length; i++) f[i] = Math.max(0, (f[i] - cut) / (1 - cut)); // fond noir : sous le seuil = rien, au-dessus la hauteur repart de zéro
  if (im && +im.dn > 0) relMedian(f, nx, ny, Math.min(3, Math.round(+im.dn))); // 1.772 : réduction du bruit (médiane 3 × 3, 1 à 3 passes), avant l'adoucissement
  const r = Math.round(it.smooth || 0);
  if (r > 0) { const tmp = new Float32Array(f.length); for (let pass = 0; pass < 2; pass++) for (const [A, B, n, m, sa, sb] of [[f, tmp, nx, ny, 1, nx], [tmp, f, ny, nx, nx, 1]]) for (let j = 0; j < m; j++) { const o = j * sb; for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let q = Math.max(0, i - r); q <= Math.min(n - 1, i + r); q++) { const v = A[o + q * sa]; if (v === v) { s += v; c++; } } B[o + i * sa] = A[o + i * sa] === A[o + i * sa] ? s / c : NaN; } } }
  if (im) relImTone(it, f, nx, ny, im);
  relSm.set(it.id, { k, f }); return f;
}
/* 1.650 : socle (mm) sous le relief, pour tous sauf les pièces en deux faces : le haut du relief reste en place, le dessin garde sa hauteur, le socle descend dessous ;
   image : sous la pièce seulement (masque), le fond de l'image reste au bas du socle */
/* 1.658 (issue 96) : précision des reliefs, enregistrée dans le projet : 1 (Standard, 1024 points sur le plus grand côté), 2, 4 ou 8 (8192 points) ;
   STL et reliefs générés refaits depuis leur géométrie, images limitées par leurs propres pixels ; la grille des parcours de relief s'affine aussi */
function relPrecK() { const k = +((typeof S !== 'undefined' && S.relief && S.relief.prec) || 1); return k === 2 || k === 4 || k === 8 ? k : 1; }
function relPrecSet(k) { k = [1, 2, 4, 8].includes(+k) ? +k : 1; if (k === relPrecK()) return; S.relief.prec = k; let n = 0, im = 0;
  for (const it of S.relief.items) { try { if (it.kind === 'stl' && !it.twin && relMesh[it.id]) { rvReraster(it, true); n++; } else if (it.kind === 'gen' && it.gen && it.gen.polys) { relRegen(it); n++; } else if (it.kind === 'image') im++; } catch (e) { console.warn(e); } }
  relDirty = true; relBump(); commit(); S.tps.filter(t => t.type === 'relief' || (t.p && t.p.proj)).forEach(computeTP); renderTpList(); relPanel(true); draw(); rvReq();
  toast(tr('Précision des reliefs : ') + $('#relPrec').selectedOptions[0].textContent + (n ? ' · ' + n + ' ' + tr('relief(s) recalculé(s)') : '') + (im ? ' · ' + tr('images : réimportez-les pour profiter de la nouvelle précision (limitée par leurs pixels)') : '') + (k >= 4 ? ' · ' + tr('calcul plus long et plus de mémoire') : '')); }
function relBase(it) { return !it || it.twin || relTwo(it) ? 0 : Math.max(0, +it.base || 0); }
/* hauteur au-dessus du bas d'un relief (socle compris) pour la valeur v de sa grille, au point (su, sv) de l'image */
function relPrep(it) { const g = relGrid[it.id], b = relBase(it); return { g, b, mk: b > 0 && it.kind === 'image' ? relMaskF(it) : null }; }
function relHt(P, zH, inv, v, su, sv) { let h = zH * (inv ? 1 - v : v); if (P.b > 0 && (!P.mk || relSample(P.mk, P.g.nx, P.g.ny, Math.max(0, Math.min(1, su)), Math.max(0, Math.min(1, sv))) >= 0.5)) h += P.b; return h; }
/* masque d'une image (opaque = 1) adouci sur deux cellules : le contour suit une courbe lisse au lieu des marches des pixels */
const relMaskSm = new Map();
function relMaskF(it) { const g = relGrid[it.id]; if (!g) return null; const cut = it.kind === 'image' ? (+it.cut || 0) / 100 : 0, bt = it.kind === 'image' && it.im && it.im.bg ? +it.im.bgt || 12 : 0, c = relMaskSm.get(it.id); if (c && c.g === g && c.cut === cut && c.bt === bt) return c.f;
  const { nx, ny, d } = g, f = new Float32Array(nx * ny), tmp = new Float32Array(nx * ny), BG = bt ? relBgMask(g, bt) : null; const th = 1 + cut * 65534; for (let i = 0; i < f.length; i++) f[i] = d[i] && (!cut || d[i] > th) && !(BG && BG[i]) ? 1 : 0;
  for (let pass = 0; pass < 2; pass++) for (const [A, B, n, m, sa, sb] of [[f, tmp, nx, ny, 1, nx], [tmp, f, ny, nx, nx, 1]]) for (let j = 0; j < m; j++) { const o = j * sb; for (let i = 0; i < n; i++) { let t = 0, k = 0; for (let q = Math.max(0, i - 2); q <= Math.min(n - 1, i + 2); q++) { t += A[o + q * sa]; k++; } B[o + i * sa] = t / k; } }
  relMaskSm.set(it.id, { g, f, cut, bt }); return f; }
/* ---------- 1.772 : retouches d'une image de relief (idées de scr_gray, de Lionel Rouvarel) : bruit, contours, niveaux, contraste, luminosité, paliers, fond ---------- */
function relImLbl() { const v = id => +$('#rlIm' + id).value, it = relCur(), st = v('St'); $('#rlImBrv').textContent = v('Br'); $('#rlImCtv').textContent = v('Ct'); $('#rlImDnv').textContent = v('Dn'); $('#rlImShv').textContent = v('Sh') + ' %';
  $('#rlImStv').textContent = st >= 2 ? trf('{n} niveaux · {e} mm', { n: st, e: fr((+(it && it.zH) || 0) / (st - 1), 2) }) : tr('aucun'); $('#rlImBgTv').textContent = v('BgT') + ' %'; $('#rlImBgTRow').hidden = !$('#rlImBg').checked; }
function relImUi(it) { const R = $('#rlImRow'); if (!R) return; R.hidden = it.kind !== 'image'; if (R.hidden) return; const im = it.im || {}; $('#rlImBr').value = +im.br || 0; $('#rlImCt').value = +im.ct || 0; $('#rlImLv').checked = !!im.lv; $('#rlImDn').value = +im.dn || 0; $('#rlImSh').value = +im.sh || 0; $('#rlImSt').value = +im.st || 0; $('#rlImBg').checked = !!im.bg; $('#rlImBgT').value = +im.bgt || 12;
  if (Object.keys(im).some(k => im[k] && !(k === 'bgt' && !im.bg))) R.open = true; relImLbl(); }
function relMedian(f, nx, ny, passes) { const t = new Float32Array(f.length), w = new Float32Array(9);
  for (let p = 0; p < passes; p++) { t.set(f); for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { let n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) w[n++] = t[(j + b) * nx + i + a]; for (let x = 1; x < 9; x++) { const v = w[x]; let y = x - 1; while (y >= 0 && w[y] > v) { w[y + 1] = w[y]; y--; } w[y + 1] = v; } f[j * nx + i] = w[4]; } } }
function relImTone(it, f, nx, ny, im) { const M = relMaskF(it), on = i => !M || M[i] >= 0.5, n = f.length;
  if (+im.sh > 0) { const a = +im.sh / 50, b = new Float32Array(n); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0, c = 0; for (let y = Math.max(0, j - 1); y <= Math.min(ny - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(nx - 1, i + 1); x++) { s += f[y * nx + x]; c++; } b[j * nx + i] = s / c; } for (let i = 0; i < n; i++) f[i] += a * (f[i] - b[i]); } // contours : masque flou
  if (im.lv) { const H = new Uint32Array(1024); let tot = 0; for (let i = 0; i < n; i++) if (on(i)) { H[Math.max(0, Math.min(1023, Math.round(f[i] * 1023)))]++; tot++; } let lo = 0, hi = 1023, s = 0; while (lo < 1023 && (s += H[lo]) < tot * 0.005) lo++; s = 0; while (hi > 0 && (s += H[hi]) < tot * 0.005) hi--; if (hi > lo) { const a = lo / 1023, k = 1023 / (hi - lo); for (let i = 0; i < n; i++) f[i] = (f[i] - a) * k; } } // niveaux automatiques : 0,5 % des deux bouts écartés
  const kc = Math.pow(4, (+im.ct || 0) / 100), br = (+im.br || 0) / 200; if (kc !== 1 || br) for (let i = 0; i < n; i++) f[i] = (f[i] - 0.5) * kc + 0.5 + br;
  const st = Math.round(+im.st || 0); for (let i = 0; i < n; i++) { let v = Math.max(0, Math.min(1, f[i])); if (st >= 2) v = Math.round(v * (st - 1)) / (st - 1); f[i] = v; } } // paliers : st niveaux de hauteur, du fond au sommet
// fond : ce qui touche le bord de l'image et a les gris dominants du bord (8 % au moins du pourtour), à la tolérance près (en % de gris)
function relBgMask(g, tol) { const { nx, ny, d } = g, n = nx * ny, B = new Uint8Array(n), k = tol / 100 * 65534, bins = new Map(), border = [];
  for (let i = 0; i < nx; i++) border.push(i, (ny - 1) * nx + i); for (let j = 1; j < ny - 1; j++) border.push(j * nx, j * nx + nx - 1);
  for (const i of border) { if (!d[i]) continue; const b = d[i] >> 11, e = bins.get(b) || [0, 0]; e[0]++; e[1] += d[i]; bins.set(b, e); }
  const pal = [...bins.values()].sort((a, b) => b[0] - a[0]).filter((e, i) => i === 0 || e[0] >= border.length * 0.08).map(e => e[1] / e[0]); const near = v => !v || pal.some(p => Math.abs(v - p) <= k);
  const Q = []; for (const i of border) if (!B[i] && near(d[i])) { B[i] = 1; Q.push(i); }
  while (Q.length) { const i = Q.pop(), x = i % nx, y = (i - x) / nx; for (const j of [x > 0 ? i - 1 : -1, x < nx - 1 ? i + 1 : -1, y > 0 ? i - nx : -1, y < ny - 1 ? i + nx : -1]) if (j >= 0 && !B[j] && near(d[j])) { B[j] = 1; Q.push(j); } }
  return B; }
function relSample(f, nx, ny, u, v) { // u, v dans [0,1] ; bilinéaire, NaN si vide au plus proche
  const X = u * (nx - 1), Y = v * (ny - 1); if (X < 0 || Y < 0 || X > nx - 1 || Y > ny - 1) return NaN;
  const i = Math.min(nx - 2, Math.floor(X)), j = Math.min(ny - 2, Math.floor(Y)), a = X - i, b = Y - j, q = j * nx + i;
  const p00 = f[q], p10 = f[q + 1], p01 = f[q + nx], p11 = f[q + nx + 1];
  if (p00 === p00 && p10 === p10 && p01 === p01 && p11 === p11) return (p00 * (1 - a) + p10 * a) * (1 - b) + (p01 * (1 - a) + p11 * a) * b;
  const n = [[p00, (1 - a) * (1 - b)], [p10, a * (1 - b)], [p01, (1 - a) * b], [p11, a * b]].sort((x, y) => y[1] - x[1])[0][0]; return n;
}
// pièce en deux faces (modèle STL) : le relief garde le dessus du modèle, coupé au plan de joint (face 1) ; un jumeau caché, juste après lui dans la liste, porte le dessous (face 2), calculé depuis le maillage
function relTwo(it) { return !!(it && it.two && !it.twin); }
function relJz(it) { return relTwo(it) ? Math.max(0, Math.min(1, +it.two.jz || 0)) : 0; } // hauteur du plan de joint, 0..1 depuis le bas du modèle
function relZH(it) { const z = +it.zH || 0; if (it && it.twin) { const m = S.relief.items.find(x => x.id === it.twin); return relTwo(m) ? z * relJz(m) : z; } return relTwo(it) ? z * (1 - relJz(it)) : z + relBase(it); } // profondeur du fond (hors du relief) sous le haut du relief : pièce en deux faces, chaque face descend jusqu'au plan de joint
function relMain(id) { const x = id && S.relief.items.find(i => i.id === id); return x && x.twin ? x.twin : id; }
function relTwinOf(it) { return it ? S.relief.items.find(x => x.twin === it.id) || null : null; }
function relTwinSync() {
  const A = S.relief.items; let ch = false;
  for (let k = A.length - 1; k >= 0; k--) { const x = A[k]; if (x.twin && !relTwo(A.find(m => m.id === x.twin))) { A.splice(k, 1); ch = true; } } // jumeau sans relief à deux faces
  for (let k = 0; k < A.length; k++) { const it = A[k]; if (!relTwo(it)) continue; if (it.two.v !== 2 && relMesh[it.id] && typeof stlRaster === 'function') { it.two.v = 2; relTwinRaster(it, true); } /* grilles d'avant 1.597 (coupées au plan de joint) : refaites depuis le maillage */ const tw = relTwinOf(it); if (!tw) continue; const zH = +it.zH || 0;
    if (A[k + 1] !== tw) { A.splice(A.indexOf(tw), 1); A.splice(A.indexOf(it) + 1, 0, tw); ch = true; }
    it.face = 1; Object.assign(tw, { kind: 'stl', face: 2, name: it.name, x: it.x, y: it.y, w: it.w, h: it.h, rot: it.rot || 0, rx: it.rx, ry: it.ry, orient: it.orient, nat: it.nat, tris: it.tris, visible: it.visible, mode: it.mode || 'add', smooth: it.smooth || 0, invert: false, clip: it.clip ? it.clip.slice() : undefined, zH, top: S.stock.t - (+it.top || 0) - zH }); } // dessous sur toute la hauteur du modèle : la face 2 va chercher le dessous même au-dessus du plan de joint (manche de cuillère)
  return ch;
}
// rastérise les deux faces depuis le maillage (crée le jumeau au besoin) ; plan de joint automatique (section la plus large) tant qu'on ne l'a pas déplacé
const relUc = {}; // contre-dépouilles par relief : { nx, ny, u (bit 1 = dessus, 2 = dessous) }
function relTwinRaster(it, final, R) { const T = relMesh[it.id]; if (!T || !relTwo(it)) return null;
  R = R || stlRaster(T, it.orient || 'z', it.rx, it.ry, relJz(it), it.slc); if (!it.two.user && Math.abs(R.auto - relJz(it)) > 1e-3) { it.two.jz = +R.auto.toFixed(4); R = stlRaster(T, it.orient || 'z', it.rx, it.ry, relJz(it), it.slc); }
  let tw = relTwinOf(it); if (!tw) { tw = { id: it.id + 'f2', twin: it.id }; S.relief.items.splice(S.relief.items.indexOf(it) + 1, 0, tw); } relTwinSync();
  relUc[it.id] = { nx: R.g.nx, ny: R.g.ny, u: R.uc, jz: relJz(it), auto: R.auto };
  if (final) { relStore(it.id, R.g); relStore(tw.id, R.g2); } else { relGrid[it.id] = R.g; relSm.delete(it.id); relGrid[tw.id] = R.g2; relSm.delete(tw.id); } return R; }
// composition sur le brut : H (mm, au-dessus de la base 0), grille de pas « cell »
// élément lié à une image du dessin : il en reprend le cadre
function relLinked(it) { return it.kind === 'image' && it.src && it.linked !== false && imgById(it.src) ? imgById(it.src) : null; }
function relSyncLinks() { if (typeof relSweepSync === 'function') relSweepSync(); relTwinSync(); if (typeof texSync === 'function') texSync(); /* 1.747 : textures */ for (const it of S.relief.items) { const im = relLinked(it); if (im) { it.x = im.x; it.y = im.y; it.w = im.w; it.h = im.h; it.rot = im.rot || 0; it.fx = !!im.fx; it.fy = !!im.fy; } } }
function relBox(it) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of imgFrame(it).corners) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; }
// hauteurs absolues (0 = dessus du brut) : chaque élément est placé dans le brut par « haut du brut → haut du relief » (top) et son épaisseur zH
// face des reliefs (double face) : RELQ null = affichage (face choisie dans « Face affichée ») ; { face: 0 } = tous ; { face: 1|2, flip } = calcul d'un parcours de cette face (flip : repère de la face 2, retourné)
var RELQ = null;
/* ---------------- 1.627 (issue 76) : groupes de reliefs ---------------- */
function relGroups() { return S.relief.groups || (S.relief.groups = []); }
function relGrpOf(it) { return it && it.grp ? (S.relief.groups || []).find(g => g.id === it.grp) || null : null; }
function relGrpDz(it) { const g = !it.twin && relGrpOf(it); return g ? +g.dz || 0 : 0; }
function relGrpMembers(g) { return S.relief.items.filter(i => i.grp === g.id && !i.twin); }
/* groupe : décalage dz = la surface du groupe monte (ou descend) de dz */
function relCombG(cur, m, h, gb, gt, dz) { return cur !== cur ? (m === 'sub' ? gt - h : gb + h) + dz : m === 'sub' ? cur - h + dz : m === 'max' ? Math.max(cur, gb + h + dz) : m === 'min' ? Math.min(cur, gb + h + dz) : cur + h + dz; }
function relComb(cur, m, h, bot, topZ, w) { return cur !== cur ? (m === 'sub' ? topZ - h : bot + h) : m === 'sub' ? cur - h : m === 'max' ? Math.max(cur, bot + h) : m === 'min' ? Math.min(cur, bot + h) : m === 'blend' ? cur + (bot + h - cur) * w : cur + h; }
function relGrpClean() { const A = S.relief.items; S.relief.groups = relGroups().filter(g => A.some(i => i.grp === g.id && !i.twin)); for (const i of A) if (i.grp && !relGrpOf(i)) delete i.grp; }
function relGrpDone() { relGrpClean(); relBump(); relDirty = true; commit(false); relPanel(); draw(); }
function relGroup(ids) {
  const A = S.relief.items, its = [...new Set((ids || relSelIds()).map(relMain))].map(id => A.find(i => i.id === id)).filter(Boolean);
  if (its.length < 2) { toast(tr('Sélectionnez au moins deux reliefs (Maj + clic dans la vue, ou dans la liste), puis Grouper.')); return; }
  if (new Set(its.map(relFace)).size > 1) { toast(tr('Les reliefs d’un groupe doivent être usinés sur la même face.')); return; }
  const g = { id: uid(), name: trf('Groupe {n}', { n: relGroups().length + 1 }), mode: 'add', dz: 0, visible: true, open: true };
  its.forEach(i => { i.grp = g.id; }); relGroups().push(g);
  const first = Math.min(...its.map(i => A.indexOf(i))), out = []; A.forEach((i, k) => { if (k === first) out.push(...A.filter(x => its.includes(x))); else if (!its.includes(i)) out.push(i); }); S.relief.items = out; relTwinSync(); /* le groupe à la place de son premier relief */
  relGrpDone(); relGrpSel(g); toast(trf('Groupe créé ({n} reliefs) : il se déplace d’un bloc ; cliquez un relief dans la liste pour le modifier seul.', { n: its.length })); }
function relUngroup(gid) { const g = relGroups().find(x => x.id === (gid || S.ui.relGrp || (relGrpOf(relCur()) || {}).id)); if (!g) { toast(tr('Ce relief n’est pas dans un groupe.')); return; } const n = relGrpMembers(g).length; for (const i of S.relief.items) if (i.grp === g.id) delete i.grp; S.ui.relGrp = null; relMulti.clear(); relGrpDone(); toast(trf('Groupe défait : {n} reliefs.', { n })); }
function relGrpCtx() { return curTab === 'relief' && !S.sel.size && (S.ui.relGrp || relSelIds().length > 0); }
function relGrpSel(g) { const M = relGrpMembers(g); if (!M.length) return; RXF = false; relMulti.clear(); M.forEach(i => relMulti.add(i.id)); S.relSel = null; S.ui.relGrp = g.id; S.sel.clear(); S.selDim = null; if (S.imgSel) { S.imgSel = null; renderImgPanel(); } renderSel(); relPanel(); dRefresh(); draw(); } /* groupe choisi : son panneau, tous ses reliefs entourés */
function relGrpBox(g) { const M = relGrpMembers(g); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const it of M) { const b = relBox(it); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); } return [x0, y0, x1, y1]; }
/* rotation ou échelle du groupe entier, autour du centre de son cadre */
function relGrpXf(g, ang, k, zf = true, piv = null) { const b = relGrpBox(g), c = piv || [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], a = ang * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
  for (const it of relGrpMembers(g)) { const dx = (it.x - c[0]) * k, dy = (it.y - c[1]) * k; it.x = c[0] + dx * cs - dy * sn; it.y = c[1] + dx * sn + dy * cs; if (ang) it.rot = ((((+it.rot || 0) + ang) % 360) + 540) % 360 - 180; if (k !== 1) { it.w *= k; it.h *= k; if (zf) it.zH = (+it.zH || 0) * k; } }
  relTwinSync(); relGrpDone(); }
/* fusionner : le groupe devient un seul relief (image), calculé comme il apparaît ; ses reliefs ne sont plus modifiables séparément (Ctrl+Z annule) */
function relGrpMerge(g) { const M = relGrpMembers(g); if (!M.length) return; if (M.some(i => !relGrid[i.id])) { toast(tr('Relief encore en chargement.')); return; }
  if (!confirm(trf('Fusionner les {n} reliefs du groupe « {g} » en un seul relief ? Ils ne seront plus modifiables séparément (Ctrl+Z annule).', { n: M.length, g: g.name }))) return;
  const ids = M.map(i => i.id), sv = g.mode, svz = g.dz; g.mode = 'add'; g.dz = 0; let R;
  try { R = relWith(relFace(M[0]), false, () => relOnly(i => ids.includes(i.id), () => reliefCompose(w => Math.max(0.05, Math.max(w, 1) / 1023), true, ids, false, true))); } finally { g.mode = sv; g.dz = svz; }
  if (!R) return; let lo = Infinity, hi = -Infinity; for (let q = 0; q < R.H.length; q++) if (R.M[q]) { lo = Math.min(lo, R.H[q]); hi = Math.max(hi, R.H[q]); } if (!(hi > lo)) { lo = Math.min(lo, hi - 0.05); }
  const rg = hi - lo, d = new Uint16Array(R.nx * R.ny); for (let j = 0; j < R.ny; j++) for (let i = 0; i < R.nx; i++) { const q = j * R.nx + i, qd = (R.ny - 1 - j) * R.nx + i; d[qd] = R.M[q] ? 1 + Math.round((R.H[q] - lo) / rg * 65534) : 0; }
  const A = S.relief.items, at = A.indexOf(M[0]), nw = { kind: 'fused', name: g.name, x: R.ox + R.dw / 2, y: R.oy + R.dh / 2, w: R.dw, h: R.dh, rot: 0, zH: +rg.toFixed(4), top: +(-hi).toFixed(4), z0: 0, invert: false, smooth: 0, mode: g.mode === 'blend' ? 'add' : g.mode, visible: true, face: relFace(M[0]) };
  const dz = +g.dz || 0; if (dz) nw.top = +(nw.top - dz).toFixed(4);
  S.relief.items = A.filter(i => !ids.includes(i.id) && !ids.includes(i.twin)); for (const tp of S.tps) if (Array.isArray(tp.relIds)) tp.relIds = tp.relIds.filter(id => !ids.includes(id));
  nw.id = 'r' + Math.random().toString(36).slice(2, 9); relStore(nw.id, { nx: R.nx, ny: R.ny, d }); S.relief.items.splice(Math.max(0, Math.min(at, S.relief.items.length)), 0, nw); /* un seul pas d'annulation */
  S.ui.relGrp = null; relMulti.clear(); S.relSel = nw.id; relGrpDone(); toast(trf('Groupe fusionné en un seul relief : « {n} ».', { n: nw.name })); }
function relFace(it) { return it && it.face === 2 ? 2 : 1; }
function relWith(face, flip, fn) { const o = RELQ; RELQ = { face, flip: !!flip }; try { return fn(); } finally { RELQ = o; } }
function relIn(it) { if (!it.visible) return false; if (it.grp) { const g = relGrpOf(it); if (g && g.visible === false) return false; } const f = RELQ ? RELQ.face : (S.ui.faceView === '1' || S.ui.faceView === '2' ? +S.ui.faceView : 0); return !f || relFace(it) === f; }
function reliefCompose(cell, wantMask, maskIds, ext, tight, skipIds) { /* skipIds : reliefs ignorés par ce calcul (absents de la surface) */
  relSyncLinks();
  const st = S.stock; let X0 = 0, Y0 = 0, X1 = st.w, Y1 = st.h;
  if (tight) { X0 = Y0 = Infinity; X1 = Y1 = -Infinity; for (const it of S.relief.items) { if (!relIn(it) || !relGrid[it.id]) continue; const r = (it.rot || 0) * Math.PI / 180, ex = Math.abs(Math.cos(r)) * it.w / 2 + Math.abs(Math.sin(r)) * it.h / 2, ey = Math.abs(Math.sin(r)) * it.w / 2 + Math.abs(Math.cos(r)) * it.h / 2; X0 = Math.min(X0, it.x - ex); Y0 = Math.min(Y0, it.y - ey); X1 = Math.max(X1, it.x + ex); Y1 = Math.max(Y1, it.y + ey); } if (!(X1 > X0)) { X0 = 0; Y0 = 0; X1 = st.w; Y1 = st.h; } else if (typeof cell === 'function') cell = cell(X1 - X0, Y1 - Y0); }
  if (ext) for (const it of S.relief.items) { if (!relIn(it) || !relGrid[it.id]) continue; const r = (it.rot || 0) * Math.PI / 180, ex = Math.abs(Math.cos(r)) * it.w / 2 + Math.abs(Math.sin(r)) * it.h / 2, ey = Math.abs(Math.sin(r)) * it.w / 2 + Math.abs(Math.cos(r)) * it.h / 2; X0 = Math.min(X0, it.x - ex); Y0 = Math.min(Y0, it.y - ey); X1 = Math.max(X1, it.x + ex); Y1 = Math.max(Y1, it.y + ey); } // affichage : aussi la partie hors du brut
  if (ext) while (((X1 - X0) / cell + 1) * ((Y1 - Y0) / cell + 1) > 4e6) cell *= 1.25;
  const DW = X1 - X0, DH = Y1 - Y0, nx = Math.max(2, Math.round(DW / cell) + 1), ny = Math.max(2, Math.round(DH / cell) + 1), cx = DW / (nx - 1), cy = DH / (ny - 1), H = new Float32Array(nx * ny).fill(NaN), Mk = wantMask ? new Uint8Array(nx * ny) : null, BT = wantMask ? new Float32Array(nx * ny).fill(Infinity) : null; /* BT : bas du relief qui couvre chaque case (vue 3D : chaque relief est une plaque de sa propre épaisseur) */ let ZM = null, ZPL = null;
  const put = (it, H) => { const f = relSrc(it), g = relGrid[it.id]; if (!f) return;
    const pm = relTwo(it) ? it : it.twin ? S.relief.items.find(x => x.id === it.twin) : null, pt = pm && relTwo(pm) ? S.relief.items.find(x => x.twin === pm.id) : null, pf1 = pt && relSrc(pm), pf2 = pt && relSrc(pt), pg = pt && relGrid[pm.id]; // pièce en deux faces : milieu de son épaisseur, pour prolonger le joint autour d'elle
    if (pf1 && pf2 && pg && !ZM) { ZM = new Float32Array(nx * ny).fill(NaN); ZPL = []; } if (pf1 && pf2 && pg) ZPL.push({ m: pm, zp: -(+pm.top || 0) - relZH(pm), tw: !!it.twin });
    const r = (it.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), hw = it.w / 2, hh = it.h / 2, ex = Math.abs(cs) * hw + Math.abs(sn) * hh, ey = Math.abs(sn) * hw + Math.abs(cs) * hh;
    const i0 = Math.max(0, Math.floor((it.x - ex - X0) / cx)), i1 = Math.min(nx - 1, Math.ceil((it.x + ex - X0) / cx)), j0 = Math.max(0, Math.floor((it.y - ey - Y0) / cy)), j1 = Math.min(ny - 1, Math.ceil((it.y + ey - Y0) / cy));
    const zH = +it.zH || 0, topZ = -(+it.top || 0), PR = relPrep(it), bot = topZ - zH - PR.b, inv = !!it.invert, mode = it.mode || 'add', CL = relClipMask(it, i0, i1, j0, j1, cx, cy, X0, Y0), cw = i1 - i0 + 1, fe = Math.max(1e-6, 0.2 * Math.min(hw, hh));
    for (let j = j0; j <= j1; j++) { const dy = Y0 + j * cy - it.y; for (let i = i0; i <= i1; i++) { const dx = X0 + i * cx - it.x, lu = dx * cs + dy * sn, lv = -dx * sn + dy * cs; if (Math.abs(lu) > hw || Math.abs(lv) > hh) continue; if (CL && !CL[(j - j0) * cw + (i - i0)]) continue;
      const su = it.fx ? 0.5 - lu / it.w : lu / it.w + 0.5, sv = it.fy ? 0.5 + lv / it.h : 0.5 - lv / it.h, v = relSample(f, g.nx, g.ny, su, sv); /* 1.712 : miroir horizontal (fx) / vertical (fy) */ if (v !== v) continue;
      if (pf1 && pf2 && pg) { const a = relSample(pf1, pg.nx, pg.ny, su, sv), b = relSample(pf2, pg.nx, pg.ny, su, sv), zH2 = +pm.zH || 0, t2 = +pm.top || 0; if (a === a && b === b) ZM[j * nx + i] = ((-t2 - zH2 + a * zH2) + (-t2 - b * zH2)) / 2; } const h = relHt(PR, zH, inv, v, su, sv), q = j * nx + i, cur = H[q];
      if (Mk && (!maskIds || maskIds.includes(it.id)) && (it.kind !== 'image' || relSample(relMaskF(it), g.nx, g.ny, Math.max(0, Math.min(1, su)), Math.max(0, Math.min(1, sv))) >= 0.5)) { Mk[q] = 1; if (bot + relGrpDz(it) < BT[q]) BT[q] = bot + relGrpDz(it); }
      let w = 0; if (mode === 'blend') { const t = Math.min(1, Math.min(hw - Math.abs(lu), hh - Math.abs(lv)) / fe); w = 0.5 * t * t * (3 - 2 * t); } // mélanger : moyenne des deux reliefs, fondue vers les bords
      H[q] = relComb(cur, mode, h, bot, topZ, w); } }
  };
  /* 1.627 (issue 76) : un groupe se combine d'abord en lui-même, puis son résultat avec ce qui est avant lui dans la liste, selon le mode et le décalage du groupe */
  const okIt = it => relIn(it) && !(skipIds && skipIds.includes(it.id)), done = new Set();
  for (const it of S.relief.items) { if (!okIt(it)) continue; const G = !it.twin && relGrpOf(it); if (!G) { put(it, H); continue; } if (done.has(G.id)) continue; done.add(G.id);
    const mem = S.relief.items.filter(x => x.grp === G.id && !x.twin && okIt(x) && relSrc(x)); if (!mem.length) continue; const HG = new Float32Array(nx * ny).fill(NaN); for (const m of mem) put(m, HG);
    const gb = Math.min(...mem.map(m => -(+m.top || 0) - relZH(m))), gt = Math.max(...mem.map(m => -(+m.top || 0))), dz = +G.dz || 0, gm = G.mode || 'add';
    for (let q = 0; q < HG.length; q++) { const v = HG[q]; if (v === v) H[q] = relCombG(H[q], gm, v - gb, gb, gt, dz); } }
  // fond (zones sans relief) : le bas le plus bas des éléments
  let base = Infinity; for (const it of S.relief.items) if (relIn(it) && relGrid[it.id] && !(skipIds && skipIds.includes(it.id))) base = Math.min(base, -(+it.top || 0) - relZH(it) + relGrpDz(it)); if (base === Infinity) base = 0;
  const EMP = ZM ? new Uint8Array(nx * ny) : null; if (EMP) for (let i = 0; i < H.length; i++) if (H[i] !== H[i]) EMP[i] = 1;
  let mx = -Infinity, mn = Infinity; for (let i = 0; i < H.length; i++) { if (H[i] !== H[i]) H[i] = base; if (H[i] > mx) mx = H[i]; if (H[i] < mn) mn = H[i]; }
  if (ZM) { /* pièce en deux faces : autour d'elle, le joint suit le bord de la pièce (milieu de son épaisseur au plus près) ; chaque face descend jusqu'à ce bord s'il est plus loin que le plan de joint, les deux coupes se recouvrent : la pièce plus basse que le plan est finie jusqu'à son bord (cuillère : palette sous le plan, manche au-dessus) */
    const zp = ZPL[0].zp, f2 = ZPL[0].tw, R0 = Math.ceil(25 / Math.min(cx, cy)), D = new Int32Array(nx * ny).fill(-1), Q = new Int32Array(nx * ny); let qh = 0, qt = 0;
    for (let q = 0; q < ZM.length; q++) { if (ZM[q] !== ZM[q]) continue; const i = q % nx, j = (q / nx) | 0; if ((i > 0 && EMP[q - 1]) || (i < nx - 1 && EMP[q + 1]) || (j > 0 && EMP[q - nx]) || (j < ny - 1 && EMP[q + nx])) { D[q] = 0; Q[qt++] = q; } }
    while (qh < qt) { const q = Q[qh++], i = q % nx, j = (q / nx) | 0, d = D[q] + 1; if (d > R0) continue; for (const r of [i > 0 ? q - 1 : -1, i < nx - 1 ? q + 1 : -1, j > 0 ? q - nx : -1, j < ny - 1 ? q + nx : -1]) { if (r < 0 || !EMP[r] || D[r] >= 0) continue; D[r] = d; ZM[r] = ZM[q]; Q[qt++] = r; } }
    for (let q = 0; q < ZM.length; q++) { if (!EMP[q] || D[q] < 1) continue; const ze = ZM[q]; if (!f2) { const fl = Math.min(zp, ze); if (fl < H[q]) H[q] = fl; } else { const fl = -S.stock.t - Math.max(zp, ze); if (fl < H[q]) H[q] = fl; } if (H[q] < mn) mn = H[q]; } }
  for (const it of S.relief.items) { if (!relIn(it) || !relGrid[it.id] || (skipIds && skipIds.includes(it.id))) continue; const m = relTabsOf(it); if (!m) continue; const tt = (+m.tabs.t || 2) / 2; // ponts d'attache : matière gardée sur leur épaisseur, centrée dans la pièce à son bord ; hors du masque, la limite « contour du modèle » reste la pièce
    for (const T of relTabRects(m)) { const lvl = it.twin ? -S.stock.t - (T.z - tt) : T.z + tt; let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity; for (const [d, e] of [[T.d0, -T.h], [T.d0, T.h], [T.d1, -T.h], [T.d1, T.h]]) { const x = T.c[0] + T.n[0] * d + T.t[0] * e, y = T.c[1] + T.n[1] * d + T.t[1] * e; a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); }
      for (let j = Math.max(0, Math.floor((b0 - Y0) / cy)); j <= Math.min(ny - 1, Math.ceil((b1 - Y0) / cy)); j++) for (let i = Math.max(0, Math.floor((a0 - X0) / cx)); i <= Math.min(nx - 1, Math.ceil((a1 - X0) / cx)); i++) { const px = X0 + i * cx - T.c[0], py = Y0 + j * cy - T.c[1], d = px * T.n[0] + py * T.n[1], e = px * T.t[0] + py * T.t[1]; if (d < T.d0 || d > T.d1 || Math.abs(e) > T.h) continue; const q = j * nx + i; if (H[q] < lvl) { H[q] = lvl; if (lvl > mx) mx = lvl; } } } }
  if (RELQ && RELQ.flip && !ext && !tight) { // face 2 : grille dans le repère de la pièce retournée (comme les vecteurs, flipPt)
    const fy = st.flip === 'y', mir = A => { if (!A) return; const B = A.slice(); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) A[j * nx + i] = fy ? B[j * nx + (nx - 1 - i)] : B[(ny - 1 - j) * nx + i]; }; mir(H); mir(Mk); mir(BT); }
  return { nx, ny, cx, cy, H, M: Mk, BT, max: mx, min: mn, base, ox: X0, oy: Y0, dw: DW, dh: DH };
}
function relClipSig(it) { if (!it.clip) return ''; let h = 0; for (const id of it.clip) { const x = shapeById(id); if (!x || !x.pts) continue; h += x.pts.length * 7.3; for (const q of x.pts) h += q[0] * 1.37 + q[1] * 2.11; } return it.clip.join(',') + ':' + h.toFixed(4); }
// limite d'un relief par des vecteurs fermés : masque (pair-impair, les formes intérieures font des trous) sur la fenêtre de la grille
function relClipMask(it, i0, i1, j0, j1, cx, cy, ox = 0, oy = 0) {
  if (!it.clip || !it.clip.length) return null; const sh = it.clip.map(id => shapeById(id)).filter(x => x && x.closed && x.pts && x.pts.length > 2); if (!sh.length) return null;
  const w = i1 - i0 + 1, h = j1 - j0 + 1; if (w < 1 || h < 1) return null; const cv = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(w, h); cv.width = w; cv.height = h; const g = cv.getContext('2d'); /* OffscreenCanvas dans le calcul en tâche de fond (pas de document) */
  g.beginPath(); for (const x of sh) { x.pts.forEach((q, k) => { const X = (q[0] - ox) / cx - i0 + 0.5, Y = (q[1] - oy) / cy - j0 + 0.5; k ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); } g.fillStyle = '#000'; g.fill('evenodd');
  const d = g.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h); for (let k = 0; k < m.length; k++) m[k] = d[k * 4 + 3] >= 128 ? 1 : 0; return m;
}
// aperçu 2D : ombrage sous le dessin
// déplacement d'un relief : le reste est figé et l'élément déplacé est affiché décalé, sans recalcul ; calcul complet au lâcher
let RELDRAG = null;
function relDragBegin(it) { const d0 = RELDRAG; if (d0) { if (!d0.q) { clearTimeout(d0.rt); d0.rt = setTimeout(() => relDragFine(d0), 350); } return; } if (!it || (it.clip && it.clip.length) || relLinked(it)) return; RELDRAG = { id: it.id, x0: it.x, y0: it.y, t0: +it.top || 0, q: 0 }; }
/* couches préparées dès l'appui : la pièce suit la souris dès le premier mouvement */
function relDragPrep(it) { relDragEnd(); relDragBegin(it); const d = RELDRAG; if (!d) return; const ids = S.relief.show !== false ? S.relief.items.filter(i => i.visible && relGrid[i.id] && (i.kind === 'stl' || i.kind === 'gen' || i.kind === 'tex' || i.kind === 'fused' || (i.kind === 'image' && !relLinked(i)))).map(i => i.id) : []; if (ids.length && VIEWS.d2) relDrag2D(ids); if (typeof rvSync === 'function') rvSync(); }
/* départ immédiat avec des couches grossières ; affinées dès que la souris marque une pause */
function relDragFine(d) { if (RELDRAG !== d || d.q) return; d.q = 1; d.l2 = null; if (typeof RV !== 'undefined' && RV.dm) { for (const m of [RV.dm.a, RV.dm.b]) if (m) RV.gl.deleteVertexArray(m.vao); RV.dm = null; } draw(); if (typeof rvReq === 'function') rvReq(); }
function relDragEnd() { const d = RELDRAG; if (!d) return; clearTimeout(d.rt); RELDRAG = null; if (typeof RV !== 'undefined' && RV.dm) { for (const m of [RV.dm.a, RV.dm.b]) if (m) RV.gl.deleteVertexArray(m.vao); RV.dm = null; } const it = S.relief.items.find(i => i.id === d.id); if (!it || (it.x === d.x0 && it.y === d.y0 && (+it.top || 0) === d.t0)) return; /* simple clic : rien à recalculer */ relDirty = true; drawRelief.last = 0; drawRelief.t1 = 0; if (typeof RV !== 'undefined') { RV.lastBuild = 0; RV.lastEnd = 0; } }
function relOnly(pred, fn) { const its = S.relief.items, sv = its.map(i => i.visible), d = RELDRAG, m = d && its.find(i => i.id === d.id), p = m && [m.x, m.y, m.top]; its.forEach(i => { if (!pred(i)) i.visible = false; }); if (m) { m.x = d.x0; m.y = d.y0; m.top = d.t0; } /* couches calculées à la position de départ, décalées ensuite à l'affichage */ try { return fn(); } finally { its.forEach((i, k) => { i.visible = sv[k]; }); if (m) { m.x = p[0]; m.y = p[1]; m.top = p[2]; } } }
function relShade(R, cv, min, max) {
  const { nx, ny, cx, cy, H } = R; cv = cv || document.createElement('canvas'); cv.width = nx; cv.height = ny;
  const g = cv.getContext('2d'), im = g.createImageData(nx, ny), span = Math.max(1e-6, max - min), L = v3n([-0.5, 0.6, 0.62]);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, hx = (H[j * nx + Math.min(nx - 1, i + 1)] - H[j * nx + Math.max(0, i - 1)]) / (2 * cx), hy = (H[Math.min(ny - 1, j + 1) * nx + i] - H[Math.max(0, j - 1) * nx + i]) / (2 * cy), n = v3n([-hx, -hy, 1]);
    const sh = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]), lv = 0.35 + 0.65 * (H[q] - min) / span, c = Math.round(255 * Math.min(1, 0.25 + 0.75 * sh) * (0.55 + 0.45 * lv)), o = ((ny - 1 - j) * nx + i) * 4;
    im.data[o] = c; im.data[o + 1] = Math.round(c * 0.96); im.data[o + 2] = Math.round(c * 0.9); im.data[o + 3] = R.M[q] ? 235 : 0; }
  g.putImageData(im, 0, 0); return cv;
}
function relDrag2D(ids) {
  const d = RELDRAG, it = S.relief.items.find(i => i.id === d.id); if (!it) { RELDRAG = null; return null; }
  if (!d.l2) { const b = d.q ? [250000, 400000, 600000][relLevel()] : 90000, cf = (w, h) => Math.max(0.015, Math.sqrt(w * h / b)), oth = ids.filter(i => i !== d.id), mk = (pred, mids) => mids.length ? relOnly(pred, () => reliefCompose(cf, true, mids, true, true)) : null;
    const A = mk(i => i.id !== d.id, oth), B = mk(i => i.id === d.id, ids.includes(d.id) ? [d.id] : []), min = Math.min(A ? A.min : Infinity, B ? B.min : Infinity), max = Math.max(A ? A.max : -Infinity, B ? B.max : -Infinity);
    d.l2 = [A && { R: A, cv: relShade(A, null, min, max) }, B && { R: B, cv: relShade(B, null, min, max) }]; }
  const [A, B] = d.l2, out = []; if (A) out.push([A, 0, 0]); if (B) out.push([B, it.x - d.x0, it.y - d.y0]); return out;
}
// aperçu 2D : ombrage sous le dessin
function drawRelief(C) {
  const shownIds = S.relief && S.relief.show !== false ? S.relief.items.filter(i => i.visible && relGrid[i.id] && (i.kind === 'stl' || i.kind === 'gen' || i.kind === 'tex' || i.kind === 'fused' || (i.kind === 'image' && !relLinked(i)))).map(i => i.id) : [];
  if (!shownIds.length) return;
  const sk = S.stock.w + 'x' + S.stock.h + 'x' + S.stock.t + (S.ui.faceView || 'all') + S.relief.items.map(relFace).join(''), now = performance.now(), lay = RELDRAG ? relDrag2D(shownIds) : null;
  if (!lay && relDirty && relCache && relCache.sk === sk && now - (drawRelief.t1 || 0) < Math.max(60, drawRelief.cost || 0)) { if (!drawRelief.th) drawRelief.th = setTimeout(() => { drawRelief.th = 0; draw(); }, Math.max(60, drawRelief.cost || 0)); } // recalcul au plus une fois par intervalle : l'image précédente reste affichée entre-temps
  else if (!lay && (relDirty || !relCache || relCache.sk !== sk)) { // image d'ombrage limitée à l'emprise des reliefs (fine même sur un grand brut)
    const rapid = now - (drawRelief.last || 0) < 300, R = reliefCompose((w, h) => Math.max(0.015, Math.sqrt(w * h / (rapid ? 300000 : [400000, 1500000, 3000000][relLevel()]))), true, shownIds, true, true), cv = relShade(R, relCache && relCache.cv, R.min, R.max);
    relCache = { cv, R, sk }; relDirty = false; drawRelief.last = now; drawRelief.t1 = performance.now(); drawRelief.cost = drawRelief.t1 - now; clearTimeout(drawRelief.fine); if (rapid) drawRelief.fine = setTimeout(() => { drawRelief.last = 0; relDirty = true; draw(); }, 320); /* pendant une manipulation : image plus grossière, affinée à l'arrêt */
  }
  ctx.save(); ctx.imageSmoothingEnabled = true; if (!$('#tpWin').hidden && (S.form || {}).type !== 'relief') ctx.globalAlpha = 0.3;
  for (const [Ly, dx, dy] of lay || [[relCache, 0, 0]]) { const Rc = Ly.R; ctx.drawImage(Ly.cv, sx(Rc.ox + dx), sy(Rc.oy + Rc.dh + dy), Rc.dw * S.view.s, Rc.dh * S.view.s); }
  ctx.restore();
  const it = curTab === 'relief' && S.ui.tool !== 'select' && relCur(); if (it) { const f = imgFrame(it), cs = f.corners.map(q => [sx(q[0]), sy(q[1])]); ctx.save(); ctx.strokeStyle = C.acc; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.beginPath(); cs.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.stroke(); ctx.restore(); }
  relSwDraw(C);
}
function relSummary() { const el = $('#relSum'); if (!el) return; const n = S.relief.items.length; if (!n) { el.textContent = tr('Aucun relief : importez un STL ou créez-en un à partir du dessin.'); return; } const R = reliefCompose(Math.max(1, Math.max(S.stock.w, S.stock.h) / 200)), dep = -R.min; const out = S.relief.items.some(i => { if (!i.visible) return false; const r = (i.rot || 0) * Math.PI / 180, ex = Math.abs(Math.cos(r)) * i.w / 2 + Math.abs(Math.sin(r)) * i.h / 2, ey = Math.abs(Math.sin(r)) * i.w / 2 + Math.abs(Math.cos(r)) * i.h / 2; return i.x - ex < -0.01 || i.y - ey < -0.01 || i.x + ex > S.stock.w + 0.01 || i.y + ey > S.stock.h + 0.01; }); el.textContent = trf('{n} élément(s) · profondeur du relief {d} mm (brut {t} mm).', { n, d: fr(dep, 2), t: fr(S.stock.t, 1) }) + (dep > S.stock.t + 1e-6 ? ' ⚠ ' + tr('Le relief dépasse l’épaisseur du brut : il sera coupé au fond. Augmentez l’épaisseur du brut (onglet Projet) ou réduisez l’épaisseur du relief.') : '') + (out ? ' ⚠ ' + tr('Un relief déborde du brut : la partie en dehors ne sera pas usinée.') : ''); el.classList.toggle('bad', dep > S.stock.t + 1e-6 || out); }
function relBump() { S.relief.ver = (S.relief.ver || 0) + 1; if (typeof renderTpList === 'function') renderTpList(); }
function relAdd(it, g) { if (it.top === undefined) it.top = 0; if (it.face === undefined) it.face = S.ui.faceView === '2' ? 2 : 1; relBump(); if (typeof RV !== 'undefined') RV.fitted = false; it.id = 'r' + Math.random().toString(36).slice(2, 9); relStore(it.id, g); S.relief.items.push(it); S.relSel = it.id; relDirty = true; commit(false); relPanel(); setTab('relief'); draw(); }
/* 1.745 : icônes redessinées — gris : reliefs du dessus de la liste, orange : cette forme, trait : résultat, pointillés : ce qui n’est pas gardé */
const REL_MODES = {"add": ["Ajouter", "Ajouter : la forme s’empile sur les reliefs placés avant elle dans la liste (les hauteurs s’additionnent).", "<svg viewBox=\"0 0 64 36\" width=\"46\" height=\"26\" aria-hidden=\"true\"><path d=\"M4 32 L4.5 31.8 L5 31.2 L5.5 30.3 L6 29.2 L6.5 28 L7 26.8 L7.5 25.7 L8 24.8 L8.5 24.2 L9 24 L55 24 L55.5 24.2 L56 24.8 L56.5 25.7 L57 26.8 L57.5 28 L58 29.2 L58.5 30.3 L59 31.2 L59.5 31.8 L60 32 L4 32Z\" fill=\"#9c978b\" fill-opacity=\"1\" stroke=\"none\"/><path d=\"M4 32 L4.5 31.8 L5 31.2 L5.5 30.3 L6 29.2 L6.5 28 L7 26.8 L7.5 25.7 L8 24.8 L8.5 24.2 L9 24 L19 24 L19.5 19.3 L20 17.5 L20.5 16.1 L21 14.9 L21.5 14 L22 13.1 L22.5 12.4 L23 11.7 L23.5 11.1 L24 10.6 L24.5 10.1 L25 9.7 L25.5 9.3 L26 8.9 L26.5 8.6 L27 8.3 L27.5 8.1 L28 7.8 L28.5 7.6 L29 7.5 L29.5 7.3 L30 7.2 L30.5 7.1 L31 7.1 L31.5 7 L32.5 7 L33 7.1 L33.5 7.1 L34 7.2 L34.5 7.3 L35 7.5 L35.5 7.6 L36 7.8 L36.5 8.1 L37 8.3 L37.5 8.6 L38 8.9 L38.5 9.3 L39 9.7 L39.5 10.1 L40 10.6 L40.5 11.1 L41 11.7 L41.5 12.4 L42 13.1 L42.5 14 L43 14.9 L43.5 16.1 L44 17.5 L44.5 19.3 L45 24 L55 24 L55.5 24.2 L56 24.8 L56.5 25.7 L57 26.8 L57.5 28 L58 29.2 L58.5 30.3 L59 31.2 L59.5 31.8 L60 32 L60 32 L59.5 31.8 L59 31.2 L58.5 30.3 L58 29.2 L57.5 28 L57 26.8 L56.5 25.7 L56 24.8 L55.5 24.2 L55 24 L9 24 L8.5 24.2 L8 24.8 L7.5 25.7 L7 26.8 L6.5 28 L6 29.2 L5.5 30.3 L5 31.2 L4.5 31.8 L4 32Z\" fill=\"#c46a2b\" fill-opacity=\"1\" stroke=\"none\"/><path d=\"M4 32 L4.5 31.8 L5 31.2 L5.5 30.3 L6 29.2 L6.5 28 L7 26.8 L7.5 25.7 L8 24.8 L8.5 24.2 L9 24 L19 24 L19.5 19.3 L20 17.5 L20.5 16.1 L21 14.9 L21.5 14 L22 13.1 L22.5 12.4 L23 11.7 L23.5 11.1 L24 10.6 L24.5 10.1 L25 9.7 L25.5 9.3 L26 8.9 L26.5 8.6 L27 8.3 L27.5 8.1 L28 7.8 L28.5 7.6 L29 7.5 L29.5 7.3 L30 7.2 L30.5 7.1 L31 7.1 L31.5 7 L32.5 7 L33 7.1 L33.5 7.1 L34 7.2 L34.5 7.3 L35 7.5 L35.5 7.6 L36 7.8 L36.5 8.1 L37 8.3 L37.5 8.6 L38 8.9 L38.5 9.3 L39 9.7 L39.5 10.1 L40 10.6 L40.5 11.1 L41 11.7 L41.5 12.4 L42 13.1 L42.5 14 L43 14.9 L43.5 16.1 L44 17.5 L44.5 19.3 L45 24 L55 24 L55.5 24.2 L56 24.8 L56.5 25.7 L57 26.8 L57.5 28 L58 29.2 L58.5 30.3 L59 31.2 L59.5 31.8 L60 32\" fill=\"none\" stroke=\"#1a1a1a\" stroke-width=\"1.6\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M4 32H60\" stroke=\"#1a1a1a\" stroke-width=\"1\"/></svg>"], "sub": ["Soustraire", "Soustraire : la forme est creusée dans les reliefs placés avant elle (s’il n’y en a pas, elle creuse le brut).", "<svg viewBox=\"0 0 64 36\" width=\"46\" height=\"26\" aria-hidden=\"true\"><path d=\"M4 32 L4.5 31.4 L5 29.9 L5.5 27.7 L6 25 L6.5 22 L7 19 L7.5 16.3 L8 14.1 L8.5 12.6 L9 12 L55 12 L55.5 12.6 L56 14.1 L56.5 16.3 L57 19 L57.5 22 L58 25 L58.5 27.7 L59 29.9 L59.5 31.4 L60 32 L60 32 L59.5 31.4 L59 29.9 L58.5 27.7 L58 25 L57.5 22 L57 19 L56.5 16.3 L56 14.1 L55.5 12.6 L55 12 L44 12 L43.5 15.7 L43 17.2 L42.5 18.3 L42 19.2 L41.5 19.9 L41 20.6 L40.5 21.2 L40 21.7 L39.5 22.1 L39 22.6 L38.5 22.9 L38 23.3 L37.5 23.6 L37 23.8 L36.5 24.1 L36 24.3 L35.5 24.4 L35 24.6 L34.5 24.7 L34 24.8 L33.5 24.9 L33 25 L31 25 L30.5 24.9 L30 24.8 L29.5 24.7 L29 24.6 L28.5 24.4 L28 24.3 L27.5 24.1 L27 23.8 L26.5 23.6 L26 23.3 L25.5 22.9 L25 22.6 L24.5 22.1 L24 21.7 L23.5 21.2 L23 20.6 L22.5 19.9 L22 19.2 L21.5 18.3 L21 17.2 L20.5 15.7 L20 12 L9 12 L8.5 12.6 L8 14.1 L7.5 16.3 L7 19 L6.5 22 L6 25 L5.5 27.7 L5 29.9 L4.5 31.4 L4 32Z\" fill=\"#c46a2b\" fill-opacity=\"0.28\" stroke=\"none\"/><path d=\"M20.5 12 L43.5 12\" fill=\"none\" stroke=\"#c46a2b\" stroke-width=\"1.2\" stroke-linejoin=\"round\" stroke-linecap=\"round\" stroke-dasharray=\"2 1.6\"/><path d=\"M4 32 L4.5 31.4 L5 29.9 L5.5 27.7 L6 25 L6.5 22 L7 19 L7.5 16.3 L8 14.1 L8.5 12.6 L9 12 L20 12 L20.5 15.7 L21 17.2 L21.5 18.3 L22 19.2 L22.5 19.9 L23 20.6 L23.5 21.2 L24 21.7 L24.5 22.1 L25 22.6 L25.5 22.9 L26 23.3 L26.5 23.6 L27 23.8 L27.5 24.1 L28 24.3 L28.5 24.4 L29 24.6 L29.5 24.7 L30 24.8 L30.5 24.9 L31 25 L33 25 L33.5 24.9 L34 24.8 L34.5 24.7 L35 24.6 L35.5 24.4 L36 24.3 L36.5 24.1 L37 23.8 L37.5 23.6 L38 23.3 L38.5 22.9 L39 22.6 L39.5 22.1 L40 21.7 L40.5 21.2 L41 20.6 L41.5 19.9 L42 19.2 L42.5 18.3 L43 17.2 L43.5 15.7 L44 12 L55 12 L55.5 12.6 L56 14.1 L56.5 16.3 L57 19 L57.5 22 L58 25 L58.5 27.7 L59 29.9 L59.5 31.4 L60 32 L4 32Z\" fill=\"#9c978b\" fill-opacity=\"1\" stroke=\"none\"/><path d=\"M4 32 L4.5 31.4 L5 29.9 L5.5 27.7 L6 25 L6.5 22 L7 19 L7.5 16.3 L8 14.1 L8.5 12.6 L9 12 L20 12 L20.5 15.7 L21 17.2 L21.5 18.3 L22 19.2 L22.5 19.9 L23 20.6 L23.5 21.2 L24 21.7 L24.5 22.1 L25 22.6 L25.5 22.9 L26 23.3 L26.5 23.6 L27 23.8 L27.5 24.1 L28 24.3 L28.5 24.4 L29 24.6 L29.5 24.7 L30 24.8 L30.5 24.9 L31 25 L33 25 L33.5 24.9 L34 24.8 L34.5 24.7 L35 24.6 L35.5 24.4 L36 24.3 L36.5 24.1 L37 23.8 L37.5 23.6 L38 23.3 L38.5 22.9 L39 22.6 L39.5 22.1 L40 21.7 L40.5 21.2 L41 20.6 L41.5 19.9 L42 19.2 L42.5 18.3 L43 17.2 L43.5 15.7 L44 12 L55 12 L55.5 12.6 L56 14.1 L56.5 16.3 L57 19 L57.5 22 L58 25 L58.5 27.7 L59 29.9 L59.5 31.4 L60 32\" fill=\"none\" stroke=\"#1a1a1a\" stroke-width=\"1.6\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M4 32H60\" stroke=\"#1a1a1a\" stroke-width=\"1\"/></svg>"], "max": ["Plus haut", "Garder le plus haut : réunit les formes sans les empiler ; à chaque endroit, la plus haute gagne (union).", "<svg viewBox=\"0 0 64 36\" width=\"46\" height=\"26\" aria-hidden=\"true\"><path d=\"M4 32 L4.5 31.7 L5 31.1 L5.5 30.1 L6 28.8 L6.5 27.5 L7 26.2 L7.5 24.9 L8 23.9 L8.5 23.3 L9 23 L55 23 L55.5 23.3 L56 23.9 L56.5 24.9 L57 26.2 L57.5 27.5 L58 28.8 L58.5 30.1 L59 31.1 L59.5 31.7 L60 32 L4 32Z\" fill=\"#9c978b\" fill-opacity=\"1\" stroke=\"none\"/><path d=\"M4 32 L19 32 L19.5 26 L20 23.5 L20.5 21.7 L21 20.3 L21.5 19 L22 17.9 L22.5 17 L23 16.1 L23.5 15.4 L24 14.7 L24.5 14 L25 13.5 L25.5 12.9 L26 12.5 L26.5 12.1 L27 11.7 L27.5 11.4 L28 11.1 L28.5 10.8 L29 10.6 L29.5 10.4 L30 10.3 L30.5 10.1 L31 10.1 L31.5 10 L32.5 10 L33 10.1 L33.5 10.1 L34 10.3 L34.5 10.4 L35 10.6 L35.5 10.8 L36 11.1 L36.5 11.4 L37 11.7 L37.5 12.1 L38 12.5 L38.5 12.9 L39 13.5 L39.5 14 L40 14.7 L40.5 15.4 L41 16.1 L41.5 17 L42 17.9 L42.5 19 L43 20.3 L43.5 21.7 L44 23.5 L44.5 26 L45 32 L4 32Z\" fill=\"#c46a2b\" fill-opacity=\"1\" stroke=\"none\"/><path d=\"M20.5 23 L43.5 23\" fill=\"none\" stroke=\"#1a1a1a\" stroke-width=\"1.1\" stroke-linejoin=\"round\" stroke-linecap=\"round\" stroke-dasharray=\"2 1.6\"/><path d=\"M4 32 L4.5 31.7 L5 31.1 L5.5 30.1 L6 28.8 L6.5 27.5 L7 26.2 L7.5 24.9 L8 23.9 L8.5 23.3 L9 23 L20 23 L20.5 21.7 L21 20.3 L21.5 19 L22 17.9 L22.5 17 L23 16.1 L23.5 15.4 L24 14.7 L24.5 14 L25 13.5 L25.5 12.9 L26 12.5 L26.5 12.1 L27 11.7 L27.5 11.4 L28 11.1 L28.5 10.8 L29 10.6 L29.5 10.4 L30 10.3 L30.5 10.1 L31 10.1 L31.5 10 L32.5 10 L33 10.1 L33.5 10.1 L34 10.3 L34.5 10.4 L35 10.6 L35.5 10.8 L36 11.1 L36.5 11.4 L37 11.7 L37.5 12.1 L38 12.5 L38.5 12.9 L39 13.5 L39.5 14 L40 14.7 L40.5 15.4 L41 16.1 L41.5 17 L42 17.9 L42.5 19 L43 20.3 L43.5 21.7 L44 23 L55 23 L55.5 23.3 L56 23.9 L56.5 24.9 L57 26.2 L57.5 27.5 L58 28.8 L58.5 30.1 L59 31.1 L59.5 31.7 L60 32\" fill=\"none\" stroke=\"#1a1a1a\" stroke-width=\"1.6\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M4 32H60\" stroke=\"#1a1a1a\" stroke-width=\"1\"/></svg>"], "min": ["Plus bas", "Garder le plus bas : à chaque endroit, la plus basse gagne ; sert à raboter une forme par une autre.", "<svg viewBox=\"0 0 64 36\" width=\"46\" height=\"26\" aria-hidden=\"true\"><path d=\"M4 32 L4.5 31.7 L5 30.8 L5.5 29.4 L6 27.8 L6.5 26 L7 24.2 L7.5 22.6 L8 21.2 L8.5 20.3 L9 20 L55 20 L55.5 20.3 L56 21.2 L56.5 22.6 L57 24.2 L57.5 26 L58 27.8 L58.5 29.4 L59 30.8 L59.5 31.7 L60 32\" fill=\"none\" stroke=\"#77736a\" stroke-width=\"1.1\" stroke-linejoin=\"round\" stroke-linecap=\"round\" stroke-dasharray=\"2 1.6\"/><path d=\"M4 32 L19 32 L19.5 26 L20 23.5 L20.5 21.7 L21 20.3 L21.5 19 L22 17.9 L22.5 17 L23 16.1 L23.5 15.4 L24 14.7 L24.5 14 L25 13.5 L25.5 12.9 L26 12.5 L26.5 12.1 L27 11.7 L27.5 11.4 L28 11.1 L28.5 10.8 L29 10.6 L29.5 10.4 L30 10.3 L30.5 10.1 L31 10.1 L31.5 10 L32.5 10 L33 10.1 L33.5 10.1 L34 10.3 L34.5 10.4 L35 10.6 L35.5 10.8 L36 11.1 L36.5 11.4 L37 11.7 L37.5 12.1 L38 12.5 L38.5 12.9 L39 13.5 L39.5 14 L40 14.7 L40.5 15.4 L41 16.1 L41.5 17 L42 17.9 L42.5 19 L43 20.3 L43.5 21.7 L44 23.5 L44.5 26 L45 32 L60 32\" fill=\"none\" stroke=\"#c46a2b\" stroke-width=\"1.1\" stroke-linejoin=\"round\" stroke-linecap=\"round\" stroke-dasharray=\"2 1.6\"/><path d=\"M4 32 L19 32 L19.5 26 L20 23.5 L20.5 21.7 L21 20.3 L21.5 20 L42.5 20 L43 20.3 L43.5 21.7 L44 23.5 L44.5 26 L45 32 L4 32Z\" fill=\"#c46a2b\" fill-opacity=\"1\" stroke=\"none\"/><path d=\"M19.5 26 L20 23.5 L20.5 21.7 L21 20.3 L21.5 20 L42.5 20 L43 20.3 L43.5 21.7 L44 23.5 L44.5 26\" fill=\"none\" stroke=\"#1a1a1a\" stroke-width=\"1.6\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M4 32H60\" stroke=\"#1a1a1a\" stroke-width=\"1\"/></svg>"], "blend": ["Mélanger", "Mélanger : moyenne entre la forme et les reliefs placés avant elle.", "<svg viewBox=\"0 0 64 36\" width=\"46\" height=\"26\" aria-hidden=\"true\"><path d=\"M4 32 L19 32 L19.5 26 L20 23.5 L20.5 21.7 L21 20.3 L21.5 19 L22 17.9 L22.5 17 L23 16.1 L23.5 15.4 L24 14.7 L24.5 14 L25 13.5 L25.5 12.9 L26 12.5 L26.5 12.1 L27 11.7 L27.5 11.4 L28 11.1 L28.5 10.8 L29 10.6 L29.5 10.4 L30 10.3 L30.5 10.1 L31 10.1 L31.5 10 L32.5 10 L33 10.1 L33.5 10.1 L34 10.3 L34.5 10.4 L35 10.6 L35.5 10.8 L36 11.1 L36.5 11.4 L37 11.7 L37.5 12.1 L38 12.5 L38.5 12.9 L39 13.5 L39.5 14 L40 14.7 L40.5 15.4 L41 16.1 L41.5 17 L42 17.9 L42.5 19 L43 20.3 L43.5 21.7 L44 23.5 L44.5 26 L45 32 L60 32\" fill=\"none\" stroke=\"#c46a2b\" stroke-width=\"1.1\" stroke-linejoin=\"round\" stroke-linecap=\"round\" stroke-dasharray=\"2 1.6\"/><path d=\"M4 32 L4.5 31.8 L5 31.2 L5.5 30.3 L6 29.2 L6.5 28 L7 26.8 L7.5 25.7 L8 24.8 L8.5 24.2 L9 24 L16 24 L16.5 24.1 L17 24.2 L17.5 24.2 L18 24.3 L18.5 24.4 L19 24.6 L19.5 21.7 L20 20.6 L20.5 19.9 L21 19.3 L21.5 18.8 L22 18.4 L22.5 18.1 L23 17.9 L23.5 17.7 L24 17.5 L24.5 17.4 L25 17.3 L25.5 17.2 L26 17.1 L26.5 17 L37.5 17 L38 17.1 L38.5 17.2 L39 17.3 L39.5 17.4 L40 17.5 L40.5 17.7 L41 17.9 L41.5 18.1 L42 18.4 L42.5 18.8 L43 19.3 L43.5 19.9 L44 20.6 L44.5 21.7 L45 24.6 L45.5 24.4 L46 24.3 L46.5 24.2 L47 24.2 L47.5 24.1 L48 24 L55 24 L55.5 24.2 L56 24.8 L56.5 25.7 L57 26.8 L57.5 28 L58 29.2 L58.5 30.3 L59 31.2 L59.5 31.8 L60 32 L4 32Z\" fill=\"#b07a4c\" fill-opacity=\"1\" stroke=\"none\"/><path d=\"M4 32 L4.5 31.8 L5 31.2 L5.5 30.3 L6 29.2 L6.5 28 L7 26.8 L7.5 25.7 L8 24.8 L8.5 24.2 L9 24 L16 24 L16.5 24.1 L17 24.2 L17.5 24.2 L18 24.3 L18.5 24.4 L19 24.6 L19.5 21.7 L20 20.6 L20.5 19.9 L21 19.3 L21.5 18.8 L22 18.4 L22.5 18.1 L23 17.9 L23.5 17.7 L24 17.5 L24.5 17.4 L25 17.3 L25.5 17.2 L26 17.1 L26.5 17 L37.5 17 L38 17.1 L38.5 17.2 L39 17.3 L39.5 17.4 L40 17.5 L40.5 17.7 L41 17.9 L41.5 18.1 L42 18.4 L42.5 18.8 L43 19.3 L43.5 19.9 L44 20.6 L44.5 21.7 L45 24.6 L45.5 24.4 L46 24.3 L46.5 24.2 L47 24.2 L47.5 24.1 L48 24 L55 24 L55.5 24.2 L56 24.8 L56.5 25.7 L57 26.8 L57.5 28 L58 29.2 L58.5 30.3 L59 31.2 L59.5 31.8 L60 32\" fill=\"none\" stroke=\"#1a1a1a\" stroke-width=\"1.6\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M4 32H60\" stroke=\"#1a1a1a\" stroke-width=\"1\"/></svg>"]};
function relModeUi(it) { // boutons dessinés (dessus : en pointillé les deux formes, en couleur le résultat) et explication pour l'élément choisi
  const B = $('#rlModeB'); if (!B) return; const m = it.mode || 'add';
  if (!B.childElementCount) { B.innerHTML = Object.entries(REL_MODES).map(([k, v]) => '<button type="button" data-m="' + k + '" title="' + escHtml(tr(v[1])) + '">' + v[2] + '<span>' + escHtml(tr(v[0])) + '</span></button>').join(''); B.onclick = e => { const b = e.target.closest('button[data-m]'); if (!b) return; $('#rlMode').value = b.dataset.m; $('#rlMode').onchange(); }; }
  B.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
  const f = relFace(it), prev = S.relief.items.slice(0, S.relief.items.indexOf(it)).filter(i => i.visible && relFace(i) === f), nm = prev.map(i => '« ' + escHtml(i.name || '') + ' »').join(', ');
  let h = '';
  if (!prev.length) h = m === 'sub' ? trf('Premier relief de la face {f} : il creuse le brut (forme en creux). Pour une bosse, choisissez Ajouter.', { f }) : trf('Premier relief de la face {f} : il se pose sur le brut. Sa combinaison ne compte que pour les reliefs placés après lui.', { f });
  else h = trf('Se combine avec : {n} (face {f}).', { n: nm, f });
  if (f === 2 && m === 'sub') h += ' ' + tr('Face 2 : creuse par-dessous la pièce, par exemple l’intérieur d’une coque.');
  else if (f === 1 && m === 'sub' && prev.length) h += '<br>' + tr('Coque (retirer cette forme de l’intérieur d’un autre relief) : le creux est sous la pièce, il s’usine par-dessous.') + ' <button type="button" class="sm" data-act="relUnder">' + tr('Creuser par-dessous (face 2)') + '</button>';
  $('#rlModeHint').innerHTML = h;
}
function relSetFace(x, f) { x.face = f; for (const tp of S.tps) if (tp.type === 'relief' && (!Array.isArray(tp.p.rlItems) || tp.p.rlItems.includes(x.id))) { const its = S.relief.items.filter(i => i.visible && relGrid[i.id] && (!Array.isArray(tp.p.rlItems) || tp.p.rlItems.includes(i.id))); tp.face = its.length && its.every(i => relFace(i) === 2) ? 2 : 1; } else if ((tp.relIds || []).includes(x.id) && !tp.shapeIds.length) tp.face = relFace(x); }
function relSet(fn) { const it = relCur(); if (!it) return; fn(it); if (relLinked(it)) { const im = imgById(it.src); im.x = it.x; im.y = it.y; im.w = it.w; im.h = it.h; im.rot = it.rot || 0; im.fx = !!it.fx; im.fy = !!it.fy; renderImgPanel(true); } relBump(); relDirty = true; commit(false); relPanel(true); draw(); }
// image en niveaux de gris (le côté le plus long ramené à 1024 points)
function relGridFromImg(im) { const k = Math.min(1, 1024 * relPrecK() / Math.max(im.naturalWidth, im.naturalHeight)), nx = Math.max(2, Math.round(im.naturalWidth * k)), ny = Math.max(2, Math.round(im.naturalHeight * k)), cv = document.createElement('canvas'); cv.width = nx; cv.height = ny; const g = cv.getContext('2d'); g.drawImage(im, 0, 0, nx, ny); const px = g.getImageData(0, 0, nx, ny).data, d = new Uint16Array(nx * ny);
  for (let i = 0; i < nx * ny; i++) { const a = px[i * 4 + 3]; d[i] = a < 128 ? 0 : 1 + Math.round((0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255 * 65534); } return { nx, ny, d }; }
// relief en niveaux de gris à partir d'une image du dessin (même position, taille et angle ; copie)
function relFromImage() {
  const im = (S.imgSel && imgById(S.imgSel)) || (S.images.length === 1 ? S.images[0] : null);
  if (!im) { toast(tr(S.images.length ? 'Sélectionnez dans la vue 2D l’image à transformer en relief.' : 'Insérez d’abord une image dans l’onglet Dessin (Importer › Image), puis sélectionnez-la.')); return; }
  const src = imgData[im.id]; if (!src) { toast(tr('Image illisible.')); return; }
  const el = new Image(); el.onload = () => { const g = relGridFromImg(el);
    S.images = S.images.filter(x => x !== im); S.imgSel = null; renderImgPanel(); // l'image devient le relief : elle quitte la vue 2D
    relAdd({ kind: 'image', linked: false, top: 0, name: (im.name || tr('Image')).replace(/\.[a-z0-9]{2,5}$/i, ''), x: im.x, y: im.y, w: im.w, h: im.h, rot: im.rot || 0, fx: !!im.fx, fy: !!im.fy, zH: Math.min(5, S.stock.t / 2), z0: 0, invert: false, smooth: 1, mode: 'add', visible: true }, g);
    commit(false); draw(); toast(tr('Image transformée en relief : déplacez-la et redimensionnez-la dans la vue 2D, réglez son épaisseur Z.')); };
  el.onerror = () => toast(tr('Image illisible.')); el.src = src;
}
function relImportImage(file) {
  const url = URL.createObjectURL(file), im = new Image();
  im.onload = () => { const k = Math.min(1, 1024 * relPrecK() / Math.max(im.naturalWidth, im.naturalHeight)), nx = Math.max(2, Math.round(im.naturalWidth * k)), ny = Math.max(2, Math.round(im.naturalHeight * k)), cv = document.createElement('canvas'); cv.width = nx; cv.height = ny; const g = cv.getContext('2d'); g.drawImage(im, 0, 0, nx, ny); const px = g.getImageData(0, 0, nx, ny).data, d = new Uint16Array(nx * ny);
    for (let i = 0; i < nx * ny; i++) { const a = px[i * 4 + 3]; d[i] = a < 128 ? 0 : 1 + Math.round((0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255 * 65534); }
    URL.revokeObjectURL(url); const st = S.stock, ar = nx / ny, w = Math.min(st.w * 0.8, st.h * 0.8 * ar);
    relAdd({ kind: 'image', name: file.name.replace(/\.[^.]+$/, ''), x: st.w / 2, y: st.h / 2, w, h: w / ar, rot: 0, zH: Math.min(5, st.t / 2), z0: 0, invert: false, smooth: 1, mode: 'add', visible: true }, { nx, ny, d }); toast(tr('Relief importé : réglez sa taille et son épaisseur Z.')); };
  im.onerror = () => { URL.revokeObjectURL(url); toast(tr('Image illisible.')); }; im.src = url;
}
// STL binaire ou texte -> triangles (Float32, 9 valeurs par triangle)
function stlParse(buf) {
  const dv = new DataView(buf), n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
  if (n && 84 + n * 50 === buf.byteLength) { const T = new Float32Array(n * 9); for (let t = 0; t < n; t++) { const o = 84 + t * 50 + 12; for (let k = 0; k < 9; k++) T[t * 9 + k] = dv.getFloat32(o + k * 4, true); } return T; }
  const txt = new TextDecoder().decode(new Uint8Array(buf)), re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g, v = []; let m; while ((m = re.exec(txt))) v.push(+m[1], +m[2], +m[3]);
  if (v.length < 9) throw new Error(tr('Fichier STL illisible.')); return new Float32Array(v.slice(0, v.length - v.length % 9));
}
function relOrMigrate(it) {
  if (!it || it.kind !== 'stl' || !it.orient || it.orient === 'z' || +it.rx || +it.ry) return;
  const f0 = STL_OR[it.orient]; if (!f0) return; const B = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], R = a => Math.round(a);
  for (const a of [0, 90, 180, -90]) for (const b of [0, 90, 180, -90]) {
    const ax = a * Math.PI / 180, ay = b * Math.PI / 180, cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay);
    const ok = B.every(v => { let [p, q, r] = v; [q, r] = [q * cx - r * sx, q * sx + r * cx]; [p, r] = [p * cy + r * sy, -p * sy + r * cy]; const w = f0(...v); return R(p) === w[0] && R(q) === w[1] && R(r) === w[2]; });
    if (ok) { it.orient = 'z'; it.rx = a; it.ry = b; return; }
  }
}
var STL_OR = { z: (x, y, z) => [x, y, z], '-z': (x, y, z) => [x, -y, -z], y: (x, y, z) => [x, -z, y], '-y': (x, y, z) => [x, z, -y], x: (x, y, z) => [y, z, x], '-x': (x, y, z) => [y, -z, -x] };
/* 1.704 : mise à plat d'un STL (comme « poser sur une face » des logiciels d'impression 3D). On cherche les grandes faces planes du modèle qui sont
   sur son enveloppe (rien ne dépasse au-delà de leur plan), de la plus grande à la plus petite ; poser une face = basculer le modèle (∠X puis ∠Y) pour que sa normale
   extérieure pointe vers le bas : la face est sur la table, à plat, et on usine le reste par-dessus. */
function stlFlatFaces(it) { const T = relMesh[it.id]; if (!T) return [];
  const key = (it.orient || 'z') + T.length; if (it._ff && it._ff.k === key) return it._ff.L;
  const f0 = STL_OR[it.orient || 'z'] || STL_OR.z, n = T.length / 9, V = new Float32Array(T.length);
  for (let t = 0; t < n * 3; t++) { const q = f0(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]); V[t * 3] = q[0]; V[t * 3 + 1] = q[1]; V[t * 3 + 2] = q[2]; }
  const C = new Map(); let At = 0;
  for (let t = 0; t < n; t++) { const o = t * 9, ux = V[o + 3] - V[o], uy = V[o + 4] - V[o + 1], uz = V[o + 5] - V[o + 2], wx = V[o + 6] - V[o], wy = V[o + 7] - V[o + 1], wz = V[o + 8] - V[o + 2];
    let cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx; const l = Math.hypot(cx, cy, cz); if (l < 1e-12) continue; cx /= l; cy /= l; cz /= l; const a = l / 2; At += a;
    const d = cx * V[o] + cy * V[o + 1] + cz * V[o + 2], k = Math.round(cx * 300) + ',' + Math.round(cy * 300) + ',' + Math.round(cz * 300) + ',' + Math.round(d / 0.1); const c = C.get(k);
    if (c) { c.a += a; c.x += cx * a; c.y += cy * a; c.z += cz * a; c.d += d * a; } else C.set(k, { a, x: cx * a, y: cy * a, z: cz * a, d: d * a }); }
  const cand = [...C.values()].filter(c => c.a >= At * 0.002).sort((p, q) => q.a - p.a).slice(0, 60), L = [];
  for (const c of cand) { const l = Math.hypot(c.x, c.y, c.z) || 1, nx = c.x / l, ny = c.y / l, nz = c.z / l, d = c.d / c.a; let mx = -Infinity, mn = Infinity;
    for (let v = 0; v < V.length; v += 3) { const e = nx * V[v] + ny * V[v + 1] + nz * V[v + 2]; if (e > mx) mx = e; if (e < mn) mn = e; }
    const sgn = mx <= d + 0.05 ? 1 : mn >= d - 0.05 ? -1 : 0; if (!sgn) continue; // face en creux ou traversée par le modèle : pas une face d'appui
    const N = [nx * sgn, ny * sgn, nz * sgn]; if (L.some(f => f.n[0] * N[0] + f.n[1] * N[1] + f.n[2] * N[2] > 0.9998)) { const f = L.find(f => f.n[0] * N[0] + f.n[1] * N[1] + f.n[2] * N[2] > 0.9998); f.a += c.a; continue; }
    L.push({ n: N, a: c.a }); if (L.length >= 12) break; }
  L.sort((p, q) => q.a - p.a); it._ff = { k: key, L }; Object.defineProperty(it, '_ff', { enumerable: false, writable: true, configurable: true }); return L; }
function stlFlatAngles(N) { const [nx, ny, nz] = N, r = Math.hypot(ny, nz), dg = v => Math.abs(v) < 1e-7 ? 0 : v * 180 / Math.PI; return { rx: r < 1e-9 ? 0 : dg(Math.atan2(-ny, -nz)), ry: dg(Math.atan2(nx, r)) }; }
// rastérisation vue de dessus : tampon de profondeur (on garde le Z le plus haut)
function stlRaster(T, orient, rx, ry, two, slc) { /* 1.718 (issue 74) slc = [bas, haut] (0..1 depuis le bas du modèle) : tranche du modèle, dessus et dessous coupés aux plans */ /* two (0..1, depuis le bas du modèle) : pièce en deux faces, plan de joint à cette hauteur ; dessus coupé au plan + dessous (g2) + contre-dépouilles (uc) */
  const f0 = STL_OR[orient] || STL_OR.z, ax = (+rx || 0) * Math.PI / 180, ay = (+ry || 0) * Math.PI / 180, cl = v => Math.round(v * 1e12) / 1e12, cxr = cl(Math.cos(ax)), sxr = cl(Math.sin(ax)), cyr = cl(Math.cos(ay)), syr = cl(Math.sin(ay));
  const f = (ax || ay) ? (x, y, z) => { let [a, b, c] = f0(x, y, z); [b, c] = [b * cxr - c * sxr, b * sxr + c * cxr]; [a, c] = [a * cyr + c * syr, -a * syr + c * cyr]; return [a, b, c]; } : f0, n = T.length / 9, P = new Float32Array(T.length); let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n * 3; i++) { const q = f(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]); P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2]; if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; if (q[2] < z0) z0 = q[2]; if (q[2] > z1) z1 = q[2]; }
  const W = x1 - x0, Hh = y1 - y0, Z = Math.max(1e-6, z1 - z0), c = Math.max(W, Hh) / (1023 * relPrecK()) || 1, nx = Math.max(2, Math.round(W / c) + 1), ny = Math.max(2, Math.round(Hh / c) + 1), zb = new Float32Array(nx * ny).fill(-Infinity), TW = two !== undefined && two !== null, SL = Array.isArray(slc), zl = TW || SL ? new Float32Array(nx * ny).fill(Infinity) : null, ca = TW ? new Uint8Array(nx * ny) : null, sLo = SL ? z0 + Math.max(0, slc[0]) * Z : 0, sHi = SL ? z0 + Math.min(1, slc[1]) * Z : 0;
  for (let t = 0; t < n; t++) { const o = t * 9, ax = (P[o] - x0) / c, ay = (y1 - P[o + 1]) / c, az = P[o + 2], bx = (P[o + 3] - x0) / c, by = (y1 - P[o + 4]) / c, bz = P[o + 5], qx = (P[o + 6] - x0) / c, qy = (y1 - P[o + 7]) / c, qz = P[o + 8];
    const den = (by - qy) * (ax - qx) + (qx - bx) * (ay - qy); if (Math.abs(den) < 1e-12) continue;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, qx) - 1e-9)), i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, qx) + 1e-9)), j0 = Math.max(0, Math.ceil(Math.min(ay, by, qy) - 1e-9)), j1 = Math.min(ny - 1, Math.floor(Math.max(ay, by, qy) + 1e-9));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const l1 = ((by - qy) * (i - qx) + (qx - bx) * (j - qy)) / den, l2 = ((qy - ay) * (i - qx) + (ax - qx) * (j - qy)) / den, l3 = 1 - l1 - l2; if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue; const z = l1 * az + l2 * bz + l3 * qz, q = j * nx + i; if (z > zb[q]) zb[q] = z; if (TW || SL) { if (z < zl[q]) zl[q] = z; if (TW && ca[q] < 255 && (!SL || (z > sLo && z < sHi))) ca[q]++; } } }
  if (SL) { const lo = sLo, hi = sHi; for (let q = 0; q < zb.length; q++) { if (zb[q] === -Infinity) continue; if (zb[q] <= lo + 1e-9 || zl[q] >= hi - 1e-9) { zb[q] = -Infinity; zl[q] = Infinity; continue; } if (zb[q] > hi) zb[q] = hi; if (zl[q] < lo) zl[q] = lo; } z0 = lo; z1 = hi; let nf = 0, nl = 0; const tl = Math.max(1e-6, (hi - lo) * 0.01); for (let q = 0; q < zb.length; q++) if (zb[q] !== -Infinity) { nf++; if (zl[q] > lo + tl) nl++; } var slLow = nl / (nf || 1); } /* tranche : dessus et dessous ramenés aux plans de coupe (les vides intérieurs ne sont pas vus, comme en deux faces) */
  const Zs = SL ? Math.max(1e-6, z1 - z0) : Z;
  const d = new Uint16Array(nx * ny); if (!TW) { for (let i = 0; i < d.length; i++) d[i] = zb[i] === -Infinity ? 0 : 1 + Math.round((zb[i] - z0) / Zs * 65534); return { g: { nx, ny, d }, W, H: Hh, Z: Zs, tris: n, low: SL ? slLow : 0 }; }
  // deux faces : dessus et dessous du modèle sur toute sa hauteur (le dessous vu de dessous, mais rangé dans le repère du dessus : la face 2 retourne la grille elle-même) ; le plan de joint ne fixe que le fond autour de la pièce et les ponts
  const d2 = new Uint16Array(nx * ny), U = new Uint8Array(nx * ny), U2 = new Uint8Array(nx * ny);
  for (let i = 0; i < d.length; i++) { if (zb[i] === -Infinity) continue; d[i] = 1 + Math.round((zb[i] - z0) / Zs * 65534); d2[i] = 1 + Math.round((z1 - zl[i]) / Zs * 65534); U[i] = ca[i] >= 4 ? 3 : 0; } // contre-dépouille : quatre traversées ou plus (un vide entre deux épaisseurs, invisible des deux côtés)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!U[q]) continue; let a = 0, b = 0; for (let v = Math.max(0, j - 1); v <= Math.min(ny - 1, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(nx - 1, i + 1); u++) { const w = U[v * nx + u]; if (w & 1) a++; if (w & 2) b++; } U2[q] = (a >= 5 ? 1 : 0) | (b >= 5 ? 2 : 0); } // sans les traits d'un point (arêtes comptées deux fois)
  // plan de joint conseillé : la section la plus large (plateau : son milieu)
  const NB = 200, hist = new Float64Array(NB + 1); for (let i = 0; i < d.length; i++) { if (zb[i] === -Infinity) continue; const a = Math.max(0, Math.floor((zl[i] - z0) / Zs * NB)), b = Math.min(NB, Math.ceil((zb[i] - z0) / Zs * NB)); hist[a]++; hist[b]--; }
  let run = 0, mx = 0; const A = new Float64Array(NB); for (let k = 0; k < NB; k++) { run += hist[k]; A[k] = run; if (run > mx) mx = run; } let k0 = -1, k1 = -1, bk0 = 0, bk1 = 0; for (let k = 0; k <= NB; k++) { const on = k < NB && A[k] >= mx * 0.998; if (on && k0 < 0) k0 = k; if (!on && k0 >= 0) { if (k - k0 > bk1 - bk0) { bk0 = k0; bk1 = k; } k0 = -1; } }
  return { g: { nx, ny, d }, g2: { nx, ny, d: d2 }, uc: U2, W, H: Hh, Z: Zs, tris: n, auto: (bk0 + bk1) / 2 / NB };
}
// contour d'un relief vu de dessus (son empreinte) en vecteurs fermés, pour le détourer avec un parcours Profil
// contour d'un relief (boucles fermées, en mm), mis en cache tant que le relief ne change pas
const relOutC = new Map();
function relOutLoops(it) {
  if (!it || !relGrid[it.id]) return [];
  const key = JSON.stringify([it.slc, it.x, it.y, it.w, it.h, it.rot, it.fx, it.fy, it.rx, it.ry, it.zH, it.mode, it.invert, relGid(relGrid[it.id]), relGrid[it.id].nx, relGrid[it.id].ny, typeof relClipSig === 'function' ? relClipSig(it) : '', S.stock.w, S.stock.h]), c0 = relOutC.get(it.id);
  if (c0 && c0.key === key) return c0.loops;
  { const ex = relStlOutline(it); if (ex) { relOutC.set(it.id, { key, loops: ex }); return ex; } } /* STL : contour exact, tiré des triangles (issue 47) */
  const st = S.stock; let c = Math.max(0.08, Math.min(0.25, Math.max(it.w, it.h) / 1200)); while ((st.w / c + 1) * (st.h / c + 1) > 9e6) c *= 1.25;
  const R = relWith(0, false, () => reliefCompose(c, true, [it.id])), { nx, ny, cx, cy, M } = R, g = new Float32Array(nx * ny); let n = 0; for (let q = 0; q < g.length; q++) if (M[q]) { g[q] = 1; n++; }
  const loops = n ? vzTrace({ W: nx, H: ny, g, blur: new Map() }, 0.5, true, 2, true).map(lp => lp.map(p => [(p[0] - 0.5) * cx, (p[1] - 0.5) * cy])) : [];
  relOutC.set(it.id, { key, loops }); return loops;
}
/* contour exact d'un relief STL vu de dessus : union des triangles projetés (Clipper), placés comme le relief (taille, rotation), limités au brut.
   Avant, le contour venait d'une grille de 0,1 à 0,25 mm : une arête droite un peu en biais devenait un escalier, jusque dans le parcours. null : autre méthode */
function relStlOutline(it) {
  const T = it && it.kind === 'stl' && !it.slc && relMesh[it.id]; if (!T || !T.length || (it.clip && it.clip.length) || typeof ClipperLib === 'undefined') return null;
  try {
    const f0 = STL_OR[it.orient || 'z'] || STL_OR.z, ax = (+it.rx || 0) * Math.PI / 180, ay = (+it.ry || 0) * Math.PI / 180, cxr = Math.cos(ax), sxr = Math.sin(ax), cyr = Math.cos(ay), syr = Math.sin(ay);
    const f = (ax || ay) ? (x, y, z) => { let [a, b, c] = f0(x, y, z); [b, c] = [b * cxr - c * sxr, b * sxr + c * cxr]; [a, c] = [a * cyr + c * syr, -a * syr + c * cyr]; return [a, b, c]; } : f0;
    const n = T.length / 9, P = new Float64Array(n * 6); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n * 3; i++) { const q = f(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]); P[i * 2] = q[0]; P[i * 2 + 1] = q[1]; if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    const W = x1 - x0, H = y1 - y0; if (!(W > 0 && H > 0)) return null;
    const r = (it.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
    const map = (X, Y) => { const lu = ((X - x0) / W - 0.5) * it.w, lv = ((Y - y0) / H - 0.5) * it.h; return [it.x + lu * cs - lv * sn, it.y + lu * sn + lv * cs]; };
    const paths = [];
    for (let t = 0; t < n; t++) { const a = map(P[t * 6], P[t * 6 + 1]), b = map(P[t * 6 + 2], P[t * 6 + 3]), c = map(P[t * 6 + 4], P[t * 6 + 5]); const ar = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(ar) < 1e-7) continue; paths.push(toCP(ar > 0 ? [a, b, c] : [a, c, b])); }
    if (!paths.length) return null;
    /* 1.638 : union par morceaux voisins puis deux à deux : en une seule union, 160 000 triangles prenaient plus de 2 minutes (Clipper insère ses minima un par un) ; ici quelques secondes */
    const uni = A => { const cl = new ClipperLib.Clipper(); cl.AddPaths(A, ClipperLib.PolyType.ptSubject, true); const U = []; cl.Execute(ClipperLib.ClipType.ctUnion, U, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero); return U; };
    const g = Math.max(1, Math.ceil(Math.sqrt(paths.length / 600))), cell = new Map(), cx0 = Math.min(...paths.map(q => q[0].X)), cy0 = Math.min(...paths.map(q => q[0].Y)), cw = (Math.max(...paths.map(q => q[0].X)) - cx0) / g + 1, chh = (Math.max(...paths.map(q => q[0].Y)) - cy0) / g + 1;
    for (const q of paths) { const k = Math.min(g - 1, Math.floor((q[0].X - cx0) / cw)) * g + Math.min(g - 1, Math.floor((q[0].Y - cy0) / chh)); let a = cell.get(k); if (!a) cell.set(k, a = []); a.push(q); }
    let parts = [...cell.entries()].sort((a, b) => a[0] - b[0]).map(e => uni(e[1])); while (parts.length > 1) { const nx = []; for (let i = 0; i < parts.length; i += 2) nx.push(i + 1 < parts.length ? uni(parts[i].concat(parts[i + 1])) : parts[i]); parts = nx; }
    const U = parts[0] || [];
    const st = S.stock, c2 = new ClipperLib.Clipper(); c2.AddPaths(U, ClipperLib.PolyType.ptSubject, true); c2.AddPath(toCP([[0, 0], [st.w, 0], [st.w, st.h], [0, st.h]]), ClipperLib.PolyType.ptClip, true); const I = []; c2.Execute(ClipperLib.ClipType.ctIntersection, I, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    const L = ClipperLib.Clipper.CleanPolygons(I, 0.002 * SC).map(fromCP).map(l => dedupe(l, true)).filter(l => l.length > 2 && Math.abs(area(l)) > 0.01);
    return L.length ? L : null;
  } catch (e) { return null; } }
// pseudo-vecteurs fermés suivant le contour des reliefs d'un parcours (non ajoutés au dessin)
function tpRelShapes(tp) { const out = []; for (const id of tp.relIds || []) { const it = S.relief.items.find(x => x.id === id); if (!it) continue; relOutLoops(it).forEach((pts, k) => out.push({ id: 'rel_' + id + '_' + k, pts, closed: true, nodes: pts.map(p => NODE(p[0], p[1])), layer: S.layerActive })); } return out; }
function relOutline(it) {
  const st = S.stock; let c = Math.max(0.08, Math.min(0.25, Math.max(it.w, it.h) / 1200)); while ((st.w / c + 1) * (st.h / c + 1) > 9e6) c *= 1.25;
  const zz = Math.max(0, parseFloat(String(($('#rlOutZ') || {}).value || 0).replace(',', '.')) || 0); /* 1.750 (issue 129) : contour à une hauteur depuis la base */
  const ex = zz > 0 ? null : relStlOutline(it); let loops;
  if (ex) loops = ex.map(l => l.map(q => [q[0] / c + 0.5, q[1] / c + 0.5])); /* STL : contour exact (ramené à l'échelle de la grille pour la suite) */
  else { const R = relWith(0, false, () => reliefCompose(c, true, [it.id])), { nx, ny, M } = R, g = new Float32Array(nx * ny); let n = 0, lo = Infinity; if (zz > 0) for (let q = 0; q < g.length; q++) if (M[q] && R.H[q] < lo) lo = R.H[q]; for (let q = 0; q < g.length; q++) if (M[q] && (!(zz > 0) || R.H[q] >= lo + zz)) { g[q] = 1; n++; }
  if (!n) { toast(zz > 0 ? tr('Le relief ne monte pas jusqu’à cette hauteur.') : tr('Ce relief n’a pas d’emprise sur le brut.')); return; }
  loops = vzTrace({ W: nx, H: ny, g, blur: new Map() }, 0.5, true, 2, true); }
  const cx = c, cy = c; // léger flou : supprime l’escalier de la grille sans déplacer les bords droits if (!loops.length) { toast(tr('Contour introuvable.')); return; }
  const gid = loops.length > 1 ? uid() : null; S.sel.clear(); S.relSel = null; let k = 0;
  for (const lp of loops) { const nodes = lp.map(p => NODE((p[0] - 0.5) * cx, (p[1] - 0.5) * cy)); const sh = mkShape(nodes, true, gid ? { g: gid } : undefined); if (sh) { S.sel.add(sh.id); k++; } }
  commit(); renderSel(); relPanel(); setTab('dessin'); draw(); toast(trf('Contour du relief créé ({n} vecteur(s), sélectionnés) : créez un parcours Profil à l’extérieur pour détourer la pièce.', { n: k }));
}
// avertissement quand un relief ne tient pas dans le brut (rien n'est réduit automatiquement)
function relFitWarn(it) { const st = S.stock, m = []; if ((+it.top || 0) + (+it.zH || 0) > st.t + 1e-6) m.push(trf('hauteur {z} mm pour un brut de {t} mm', { z: fr((+it.top || 0) + (+it.zH || 0), 1), t: fr(st.t, 1) })); if (it.w > st.w + 1e-6 || it.h > st.h + 1e-6) m.push(trf('{w} × {h} mm pour un brut de {bw} × {bh} mm', { w: fr(it.w, 1), h: fr(it.h, 1), bw: fr(st.w, 1), bh: fr(st.h, 1) })); return m.length ? ' ⚠ ' + trf('Le modèle dépasse le brut ({m}) : agrandissez le brut dans l’onglet Projet, ou réduisez le modèle.', { m: m.join(', ') }) : ''; }
/* 1.659 (issue 89) : modèles 3D : STL, STEP / IGES / BREP (OpenCascade, chargé à la demande dans un worker), 3MF, OBJ ; tous deviennent un relief « STL » (triangles en mm) */
const MESH_EXT = /\.(stl|step|stp|iges|igs|brep|brp|3mf|obj|rlf)$/i;
function occtRead(buf, format) { return new Promise((res, rej) => { let w; try { w = new Worker('lib/occt/occt-worker.js'); } catch (e) { rej(e); return; }
  const done = () => { try { w.terminate(); } catch { } }; w.onmessage = e => { done(); if (e.data && e.data.ok) res(e.data.T); else rej(new Error(tr('Fichier illisible par OpenCascade.') + (e.data && e.data.err && e.data.err !== 'read' ? ' (' + e.data.err + ')' : ''))); };
  w.onerror = e => { done(); rej(new Error(tr('Le lecteur STEP n’a pas pu se charger (connexion ?).'))); }; const k = relPrecK(), Q = k >= 4 ? [0.003, 0.035] : k === 2 ? [0.005, 0.05] : [0.01, 0.08]; /* 1.664 : facettes plus fines (avant 0,02 mm / 0,2 rad : 11° par facette, visibles sur les petits rayons), selon la Précision des reliefs */
  w.postMessage({ format, buffer: buf, tol: Q[0], ang: Q[1] }, [buf]); }); }
function objParse(txt) { const V = [], out = []; for (const ln of txt.split(/\r?\n/)) { const t = ln.trim().split(/\s+/); if (t[0] === 'v') V.push([+t[1], +t[2], +t[3]]); else if (t[0] === 'f') { const id = t.slice(1).map(q => { let i = parseInt(q, 10); return i < 0 ? V.length + i : i - 1; }).filter(i => i >= 0 && i < V.length); for (let k = 1; k + 1 < id.length; k++) out.push(...V[id[0]], ...V[id[k]], ...V[id[k + 1]]); } }
  if (!out.length) throw new Error(tr('Aucun triangle dans ce fichier OBJ.')); return new Float32Array(out); }
async function tmfParse(buf) { const F = await pcbUnzip(buf), M = F.filter(f => /\.model$/i.test(f.name)); if (!M.length) throw new Error(tr('Fichier 3MF illisible.'));
  const P = new DOMParser(), objs = {}, out = []; let unit = 1;
  const U = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
  const mat = s => { const v = (s || '').trim().split(/\s+/).map(Number); return v.length === 12 && v.every(isFinite) ? v : null; };
  const mul = (A, B) => !A ? B : !B ? A : [A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8], A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8], A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8], A[9] * B[0] + A[10] * B[3] + A[11] * B[6] + B[9], A[9] * B[1] + A[10] * B[4] + A[11] * B[7] + B[10], A[9] * B[2] + A[10] * B[5] + A[11] * B[8] + B[11]]; /* 3MF : point ligne × matrice ; A appliquée d'abord */
  let build = null;
  for (const f of M) { const d = P.parseFromString(f.text, 'application/xml'), root = d.documentElement; if (root.getAttribute('unit') && /3dmodel/i.test(f.name)) unit = U[root.getAttribute('unit')] || 1;
    for (const o of d.getElementsByTagNameNS('*', 'object')) { const id = o.getAttribute('id'), m = o.getElementsByTagNameNS('*', 'mesh')[0], comps = [...o.getElementsByTagNameNS('*', 'component')].map(c => ({ id: c.getAttribute('objectid'), m: mat(c.getAttribute('transform')) }));
      let V = null, T = null; if (m) { V = [...m.getElementsByTagNameNS('*', 'vertex')].map(v => [+v.getAttribute('x'), +v.getAttribute('y'), +v.getAttribute('z')]); T = [...m.getElementsByTagNameNS('*', 'triangle')].map(t => [+t.getAttribute('v1'), +t.getAttribute('v2'), +t.getAttribute('v3')]); }
      objs[id] = { V, T, comps }; }
    if (/3dmodel/i.test(f.name) || !build) { const b = d.getElementsByTagNameNS('*', 'item'); if (b.length) build = [...b].map(it => ({ id: it.getAttribute('objectid'), m: mat(it.getAttribute('transform')) })); } }
  const emit = (id, Mx, depth) => { const o = objs[id]; if (!o || depth > 8) return; if (o.V) for (const t of o.T) for (const i of t) { const v = o.V[i] || [0, 0, 0]; out.push(Mx ? v[0] * Mx[0] + v[1] * Mx[3] + v[2] * Mx[6] + Mx[9] : v[0], Mx ? v[0] * Mx[1] + v[1] * Mx[4] + v[2] * Mx[7] + Mx[10] : v[1], Mx ? v[0] * Mx[2] + v[1] * Mx[5] + v[2] * Mx[8] + Mx[11] : v[2]); } for (const c of o.comps) emit(c.id, mul(c.m, Mx), depth + 1); };
  for (const it of build || Object.keys(objs).map(id => ({ id, m: null }))) emit(it.id, it.m, 0);
  if (!out.length) throw new Error(tr('Aucun triangle dans ce fichier 3MF.')); const T = new Float32Array(out); if (unit !== 1) for (let i = 0; i < T.length; i++) T[i] *= unit; return T; }
async function meshFromFile(file) { const ext = (file.name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase(), buf = await file.arrayBuffer();
  if (ext === 'stl') return stlParse(buf);
  if (ext === 'obj') return objParse(new TextDecoder().decode(new Uint8Array(buf)));
  if (ext === '3mf') return tmfParse(buf);
  if (['step', 'stp', 'iges', 'igs', 'brep', 'brp'].includes(ext)) return occtRead(buf, ext === 'stp' ? 'step' : ext === 'igs' ? 'iges' : ext === 'brp' ? 'brep' : ext);
  throw new Error(tr('Format non pris en charge : STL, STEP, IGES, 3MF ou OBJ.')); }
function relImportStl(file) {
  if (/\.rlf$/i.test(file.name)) { relImportRlf(file); return; }
  const ext = (file.name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase(), occ = /^(step|stp|iges|igs|brep|brp)$/.test(ext);
  toast(occ ? tr('Lecture du modèle avec OpenCascade… (la première fois, chargement du lecteur : environ 8 Mo)') : tr('Lecture du modèle 3D…'));
  meshFromFile(file).then(T => { setTimeout(() => { try {
    if (!T || T.length < 9) throw new Error(tr('Aucun triangle dans ce fichier.'));
    const R = stlRaster(T, 'z'), st = S.stock, k = 1, zH = R.Z; // taille réelle, jamais réduite : le brut s'ajuste ensuite si besoin
    const it = { kind: 'stl', name: file.name.replace(/\.[^.]+$/, ''), x: st.w / 2, y: st.h / 2, w: R.W * k, h: R.H * k, rot: 0, zH, z0: 0, invert: false, smooth: 0, mode: 'add', visible: true, orient: 'z', nat: [R.W, R.H, R.Z], tris: R.tris, src3d: ext };
    relAdd(it, R.g); relMesh[it.id] = T; idbPutImg('relm_' + it.id, T).catch(() => { });
    const lv = relLevelsOf(it); /* pièce plate (2,5D) : on propose les contours par niveau */
    const msg = trf('Modèle importé à sa taille réelle : {n} triangles, {w} × {h} × {z} mm.', { n: R.tris.toLocaleString(), w: fr(R.W, 1), h: fr(R.H, 1), z: fr(R.Z, 1) }) + relFitWarn(it);
    if (lv && lv.levels.length) toastAct(msg + ' ' + trf('Pièce à {n} niveau(x) plat(s) : vous pouvez aussi en tirer les contours 2D.', { n: lv.levels.length }), tr('Contours par niveau'), () => relLevels(it)); else toast(msg);
  } catch (e) { toast(e.message || tr('Fichier illisible.')); } }, 30); }, e => toast((e && e.message) || tr('Fichier illisible.'))); }
/* 1.661 (issue 95) : relief ArtCAM / Carveco (.rlf). Lu d'après des fichiers réels : en-tête texte, 0x1A, en-tête binaire (largeur et hauteur en points sur 16 bits
   gros-boutistes, nombres en texte précédés de leur longueur), un octet de protection, puis le masque en plages (bit 7 = point du relief, 7 bits = nombre de points),
   un octet, et la hauteur de chaque point du masque en entier 16 bits petit-boutiste (hauteur = valeur / échelle). Un relief protégé (chiffré) n'est pas lu. */
function rlfParse(buf) { const u8 = new Uint8Array(buf), dv = new DataView(buf); let p = u8.indexOf(0x1a); if (p < 0 || p > 4096) throw new Error(tr('Ce fichier n’est pas un relief ArtCAM (.rlf).'));
  const head = new TextDecoder('latin1').decode(u8.subarray(0, p)), inch = /inch|"/i.test((head.match(/real units[^\r\n]*/i) || [''])[0]) && !/mm wide/i.test(head);
  p++; p += 4; const W = dv.getUint16(p), H = dv.getUint16(p + 2); p += 5; const str = () => { const n = u8[p++]; const t = new TextDecoder('latin1').decode(u8.subarray(p, p + n)); p += n; return +t; };
  const rw = str(), rh = str(), hmax = str(), hmin = str(), scale = str(); p += 4; const px = str(), py = str(), pz = str(); const prot = u8[p]; p += 7;
  if (!(W > 1 && H > 1 && rw > 0 && rh > 0 && scale > 0) || W * H > 1e8) throw new Error(tr('En-tête du relief .rlf illisible.'));
  if (prot !== 0) throw new Error(tr('Ce relief .rlf est protégé (chiffré) par ArtCAM ou Carveco : COPO ne peut pas le lire. Ouvrez-le dans ce logiciel et exportez-le en STL, ou demandez une version non protégée.'));
  const N = W * H, M = new Uint8Array(N); let n = 0, nb = 0; while (n < N) { if (p >= u8.length) throw new Error(tr('Relief .rlf incomplet.')); const c = u8[p++], k = c & 0x7f; if (c & 0x80) { M.fill(1, n, Math.min(N, n + k)); nb += k; } n += k; }
  p++; if (p + nb * 2 > u8.length) throw new Error(tr('Relief .rlf incomplet.'));
  const Hm = new Float32Array(N); let q = p; for (let i = 0; i < N; i++) if (M[i]) { Hm[i] = dv.getInt16(q, true) / scale; q += 2; }
  const u = inch ? 25.4 : 1; return { W, H, M, Hm, rw: rw * u, rh: rh * u, hmax: hmax * u, hmin: hmin * u, u, pos: [px * u, py * u, pz * u] }; }
function relImportRlf(file) { toast(tr('Lecture du relief .rlf…')); file.arrayBuffer().then(buf => { setTimeout(() => { try {
  const R = rlfParse(buf), cap = 1024 * relPrecK(), k = Math.max(1, Math.ceil(Math.max(R.W, R.H) / cap)), nx = Math.ceil(R.W / k), ny = Math.ceil(R.H / k), d = new Uint16Array(nx * ny);
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < R.Hm.length; i++) if (R.M[i]) { const v = R.Hm[i] * R.u; if (v < lo) lo = v; if (v > hi) hi = v; } if (!(hi > lo)) { hi = lo + 1; }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0, c = 0, t = 0; for (let b = j * k; b < Math.min(R.H, j * k + k); b++) for (let a = i * k; a < Math.min(R.W, i * k + k); a++) { t++; const o = b * R.W + a; if (R.M[o]) { s += R.Hm[o] * R.u; c++; } }
    if (c * 2 >= t) d[j * nx + i] = 1 + Math.round(Math.max(0, Math.min(1, (s / c - lo) / (hi - lo))) * 65534); } /* moyenne des points du relief ; case hors du relief si la moitié des points en sont hors */
  const st = S.stock, it = { kind: 'image', name: file.name.replace(/\.[^.]+$/, ''), x: st.w / 2, y: st.h / 2, w: R.rw, h: R.rh, rot: 0, zH: hi - lo, z0: 0, invert: false, smooth: 0, cut: 0, mode: 'add', visible: true, src3d: 'rlf' };
  relAdd(it, { nx, ny, d }); setTab('relief');
  toast(trf('Relief ArtCAM importé : {w} × {h} mm, hauteur {z} mm, {nx} × {ny} points.', { w: fr(R.rw, 1), h: fr(R.rh, 1), z: fr(hi - lo, 2), nx: R.W, ny: R.H }) + (k > 1 ? ' ' + trf('Réduit à {a} × {b} points (Précision des reliefs) .', { a: nx, b: ny }).replace(' .', '.') : '') + relFitWarn(it));
} catch (e) { toast(e.message || tr('Fichier illisible.')); } }, 30); }); }
/* export : le relief composé de la face 1 (tout le brut), au même format, non protégé */
function relExportRlf(test) { if (!S.relief.items.some(i => i.visible && relGrid[i.id])) { toast(tr('Aucun relief visible à exporter.')); return; }
  const st = S.stock, cap = 1024 * relPrecK(), c = Math.max(st.w, st.h) / cap, R = relWith(1, false, () => reliefCompose(c, true)), { nx, ny, H, M } = R, base = R.base;
  let hmax = 0; for (let q = 0; q < H.length; q++) if (M[q] && H[q] - base > hmax) hmax = H[q] - base; if (!(hmax > 0)) hmax = 1;
  const rangeMax = Math.ceil(hmax * 1.01 * 1000) / 1000, scale = 32767 / rangeMax, W = nx, Hh = ny, rw = (nx - 1) * R.cx, rh = (ny - 1) * R.cy;
  const nm = ((S.meta && S.meta.name) || tr('Relief')).replace(/[^\x20-\x7e]/g, '').slice(0, 30) || 'Relief', d = new Date(), MO = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], p2 = v => String(v).padStart(2, '0');
  const f2 = v => v.toFixed(2), f3 = v => v.toFixed(3), f6 = v => v.toFixed(6);
  const txt = '\r\n  ' + nm + '  RELIEF FILE   ' + nm.padEnd(32) + p2(d.getDate()) + ' ' + MO[d.getMonth()] + ' ' + d.getFullYear() + ' ' + p2(d.getHours()) + '.' + p2(d.getMinutes()) + '.' + p2(d.getSeconds()) + '\r\n'
    + '  Relief is ' + W + ' pixels wide by ' + Hh + ' pixels high\r\n  In real units the relief is ' + f2(rw) + 'mm wide by ' + f2(rh) + 'mm high\r\n'
    + '  Maximum height in the relief is ' + f2(hmax) + 'mm, minimum height is 0.00mm\r\n  Position of the relief is X:' + f3(-rw / 2) + 'mm Y:' + f3(-rh / 2) + 'mm Z:0.000mm\r\n'
    + '  Vertical resolution for points in the relief is ' + (1 / scale).toFixed(4) + 'mm\r\n  Maximum height range which can be represented in the relief is +/- ' + f3(rangeMax) + 'mm\r\n';
  const out = new Uint8Array(4096 + nx * ny * 4 + 20000); let op = 0; const push = (...a) => { for (const x of a) out[op++] = x & 255; }, pstr = v => { const t = v; push(t.length); for (const ch of t) push(ch.charCodeAt(0)); };
  for (const ch of txt) push(ch.charCodeAt(0)); push(0x1a, 1, 4, 0, 1, W >> 8, W, Hh >> 8, Hh, 1); pstr(f6(rw)); pstr(f6(rh)); pstr(f6(hmax)); pstr(f6(0)); pstr(f6(scale));
  const a = f6(-rw / 2), b = f6(-rh / 2), z = f6(0); push(1, 2, 0, a.length + b.length + z.length + 10); pstr(a); pstr(b); pstr(z); push(0, 0, 1, 0, 0, 0, 0);
  const at = (i, j) => (ny - 1 - j) * nx + i; /* fichier : première ligne en haut */
  let cur = -1, run = 0; const flush = () => { while (run > 0) { const k = Math.min(127, run); push((cur ? 0x80 : 0) | k); run -= k; } };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const m = M[at(i, j)] ? 1 : 0; if (m !== cur) { flush(); cur = m; } run++; } flush(); push(0);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = at(i, j); if (!M[q]) continue; const v = Math.max(0, Math.min(32767, Math.round((H[q] - base) * scale))); push(v, v >> 8); }
  const PW = 120, PH = 120, prev = []; for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) { const q = at(Math.min(nx - 1, Math.floor(i * nx / PW)), Math.min(ny - 1, Math.floor(j * ny / PH))); prev.push(M[q] ? Math.round((H[q] - base) / hmax * 255) : 0); }
  const tl = 16 + prev.length + 4; push(tl, tl >> 8, tl >> 16, tl >> 24, 100, 0, 0, 0, PW, 0, 0, 0, 75, 0, 0, 0); for (const v of prev) push(v); push(0x87, 0x65, 0x43, 0x21); if (test) return out.slice(0, op); /* aperçu (comme les fichiers lus : 120 × 120 niveaux de gris) et marque de fin */
  saveFile(((S.meta && S.meta.name) || 'relief').replace(/[\\/:*?"<>|]+/g, '_') + '.rlf', out.slice(0, op), tr('Relief ArtCAM (.rlf)')); }
/* 1.659 (issue 89) : contours 2D par niveau d'une pièce plate (2,5D) : chaque face horizontale tournée vers le haut donne son bord, regroupé par hauteur ;
   un calque par profondeur, arcs reconstitués ; les trous débouchants sont les contours intérieurs du niveau du dessus */
function relLevelsOf(it) { const T = it && it.kind === 'stl' && relMesh[it.id]; if (!T || !T.length) return null;
  const f0 = STL_OR[it.orient || 'z'] || STL_OR.z, ax = (+it.rx || 0) * Math.PI / 180, ay = (+it.ry || 0) * Math.PI / 180, cxr = Math.cos(ax), sxr = Math.sin(ax), cyr = Math.cos(ay), syr = Math.sin(ay);
  const f = (ax || ay) ? (x, y, z) => { let [a, b, c] = f0(x, y, z); [b, c] = [b * cxr - c * sxr, b * sxr + c * cxr]; [a, c] = [a * cyr + c * syr, -a * syr + c * cyr]; return [a, b, c]; } : f0;
  const n = T.length / 9, P = new Float64Array(n * 9); let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n * 3; i++) { const q = f(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]); P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2]; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
  const W = x1 - x0, H = y1 - y0, Z = z1 - z0; if (!(W > 0 && H > 0 && Z > 0)) return null;
  const eps = Math.max(1e-4, Z * 1e-5), G = new Map();
  for (let t = 0; t < n; t++) { const o = t * 9, ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz);
    if (!(L > 1e-12) || nz / L < 0.99995 || Math.abs(P[o + 2] - P[o + 5]) > eps || Math.abs(P[o + 2] - P[o + 8]) > eps) continue; /* horizontale, tournée vers le haut */
    const zk = Math.round((P[o + 2] - z0) / Math.max(eps * 10, 1e-3)); let g = G.get(zk); if (!g) G.set(zk, g = { z: 0, n: 0, t: [] }); g.z += P[o + 2]; g.n++; g.t.push(t); }
  /* 1.660 : un vrai fond plat rencontre une paroi (ou un chanfrein) ; la bande plate qu'un maillage laisse au sommet d'un cylindre couché ou d'une sphère
     ne rencontre que des facettes presque à plat : on garde un contour seulement si au moins la moitié de son bord est une arête vive (plus de 25°) */
  const k3 = i => Math.round(P[i * 3] * 1e4) + ',' + Math.round(P[i * 3 + 1] * 1e4) + ',' + Math.round(P[i * 3 + 2] * 1e4), EG = new Map();
  for (let t = 0; t < n; t++) { const ks = [k3(t * 3), k3(t * 3 + 1), k3(t * 3 + 2)]; for (let k = 0; k < 3; k++) { const a = ks[k], b = ks[(k + 1) % 3], e = a < b ? a + '|' + b : b + '|' + a; const l = EG.get(e); if (l) l.push(t); else EG.set(e, [t]); } }
  const tilt = t => { const o = t * 9, ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz) || 1; return Math.acos(Math.min(1, Math.abs(nz) / L)); };
  const SHARP = 25 * Math.PI / 180, levels = [];
  for (const g of G.values()) { const z = g.z / g.n; if (z <= z0 + eps * 10) continue; /* le dessous posé sur la table n'est pas un niveau à usiner */
    const inG = new Set(g.t), key = (x, y) => Math.round(x * 1e4) + ',' + Math.round(y * 1e4), E = new Map(), pt = new Map();
    for (const t of g.t) { const o = t * 9, ks = [0, 1, 2].map(k => { const kk = key(P[o + k * 3], P[o + k * 3 + 1]); pt.set(kk, [P[o + k * 3], P[o + k * 3 + 1]]); return kk; }), k3s = [k3(t * 3), k3(t * 3 + 1), k3(t * 3 + 2)];
      for (let k = 0; k < 3; k++) { const a = ks[k], b = ks[(k + 1) % 3]; if (a === b) continue; const rv = b + '>' + a; if (E.has(rv)) E.delete(rv); else { const A = k3s[k], B = k3s[(k + 1) % 3], nb = (EG.get(A < B ? A + '|' + B : B + '|' + A) || []).filter(u => !inG.has(u)); E.set(a + '>' + b, [a, b, !nb.length || nb.some(u => tilt(u) > SHARP)]); } } } /* une arête vue dans les deux sens est intérieure */
    const nxt = new Map(); for (const [a, b, sh] of E.values()) { if (!nxt.has(a)) nxt.set(a, []); nxt.get(a).push([b, sh]); }
    const loops = [], used = new Set();
    for (const [a0] of E.values()) { if (used.has(a0)) continue; const L = []; let a = a0, guard = 0, ls = 0, lt = 0; while (a && !used.has(a) && guard++ < 1e6) { used.add(a); L.push(pt.get(a)); const c = (nxt.get(a) || []).find(e => !used.has(e[0]) || e[0] === a0); if (!c) break; const pa = pt.get(a), pc = pt.get(c[0]), d = Math.hypot(pc[0] - pa[0], pc[1] - pa[1]); lt += d; if (c[1]) ls += d; if (c[0] === a0) break; a = c[0]; }
      if (L.length > 2 && ls >= lt * 0.5) loops.push(L); }
    if (loops.length) levels.push({ z, depth: z1 - z, loops }); }
  levels.sort((a, b) => a.depth - b.depth);
  return { levels, x0, y0, W, H, z1, Z }; }
function relLevels(it) { const R = relLevelsOf(it); if (!R || !R.levels.length) { toast(tr('Aucune face plate horizontale dans ce modèle : utilisez « Créer le contour » ou un parcours de relief.')); return; }
  const r = (it.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), kz = (+it.zH || 0) / R.Z;
  const map = (X, Y) => { const lu = ((X - R.x0) / R.W - 0.5) * it.w, lv = ((Y - R.y0) / R.H - 0.5) * it.h; return [it.x + lu * cs - lv * sn, it.y + lu * sn + lv * cs]; };
  const pal = ['#d4572a', '#2f7fd4', '#3c9a4a', '#a352c7', '#c79a1e', '#2a9d9d', '#c9407a']; S.sel.clear(); let nS = 0;
  R.levels.forEach((L, i) => { const d = (+it.top || 0) + L.depth * kz, nm = trf('Prof. {d} mm · {n}', { n: it.name, d: fr(d, 2) }); let ly = S.layers.find(x => x.name === nm); if (!ly) { ly = { id: uid(), name: nm, visible: true, locked: false, color: pal[i % pal.length], face: relFace(it) === 2 ? 2 : 1 }; S.layers.push(ly); }
    for (const lp of L.loops) { const pts = lp.map(q => map(q[0], q[1])), fit = typeof fitShape === 'function' ? fitShape({ pts, closed: true }, { type: 'arc', tol: 0.01, corner: true, ang: 20 }) : null;
      const sh = mkShape(fit ? fit.nodes : pts.map(q => NODE(q[0], q[1])), true, { layer: ly.id }); if (sh) { S.sel.add(sh.id); nS++; } } });
  commit(); renderSel(); if (typeof renderLayers === 'function') renderLayers(); setTab('dessin'); draw();
  toast(trf('{c} contour(s) sur {n} calque(s), un par profondeur : profils, poches et perçages à faire sur ces calques.', { c: nS, n: R.levels.length })); }
// panneau : pièce en deux faces (STL seulement)
function relTwoUi(it, set) { const stl = it.kind === 'stl', on = relTwo(it); $('#rlTwoBox').hidden = !stl; if (!stl) return; $('#rlTwo').checked = on; $('#rlJzRow').hidden = !on; $('#rlTwoInfo').hidden = !on; if (!on) return;
  const zH = +it.zH || 0, p = relJz(it); set('#rlJz', +(p * zH).toFixed(2)); const U = relUcGet(it); let a = 0, b = 0, n = 0; if (U) { const G = relGrid[it.id]; for (let q = 0; q < U.u.length; q++) { if (G && !G.d[q]) continue; n++; if (U.u[q] & 1) a++; if (U.u[q] & 2) b++; } }
  if (a / (n || 1) < 0.002) a = 0; if (b / (n || 1) < 0.002) b = 0; /* quelques points isolés sur les arêtes du maillage : pas une vraie contre-dépouille */ const pc = v => fr(v / n * 100, 1);
  $('#rlTwoInfo').textContent = trf('Face 1 : {a} mm au-dessus du plan de joint. Face 2 : {b} mm en dessous (pièce retournée).', { a: fr(zH * (1 - p), 2), b: fr(zH * p, 2) }) + ' ' + (a ? trf('Contre-dépouilles (en rouge sur le plan) : {a} % de la surface, cachées des deux côtés ; elles resteront pleines.', { a: pc(a) }) : tr('Aucune contre-dépouille : tout le modèle est accessible d’un côté ou de l’autre.')); }
function relTabUi(it, set) { const T = it.tabs || {}, tb = !!T.on; $('#rlTabs').checked = tb; $('#rlTabRow').hidden = $('#rlTabEditRow').hidden = $('#rlTabInfo').hidden = !tb; set('#rlTabN', T.list && T.on ? T.list.length : T.n || TAB_DEF.n); set('#rlTabL', +(T.L || TAB_DEF.L)); set('#rlTabT', +(T.t || TAB_DEF.t)); set('#rlTabW', +(T.W || TAB_DEF.W)); } // ponts d'attache : tous les reliefs (deux faces : au milieu de la pièce ; une face : sur le bas du relief)
function relUcGet(it) { const U = relUc[it.id], g = relGrid[it.id]; if (U && g && U.nx === g.nx && U.ny === g.ny && Math.abs(U.jz - relJz(it)) < 1e-6) return U; if (!relMesh[it.id] || !relTwo(it)) return null; relTwinRaster(it, false); return relUc[it.id] || null; } // après ouverture d'un projet : recalculé depuis le maillage
function relPanel(soft) { { const e = document.getElementById('relPrec'); if (e) e.value = String(relPrecK()); }
  const ul = $('#relList'), box = $('#relProps'); if (!ul) return; if (S.ui.relGrp && !relGroups().some(g => g.id === S.ui.relGrp)) S.ui.relGrp = null; relGrpPanel(); if (relVecPick && !relCur()) relVecPick = null; if (typeof rvReq === 'function') rvReq(); const it = relCur(); box.hidden = !it;
  if (it) {
    const o = outXY(it.x, it.y), set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v; };
    const an = S.ui.relAnchor || 'mc', pa = anchorPt(relBox(it), an), oa = outXY(pa[0], pa[1]); $$('#rlAnchor button').forEach(b => b.setAttribute('aria-pressed', b.dataset.a === an));
    relModeUi(it); set('#rlName', it.name); set('#rlX', +oa[0].toFixed(2)); set('#rlY', +oa[1].toFixed(2)); set('#rlW', +it.w.toFixed(2)); set('#rlH', +it.h.toFixed(2)); set('#rlTop', +(+it.top || 0).toFixed(2)); set('#rlBot', +(S.stock.t - (+it.top || 0) - (+it.zH || 0) - relBase(it)).toFixed(2)); set('#rlBase', +relBase(it).toFixed(2)); $('#rlBaseRow').hidden = relTwo(it); const lk = relLinked(it); $('#rlLinkRow').hidden = !(it.kind === 'image' && it.src && imgById(it.src)); $('#rlLink').checked = !!lk; relOrMigrate(it); set('#rlR', +(it.rot || 0).toFixed(1)); set('#rlRx', +(+it.rx || 0).toFixed(1)); set('#rlRy', +(+it.ry || 0).toFixed(1)); $('#rlRxRow').hidden = $('#rlRyRow').hidden = $('#rlFlatBtn').hidden = it.kind !== 'stl'; relTwoUi(it, set); relTabUi(it, set); set('#rlZ', +(+it.zH).toFixed(2)); set('#rlS', it.smooth || 0); $('#rlSv').textContent = it.smooth || 0; $('#rlMode').value = it.mode || 'add'; $('#rlInv').checked = !!it.invert;
    { const n = (it.clip || []).filter(id => { const x = shapeById(id); return x && x.closed; }).length, pk = relClipPick === it.id; $('#rlClipA').hidden = pk; $('#rlClipB').hidden = !pk; $('#rlClipT').textContent = pk ? trf('Cliquez dans la vue 2D les vecteurs fermés qui limitent le relief ({n} choisi(s)), puis validez.', { n: S.sel.size }) : n ? trf('Limité par {n} vecteur(s) fermé(s) : pas de relief en dehors.', { n }) : tr('Aucune limite : le relief occupe tout son cadre.'); $('#rlUnclip').disabled = !n; $('#rlCrop').disabled = !n; if (pk) $('#rlClipOk').disabled = !S.sel.size; }
    $('#rlInvRow').hidden = it.kind === 'stl' || !!it.gen;
    { const mb = $('#rlMergeSel'); if (mb) mb.hidden = relSelIds().length < 2; } /* 1.750 */
    $('#rlTexRow').hidden = it.kind !== 'tex'; if (it.kind === 'tex') $('#rlTexErr').textContent = it.tex && it.tex.err ? it.tex.err : ''; /* 1.747 : texture */
    relImUi(it);
    $('#rlCutRow').hidden = it.kind !== 'image'; $('#rlCut').checked = +it.cut > 0; $('#rlCutSRow').hidden = !(+it.cut > 0); $('#rlCutS').value = +it.cut || 8; $('#rlCutv').textContent = (+it.cut || 8) + ' %';
    { const G = it.gen; $('#rlGen').hidden = !G; if (!G) $('#rlSwTop').hidden = true; if (G) { $('#rlGP').value = G.prof || 'round'; $('#rlGPRow').hidden = G.type === 'sweep'; $('#rlGSRow').hidden = !(G.type === 'sweep' && G.all); if (G.all) $('#rlGS').value = String(G.secIdx); set('#rlGW', +(+G.W || 0).toFixed(2)); $('#rlGWRow').hidden = G.type === 'sweep' || G.type === 'loft'; $('#rlGWL').textContent = tr(G.type === 'dome' ? 'Largeur du bord (mm, 0 = jusqu’au centre)' : 'Largeur (mm)'); $('#rlGERow').hidden = G.type !== 'sweep' || !!(G.polys[0] && G.polys[0].closed); set('#rlGE', G.end ?? 100); $('#rlGPrRow').hidden = G.type !== 'sweep'; $('#rlGLinkRow').hidden = !(G.type === 'dome' || G.type === 'loft'); $('#rlGLink').checked = !!G.link; $('#rlGLink').disabled = !(G.rids && G.rids.length); $('#rlGPr').checked = !!G.prop; $('#rlGFRow').hidden = !(G.all || G.profs || (G.type === 'extrude' && G.sec && G.prof === 'custom')); { const t = G.type === 'extrude' ? 'Retourner le profil dessiné (de l’autre côté de la largeur)' : 'Retourner le profil (échanger les deux rails)'; if ($('#rlGFL').textContent !== t) $('#rlGFL').textContent = t; } { const ex = G.type === 'extrude', op = G.polys.every(p => !p.closed); $('#rlGSideRow').hidden = $('#rlGSharpRow').hidden = !ex; $('#rlGSide').value = G.side || 'center'; $('#rlGSharp').checked = !!G.sharp; $('#rlGPC').hidden = $('#rlGPC').disabled = !(ex && G.sec); if ($('#rlGSideIn').textContent !== (op ? 'À gauche du tracé' : 'Intérieur')) { $('#rlGSideIn').textContent = op ? 'À gauche du tracé' : 'Intérieur'; $('#rlGSideOut').textContent = op ? 'À droite du tracé' : 'Extérieur'; } } $('#rlGTRow').hidden = !(G.profs && G.profs.length > 1); $('#rlGT').checked = G.smoothT !== false; $('#rlGF').checked = !!G.secFlip; { const sw = G.type === 'sweep'; relSweepNorm(G); $('#rlSw').hidden = $('#rlSwTop').hidden = !sw; $('#rlGen').hidden = sw; /* tout le lissage est dans le cadre du haut */ if (sw) { $('#rlGSRow').hidden = $('#rlGTRow').hidden = $('#rlGFRow').hidden = true; $('#rlGERow').hidden = $('#rlGERow').hidden || !!(G.zmod && G.zmod.z); const t2 = tr('Garder les proportions des sections (plus haut là où les rails s’écartent)'); const pl = $('#rlGPrRow'); if (pl && pl.lastChild && pl.lastChild.textContent.trim() !== t2) pl.lastChild.textContent = ' ' + t2; relSwPanel(it); } if (G.type === 'dome' || G.type === 'loft') { $('#rlSw').hidden = $('#rlSwTop').hidden = false; $('#rlGen').hidden = true; $('#rlGERow').hidden = $('#rlGPrRow').hidden = true; relDoPanel(it); } if (G.type === 'extrude') { $('#rlSw').hidden = $('#rlSwTop').hidden = false; $('#rlGERow').hidden = $('#rlGPrRow').hidden = true; $('#rlGSideRow').hidden = $('#rlGSharpRow').hidden = $('#rlGFRow').hidden = true; $('#rlGen').hidden = true; /* tout est dans le cadre du haut */ relExPanel(it); } if (G.type === 'spin') { $('#rlSw').hidden = $('#rlSwTop').hidden = false; $('#rlGen').hidden = true; $('#rlGERow').hidden = $('#rlGPrRow').hidden = true; relSpPanel(it); } } const pi = $('#rlGInfo'); if (pi) { pi.hidden = true || G.type !== 'sweep'; pi.textContent = G.type !== 'sweep' ? '' : G.profs ? trf('{n} profils, placés à {p} de la longueur des rails : la section passe de l’un à l’autre.', { n: G.profs.length, p: G.profs.map(q => Math.round(q.t * 100) + ' %').join(', ') }) : G.all ? tr('Un profil : la même section tout le long.') : tr('Sans profil : section ronde.'); } } } const g = relGrid[it.id];
    $('#rlInfo').textContent = (it.kind === 'stl' ? trf('Modèle STL {w} × {h} × {z} mm, {n} triangles.', { w: fr(it.nat[0], 1), h: fr(it.nat[1], 1), z: fr(it.nat[2], 1), n: (it.tris || 0).toLocaleString() }) + ' ' : '') + (g ? trf('Grille source {a} × {b} points ({p} mm par point).', { a: g.nx, b: g.ny, p: fr(it.w / (g.nx - 1), 2) }) : tr('Données absentes : réimportez le fichier.'));
  }
  $('#relShow').checked = S.relief.show !== false; refreshToggles();
  if (soft) return; relSummary();
  ul.innerHTML = ''; if (!S.relief.items.length) { ul.innerHTML = '<li class="hint">' + tr('Aucun élément. Importez une image en niveaux de gris ou un modèle STL, ou posez une texture.') + '</li>'; return; }
  relGrpClean(); const gShown = new Set();
  S.relief.items.forEach((x, k) => { if (x.twin) return; /* dessous d'une pièce en deux faces : il suit son relief, pas de ligne à lui */
    const G = relGrpOf(x); if (G && !gShown.has(G.id)) { gShown.add(G.id); ul.appendChild(relGrpLi(G)); } if (G && G.open === false) return;
    const li = document.createElement('li'); li.className = 'imgrow' + (G ? ' ingrp' : '') + (x.id === S.relSel && !(G && S.ui.relGrp === G.id) ? ' on' : '') + (G && S.ui.relGrp === G.id ? ' ong' : '');
    li.innerHTML = '<span class="relk"></span><span></span><button class="fbadge' + (relFace(x) === 2 ? ' f2' : '') + '" data-i="face" title="' + tr(relTwo(x) ? 'Pièce en deux faces : dessus en face 1, dessous en face 2' : 'Face usinée : cliquer pour changer (F1 = dessus, F2 = dessous)') + '">' + (relTwo(x) ? 'F1+2' : relFace(x) === 2 ? 'F2' : 'F1') + '</button><button class="iconbtn" data-i="up" title="' + tr('Monter') + '" aria-label="' + tr('Monter') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 14l5-5 5 5"/></svg></button><button class="iconbtn" data-i="vis" title="' + tr(x.visible ? 'Masquer' : 'Afficher') + '" aria-label="' + tr('Visibilité') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/>' + (x.visible ? '<circle cx="12" cy="12" r="3"/>' : '<path d="M4 20L20 4"/>') + '</svg></button><button class="iconbtn" data-i="del" title="' + tr('Supprimer ce relief') + '" aria-label="' + tr('Supprimer ce relief') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>';
    li.querySelector('.relk').textContent = x.kind === 'stl' ? 'STL' : x.kind === 'fused' ? 'FUS' : x.kind === 'tex' ? 'TEX' : x.gen ? { dome: 'DÔME', extrude: 'EXTR', sweep: 'RAIL', spin: 'RÉVO', loft: 'RACC' }[x.gen.type] : 'IMG'; li.children[1].textContent = x.name + ' · ' + tr({ add: 'Ajouter', sub: 'Soustraire', max: 'Garder le plus haut', min: 'Garder le plus bas', blend: 'Mélanger' }[x.mode || 'add']);
    li.onclick = e => { if (!e.target.closest('[data-i]')) { S.ui.relGrp = null; relMulti.clear(); } /* 1.627 : un relief d'un groupe choisi dans la liste se modifie seul */ const b = e.target.closest('[data-i]'); if (b) { e.stopPropagation(); if (b.dataset.i === 'del') { S.relSel = x.id; imgAct('relDel'); return; } if (b.dataset.i === 'face') { if (relTwo(x)) return; relSetFace(x, relFace(x) === 2 ? 1 : 2); toast(trf('Relief usiné sur la face {f} : mettez à jour ses parcours.', { f: relFace(x) })); } else if (b.dataset.i === 'vis') x.visible = !x.visible; else if (k > 0) { const A = S.relief.items; let j = k - 1; while (j > 0 && A[j].twin) j--; [A[j], A[k]] = [A[k], A[j]]; relTwinSync(); } relBump(); relDirty = true; commit(false); relPanel(); draw(); return; } S.relSel = x.id; relPanel(); draw(); };
    li.draggable = true; /* glisser-déposer pour changer l'ordre (la flèche fait monter d'un cran) */
    li.addEventListener('dragstart', e => { relDragId = x.id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', x.id); } catch { } li.classList.add('dragging'); });
    li.addEventListener('dragend', () => { relDragId = null; li.classList.remove('dragging'); $$('#relList .dropb, #relList .dropa').forEach(q => q.classList.remove('dropb', 'dropa')); });
    li.addEventListener('dragover', e => { if (!relDragId || relDragId === x.id) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const r = li.getBoundingClientRect(), af = e.clientY > r.top + r.height / 2; li.classList.toggle('dropa', af); li.classList.toggle('dropb', !af); });
    li.addEventListener('dragleave', () => li.classList.remove('dropb', 'dropa'));
    li.addEventListener('drop', e => { if (!relDragId || relDragId === x.id) return; e.preventDefault(); const r = li.getBoundingClientRect(), af = e.clientY > r.top + r.height / 2, A = S.relief.items, from = A.findIndex(q => q.id === relDragId); if (from < 0) return; const m = A.splice(from, 1)[0]; A.splice(A.indexOf(x) + (af ? 1 : 0), 0, m); relDragId = null; relBump(); relDirty = true; commit(false); relPanel(); draw(); });
    li.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); relMenu(x, e.clientX, e.clientY); });
    longPress(li, e => { if (e.target.closest('button')) return false; const r = li.getBoundingClientRect(); relMenu(x, r.left + 40, r.top + r.height / 2); });
    ul.appendChild(li);
  });
}
/* 1.627 : ligne d'un groupe dans la liste : déplier, nom et mode, œil, dégrouper ; clic : choisir tout le groupe */
function relGrpLi(G) { const li = document.createElement('li'), on = S.ui.relGrp === G.id, M = relGrpMembers(G), ML = { add: 'Ajouter', sub: 'Soustraire', max: 'Garder le plus haut', min: 'Garder le plus bas' };
  li.className = 'imgrow grprow' + (on ? ' on' : '');
  li.innerHTML = '<button class="iconbtn" data-g="open" aria-label="' + tr(G.open === false ? 'Déplier' : 'Replier') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="transform:rotate(' + (G.open === false ? -90 : 0) + 'deg)"><path d="M7 10l5 5 5-5"/></svg></button><span></span><button class="iconbtn" data-g="ungrp" title="' + tr('Dégrouper') + '" aria-label="' + tr('Dégrouper') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg></button><button class="iconbtn" data-g="vis" title="' + tr(G.visible === false ? 'Afficher' : 'Masquer') + '" aria-label="' + tr('Visibilité') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/>' + (G.visible === false ? '<path d="M4 4l16 16"/>' : '<circle cx="12" cy="12" r="3"/>') + '</svg></button>';
  li.children[1].textContent = G.name + ' · ' + M.length + ' · ' + tr(ML[G.mode || 'add'] || 'Ajouter');
  li.onclick = e => { const b = e.target.closest('[data-g]'); if (b) { e.stopPropagation(); const a = b.dataset.g; if (a === 'open') { G.open = G.open === false; relPanel(); return; } if (a === 'ungrp') { relUngroup(G.id); return; } if (a === 'vis') { G.visible = G.visible === false; relGrpDone(); return; } } relGrpSel(G); };
  li.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); relGrpMenu(G, e.clientX, e.clientY); });
  longPress(li, e => { if (e.target.closest('button')) return false; const r = li.getBoundingClientRect(); relGrpMenu(G, r.left + 40, r.top + r.height / 2); });
  return li; }
function relGrpMenu(G, cx, cy) { relGrpSel(G); cmOpen([
  { label: 'Renommer', fn: () => setTimeout(() => { const f = $('#rgName'); if (f) { f.focus(); f.select(); } }, 30) },
  { label: G.visible === false ? 'Afficher' : 'Masquer', fn: () => { G.visible = G.visible === false; relGrpDone(); } },
  { label: 'Dégrouper', ico: 'ungroup', kbd: 'Ctrl+Maj+G', fn: () => relUngroup(G.id) },
  { label: 'Fusionner en un seul relief', fn: () => relGrpMerge(G) }], cx, cy, G.name); }
/* propriétés du groupe choisi : panneau comme celui d'un relief (nom, combinaison, position et taille du cadre, rotation, décalage) */
function relGrpCur() { return S.ui.relGrp && !S.relSel ? relGroups().find(g => g.id === S.ui.relGrp) || null : null; }
function relGrpPanel() { const box = $('#relGrpBox'); if (!box) return; const G = relGrpCur(); box.hidden = !G; if (!G) return; const set = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = v; };
  const b = relGrpBox(G), bb = { x0: b[0], y0: b[1], x1: b[2], y1: b[3] }, an = S.ui.relAnchor || 'mc', pa = anchorPt(bb, an), oa = outXY(pa[0], pa[1]); $$('#rgAnchor button').forEach(x => x.setAttribute('aria-pressed', x.dataset.a === an));
  set('#rgName', G.name); set('#rgX', +oa[0].toFixed(2)); set('#rgY', +oa[1].toFixed(2)); set('#rgW', +(b[2] - b[0]).toFixed(2)); set('#rgH', +(b[3] - b[1]).toFixed(2)); set('#rgR', +(+G.rot || 0).toFixed(1)); set('#rgDz', +(+G.dz || 0).toFixed(2));
  const B = $('#rgModeB'); if (!B.childElementCount) { B.innerHTML = Object.entries(REL_MODES).filter(([k]) => k !== 'blend').map(([k, v]) => '<button type="button" data-m="' + k + '" title="' + escHtml(tr(v[1])) + '">' + v[2] + '<span>' + escHtml(tr(v[0])) + '</span></button>').join(''); B.onclick = e => { const x = e.target.closest('button[data-m]'), G2 = relGrpCur(); if (!x || !G2) return; G2.mode = x.dataset.m; relGrpDone(); }; }
  B.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.m === (G.mode || 'add')));
  const M = relGrpMembers(G); $('#rgInfo').textContent = trf('Groupe de {n} reliefs : {l}. Cliquez un relief dans la liste pour le modifier seul.', { n: M.length, l: M.map(i => '« ' + i.name + ' »').join(', ') }); }
function bindRelGrp() { if (!$('#relGrpBox')) return; const num = id => parseFloat($(id).value), G = () => relGrpCur();
  const box = () => { const b = relGrpBox(G()); return { x0: b[0], y0: b[1], x1: b[2], y1: b[3] }; };
  $('#rgName').addEventListener('change', e => { const g = G(); if (g) { g.name = e.target.value.trim() || g.name; relGrpDone(); } });
  $('#rgDz').addEventListener('change', () => { const g = G(); if (g) { g.dz = num('#rgDz') || 0; relGrpDone(); } });
  $('#rgX').onchange = $('#rgY').onchange = () => { const g = G(); if (!g) return; const q = inXY(isFinite(num('#rgX')) ? num('#rgX') : 0, isFinite(num('#rgY')) ? num('#rgY') : 0), pa = anchorPt(box(), S.ui.relAnchor || 'mc'), dx = q[0] - pa[0], dy = q[1] - pa[1]; for (const it of relGrpMembers(g)) { it.x += dx; it.y += dy; } relTwinSync(); relGrpDone(); };
  const scl = (k) => { const g = G(); if (!g || !(k > 0) || Math.abs(k - 1) < 1e-9) return; relGrpXf(g, 0, k, $('#rgLock').checked, anchorPt(box(), S.ui.relAnchor || 'mc')); };
  $('#rgW').onchange = () => { const b = box(), v = num('#rgW'); if (v > 0) scl(v / (b.x1 - b.x0)); };
  $('#rgH').onchange = () => { const b = box(), v = num('#rgH'); if (v > 0) scl(v / (b.y1 - b.y0)); };
  $('#rgR').onchange = () => { const g = G(), v = num('#rgR'); if (!g || !isFinite(v)) return; const d = v - (+g.rot || 0); g.rot = v; if (d) relGrpXf(g, d, 1); else relGrpDone(); };
  $('#rgAnchor').addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (!b) return; S.ui.relAnchor = b.dataset.a; relGrpPanel(); });
  { const b = $('#rgLockB'), c = $('#rgLock'); b.addEventListener('click', () => { c.checked = !c.checked; b.setAttribute('aria-pressed', c.checked); b.title = tr(c.checked ? 'Garder les proportions (Z suit la taille)' : 'L’épaisseur ne change pas'); }); }
  $('#rgUngrp').addEventListener('click', () => relUngroup());
  $('#rgMerge').addEventListener('click', () => { const g = G(); if (g) relGrpMerge(g); }); }
let relDragId = null;
/* clic droit (ou appui long) sur un élément de la liste des reliefs */
function relMenu(x, cx, cy) { const A = S.relief.items, i = A.indexOf(x), n = A.length, done = () => { relBump(); relDirty = true; commit(false); relPanel(); draw(); }, mv = to => { if (to === i) return; A.splice(to, 0, A.splice(i, 1)[0]); done(); }, sel = () => { S.relSel = x.id; };
  cmOpen([
    { label: 'Modifier', fn: () => { sel(); relPanel(); draw(); } },
    { label: 'Renommer', fn: () => { sel(); relPanel(); draw(); setTimeout(() => { const f = $('#rlName'); if (f) { f.focus(); f.select(); } }, 30); } },
    { label: 'Dupliquer', ico: 'dup', fn: () => { sel(); relDup(); } },
    { label: 'Copier', ico: 'copy', kbd: 'Ctrl+C', fn: () => clipCopyRel(x.id) },
    { label: 'Coller', ico: 'paste', kbd: 'Ctrl+V', fn: () => clipPaste() },
    '-',
    { label: 'Monter', fn: () => mv(i - 1), off: i === 0 },
    { label: 'Descendre', fn: () => mv(i + 1), off: i === n - 1 },
    { label: 'Mettre en premier', ico: 'top', fn: () => mv(0), off: i === 0 },
    { label: 'Mettre en dernier', ico: 'bottom', fn: () => mv(n - 1), off: i === n - 1 },
    { label: relFace(x) === 2 ? 'Usiner sur la face 1 (dessus)' : 'Usiner sur la face 2 (dessous)', fn: () => { relSetFace(x, relFace(x) === 2 ? 1 : 2); toast(trf('Relief usiné sur la face {f} : mettez à jour ses parcours.', { f: relFace(x) })); done(); } },
    { label: x.visible ? 'Masquer' : 'Afficher', fn: () => { x.visible = !x.visible; done(); } },
    relSelIds().length > 1 && !x.grp ? { label: 'Grouper la sélection', ico: 'group', kbd: 'Ctrl+G', fn: () => relGroup() } : null,
    x.grp ? { label: 'Dégrouper', ico: 'ungroup', kbd: 'Ctrl+Maj+G', fn: () => relUngroup(x.grp) } : null,
    relSelIds().length > 1 ? { label: 'Fusionner la sélection', fn: () => relSelMerge() } : null,
    { label: 'Créer le contour', fn: () => { sel(); relPanel(); act('relOutline'); } },
    { label: 'Miroir sur une ligne…', fn: () => { if (!relSelIds().includes(x.id)) sel(); relPickStart('mir'); } },
    { label: 'Copie en miroir…', fn: () => { if (!relSelIds().includes(x.id)) sel(); relPickStart('mir', true); } },
    { label: 'Copie en réseau…', fn: () => { if (!relSelIds().includes(x.id)) sel(); act('relArray'); } },
    { label: 'Coupe…', fn: () => relPickStart('sec') },
    { label: 'Sculpter…', fn: () => { sel(); scOpen(); } },
    { label: 'Fondu…', fn: () => { sel(); fadeOpen(); } },
    { label: 'Enveloppe…', fn: () => { if (!relSelIds().includes(x.id)) sel(); envOpen(); } },
    ...(it.kind === 'stl' && relMesh[it.id] ? [{ label: 'Contours par niveau (pièce plate)', fn: () => { sel(); relPanel(); act('relLevels'); } }, { label: 'Trancher le modèle…', fn: () => { sel(); relPanel(); slOpen(); } }] : []),
    { label: 'Exporter en STL', fn: () => relExportStl(x) },
    { label: 'Exporter en image (PNG)', fn: () => relExportPng(x) },
    '-',
    { label: 'Supprimer', ico: 'del', kbd: 'Suppr', danger: true, fn: () => { S.relSel = x.id; imgAct('relDel'); } }], cx, cy, x.name); }
function bindRelPanel() {
  const num = id => parseFloat(String($(id).value).replace(',', '.'));
  $('#fRelImg').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) relImportImage(f); };
  $('#fRelStl').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) relImportStl(f); };
  $('#rlName').onchange = () => relSet(i => { i.name = $('#rlName').value.trim() || i.name; });
  $('#rlX').onchange = $('#rlY').onchange = () => relSet(i => { const q = inXY(isFinite(num('#rlX')) ? num('#rlX') : 0, isFinite(num('#rlY')) ? num('#rlY') : 0), pa = anchorPt(relBox(i), S.ui.relAnchor || 'mc'); i.x += q[0] - pa[0]; i.y += q[1] - pa[1]; });
  $$('#rlAnchor button').forEach(b => b.onclick = () => { S.ui.relAnchor = b.dataset.a; relPanel(true); });
  $('#rlTop').onchange = () => relSet(i => { const v = num('#rlTop'); if (isFinite(v)) i.top = v; });
  $('#rlBot').onchange = () => relSet(i => { const v = num('#rlBot'); if (isFinite(v)) i.top = S.stock.t - v - (+i.zH || 0) - relBase(i); });
  $('#relPrec').onchange = e => relPrecSet(e.target.value);
  $('#rlBase').onchange = () => relSet(i => { const v = num('#rlBase'); i.base = v > 0 ? v : 0; });
  $('#rlLink').onchange = () => relSet(i => { i.linked = $('#rlLink').checked; });
  const keepA = (i, fn) => { const an = S.ui.relAnchor || 'mc', pa = anchorPt(relBox(i), an); fn(); const pb = anchorPt(relBox(i), an); i.x += pa[0] - pb[0]; i.y += pa[1] - pb[1]; };
  $('#rlW').onchange = () => relSet(i => { const v = num('#rlW'); if (!(v > 0)) return; keepA(i, () => { if ($('#rlLock').checked) { i.h *= v / i.w; i.zH *= v / i.w; } i.w = v; }); });
  $('#rlH').onchange = () => relSet(i => { const v = num('#rlH'); if (!(v > 0)) return; keepA(i, () => { if ($('#rlLock').checked) { i.w *= v / i.h; i.zH *= v / i.h; } i.h = v; }); });
  $('#rlR').onchange = () => relSet(i => { const v = num('#rlR'); if (isFinite(v)) i.rot = v; });
  $('#rlFx').onclick = () => relSet(i => { i.fx = !i.fx; }); $('#rlFy').onclick = () => relSet(i => { i.fy = !i.fy; }); // 1.712 : miroir
  const relTilt = k => relSet(i => { const v = num(k === 'rx' ? '#rlRx' : '#rlRy'); if (!isFinite(v) || i.kind !== 'stl') return; i[k] = ((v % 360) + 540) % 360 - 180; rvReraster(i, true); });
  $('#rlRx').onchange = () => relTilt('rx'); $('#rlRy').onchange = () => relTilt('ry');
  /* 1.704 : « Mettre à plat » : chaque clic pose le modèle sur la face plane suivante (de la plus grande à la plus petite) */
  $('#rlFlatBtn').onclick = () => relSet(i => { if (i.kind !== 'stl') return; const L = stlFlatFaces(i); if (!L.length) { toast(tr('Aucune face plane d’appui trouvée sur ce modèle.')); return; }
    let k = Number.isInteger(i._fk) && i._fk < L.length ? i._fk : -1; const same = f => { const g = stlFlatAngles(f.n); return Math.abs(g.rx - (+i.rx || 0)) < 0.05 && Math.abs(g.ry - (+i.ry || 0)) < 0.05; };
    if (k < 0 || !same(L[k])) k = L.findIndex(same); k = (k + 1) % L.length; const g = stlFlatAngles(L[k].n); i.rx = +g.rx.toFixed(3); i.ry = +g.ry.toFixed(3); i._fk = k; Object.defineProperty(i, '_fk', { enumerable: false, writable: true, configurable: true });
    rvReraster(i, true); toast(trf('Face {k} sur {n} posée à plat sur la table ({a} cm²). Cliquez encore pour la suivante.', { k: k + 1, n: L.length, a: fr(L[k].a / 100, 1) })); });
  $('#rlZ').onchange = () => relSet(i => { const v = num('#rlZ'); if (v >= 0) i.zH = v; });
  $('#rlTwo').onchange = e => { const it = relCur(); if (!it) return; if (e.target.checked && !relMesh[it.id]) { e.target.checked = false; return toast(tr('Maillage du modèle absent : réimportez le fichier STL.')); } relSet(i => { if (e.target.checked) { i.two = { jz: 0.5, user: false, v: 2 }; i.face = 1; } else { delete i.two; relTwinSync(); } rvReraster(i, true); }); if (e.target.checked) { const tw = relTwinOf(relCur()); toast(trf('Pièce en deux faces : le dessous sera usiné en face 2 (retournement {a}). Réglez le plan de joint dans la vue 3D.', { a: S.stock.flip === 'y' ? tr('autour de Y') : tr('autour de X') })); if (tw) relSetFace(tw, 2); } };
  const tabSet = fn => relSet(i => { i.tabs = { ...TAB_DEF, list: [], ...(i.tabs || {}) }; fn(i.tabs, i); });
  $('#rlTabs').onchange = e => tabSet((T, i) => { T.on = e.target.checked; if (T.on && !T.list.length) relTabAuto(i); });
  $('#rlTabN').onchange = () => tabSet((T, i) => { const v = Math.round(num('#rlTabN')); if (v >= 1) { T.n = Math.min(24, v); relTabAuto(i); } });
  for (const [id, k, mn] of [['#rlTabL', 'L', 0.5], ['#rlTabT', 't', 0.2], ['#rlTabW', 'W', 1]]) $(id).onchange = () => tabSet(T => { const v = num(id); if (v >= mn) T[k] = v; });
  $('#rlJz').onchange = () => relSet(i => { const v = num('#rlJz'), zH = +i.zH || 0; if (!relTwo(i) || !(v >= 0) || !(zH > 0)) return; i.two.jz = Math.max(0, Math.min(1, v / zH)); i.two.user = true; rvReraster(i, true); });
  { const F = { Br: 'br', Ct: 'ct', Dn: 'dn', Sh: 'sh', St: 'st', BgT: 'bgt' }; for (const [id, k] of Object.entries(F)) { const el = $('#rlIm' + id); el.oninput = () => relImLbl(); el.onchange = () => relSet(i => { i.im = { ...(i.im || {}), [k]: +el.value }; }); }
    $('#rlImLv').onchange = () => relSet(i => { i.im = { ...(i.im || {}), lv: $('#rlImLv').checked }; }); $('#rlImBg').onchange = () => relSet(i => { i.im = { ...(i.im || {}), bg: $('#rlImBg').checked, bgt: (i.im && +i.im.bgt) || 12 }; });
    $('#rlImReset').onclick = () => relSet(i => { delete i.im; }); }
  $('#rlS').oninput = () => { $('#rlSv').textContent = $('#rlS').value; }; $('#rlS').onchange = () => relSet(i => { i.smooth = +$('#rlS').value; });
  $('#rlMode').onchange = () => relSet(i => { i.mode = $('#rlMode').value; }); $('#rlInv').onchange = () => relSet(i => { i.invert = $('#rlInv').checked; });
  $('#rlCut').onchange = () => relSet(i => { i.cut = $('#rlCut').checked ? +$('#rlCutS').value || 8 : 0; }); $('#rlCutS').oninput = () => { $('#rlCutv').textContent = $('#rlCutS').value + ' %'; }; $('#rlCutS').onchange = () => relSet(i => { i.cut = +$('#rlCutS').value; });
  const regen = fn => { const it = relCur(); if (!it || !it.gen) return; fn(it.gen); try { relRegen(it); } catch (e) { toast(e.message); } relBump(); relDirty = true; commit(false); relPanel(true); draw(); };
  $('#rlGP').onchange = () => regen(G => { G.prof = $('#rlGP').value === 'custom' && !G.sec ? (G.prof || 'round') : $('#rlGP').value; });
  $('#rlGSide').onchange = () => regen(G => { G.side = $('#rlGSide').value; });
  $('#rlGSharp').onchange = () => regen(G => { G.sharp = $('#rlGSharp').checked; });
  $('#rlGLink').onchange = () => { const it = relCur(); if (!it || !it.gen) return; it.gen.link = $('#rlGLink').checked; if (it.gen.link) { it.gen.sig = null; relSweepSync(true); relPanel(true); draw(); } commit(false); };
  $('#rlGS').onchange = () => regen(G => { relSweepRoles(G, +$('#rlGS').value); });
  $('#rlGF').onchange = () => regen(G => { const f = $('#rlGF').checked; if (G.type === 'extrude') { if (G.sec && !!G.secFlip !== f) G.sec = G.sec.slice().reverse(); G.secFlip = f; } else if (G.profs) { if (!!G.secFlip !== f) G.profs.forEach(q => q.sec = q.sec.slice().reverse()); G.secFlip = f; } else { G.secFlip = f; relSweepRoles(G, G.secIdx); } });
  $('#rlGT').onchange = () => regen(G => { G.smoothT = $('#rlGT').checked; });
  $('#rlGW').onchange = () => regen(G => { const v = num('#rlGW'); if (v >= 0) G.W = v; });
  $('#rlGE').onchange = () => regen(G => { const v = num('#rlGE'); if (v >= 0) G.end = v; });
  $('#rlGPr').onchange = () => regen(G => { G.prop = $('#rlGPr').checked; if (G.prop) G.propMax = false; });
  { const B = $('#rlSw'); B.addEventListener('click', e => { const b = e.target.closest('button[data-sw]'); if (!b) return; if (b.classList.contains('rlsw-sel') && !/off$/.test(b.dataset.sw)) relSelGo(b); else relSwAct(b.dataset.sw, b); }); B.addEventListener('change', e => { const c = e.target.closest('input[data-sw], select[data-sw]'); if (c) relSwAct(c.dataset.sw, c); });
    B.addEventListener('pointerover', e => { const r = e.target.closest('.rlsw-sec'); const k = r ? +r.dataset.k : -1; if (k !== relSwHover) { relSwHover = k; draw(); } }); B.addEventListener('pointerleave', () => { if (relSwHover !== -1) { relSwHover = -1; draw(); } }); }
  $('#relShow').onchange = () => { S.relief.show = $('#relShow').checked; const c = $('#cfgRelShow'); if (c) c.checked = S.relief.show; commit(false); refreshToggles(); draw(); };
}
// ---- formes créées à partir du dessin : dôme, extrusion le long d'un vecteur, lissage entre deux rails ----
// distance euclidienne exacte (Felzenszwalb) : f = 0 sur les germes, Infinity ailleurs ; renvoie la distance en points
function relEDT(f, nx, ny) {
  const BIG = 1e20, n = Math.max(nx, ny), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n), o = new Float64Array(n);
  for (let i = 0; i < f.length; i++) if (f[i] === Infinity) f[i] = BIG;
  const pass = len => { let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < len; q++) { let s = ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); while (s <= z[k]) { k--; s = ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); } k++; v[k] = q; z[k] = s; z[k + 1] = Infinity; }
    k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; o[q] = (q - v[k]) * (q - v[k]) + g[v[k]]; } };
  for (let x = 0; x < nx; x++) { for (let y = 0; y < ny; y++) g[y] = f[y * nx + x]; pass(ny); for (let y = 0; y < ny; y++) f[y * nx + x] = o[y]; }
  for (let y = 0; y < ny; y++) { for (let x = 0; x < nx; x++) g[x] = f[y * nx + x]; pass(nx); for (let x = 0; x < nx; x++) f[y * nx + x] = o[x]; }
  for (let i = 0; i < f.length; i++) f[i] = f[i] >= BIG * 0.5 ? Infinity : Math.sqrt(f[i]);
  return f;
}
const relProf = (pr, t) => { t = Math.max(0, Math.min(1, t)); return pr === 'concave' ? 1 - Math.sqrt(1 - t * t) : pr === 'angular' ? t : pr === 'flat' ? 1 : pr === 'ogee' ? (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)) : Math.sqrt(1 - (1 - t) * (1 - t)); };
function relGenGrid(G) {
  if ((G.type === 'sweep' && !relSwReady(G)) || (G.type === 'spin' && !relSpReady(G)) || (G.type === 'extrude' && !relExReady(G)) || ((G.type === 'dome' || G.type === 'loft') && !relDoReady(G))) return { g: { nx: 2, ny: 2, d: new Uint16Array(4) }, box: relSwPendBox(G) }; /* lissage en attente de ses rails, révolution de son profil */
  const exNew = relExIsNew(G), exBand = Math.max(0.01, +G.W || 1), P = G.polys, pad = G.type === 'extrude' ? (exNew ? (G.side && G.side !== 'center' ? exBand : exBand / 2) * (G.sharp ? 4 : 1) + 0.5 : (+G.W || 1) / 2 + 0.5) : G.tight ? 0 : 0.5; /* dôme, raccord récents : cadre du relief = cadre du dessin (cercle de 50 → relief de 50 × 50) */ let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pl of (G.type === 'spin' ? [{ pts: (B => [[B[0], B[1]], [B[2], B[3]]])(relSpinFn(G).box) }] : P)) for (const q of pl.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad; const W = x1 - x0, Hh = y1 - y0, c = Math.max(0.04 / relPrecK(), Math.max(W, Hh) / (1023 * relPrecK())), nx = Math.max(2, Math.round(W / c) + 1), ny = Math.max(2, Math.round(Hh / c) + 1), N = nx * ny;
  const X = i => x0 + i * c, Y = j => y1 - j * c, h = new Float32Array(N).fill(NaN);
  // distance exacte aux segments des vecteurs (la distance sur la grille fait des marches : sur une pente raide, elles deviennent des vagues)
  const segIdx = pls => { const B = c * 8, M = new Map(), key = (a, b) => a + ',' + b;
    for (const pl of pls) { const a = pl.closed !== false ? [...pl.pts, pl.pts[0]] : pl.pts; for (let k = 0; k + 1 < a.length; k++) { const A = a[k], Bq = a[k + 1], sg = [A[0], A[1], Bq[0], Bq[1]]; const i0 = Math.floor(Math.min(A[0], Bq[0]) / B), i1 = Math.floor(Math.max(A[0], Bq[0]) / B), j0 = Math.floor(Math.min(A[1], Bq[1]) / B), j1 = Math.floor(Math.max(A[1], Bq[1]) / B); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const kk = key(i, j); if (!M.has(kk)) M.set(kk, []); M.get(kk).push(sg); } } }
    return (x, y, r, qx = x, qy = y) => { let best = Infinity; const i0 = Math.floor((qx - r) / B), i1 = Math.floor((qx + r) / B), j0 = Math.floor((qy - r) / B), j1 = Math.floor((qy + r) / B);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const L = M.get(key(i, j)); if (!L) continue; for (const [ax, ay, bx, by] of L) { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0, ex = ax + dx * t - x, ey = ay + dy * t - y, d = ex * ex + ey * ey; if (d < best) best = d; } }
      return Math.sqrt(best); }; };
  const exactBand = (f, dist, band, scale = 1) => { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, v = f[q]; if (!(v < band)) continue; const d = dist(X(i), Y(j), (v + 1.5) * c); if (d < Infinity) f[q] = d / c * scale; } };
  if (G.type === 'dome') {
    const ins = new Uint8Array(N); // remplissage pair-impair
    for (let j = 0; j < ny; j++) { const y = Y(j), xs = []; for (const pl of P) { const a = pl.pts; for (let k = 0; k < a.length; k++) { const A = a[k], B = a[(k + 1) % a.length]; if ((A[1] <= y) !== (B[1] <= y)) xs.push(A[0] + (y - A[1]) * (B[0] - A[0]) / (B[1] - A[1])); } } xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) { const i0 = Math.max(0, Math.ceil((xs[k] - x0) / c)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - x0) / c)); for (let i = i0; i <= i1; i++) ins[j * nx + i] = 1; } }
    const f = new Float64Array(N); for (let i = 0; i < N; i++) f[i] = ins[i] ? Infinity : 0; relEDT(f, nx, ny);
    for (let i = 0; i < N; i++) if (ins[i]) f[i] -= 0.5; // distance au bord (en mailles) : le bord est à mi-chemin entre deux mailles
    { const SG = []; for (const pl of P) { const a = pl.closed !== false ? [...pl.pts, pl.pts[0]] : pl.pts; for (let k = 0; k + 1 < a.length; k++) SG.push(a[k][0], a[k][1], a[k + 1][0], a[k + 1][1]); }
      let nin = 0; for (let i = 0; i < N; i++) if (ins[i]) nin++;
      if (SG.length / 4 * nin <= 2.5e8) { // distance exacte partout (petit contour) : surface sans facettes de la grille
        const ns = SG.length; for (let j = 0; j < ny; j++) { const y = Y(j); for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!ins[q]) continue; const x = X(i); let b = Infinity; for (let k = 0; k < ns; k += 4) { const ax = SG[k], ay = SG[k + 1], dx = SG[k + 2] - ax, dy = SG[k + 3] - ay, l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0, ex = ax + dx * t - x, ey = ay + dy * t - y, d = ex * ex + ey * ey; if (d < b) b = d; } f[q] = Math.sqrt(b) / c; } } }
      else { // grand contour : on cherche les segments près du point du bord le plus proche (estimé par la pente de la distance)
        const g0 = Float64Array.from(f), dist = segIdx(P);
        for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const q = j * nx + i; if (!ins[q]) continue; const d = g0[q], gx = (g0[q + 1] - g0[q - 1]) / 2, gy = -(g0[q + nx] - g0[q - nx]) / 2, gn = Math.hypot(gx, gy); if (!(gn > 0.3) || d !== d || d === Infinity) continue;
          const x = X(i), y = Y(j), qx = x - gx / gn * d * c, qy = y - gy / gn * d * c, e = dist(x, y, 3 * c, qx, qy); if (e < Infinity && Math.abs(e / c - d) < 1.5) f[q] = e / c; } } }
    let dm = 0; for (let i = 0; i < N; i++) if (ins[i] && f[i] > dm) dm = f[i]; const Wd = +G.W > 0 ? +G.W / c : dm; if (!dm) throw new Error(tr('Forme trop petite.'));
    for (let i = 0; i < N; i++) if (ins[i]) h[i] = relProf(G.prof, f[i] / Math.max(0.5, Wd));
  } else if (G.type === 'loft') { // raccord : haut (1) dans le contour intérieur, bas (0) sur le contour extérieur, pente entre les deux
    const fill = pl => { const ins = new Uint8Array(N), a = pl.pts; for (let j = 0; j < ny; j++) { const y = Y(j), xs = []; for (let k = 0; k < a.length; k++) { const A = a[k], B = a[(k + 1) % a.length]; if ((A[1] <= y) !== (B[1] <= y)) xs.push(A[0] + (y - A[1]) * (B[0] - A[0]) / (B[1] - A[1])); } xs.sort((u, v) => u - v); for (let k = 0; k + 1 < xs.length; k += 2) { const i0 = Math.max(0, Math.ceil((xs[k] - x0) / c)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - x0) / c)); for (let i = i0; i <= i1; i++) ins[j * nx + i] = 1; } } return ins; };
    const edt = pl => { const f = new Float64Array(N).fill(Infinity), a = [...pl.pts, pl.pts[0]]; for (let k = 0; k + 1 < a.length; k++) { const A = a[k], B = a[k + 1], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / (c * 0.5))); for (let s2 = 0; s2 <= n; s2++) { const i = Math.round((A[0] + (B[0] - A[0]) * s2 / n - x0) / c), j = Math.round((y1 - (A[1] + (B[1] - A[1]) * s2 / n)) / c); if (i >= 0 && j >= 0 && i < nx && j < ny) f[j * nx + i] = 0; } } relEDT(f, nx, ny); exactBand(f, segIdx([pl]), 24); return f; };
    const out = P[0], inn = P[1], inO = fill(out), inI = fill(inn), dO = edt(out), dI = edt(inn);
    for (let i = 0; i < N; i++) { if (!inO[i]) continue; if (inI[i]) { h[i] = 1; continue; } const a = dO[i], b = dI[i], t = a + b > 0 ? a / (a + b) : 0; h[i] = relProf(G.prof, t); }
  } else if (G.type === 'extrude' && exNew) { relExtrudeNew(G, h, { nx, ny, c, X, Y }); // profil dessiné, intérieur / extérieur, coins vifs
  } else if (G.type === 'extrude') {
    const f = new Float64Array(N).fill(Infinity), hw = Math.max(c, (+G.W || 1) / 2);
    for (const pl of P) { const a = pl.closed ? [...pl.pts, pl.pts[0]] : pl.pts; for (let k = 0; k + 1 < a.length; k++) { const A = a[k], B = a[k + 1], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / (c * 0.5))); for (let s = 0; s <= n; s++) { const x = A[0] + (B[0] - A[0]) * s / n, y = A[1] + (B[1] - A[1]) * s / n, i = Math.round((x - x0) / c), j = Math.round((y1 - y) / c); if (i >= 0 && j >= 0 && i < nx && j < ny) f[j * nx + i] = 0; } } }
    relEDT(f, nx, ny); for (let i = 0; i < N; i++) { const d = f[i] * c; if (d <= hw) h[i] = relProf(G.prof, 1 - d / hw); }
  } else if (G.type === 'spin') { const F = relSpinFn(G); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = F.raw(X(i), Y(j));
  } else { // lissage entre deux rails : bandes de quadrilatères A_i, A_i+1, B_i+1, B_i, paramètre u en travers (moteur commun : relSweepBuild)
    const SW = relSweepBuild(G, L => Math.max(2, Math.ceil(L / (c * 2))));
    const tri = (P1, P2, P3) => { const [ax, ay] = P1, [bx, by] = P2, [qx, qy] = P3, den = (by - qy) * (ax - qx) + (qx - bx) * (ay - qy); if (Math.abs(den) < 1e-12) return;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, qx) - x0) / c)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, qx) - x0) / c)), j0 = Math.max(0, Math.floor((y1 - Math.max(ay, by, qy)) / c)), j1 = Math.min(ny - 1, Math.ceil((y1 - Math.min(ay, by, qy)) / c));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X(i), y = Y(j), l1 = ((by - qy) * (x - qx) + (qx - bx) * (y - qy)) / den, l2 = ((qy - ay) * (x - qx) + (ax - qx) * (y - qy)) / den, l3 = 1 - l1 - l2; if (l1 < -1e-7 || l2 < -1e-7 || l3 < -1e-7) continue;
        const v = SW.val(l1 * P1[2] + l2 * P2[2] + l3 * P3[2], l1 * P1[3] + l2 * P2[3] + l3 * P3[3], l1 * P1[4] + l2 * P2[4] + l3 * P3[4]), q = j * nx + i; if (!(h[q] >= v)) h[q] = v; } };
    for (const t of SW.T) tri(t[0], t[1], t[2]);
  }
  let mx = 0; for (let i = 0; i < N; i++) if (h[i] > mx) mx = h[i]; if (!(mx > 0)) mx = 1;
  if (exNew) { let i0 = nx, i1 = -1, j0 = ny, j1 = -1; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (h[j * nx + i] === h[j * nx + i]) { if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; } // cadre réduit à la forme
    if (i1 >= i0) { i0 = Math.max(0, i0 - 1); j0 = Math.max(0, j0 - 1); i1 = Math.min(nx - 1, i1 + 1); j1 = Math.min(ny - 1, j1 + 1); const nx2 = i1 - i0 + 1, ny2 = j1 - j0 + 1, d2 = new Uint16Array(nx2 * ny2);
      for (let j = 0; j < ny2; j++) for (let i = 0; i < nx2; i++) { const v = h[(j + j0) * nx + i + i0]; d2[j * nx2 + i] = v === v ? 1 + Math.round(Math.max(0, v / mx) * 65534) : 0; }
      return { g: { nx: nx2, ny: ny2, d: d2 }, box: [X(i0), Y(j1), X(i1), Y(j0)] }; } }
  const d = new Uint16Array(N); for (let i = 0; i < N; i++) d[i] = h[i] === h[i] ? 1 + Math.round(Math.max(0, h[i] / mx) * 65534) : 0;
  return { g: { nx, ny, d }, box: [x0, y0, x1, y1] };
}
// extrusion le long des vecteurs : section (profil tout fait ou dessiné) en travers d'une bande de largeur W,
// centrée sur le vecteur, à l'intérieur ou à l'extérieur (vecteur ouvert : à gauche ou à droite) ; coins arrondis ou vifs (onglet)
function relExtrudeNew(G, h, R) {
  const { nx, ny, c, X, Y } = R, pS = G.pS && G.pS.sec ? G.pS : null, pE = pS && G.pE && G.pE.sec ? G.pE : null, zm = G.zmod && G.zmod.z && G.zmod.z.length > 1 ? G.zmod.z : null;
  const W = Math.max(c, pS ? Math.max(pS.w, pE ? pE.w : 0) : +G.W || 1), side = G.side || 'center', sharp = !!G.sharp, sec = G.prof === 'custom' && G.sec && G.sec.length > 1 ? G.sec : null;
  const Wt = t => pS ? Math.max(c, pE ? pS.w + (pE.w - pS.w) * t : pS.w) : W, val2 = (u, t) => { if (u < -1e-9 || u > 1 + 1e-9) return NaN; let v; if (pS) { const a = relSAt(pS.sec, u) * pS.h, b = pE ? relSAt(pE.sec, u) * pE.h : a; v = a + (b - a) * t; } else v = val(u); return zm ? v * relSAt(zm, t) : v; }; /* profil de départ → profil de fin, courbe de hauteur : t = position le long du rail (0..1) */
  const band = side === 'center' ? W / 2 : W, lim = 4 * band; // pointe des coins vifs coupée au-delà de 4 largeurs
  const sAt = u => { const x = Math.max(0, Math.min(1, u)) * (sec.length - 1), k = Math.min(sec.length - 2, Math.floor(x)); return sec[k] + (sec[k + 1] - sec[k]) * (x - k); };
  const val = u => u < -1e-9 || u > 1 + 1e-9 ? NaN : sec ? sAt(u) : relProf(G.prof || 'round', 1 - Math.abs(2 * u - 1));
  const ND = new Float64Array(nx * ny).fill(Infinity), NS = new Float64Array(nx * ny), NT = new Float64Array(nx * ny); // distance au tracé (la plus courte) et côté (+ : gauche / intérieur)
  for (const pl of G.polys) {
    let a = (G.rrev ? pl.pts.slice().reverse() : pl.pts).filter((q, k, A) => !k || Math.hypot(q[0] - A[k - 1][0], q[1] - A[k - 1][1]) > 1e-9); const cl = pl.closed !== false && a.length > 2; if (cl && Math.hypot(a[0][0] - a[a.length - 1][0], a[0][1] - a[a.length - 1][1]) < 1e-9) a = a.slice(0, -1);
    if (a.length < 2) continue; let ar = 0; if (cl) for (let k = 0; k < a.length; k++) { const p = a[k], q = a[(k + 1) % a.length]; ar += p[0] * q[1] - q[0] * p[1]; }
    const inSg = cl ? (ar > 0 ? 1 : -1) : 1; // gauche = intérieur pour un contour dans le sens direct
    const ns = cl ? a.length : a.length - 1, T = [], Ln = [];
    for (let k = 0; k < ns; k++) { const A = a[k], B = a[(k + 1) % a.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]); T.push([(B[0] - A[0]) / L, (B[1] - A[1]) / L]); Ln.push(L); }
    const cum = [0]; for (const L of Ln) cum.push(cum[cum.length - 1] + L); const Lt = cum[cum.length - 1] || 1;
    // remplissage pair-impair du contour fermé : le côté se lit sans ambiguïté (coins arrondis)
    let ins = null; if (cl && !sharp) { ins = new Uint8Array(nx * ny); for (let j = 0; j < ny; j++) { const y = Y(j), xs = []; for (let k = 0; k < a.length; k++) { const A = a[k], B = a[(k + 1) % a.length]; if ((A[1] <= y) !== (B[1] <= y)) xs.push(A[0] + (y - A[1]) * (B[0] - A[0]) / (B[1] - A[1])); } xs.sort((u, v) => u - v); for (let k = 0; k + 1 < xs.length; k += 2) { const i0 = Math.max(0, Math.ceil((xs[k] - X(0)) / c)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - X(0)) / c)); for (let i = i0; i <= i1; i++) ins[j * nx + i] = 1; } } }
    const reach = sharp ? lim + band : band;
    for (let k = 0; k < ns; k++) {
      const A = a[k], B = a[(k + 1) % a.length], t = T[k], L = Ln[k], tp = k > 0 || cl ? T[(k - 1 + ns) % ns] : null, tn = k < ns - 1 || cl ? T[(k + 1) % ns] : null;
      const i0 = Math.max(0, Math.floor((Math.min(A[0], B[0]) - reach - X(0)) / c)), i1 = Math.min(nx - 1, Math.ceil((Math.max(A[0], B[0]) + reach - X(0)) / c)), j0 = Math.max(0, Math.floor((Y(0) - Math.max(A[1], B[1]) - reach) / c)), j1 = Math.min(ny - 1, Math.ceil((Y(0) - Math.min(A[1], B[1]) + reach) / c));
      // coins vifs : partie du plan de ce segment, entre les bissectrices de ses deux coins ; pointe limitée
      const mA = tp ? [tp[0] + t[0], tp[1] + t[1]] : t, mB = tn ? [t[0] + tn[0], t[1] + tn[1]] : t;
      for (let j = j0; j <= j1; j++) { const y = Y(j); for (let i = i0; i <= i1; i++) { const x = X(i), q = j * nx + i, px = x - A[0], py = y - A[1], lt = px * t[0] + py * t[1], sl = t[0] * py - t[1] * px; let d, sg;
        if (sharp) { if (px * mA[0] + py * mA[1] < 0 || (x - B[0]) * mB[0] + (y - B[1]) * mB[1] > 0) continue;
          if (lt < -lim || lt > L + lim) continue; // pointe d'un coin très aigu : coupée
          d = Math.abs(sl); sg = sl >= 0 ? 1 : -1; }
        else { const u = Math.max(0, Math.min(L, lt)), ex = x - (A[0] + t[0] * u), ey = y - (A[1] + t[1] * u); d = Math.hypot(ex, ey); sg = ins ? (ins[q] ? inSg : -inSg) : (lt > 0 && lt < L ? (sl >= 0 ? 1 : -1) : (t[0] * ey - t[1] * ex >= 0 ? 1 : -1)); }
        if (d > reach || d >= ND[q]) continue; ND[q] = d; NS[q] = sg * inSg; NT[q] = (cum[k] + Math.max(0, Math.min(L, lt))) / Lt; } }
    }
  }
  for (let q = 0; q < nx * ny; q++) { const d = ND[q]; if (d === Infinity) continue; const s = d * NS[q]; // s > 0 : côté intérieur (gauche pour un vecteur ouvert)
    const t = NT[q], w = Wt(t), u = side === 'center' ? (s + w / 2) / w : side === 'in' ? s / w : -s / w, v = val2(u, t); if (v === v) h[q] = Math.max(0, v); }
}
// ---------- panneau « Rails et sections » (lissage entre deux rails, comme ArtCAM) ----------
var relSwPick = null, relSwHover = -1; // choix d'un point sur les rails dans la vue 2D : { id, k (section à placer) | ins: { pts, id }, step, tA }
function relGenMap(it) { const G = it.gen, b = G.box, bw = (b[2] - b[0]) || 1, bh = (b[3] - b[1]) || 1, r = (it.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
  return { f: (x, y) => { const lu = ((x - b[0]) / bw - 0.5) * it.w, lv = ((y - b[1]) / bh - 0.5) * it.h; return [it.x + lu * cs - lv * sn, it.y + lu * sn + lv * cs]; },
    inv: (X, Y) => { const dx = X - it.x, dy = Y - it.y, lu = dx * cs + dy * sn, lv = -dx * sn + dy * cs; return [b[0] + (lu / it.w + 0.5) * bw, b[1] + (lv / it.h + 0.5) * bh]; } }; }
function relSwSecState(q) { return q.free ? tr('Partout') : q.ok !== false ? tr('Valide') : tr('Ne touche pas les rails'); }
/* lissage en cours de création : les deux rails ne sont pas encore choisis */
function relSwReady(G) { const P = G && G.polys; return !!(P && P[0] && P[1] && P[0].pts && P[1].pts && P[0].pts.length > 1 && P[1].pts.length > 1); }
function relSwPendBox(G) { const P = (G.polys || []).filter(x => x && x.pts && x.pts.length); if (P.length) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const pl of P) for (const q of pl.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } return [x0 - 0.5, y0 - 0.5, Math.max(x1, x0 + 1) + 0.5, Math.max(y1, y0 + 1) + 0.5]; }
  const cx = S.stock.w / 2, cy = S.stock.h / 2; return [cx - 10, cy - 10, cx + 10, cy + 10]; }
/* ---- éléments communs des cadres d'outil (lissage, révolution, extrusion) ---- */
let relVecPick = null; /* { act, ds } : bouton « Sélectionner » en attente d'un clic sur un vecteur dans la vue 2D */
const RL_I = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.4"/></svg>';
function relTip(t) { return '<span class="tipw tipr"><button type="button" class="tipi" aria-label="' + escHtml(tr('En savoir plus')) + '">' + RL_I + '</button><span class="tipb" role="tooltip">' + escHtml(tr(t)) + '</span></span>'; }
function relHd(t, tip, extra) { return '<div class="rlsw-h"><span>' + escHtml(tr(t)) + '</span><span class="rlsw-hr">' + (extra ? '<span class="rlsw-opt">' + escHtml(tr(extra)) + '</span>' : '') + (tip ? relTip(tip) : '') + '</span></div>'; }
function relSelB(act, ds, lbl) { const on = relVecPick && relVecPick.act === act && Object.keys(ds || {}).every(k => relVecPick.ds[k] === String(ds[k])); return '<button type="button" class="rlsw-sel' + (on ? ' on' : '') + '" data-sw="' + act + '"' + Object.entries(ds || {}).map(([k, v]) => ' data-' + k + '="' + v + '"').join('') + ' aria-pressed="' + !!on + '">' + escHtml(tr(lbl || 'Sélectionner')) + '</button>'; }
function relMk(v) { return '<span class="' + (v ? 'rlsw-ok">✓' : 'rlsw-ko">✗') + '</span>'; }
/* « Sélectionner » : prend la sélection s'il y en a une, sinon attend un clic sur un vecteur dans la vue 2D */
/* 1.559 : choisir un vecteur pour un outil relief termine le tracé en cours (plume…) et repasse en Sélection, sinon le clic ajoutait un point au tracé */
function relToolSel() { if (S.ui.tool !== 'select') setTool('select'); }
function relSelGo(b) { relToolSel(); const act = b.dataset.sw, ds = { ...b.dataset }; delete ds.sw; if (relVecPick && relVecPick.act === act) { relVecPick = null; relPanel(true); return; }
  if (relSwPick) { relSwPick = null; } /* 1.581 : « Insérer sur les rails » sans vecteur utilisable dans la sélection (rien, un rail, une section déjà posée) : attend le clic sur le vecteur, puis enchaîne sur les rails */
  if (S.sel.size && (act !== 'ins' || relSwInsCand().length === 1)) { relVecPick = null; relSwAct(act, b); return; } relVecPick = { act, ds }; relPanel(true); toast(tr(act === 'ins' ? 'Cliquez dans la vue 2D le vecteur qui donne la forme de la section (Échap : annuler).' : act === 'rail' ? (ds.i === '1' ? 'Cliquez le rail 2 dans la vue 2D (Échap : annuler).' : 'Cliquez le rail 1 dans la vue 2D (Échap : annuler).') : 'Cliquez le vecteur dans la vue 2D (Échap : annuler).')); }
/* vecteurs de la sélection utilisables comme forme de section : ouverts, ni rail ni section déjà posée */
function relSwInsCand() { const it = relCur(), G = it && it.gen; if (!G) return []; const rid = new Set((G.rails || []).map(r => r && r.id).filter(Boolean)); return selShapes().filter(x => x.pts && x.pts.length > 1 && !x.closed && !rid.has(x.id) && !(G.secs || []).some(q => q.id === x.id)); }
function relVecPickClick(p) { const h = hitShape(p); if (!h) { toast(tr('Cliquez sur un vecteur (Échap : annuler).')); return; } if (relVecPick.act === 'ins') { const G = relCur() && relCur().gen, x = shapeById(h.id); if (G && x && (x.closed || (G.rails || []).some(r => r && r.id === x.id) || (G.secs || []).some(q => q.id === x.id))) { toast(tr(x.closed ? 'La forme de la section doit être un vecteur ouvert.' : 'Ce vecteur est déjà un rail ou une section : cliquez un autre vecteur.')); return; } } const v = relVecPick; relVecPick = null; S.sel.clear(); S.sel.add(h.id); renderSel(); relSwAct(v.act, { dataset: { sw: v.act, ...v.ds } }); relPanel(true); draw(); }
function relSwPanel(it) {
  const G = it.gen, box = $('#rlSw'); if (!box) return; const rdy = relSwReady(G), RR = rdy ? relSweepRails(G) : null, CL = rdy && RR.CL, ok = i => G.polys[i] && G.polys[i].pts && G.polys[i].pts.length > 1;
  const secs = G.secs || [], valid = secs.filter(q => q.ok !== false), sameN = valid.length > 1 && valid.every(q => q.pts && q.pts.length === valid[0].pts.length);
  const ico = { rev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>', del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>', lin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6l16 12"/></svg>', soft: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6c7 0 9 12 16 12"/></svg>', pick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l12 8-5 1 3 6-2 1-3-6-4 3z"/></svg>' };
  const pk = relSwPick && relSwPick.id === it.id;
  let h = relHd('Rails', 'Deux vecteurs, tous deux ouverts ou tous deux fermés. Les flèches montrent leur sens dans la vue 2D : ⇄ inverse un rail.');
  for (const i of [0, 1]) h += '<div class="rlsw-row"><span class="rlsw-n rlsw-r' + i + '">' + (i + 1) + '</span>' + relSelB('rail', { i }) + relMk(ok(i)) + (CL || !rdy ? '' : '<button type="button" class="iconbtn" data-sw="rev" data-i="' + i + '" title="' + escHtml(tr('Inverser le sens du rail')) + '" aria-label="' + escHtml(tr('Inverser le sens du rail')) + '">' + ico.rev + '</button>') + '</div>';
  h += relHd('Sections', rdy ? 'Chaque section relie un point du rail 1 à un point du rail 2 : positions en % de la longueur de chaque rail, ou glissez les poignées vertes dans la vue 2D. Sans section : section ronde tout le long.' : 'Choisissez d’abord les deux rails, puis ajoutez les sections.', 'Segments');
  secs.forEach((q, k) => { const last = k === secs.length - 1, picking = pk && relSwPick.k === k;
    h += '<div class="rlsw-row rlsw-sec' + (q.ok === false ? ' bad' : '') + (picking ? ' on' : '') + '" data-k="' + k + '"><span class="rlsw-n">' + (k + 1) + '</span>' + (q.free ? '<span class="rlsw-st">' + escHtml(relSwSecState(q)) + '</span>' : [0, 1].map(r => '<input type="number" class="rlsw-pc rlsw-in' + r + '" data-sw="pc" data-r="' + r + '" data-k="' + k + '" min="0" max="100" step="1" value="' + +((r ? q.tB : q.tA) * 100).toFixed(1) + '" title="' + escHtml(tr(r ? 'Position sur le rail 2 (% de sa longueur)' : 'Position sur le rail 1 (% de sa longueur)')) + '">').join('') + '<span class="rlsw-pu">%</span>')
      + '<button type="button" class="iconbtn" data-sw="place" data-k="' + k + '" title="' + escHtml(tr('Placer : cliquez un point sur le rail 1, puis sur le rail 2')) + '" aria-label="' + escHtml(tr('Placer')) + '">' + ico.pick + '</button>'
      + (last ? '<span class="rlsw-gap"></span>' : '<button type="button" class="iconbtn" data-sw="smooth" data-k="' + k + '" aria-pressed="' + (q.smooth !== false) + '" title="' + escHtml(tr(q.smooth !== false ? 'Transition lisse vers la section suivante (cliquer : linéaire)' : 'Transition linéaire vers la section suivante (cliquer : lisse)')) + '">' + (q.smooth !== false ? ico.soft : ico.lin) + '</button>')
      + '<button type="button" class="iconbtn" data-sw="del" data-k="' + k + '" title="' + escHtml(tr('Supprimer la section')) + '" aria-label="' + escHtml(tr('Supprimer la section')) + '">' + ico.del + '</button><span class="rlsw-sp">' + (q.n || '') + '</span></div>'; });
  if (pk) h += '<p class="hint rlsw-pick">' + escHtml(relSwPick.step ? tr('Cliquez maintenant le point de la section sur le rail 2 (Échap : annuler).') : tr('Cliquez dans la vue 2D le point de la section sur le rail 1 (Échap : annuler).')) + '</p>';
  else if (relVecPick && relVecPick.act === 'ins') h += '<p class="hint rlsw-pick">' + escHtml(tr('Cliquez dans la vue 2D le vecteur qui donne la forme de la section, puis son point sur le rail 1 et sur le rail 2 (Échap : annuler).')) + '</p>';
  h += '<div class="rlsw-row">' + (rdy ? relSelB('add', null, 'Ajouter une section') : '<button type="button" class="rlsw-sel" disabled>' + escHtml(tr('Ajouter une section')) + '</button>') + (rdy ? relSelB('ins', null, 'Insérer sur les rails') : '<button type="button" class="rlsw-sel" disabled>' + escHtml(tr('Insérer sur les rails')) + '</button>') + relTip('Ajouter : vecteurs ouverts en travers ou à côté des rails, chacun se pose aux points les plus proches. Insérer sur les rails : cliquez le bouton, puis dans la vue 2D le vecteur de la forme (dessiné n’importe où), son point sur le rail 1 et son point sur le rail 2.') + '</div>';
  h += '<div class="rlsw-row"><label class="chk' + (sameN ? '' : ' off') + '"><input type="checkbox" data-sw="spans"' + (G.spans && sameN ? ' checked' : '') + (sameN ? '' : ' disabled') + '> ' + escHtml(tr('Suivre les nœuds des sections')) + '</label>' + relTip(sameN ? 'Le point k d’une section va vers le point k de la suivante : une bosse se déplace au lieu de s’effacer et de réapparaître.' : 'Toutes les sections doivent avoir le même nombre de segments.') + '</div>';
  h += relHd('Courbe de hauteur', 'Un vecteur ouvert dont la hauteur, de gauche à droite, règle la hauteur du lissage le long des rails (point le plus haut = 100 %).', 'facultatif') + '<div class="rlsw-row">' + relSelB('zmod') + (G.zmod && G.zmod.z ? relMk(true) + '<button type="button" class="rlsw-sel" data-sw="zoff">' + escHtml(tr('Retirer')) + '</button>' : '') + '</div>';
  h += '<label class="chk"><input type="checkbox" data-sw="link"' + (G.link ? ' checked' : '') + '> ' + escHtml(tr('Lié au dessin (recalcul quand un vecteur change)')) + '</label>';
  if (box.innerHTML !== h) box.innerHTML = h;
}
function relGenIds(G) { return [...new Set([G.pid, ...(G.rids || []), G.pS && G.pS.id, G.pE && G.pE.id, ...(G.rails || []).map(r => r && r.id), ...(G.secs || []).map(q => q.id), G.zmod && G.zmod.id].filter(Boolean))]; }
/* 1.559 : un relief créé depuis le dessin et lié (lissage, extrusion, révolution, dôme, raccord) emmène ses vecteurs quand on le déplace : relief et dessin restent ensemble, et le relief s'aimante au brut comme une image */
function relGenFollowIds(it) { const G = it && it.kind === 'gen' && it.gen; if (!G || !G.link || !['sweep', 'spin', 'extrude', 'dome', 'loft'].includes(G.type)) return null; const ids = relGenIds(G).filter(id => shapeById(id)); return ids.length ? ids : null; }
function relGenFollow(D, it, ids) { if (!D.gf) D.gf = { x0: D.gx0 !== undefined ? D.gx0 : it.x, y0: D.gy0 !== undefined ? D.gy0 : it.y, orig: ids.map(id => { const s = shapeById(id); return [s, s.nodes.map(cloneNode)]; }) };
  const dx = it.x - D.gf.x0, dy = it.y - D.gf.y0; for (const [s, o] of D.gf.orig) { s.nodes = o.map(cloneNode); transformShape(s, v => [v[0] + dx, v[1] + dy]); } snapVer++; }
function relGenFollowEnd(D, it) { if (!D.gf) return; const G = it.gen; D.gf = null; if (G) { G.sig = null; relSweepSync(); } }
function relSwSig(G) { const ids = relGenIds(G); let s = ''; for (const id of ids) { const x = shapeById(id); if (!x) return null; let a = 0; for (const q of x.pts) a += q[0] * 1.3117 + q[1] * 0.7713; s += id + ':' + x.pts.length + ':' + a.toFixed(4) + ';'; } return s; }
function relSwAfter(it, keepPlace) { const G = it.gen; try { relRegen(it); } catch (e) { toast(e.message); } if (G.link || !keepPlace) { const b = G.box; it.x = (b[0] + b[2]) / 2; it.y = (b[1] + b[3]) / 2; it.w = b[2] - b[0]; it.h = b[3] - b[1]; it.rot = 0; }
  if (G.secs && G.secs.length) it.zH = Math.max(0.5, Math.max(...G.secs.map(q => q.h || 0))); G.sig = relSwSig(G); relBump(); relDirty = true; commit(false); relPanel(true); draw(); }
function relSecRefresh(G) { if (!relSwReady(G)) return; for (const q of G.secs || []) { if (q.free) continue; const x = q.id && shapeById(q.id), pts = x ? x.pts.map(p => [p[0], p[1]]) : q.src; if (!pts) continue; const o = relSecMake(G, pts, q.id, q.placed ? q.tA : undefined, q.placed ? q.tB : undefined); Object.assign(q, { sec: o.sec, h: o.h, pts: o.pts, n: o.n, tA: o.tA, tB: o.tB, ok: o.ok, src: pts }); } G.secs.sort((a, b) => a.tA - b.tA); }
function relSwAct(act, el) {
  if (/^sp-/.test(act)) return relSpAct(act, el);
  if (/^ex-/.test(act)) return relExAct(act, el);
  if (/^do-/.test(act)) return relDoAct(act, el);
  const it = relCur(); if (!it || !it.gen || it.gen.type !== 'sweep') return; const G = it.gen; relSweepNorm(G); const sel = selShapes().filter(x => x.pts && x.pts.length > 1), k = el && el.dataset.k != null ? +el.dataset.k : -1;
  if (act === 'rail') { const i = +el.dataset.i; if (sel.length !== 1) return toast(tr('Sélectionnez un seul vecteur pour ce rail.')); const x = sel[0], o = G.polys[1 - i]; if (o && !!o.closed !== !!x.closed) return toast(tr('Les deux rails doivent être tous deux ouverts ou tous deux fermés.'));
    G.polys[i] = { pts: x.pts.map(q => [q[0], q[1]]), closed: !!x.closed }; G.rails = G.rails || [{ id: null, rev: false }, { id: null, rev: null }]; G.rails[i] = { id: x.id, rev: i ? null : false }; if (relSwReady(G)) relSecRefresh(G); relSwAfter(it); S.sel.clear(); renderSel(); if (!relSwReady(G)) { const j = G.polys[0] && G.polys[0].pts && G.polys[0].pts.length > 1 ? 1 : 0; relVecPick = { act: 'rail', ds: { i: String(j) } }; relPanel(true); toast(tr(j ? 'Rail 1 choisi. Cliquez maintenant le rail 2 dans la vue 2D.' : 'Rail 2 choisi. Cliquez maintenant le rail 1 dans la vue 2D.')); } else toast(tr('Rails choisis. Ajoutez les sections : « Ajouter une section » ou « Insérer sur les rails ».')); return; }
  if (act !== 'link' && !relSwReady(G)) return toast(tr('Choisissez d’abord les deux rails.'));
  if (act === 'pc') { const q = G.secs[k]; if (!q) return; let v = +el.value; if (el.value === '' || !isFinite(v)) { relPanel(true); return; } v = Math.max(0, Math.min(100, v)) / 100; if (+el.dataset.r) q.tB = v; else q.tA = v; q.placed = true; q.ok = true; q.free = false; G.secOne = false; G.secs.sort((a, b) => a.tA - b.tA); relSwAfter(it, true); return; }
  if (act === 'rev') { const i = +el.dataset.i; G.rails = G.rails || [{ id: null, rev: false }, { id: null, rev: null }]; if (G.rails[1].rev == null) { const R0 = relSweepRails(G), A0 = G.polys[1].pts[0], b = R0.B.pts[0]; G.rails[1].rev = Math.hypot(b[0] - A0[0], b[1] - A0[1]) > 1e-9; }
    G.rails[i].rev = !G.rails[i].rev; for (const q of G.secs) if (q.placed) { if (i === 0) q.tA = 1 - q.tA; else q.tB = 1 - q.tB; } relSecRefresh(G); relSwAfter(it, true); return; }
  if (act === 'del') { G.secs.splice(k, 1); if (G.secs.length !== 1) G.secOne = false; relSwAfter(it, true); return; }
  if (act === 'smooth') { G.secs[k].smooth = G.secs[k].smooth === false; relSwAfter(it, true); return; }
  if (act === 'place') { relToolSel(); relSwPick = { id: it.id, k, step: 0 }; relPanel(true); draw(); return; }
  if (act === 'add') { const rid = new Set((G.rails || []).map(r => r && r.id)), L = sel.filter(x => !x.closed && !rid.has(x.id) && !G.secs.some(q => q.id === x.id)); if (!L.length) return toast(tr('Sélectionnez un ou plusieurs vecteurs ouverts dessinés en travers des rails.'));
    for (const x of L) { const pts = x.pts.map(q => [q[0], q[1]]), q = relSecMake(G, pts, x.id); q.src = pts; G.secs.push(q); } G.secs = G.secs.filter(q => !q.free); G.secOne = false; G.secs.sort((a, b) => a.tA - b.tA);
    relSwAfter(it, true); return; }
  if (act === 'ins') { const L = relSwInsCand(); if (L.length !== 1) { const x = sel.length === 1 && sel[0]; return toast(tr(x && x.closed ? 'La forme de la section doit être un vecteur ouvert.' : x ? 'Ce vecteur est déjà un rail ou une section : cliquez un autre vecteur.' : 'Sélectionnez un seul vecteur ouvert : la forme de la section.')); }
    relToolSel(); relSwPick = { id: it.id, ins: { pts: L[0].pts.map(q => [q[0], q[1]]), id: L[0].id }, step: 0 }; S.sel.clear(); S.sel.add(L[0].id); renderSel(); relPanel(true); draw(); toast(tr('Forme de la section choisie. Cliquez maintenant son point sur le rail 1.')); return; }
  if (act === 'spans') { G.spans = !!el.checked; relSwAfter(it, true); return; }
  if (act === 'link') { G.link = !!el.checked; if (G.link) { G.sig = null; relSweepSync(true); } else { commit(false); relPanel(true); } return; }
  if (act === 'zmod') { const L = sel.filter(x => !x.closed); if (L.length !== 1) return toast(tr('Sélectionnez un seul vecteur ouvert : la courbe de hauteur.')); const P = L[0].pts; let a = Infinity, b = -Infinity, c = Infinity; for (const q of P) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); } if (!(b - a > 1e-6)) return toast(tr('La courbe de hauteur doit s’étendre de gauche à droite.'));
    G.zmod = { id: L[0].id, z: relSecSample(P.map(q => [(q[0] - a) / (b - a), q[1] - c])).sec }; relSwAfter(it, true); return; }
  if (act === 'zoff') { G.zmod = null; relSwAfter(it, true); return; }
}
/* clic dans la vue 2D pendant « Placer » / « Insérer sur les rails » : point le plus proche sur le rail demandé */
function relSwClick(p) { const P = relSwPick, it = S.relief.items.find(i => i.id === P.id); if (!it) { relSwPick = null; return; } const G = it.gen, m = relGenMap(it), q = m.inv(p[0], p[1]), RR = relSweepRails(G), r = P.step ? RR.B : RR.A, n = relRailNear(r, q), tolW = 14 / S.view.s * ((G.box[2] - G.box[0]) / it.w);
  if (n.d > tolW) { toast(tr(P.step ? 'Cliquez sur le rail 2.' : 'Cliquez sur le rail 1.')); return; }
  if (!P.step) { P.tA = n.t; P.step = 1; relPanel(true); draw(); return; }
  const tA = P.tA, tB = n.t; relSwPick = null;
  if (P.ins) { const q2 = relSecMake(G, P.ins.pts, P.ins.id, tA, tB); q2.src = P.ins.pts; G.secs.push(q2); G.secOne = false; } else { const q2 = G.secs[P.k]; if (q2) { q2.tA = tA; q2.tB = tB; q2.placed = true; q2.ok = true; q2.free = false; G.secOne = false; } }
  G.secs.sort((a, b) => a.tA - b.tA); relSwAfter(it, true); }
/* repères dans la vue 2D : rails numérotés avec leur sens, sections (trait d'un rail à l'autre) */
function relSwDraw(C) { const it = curTab === 'relief' && relCur(); if (it && it.gen && it.gen.type === 'spin' && it.gen.box) return relSpDraw(it); if (it && it.gen && it.gen.type === 'extrude' && it.gen.box && it.gen.rids) return relExDraw(it); if (it && it.gen && (it.gen.type === 'dome' || it.gen.type === 'loft') && it.gen.box && it.gen.rids) return relDoDraw(it); if (!it || !it.gen || it.gen.type !== 'sweep' || !it.gen.box) return; const G = it.gen, m = relGenMap(it); if (!relSwReady(G)) { ctx.save(); ctx.lineWidth = 2.4; const rA = tok('--v-rel-a'), rB = tok('--v-rel-b'); (G.polys || []).forEach((pl, i) => { if (!pl || !pl.pts || pl.pts.length < 2) return; ctx.strokeStyle = i ? rB : rA; ctx.beginPath(); pl.pts.forEach((q, k) => k ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1]))); if (pl.closed) ctx.closePath(); ctx.stroke(); }); ctx.restore(); return; } const RR = relSweepRails(G), P = relSwPick && relSwPick.id === it.id ? relSwPick : null;
  ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; const col = [tok('--v-rel-a'), tok('--v-rel-b')], wht = tok('--v-white'), fSys = tok('--v-f-sys');
  [RR.A, RR.B].forEach((r, i) => { const pts = r.pts.map(q => m.f(q[0], q[1])); ctx.strokeStyle = col[i]; ctx.lineWidth = P && P.step === i ? 4 : 2.2; ctx.setLineDash([]); ctx.beginPath(); pts.forEach((q, k) => k ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1]))); ctx.stroke();
    const a = relRailAt(r, 0.06), b = relRailAt(r, 0.1), A = m.f(a[0], a[1]), B = m.f(b[0], b[1]), ang = Math.atan2(sy(B[1]) - sy(A[1]), sx(B[0]) - sx(A[0])); ctx.fillStyle = col[i]; ctx.beginPath(); ctx.moveTo(sx(B[0]) + 9 * Math.cos(ang), sy(B[1]) + 9 * Math.sin(ang)); ctx.lineTo(sx(B[0]) + 7 * Math.cos(ang + 2.4), sy(B[1]) + 7 * Math.sin(ang + 2.4)); ctx.lineTo(sx(B[0]) + 7 * Math.cos(ang - 2.4), sy(B[1]) + 7 * Math.sin(ang - 2.4)); ctx.fill();
    const s0 = m.f(r.pts[0][0], r.pts[0][1]); ctx.beginPath(); ctx.arc(sx(s0[0]), sy(s0[1]), 9, 0, 7); ctx.fill(); ctx.fillStyle = wht; ctx.font = '700 11px ' + fSys; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), sx(s0[0]), sy(s0[1]) + 0.5); });
  const okS = tok('--v-rel-ok-soft'), badC = tok('--v-rel-bad'), okC = tok('--v-rel-ok'); (G.secs || []).forEach((q, k) => { if (q.free) return; const a = m.f(...relRailAt(RR.A, q.tA)), b = m.f(...relRailAt(RR.B, q.tB)), bad = q.ok === false;
    if (!q.placed && q.src && q.src.length > 1) { /* section dessinée à côté : pointillés vers ses points sur les rails */ const e0 = m.f(...q.src[0]), e1 = m.f(...q.src[q.src.length - 1]), d = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]), sw = d(e0, a) + d(e1, b) > d(e1, a) + d(e0, b); ctx.strokeStyle = okS; ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]); ctx.beginPath(); for (const [u, v] of [[sw ? e1 : e0, a], [sw ? e0 : e1, b]]) if (d(u, v) > 0.01) { ctx.moveTo(sx(u[0]), sy(u[1])); ctx.lineTo(sx(v[0]), sy(v[1])); } ctx.stroke(); ctx.setLineDash([]); }
    ctx.strokeStyle = bad ? badC : okC; ctx.lineWidth = relSwHover === k ? 3.5 : 2; ctx.setLineDash(bad ? [5, 4] : []); ctx.beginPath(); ctx.moveTo(sx(a[0]), sy(a[1])); ctx.lineTo(sx(b[0]), sy(b[1])); ctx.stroke(); ctx.setLineDash([]);
    const mx = (sx(a[0]) + sx(b[0])) / 2, my = (sy(a[1]) + sy(b[1])) / 2; ctx.fillStyle = bad ? badC : okC; ctx.beginPath(); ctx.arc(mx, my, 8, 0, 7); ctx.fill(); ctx.fillStyle = wht; ctx.font = '700 10px ' + fSys; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(k + 1), mx, my + 0.5);
    for (const w of [a, b]) { ctx.beginPath(); ctx.arc(sx(w[0]), sy(w[1]), 5, 0, 7); ctx.fillStyle = wht; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = bad ? badC : okC; ctx.stroke(); } /* poignées : glisser le long du rail */ });
  if (P && P.step === 1) { const a = m.f(...relRailAt(RR.A, P.tA)); ctx.fillStyle = col[0]; ctx.beginPath(); ctx.arc(sx(a[0]), sy(a[1]), 6, 0, 7); ctx.fill(); }
  ctx.restore(); }
/* ======================= relief tiré d'un palpage (grille de points), export STL / PNG ======================= */
function relFromProbe(g, flat) { if (!g || !g.z || g.z.filter(v => v != null).length < 4) { toast(tr('Palpage vide.')); return; }
  const Z = typeof gridFilled === 'function' ? gridFilled(g) : g.z.map(v => +v || 0), n = g.nx, W = (g.nx - 1) * g.dx, H = (g.ny - 1) * g.dy;
  let pa = 0, pb = 0, pc = 0; if (flat) { /* plan moyen (moindres carrés) retiré : pièce mal posée */ let sx = 0, sy = 0, sz = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, N = 0; for (let j = 0; j < g.ny; j++) for (let i = 0; i < n; i++) { const x = i * g.dx, y = j * g.dy, z = Z[j * n + i]; sx += x; sy += y; sz += z; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; N++; }
    const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, N]], B = [sxz, syz, sz], det = M => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]), D = det(A); if (Math.abs(D) > 1e-12) { const col = k => A.map((r, i) => r.map((v, j) => j === k ? B[i] : v)); pa = det(col(0)) / D; pb = det(col(1)) / D; pc = det(col(2)) / D; } }
  const at = (u, v) => { /* Catmull-Rom (bicubique) entre les points palpés : surface douce */ const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, P = (a, b) => Z[Math.max(0, Math.min(g.ny - 1, b)) * n + Math.max(0, Math.min(n - 1, a))], cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))), r = [];
    for (let k = -1; k <= 2; k++) r.push(cr(P(i - 1, j + k), P(i, j + k), P(i + 1, j + k), P(i + 2, j + k), fu)); return cr(r[0], r[1], r[2], r[3], fv); };
  const c = Math.max(W, H) / 1023, nx = Math.max(2, Math.round(W / c) + 1), ny = Math.max(2, Math.round(H / c) + 1), h = new Float64Array(nx * ny); let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = W * i / (nx - 1), y = H * (1 - j / (ny - 1)); h[j * nx + i] = at(x / g.dx, y / g.dy) - (flat ? pa * x + pb * y + pc : 0); }
  const rb = g.probe && g.probe.type === 'ball' ? (+g.probe.ball || 0) / 2 : 0, cx = W / (nx - 1), cy = H / (ny - 1); let hc = h;
  if (rb > 0) { /* sonde à bille : sur une pente elle touche par le côté de la bille, le point relevé est trop haut. Surface retrouvée = min sur le disque de rayon r de [relevé + r − √(r² − d²)] (le « négatif » de la bille) */
    const Ri = Math.ceil(rb / cx), Rj = Math.ceil(rb / cy), st = Math.max(1, Math.ceil(Math.max(Ri, Rj) / 10)), off = []; for (let dj = -Rj; dj <= Rj; dj += st) for (let di = -Ri; di <= Ri; di += st) { const d2 = (di * cx) ** 2 + (dj * cy) ** 2; if (d2 <= rb * rb) off.push(di, dj, rb - Math.sqrt(rb * rb - d2)); }
    hc = new Float64Array(h.length); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let m = Infinity; for (let k = 0; k < off.length; k += 3) { const ii = i + off[k], jj = j + off[k + 1]; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue; const v = h[jj * nx + ii] + off[k + 2]; if (v < m) m = v; } hc[j * nx + i] = m; } }
  for (let k = 0; k < hc.length; k++) { lo = Math.min(lo, hc[k]); hi = Math.max(hi, hc[k]); }
  const rg = Math.max(1e-6, hi - lo), d = new Uint16Array(nx * ny); for (let k = 0; k < d.length; k++) d[k] = 1 + Math.round((hc[k] - lo) / rg * 65534);
  const zMax = Math.max(0.5, +S.stock.t * 0.9), cap = rg > zMax; /* plus haut que le brut : ramené à 90 % de son épaisseur */
  relAdd({ kind: 'image', linked: false, top: 0, name: g.name + (flat ? ' ' + tr('(sans inclinaison)') : ''), x: g.x0 + W / 2, y: g.y0 + H / 2, w: W, h: H, rot: 0, zH: Math.max(0.05, +(cap ? zMax : rg).toFixed(3)), z0: 0, invert: false, smooth: 0, mode: 'add', visible: true, probe: g.id }, { nx, ny, d });
  if (curTab !== 'relief') setTab('relief'); relPanel(true); draw(); toast(trf('Relief créé depuis « {n} » : épaisseur {h} mm. « Inverser » donne le négatif (moule en creux).', { n: g.name, h: rg.toFixed(2) }) + (rb > 0 ? ' ' + trf('Rayon de la bille ({r} mm) corrigé sur les pentes.', { r: rb.toFixed(2) }) : '') + (cap ? ' ' + trf('Plus haut que le brut : épaisseur ramenée à {z} mm.', { z: zMax.toFixed(1) }) : '')); }
function relProbeMenu(btn) { const L = (S.probe && S.probe.grids || []).filter(g => g.z && g.z.filter(v => v != null).length >= 4), r = btn && btn.getBoundingClientRect ? btn.getBoundingClientRect() : { left: 200, bottom: 200 }, it = [];
  for (const g of L.slice().reverse()) { it.push({ label: g.name + ' · ' + g.nx + ' × ' + g.ny, fn: () => relFromProbe(g, false) }); it.push({ label: '   ' + tr('sans l’inclinaison générale'), fn: () => relFromProbe(g, true) }); }
  if (!L.length) it.push({ label: tr('Aucun palpage : onglet Usiner › Palper › Surface'), off: true });
  const imp = fit => () => { if (typeof cncGridImport === 'function') cncGridImport(fit, g => relFromProbe(g, false)); };
  cmOpen([...it, '-', { label: 'Importer des points (CSV, XYZ, ASC)…', fn: imp(false) }, { label: 'Importer et ajuster au brut…', fn: imp(true) }], r.left, r.bottom, tr('Relief depuis un palpage')); }
function relDl(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function relExportStl(x) { const g0 = relGrid[x.id]; if (!g0) return toast(tr('Relief encore en chargement.')); const K = Math.max(1, Math.ceil(Math.max(g0.nx, g0.ny) / 360)), nx = Math.ceil(g0.nx / K), ny = Math.ceil(g0.ny / K), zh = +x.zH || 1, base = 1, inv = !!x.invert;
  const H = (i, j) => { const v = g0.d[Math.min(g0.ny - 1, j * K) * g0.nx + Math.min(g0.nx - 1, i * K)]; if (!v) return 0; const t = (v - 1) / 65534; return (inv ? 1 - t : t) * zh; }, X = i => -x.w / 2 + x.w * i / (nx - 1), Y = j => x.h / 2 - x.h * j / (ny - 1);
  const T = []; const tri = (a, b, c) => T.push(a, b, c); const P = (i, j, top) => [X(i), Y(j), top ? base + H(i, j) : 0];
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { tri(P(i, j, 1), P(i, j + 1, 1), P(i + 1, j, 1)); tri(P(i + 1, j, 1), P(i, j + 1, 1), P(i + 1, j + 1, 1)); tri(P(i, j, 0), P(i + 1, j, 0), P(i, j + 1, 0)); tri(P(i + 1, j, 0), P(i + 1, j + 1, 0), P(i, j + 1, 0)); }
  const wall = (pts) => { for (let k = 0; k + 1 < pts.length; k++) { const [a, b] = [pts[k], pts[k + 1]], A1 = P(a[0], a[1], 1), B1 = P(b[0], b[1], 1), A0 = P(a[0], a[1], 0), B0 = P(b[0], b[1], 0); tri(A0, B0, A1); tri(A1, B0, B1); } };
  const e = (f, n) => Array.from({ length: n }, (_, k) => f(k)); wall(e(k => [k, ny - 1], nx)); wall(e(k => [nx - 1, ny - 1 - k], ny)); wall(e(k => [nx - 1 - k, 0], nx)); wall(e(k => [0, k], ny));
  const nT = T.length / 3, buf = new ArrayBuffer(84 + nT * 50), dv = new DataView(buf); dv.setUint32(80, nT, true); let o = 84;
  for (let t = 0; t < nT; t++) { const [a, b, c] = [T[3 * t], T[3 * t + 1], T[3 * t + 2]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...nn) || 1;
    for (const q of [nn.map(z => z / l), a, b, c]) for (const z of q) { dv.setFloat32(o, z, true); o += 4; } o += 2; }
  relDl((x.name || 'relief').replace(/[^\w\- ]+/g, '_') + '.stl', new Blob([buf], { type: 'model/stl' })); toast(trf('STL exporté : {w} × {h} mm, relief de {z} mm sur un socle de 1 mm.', { w: x.w.toFixed(1), h: x.h.toFixed(1), z: zh.toFixed(2) })); }
function relExportPng(x) { const g = relGrid[x.id]; if (!g) return toast(tr('Relief encore en chargement.')); const cv = document.createElement('canvas'); cv.width = g.nx; cv.height = g.ny; const c2 = cv.getContext('2d'), im = c2.createImageData(g.nx, g.ny);
  for (let k = 0; k < g.d.length; k++) { const v = g.d[k], t = v ? (v - 1) / 65534 : 0, b = Math.round((x.invert ? 1 - t : t) * 255); im.data[4 * k] = im.data[4 * k + 1] = im.data[4 * k + 2] = v ? b : 0; im.data[4 * k + 3] = 255; } c2.putImageData(im, 0, 0);
  cv.toBlob(b => { relDl((x.name || 'relief').replace(/[^\w\- ]+/g, '_') + '.png', b); toast(trf('Image exportée : blanc = {z} mm, noir = 0 ; {w} × {h} mm.', { z: (+x.zH).toFixed(2), w: x.w.toFixed(1), h: x.h.toFixed(1) })); }, 'image/png'); }
/* ======================= dôme et raccord : même logique « Sélectionner » que les autres outils =======================
   dôme : G.polys = contours fermés (G.rids) ; raccord : G.polys = [contour extérieur (bas), contour intérieur (haut)] */
function relDoReady(G) { const ok = p => p && p.pts && p.pts.length > 2; return G.type === 'loft' ? !!(G.polys && ok(G.polys[0]) && ok(G.polys[1])) : !!(G.polys && G.polys.length && G.polys.every(ok)); }
function relDoPanel(it) { const G = it.gen, box = $('#rlSw'); if (!box) return; const ok = relDoReady(G), n = (G.polys || []).filter(p => p && p.pts).length;
  const prof = '<label>' + escHtml(tr('Profil')) + '<select data-sw="do-prof">' + [['round', 'Rond'], ['angular', 'Angulaire (en pointe)'], ['flat', 'Plat'], ['ogee', 'Doucine (en S)'], ['concave', 'Concave (creusé)']].map(([v, t]) => '<option value="' + v + '"' + ((G.prof || 'round') === v ? ' selected' : '') + '>' + escHtml(tr(t)) + '</option>').join('') + '</select></label>';
  let h = '';
  if (G.type === 'loft') { for (const [i, t, tip] of [[0, 'Contour extérieur', 'Le bas du raccord : un vecteur fermé.'], [1, 'Contour intérieur', 'Le haut du raccord : un vecteur fermé, à l’intérieur du contour extérieur. Le relief monte de l’un à l’autre.']]) { const p = G.polys && G.polys[i]; h += relHd(t, tip) + '<div class="rlsw-row"><span class="rlsw-n rlsw-r' + i + '">' + (i + 1) + '</span>' + relSelB('do-c', { i }) + relMk(!!(p && p.pts)) + '</div>'; }
    h += '<div class="g2">' + prof + '</div>'; }
  else { h += relHd('Contours', 'Un ou plusieurs vecteurs fermés : le dôme bombe leur intérieur. « Sélectionner » remplace les contours, « Ajouter » en ajoute.') + '<div class="rlsw-row">' + relSelB('do-sel') + relSelB('do-add', null, 'Ajouter') + relMk(ok) + (n ? '<span class="rlsw-opt">' + escHtml(trf('{n} contour(s)', { n })) + '</span>' : '') + '</div>';
    h += '<div class="g2">' + prof + '<label>' + escHtml(tr('Largeur du bord (mm, 0 = jusqu’au centre)')) + '<input type="number" data-sw="do-w" step="0.5" min="0" value="' + +(+G.W || 0).toFixed(2) + '"></label></div>'; }
  h += '<label class="chk"><input type="checkbox" data-sw="do-link"' + (G.link ? ' checked' : '') + (G.rids && G.rids.length ? '' : ' disabled') + '> ' + escHtml(tr('Lié au dessin (recalcul quand un vecteur change)')) + '</label>';
  if (box.innerHTML !== h) box.innerHTML = h; }
function relDoAfter(it, place) { const G = it.gen; if (G.type === 'loft' && relDoReady(G)) { const ar = p => { let a = 0; const P = p.pts; for (let k = 0; k < P.length; k++) { const A = P[k], B = P[(k + 1) % P.length]; a += A[0] * B[1] - B[0] * A[1]; } return Math.abs(a); }; if (ar(G.polys[1]) > ar(G.polys[0])) { G.polys.reverse(); G.rids && G.rids.reverse(); } } /* le plus grand en bas */
  try { relRegen(it); } catch (e) { toast(e.message); } if (G.link || place) { const b = G.box; it.x = (b[0] + b[2]) / 2; it.y = (b[1] + b[3]) / 2; it.w = b[2] - b[0]; it.h = b[3] - b[1]; it.rot = 0; } G.sig = relSwSig(G); relBump(); relDirty = true; commit(false); relPanel(true); draw(); }
function relDoAct(act, el) { const it = relCur(); if (!it || !it.gen || (it.gen.type !== 'dome' && it.gen.type !== 'loft')) return; const G = it.gen, was = relDoReady(G), cl = selShapes().filter(x => x.closed && x.pts && x.pts.length > 2), cp = x => ({ pts: x.pts.map(q => [q[0], q[1]]), closed: true });
  if (act === 'do-sel' || act === 'do-add') { if (!cl.length) return toast(tr('Sélectionnez une ou plusieurs formes fermées.')); if (act === 'do-sel') { G.polys = []; G.rids = []; } for (const x of cl) if (!(G.rids || []).includes(x.id)) { G.polys.push(cp(x)); (G.rids = G.rids || []).push(x.id); } G.link = G.link !== false; S.sel.clear(); renderSel(); relDoAfter(it, !was); return; }
  if (act === 'do-c') { if (cl.length !== 1) return toast(tr('Sélectionnez un seul vecteur fermé.')); const i = +el.dataset.i; G.polys = G.polys || []; G.rids = G.rids || []; G.polys[i] = cp(cl[0]); G.rids[i] = cl[0].id; G.link = G.link !== false; S.sel.clear(); renderSel(); relDoAfter(it, !was || !relDoReady(G)); return; }
  if (act === 'do-link') { G.link = !!el.checked; if (G.link) { G.sig = null; relSweepSync(true); relPanel(true); draw(); } commit(false); return; }
  if (!relDoReady(G)) return toast(tr('Choisissez d’abord les contours.'));
  if (act === 'do-prof') { G.prof = el.value; relDoAfter(it); return; }
  if (act === 'do-w') { const v = +el.value; if (v >= 0) G.W = v; relDoAfter(it); return; } }
function relDoDraw(it) { const G = it.gen, m = relGenMap(it); ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; const rA = tok('--v-rel-a'), rB = tok('--v-rel-b'); (G.polys || []).forEach((pl, i) => { if (!pl || !pl.pts || pl.pts.length < 3) return; const Q = pl.pts.map(q => m.f(q[0], q[1])); ctx.strokeStyle = G.type === 'loft' && i ? rB : rA; ctx.lineWidth = 2.2; ctx.beginPath(); Q.forEach((q, k) => k ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1]))); ctx.closePath(); ctx.stroke(); }); ctx.restore(); }
/* ======================= extrusion façon ArtCAM : rail(s), profil de départ, profil de fin, courbe de hauteur =======================
   G.polys = rails (copies des vecteurs G.rids) ; G.rrev : sens inversé ; G.side : 'center' (axe central) | 'in' | 'out' (l'autre côté) ; G.sharp : coins vifs
   G.pS / G.pE = { id, src, sec, h, w, invZ, flip } : le bout du profil le plus près du rail est posé sur le rail ; la largeur du profil donne la largeur de l'extrusion */
function relExIsNew(G) { return G.type === 'extrude' && ((G.side && G.side !== 'center') || G.sharp || (G.prof === 'custom' && G.sec) || !!G.pS); }
function relExReady(G) { return !!(G && G.polys && G.polys.length && G.polys.every(p => p && p.pts && p.pts.length > 1)); }
function relExProfMake(G, pts, id, o) { o = o || {}; let P = pts.map(q => [q[0], q[1]]); if (P.length < 2) return null;
  if (relExReady(G)) { const near = q => { let m = Infinity; for (const pl of G.polys) { const a = pl.closed ? [...pl.pts, pl.pts[0]] : pl.pts; for (let k = 0; k + 1 < a.length; k++) { const A = a[k], B = a[k + 1], dx = B[0] - A[0], dy = B[1] - A[1], l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / l2)); m = Math.min(m, Math.hypot(q[0] - A[0] - dx * t, q[1] - A[1] - dy * t)); } } return m; }; if (near(P[P.length - 1]) < near(P[0])) P = P.reverse(); }
  const a = P[0], b = P[P.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(L > 1e-6)) return null; const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  const loc = P.map(q => [((q[0] - a[0]) * ux + (q[1] - a[1]) * uy) / L, (q[0] - a[0]) * -uy + (q[1] - a[1]) * ux]); let sg = 0; for (const q of loc) sg += q[1]; if ((sg < 0) !== !!o.invZ) for (const q of loc) q[1] = -q[1];
  const r = relSecSample(loc), sec = o.flip ? r.sec.slice().reverse() : r.sec; return { id: id || null, src: pts.map(q => [q[0], q[1]]), sec, h: r.h, w: L, invZ: !!o.invZ, flip: !!o.flip }; }
function relExRefresh(G) { for (const k of ['pS', 'pE']) { const q = G[k]; if (!q) continue; const x = q.id && shapeById(q.id), pts = x ? x.pts : q.src; const n = pts && relExProfMake(G, pts, q.id, q); if (n) G[k] = n; }
  const ws = [G.pS, G.pE].filter(Boolean).map(q => q.w); if (ws.length) G.W = Math.max(...ws); }
function relExPanel(it) { const G = it.gen, box = $('#rlSw'); if (!box) return; if (G.prof === 'custom' && G.sec && !G.pS) G.pS = { id: null, src: null, sec: G.sec, h: +G.secH || 1, w: +G.W || 1, invZ: false, flip: false }; /* ancienne extrusion à profil dessiné : affichée comme profil de départ */
  const ok = relExReady(G), ico = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>', ib = (act, t) => '<button type="button" class="iconbtn" data-sw="' + act + '" title="' + escHtml(tr(t)) + '" aria-label="' + escHtml(tr(t)) + '">' + ico + '</button>', del = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>';
  const ctr = (G.side || 'center') === 'center';
  let h = relHd('Rail', 'Le ou les vecteurs que l’extrusion suit. La flèche montre le sens : ⇄ l’inverse (le profil de départ est au début du rail).') + '<div class="rlsw-row"><span class="rlsw-n rlsw-r0">→</span>' + relSelB('ex-rail') + relMk(ok) + (ok ? ib('ex-rrev', 'Inverser le sens du rail') : '') + '</div>';
  h += '<label class="chk"><input type="checkbox" data-sw="ex-axis"' + (ctr ? ' checked' : '') + '> ' + escHtml(tr('Utiliser comme axe central')) + '</label><label class="chk' + (ctr ? ' off' : '') + '"><input type="checkbox" data-sw="ex-other"' + (G.side === 'out' ? ' checked' : '') + (ctr ? ' disabled' : '') + '> ' + escHtml(tr('Utiliser l’autre côté')) + '</label><label class="chk"><input type="checkbox" data-sw="ex-sharp"' + (G.sharp ? ' checked' : '') + '> ' + escHtml(tr('Coins vifs')) + '</label>';
  for (const [k, ttl, opt, tip] of [['pS', 'Profil de départ', '', 'Un vecteur ouvert : sa largeur donne celle de l’extrusion, le bout le plus près du rail est posé sur le rail. Sans profil dessiné : le profil tout fait choisi ici.'], ['pE', 'Profil de fin', 'facultatif', 'La forme passe du profil de départ au profil de fin le long du rail (largeur et hauteur).']]) { const q = G[k], a = k === 'pS' ? 's' : 'e';
    h += relHd(ttl, tip, opt) + '<div class="rlsw-row">' + (ok ? relSelB('ex-p' + a) : '<button type="button" class="rlsw-sel" disabled>' + escHtml(tr('Sélectionner')) + '</button>') + relMk(!!q) + (q ? ib('ex-p' + a + 'flip', 'Retourner le profil (de l’autre côté de la largeur)') + '<button type="button" class="iconbtn" data-sw="ex-p' + a + 'off" title="' + escHtml(tr('Retirer')) + '" aria-label="' + escHtml(tr('Retirer')) + '">' + del + '</button>' : '') + '</div>';
    if (q) h += '<label class="chk"><input type="checkbox" data-sw="ex-p' + a + 'inv"' + (q.invZ ? ' checked' : '') + '> ' + escHtml(tr('Inverser en Z (creux au lieu de bosse)')) + '</label>';
    else if (k === 'pS') h += '<div class="g2"><label>' + escHtml(tr('Profil tout fait')) + '<select data-sw="ex-prof">' + [['round', 'Rond'], ['angular', 'Angulaire (en pointe)'], ['flat', 'Plat'], ['ogee', 'Doucine (en S)'], ['concave', 'Concave (creusé)']].map(([v, t]) => '<option value="' + v + '"' + ((G.prof === 'custom' ? 'round' : G.prof || 'round') === v ? ' selected' : '') + '>' + escHtml(tr(t)) + '</option>').join('') + '</select></label><label>' + escHtml(tr('Largeur (mm)')) + '<input type="number" data-sw="ex-w" step="0.5" min="0.1" value="' + +(+G.W || 10).toFixed(2) + '"></label></div>'; }
  h += relHd('Courbe de hauteur', 'Un vecteur ouvert dont la hauteur, de gauche à droite, règle la hauteur le long du rail (point le plus haut = 100 %).', 'facultatif') + '<div class="rlsw-row">' + (ok ? relSelB('ex-zmod') : '<button type="button" class="rlsw-sel" disabled>' + escHtml(tr('Sélectionner')) + '</button>') + (G.zmod && G.zmod.z ? relMk(true) + '<button type="button" class="rlsw-sel" data-sw="ex-zoff">' + escHtml(tr('Retirer')) + '</button>' : '') + '</div>';
  h += '<label class="chk"><input type="checkbox" data-sw="ex-link"' + (G.link ? ' checked' : '') + '> ' + escHtml(tr('Lié au dessin (recalcul quand un vecteur change)')) + '</label>';
  if (box.innerHTML !== h) box.innerHTML = h; }
function relExAfter(it, place) { const G = it.gen; if (relExReady(G)) relExRefresh(G); try { relRegen(it); } catch (e) { toast(e.message); } if (G.link || place) { const b = G.box; it.x = (b[0] + b[2]) / 2; it.y = (b[1] + b[3]) / 2; it.w = b[2] - b[0]; it.h = b[3] - b[1]; it.rot = 0; }
  if (G.pS) it.zH = Math.max(0.5, G.pS.h, G.pE ? G.pE.h : 0); G.sig = relSwSig(G); relBump(); relDirty = true; commit(false); relPanel(true); draw(); }
function relExAct(act, el) { const it = relCur(); if (!it || !it.gen || it.gen.type !== 'extrude') return; const G = it.gen, sel = selShapes().filter(x => x.pts && x.pts.length > 1), pids = new Set([G.pS && G.pS.id, G.pE && G.pE.id].filter(Boolean));
  if (act === 'ex-rail') { const L = sel.filter(x => !pids.has(x.id)); if (!L.length) return toast(tr('Sélectionnez le ou les vecteurs à suivre.')); const was = relExReady(G); G.polys = L.map(x => ({ pts: x.pts.map(q => [q[0], q[1]]), closed: !!x.closed })); G.rids = L.map(x => x.id); G.rrev = false; S.sel.clear(); renderSel(); relExAfter(it, !was); return; }
  if (act === 'ex-link') { G.link = !!el.checked; if (G.link) { G.sig = null; relSweepSync(true); } else { commit(false); relPanel(true); } return; }
  if (!relExReady(G)) return toast(tr('Choisissez d’abord le rail.'));
  if (act === 'ex-rrev') { G.rrev = !G.rrev; relExAfter(it); return; }
  if (act === 'ex-prof') { G.prof = el.value; if (G.sec && !G.pS) { G.sec = null; } relExAfter(it); return; }
  if (act === 'ex-w') { const v = +el.value; if (v > 0) G.W = v; relExAfter(it); return; }
  if (act === 'ex-axis') { G.side = el.checked ? 'center' : 'in'; relExAfter(it); return; }
  if (act === 'ex-other') { G.side = el.checked ? 'out' : 'in'; relExAfter(it); return; }
  if (act === 'ex-sharp') { G.sharp = !!el.checked; relExAfter(it); return; }
  const m = /^ex-p([se])(flip|off|inv)?$/.exec(act); if (m) { const k = m[1] === 's' ? 'pS' : 'pE';
    if (!m[2]) { const L = sel.filter(x => !x.closed && !(G.rids || []).includes(x.id)); if (L.length !== 1) return toast(tr('Sélectionnez un seul vecteur ouvert : le profil.')); if (k === 'pE' && !G.pS) return toast(tr('Choisissez d’abord le profil de départ.')); const o = G[k] || {}, n = relExProfMake(G, L[0].pts, L[0].id, { invZ: o.invZ, flip: o.flip }); if (!n) return toast(tr('Les deux bouts du profil sont au même endroit.')); G[k] = n; S.sel.clear(); renderSel(); relExAfter(it); return; }
    const q = G[k]; if (!q) return; if (m[2] === 'off') { G[k] = null; if (k === 'pS') { G.pE = null; if (G.prof === 'custom' && !G.sec) G.prof = 'round'; } relExAfter(it); return; }
    if (m[2] === 'flip') q.flip = !q.flip; else q.invZ = !!el.checked; relExAfter(it); return; }
  if (act === 'ex-zmod') { const L = sel.filter(x => !x.closed); if (L.length !== 1) return toast(tr('Sélectionnez un seul vecteur ouvert : la courbe de hauteur.')); const z = relZmodOf(L[0].pts); if (!z) return toast(tr('La courbe de hauteur doit s’étendre de gauche à droite.')); G.zmod = { id: L[0].id, z }; relExAfter(it); return; }
  if (act === 'ex-zoff') { G.zmod = null; relExAfter(it); return; } }
function relExDraw(it) { const G = it.gen; if (!G.polys) return; const m = relGenMap(it); ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
  const line = (P, col, w, cl) => { const Q = P.map(q => m.f(q[0], q[1])); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); Q.forEach((q, k) => k ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1]))); if (cl) ctx.closePath(); ctx.stroke(); return Q; };
  const rA = tok('--v-rel-a'); for (const pl of G.polys) { if (!pl || !pl.pts || pl.pts.length < 2) continue; const P = G.rrev ? pl.pts.slice().reverse() : pl.pts, Q = line(P, rA, 2.2, pl.closed);
    const A = Q[0], B = Q[1], ang = Math.atan2(sy(B[1]) - sy(A[1]), sx(B[0]) - sx(A[0])), x = sx(A[0]), y = sy(A[1]); ctx.fillStyle = rA; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(x + 16 * Math.cos(ang), y + 16 * Math.sin(ang)); ctx.lineTo(x + 9 * Math.cos(ang + 0.5), y + 9 * Math.sin(ang + 0.5)); ctx.lineTo(x + 9 * Math.cos(ang - 0.5), y + 9 * Math.sin(ang - 0.5)); ctx.fill(); }
  if (G.pS && G.pS.src) line(G.pS.src, tok('--v-rel-b'), 2.4); if (G.pE && G.pE.src) line(G.pE.src, tok('--v-rel-ok'), 2.4); ctx.restore(); }
/* ======================= révolution (comme ArtCAM « Spin ») =======================
   G.polys = [profil] (copie du vecteur ouvert G.pid) ; premier point = centre (G.rev : l'autre bout), corde = rayon, hauteur au-dessus de la corde ;
   G.invZ : profil retourné en Z ; G.full : tour complet, sinon de G.a0 à G.a1 (degrés, sens trigonométrique, 0 = vers la droite) ; G.zmod : hauteur selon l'angle */
function relSpReady(G) { const P = G && G.polys && G.polys[0] && G.polys[0].pts; if (!P || P.length < 2) return false; const a = P[0], b = P[P.length - 1]; return Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-6; }
/* profil de révolution : premier point = centre, corde = rayon ; hauteur au-dessus de la corde (mm) */
function relSpProf(pr, invZ) { const C = pr[0], E = pr[pr.length - 1], R = Math.hypot(E[0] - C[0], E[1] - C[1]) || 1e-9, ux = (E[0] - C[0]) / R, uy = (E[1] - C[1]) / R;
  const loc = pr.map(q => [((q[0] - C[0]) * ux + (q[1] - C[1]) * uy) / R, (q[0] - C[0]) * -uy + (q[1] - C[1]) * ux]); let sg = 0; for (const q of loc) sg += q[1]; if ((sg < 0) !== !!invZ) for (const q of loc) q[1] = -q[1]; return relSecSample(loc); }
function relSpEnd(G, pts, id, invZ) { if (!pts || pts.length < 2) return null; const P0 = G.polys[0].pts, C = G.rev ? P0[P0.length - 1] : P0[0], d = q => Math.hypot(q[0] - C[0], q[1] - C[1]); let P = pts.map(q => [q[0], q[1]]); if (d(P[P.length - 1]) < d(P[0])) P = P.reverse(); /* le bout le plus près du centre va au centre */
  if (Math.hypot(P[P.length - 1][0] - P[0][0], P[P.length - 1][1] - P[0][1]) < 1e-6) return null; const r = relSpProf(P, invZ); return { id: id || null, src: pts.map(q => [q[0], q[1]]), invZ: !!invZ, sec: r.sec, h: r.h }; }
function relSpinFn(G) { if (!relSpReady(G)) return null; const P0 = G.polys[0].pts, pr = G.rev ? P0.slice().reverse() : P0, C = pr[0], E = pr[pr.length - 1], R = Math.hypot(E[0] - C[0], E[1] - C[1]), ux = (E[0] - C[0]) / R, uy = (E[1] - C[1]) / R;
  const S0 = relSpProf(pr, G.invZ), E1 = G.pE && G.pE.sec ? G.pE : null, full = G.full !== false, a0 = full ? 0 : +G.a0 || 0, span = full ? 360 : ((((+G.a1 ?? 360) - a0) % 360) + 360) % 360 || 360, zm = G.zmod && G.zmod.z && G.zmod.z.length > 1 ? G.zmod.z : null;
  const raw = (x, y) => { const dx = x - C[0], dy = y - C[1], r = Math.hypot(dx, dy); if (r > R) return NaN; let t = 1;
    if (!full || zm) { const d = ((Math.atan2(dy, dx) * 180 / Math.PI - a0) % 360 + 360) % 360; if (!full && d > span + 1e-9) return NaN; if (zm) t = relSAt(zm, d / span); }
    let v = relSAt(S0.sec, r / R) * S0.h; if (E1) { const d = ((Math.atan2(dy, dx) * 180 / Math.PI - a0) % 360 + 360) % 360, f = full ? (d / 360 <= 0.5 ? 2 * d / 360 : 2 - 2 * d / 360) : Math.min(1, d / span); v += (relSAt(E1.sec, r / R) * E1.h - v) * f; } /* départ → arrivée au fil du tour ; 360° : aller-retour, sans couture */
    return v * t; };
  return { C, R, h: Math.max(S0.h, E1 ? E1.h : 0), raw, box: [C[0] - R, C[1] - R, C[0] + R, C[1] + R] }; }
function relSpPanel(it) { const G = it.gen, box = $('#rlSw'); if (!box) return; const ok = relSpReady(G), ico = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>', del = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>';
  const dis = '<button type="button" class="rlsw-sel" disabled>' + escHtml(tr('Sélectionner')) + '</button>';
  let h = relHd('Profil de départ', 'Un vecteur ouvert : la moitié de la forme vue en coupe, du centre vers le bord. Le point rouge est le centre de rotation, l’autre bout donne le rayon ; la hauteur est mesurée au-dessus du trait qui relie les deux bouts. ⇄ échange le centre et le bord.') + '<div class="rlsw-row">' + relSelB('sp-prof') + relMk(ok) + (ok ? '<button type="button" class="iconbtn" data-sw="sp-rev" title="' + escHtml(tr('Échanger le centre et le bord du profil')) + '" aria-label="' + escHtml(tr('Échanger le centre et le bord du profil')) + '">' + ico + '</button>' : '') + '</div>';
  h += '<label class="chk"><input type="checkbox" data-sw="sp-inv"' + (G.invZ ? ' checked' : '') + (ok ? '' : ' disabled') + '> ' + escHtml(tr('Inverser en Z (creux au lieu de bosse)')) + '</label>';
  const E = G.pE; h += relHd('Profil d’arrivée', 'La forme passe du profil de départ au profil d’arrivée au fil du tour. Sur 360°, elle atteint le profil d’arrivée au demi-tour et revient au départ (pas de couture).', 'facultatif') + '<div class="rlsw-row">' + (ok ? relSelB('sp-pe') : dis) + relMk(!!E) + (E ? '<button type="button" class="iconbtn" data-sw="sp-peoff" title="' + escHtml(tr('Retirer')) + '" aria-label="' + escHtml(tr('Retirer')) + '">' + del + '</button>' : '') + '</div>';
  if (E) h += '<label class="chk"><input type="checkbox" data-sw="sp-peinv"' + (E.invZ ? ' checked' : '') + '> ' + escHtml(tr('Inverser en Z (creux au lieu de bosse)')) + '</label>';
  h += relHd('Balayage', 'Coché : tour complet. Décoché : une portion, de l’angle de départ à l’angle de fin (0° vers la droite, 90° vers le haut).') + '<label class="chk"><input type="checkbox" data-sw="sp-full"' + (G.full !== false ? ' checked' : '') + '> ' + escHtml(tr('Balayer 360°')) + '</label>';
  if (G.full === false) h += '<div class="g2"><label>' + escHtml(tr('Angle de départ (°)')) + '<input type="number" data-sw="sp-a0" step="5" value="' + (+G.a0 || 0) + '"></label><label>' + escHtml(tr('Angle de fin (°)')) + '<input type="number" data-sw="sp-a1" step="5" value="' + (G.a1 ?? 360) + '"></label></div>';
  h += relHd('Courbe de hauteur', 'Un vecteur ouvert dont la hauteur, de gauche à droite, règle la hauteur au fil du tour (point le plus haut = 100 %) : pétales, vagues.', 'facultatif') + '<div class="rlsw-row">' + (ok ? relSelB('sp-zmod') : dis) + (G.zmod && G.zmod.z ? relMk(true) + '<button type="button" class="rlsw-sel" data-sw="sp-zoff">' + escHtml(tr('Retirer')) + '</button>' : '') + '</div>';
  h += '<label class="chk"><input type="checkbox" data-sw="sp-link"' + (G.link ? ' checked' : '') + '> ' + escHtml(tr('Lié au dessin (recalcul quand un vecteur change)')) + '</label>';
  if (box.innerHTML !== h) box.innerHTML = h; }
function relSpAfter(it) { const G = it.gen; try { relRegen(it); } catch (e) { toast(e.message); } const b = G.box; it.x = (b[0] + b[2]) / 2; it.y = (b[1] + b[3]) / 2; it.w = b[2] - b[0]; it.h = b[3] - b[1]; it.rot = 0;
  const F = relSpinFn(G); if (F) it.zH = Math.max(0.5, F.h); G.sig = relSwSig(G); relBump(); relDirty = true; commit(false); relPanel(true); draw(); }
function relZmodOf(P) { let a = Infinity, b = -Infinity, c = Infinity; for (const q of P) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); } return b - a > 1e-6 ? relSecSample(P.map(q => [(q[0] - a) / (b - a), q[1] - c])).sec : null; }
function relSpAct(act, el) { const it = relCur(); if (!it || !it.gen || it.gen.type !== 'spin') return; const G = it.gen, sel = selShapes().filter(x => x.pts && x.pts.length > 1);
  if (act === 'sp-prof') { const L = sel.filter(x => !x.closed); if (L.length !== 1) return toast(tr('Sélectionnez un seul vecteur ouvert : le profil.')); const P = L[0].pts; if (Math.hypot(P[P.length - 1][0] - P[0][0], P[P.length - 1][1] - P[0][1]) < 1e-6) return toast(tr('Les deux bouts du profil sont au même endroit.'));
    G.polys = [{ pts: P.map(q => [q[0], q[1]]), closed: false }]; G.pid = L[0].id; G.rev = false; S.sel.clear(); renderSel(); relSpAfter(it); return; }
  if (!relSpReady(G) && act !== 'sp-link' && act !== 'sp-full') return toast(tr('Choisissez d’abord le profil.'));
  if (act === 'sp-rev') { G.rev = !G.rev; if (G.pE) G.pE = relSpEnd(G, G.pE.src, G.pE.id, G.pE.invZ) || G.pE; relSpAfter(it); return; }
  if (act === 'sp-inv') { G.invZ = !!el.checked; relSpAfter(it); return; }
  if (act === 'sp-full') { G.full = !!el.checked; if (!G.full && !((((+G.a1 || 0) - (+G.a0 || 0)) % 360 + 360) % 360)) { G.a0 = 0; G.a1 = 180; } /* décoché : un demi-tour pour commencer */ relSpAfter(it); return; }
  if (act === 'sp-a0' || act === 'sp-a1') { const v = +el.value; if (!isFinite(v)) { relPanel(true); return; } G[act === 'sp-a0' ? 'a0' : 'a1'] = v; relSpAfter(it); return; }
  if (act === 'sp-zmod') { const L = sel.filter(x => !x.closed); if (L.length !== 1) return toast(tr('Sélectionnez un seul vecteur ouvert : la courbe de hauteur.')); const z = relZmodOf(L[0].pts); if (!z) return toast(tr('La courbe de hauteur doit s’étendre de gauche à droite.')); G.zmod = { id: L[0].id, z }; relSpAfter(it); return; }
  if (act === 'sp-zoff') { G.zmod = null; relSpAfter(it); return; }
  if (act === 'sp-pe') { const L = sel.filter(x => !x.closed && x.id !== G.pid); if (L.length !== 1) return toast(tr('Sélectionnez un seul vecteur ouvert : le profil.')); const n = relSpEnd(G, L[0].pts, L[0].id, G.pE && G.pE.invZ); if (!n) return toast(tr('Les deux bouts du profil sont au même endroit.')); G.pE = n; S.sel.clear(); renderSel(); relSpAfter(it); return; }
  if (act === 'sp-peoff') { G.pE = null; relSpAfter(it); return; }
  if (act === 'sp-peinv') { if (G.pE) G.pE = relSpEnd(G, G.pE.src, G.pE.id, !!el.checked) || G.pE; relSpAfter(it); return; }
  if (act === 'sp-link') { G.link = !!el.checked; if (G.link) { G.sig = null; relSweepSync(true); } else { commit(false); relPanel(true); } return; } }
function relSpDraw(it) { const G = it.gen, F = relSpinFn(G); if (!F) return; const m = relGenMap(it), P = (G.rev ? G.polys[0].pts.slice().reverse() : G.polys[0].pts).map(q => m.f(q[0], q[1])), c = m.f(F.C[0], F.C[1]);
  ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = tok('--v-rel-b'); ctx.lineWidth = 2.2; ctx.beginPath(); P.forEach((q, k) => k ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1]))); ctx.stroke();
  ctx.strokeStyle = tok('--v-rel-a'); ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.beginPath(); const full = G.full !== false, a0 = full ? 0 : +G.a0 || 0, span = full ? 360 : ((((+G.a1 ?? 360) - a0) % 360) + 360) % 360 || 360;
  for (let k = 0; k <= 96; k++) { const a = (a0 + span * k / 96) * Math.PI / 180, w = m.f(F.C[0] + F.R * Math.cos(a), F.C[1] + F.R * Math.sin(a)); k ? ctx.lineTo(sx(w[0]), sy(w[1])) : ctx.moveTo(sx(w[0]), sy(w[1])); } if (!full) ctx.lineTo(sx(c[0]), sy(c[1])), ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = tok('--v-rel-bad'); ctx.beginPath(); ctx.arc(sx(c[0]), sy(c[1]), 5, 0, 7); ctx.fill(); ctx.restore(); }
/* poignées aux bouts des sections : glisser un bout le long de son rail */
function relSwHandleAt(X, Y) { const it = curTab === 'relief' && relCur(); if (!it || !it.gen || it.gen.type !== 'sweep' || !it.gen.box || !relSwReady(it.gen) || relSwPick) return null; const G = it.gen, m = relGenMap(it), RR = relSweepRails(G); let best = null;
  (G.secs || []).forEach((q, k) => { if (q.free) return; [[RR.A, q.tA, 0], [RR.B, q.tB, 1]].forEach(([r, t, i]) => { const w = m.f(...relRailAt(r, t)), d = Math.hypot(sx(w[0]) - X, sy(w[1]) - Y); if (d <= 10 && (!best || d < best.d)) best = { it, k, r: i, d }; }); }); return best; }
function relSwDragMove(D, p) { const G = D.it.gen, q = G.secs[D.k]; if (!q) return; const m = relGenMap(D.it), RR = relSweepRails(G), n = relRailNear(D.r ? RR.B : RR.A, m.inv(p[0], p[1])); if (D.r) q.tB = n.t; else q.tA = n.t; q.placed = true; q.ok = true; D.moved = true; draw(); }
function relSwDragEnd(D) { if (!D.moved) return; const G = D.it.gen; G.secOne = false; G.secs.sort((a, b) => a.tA - b.tA); relSwAfter(D.it, true); }
/* relief lié au dessin : quand un rail, une section ou la courbe de hauteur change, le lissage est recalculé ; un vecteur supprimé délie le relief */
function relSweepSync(force) { for (const it of S.relief.items) { const G = it.gen; if (!G || !['sweep', 'spin', 'extrude', 'dome', 'loft'].includes(G.type) || !G.link) continue; const sg = relSwSig(G); if (!force && sg === G.sig) continue;
    if (sg === null && G.type === 'sweep' && (G.secs || []).some(q => q.id && !shapeById(q.id))) { const n0 = G.secs.length; G.secs = G.secs.filter(q => !q.id || shapeById(q.id)); if (G.secs.length !== 1) G.secOne = false; toast(trf(n0 - G.secs.length > 1 ? 'Vecteurs supprimés : {k} sections retirées de « {n} ».' : 'Vecteur supprimé : sa section est retirée de « {n} ».', { n: it.name, k: n0 - G.secs.length })); G.sig = null; relSweepSync(); relPanel(true); return; } /* 1.581 : supprimer le vecteur d'une section retire la section, le lissage reste lié au dessin (avant : tout le lissage était délié) */
    if (sg === null) { G.link = false; G.sig = null; toast(trf('Vecteur supprimé : « {n} » n’est plus lié au dessin.', { n: it.name })); continue; }
    if (G.type === 'dome' || G.type === 'loft') { try { (G.rids || []).forEach((id, i) => { const x = shapeById(id); if (x && x.closed && x.pts.length > 2) G.polys[i] = { pts: x.pts.map(q => [q[0], q[1]]), closed: true }; }); relRegen(it); const b = G.box; it.x = (b[0] + b[2]) / 2; it.y = (b[1] + b[3]) / 2; it.w = b[2] - b[0]; it.h = b[3] - b[1]; it.rot = 0; G.sig = sg; relBump(); relDirty = true; relSm.delete(it.id); } catch (e) { } continue; }
    if (G.type === 'extrude') { try { (G.rids || []).forEach((id, i) => { const x = shapeById(id); if (x) G.polys[i] = { pts: x.pts.map(q => [q[0], q[1]]), closed: !!x.closed }; }); relExRefresh(G); if (G.zmod && G.zmod.id) { const y = shapeById(G.zmod.id), z = y && relZmodOf(y.pts); if (z) G.zmod.z = z; } relRegen(it); const b = G.box; it.x = (b[0] + b[2]) / 2; it.y = (b[1] + b[3]) / 2; it.w = b[2] - b[0]; it.h = b[3] - b[1]; it.rot = 0; if (G.pS) it.zH = Math.max(0.5, G.pS.h, G.pE ? G.pE.h : 0); G.sig = sg; relBump(); relDirty = true; relSm.delete(it.id); } catch (e) { } continue; }
    if (G.type === 'spin') { try { const x = G.pid && shapeById(G.pid); if (x) G.polys = [{ pts: x.pts.map(q => [q[0], q[1]]), closed: false }]; if (G.pE) { const y = G.pE.id && shapeById(G.pE.id); G.pE = relSpEnd(G, y ? y.pts : G.pE.src, G.pE.id, G.pE.invZ) || G.pE; } if (G.zmod && G.zmod.id) { const y = shapeById(G.zmod.id), z = y && relZmodOf(y.pts); if (z) G.zmod.z = z; } relRegen(it); const b = G.box; it.x = (b[0] + b[2]) / 2; it.y = (b[1] + b[3]) / 2; it.w = b[2] - b[0]; it.h = b[3] - b[1]; it.rot = 0; const F = relSpinFn(G); if (F) it.zH = Math.max(0.5, F.h); G.sig = sg; relBump(); relDirty = true; relSm.delete(it.id); } catch (e) { } continue; }
    try { relSweepNorm(G); (G.rails || []).forEach((r, i) => { const x = r && r.id && shapeById(r.id); if (x) G.polys[i] = { pts: x.pts.map(q => [q[0], q[1]]), closed: !!x.closed }; }); relSecRefresh(G);
      if (G.zmod && G.zmod.id) { const x = shapeById(G.zmod.id); if (x) { const P = x.pts; let a = Infinity, b = -Infinity, c = Infinity; for (const q of P) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); } if (b - a > 1e-6) G.zmod.z = relSecSample(P.map(q => [(q[0] - a) / (b - a), q[1] - c])).sec; } }
      relRegen(it); const b = G.box; it.x = (b[0] + b[2]) / 2; it.y = (b[1] + b[3]) / 2; it.w = b[2] - b[0]; it.h = b[3] - b[1]; it.rot = 0; if (G.secs && G.secs.length) it.zH = Math.max(0.5, Math.max(...G.secs.map(q => q.h || 0))); G.sig = sg; relBump(); relDirty = true; relSm.delete(it.id); } catch (e) { } } }
// ======================= lissage entre deux rails (comme ArtCAM « Two Rail Sweep ») =======================
// G.polys = [rail 1, rail 2] (copies des vecteurs) ; G.rails = [{ id, rev }, { id, rev }] ; G.secs = [{ id, tA, tB, smooth, sec, h, pts, n, placed }]
// tA, tB : position de la section sur chaque rail (0..1, rails orientés). Les sections apparient les rails : entre deux sections, chaque rail avance
// en proportion de sa propre longueur. Sans section placée ailleurs qu'à la même proportion : appariement proportionnel (comme avant).
function relSweepRails(G) {
  const P = G.polys, dd = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]); let A = P[0].pts, B = P[1].pts; const CL = !!(P[0].closed && P[1].closed), R = G.rails || [];
  if (CL) { const ar = Q => { let s2 = 0; for (let k = 0; k < Q.length; k++) { const p = Q[k], q = Q[(k + 1) % Q.length]; s2 += p[0] * q[1] - q[0] * p[1]; } return s2; };
    let k0 = 0, m = Infinity; B.forEach((q, k) => { const d = dd(q, A[0]); if (d < m) { m = d; k0 = k; } }); let Bq = B.slice(k0).concat(B.slice(0, k0)); if (Math.sign(ar(A)) !== Math.sign(ar(Bq))) Bq = [Bq[0], ...Bq.slice(1).reverse()]; A = [...A, A[0]]; B = [...Bq, Bq[0]]; }
  else { if (R[0] && R[0].rev) A = A.slice().reverse(); const auto = dd(A[0], B[0]) + dd(A[A.length - 1], B[B.length - 1]) > dd(A[0], B[B.length - 1]) + dd(A[A.length - 1], B[0]); if (R[1] && R[1].rev != null ? R[1].rev : auto) B = B.slice().reverse(); }
  const rs = pts => { const L = [0]; for (let k = 1; k < pts.length; k++) L.push(L[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); return { pts, L, T: L[L.length - 1] || 1e-9 }; };
  return { A: rs(A), B: rs(B), CL };
}
function relRailAt(r, t0) { if (Math.abs(t0 - Math.round(t0)) < 1e-9) t0 = Math.round(t0); /* 1,0000000000000002 = bout du rail, pas son début */ let t = t0 - Math.floor(t0); if (t === 0 && t0 > 0) t = 1; /* 1, 2… : bout du rail (tour complet d'un rail fermé) */ const s = t * r.T; let k = 1; while (k < r.L.length - 1 && r.L[k] < s) k++; const a = r.pts[k - 1], b = r.pts[k], u = (s - r.L[k - 1]) / ((r.L[k] - r.L[k - 1]) || 1); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; }
/* point le plus proche sur un rail : { t (0..1), d } */
function relRailNear(r, p) { let m = Infinity, best = 0; for (let k = 0; k + 1 < r.pts.length; k++) { const a = r.pts[k], b = r.pts[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)), d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); if (d < m) { m = d; best = r.L[k] + Math.sqrt(L2) * t; } } return { t: Math.max(0, Math.min(1, best / r.T)), d: m }; }
/* anciens lissages (profils G.profs, section unique G.sec, transition globale G.smoothT) → G.secs ; même résultat */
function relSweepNorm(G) {
  if (G.type === 'sweep' && G.secs) for (const q of G.secs) for (const k of ['tA', 'tB']) if (typeof q[k] === 'number' && Math.abs(q[k] - Math.round(q[k])) < 1e-9) q[k] = Math.round(q[k]); /* 1,0000000000000002 → 1 (fichiers enregistrés avant la 1.556) */
  if (G.type !== 'sweep' || G.secs) return G;
  const sm = G.smoothT !== false;
  if (G.profs && G.profs.length) G.secs = G.profs.map(q => ({ tA: q.t, tB: q.t, sec: q.sec, h: q.h, smooth: sm, pts: null, n: 0, ok: true }));
  else if (G.sec && G.sec.length > 1) { G.secs = [{ tA: 0, tB: 0, sec: G.sec, h: G.secH || 1, smooth: sm, pts: null, n: 0, ok: true, free: true }]; G.secOne = true; }
  else G.secs = [];
  if (G.prop) G.propMax = true; /* ancienne règle : hauteur × largeur / largeur maximale */
  return G;
}
/* hauteur d'une section en travers (u de 0 à 1) : échantillons normalisés × hauteur */
const relSAt = (S_, u) => { const x = Math.max(0, Math.min(1, u)) * (S_.length - 1), k = Math.min(S_.length - 2, Math.floor(x)); return S_[k] + (S_[k + 1] - S_[k]) * (x - k); };
/* section ponctuelle (points [u, y]) → 129 hauteurs (enveloppe haute), en mm, le point le plus bas à 0 */
function relSecAbs(pts) { const N = 128, raw = new Array(N + 1).fill(null); for (let k = 0; k <= N; k++) { const u = k / N; let best = null; for (let i = 0; i + 1 < pts.length; i++) { const p0 = pts[i], p1 = pts[i + 1]; if ((p0[0] - u) * (p1[0] - u) <= 0 && p1[0] !== p0[0]) { const y = p0[1] + (p1[1] - p0[1]) * (u - p0[0]) / (p1[0] - p0[0]); if (best === null || y > best) best = y; } } raw[k] = best; } let mn = 0; for (const v of raw) if (v !== null && v < mn) mn = v; return raw.map(v => v === null ? 0 : v - mn); }
/* construit le lissage : triangles [x, y, u, s, largeur] et val(u, s, largeur). seg(L) : nombre de pas pour une longueur L de rail */
function relSweepBuild(G, seg) {
  relSweepNorm(G); const RR = relSweepRails(G), ra = RR.A, rb = RR.B, CL = RR.CL, dd = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const SE = (G.secs || []).filter(q => q.ok !== false && q.sec && q.sec.length > 1).slice().sort((a, b) => a.tA - b.tA);
  // nœuds d'appariement (a sur le rail 1, b sur le rail 2)
  let K = []; const prop = SE.every(q => Math.abs(q.tA - q.tB) < 1e-9);
  const SA = [], SB = [], SS = []; let secS = [];
  if (prop) { // proportionnel : pas réguliers (identique aux versions précédentes)
    const M = seg(Math.max(ra.T, rb.T)); for (let k = 0; k <= M; k++) { SA.push(relRailAt(ra, k / M)); SB.push(relRailAt(rb, k / M)); SS.push(k / M); } secS = SE.map(q => q.tA);
  } else {
    if (CL) { K = SE.map(q => ({ a: q.tA, b: q.tB })); if (K.length === 1) K.push({ a: K[0].a + 1, b: K[0].b + 1 }); else K.push({ a: K[0].a + 1, b: K[0].b + 1 }); for (let k = 1; k < K.length; k++) { while (K[k].b < K[k - 1].b - 1e-9) K[k].b += 1; if (k === K.length - 1) K[k].b = K[0].b + 1; } }
    else { K = [{ a: 0, b: 0 }, ...SE.map(q => ({ a: q.tA, b: q.tB })), { a: 1, b: 1 }]; for (let k = 1; k < K.length; k++) { if (K[k].a < K[k - 1].a) K[k].a = K[k - 1].a; if (K[k].b < K[k - 1].b) K[k].b = K[k - 1].b; } }
    const KL = []; let tot = 0; for (let k = 0; k + 1 < K.length; k++) { const l = ((K[k + 1].a - K[k].a) * ra.T + (K[k + 1].b - K[k].b) * rb.T) / 2; KL.push(l); tot += l; } tot = tot || 1;
    let acc = 0; const ks = [0]; for (let k = 0; k + 1 < K.length; k++) { const n = Math.max(1, seg(Math.max((K[k + 1].a - K[k].a) * ra.T, (K[k + 1].b - K[k].b) * rb.T))); for (let i = k ? 1 : 0; i <= n; i++) { const w = i / n, a = K[k].a + (K[k + 1].a - K[k].a) * w, b = K[k].b + (K[k + 1].b - K[k].b) * w; SA.push(relRailAt(ra, a)); SB.push(relRailAt(rb, b)); SS.push((acc + KL[k] * w) / tot); } acc += KL[k]; ks.push(acc / tot); }
    secS = CL ? SE.map((q, i) => ks[i]) : SE.map((q, i) => ks[i + 1]);
  }
  const M = SA.length - 1, wid = SA.map((q, k) => dd(q, SB[k])), w0 = Math.max(...wid) || 1, T = [];
  for (let k = 0; k < M; k++) { const a0 = [...SA[k], 0, SS[k], wid[k]], a1 = [...SA[k + 1], 0, SS[k + 1], wid[k + 1]], b0 = [...SB[k], 1, SS[k], wid[k]], b1 = [...SB[k + 1], 1, SS[k + 1], wid[k + 1]]; T.push([a0, a1, b1], [a0, b1, b0]); }
  // sections le long du lissage (s), recopiées de part et d'autre pour des rails fermés
  const n0 = SE.length; let PR = SE.map((q, i) => ({ s: secS[i], q, w: dd(relRailAt(ra, q.tA), relRailAt(rb, q.tB)) }));
  if (CL && n0 > 1) PR = [...PR.slice(-2).map(o => ({ ...o, s: o.s - 1 })), ...PR, ...PR.slice(0, 2).map(o => ({ ...o, s: o.s + 1 }))];
  const fb = SE.some(q => q.pts), hm = PR.length ? Math.max(...PR.map(o => o.q.h)) || 1 : 1, one = n0 === 1 && G.secOne;
  const val0 = (k, u) => one ? relSAt(PR[k].q.sec, u) : relSAt(PR[k].q.sec, u) * PR[k].q.h / hm;
  const herm = (vals, ss, k, w, smooth) => { const n = vals.length, a = k - 1, b = k, va = vals[a], vb = vals[b]; if (!smooth) return va + (vb - va) * w; const h = Math.max(1e-9, ss[b] - ss[a]);
    const slope = i => { if (i <= 0 || i >= n - 1) return 0; const vp = vals[i - 1], vi = vals[i], vn = vals[i + 1]; if ((vi - vp) * (vn - vi) <= 0) return 0; if (!fb) return (vn - vp) / Math.max(1e-9, ss[i + 1] - ss[i - 1]);
      const h1 = Math.max(1e-9, ss[i] - ss[i - 1]), h2 = Math.max(1e-9, ss[i + 1] - ss[i]), d1 = (vi - vp) / h1, d2 = (vn - vi) / h2, w1 = 2 * h2 + h1, w2 = h2 + 2 * h1; return (w1 + w2) / (w1 / d1 + w2 / d2); }; /* moyenne harmonique : la pente tend vers 0 sans saut quand une section rattrape sa voisine (pas de pli le long du lissage) */
    const ma = slope(a) * h, mb = slope(b) * h, w2 = w * w, w3 = w2 * w; return (2 * w3 - 3 * w2 + 1) * va + (w3 - 2 * w2 + w) * ma + (-2 * w3 + 3 * w2) * vb + (w3 - w2) * mb; };
  const PS = PR.map(o => o.s), seek = s => { const n = PR.length; if (s <= PS[0]) return { k: 0, w: 0, at: true }; if (s >= PS[n - 1]) return { k: n - 1, w: 0, at: true }; let k = 1; while (PS[k] < s) k++; return { k, w: (s - PS[k - 1]) / Math.max(1e-12, PS[k] - PS[k - 1]) }; };
  // suivre les nœuds : sections de même nombre de points, interpolées point par point (une bosse se déplace) ; colonnes précalculées
  const spans = !!G.spans && n0 > 1 && SE.every(q => q.pts && q.pts.length === SE[0].pts.length);
  let COL = null; if (spans) { COL = SS.map(s => { const f = seek(s); if (f.at) return relSecAbs(PR[f.k].q.pts); const k = f.k, P0 = PR[k - 1].q.pts, sm = PR[k - 1].q.smooth !== false;
      const pts = P0.map((p, i) => [0, 1].map(c2 => herm(PR.map(o => o.q.pts[i][c2]), PS, k, f.w, sm))); return relSecAbs(pts); }); }
  const zm = G.zmod && G.zmod.z && G.zmod.z.length > 1 ? G.zmod.z : null, end = CL ? 1 : (G.end ?? 100) / 100;
  const val = (u, s, wl) => {
    let v;
    if (COL) { let k = 0, lo = 0, hi = SS.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (SS[m] <= s) lo = m; else hi = m; } k = lo; const w = Math.max(0, Math.min(1, (s - SS[k]) / Math.max(1e-12, SS[k + 1] - SS[k]))); v = (relSAt(COL[k], u) * (1 - w) + relSAt(COL[Math.min(SS.length - 1, k + 1)], u) * w) / hm; }
    else if (!PR.length) v = relProf('round', 1 - Math.abs(2 * u - 1));
    else { const f = seek(s); if (f.at) v = val0(f.k, u); else { const vals = PR.map((o, i) => val0(i, u)); v = herm(vals, PS, f.k, f.w, PR[f.k - 1].q.smooth !== false); } }
    let amp = zm ? relSAt(zm, s) : 1 + (end - 1) * s;
    if (G.prop) { if (G.propMax || !PR.length) amp *= wl / w0; else { const f = seek(s), ws = f.at ? PR[f.k].w : PR[f.k - 1].w + (PR[f.k].w - PR[f.k - 1].w) * f.w; amp *= ws > 1e-9 ? wl / ws : 1; } }
    return Math.max(0, amp * v); };
  return { T, val, RR, secS, hm };
}
// lissage : rails et sections à partir des vecteurs choisis. Rails = la paire de vecteurs que touchent le plus de profils (par leurs bouts) ;
// chaque section est accrochée aux points des rails les plus proches de ses bouts (tA sur le rail 1, tB sur le rail 2), qu'elle les touche ou soit dessinée à côté. Un seul profil loin des rails : partout.
function relSweepMulti(G, polys) {
  const dSeg = (p, pl) => { let m = Infinity; for (let k = 0; k + 1 < pl.length; k++) { const a = pl[k], b = pl[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); m = Math.min(m, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)); } return { d: m }; };
  const len = pl => { let L = 0; for (let k = 1; k < pl.length; k++) L += Math.hypot(pl[k][0] - pl[k - 1][0], pl[k][1] - pl[k - 1][1]); return L; };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const pl of polys) for (const q of pl.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const tol = Math.max(2, Math.hypot(x1 - x0, y1 - y0) * 0.03); let best = null;
  const nCl = polys.filter(p => p.closed).length; if (nCl && nCl !== 2) { toast(tr('Lissage : deux rails fermés (par exemple deux cercles l’un dans l’autre) ou deux rails ouverts, et des profils ouverts dessinés en travers.')); return false; }
  const cl = pl => pl.closed ? [...pl.pts, pl.pts[0]] : pl.pts;
  for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) { if (nCl && !(polys[i].closed && polys[j].closed)) continue; if (polys[i].closed !== polys[j].closed) continue; let n = 0; polys.forEach((pl, k) => { if (k === i || k === j || pl.closed) return; const e0 = pl.pts[0], e1 = pl.pts[pl.pts.length - 1], A = cl(polys[i]), B = cl(polys[j]); if ((dSeg(e0, A).d <= tol && dSeg(e1, B).d <= tol) || (dSeg(e1, A).d <= tol && dSeg(e0, B).d <= tol)) n++; }); const sc = n * 1e6 + len(polys[i].pts) + len(polys[j].pts); if (!best || sc > best.sc) best = { i, j, n, sc }; }
  if (!best) { toast(tr('Sélectionnez deux rails et, si vous voulez, un ou plusieurs profils dessinés en travers des rails (vecteurs ouverts).')); return false; }
  const others = polys.filter((x, k) => k !== best.i && k !== best.j);
  const CL = !!nCl; G.polys = [{ pts: polys[best.i].pts, closed: CL }, { pts: polys[best.j].pts, closed: CL }]; G.all = null; G.profs = null; G.sec = null;
  G.rails = [{ id: polys[best.i].id || null, rev: false }, { id: polys[best.j].id || null, rev: null }];
  { const R0 = relSweepRails(G), a = R0.B.pts[0], A0 = polys[best.j].pts[0]; if (!CL) G.rails[1].rev = Math.hypot(a[0] - A0[0], a[1] - A0[1]) > 1e-9; } /* sens choisi automatiquement, gardé tel quel ensuite */
  G.secs = []; G.secOne = false; for (const pl of others) { const q = relSecMake(G, pl.pts, pl.id); if (!q.near && others.length === 1) { q.ok = true; q.tA = q.tB = 0; G.secOne = true; q.free = true; } G.secs.push(q); }
  G.secs.sort((a, b) => a.tA - b.tA); G.secH = Math.max(1e-6, ...G.secs.map(q => q.h)); return true;
}
/* section à partir d'un vecteur ouvert : points [u, y mm] du rail 1 vers le rail 2, hauteurs échantillonnées, position sur chaque rail si elle les touche */
function relSecMake(G, pts0, id, tA, tB) {
  const RR = relSweepRails(G); let pr = pts0; const e0 = pr[0], e1 = pr[pr.length - 1];
  let far = null; if (tA == null) { const a0 = relRailNear(RR.A, e0), b1 = relRailNear(RR.B, e1), a1 = relRailNear(RR.A, e1), b0 = relRailNear(RR.B, e0);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const pl of G.polys) for (const q of pl.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } const tol0 = Math.max(2, Math.hypot(x1 - x0, y1 - y0) * 0.03);
    if (Math.min(a0.d + b1.d, a1.d + b0.d) <= 10 * tol0) { /* bouts assez près des rails (jusqu'à 15 % de la diagonale en tout) : chaque bout va au point le plus proche de son rail */ if (a1.d + b0.d < a0.d + b1.d) pr = pr.slice().reverse(); }
    else { /* dessinée à l'écart : le premier bout va sur le rail 1 si la section a le même sens que rail 1 → rail 2 ; elle se pose à la hauteur de son milieu */ const mid = [(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2], na = relRailNear(RR.A, mid), nb = relRailNear(RR.B, mid), pa = relRailAt(RR.A, na.t), pb = relRailAt(RR.B, nb.t);
      if ((e1[0] - e0[0]) * (pb[0] - pa[0]) + (e1[1] - e0[1]) * (pb[1] - pa[1]) < 0) pr = pr.slice().reverse(); far = { tA: na.t, tB: nb.t }; } }
  const P0 = pr[0], P1 = pr[pr.length - 1], L = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) || 1, ux = (P1[0] - P0[0]) / L, uy = (P1[1] - P0[1]) / L;
  const loc = pr.map(q => [((q[0] - P0[0]) * ux + (q[1] - P0[1]) * uy) / L, (q[0] - P0[0]) * -uy + (q[1] - P0[1]) * ux]); let sg = 0; for (const q of loc) sg += q[1]; if (sg < 0) for (const q of loc) q[1] = -q[1];
  const r = relSecSample(loc), o = { id: id || null, sec: r.sec, h: r.h, pts: loc, n: pts0.length - 1, smooth: true, ok: true, placed: tA != null };
  if (tA != null) { o.tA = tA; o.tB = tB; return o; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const pl of G.polys) for (const q of pl.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const tol = Math.max(2, Math.hypot(x1 - x0, y1 - y0) * 0.03), na = relRailNear(RR.A, pr[0]), nb = relRailNear(RR.B, pr[pr.length - 1]);
  o.tA = far ? far.tA : na.t; o.tB = far ? far.tB : nb.t; o.ok = true; o.near = na.d <= tol && nb.d <= tol; /* une section à côté des rails se pose aux points les plus proches */ return o;
}
// section d'un profil dessiné en travers : hauteur au-dessus de la corde, normalisée, du rail A (u = 0) au rail B (u = 1)
function relSecOf(pr) {
  const a = pr[0], b = pr[pr.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  const pts = pr.map(q => [((q[0] - a[0]) * ux + (q[1] - a[1]) * uy) / L, (q[0] - a[0]) * -uy + (q[1] - a[1]) * ux]); let sg = 0; for (const q of pts) sg += q[1]; if (sg < 0) for (const q of pts) q[1] = -q[1];
  return relSecSample(pts);
}
// échantillonne la section (u de 0 à 1, hauteur au-dessus de la corde) ; le point le plus bas du profil devient le bas du relief :
// un profil qui passe des deux côtés de sa corde (sinusoïde, S) garde ses creux au lieu d'être coupé à plat
function relSecSample(pts) {
  const N = 128, raw = new Array(N + 1).fill(null);
  for (let k = 0; k <= N; k++) { const u = k / N; let best = null; for (let i = 0; i + 1 < pts.length; i++) { const p0 = pts[i], p1 = pts[i + 1]; if ((p0[0] - u) * (p1[0] - u) <= 0 && p1[0] !== p0[0]) { const y = p0[1] + (p1[1] - p0[1]) * (u - p0[0]) / (p1[0] - p0[0]); if (best === null || y > best) best = y; } } raw[k] = best; }
  let mn = 0; for (const v of raw) if (v !== null && v < mn) mn = v;
  const sec = raw.map(v => (v === null ? 0 : v - mn)); let mx = 0; for (const v of sec) if (v > mx) mx = v;
  return { sec: sec.map(v => mx > 0 ? v / mx : 0), h: mx };
}
function relSweepRoles(G, si) {
  const all = G.all, prof = all[si].pts, rails = all.filter((x, k) => k !== si); G.secIdx = si; G.polys = rails.map(x => ({ pts: x.pts, closed: !!x.closed && rails.every(r => r.closed) }));
  const dSeg = (p, pl0) => { const pl = pl0.length > 2 && rails.every(r => r.closed) ? [...pl0, pl0[0]] : pl0; let m = Infinity; for (let k = 0; k + 1 < pl.length; k++) { const a = pl[k], b = pl[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)); m = Math.min(m, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)); } return m; };
  let pr = prof; const e0 = pr[0], e1 = pr[pr.length - 1]; if (dSeg(e0, rails[0].pts) + dSeg(e1, rails[1].pts) > dSeg(e1, rails[0].pts) + dSeg(e0, rails[1].pts)) pr = pr.slice().reverse();
  const a = pr[0], b = pr[pr.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  const pts = pr.map(q => [((q[0] - a[0]) * ux + (q[1] - a[1]) * uy) / L, (q[0] - a[0]) * -uy + (q[1] - a[1]) * ux]);
  let sg = 0; for (const q of pts) sg += q[1]; if (sg < 0) for (const q of pts) q[1] = -q[1]; // le côté où est la courbe = le haut
  const r = relSecSample(pts); G.sec = r.sec; if (G.secFlip) G.sec.reverse(); G.secH = r.h; G.secW = L;
}
const REL_GEN_V = 3; // version du générateur de formes (2 : transition douce entre profils ; 3 : profils qui passent sous leur corde)
function relRegenOld() { let n = 0; for (const it of S.relief.items) if (it.kind === 'gen' && it.gen && (it.gen.gv || 0) < REL_GEN_V) { try { if ((it.gen.gv || 0) < 3 && it.gen.type === 'sweep' && it.gen.all && it.gen.secIdx != null) relSweepRoles(it.gen, it.gen.secIdx); it.gen.gv = REL_GEN_V; relRegen(it); n++; } catch (e) { } } if (n) { relDirty = true; relSm.clear(); } return n; }
function relRegen(it) { it.gen.gv = REL_GEN_V; relSm.delete(it.id); const R = relGenGrid(it.gen), ow = it.w || 1, k = it.gen.box ? ow / (it.gen.box[2] - it.gen.box[0]) : 1; it.w = (R.box[2] - R.box[0]) * k; it.h = (R.box[3] - R.box[1]) * k; it.gen.box = R.box; relStore(it.id, R.g); }
function relFromDrawing(type) { relToolSel(); /* 1.559 : un tracé en cours à la plume est terminé avant de créer le relief */
  const ord = [...S.sel], sh = selShapes().filter(x => x.pts && x.pts.length > 1).sort((a, b) => ord.indexOf(a.id) - ord.indexOf(b.id)), lbl = { dome: 'Dôme', extrude: 'Extrusion', sweep: 'Lissage', loft: 'Raccord' }[type];
  let polys, exProf = null;
  if ((type === 'dome' || type === 'loft') && !sh.some(x => x.closed && x.pts.length > 2) || (type === 'loft' && sh.filter(x => x.closed && x.pts.length > 2).length === 1)) { /* dôme, raccord pas à pas : contours choisis ensuite */
    const c1 = type === 'loft' ? sh.find(x => x.closed && x.pts.length > 2) : null, G = { type, polys: c1 ? [{ pts: c1.pts.map(q => [q[0], q[1]]), closed: true }] : [], rids: c1 ? [c1.id] : [], prof: type === 'loft' ? 'concave' : 'round', W: 0, end: 100, prop: false, gv: REL_GEN_V, tight: true, link: true }, b = relSwPendBox(G); G.box = b; G.sig = relSwSig(G);
    relAdd({ kind: 'gen', gen: G, face: 1, name: tr(lbl) + ' ' + (S.relief.items.filter(i => i.gen && i.gen.type === type).length + 1), x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, w: b[2] - b[0], h: b[3] - b[1], rot: 0, zH: Math.min(8, S.stock.t / 2), z0: 0, invert: false, smooth: 0, mode: 'add', visible: true }, { nx: 2, ny: 2, d: new Uint16Array(4) });
    S.sel.clear(); renderSel(); if (curTab !== 'relief') setTab('relief'); relPanel(true); draw(); toast(tr(type === 'loft' ? (c1 ? 'Raccord : choisissez maintenant le contour intérieur.' : 'Raccord : choisissez le contour extérieur, puis le contour intérieur.') : 'Dôme : choisissez le ou les contours fermés.')); return; }
  if (type === 'dome') { polys = sh.filter(x => x.closed && x.pts.length > 2).map(x => ({ pts: x.pts.map(q => [q[0], q[1]]), closed: true, id: x.id })); if (!polys.length) { toast(tr('Sélectionnez une ou plusieurs formes fermées.')); return; } }
  else if (type === 'spin') { const op = sh.filter(x => !x.closed), r1 = op.length === 1 ? op[0] : null; if (op.length > 1) { toast(tr('Révolution : sélectionnez un seul vecteur ouvert (le profil), ou rien pour le choisir ensuite.')); return; }
    const G = { type: 'spin', polys: r1 ? [{ pts: r1.pts.map(q => [q[0], q[1]]), closed: false }] : [], pid: r1 ? r1.id : null, rev: false, invZ: false, full: true, a0: 0, a1: 360, zmod: null, link: true, prof: 'round', W: 0, gv: REL_GEN_V };
    if (r1 && !relSpReady(G)) { toast(tr('Les deux bouts du profil sont au même endroit.')); return; } const R = relGenGrid(G), b = R.box, F = relSpinFn(G); G.box = b; G.sig = relSwSig(G);
    relAdd({ kind: 'gen', gen: G, face: r1 && faceOf(r1) === 2 ? 2 : 1, name: tr('Révolution') + ' ' + (S.relief.items.filter(i => i.gen && i.gen.type === 'spin').length + 1), x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, w: b[2] - b[0], h: b[3] - b[1], rot: 0, zH: F ? Math.max(0.5, F.h) : Math.min(8, S.stock.t / 2), z0: 0, invert: false, smooth: 0, mode: 'add', visible: true }, R.g);
    S.sel.clear(); renderSel(); if (curTab !== 'relief') setTab('relief'); relPanel(true); draw(); toast(tr(r1 ? 'Révolution créée : le point rouge est le centre de rotation.' : 'Révolution : sélectionnez le profil dans la vue 2D, puis « Profil : prendre la sélection ».')); return; }
  else if (type === 'loft') { const cl = sh.filter(x => x.closed && x.pts.length > 2); if (cl.length !== 2) { toast(tr('Raccord : sélectionnez deux contours fermés, l’un dans l’autre (par exemple un cercle dans une étoile).')); return; }
    const ar = x => { let a = 0; const P = x.pts; for (let k = 0; k < P.length; k++) { const A = P[k], B = P[(k + 1) % P.length]; a += A[0] * B[1] - B[0] * A[1]; } return Math.abs(a / 2); }; cl.sort((a, b) => ar(b) - ar(a)); polys = cl.map(x => ({ pts: x.pts.map(q => [q[0], q[1]]), closed: true, id: x.id })); }
  else if (type === 'extrude') { let src = sh; // profil dessiné : le dernier vecteur sélectionné, ouvert et nettement plus petit que les tracés
    if (sh.length >= 2) { const pr = sh[sh.length - 1], diag = x => { const b = bbOf(x.pts); return Math.hypot(b.x1 - b.x0, b.y1 - b.y0); }, others = sh.slice(0, -1);
      if (!pr.closed && diag(pr) < 0.5 * Math.max(...others.map(diag))) { src = others; let P = pr.pts.map(q => [q[0], q[1]]); const near = q => Math.min(...others.map(o => { let m = Infinity; for (const p of o.pts) m = Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1])); return m; }));
        if (near(P[P.length - 1]) < near(P[0])) P = P.reverse(); exProf = { r: relSecOf(P), w: Math.hypot(P[P.length - 1][0] - P[0][0], P[P.length - 1][1] - P[0][1]), id: pr.id, P }; } } // le bout du profil le plus près du tracé est posé sur le tracé
    if (!src.length) { const G = { type: 'extrude', polys: [], rids: [], rrev: false, prof: 'round', W: 10, end: 100, prop: false, side: 'center', sharp: false, link: true, gv: REL_GEN_V }, b = relSwPendBox(G); G.box = b; G.sig = relSwSig(G); /* extrusion pas à pas : rail, profil de départ, profil de fin */
      relAdd({ kind: 'gen', gen: G, face: 1, name: tr(lbl) + ' ' + (S.relief.items.filter(i => i.gen && i.gen.type === type).length + 1), x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, w: b[2] - b[0], h: b[3] - b[1], rot: 0, zH: 4, z0: 0, invert: false, smooth: 0, mode: 'add', visible: true }, { nx: 2, ny: 2, d: new Uint16Array(4) });
      S.sel.clear(); renderSel(); if (curTab !== 'relief') setTab('relief'); relPanel(true); draw(); toast(tr('Extrusion : sélectionnez le rail dans la vue 2D, puis « Rail : prendre la sélection ».')); return; }
    polys = src.map(x => ({ pts: x.pts.map(q => [q[0], q[1]]), closed: !!x.closed, id: x.id })); }
  else { const cl = sh.filter(x => x.closed && x.pts.length > 2), op = sh.filter(x => !x.closed), use = cl.length >= 2 ? cl.slice(0, 2).concat(op) : op; // rails fermés : deux contours (l'un dans l'autre) et des profils ouverts
    if (use.length < 2 && cl.length <= 2) { const r1 = null, G = { type: 'sweep', polys: r1 ? [{ pts: r1.pts.map(q => [q[0], q[1]]), closed: !!r1.closed }] : [], prof: 'round', W: 0, end: 100, prop: false, gv: REL_GEN_V, link: true, secs: [], rails: [{ id: r1 ? r1.id : null, rev: false }, { id: null, rev: null }] }; /* lissage pas à pas : rail 1, rail 2, puis les sections */
      const b = relSwPendBox(G); G.box = b; G.sig = relSwSig(G); relAdd({ kind: 'gen', gen: G, face: 1, name: tr(lbl) + ' ' + (S.relief.items.filter(i => i.gen && i.gen.type === type).length + 1), x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, w: b[2] - b[0], h: b[3] - b[1], rot: 0, zH: Math.min(8, S.stock.t / 2), z0: 0, invert: false, smooth: 0, mode: 'add', visible: true }, { nx: 2, ny: 2, d: new Uint16Array(4) });
      S.sel.clear(); renderSel(); if (curTab !== 'relief') setTab('relief'); relToolSel(); relVecPick = { act: 'rail', ds: { i: '0' } }; relPanel(true); draw(); toast(tr('Lissage : cliquez le rail 1 dans la vue 2D.')); return; } /* 1.581 : un seul vecteur sélectionné n'est plus pris d'office comme rail 1 (souvent le dernier tracé, la forme de la section) : on clique les rails l'un après l'autre */
    if (cl.length === 1 || cl.length > 2 || use.length < 2) { toast(tr(cl.length ? 'Lissage : deux rails fermés (par exemple deux cercles l’un dans l’autre) ou deux rails ouverts, et des profils ouverts dessinés en travers.' : 'Sélectionnez deux rails et, si vous voulez, un ou plusieurs profils dessinés en travers des rails (vecteurs ouverts).')); return; }
    polys = use.map(x => ({ pts: x.pts.map(q => [q[0], q[1]]), closed: !!x.closed, id: x.id })); }
  const G = { type, polys, prof: type === 'loft' ? 'concave' : 'round', W: type === 'extrude' ? 10 : 0, end: 100, prop: false, gv: REL_GEN_V, ...(type === 'dome' || type === 'loft' ? { tight: true } : {}) };
  if (exProf) Object.assign(G, { prof: 'custom', sec: exProf.r.sec, secH: exProf.r.h, W: +exProf.w.toFixed(3), side: 'center', sharp: false, pS: { id: exProf.id, src: exProf.P, sec: exProf.r.sec, h: exProf.r.h, w: +exProf.w.toFixed(3), invZ: false, flip: false } });
  if (type === 'dome' || type === 'loft') { G.rids = polys.map(x => x.id || null); G.link = true; G.polys = polys.map(x => ({ pts: x.pts, closed: true })); } /* lié au dessin */
  if (type === 'extrude') { G.rids = polys.map(x => x.id || null); G.rrev = false; G.link = true; G.polys = polys.map(x => ({ pts: x.pts, closed: x.closed })); }
  if (type === 'sweep') { G.link = true; G.secs = []; if (polys.length === 2) G.rails = polys.map((x, k) => ({ id: x.id || null, rev: k ? null : false })); G.polys = polys.map(x => ({ pts: x.pts, closed: !!x.closed })); if (polys.length === 2 && !G.polys.every(x => x.closed === G.polys[0].closed)) { toast(tr('Lissage : deux rails fermés (par exemple deux cercles l’un dans l’autre) ou deux rails ouverts, et des profils ouverts dessinés en travers.')); return; } }
  if (type === 'sweep' && polys.length >= 3) { if (!relSweepMulti(G, polys)) return; }
  if (false) { // profil : le vecteur qui relie les deux autres, sinon le dernier sélectionné
    G.all = polys; const dd = (p, pl) => Math.min(...pl.map(q => Math.hypot(p[0] - q[0], p[1] - q[1]))), score = k => { const o = polys.filter((x, i) => i !== k), e = polys[k].pts; return Math.min(dd(e[0], o[0].pts) + dd(e[e.length - 1], o[1].pts), dd(e[0], o[1].pts) + dd(e[e.length - 1], o[0].pts)); };
    const sc = [0, 1, 2].map(k => polys[k].closed ? Infinity : score(k)), best = sc.indexOf(Math.min(...sc)), tol = Math.max(2, Math.min(...polys.map(x => Math.hypot(x.pts[0][0] - x.pts[x.pts.length - 1][0], x.pts[0][1] - x.pts[x.pts.length - 1][1]))) * 0.25);
    relSweepRoles(G, sc[best] <= tol ? best : 2); }
  try { const R = relGenGrid(G); G.box = R.box; const st = S.stock;
    if (G.link) G.sig = relSwSig(G);
    relAdd({ kind: 'gen', gen: G, face: sh.length && sh.every(x => faceOf(x) === 2) ? 2 : 1, name: tr(lbl) + ' ' + (S.relief.items.filter(i => i.gen && i.gen.type === type).length + 1), x: (R.box[0] + R.box[2]) / 2, y: (R.box[1] + R.box[3]) / 2, w: R.box[2] - R.box[0], h: R.box[3] - R.box[1], rot: 0, zH: G.sec || G.profs ? Math.max(0.5, G.secH) : Math.min(type === 'extrude' ? 4 : 8, st.t / 2), z0: 0, invert: false, smooth: 0, mode: 'add', visible: true }, R.g);
    toast(tr('Forme créée : réglez le profil, la largeur et l’épaisseur Z.')); } catch (e) { toast(e.message); }
}
// ---------- VUES 2D / 3D (zone centrale scindée) et visionneuse 3D du relief ----------
var VIEWS = (() => { const m = viewDef(), V = { d2: m !== 'd3', d3: m !== 'd2', userHid3: m === 'd2', split: 'v', f: 0.5 }; try { const o = JSON.parse(LS.get('copo.views') || 'null'); if (o) { V.split = o.split === 'h' ? 'h' : 'v'; V.f = +o.f > 0.1 && +o.f < 0.9 ? +o.f : 0.5; } } catch { } return V; })(); // à l'ouverture : la vue choisie dans Paramètres › Affichage (2D, 2D + 3D côte à côte par défaut, ou 3D)
/* 1.652 (issue 90) : vue à l'ouverture de COPO */
function viewDef() { try { const m = LS.get('copo.viewDef'); return m === 'd2' || m === 'd3' ? m : 'both'; } catch { return 'both'; } }
function viewsApply() {
  const v = $('#views'); if (!v) return; if (!VIEWS.d2 && !VIEWS.d3) VIEWS.d2 = true;
  $('#cw').hidden = !VIEWS.d2; $('#rv3').hidden = !VIEWS.d3; v.classList.toggle('both', VIEWS.d2 && VIEWS.d3); v.classList.toggle('v', VIEWS.split === 'v'); v.classList.toggle('h', VIEWS.split === 'h');
  const b2 = document.querySelector('[data-act="view2d"]'), b3 = document.querySelector('[data-act="view3d"]'); const bb = document.querySelector('[data-act="viewBoth"]'), both = VIEWS.d2 && VIEWS.d3; if (b2) b2.classList.toggle('on', VIEWS.d2 && !both); if (b3) b3.classList.toggle('on', VIEWS.d3 && !both); if (bb) { bb.classList.toggle('on', both); const l = bb.querySelector('.vbl'); if (l) l.setAttribute('d', VIEWS.split === 'h' ? 'M3.5 12h17' : 'M12 5v14'); bb.setAttribute('aria-pressed', both); }
  vsplitApply();
  try { LS.set('copo.views', JSON.stringify({ d2: VIEWS.d2, d3: VIEWS.d3, split: VIEWS.split, f: VIEWS.f })); } catch { }
  if (VIEWS.d2) requestAnimationFrame(() => { resize(); }); if (VIEWS.d3) { if (!RV.gl) rvInit(); RV.sig = ''; RV.lsig = ''; rvSync(); rvReq(); }
}
// séparation entre les deux vues : position f (part de la vue 2D), glissable, double-clic = moitié-moitié
function vsplitApply() { const v = $('#views'), sp = $('#vsplit'); if (!v || !sp) return; const both = VIEWS.d2 && VIEWS.d3, f = VIEWS.f || 0.5; sp.hidden = !both; v.style.gridTemplateColumns = both && VIEWS.split === 'v' ? 'minmax(0,' + f + 'fr) minmax(0,' + (1 - f) + 'fr)' : ''; v.style.gridTemplateRows = both && VIEWS.split === 'h' ? 'minmax(0,' + f + 'fr) minmax(0,' + (1 - f) + 'fr)' : ''; sp.style.left = VIEWS.split === 'v' ? 'calc((100% - 8px) * ' + f + ')' : ''; sp.style.top = VIEWS.split === 'h' ? 'calc((100% - 8px) * ' + f + ')' : ''; }
(() => { const sp = document.getElementById('vsplit'); if (!sp) return; let on = false, raf = 0;
  const upd = () => { raf = 0; vsplitApply(); if (VIEWS.d2) resize(); if (typeof rvReq === 'function') rvReq(); };
  sp.addEventListener('pointerdown', e => { if (e.button !== 0) return; on = true; sp.setPointerCapture(e.pointerId); sp.classList.add('drag'); e.preventDefault(); });
  sp.addEventListener('pointermove', e => { if (!on) return; const r = $('#views').getBoundingClientRect(), f = VIEWS.split === 'v' ? (e.clientX - r.left) / Math.max(1, r.width - 8) : (e.clientY - r.top) / Math.max(1, r.height - 8); VIEWS.f = Math.max(0.12, Math.min(0.88, f)); if (!raf) raf = requestAnimationFrame(upd); });
  const end = () => { if (!on) return; on = false; sp.classList.remove('drag'); viewsApply(); }; sp.addEventListener('pointerup', end); sp.addEventListener('pointercancel', end);
  sp.addEventListener('dblclick', () => { VIEWS.f = 0.5; viewsApply(); }); })();
/* 1.593 : sélecteur à trois positions 2D | 2D + 3D | 3D (issue 25) */
function viewSet(m) { VIEWS.d2 = m !== 'd3'; VIEWS.d3 = m !== 'd2'; if (m === 'd2') VIEWS.userHid3 = true; viewsApply(); }
function viewToggle(k) { VIEWS[k] = !VIEWS[k]; if (!VIEWS.d2 && !VIEWS.d3) VIEWS[k === 'd2' ? 'd3' : 'd2'] = true; if (k === 'd3' && !VIEWS.d3) VIEWS.userHid3 = true; viewsApply(); }
var RV = (() => { let o = {}; try { o = JSON.parse(LS.get('copo.rv') || '{}') || {}; } catch { } return { gl: null, yaw: -Math.PI / 2 + 0.35, pitch: 0.75, dist: 500, tgt: [150, 100, -9], sig: '', lsig: '', raf: 0, showDraw: o.d !== false, showAxes: o.a !== false, showStock: true, showTp: true, cubeHover: null, fitted: false }; })();
function rvSave() { try { LS.set('copo.rv', JSON.stringify({ d: RV.showDraw, a: RV.showAxes, s: RV.showStock, t: RV.showTp })); } catch { } for (const [k, on] of [['rvDraw', RV.showDraw], ['rvAxes', RV.showAxes], ['rvStock', RV.showStock], ['rvTp', RV.showTp]]) { const b = document.querySelector('[data-act="' + k + '"]'); if (b) b.setAttribute('aria-pressed', on); } }
const RV_VS = `#version 300 es
precision highp float; in vec3 aP; in vec3 aN; uniform mat4 uMVP; out vec3 vN; out float vZ;
${WRAP_GLSL}
uniform vec3 uOff;
void main(){ vec3 p = aP + uOff; vN = wrapN(p, aN); vZ = p.z; gl_Position = uMVP * vec4(wrapP(p), 1.0); }`;
const RV_FS = `#version 300 es
precision highp float; in vec3 vN; in float vZ; out vec4 o; uniform vec3 uL; uniform vec3 uC;
void main(){ float d = abs(dot(normalize(vN), uL)); o = vec4(uC * (0.35 + 0.65 * d), 1.0); }`;
const RV_LVS = `#version 300 es
precision highp float; in vec3 aP; in vec3 aC; uniform mat4 uMVP; out vec3 vC;
${WRAP_GLSL}
void main(){ vC = aC; gl_Position = uMVP * vec4(wrapP(aP), 1.0); gl_Position.z -= 0.0004 * gl_Position.w; }`;
const RV_LFS = `#version 300 es
precision highp float; in vec3 vC; out vec4 o; void main(){ o = vec4(vC, 1.0); }`;
/* perte du contexte WebGL (le navigateur relance la carte graphique : « GPU process exited ») : sans rien faire, la vue reste blanche jusqu'au rechargement de la page */
function glIsObj(v) { return !!v && typeof v === 'object' && (v instanceof WebGLBuffer || v instanceof WebGLVertexArrayObject || v instanceof WebGLTexture || v instanceof WebGLProgram || v instanceof WebGLFramebuffer || v instanceof WebGLRenderbuffer); }
function glLossWatch(c, restore) { c.addEventListener('webglcontextlost', e => { e.preventDefault(); }); c.addEventListener('webglcontextrestored', () => { try { restore(); } catch (err) { console.warn('vue 3D : reprise impossible', err); } }); }
function rvInit() {
  const c = $('#rvc'), gl = c.getContext('webgl2', { antialias: true }); if (!gl) { $('#rvInfo').textContent = tr('La vue 3D demande WebGL 2.'); return false; }
  RV.gl = gl; RV.prog = glProg(gl, RV_VS, RV_FS); RV.lprog = glProg(gl, RV_LVS, RV_LFS); gl.enable(gl.DEPTH_TEST);
  glLossWatch(c, () => { /* carte graphique réinitialisée (veille, pilote) : la vue 3D restait blanche ; on refait programmes, maillages et traits */
    for (const k of Object.keys(RV)) { const v = RV[k]; if (glIsObj(v) || (v && typeof v === 'object' && glIsObj(v.vao))) RV[k] = null; } RV.dm = null;
    RV.prog = glProg(gl, RV_VS, RV_FS); RV.lprog = glProg(gl, RV_LVS, RV_LFS); gl.enable(gl.DEPTH_TEST);
    RV.sig = RV.lsig = RV.fsig = RV.tsig = ''; RV.lastEnd = 0; RV.raf = 0; rvSync(); rvReq(); });
  // souris : voir nav3dAct (par défaut clic droit = tourner, clic molette = déplacer), molette = zoom, double-clic = tout le brut
  let drag = null;
  c.addEventListener('contextmenu', e => e.preventDefault());
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); const r = c.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (e.button === 0 && typeof SCULPT !== 'undefined' && SCULPT && !e.altKey) { const h = scHit3(mx, my); if (h && scDown([h[0], h[1]], e.shiftKey)) { drag = { sc: true }; SCULPT.hov3 = h; SCULPT.hov = [h[0], h[1]]; return; } } /* sculpture : peindre sur la surface (Alt+glisser : tourner la vue) */
    const th = e.button === 0 ? rvTabHit(mx, my) : null; if (th) { drag = { tab: th, mx, my, x0: e.clientX, y0: e.clientY, moved: false }; return; }
    const jh = e.button === 0 ? rvJointHit(mx, my) : null; if (jh) { drag = { jz: jh, mx, my, x0: e.clientX, y0: e.clientY, it: jh.it, p0: relJz(jh.it), moved: false }; return; }
    const gh = e.button === 0 ? rvGizmoHit(mx, my) : null;
    if (gh) { drag = { gz: gh, mx, my, x0: e.clientX, y0: e.clientY, it: relCur(), st: rvSnapIt(relCur()), moved: false }; if (gh.type === 'axis') relDragPrep(drag.it); return; }
    const act = nav3dAct(e); drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, mx, my, btn: e.button, pan: act === 'pan', rot: act === 'rot', sg: Math.cos(RV.pitch) < 0 ? -1 : 1 }; if (act === 'rot') drag.P = orbitPivot(RV, RV.mvp, c.clientWidth, c.clientHeight, mx, my, rvOrbitBox(), wrapInfo() ? null : RV.hf); if (act) { RV.touched = true; c.style.cursor = act === 'pan' ? 'move' : 'grabbing'; } });
  c.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }); /* pas de défilement automatique au clic molette */
  c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (!drag) rvXYZ(mx, my); /* 1.770 (issue 129) : X Y Z du point de surface sous la souris */
    if (typeof SCULPT !== 'undefined' && SCULPT && (!drag || drag.sc)) { const h = scHit3(mx, my); SCULPT.hov3 = h; SCULPT.hov = h ? [h[0], h[1]] : SCULPT.hov; if (drag && drag.sc) { if (h) scMove([h[0], h[1]]); } else { c.style.cursor = h ? 'crosshair' : 'grab'; draw(); } rvReq(); if (drag && drag.sc || h) return; }
    if (!drag) { const th = rvTabHit(mx, my), jh = !th && rvJointHit(mx, my), h = !th && !jh && RV.tool ? rvGizmoHit(mx, my) : null, k = th ? 'tab' + th.k : jh ? 'jz' : h ? h.k : null; if (k !== RV.hover) { RV.hover = k; rvReq(); } c.style.cursor = th ? 'move' : jh ? 'ns-resize' : h || rvPickShape(mx, my) ? 'pointer' : 'grab'; return; }
    if (drag.tab) { drag.moved = true; rvTabMove(drag.tab.it, drag.tab.k, mx, my, drag.tab.z); return; }
    if (drag.jz) { drag.moved = true; rvJointDrag(drag, mx, my, e.ctrlKey || e.metaKey); return; }
    if (drag.gz) { drag.moved = true; rvGizmoDrag(drag, mx, my, e.ctrlKey || e.metaKey, e.shiftKey); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (drag.pan) { const k = RV.dist / c.clientHeight * 0.75, cy = Math.cos(RV.yaw), sy_ = Math.sin(RV.yaw), sp = Math.sin(RV.pitch), right = [-sy_, cy, 0], up = [-cy * sp, -sy_ * sp, Math.cos(RV.pitch)]; for (let i = 0; i < 3; i++) RV.tgt[i] += (-dx * right[i] + dy * up[i]) * k; }
    else if (drag.rot) camOrbit(RV, -dx * 0.008 * drag.sg, dy * 0.008, drag.P);
    else return;
    rvReq(); });
  const end = e => { if (drag && drag.sc) { drag = null; scUp(); return; }
    if (drag && drag.tab) { if (drag.moved) relAfterXf(drag.tab.it, true); drag = null; return; }
    if (drag && drag.jz) { const it = drag.it; if (drag.moved) { rvReraster(it, true); relAfterXf(it, true); } drag = null; return; }
    if (drag && drag.gz) { if (drag.moved) rvGizmoEnd(drag); drag = null; return; }
    if (drag && e && e.button === 2 && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) { const d0 = drag; drag = null; c.style.cursor = 'grab'; cm3D(e, d0.mx, d0.my); return; }
    if (drag && e && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4 && drag.btn === 0) { const sh = rvPickShape(drag.mx, drag.my); if (sh) rvSelectShape(sh, e.shiftKey, drag.mx, drag.my); else { CTX3 = null; const id = rvPick(drag.mx, drag.my); if (id && !$('#tpWin').hidden) { tpRelPick(id); drag = null; return; } if (!id && S.sel.size && !e.shiftKey) { S.sel.clear(); renderSel(); dRefresh(); } if (id !== (S.relSel || null)) { if (id) selectRel(id); else { S.relSel = null; relPanel(); } } RELBAR = null; if (id) relBarShow('rv3', drag.mx, drag.my); draw(); rvSync(); rvReq(); } }
    drag = null; c.style.cursor = 'grab'; };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', () => { drag = null; });
  c.addEventListener('wheel', e => { e.preventDefault(); RV.touched = true; wheel3d(RV, e, c, 5, 1e5); rvReq(); }, { passive: false }); gesturePinch(c, k => { RV.touched = true; RV.dist = Math.max(5, Math.min(1e5, RV.dist / k)); rvReq(); });
  c.addEventListener('dblclick', e => { const r = c.getBoundingClientRect(); if (rvTabDbl(e.clientX - r.left, e.clientY - r.top)) return; rvFit(true); });
  touch3d(c, RV, () => { RV.touched = true; rvReq(); }, () => rvFit(true), 5, 1e5);
  const cv = $('#rvcube'), pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointermove', e => { const h = v3CubeHit(...pos(e), RV), k = h ? h.k : null; if (k !== RV.cubeHover) { RV.cubeHover = k; v3Cube(cv, RV); } });
  cv.addEventListener('pointerleave', () => { RV.cubeHover = null; v3Cube(cv, RV); });
  cv.addEventListener('pointerdown', e => { e.stopPropagation(); const h = v3CubeHit(...pos(e), RV); if (h) v3AnimTo(h.yaw, h.pitch, RV, rvReq); });
  cv.addEventListener('dblclick', e => e.stopPropagation());
  new ResizeObserver(() => { if (!RV.touched && RV.fitted) rvFit(true); rvReq(); }).observe($('#rv3')); // tant qu'on n'a pas touché à la vue, elle reste cadrée quand la fenêtre change
  rvSave(); return true;
}
function rvFit(all) {
  const st = S.stock; let x0 = 0, y0 = 0, x1 = st.w, y1 = st.h;
  if (!all) { const sel = relCur(), its = sel ? [sel] : S.relief.items.filter(i => i.visible && relGrid[i.id]); if (its.length) { x0 = y0 = Infinity; x1 = y1 = -Infinity; for (const it of its) for (const q of imgFrame(it).corners) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } } }
  RV.tgt = [(x0 + x1) / 2, (y0 + y1) / 2, -st.t / 2]; RV.yaw = -Math.PI / 2 + 0.35; RV.pitch = 0.75; RV.touched = false;
  // recul calculé sur la boîte projetée et les proportions réelles de la vue (projection orthogonale) : tout le brut est visible, même vue étroite
  const c = $('#rvc'), asp = c && c.clientWidth > 10 && c.clientHeight > 10 ? c.clientWidth / c.clientHeight : 1.5, cy = Math.cos(RV.yaw), sy_ = Math.sin(RV.yaw), sp = Math.sin(RV.pitch), cp = Math.cos(RV.pitch), R3 = [-sy_, cy, 0], U3 = [-cy * sp, -sy_ * sp, cp];
  let ex = 0, ey = 0; for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [0, -st.t]) { const d = [x - RV.tgt[0], y - RV.tgt[1], z - RV.tgt[2]]; ex = Math.max(ex, Math.abs(d[0] * R3[0] + d[1] * R3[1])); ey = Math.max(ey, Math.abs(d[0] * U3[0] + d[1] * U3[1] + d[2] * U3[2])); }
  RV.dist = Math.max(10, Math.max(ey, ex / asp) * 1.06 / Math.tan(0.35)); rvReq();
}
function rvBuf(attrs, data, idx) { const gl = RV.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const stride = attrs.reduce((a, x) => a + x[1], 0) * 4; let off = 0; for (const [prog, n, name] of attrs) { const l = gl.getAttribLocation(prog, name); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride, off); } off += n * 4; }
  if (idx) { const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); } gl.bindVertexArray(null); return vao; }
// reconstruit le maillage quand le relief ou le brut change, et les traits quand le dessin change
function rvSync() {
  if (!VIEWS.d3 || !RV.gl) return; const st = S.stock; relSyncLinks();
  const dr = RELDRAG, sig = JSON.stringify([st.w, st.h, st.t, JSON.stringify(wrapInfo()), rvRotOn(), S.relief.items.map(i => [i.id, dr && i.id === dr.id ? dr.x0 : i.x, dr && i.id === dr.id ? dr.y0 : i.y, i.w, i.h, i.rot, i.fx, i.fy, i.zH, dr && i.id === dr.id ? dr.t0 : i.top, i.rx, i.ry, i.mode, i.visible, i.smooth, i.invert, i.cut, ...(i.im ? [i.im] : []), i.base, relGid(relGrid[i.id]), relGrid[i.id] && relGrid[i.id].nx, relClipSig(i), relFace(i), i.mode]), S.ui.faceView || 'all']);
  if (sig !== RV.sig) { const now = performance.now(), wait = Math.max(60, RV.cost || 0) - (now - (RV.lastEnd || 0)); if (RV.sig && wait > 0) { clearTimeout(RV.thT); RV.thT = setTimeout(() => { rvSync(); rvReq(); }, wait + 5); } else { RV.sig = sig; rvBuildMesh(); RV.lastEnd = performance.now(); RV.cost = RV.lastEnd - now; rvReq(); } } /* pendant une manipulation : maillage refait au plus une fois par intervalle */
  if (dr && !RV.dm) { const b = dr.q ? [80000, 150000, 250000][relLevel()] : 30000; RV.dm = { a: relOnly(i => i.id !== dr.id, () => rvMakeMesh(b)), b: relOnly(i => i.id === dr.id, () => rvMakeMesh(b)) }; rvReq(); } /* déplacement : deux maillages, l'élément déplacé est décalé à l'affichage */
  if (!RV.fitted && $('#rvc').clientWidth > 10) { rvFit(true); RV.fitted = true; }
  const lsig = JSON.stringify(S.layers.map(l => l.v3 ? [l.id, l.v3.z, l.v3.e, l.color] : 0)) + '|' + JSON.stringify(wrapInfo()) + '|' + ((st.rotary || {}).z0 || '') + '|' + (typeof snapVer !== 'undefined' ? snapVer : 0) + '|' + st.w + '|' + st.h + '|' + st.t + '|' + st.originXY + '|' + S.shapes.length + '|' + [...S.sel].join(',') + '|' + S.tps.map(t => t.id + (t.visible ? 1 : 0) + (t.moves ? t.moves.length : 0) + (t.face || 1) + ':' + objId(t.moves) + ':' + objId(t.dmoves)).join(',') + '|' + (typeof cncFace === 'function' ? cncFace() : 0) + '|' + JSON.stringify(RV.idxSel || null); /* parcours recalculé avec le même nombre de mouvements : vu aussi ; 1.783 : face indexée choisie */
  /* traits de la vue 3D : si leur construction est longue (gros dessin), on attend 0,25 s après la dernière modification */
  if (lsig !== RV.lsig) { if (RV.lsig && (RV.lnCost || 0) > 40 && !RV.lnGo) { clearTimeout(RV.lnT); RV.lnT = setTimeout(() => { RV.lnT = 0; RV.lnGo = true; try { rvSync(); } finally { RV.lnGo = false; } }, 250); } else { RV.lsig = lsig; const t0 = performance.now(); rvBuildLines(); RV.lnCost = performance.now() - t0; rvReq(); } }
}
function rvBuildMesh() {
  const gl = RV.gl; if (RV.mesh) gl.deleteVertexArray(RV.mesh.vao); RV.mesh = null; RV.depth = 0; clearTimeout(RV.fineT);
  if (!S.relief.items.some(i => i.visible && relGrid[i.id])) return;
  // grille d'affichage limitée à l'emprise des reliefs, assez fine pour un rendu lisse ; plus grossière pendant une manipulation, puis affinée à l'arrêt
  const now = performance.now(), rapid = now - (RV.lastBuild || 0) < 300; RV.lastBuild = now; if (rapid) RV.fineT = setTimeout(() => { RV.lastBuild = 0; rvBuildMesh(); rvReq(); }, 320);
  const rot = rvRotOn(), m = rot ? relOnly(i => !rvRotIt(i), () => rvMakeMesh(rapid ? 150000 : [200000, 700000, 1600000][relLevel()])) : rvMakeMesh(rapid ? 150000 : [200000, 700000, 1600000][relLevel()]); RV.hf = m ? m.R : null; if (m) { RV.mesh = m; RV.depth = m.depth; m.R = null; }
  if (RV.mesh3) { gl.deleteVertexArray(RV.mesh3.vao); RV.mesh3 = null; } if (rot) RV.mesh3 = rvRotMesh();
}
/* 1.725 : projet rotatif : un modèle 3D usiné « autour de l'axe » est montré tel qu'il sera usiné, centré sur l'axe du cylindre (même mise en place que le parcours),
   et non plus comme un relief vu de dessus enroulé sur le cylindre (forme étrange, hors de l'axe) */
const rvRotIt = i => i.visible && i.kind === 'stl' && relMesh[i.id];
function rvRotOn() { if (!wrapInfo() || !S.relief.items.some(rvRotIt)) return false; const R = S.tps.filter(t => t.type === 'relief'); return !R.length || R.some(t => t.p && t.p.rlAround); }
function rvRotMesh() { const st = S.stock, W = wrapInfo(), alongX = !W.ax, out = [], idx = []; let nv = 0;
  const be = -W.c / W.R, cb = Math.cos(be), sb = Math.sin(be);
  for (const it of S.relief.items.filter(rvRotIt)) { const T = relMesh[it.id], f0 = STL_OR[it.orient || 'z'] || STL_OR.z, ax = (+it.rx || 0) * Math.PI / 180, ay = (+it.ry || 0) * Math.PI / 180, cxr = Math.cos(ax), sxr = Math.sin(ax), cyr = Math.cos(ay), syr = Math.sin(ay), n = T.length / 9;
    const V = new Float32Array(T.length), b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = 0; k < n * 3; k++) { let [x, y, z] = f0(T[k * 3], T[k * 3 + 1], T[k * 3 + 2]); [y, z] = [y * cxr - z * sxr, y * sxr + z * cxr]; [x, z] = [x * cyr + z * syr, -x * syr + z * cyr]; V[k * 3] = x; V[k * 3 + 1] = y; V[k * 3 + 2] = z; for (let a = 0; a < 3; a++) { const v = V[k * 3 + a]; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; } }
    const ia = alongX ? 0 : 1, ip = alongX ? 1 : 0, sc = (alongX ? it.w : it.h) / Math.max(1e-9, b[ia + 3] - b[ia]), ca = (b[ia] + b[ia + 3]) / 2, cp = (b[ip] + b[ip + 3]) / 2, cq = (b[2] + b[5]) / 2, uc = alongX ? it.x : it.y; /* comme buildRot3d (toolpaths.js) */
    const WP = new Float32Array(n * 9); for (let k = 0; k < n * 3; k++) { const u = uc + (V[k * 3 + ia] - ca) * sc, p = (V[k * 3 + ip] - cp) * sc, q = (V[k * 3 + 2] - cq) * sc, p2 = p * cb + q * sb, q2 = q * cb - p * sb;
      if (alongX) { WP[k * 3] = u; WP[k * 3 + 1] = W.c + p2; } else { WP[k * 3] = W.c + p2; WP[k * 3 + 1] = u; } WP[k * 3 + 2] = q2 - W.R; }
    for (let t = 0; t < n; t++) { const o = t * 9, ux = WP[o + 3] - WP[o], uy = WP[o + 4] - WP[o + 1], uz = WP[o + 5] - WP[o + 2], vx = WP[o + 6] - WP[o], vy = WP[o + 7] - WP[o + 1], vz = WP[o + 8] - WP[o + 2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (let v = 0; v < 3; v++) out.push(WP[o + v * 3], WP[o + v * 3 + 1], WP[o + v * 3 + 2], nx, ny, nz); idx.push(nv, nv + 1, nv + 2); nv += 3; } }
  if (!nv) return null; const all = new Float32Array(out), ix = new Uint32Array(idx);
  return { vao: rvBuf([[RV.prog, 3, 'aP'], [RV.prog, 3, 'aN']], all, ix), n: ix.length }; }
function rvMakeMesh(budget) { // reliefs des deux faces : ceux de la face 2 sont posés sous le brut (Z retourné), vus du dessus par transparence
  const fv = S.ui.faceView === '1' || S.ui.faceView === '2' ? +S.ui.faceView : 0, t = S.stock.t, parts = [];
  const has = f => S.relief.items.some(i => i.visible && relGrid[i.id] && relFace(i) === f), both = !fv && has(1) && has(2);
  let under = null; if (both) { const R2 = relWith(2, false, () => reliefCompose((w, h) => Math.max(0.05, Math.sqrt(w * h / budget)), true, null, true, true));
    under = (x, y) => { const fx = (x - R2.ox) / R2.cx, fy = (y - R2.oy) / R2.cy, i = Math.floor(fx), j = Math.floor(fy), W = R2.nx, z = q => -t - Math.max(-t, R2.H[q]); if (i < 0 || j < 0 || i >= W || j >= R2.ny) return null; const q = j * W + i;
      if (i + 1 < W && j + 1 < R2.ny && R2.M[q] && R2.M[q + 1] && R2.M[q + W] && R2.M[q + W + 1]) { const u = fx - i, v = fy - j; return (z(q) * (1 - u) + z(q + 1) * u) * (1 - v) + (z(q + W) * (1 - u) + z(q + W + 1) * u) * v; } /* bilinéaire : pas de moiré */
      const r = Math.round(fy) * W + Math.round(fx); return R2.M[r] ? z(r) : R2.M[q] ? z(q) : null; }; }
  let keep2 = null; if (both) { const R1 = relWith(1, false, () => reliefCompose((w, h) => Math.max(0.05, Math.sqrt(w * h / budget)), true, null, true, true)); keep2 = (x, y) => { const i = Math.round((x - R1.ox) / R1.cx), j = Math.round((y - R1.oy) / R1.cy); return !(i >= 0 && j >= 0 && i < R1.nx && j < R1.ny && R1.M[j * R1.nx + i]); }; }
  for (const f of [1, 2]) { if (fv && fv !== f) continue; if (!has(f)) continue; /* les deux faces : sous un relief du dessus, le creux de la face 2 devient le dessous de la pièce ; ailleurs, la face 2 est dessinée seule */ const d = relWith(f, false, () => rvMeshOne(budget, f === 1 ? under : null, f === 2 ? keep2 : null)); if (!d) continue;
    if (f === 2) { const a = d.all, x = d.idx; for (let k = 0; k < a.length; k += 6) { a[k + 2] = -t - a[k + 2]; a[k + 5] = -a[k + 5]; } for (let k = 0; k < x.length; k += 3) { const u = x[k + 1]; x[k + 1] = x[k + 2]; x[k + 2] = u; } }
    parts.push(d); }
  if (!parts.length) return null;
  let all = parts[0].all, idx = parts[0].idx;
  if (parts.length > 1) { const [A, B] = parts, nA = A.all.length / 6; all = new Float32Array(A.all.length + B.all.length); all.set(A.all, 0); all.set(B.all, A.all.length); idx = new Uint32Array(A.idx.length + B.idx.length); idx.set(A.idx, 0); for (let k = 0; k < B.idx.length; k++) idx[A.idx.length + k] = B.idx[k] + nA; }
  return { vao: rvBuf([[RV.prog, 3, 'aP'], [RV.prog, 3, 'aN']], all, idx), n: idx.length, depth: Math.max(...parts.map(d => d.depth)), R: parts[0].R };
}
function rvMeshOne(budget, under, keep) { // keep(x, y) : seulement ces endroits (face 2 hors de la face 1) // under(x, y) : dessous de la matière laissé par la face 2 (coque), sinon la base du relief
  const gl = RV.gl; if (!S.relief.items.some(i => i.visible && relGrid[i.id])) return null;
  const st = S.stock, R = reliefCompose((w, h) => Math.max(0.02, Math.sqrt(w * h / budget)), true, null, true, true), { nx, ny, cx, cy, H, M, ox, oy } = R, N = nx * ny, vb = new Float32Array(N * 6);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, z = Math.max(-st.t, H[q]), ir = i + 1 < nx && M[q + 1] ? i + 1 : i, il = i > 0 && M[q - 1] ? i - 1 : i, ju = j + 1 < ny && M[q + nx] ? j + 1 : j, jd = j > 0 && M[q - nx] ? j - 1 : j, hx = ir > il ? (H[j * nx + ir] - H[j * nx + il]) / ((ir - il) * cx) : 0, hy = ju > jd ? (H[ju * nx + i] - H[jd * nx + i]) / ((ju - jd) * cy) : 0, n = v3n([-hx, -hy, 1]); /* au bord : différence d'un seul côté (pas de liseré sombre en dents de scie) */ vb.set([ox + i * cx, oy + j * cy, z, n[0], n[1], n[2]], q * 6); }
  if (keep) for (let q = 0; q < N; q++) if (M[q] && !keep(ox + (q % nx) * cx, oy + Math.floor(q / nx) * cy)) M[q] = 0;
  const CW = nx - 1, CH = ny - 1, has = new Uint8Array(CW * CH); let nt = 0;
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) { const a = j * nx + i, k = M[a] + M[a + 1] + M[a + nx + 1] + M[a + nx]; if (k >= 3) { has[j * CW + i] = k; nt += k === 4 ? 2 : 1; } } // 3 coins : un triangle (bord en diagonale au lieu d'escaliers)
  if (!nt) return null;
  const ix = new Uint32Array(nt * 6), zb = Math.max(-st.t, R.base), ex = []; let p = 0;
  const T = (u, v, w) => { ix[p++] = u; ix[p++] = v; ix[p++] = w; ix[p++] = N + u; ix[p++] = N + w; ix[p++] = N + v; }; // dessus et dessous (dessous à la base du relief)
  const bot = new Float32Array(N * 6); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) bot.set([ox + i * cx, oy + j * cy, zb, 0, 0, -1], (j * nx + i) * 6);
  const BZ = new Float32Array(N).fill(zb); if (R.BT && !under && !S.relief.items.some(i => i.visible && (i.twin || relTwo(i)))) for /* 1.660 : pas pour une pièce en deux faces (son dessous est l'autre face : pointes et plaques parasites en 1.653) */ (let q = 0; q < N; q++) { const b = R.BT[q]; if (b < Infinity && M[q]) { BZ[q] = Math.min(Math.max(-st.t, b), Math.max(-st.t, H[q])); bot[q * 6 + 2] = BZ[q]; } } /* chaque relief descend jusqu'à son propre bas, pas jusqu'au bas du plus épais */ if (under) { for (let q = 0; q < N; q++) { if (!M[q]) continue; const u = under(ox + (q % nx) * cx, oy + Math.floor(q / nx) * cy); if (u !== null) BZ[q] = Math.min(Math.max(-st.t, H[q]), u); /* le dessous suit la face 2, même plus bas que la base du relief du dessus (sphère : deux dômes) */ bot[q * 6 + 2] = BZ[q]; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!M[q]) continue; const i0 = i > 0 && M[q - 1] ? i - 1 : i, i1 = i + 1 < nx && M[q + 1] ? i + 1 : i, j0 = j > 0 && M[q - nx] ? j - 1 : j, j1 = j + 1 < ny && M[q + nx] ? j + 1 : j, gx = i1 > i0 ? (BZ[j * nx + i1] - BZ[j * nx + i0]) / ((i1 - i0) * cx) : 0, gy = j1 > j0 ? (BZ[j1 * nx + i] - BZ[j0 * nx + i]) / ((j1 - j0) * cy) : 0, n = v3n([gx, gy, -1]); bot[q * 6 + 3] = n[0]; bot[q * 6 + 4] = n[1]; bot[q * 6 + 5] = n[2]; } }
  const wix = []; let nv = 0, base = N * 2;
  const WL = [], NA = new Map(), acc = (v, x, y) => { const o = NA.get(v); if (o) { o[0] += x; o[1] += y; } else NA.set(v, [x, y]); };
  const wall = (a, b) => { const dx = ((b % nx) - (a % nx)) * cx, dy = (Math.floor(b / nx) - Math.floor(a / nx)) * cy, l = Math.hypot(dx, dy) || 1, x = dy / l, y = -dx / l; WL.push(a, b); acc(a, x, y); acc(b, x, y); }; // parois : normales moyennées aux sommets (rendu lisse, sans facettes)
  const hasC = (i, j) => i >= 0 && j >= 0 && i < CW && j < CH && has[j * CW + i];
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) { const k = has[j * CW + i]; if (!k) continue; const a = j * nx + i, b = a + 1, c = a + nx + 1, d = a + nx;
    if (k === 4) { T(a, b, c); T(a, c, d); }
    else if (!M[d]) { T(a, b, c); wall(c, a); } else if (!M[c]) { T(a, b, d); wall(b, d); } else if (!M[b]) { T(a, c, d); wall(a, c); } else { T(b, c, d); wall(d, b); }
    if (M[a] && M[b] && !hasC(i, j - 1)) wall(a, b); if (M[b] && M[c] && !hasC(i + 1, j)) wall(b, c); if (M[c] && M[d] && !hasC(i, j + 1)) wall(c, d); if (M[d] && M[a] && !hasC(i - 1, j)) wall(d, a); }
  // normale de paroi : opposée au gradient du masque flouté (flou gaussien approché par 3 flous de boîte, rayon ≈ 0,3 mm) ; lisse le long des bords en escalier, sans stries
  const BL = WL.length ? (() => { const r = Math.max(1, Math.min(24, Math.round(0.4 / Math.min(cx, cy)))), N2 = nx * ny, A = new Float32Array(N2), T = new Float32Array(Math.max(nx, ny)); for (let q = 0; q < N2; q++) A[q] = M[q];
    const pass = (n, cnt, idx) => { for (let l = 0; l < cnt; l++) { for (let it = 0; it < 3; it++) { let s = 0; for (let k = 0; k <= r && k < n; k++) s += A[idx(l, k)]; for (let k = 0; k < n; k++) { T[k] = s / (2 * r + 1); const ad = k + r + 1, rm = k - r; if (ad < n) s += A[idx(l, ad)]; if (rm >= 0) s -= A[idx(l, rm)]; } for (let k = 0; k < n; k++) A[idx(l, k)] = T[k]; } } };
    pass(nx, ny, (j, i) => j * nx + i); pass(ny, nx, (i, j) => j * nx + i); return A; })() : null, NC = new Map();
  const nrm = v => { const o0 = NC.get(v); if (o0) return o0; const vi = v % nx, vj = Math.floor(v / nx), at = (i, j) => BL[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
    const gx = (at(vi + 1, vj) - at(vi - 1, vj)) / cx, gy = (at(vi, vj + 1) - at(vi, vj - 1)) / cy; let l = Math.hypot(gx, gy), out;
    if (l < 1e-9) { const o = NA.get(v); l = Math.hypot(o[0], o[1]) || 1; out = [o[0] / l, o[1] / l, 0, 0]; } else { const c0 = Math.min(cx, cy), d = Math.max(-c0, Math.min(c0, (at(vi, vj) - 0.5) / l)); out = [-gx / l, -gy / l, 0, d]; } NC.set(v, out); return out; };
  const XY = v => { const n = nrm(v); return [ox + (v % nx) * cx + n[0] * n[3], oy + Math.floor(v / nx) * cy + n[1] * n[3]]; }; /* bord recalé sur le contour lissé : plus d'escalier */
  for (let w = 0; w < WL.length; w += 2) { const a = WL[w], b = WL[w + 1], za = Math.max(-st.t, H[a]), zq = Math.max(-st.t, H[b]), A = XY(a), B = XY(b), na = nrm(a).slice(0, 3), nb = nrm(b).slice(0, 3), k = base + nv; ex.push(A[0], A[1], za, ...na, B[0], B[1], zq, ...nb, B[0], B[1], BZ[b], ...nb, A[0], A[1], BZ[a], ...na); nv += 4; wix.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  for (const v of NC.keys()) { const p = XY(v); vb[v * 6] = bot[v * 6] = p[0]; vb[v * 6 + 1] = bot[v * 6 + 1] = p[1]; } /* sommets du dessus et du dessous suivent le bord recalé */
  const all = new Float32Array(N * 12 + ex.length); all.set(vb, 0); all.set(bot, N * 6); all.set(ex, N * 12);
  const idx = new Uint32Array(ix.length + wix.length); idx.set(ix, 0); idx.set(wix, ix.length);
  return { all, idx, depth: -R.min, R };
}
function rvBuildLines() {
  const gl = RV.gl, st = S.stock;
  /* traits des parcours : refaits seulement si un parcours, sa visibilité, le brut, l'enroulement ou les couleurs changent (pas à chaque retouche du dessin) */
  const tsig = S.tps.map(tp => [tp.id, tp.visible ? 1 : 0, tp.err ? 1 : 0, tp.face || 1, tp.type, objId(tp.moves), objId(tp.dmoves)].join(':')).join(',') + '|' + JSON.stringify(RV.idxSel || null) + '|' + (typeof cncFace === 'function' ? cncFace() : 0) + '|' + st.t + '|' + JSON.stringify(wrapInfo()) + '|' + ['--muted', '--pf', '--pk', '--vc', '--dr', '--th', '--rl'].map(tok).join(',') + '|' + objId(gl), keepTp = RV.lTp !== undefined && RV.tsig === tsig;
  for (const k of ['lStock', 'lAxes', 'lDraw', 'lTp', 'lTpF']) if (RV[k] && !((k === 'lTp' || k === 'lTpF') && keepTp)) gl.deleteVertexArray(RV[k].vao);
  const mk = (segs0) => { const segs = wrapSegs(segs0, 6); const d = new Float32Array(segs.length * 6); segs.forEach((v, k) => d.set(v, k * 6)); return segs.length ? { vao: rvBuf([[RV.lprog, 3, 'aP'], [RV.lprog, 3, 'aC']], d), n: segs.length } : null; };
  const g = hex3(tok('--muted')), P = [[0, 0], [st.w, 0], [st.w, st.h], [0, st.h]], S2 = [];
  for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4]; for (const z of [0, -st.t]) S2.push([a[0], a[1], z, ...g], [b[0], b[1], z, ...g]); S2.push([a[0], a[1], 0, ...g], [a[0], a[1], -st.t, ...g]); }
  RV.lStock = mk(S2);
  const RT = st.rotary || {}, [ox, oy] = originOf(st), oz = RT.on ? (RT.z0 === 'axis' ? -st.t / 2 : 0) : st.originZ === 'bottom' ? -st.t : 0, L = Math.max(st.w, st.h) * 0.12, A2 = [];
  const O3 = wrapInfo() ? wrapPt([ox, oy, oz]) : [ox, oy, oz]; // vue enroulée : le repère est placé dans l'espace réel (sur l'axe du cylindre si le zéro Z y est)
  for (const [d, c] of [[[1, 0, 0], [0.9, 0.28, 0.3]], [[0, 1, 0], [0.19, 0.64, 0.42]], [[0, 0, 1], [0.24, 0.48, 0.98]]]) A2.push([...O3, ...c], [O3[0] + d[0] * L, O3[1] + d[1] * L, O3[2] + d[2] * L, ...c]);
  { const d = new Float32Array(A2.length * 6); A2.forEach((v, k) => d.set(v, k * 6)); RV.lAxes = { vao: rvBuf([[RV.lprog, 3, 'aP'], [RV.lprog, 3, 'aC']], d), n: A2.length, flat: true }; }
  const dc0 = hex3(tok('--draw')), ac = hex3(tok('--accent')), D2 = []; for (const sh of S.shapes) { if (typeof shown === 'function' && !shown(sh)) continue; const a = sh.pts || [], on = S.sel.has(sh.id), L3 = !wrapInfo() && S.layers.find(l => l.id === sh.layer && l.v3);
    if (L3) { const z1 = +L3.v3.z || 0, e = +L3.v3.e > 0 ? +L3.v3.e : +st.t || 0, c = on ? ac : hex3(L3.color || tok('--draw')), seg = z => { for (let k = 0; k + 1 < a.length; k++) D2.push([a[k][0], a[k][1], z, ...c], [a[k + 1][0], a[k + 1][1], z, ...c]); if (sh.closed && a.length > 2) D2.push([a[a.length - 1][0], a[a.length - 1][1], z, ...c], [a[0][0], a[0][1], z, ...c]); };
      seg(z1); if (sh.closed && e > 0) { seg(z1 - e); for (const nd of sh.nodes || []) D2.push([nd.x, nd.y, z1, ...c], [nd.x, nd.y, z1 - e, ...c]); } continue; } /* 1.720 (issue 113) : calque placé dans la vue 3D éclatée : pièce en fil de fer (dessus, dessous, arêtes aux nœuds), couleur du calque */
    const dc = on ? ac : dc0, z = (on ? 0.06 : 0.02) * (faceOf(sh) === 2 ? -1 : 1) - (faceOf(sh) === 2 ? st.t : 0); for (let k = 0; k + 1 < a.length; k++) D2.push([a[k][0], a[k][1], z, ...dc], [a[k + 1][0], a[k + 1][1], z, ...dc]); if (sh.closed && a.length > 2) D2.push([a[a.length - 1][0], a[a.length - 1][1], z, ...dc], [a[0][0], a[0][1], z, ...dc]); }
  RV.lDraw = mk(D2);
  // parcours d'outils visibles : passes en couleur du type, déplacements rapides en gris
  if (keepTp) return; RV.tsig = tsig;
  const col = { profile: hex3(tok('--pf')), pocket: hex3(tok('--pk')), vcarve: hex3(tok('--vc')), drill: hex3(tok('--dr')), thread: hex3(tok('--th')), chamfer: hex3(tok('--ch')), moulding: hex3(tok('--ml')), flute: hex3(tok('--fl')), relief: hex3(tok('--rl')) }, rg = g.map(v => v * 0.8), ce = hex3(tok('--warn')), T2 = [], TF = []; /* 1.785 : faces indexées : traits en droites dans l'espace réel (A bloqué : la fraise va en ligne droite), pas enroulés */
  for (const tp of S.tps) { if (!tp.visible || tp.err) continue; const cf = (typeof cncFace === 'function' ? cncFace() : 0); if (cf && (tp.face === 2 ? 2 : 1) !== cf) continue; const f2 = tp.face === 2 && !cf, mv = (f2 || (st.rotary || {}).on) && tp.dmoves ? tp.dmoves : tp.moves; if (!mv) continue; const c = col[tp.type] || [0.3, 0.5, 1]; let pr = null; const fc = rvIdxCol(tp, mv);
    const flat = !!idxFaces(tp), dst = flat ? TF : T2; mv.forEach((m, i) => { if (typeof m.x !== 'number' || (m.g !== 0 && m.g !== 1)) return; let q = [m.x, m.y, f2 ? -st.t - m.z : m.z]; if (flat) q = wrapPt(q); if (pr) { const o = fc && fc(i), cc = o || (m.g === 0 ? rg : m.e ? ce : c); dst.push([...pr, ...cc], [...q, ...cc]); } pr = q; }); }
  RV.lTp = mk(T2); { const d = new Float32Array(TF.length * 6); TF.forEach((v, k) => d.set(v, k * 6)); RV.lTpF = TF.length ? { vao: rvBuf([[RV.lprog, 3, 'aP'], [RV.lprog, 3, 'aC']], d), n: TF.length, flat: true } : null; }
}
function rvReq() { if (!RV.raf && VIEWS.d3) RV.raf = requestAnimationFrame(rvRender); }
// parcours mis en avant (survolé dans la liste, ou en cours d'édition) : affiché même si « Parcours » est décoché
/* 1.783 : faces indexées, inspection face par face : faces d'un parcours (angle, passes, Z mini, rapides), couleur par face dans la vue 3D, vue dans l'axe de la fraise */
function idxFaces(tp) { if (!tp || tp.type !== 'relief' || !tp.p || !tp.p.rlIdx || !tp.moves || !tp.dmoves || !(S.stock.rotary || {}).on) return null; const Rs = (+S.stock.t || 0) / 2; if (!(Rs > 0)) return null;
  const F = []; let cur = null, pr = null, inCut = false; const W0 = (S.stock.rotary || {}).axis === 'y', o = (typeof originOf === 'function' ? originOf(S.stock) : [0, 0])[W0 ? 0 : 1]; /* A comme dans le G-code */
  for (const m of tp.moves) { if (typeof m.x !== 'number' || m.a == null) continue; if (!cur || Math.abs(m.a - cur.a) > 1e-6) { cur = { a: m.a, deg: +((m.a - o) / (2 * Rs * Math.PI) * 360).toFixed(3) + 0, cuts: 0, zmin: Infinity, rap: 0 }; F.push(cur); pr = null; inCut = false; }
    if (m.g === 1) { if (!inCut) cur.cuts++; inCut = true; if (m.z < cur.zmin) cur.zmin = m.z; } else inCut = false; if (pr && m.g === 0) cur.rap += Math.hypot(m.x - pr.x, m.y - pr.y, m.z - pr.z); pr = m; }
  return F.length > 1 ? F : null; }
function rvIdxCol(tp, mv) { const F = idxFaces(tp); if (!F || !mv) return null; const sel = RV.idxSel && RV.idxSel.tp === tp.id ? RV.idxSel.k : -1, faint = hex3(tok('--muted')).map(v => v * 0.45), orange = hex3(tok('--pf'));
  const af = []; let la = null; for (const m of mv) { if (m.af != null) la = m.af; af.push(la); } const key = []; const seen = []; for (const a of af) { let k = a == null ? -1 : seen.findIndex(b => Math.abs(b - a) < 1e-6); if (a != null && k < 0) { seen.push(a); k = seen.length - 1; } key.push(k); }
  return i => { if (i > 0 && key[i] !== key[i - 1] && key[i - 1] >= 0) return orange; return sel >= 0 && key[i] !== sel ? faint : null; }; }
function rvIdxTp() { const f = rvFocusTp(); if (f && idxFaces(f) && RV.idxOff !== f.id) return f; const a = S.tps.find(t => t.id === S.activeTp && !t.err); return a && a.visible && RV.idxOff !== a.id && idxFaces(a) ? a : null; } /* 1.787 : panneau fermé (×) jusqu'à ce que le parcours soit de nouveau choisi */
function rvIdxUi() { const box = $('#rvIdx'); if (!box) return; const tp = rvIdxTp(), F = tp && idxFaces(tp); if (!F) { if (!box.hidden) { box.hidden = true; box.innerHTML = ''; RV.idxKey = ''; } if (RV.idxSel) { RV.idxSel = null; RV.tsig = ''; RV.fsig = ''; } return; }
  if (RV.idxSel && RV.idxSel.tp !== tp.id) RV.idxSel = null; const k = RV.idxSel ? RV.idxSel.k : -1, key = tp.id + '|' + F.length + '|' + k + '|' + LANG; if (key === RV.idxKey && !box.hidden) return; RV.idxKey = key; box.hidden = false;
  const f = k >= 0 ? F[k] : null, u = S.stock.units === 'in', L = v => u ? fr(v / 25.4, 3) + ' in' : fr(v, 2) + ' mm';
  box.innerHTML = '<div class="rvidxh"><span>' + escHtml(trf('Faces indexées · « {n} »', { n: tp.name || '' })) + '</span><button type="button" class="iconbtn" data-x="1" aria-label="' + escHtml(tr('Fermer')) + '" title="' + escHtml(tr('Fermer (le panneau revient quand ce parcours est de nouveau choisi)')) + '">×</button></div><div class="rvidxb"><button type="button" data-k="-1" aria-pressed="' + (k < 0) + '">' + escHtml(tr('Toutes')) + '</button>' + F.map((x, i) => '<button type="button" data-k="' + i + '" aria-pressed="' + (k === i) + '" title="' + escHtml(trf('Face {i} : A = {a}°', { i: i + 1, a: fr(x.deg, 1) })) + '">' + (i + 1) + ' · ' + fr(x.deg, 0) + '°</button>').join('') + '<button type="button" data-v="1"' + (f ? '' : ' disabled') + ' title="' + escHtml(tr('Regarder la pièce dans l’axe de la fraise pour cette face, comme la machine la verra')) + '">' + escHtml(tr('Vue de la face')) + '</button></div>'
    + '<div class="rvidxs">' + escHtml(f ? trf('Face {i} (A = {a}°) : {c} passes · Z mini {z} · rapides {r}', { i: k + 1, a: fr(f.deg, 1), c: f.cuts, z: L(f.zmin), r: L(f.rap) }) : trf('{n} faces · changement de face (rotation de A) en orange', { n: F.length })) + '</div>'; }
function rvIdxView(tp, k) { const F = idxFaces(tp), W = wrapInfo(); if (!F || !F[k] || !W) return; const st = S.stock, alongX = !W.ax, Lc = alongX ? st.h : st.w, Rs = W.R, phi = F[k].a / Rs, v = ((phi * Lc / (2 * Math.PI)) % Lc + Lc) % Lc, th = (v - W.c) / W.R;
  const n = alongX ? [0, Math.sin(th), Math.cos(th)] : [Math.sin(th), 0, Math.cos(th)], uMid = alongX ? st.w / 2 : st.h / 2; RV.tgt = alongX ? [uMid, W.c, -W.R] : [W.c, uMid, -W.R];
  RV.pitch = Math.asin(Math.max(-1, Math.min(1, n[2]))); RV.yaw = Math.atan2(n[1], n[0]); if (Math.abs(n[2]) > 0.999) RV.yaw = RV.yaw || -Math.PI / 2; rvReq(); }
document.addEventListener('click', e => { const b = e.target.closest('#rvIdx button'); if (!b) return; const tp = rvIdxTp(); if (!tp) return; if (b.dataset.x) { RV.idxOff = tp.id; RV.idxSel = null; RV.tsig = ''; RV.fsig = ''; RV.idxKey = ''; rvIdxUi(); if (typeof rvSync === 'function') rvSync(); rvReq(); return; } if (b.dataset.v) { if (RV.idxSel) rvIdxView(tp, RV.idxSel.k); return; } const k = +b.dataset.k; RV.idxSel = k >= 0 ? { tp: tp.id, k } : null; RV.tsig = ''; RV.fsig = ''; RV.idxKey = ''; rvIdxUi(); if (typeof rvSync === 'function') rvSync(); rvReq(); });
function rvPickTp(mx, my) { if (!RV.showTp || !RV.mvp) return null; const tol = 7, cf = typeof cncFace === 'function' ? cncFace() : 0; let best = null, bd = tol;
  S.tps.forEach((tp, ti) => { if (!tp.visible || tp.err || !tp.moves) return; if (cf && (tp.face === 2 ? 2 : 1) !== cf) return; const st = S.stock, f2 = tp.face === 2 && !cf, mv = (f2 || (st.rotary || {}).on) && tp.dmoves ? tp.dmoves : tp.moves, k = Math.max(1, Math.floor(mv.length / 6000));
    for (let i = 0; i < mv.length; i += k) { const m = mv[i]; if (typeof m.x !== 'number' || m.g !== 1) continue; const q = rvProj([m.x, m.y, f2 ? -st.t - m.z : m.z]); if (q[2] <= 0) continue; const d = Math.hypot(q[0] - mx, q[1] - my); if (d < bd || (d <= bd + 1e-9 && best && ti > best.ti)) { bd = d; best = { tp, ti }; } } });
  return best ? best.tp : null; }
{ let tH = 0; document.addEventListener('pointermove', e => { const c = $('#rvc'); if (RV.hoverTp && !e.target.closest('#tpList')) { RV.hoverTp = null; RV.fsig = ''; rvReq(); if (typeof draw === 'function') draw(); } if (!c || e.target !== c || e.buttons || e.pointerType === 'touch') return; const now = performance.now(); if (now - tH < 120) return; tH = now; const r = c.getBoundingClientRect(), tp = rvPickTp(e.clientX - r.left, e.clientY - r.top); if (typeof tpListMark === 'function') tpListMark(tp ? tp.id : null); }); document.addEventListener('pointerout', e => { if (e.target && e.target.id === 'rvc' && typeof tpListMark === 'function') tpListMark(null); }); } /* 1.784 : survol d'un trait dans la vue 3D → ligne de la liste */
function rvFocusTp() { const w = $('#tpWin'), id = RV.hoverTp || (w && !w.hidden && S.editTp) || null; return id ? S.tps.find(t => t.id === id && !t.err) || null : null; }
function rvFocusSync() {
  const tp = rvFocusTp(), sig = tp ? tp.id + '|' + (RV.hoverTp === tp.id ? 'h' : '') + '|' + JSON.stringify(RV.idxSel || null) + '|' + (tp.moves ? tp.moves.length : 0) + '|' + (tp.face || 1) + '|' + S.stock.t + '|' + JSON.stringify(wrapInfo()) : '';
  if (sig === RV.fsig) return; RV.fsig = sig; const gl = RV.gl; if (RV.lTpX) { gl.deleteVertexArray(RV.lTpX.vao); RV.lTpX = null; } if (!tp) return;
  const st = S.stock, f2 = tp.face === 2 && !(typeof cncFace === 'function' ? cncFace() : 0), mv = (f2 || (st.rotary || {}).on) && tp.dmoves ? tp.dmoves : tp.moves; if (!mv) return;
  const c = hex3(tok({ profile: '--pf', pocket: '--pk', vcarve: '--vc', drill: '--dr', thread: '--th', chamfer: '--ch', moulding: '--ml', flute: '--fl', relief: '--rl' }[tp.type] || '--accent')).map(v => RV.hoverTp === tp.id ? v + (1 - v) * 0.45 : v), rg = hex3(tok('--muted')).map(v => RV.hoverTp === tp.id ? Math.min(1, v * 1.4) : v * 0.8), ce = hex3(tok('--warn')), T = []; let pr = null; const fc = rvIdxCol(tp, mv);
  const flat = !!idxFaces(tp); mv.forEach((m, i) => { if (typeof m.x !== 'number' || (m.g !== 0 && m.g !== 1)) return; let q = [m.x, m.y, f2 ? -st.t - m.z : m.z]; if (flat) q = wrapPt(q); if (pr) { const o = fc && fc(i), cc = o || (m.g === 0 ? rg : m.e ? ce : c); T.push([...pr, ...cc], [...q, ...cc]); } pr = q; });
  if (!T.length) return; if (flat) { const d = new Float32Array(T.length * 6); T.forEach((v, k) => d.set(v, k * 6)); RV.lTpX = { vao: rvBuf([[RV.lprog, 3, 'aP'], [RV.lprog, 3, 'aC']], d), n: T.length, flat: true }; return; } const T2 = wrapSegs(T, 6), d = new Float32Array(T2.length * 6); T2.forEach((v, k) => d.set(v, k * 6)); RV.lTpX = { vao: rvBuf([[RV.lprog, 3, 'aP'], [RV.lprog, 3, 'aC']], d), n: T2.length }; /* 1.783 : tout le parcours (avant : le nombre de segments d'avant le découpage sur le cylindre, d'où un quart seulement en faces indexées) */
}
// ----- sélection et transformations dans la vue 3D -----
function rvToolsSync() { for (const [k, t] of [['rvMove', 'move'], ['rvRotate', 'rotate'], ['rvScale', 'scale']]) { const b = document.querySelector('[data-act="' + k + '"]'); if (b) b.setAttribute('aria-pressed', RV.tool === t); } }
function rvProj(p) { const m = RV.mvp, c = $('#rvc'); if (!m) return [0, 0, -1]; p = wrapPt(p); const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(x / w * 0.5 + 0.5) * c.clientWidth, (1 - (y / w * 0.5 + 0.5)) * c.clientHeight, w]; }
function rvOrbitBox() { const st = S.stock, RT = st.rotary || {}, [ox, oy] = originOf(st), oz = RT.on ? (RT.z0 === 'axis' ? -st.t / 2 : 0) : st.originZ === 'bottom' ? -st.t : 0, W = wrapInfo(); return { planes: !W, x0: 0, x1: st.w, y0: 0, y1: st.h, z0: -st.t, z1: 0, org: W ? wrapPt([ox, oy, oz]) : [ox, oy, oz] }; }
function rvEye() { const cp = Math.cos(RV.pitch); return [RV.tgt[0] + RV.dist * cp * Math.cos(RV.yaw), RV.tgt[1] + RV.dist * cp * Math.sin(RV.yaw), RV.tgt[2] + RV.dist * Math.sin(RV.pitch)]; }
function rvRay(mx, my) { const c = $('#rvc'), e = rvEye(), f = v3n(v3sub(RV.tgt, e)), rt = [-Math.sin(RV.yaw), Math.cos(RV.yaw), 0], up = v3cross(rt, f), hh = RV.dist * Math.tan(0.35), a = c.clientWidth / c.clientHeight, u = (mx / c.clientWidth * 2 - 1) * hh * a, v = (1 - my / c.clientHeight * 2) * hh; return { o: [e[0] + rt[0] * u + up[0] * v - f[0] * RV.dist * 10, e[1] + rt[1] * u + up[1] * v - f[1] * RV.dist * 10, e[2] + rt[2] * u + up[2] * v - f[2] * RV.dist * 10], d: f }; }
const rvZ = it => { const zt = (+it.zH || 0) + relBase(it); if (relFace(it) === 2) { const top = -S.stock.t + (+it.top || 0); return { top, bot: top + zt, mid: top + zt / 2 }; } const top = -(+it.top || 0); return { top, bot: top - zt, mid: top - zt / 2 }; }; // face 2 : sous le brut
// élément sous le curseur : intersection du rayon avec la boîte de chaque élément (dans son repère tourné)
// vecteur du dessin le plus proche du clic dans la vue 3D (lignes posées sur le dessus du brut)
function rvPickShape(mx, my) {
  if (!RV.showDraw || !RV.mvp) return null; let best = null, bd = 7;
  for (const sh of S.shapes) { if ((typeof shown === 'function' && !shown(sh)) || (typeof editable === 'function' && !editable(sh))) continue; const a = sh.pts || []; if (a.length < 2) continue;
    const n = sh.closed ? a.length : a.length - 1; let pa = rvProj([a[0][0], a[0][1], 0.02]);
    for (let k = 0; k < n; k++) { const b = a[(k + 1) % a.length], pb = rvProj([b[0], b[1], 0.02]); if (pa[2] > 0 && pb[2] > 0) { const vx = pb[0] - pa[0], vy = pb[1] - pa[1], L = vx * vx + vy * vy, t = L ? Math.max(0, Math.min(1, ((mx - pa[0]) * vx + (my - pa[1]) * vy) / L)) : 0, d = Math.hypot(mx - pa[0] - vx * t, my - pa[1] - vy * t); if (d < bd) { bd = d; best = sh; } } pa = pb; } }
  return best;
}
function rvSelectShape(sh, add, mx, my) {
  if (S.imgSel) { S.imgSel = null; renderImgPanel(); } if (S.relSel) { S.relSel = null; RXF = false; relPanel(); } S.selDim = null;
  const ids = groupIds(sh); if (add) { const has = S.sel.has(sh.id); ids.forEach(id => has ? S.sel.delete(id) : S.sel.add(id)); } else { S.sel.clear(); ids.forEach(id => S.sel.add(id)); }
  CTX3 = mx != null && S.sel.size ? { x: mx, y: my, ids: [...S.sel] } : null;
  renderSel(); dRefresh(); draw(); rvSync(); rvReq();
}
// profondeur d'un profil autour de reliefs : jusqu'au bas du relief le plus profond (sans dépasser l'épaisseur du brut)
function tpRelDepth(ids) { let d = 0; for (const id of ids) { const it = S.relief.items.find(x => x.id === id); if (it) d = Math.max(d, (+it.top || 0) + relZH(it)); } return d > 0 ? +Math.min(d, S.stock.t).toFixed(2) : 0; }
// parcours en cours de réglage : un clic sur un relief l'ajoute (profil autour de son contour) ou le retire
function tpRelPick(id) {
  const F = S.form || {}, it = S.relief.items.find(x => x.id === id); if (!it) return;
  if (F.type !== 'profile') { toast(F.type === 'relief' ? tr('L’usinage de relief utilise tous les reliefs visibles : inutile de sélectionner le relief.') : tr('Un relief se choisit pour un parcours Profil : la fraise suit son contour. Pour projeter ce parcours sur le relief, cochez « Projeter sur le relief ».')); return; }
  S.tpRels = S.tpRels || new Set(); const on = !S.tpRels.has(id); { const G = relGrpOf(it), L = G ? relGrpMembers(G).map(i => i.id) : [id]; for (const q of L) on ? S.tpRels.add(q) : S.tpRels.delete(q); } /* 1.627 : relief d'un groupe : tout le groupe */
  if (on && !relOutLoops(it).length) { S.tpRels.delete(id); toast(tr('Ce relief n’a pas d’emprise sur le brut.')); return; }
  const dep = on ? tpRelDepth(S.tpRels) : 0; if (dep) F.depth = dep;
  tpSelInfo(); renderForm(); draw(); if (typeof rvReq === 'function') rvReq();
  toast(on ? trf('Relief « {n} » choisi : le profil suivra son contour. Cliquez « {b} ».', { n: it.name, b: $('#tpApply').textContent }) + (dep ? ' ' + trf('Profondeur réglée sur le bas du relief : {d} mm.', { d: fr(dep, 2) }) : '') : trf('Relief « {n} » retiré du parcours.', { n: it.name }));
}
function rvPick(mx, my) { // relief touché par le rayon du pointeur : dessus, flancs ou fond (premier rencontré)
  const R = rvRay(mx, my), its = S.relief.items.filter(it => it.visible && relGrid[it.id]); if (!its.length) return null;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity; const Zs = new Map();
  for (const it of its) { const Z = rvZ(it); Zs.set(it.id, Z); for (const c of imgFrame(it).corners) { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } z0 = Math.min(z0, Z.bot, Z.top); z1 = Math.max(z1, Z.top, Z.bot); }
  let ta = -Infinity, tb = Infinity; const lo = [x0 - 1, y0 - 1, z0 - 1], hi = [x1 + 1, y1 + 1, z1 + 1];
  for (let k = 0; k < 3; k++) { if (Math.abs(R.d[k]) < 1e-12) { if (R.o[k] < lo[k] || R.o[k] > hi[k]) return null; continue; } let a = (lo[k] - R.o[k]) / R.d[k], b = (hi[k] - R.o[k]) / R.d[k]; if (a > b) [a, b] = [b, a]; ta = Math.max(ta, a); tb = Math.min(tb, b); }
  if (!(tb > ta)) return null; const N = 500, tol = Math.max(1.5, Math.max(S.stock.w, S.stock.h) / 150);
  for (let n = 0; n <= N; n++) { const t = ta + (tb - ta) * n / N, q = [R.o[0] + R.d[0] * t, R.o[1] + R.d[1] * t, R.o[2] + R.d[2] * t]; let best = null, ba = Infinity;
    for (const it of its) { const Z = Zs.get(it.id); if (q[2] > Math.max(Z.top, Z.bot) + 0.5 || q[2] < Math.min(Z.top, Z.bot) - 0.5) continue; /* face 2 : le haut du relief est sous le brut */ const l = imgLocal(it, q); if (Math.abs(l[0]) > it.w / 2 || Math.abs(l[1]) > it.h / 2) continue; if (!relNear(it, l[0], l[1], tol)) continue; const a = it.w * it.h; if (a < ba) { ba = a; best = it.id; } }
    if (best) return best; }
  return null;
}
// géométrie des poignées de l'élément sélectionné (en pixels), calculée à chaque rendu
function rvGizmo() { if (wrapInfo()) return null; /* vue enroulée : pas de poignées (elles agissent sur le relief à plat) */
  const it = relCur(); if (!it || !RV.tool || !it.visible || !RV.mvp) return null; const Z = rvZ(it), c = [it.x, it.y, Z.mid], L = Math.max(it.w, it.h) * 0.6 + 6, G = { it, c, L, items: [] };
  if (RV.tool === 'move') for (const [k, d, col] of [['x', [1, 0, 0], tok('--v-axis-x')], ['y', [0, 1, 0], tok('--v-axis-y')], ['z', [0, 0, 1], tok('--v-axis-z')]]) G.items.push({ k, type: 'axis', d, col, a: rvProj(c), b: rvProj([c[0] + d[0] * L, c[1] + d[1] * L, c[2] + d[2] * L]) });
  if (RV.tool === 'rotate') { const stl = it.kind === 'stl'; for (const [k, ax, col] of [['rz', 2, tok('--v-axis-z')], ['rx', 0, tok('--v-axis-x')], ['ry', 1, tok('--v-axis-y')]]) { if (ax !== 2 && !stl) continue; const pts = []; for (let i = 0; i <= 64; i++) { const t = i / 64 * 2 * Math.PI, u = Math.cos(t) * L * 0.8, v = Math.sin(t) * L * 0.8, q = ax === 2 ? [c[0] + u, c[1] + v, c[2]] : ax === 0 ? [c[0], c[1] + u, c[2] + v] : [c[0] + u, c[1], c[2] + v]; pts.push(rvProj(q)); } G.items.push({ k, type: 'ring', ax, col, pts }); } }
  if (RV.tool === 'scale') { const f = imgFrame(it), cs = f.corners, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], hs = [[cs[0], 'c0'], [cs[1], 'c1'], [cs[2], 'c2'], [cs[3], 'c3'], [mid(cs[0], cs[1]), 'e0'], [mid(cs[1], cs[2]), 'e1'], [mid(cs[2], cs[3]), 'e2'], [mid(cs[3], cs[0]), 'e3']];
    const wht = tok('--v-white'); for (const [q, k] of hs) G.items.push({ k, type: 'handle', w: [q[0], q[1], Z.top], p: rvProj([q[0], q[1], Z.top]), col: wht });
    G.items.push({ k: 'hz', type: 'handle', w: [it.x, it.y, Z.top], p: rvProj([it.x, it.y, Z.top]), col: tok('--v-axis-z'), zAxis: rvProj([it.x, it.y, Z.top + 10]) }); }
  return G;
}
function rvGizmoHit(mx, my) {
  const G = rvGizmo(); if (!G) return null; const dseg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); };
  let best = null, bd = 9; for (const g of G.items) { let d = Infinity; if (g.type === 'axis') d = dseg([mx, my], g.a, g.b); else if (g.type === 'ring') for (let i = 0; i + 1 < g.pts.length; i++) d = Math.min(d, dseg([mx, my], g.pts[i], g.pts[i + 1])); else { const q = g.k === 'hz' ? g.zAxis : g.p; d = Math.hypot(mx - q[0], my - q[1]) - 2; } if (d < bd) { bd = d; best = g; } }
  return best ? { ...best, G } : null;
}
function snapPx(G, px) { const a = rvProj(G.c), b = rvProj([G.c[0] + G.L, G.c[1], G.c[2]]), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return Math.max(0.5, px * G.L / l); } // distance d'accroche en mm pour px pixels
function rvSnapIt(it) { return it ? { x: it.x, y: it.y, w: it.w, h: it.h, rot: it.rot || 0, top: +it.top || 0, zH: +it.zH || 0, rx: +it.rx || 0, ry: +it.ry || 0 } : null; }
function rvPlane(mx, my, z) { const R = rvRay(mx, my); if (Math.abs(R.d[2]) < 1e-9) return null; const t = (z - R.o[2]) / R.d[2]; return t > 0 ? [R.o[0] + R.d[0] * t, R.o[1] + R.d[1] * t] : null; }
function rvGizmoDrag(D, mx, my, shift, free) { // shift = pas (Ctrl), free = proportions libres (Maj)
  const it = D.it, g = D.gz, s0 = D.st; if (!it) return; const st = S.stock, rnd = v => shift ? Math.round(v) : v, snapT = snapPx(g.G, 12);
  if (g.type === 'axis') { relDragBegin(it); const a = g.a, b = g.b, ax = [b[0] - a[0], b[1] - a[1]], l2 = ax[0] * ax[0] + ax[1] * ax[1] || 1, t = ((mx - D.mx) * ax[0] + (my - D.my) * ax[1]) / l2 * g.G.L;
    if (g.k === 'z') { let top = s0.top - (relFace(it) === 2 ? -t : t); if (shift) top = Math.round(top); if (Math.abs(top) < snapT) top = 0; if (Math.abs(st.t - top - relZH(it)) < snapT) top = st.t - relZH(it); it.top = top; }
    else { const k = g.k === 'x' ? 0 : 1; let v = (k ? s0.y : s0.x) + t; if (shift) v = Math.round(v); if (k) it.y = v; else it.x = v; const b2 = relBox(it); // accroche aux bords du brut
      if (!k) { if (Math.abs(b2.x0) < snapT) it.x -= b2.x0; else if (Math.abs(b2.x1 - st.w) < snapT) it.x -= b2.x1 - st.w; } else { if (Math.abs(b2.y0) < snapT) it.y -= b2.y0; else if (Math.abs(b2.y1 - st.h) < snapT) it.y -= b2.y1 - st.h; } } }
  else if (g.type === 'ring') { const c = rvProj(g.G.c), a0 = Math.atan2(D.my - c[1], D.mx - c[0]), a1 = Math.atan2(my - c[1], mx - c[0]), axis = [0, 0, 0]; axis[g.ax] = 1; const e = v3sub(rvEye(), g.G.c), facing = v3dot(axis, e) > 0; let dA = (a1 - a0) * 180 / Math.PI * (facing ? -1 : 1);
    const key = g.k === 'rz' ? 'rot' : g.k; let v = s0[key] + dA; if (shift || free) { const q = shift && free ? 1 : 15; v = Math.round(v / q) * q; } /* rotation : Maj seule = 15° (habitude Mac) */ v = ((v % 360) + 540) % 360 - 180; it[key] = v;
    if (g.k !== 'rz') { const now = performance.now(); if (!D.tR || now - D.tR > 150) { D.tR = now; rvReraster(it, false); } } }
  else if (g.k === 'hz') { const ax = [g.zAxis[0] - g.p[0], g.zAxis[1] - g.p[1]], l2 = ax[0] * ax[0] + ax[1] * ax[1] || 1, t = ((mx - D.mx) * ax[0] + (my - D.my) * ax[1]) / l2 * 10, bot = s0.top + s0.zH; let top = s0.top - t; if (shift) top = Math.round(top); if (Math.abs(top) < snapPx(g.G, 10)) top = 0; top = Math.min(top, bot - 0.1); it.top = top; it.zH = bot - top; }
  else { const q = rvPlane(mx, my, rvZ(it).top); if (!q) return; const a = (s0.rot || 0) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), sg = { c0: [-1, -1], c1: [1, -1], c2: [1, 1], c3: [-1, 1], e0: [0, -1], e1: [1, 0], e2: [0, 1], e3: [-1, 0] }[g.k];
    const anc = [s0.x - (sg[0] * s0.w / 2) * cs + (sg[1] * s0.h / 2) * sn, s0.y - (sg[0] * s0.w / 2) * sn - (sg[1] * s0.h / 2) * cs], d = [q[0] - anc[0], q[1] - anc[1]], lu = d[0] * cs + d[1] * sn, lv = -d[0] * sn + d[1] * cs;
    let w = sg[0] ? Math.max(0.5, lu * sg[0]) : s0.w, h = sg[1] ? Math.max(0.5, lv * sg[1]) : s0.h; const lock = !$('#rlLock') || $('#rlLock').checked;
    if (lock && sg[0] && sg[1] && !free) { let k = Math.max(w / s0.w, h / s0.h); if (shift) { const big = Math.max(s0.w, s0.h); k = Math.max(1, Math.round(big * k)) / big; } w = s0.w * k; h = s0.h * k; it.zH = s0.zH * k; } // coins : proportions gardées (Ctrl : la plus grande dimension au mm près ; Maj : libre) ; côtés : une seule dimension
    else if (shift) { w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); }
    it.w = w; it.h = h; const ox = (sg[0] || 0) * w / 2, oy = (sg[1] || 0) * h / 2; it.x = anc[0] + ox * cs - oy * sn; it.y = anc[1] + ox * sn + oy * cs; if (!sg[0]) { it.x = s0.x + (it.x - s0.x); } }
  relAfterXf(it, false);
}
function rvReraster(it, final) { const T = relMesh[it.id]; if (!T || it.kind !== 'stl') return; const R = stlRaster(T, it.orient || 'z', it.rx, it.ry, relTwo(it) ? relJz(it) : null, it.slc), k = it.w / (it.nat ? it.nat[0] : R.W), kz = (+it.zH || 0) / (it.nat ? it.nat[2] : R.Z); it.nat = [R.W, R.H, R.Z]; it.w = R.W * k; it.h = R.H * k; it.zH = R.Z * kz; if (final && it.tabs && it.tabs.on && !it.tabs.hand) setTimeout(() => { relTabAuto(it); relAfterXf(it, false); }, 0); if (relTwo(it)) { relTwinRaster(it, final, R); return; } /* ponts répartis d'office : suivent le nouveau contour */ if (final) relStore(it.id, R.g); else { relGrid[it.id] = R.g; relSm.delete(it.id); } }
function rvGizmoEnd(D) { const it = D.it; if (!it) return; relDragEnd(); if (D.gz.type === 'ring' && D.gz.k !== 'rz') rvReraster(it, true); relAfterXf(it, true); }
// après une transformation : image liée, panneau, 2D, 3D, historique
function relAfterXf(it, done) { const im = relLinked(it); if (im) { im.x = it.x; im.y = it.y; im.w = it.w; im.h = it.h; im.rot = it.rot || 0; } relDirty = true; relPanel(true); draw(); rvReq(); if (done) { relBump(); commit(false); relPanel(); } }
// ponts d'attache d'une pièce en deux faces : au plan de joint, sur le bord de la pièce, tournés vers le cadre ; rangés dans le repère du relief (u, v : fraction de la largeur et de la hauteur ; a : direction vers l'extérieur), ils suivent la pièce
const TAB_DEF = { n: 4, L: 8, t: 2, W: 15 };
function relTabsOf(it) { const m = it && it.twin ? S.relief.items.find(x => x.id === it.twin) : it; return relTwo(m) && m.tabs && m.tabs.on && m.tabs.list && m.tabs.list.length ? m : null; }
function relTabRects(m) { const T = m.tabs, r = (m.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), L = Math.max(0.5, +T.L || TAB_DEF.L), W = Math.max(1, +T.W || TAB_DEF.W);
  const tw = S.relief.items.find(x => x.twin === m.id), f1 = relSrc(m), f2 = tw && relSrc(tw), g = relGrid[m.id], zH = +m.zH || 0, top = +m.top || 0, zp = -top - relZH(m);
  return T.list.map(q => { const lu = q.u * m.w, lv = q.v * m.h, a = q.a + r, n = [Math.cos(a), Math.sin(a)], nl = [Math.cos(q.a), Math.sin(q.a)];
    let z = zp; if (f1 && f2 && g) { let s1 = 0, s2 = 0, k = 0; for (const d of [0.6, 1.2, 2]) { const su = (lu - nl[0] * d) / m.w + 0.5, sv = 0.5 - (lv - nl[1] * d) / m.h, v1 = relSample(f1, g.nx, g.ny, su, sv), v2 = relSample(f2, g.nx, g.ny, su, sv); if (v1 === v1 && v2 === v2) { s1 += v1; s2 += v2; k++; } } if (k) z = ((-top - zH + s1 / k * zH) + (-top - s2 / k * zH)) / 2; } // au milieu de l'épaisseur de la pièce, juste à l'intérieur de son bord (manche au-dessus du plan de joint : le pont le rejoint)
    const tk = (+T.t || TAB_DEF.t) / 2, two = relTwo(m); return { c: [m.x + lu * cs - lv * sn, m.y + lu * sn + lv * cs], n, t: [-n[1], n[0]], d0: -Math.min(2, L / 2), d1: W, h: L / 2, z, zb: two ? z - tk : -(+m.top || 0) - (+m.zH || 0), zt: two ? z + tk : -(+m.top || 0) - (+m.zH || 0) + 2 * tk }; }); } // zb, zt : bas et haut du pont dans le repère de la face du relief (relief d'une seule face : posé sur le bas du relief)
function relTabsAny(it) { const m = it && it.twin ? S.relief.items.find(x => x.id === it.twin) : it; return m && m.tabs && m.tabs.on && m.tabs.list && m.tabs.list.length ? m : null; }
// ponts dans la vue 3D (coordonnées réelles) : face 2 d'un relief à une face : sous le brut retourné
function rvTabsGeo(it) { const m = relTabsAny(it); if (!m || !m.visible) return null; const t = S.stock.t, f2 = !relTwo(m) && relFace(m) === 2; return relTabRects(m).map(T => ({ ...T, w0: f2 ? -t - T.zt : T.zb, w1: f2 ? -t - T.zb : T.zt })); }
/* bords extérieurs des pièces (vue de dessus), du plus grand au plus petit. 1.702 : toutes les pièces, pas seulement la plus grande (STL de 4 sphères séparées : les ponts allaient tous sur une sphère et ne pouvaient pas être déplacés sur les autres) */
function relTabLoop(m) { const L = (typeof relOutLoops === 'function' ? relOutLoops(m) : []).filter(l => l && l.length > 2), O = L.filter(l => !L.some(o => o !== l && Math.abs(area(o)) > Math.abs(area(l)) && pip(l[0], o))); return O.length ? O.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a))) : null; }
function relTabAtSeg(m, lp, k, f) { const A = lp[k], B = lp[(k + 1) % lp.length], p = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]; // point du bord + direction vers l'extérieur (moyenne sur ±1,5 mm), dans le repère du relief
  const P = (k0, dd) => { let i = k0, x = p, rest = Math.abs(dd), sg = Math.sign(dd); while (rest > 0) { const nx_ = sg > 0 ? lp[(i + 1) % lp.length] : lp[i], l = Math.hypot(nx_[0] - x[0], nx_[1] - x[1]); if (l >= rest) return [x[0] + (nx_[0] - x[0]) * rest / l, x[1] + (nx_[1] - x[1]) * rest / l]; rest -= l; x = nx_; i = sg > 0 ? (i + 1) % lp.length : (i - 1 + lp.length) % lp.length; if (rest > 1e3) break; } return x; };
  const a = P(k, -1.5), b = P(k, 1.5); let n = [b[1] - a[1], -(b[0] - a[0])]; const l = Math.hypot(n[0], n[1]) || 1; n = [n[0] / l, n[1] / l]; if (pip([p[0] + n[0] * 0.3, p[1] + n[1] * 0.3], lp)) n = [-n[0], -n[1]];
  const r = (m.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), dx = p[0] - m.x, dy = p[1] - m.y; return { u: (dx * cs + dy * sn) / m.w, v: (-dx * sn + dy * cs) / m.h, a: Math.atan2(n[1], n[0]) - r }; }
function relTabNear(m, Ls, x, y) { let bk = 0, bf = 0, bd = Infinity, lp = Ls[0]; for (const L of Ls) for (let k = 0; k < L.length; k++) { const A = L[k], B = L[(k + 1) % L.length], dx = B[0] - A[0], dy = B[1] - A[1], l2 = dx * dx + dy * dy || 1e-12, f = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / l2)), d = Math.hypot(A[0] + dx * f - x, A[1] + dy * f - y); if (d < bd) { bd = d; bk = k; bf = f; lp = L; } } return { q: relTabAtSeg(m, lp, bk, bf), d: bd }; }
/* répartition : le nombre de ponts est partagé entre les pièces selon leur périmètre (au moins 2 par pièce si le nombre le permet, sinon 1 ; les plus grandes d'abord), puis réparti régulièrement le long de chaque bord */
function relTabAuto(m) { const T = m.tabs, Ls = relTabLoop(m); if (!T || !Ls) return false; const n = Math.max(1, Math.min(24, Math.round(+T.n || TAB_DEF.n)));
  const per = Ls.map(lp => { const cum = [0]; for (let k = 0; k < lp.length; k++) { const A = lp[k], B = lp[(k + 1) % lp.length]; cum.push(cum[k] + Math.hypot(B[0] - A[0], B[1] - A[1])); } return cum; }), Pt = per.reduce((s, c) => s + c[c.length - 1], 0) || 1;
  const mn = n >= 2 * Ls.length ? 2 : n >= Ls.length ? 1 : 0, cnt = Ls.map((_, i) => i < n && !mn ? 1 : mn); let left = n - cnt.reduce((a, b) => a + b, 0);
  const want = per.map(c => n * c[c.length - 1] / Pt); while (left > 0) { let bi = 0, bv = -Infinity; want.forEach((w, i) => { const v = w - cnt[i]; if (v > bv) { bv = v; bi = i; } }); cnt[bi]++; left--; }
  /* plusieurs pièces : pour chacune, on décale la répartition le long du bord (12 essais) pour que les ponts s'éloignent le plus possible des autres pièces (sphères alignées : ponts sur les côtés libres, pas dans l'espace entre deux pièces) */
  const r = (m.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), W = Math.max(1, +T.W || TAB_DEF.W);
  const dSeg = (q, L) => { let d = Infinity; for (let k = 0; k < L.length; k++) { const A = L[k], B = L[(k + 1) % L.length], dx = B[0] - A[0], dy = B[1] - A[1], l2 = dx * dx + dy * dy || 1e-12, f = Math.max(0, Math.min(1, ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / l2)); d = Math.min(d, Math.hypot(A[0] + dx * f - q[0], A[1] + dy * f - q[1])); } return d; };
  const place = (lp, li, ph) => { const cum = per[li], P = cum[lp.length], c = cnt[li], out = []; for (let i = 0; i < c; i++) { const s = ((i + 0.5 + ph) / c % 1) * P; let k = 0; while (k < lp.length - 1 && cum[k + 1] < s) k++; const l = cum[k + 1] - cum[k] || 1; out.push(relTabAtSeg(m, lp, k, (s - cum[k]) / l)); } return out; };
  T.list = []; Ls.forEach((lp, li) => { if (!cnt[li]) return; let best = place(lp, li, 0);
    if (Ls.length > 1) { const others = Ls.filter((_, j) => j !== li), sc = Q => Math.min(...Q.map(q => { const lu = q.u * m.w, lv = q.v * m.h, c0 = [m.x + lu * cs - lv * sn, m.y + lu * sn + lv * cs], a = q.a + r; return Math.min(...[0.5, 1].map(t => Math.min(...others.map(L => dSeg([c0[0] + Math.cos(a) * W * t, c0[1] + Math.sin(a) * W * t], L))))); }));
      let bs = sc(best); for (let k = 1; k < 12; k++) { const Q = place(lp, li, k / 12 / cnt[li]), v = sc(Q); if (v > bs + 1e-6) { bs = v; best = Q; } } }
    T.list.push(...best); });
  T.hand = false; return true; }
// plan de joint (pièce en deux faces) dans la vue 3D : rectangle translucide autour du modèle, contre-dépouilles en rouge, poignée à droite pour le monter ou le descendre
function rvJoint() { if (wrapInfo()) return null; const it = relCur(); if (!relTwo(it) || !it.visible || !RV.mvp) return null;
  const zp = -(+it.top || 0) - relZH(it), r = (it.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), m = Math.max(Math.max(it.w, it.h) * 0.12 + 3, it.tabs && it.tabs.on ? (+it.tabs.W || TAB_DEF.W) + 3 : 0), W = it.w / 2 + m, H = it.h / 2 + m, P = (u, v) => [it.x + u * cs - v * sn, it.y + u * sn + v * cs, zp], hw = P(W, 0);
  return { it, zp, P, C: [P(-W, -H), P(W, -H), P(W, H), P(-W, H)].map(rvProj), hp: rvProj(hw), up: rvProj([hw[0], hw[1], zp + 10]) }; }
function rvJointHit(mx, my) { const J = rvJoint(); return J && Math.hypot(mx - J.hp[0], my - J.hp[1]) < 11 ? J : null; }
function rvJointDraw(g) { const J = rvJoint(); if (!J) return; const it = J.it, hv = RV.hover === 'jz'; g.save();
  g.beginPath(); J.C.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fillStyle = tok('--v-joint-fill'); g.fill(); g.setLineDash([6, 4]); g.strokeStyle = tok('--v-axis-z'); g.lineWidth = hv ? 2.5 : 1.5; g.stroke(); g.setLineDash([]);
  const U = relUcGet(it); if (U) { const B = Math.max(1, Math.ceil(Math.max(U.nx, U.ny) / 90)); if (!U.blk || U.blk.B !== B) { const L = []; for (let bj = 0; bj * B < U.ny - 1; bj++) for (let bi = 0; bi * B < U.nx - 1; bi++) { let f = 0; for (let j = bj * B; j < Math.min(U.ny, bj * B + B); j++) for (let i = bi * B; i < Math.min(U.nx, bi * B + B); i++) f |= U.u[j * U.nx + i]; if (f) L.push(bi, bj, f); } U.blk = { B, L }; }
    const L = U.blk.L, uv = (i, j) => { const su = Math.min(1, i * B / (U.nx - 1)), sv = Math.min(1, j * B / (U.ny - 1)); return rvProj(J.P((su - 0.5) * it.w, (0.5 - sv) * it.h)); };
    for (const [bit, col] of [[1, tok('--v-undercut')]]) { g.beginPath(); for (let k = 0; k < L.length; k += 3) { if (!(L[k + 2] & bit)) continue; const a = uv(L[k], L[k + 1]), b = uv(L[k] + 1, L[k + 1]), c = uv(L[k] + 1, L[k + 1] + 1), d = uv(L[k], L[k + 1] + 1); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath(); } g.fillStyle = col; g.fill(); } }
  const p = J.hp, ax = [J.up[0] - p[0], J.up[1] - p[1]], l = Math.hypot(ax[0], ax[1]) || 1, ux = ax[0] / l, uy = ax[1] / l, r = hv ? 8 : 6;
  const az = tok('--v-axis-z'); g.strokeStyle = az; g.lineWidth = 2; for (const sg of [1, -1]) { const tx = p[0] + ux * sg * (r + 12), ty = p[1] + uy * sg * (r + 12); g.beginPath(); g.moveTo(p[0] + ux * sg * r, p[1] + uy * sg * r); g.lineTo(tx, ty); g.stroke(); g.beginPath(); g.moveTo(tx + ux * sg * 5, ty + uy * sg * 5); g.lineTo(tx - uy * 4, ty + ux * 4); g.lineTo(tx + uy * 4, ty - ux * 4); g.closePath(); g.fillStyle = az; g.fill(); }
  g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fillStyle = tok('--v-axis-z'); g.fill(); g.strokeStyle = tok('--v-white'); g.lineWidth = 1.5; g.stroke();
  g.font = '600 12px ' + tok('--v-f-sans'); g.fillStyle = tok('--ink'); g.fillText(tr('Plan de joint') + ' ' + fr(relJz(it) * (+it.zH || 0), 1) + ' mm', p[0] + 16, p[1] + 4); g.restore(); }
function rvTabsDraw(g) { if (wrapInfo() || !RV.mvp) return; const it = relCur(), G = it && rvTabsGeo(it); if (!G) return; g.save(); const bf = tok('--v-bridge-fill'), ay = tok('--v-axis-y'), wht = tok('--v-white');
  G.forEach((T, k) => { const C = (d, e, z) => rvProj([T.c[0] + T.n[0] * d + T.t[0] * e, T.c[1] + T.n[1] * d + T.t[1] * e, z]), top = [C(0, -T.h, T.w1), C(T.d1, -T.h, T.w1), C(T.d1, T.h, T.w1), C(0, T.h, T.w1)], bot = [C(0, -T.h, T.w0), C(T.d1, -T.h, T.w0), C(T.d1, T.h, T.w0), C(0, T.h, T.w0)];
    g.fillStyle = bf; g.strokeStyle = ay; g.lineWidth = 1.2; for (const F of [bot, top]) { g.beginPath(); F.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); g.stroke(); } g.beginPath(); for (let i = 0; i < 4; i++) { g.moveTo(top[i][0], top[i][1]); g.lineTo(bot[i][0], bot[i][1]); } g.stroke();
    const c = rvProj([T.c[0], T.c[1], T.w1]), hv2 = RV.hover === 'tab' + k; g.beginPath(); g.arc(c[0], c[1], hv2 ? 7 : 5, 0, 7); g.fillStyle = ay; g.fill(); g.strokeStyle = wht; g.lineWidth = 1.5; g.stroke(); }); g.restore(); }
function rvTabHit(mx, my) { const it = relCur(), G = it && rvTabsGeo(it); if (!G || !RV.mvp) return null; let best = null, bd = 10; G.forEach((T, k) => { const c = rvProj([T.c[0], T.c[1], T.w1]), d = Math.hypot(mx - c[0], my - c[1]); if (d < bd) { bd = d; best = { k, it: relTabsAny(it), z: T.w1 }; } }); return best; }
function rvTabMove(it, k, mx, my, z) { const lp = relTabLoop(it), q = lp && rvPlane(mx, my, z); if (!q) return; it.tabs.list[k] = relTabNear(it, lp, q[0], q[1]).q; it.tabs.hand = true; relAfterXf(it, false); }
function rvTabDbl(mx, my) { const th = rvTabHit(mx, my); if (th) { th.it.tabs.list.splice(th.k, 1); th.it.tabs.hand = true; if (!th.it.tabs.list.length) th.it.tabs.on = false; relAfterXf(th.it, true); return true; } // double-clic sur un pont : supprimé ; près du bord de la pièce : un pont de plus
  const it = relCur(); if (!it || !it.tabs || !it.tabs.on || !RV.mvp || wrapInfo()) return false; const G = rvTabsGeo(it), z = G && G.length ? G[0].w1 : relTwo(it) ? -(+it.top || 0) - relZH(it) : relFace(it) === 2 ? -S.stock.t + (+it.top || 0) + (+it.zH || 0) : -(+it.top || 0) - (+it.zH || 0); const lp = relTabLoop(it), q = lp && rvPlane(mx, my, z); if (!q) return false; const N = relTabNear(it, lp, q[0], q[1]); if (N.d > snapPx({ c: [it.x, it.y, z], L: Math.max(it.w, it.h) }, 25)) return false; it.tabs.list.push(N.q); it.tabs.hand = true; relAfterXf(it, true); return true; }
function rvJointDrag(D, mx, my, step) { const it = D.it, J = D.jz, zH = +it.zH || 0; if (!relTwo(it) || !(zH > 0)) return; const ax = [J.up[0] - J.hp[0], J.up[1] - J.hp[1]], l2 = ax[0] * ax[0] + ax[1] * ax[1] || 1, t = ((mx - D.mx) * ax[0] + (my - D.my) * ax[1]) / l2 * 10;
  let v = D.p0 * zH + t; v = step ? Math.round(v) : Math.round(v * 10) / 10; const U = relUc[it.id]; if (U && U.auto !== undefined && Math.abs(v - U.auto * zH) < snapPx({ c: [it.x, it.y, J.zp], L: Math.max(it.w, it.h) }, 8)) v = U.auto * zH; // accroche à la section la plus large
  it.two.jz = Math.max(0, Math.min(1, v / zH)); it.two.user = true; const now = performance.now(); if (!D.tR || now - D.tR > 120) { D.tR = now; rvReraster(it, false); } relAfterXf(it, false); }
function rvOverlay() {
  const cv = $('#rvov'), dpr = window.devicePixelRatio || 1, W2 = cv.clientWidth, H2 = cv.clientHeight; if (cv.width !== Math.round(W2 * dpr) || cv.height !== Math.round(H2 * dpr)) { cv.width = Math.round(W2 * dpr); cv.height = Math.round(H2 * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W2, H2); const it = relCur();
  // élément sélectionné : coins de la boîte englobante
  if (it && it.visible && RV.mvp) { const Z = rvZ(it), cs = imgFrame(it).corners; g.strokeStyle = tok('--accent'); g.lineWidth = 2;
    for (const z of [Z.top, Z.bot]) for (let k = 0; k < 4; k++) { const a = cs[k], b = cs[(k + 1) % 4], pr = cs[(k + 3) % 4], P = rvProj([a[0], a[1], z]), A = rvProj([a[0] + (b[0] - a[0]) * 0.18, a[1] + (b[1] - a[1]) * 0.18, z]), B = rvProj([a[0] + (pr[0] - a[0]) * 0.18, a[1] + (pr[1] - a[1]) * 0.18, z]), V = rvProj([a[0], a[1], z === Z.top ? z - (Z.top - Z.bot) * 0.25 : z + (Z.top - Z.bot) * 0.25]); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(P[0], P[1]); g.lineTo(B[0], B[1]); g.moveTo(P[0], P[1]); g.lineTo(V[0], V[1]); g.stroke(); } }
  rvJointDraw(g); rvTabsDraw(g); if (typeof scDraw3 === 'function') scDraw3(g);
  const G = rvGizmo(); if (G) { const gFSans = tok('--v-f-sans'), gEdge = tok('--v-gizmo-edge'); for (const q of G.items) { const hv = RV.hover === q.k; g.strokeStyle = q.col; g.fillStyle = q.col; g.lineWidth = hv ? 4 : 2.5;
    if (q.type === 'axis') { g.beginPath(); g.moveTo(q.a[0], q.a[1]); g.lineTo(q.b[0], q.b[1]); g.stroke(); const an = Math.atan2(q.b[1] - q.a[1], q.b[0] - q.a[0]); g.beginPath(); g.moveTo(q.b[0] + Math.cos(an) * 10, q.b[1] + Math.sin(an) * 10); g.lineTo(q.b[0] + Math.cos(an + 2.5) * 9, q.b[1] + Math.sin(an + 2.5) * 9); g.lineTo(q.b[0] + Math.cos(an - 2.5) * 9, q.b[1] + Math.sin(an - 2.5) * 9); g.closePath(); g.fill(); g.font = '700 12px sans-serif'; g.fillText(q.k.toUpperCase(), q.b[0] + Math.cos(an) * 16 - 4, q.b[1] + Math.sin(an) * 16 + 4); }
    else if (q.type === 'ring') { g.beginPath(); q.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); }
    else { g.fillStyle = q.col; g.strokeStyle = gEdge; g.lineWidth = 1.5; const r = hv ? 7 : 5; if (q.k === 'hz') { g.beginPath(); g.moveTo(q.p[0], q.p[1]); g.lineTo(q.zAxis[0], q.zAxis[1]); g.strokeStyle = q.col; g.lineWidth = 2; g.stroke(); g.beginPath(); g.arc(q.zAxis[0], q.zAxis[1], r, 0, 7); g.fill(); } else { g.fillRect(q.p[0] - r, q.p[1] - r, 2 * r, 2 * r); g.strokeRect(q.p[0] - r, q.p[1] - r, 2 * r, 2 * r); } } } }
  // infos (coin haut gauche)
  const el = $('#rvInfo'); if (it) { const Z = rvZ(it), o = outXY(it.x, it.y), f = v => fr(v, 2); el.textContent = it.name + '\n' + 'X ' + f(o[0]) + '  Y ' + f(o[1]) + '  ' + tr('(centre)') + '\n' + tr('Taille') + ' ' + f(it.w) + ' × ' + f(it.h) + ' × ' + f(+it.zH || 0) + ' mm\n' + tr('Haut brut → haut relief') + ' ' + f(+it.top || 0) + ' mm\n' + tr('Bas brut → bas relief') + ' ' + f(S.stock.t - (+it.top || 0) - (+it.zH || 0)) + ' mm\n' + tr('Rotation') + ' Z ' + fr(+it.rot || 0, 1) + '°' + (it.kind === 'stl' ? '  X ' + fr(+it.rx || 0, 1) + '°  Y ' + fr(+it.ry || 0, 1) + '°' : ''); }
  const dis = !it; document.querySelectorAll('.rvxf button').forEach(b => b.disabled = dis);
  if (typeof cncOverlay === 'function') cncOverlay(g);
}
function rvRender() {
  RV.raf = 0; const gl = RV.gl, c = $('#rvc'); if (!gl || !VIEWS.d3 || gl.isContextLost()) return;
  const dpr = window.devicePixelRatio || 1, Wd = Math.max(1, Math.round(c.clientWidth * dpr)), Hd = Math.max(1, Math.round(c.clientHeight * dpr)); if (c.width !== Wd || c.height !== Hd) { c.width = Wd; c.height = Hd; }
  gl.viewport(0, 0, Wd, Hd); const bg = hex3(tok('--canvas3d') || tok('--canvas')); gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const cp = Math.cos(RV.pitch), e = [RV.tgt[0] + RV.dist * cp * Math.cos(RV.yaw), RV.tgt[1] + RV.dist * cp * Math.sin(RV.yaw), RV.tgt[2] + RV.dist * Math.sin(RV.pitch)];
  const hh = RV.dist * Math.tan(0.35), hw = hh * Wd / Hd, fa = RV.dist * 20, ortho = [1 / hw, 0, 0, 0, 0, 1 / hh, 0, 0, 0, 0, -2 / (2 * fa), 0, 0, 0, 0, 1]; // projection orthogonale (pas d'effet de perspective)
  const mvp = m4mul(ortho, m4look(e, RV.tgt, camUp(RV))); RV.mvp = mvp;
  if ((RV.mesh || RV.dm) && curTab !== 'usiner') { /* onglet Usiner : pas de relief */ gl.useProgram(RV.prog); wrapU(gl, RV.prog); gl.uniformMatrix4fv(gl.getUniformLocation(RV.prog, 'uMVP'), false, mvp); gl.uniform3fv(gl.getUniformLocation(RV.prog, 'uL'), v3n([0.35, -0.55, 0.85])); gl.uniform3fv(gl.getUniformLocation(RV.prog, 'uC'), mat3d().top); const uO = gl.getUniformLocation(RV.prog, 'uOff'), dr = RELDRAG && RV.dm, dit = dr && S.relief.items.find(i => i.id === RELDRAG.id); for (const [m, o] of dr ? [[RV.dm.a, [0, 0, 0]], [RV.dm.b, dit ? [dit.x - RELDRAG.x0, dit.y - RELDRAG.y0, (RELDRAG.t0 - (+dit.top || 0)) * (relFace(dit) === 2 ? -1 : 1)] : [0, 0, 0]]] : [[RV.mesh, [0, 0, 0]]]) { if (!m) continue; gl.uniform3fv(uO, o); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); } gl.uniform3fv(uO, [0, 0, 0]); gl.bindVertexArray(null); }
  if (RV.mesh3 && curTab !== 'usiner') { gl.useProgram(RV.prog); gl.uniform4f(gl.getUniformLocation(RV.prog, 'uWrap'), 0, 0, 0, 1); gl.uniformMatrix4fv(gl.getUniformLocation(RV.prog, 'uMVP'), false, mvp); gl.uniform3fv(gl.getUniformLocation(RV.prog, 'uL'), v3n([0.35, -0.55, 0.85])); gl.uniform3fv(gl.getUniformLocation(RV.prog, 'uC'), mat3d().top); gl.uniform3fv(gl.getUniformLocation(RV.prog, 'uOff'), [0, 0, 0]); gl.bindVertexArray(RV.mesh3.vao); gl.drawElements(gl.TRIANGLES, RV.mesh3.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null); wrapU(gl, RV.prog); } /* 1.725 : modèle 3D autour de l'axe, en vraie grandeur (pas d'enroulement) */
  gl.useProgram(RV.lprog); wrapU(gl, RV.lprog); gl.uniformMatrix4fv(gl.getUniformLocation(RV.lprog, 'uMVP'), false, mvp);
  rvIdxUi(); rvFocusSync(); for (const [k, on] of [['lStock', RV.showStock], ['lAxes', RV.showAxes], ['lDraw', RV.showDraw], ['lTp', RV.showTp], ['lTpF', RV.showTp], ['lTpX', !!(rvFocusTp() || {}).visible && (!RV.showTp || (RV.hoverTp === (rvFocusTp() || {}).id && !(RV.idxSel && RV.idxSel.tp === RV.hoverTp)))]] /* 1.783 : un parcours masqué reste masqué ; 1.784 : le parcours survolé est redessiné par-dessus, éclairci */) if (on && RV[k]) { const top = k === 'lTpX' && RV.hoverTp; if (top) gl.disable(gl.DEPTH_TEST); if (RV[k].flat) gl.uniform4f(gl.getUniformLocation(RV.lprog, 'uWrap'), 0, 0, 0, 1); gl.bindVertexArray(RV[k].vao); gl.drawArrays(gl.LINES, 0, RV[k].n); if (top) { gl.drawArrays(gl.LINES, 0, RV[k].n); gl.enable(gl.DEPTH_TEST); } if (RV[k].flat) wrapU(gl, RV.lprog); }
  gl.bindVertexArray(null); v3Cube($('#rvcube'), RV);
  const n = S.relief.items.filter(i => i.visible && relGrid[i.id]).length; if (!relCur()) $('#rvInfo').textContent = n ? trf('{n} élément(s) de relief · profondeur {d} mm', { n, d: fr(RV.depth || 0, 2) }) : tr('Aucun relief : importez un STL ou créez-en un dans l’onglet Relief.');
  rvOverlay();
}
// ---------- vectorisation d'image (contours) ----------
const VZ = new Map(), VZ_MAX = 700;
function vzP(im) { if (!im.trace) im.trace = { t: null, l: 3, inv: false }; return im.trace; }
function vzGray(im) {
  const el = ensureImg(im.id); if (!el || !el.complete || !el.naturalWidth) return null;
  const c = VZ.get(im.id); if (c && c.src === el.src) return c;
  const k = Math.min(1, VZ_MAX / Math.max(el.naturalWidth, el.naturalHeight)), W = Math.max(2, Math.round(el.naturalWidth * k)), H = Math.max(2, Math.round(el.naturalHeight * k));
  const cn = document.createElement('canvas'); cn.width = W; cn.height = H; const cx = cn.getContext('2d'); cx.fillStyle = tok('--v-white'); cx.fillRect(0, 0, W, H); cx.drawImage(el, 0, 0, W, H);
  const d = cx.getImageData(0, 0, W, H).data, g = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = 0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2];
  const r = { src: el.src, W, H, g, blur: new Map() }; VZ.set(im.id, r); return r;
}
function vzOtsu(G) { const h = new Float64Array(256); for (const v of G.g) h[Math.min(255, v | 0)]++; const N = G.g.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * h[i]; let sb = 0, wb = 0, best = 0, t = 128; for (let i = 0; i < 256; i++) { wb += h[i]; if (!wb) continue; const wf = N - wb; if (!wf) break; sb += i * h[i]; const mb = sb / wb, mf = (sum - sb) / wf, v = wb * wf * (mb - mf) * (mb - mf); if (v > best) { best = v; t = i; } } return Math.max(1, Math.min(254, t + 1)); }
function vzBlur(G, n) {
  if (!n) return G.g; if (G.blur.has(n)) return G.blur.get(n);
  const { W, H } = G; let a = Float32Array.from(G.g), b = new Float32Array(W * H);
  for (let p = 0; p < n; p++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; b[i] = (a[i - (x > 0)] + a[i] + a[i + (x < W - 1)]) / 3; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; a[i] = (b[i - (y > 0) * W] + b[i] + b[i + (y < H - 1) * W]) / 3; }
  }
  G.blur.set(n, a); return a;
}
// marching squares sur le champ (seuil - gris), avec interpolation ; renvoie des boucles en pixels
function vzTrace(G, t, inv, l, sm) { /* sm : contour lissé (reliefs) : l'escalier de la grille redevient droit, les angles vifs restent */
  const { W, H } = G, src = vzBlur(G, Math.round(l / 2)), GW = W + 2, GH = H + 2, f = new Float32Array(GW * GH).fill(-1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = src[y * W + x]; f[(y + 1) * GW + x + 1] = inv ? v - t : t - v; }
  const pt = new Map(), adj = new Map();
  const ep = id => { if (pt.has(id)) return; const k = id >> 1, x = k % GW, y = (k / GW) | 0, a = f[k], b = (id & 1) ? f[k + GW] : f[k + 1], u = a / (a - b); pt.set(id, (id & 1) ? [x - 0.5, y + u - 0.5] : [x + u - 0.5, y - 0.5]); };
  const link = (e1, e2) => { ep(e1); ep(e2); (adj.get(e1) || adj.set(e1, []).get(e1)).push(e2); (adj.get(e2) || adj.set(e2, []).get(e2)).push(e1); };
  for (let y = 0; y < GH - 1; y++) for (let x = 0; x < GW - 1; x++) {
    const i = y * GW + x, tl = f[i] > 0, tr = f[i + 1] > 0, br = f[i + GW + 1] > 0, bl = f[i + GW] > 0, c = tl * 8 + tr * 4 + br * 2 + bl; if (!c || c === 15) continue;
    const T = 2 * i, B = 2 * (i + GW), L = 2 * i + 1, R = 2 * (i + 1) + 1;
    switch (c) {
      case 1: case 14: link(L, B); break; case 2: case 13: link(B, R); break; case 3: case 12: link(L, R); break;
      case 4: case 11: link(T, R); break; case 6: case 9: link(T, B); break; case 7: case 8: link(L, T); break;
      case 5: case 10: { const ctr = (f[i] + f[i + 1] + f[i + GW] + f[i + GW + 1]) > 0; if ((c === 5) === ctr) { link(L, T); link(B, R); } else { link(T, R); link(L, B); } break; }
    }
  }
  const seen = new Set(), loops = [];
  for (const s0 of adj.keys()) {
    if (seen.has(s0)) continue; const loop = []; let prev = -1, cur = s0;
    while (cur !== undefined && !seen.has(cur)) { seen.add(cur); loop.push(pt.get(cur)); const n = adj.get(cur); const nx = n[0] !== prev ? n[0] : n[1]; prev = cur; cur = nx; }
    if (loop.length > 2) loops.push(loop);
  }
  const area = l => { let a = 0; for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const minA = Math.max(4, (1 + l) * (1 + l) * 1.5), tol = sm ? 0.5 : 0.35 + 0.22 * l;
  return loops.filter(lp => Math.abs(area(lp)) >= minA).map(lp => vzRdp(sm ? vzSmoothLoop(lp, 6) : lp, tol)).filter(lp => lp.length > 2);
}
/* lissage d'un contour suivi sur une grille : moyenne glissante le long du contour (un escalier régulier devient une droite), sans traverser les angles vifs (repérés sur ±k points) */
function vzSmoothLoop(P, k) { const n = P.length; if (n < 4 * k + 4) return P;
  const at = i => P[((i % n) + n) % n], ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]), turn = new Float32Array(n);
  for (let i = 0; i < n; i++) { let d = ang(at(i), at(i + k)) - ang(at(i - k), at(i)); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; turn[i] = Math.abs(d); }
  const corner = new Uint8Array(n), lim = 0.6; /* ≈ 35° */ for (let i = 0; i < n; i++) { if (turn[i] < lim) continue; let mx = true; for (let j = -k; j <= k; j++) if (j && turn[((i + j) % n + n) % n] > turn[i] + (j > 0 ? 0 : 1e-9)) { mx = false; break; } if (mx) corner[i] = 1; }
  let Q = P.map(p => [p[0], p[1]]); const fixed = i => corner[((i % n) + n) % n];
  for (let pass = 0; pass < 3; pass++) { const R = Q.map(p => [p[0], p[1]]);
    for (let i = 0; i < n; i++) { if (corner[i]) continue; let sx = 0, sy = 0, w = 0; for (const dir of [-1, 1]) for (let j = 1; j <= k; j++) { const q = i + dir * j; const p = Q[((q % n) + n) % n]; sx += p[0]; sy += p[1]; w++; if (fixed(q)) break; } R[i] = [(Q[i][0] + sx) / (w + 1), (Q[i][1] + sy) / (w + 1)]; }
    Q = R; }
  return Q; }
function vzRdp(lp, tol) {
  // fermeture : on découpe la boucle au point le plus éloigné du premier
  let far = 0, fd = -1; for (let i = 1; i < lp.length; i++) { const d = Math.hypot(lp[i][0] - lp[0][0], lp[i][1] - lp[0][1]); if (d > fd) { fd = d; far = i; } }
  const rd = pts => { const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
    while (st.length) { const [a, b] = st.pop(); const A = pts[a], B = pts[b], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1e-9; let md = -1, mi = -1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - A[0]) * dy - (pts[i][1] - A[1]) * dx) / L; if (d > md) { md = d; mi = i; } }
      if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
    return pts.filter((_, i) => keep[i]); };
  const a = rd(lp.slice(0, far + 1)), b = rd(lp.slice(far).concat([lp[0]]));
  return a.concat(b.slice(1, -1));
}
function vzNodes(lp, l, map, open) {
  const n = lp.length, P = lp.map(map), out = [];
  for (let i = 0; i < n; i++) {
    if (open && (i === 0 || i === n - 1)) { out.push(NODE(P[i][0], P[i][1])); continue; } // extrémités d'un trait
    const p = P[i], a = P[(i - 1 + n) % n], b = P[(i + 1) % n], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]];
    const ang = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
    if (l > 0 && ang < 1.0) { const t = [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6], lu = Math.hypot(...u), lv = Math.hypot(...v), lt = Math.hypot(...t) * 2 || 1e-9;
      out.push(NODE(p[0], p[1], [-t[0] * lu / lt, -t[1] * lu / lt], [t[0] * lv / lt, t[1] * lv / lt], true)); }
    else out.push(NODE(p[0], p[1]));
  }
  return out;
}
// ---------- vectorisation en ligne médiane (centerline, comme autotrace dans Inkscape) ----------
// zones sombres -> squelette (amincissement de Zhang-Suen) -> traits ouverts entre extrémités et croisements ;
// les petites branches parasites (plus courtes que la demi-largeur du trait au croisement) sont retirées
function vzCenter(G, t, inv, l) {
  const { W, H } = G, src = vzBlur(G, Math.round(l / 2)), GW = W + 2, GH = H + 2, NN = GW * GH, M = new Uint8Array(NN);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = src[y * W + x]; if (inv ? v > t : v < t) M[(y + 1) * GW + x + 1] = 1; }
  const minA = Math.max(4, (1 + l) * (1 + l) * 1.5), lab = new Int32Array(NN), st = [];
  const comps = (val, conn8) => { lab.fill(0); let id = 0; const out = [];
    for (let s = 0; s < NN; s++) { if (M[s] !== val || lab[s]) continue; id++; let n = 0, edge = false; st.length = 0; st.push(s); lab[s] = id; const px = [];
      while (st.length) { const i = st.pop(); n++; px.push(i); const x = i % GW, y = (i / GW) | 0; if (x === 0 || y === 0 || x === GW - 1 || y === GH - 1) edge = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy || !conn8 && dx && dy) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue; const k = yy * GW + xx; if (M[k] === val && !lab[k]) { lab[k] = id; st.push(k); } } }
      out.push({ n, edge, px }); }
    return out; };
  for (const c of comps(1, true)) if (c.n < minA) for (const i of c.px) M[i] = 0; // poussières
  for (const c of comps(0, false)) if (!c.edge && c.n < minA) for (const i of c.px) M[i] = 1; // petits trous (sinon de petites boucles)
  // distance au bord (chanfrein 3-4, en tiers de pixel) : demi-largeur du trait
  const D = new Float32Array(NN); for (let i = 0; i < NN; i++) D[i] = M[i] ? 1e9 : 0;
  for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) { const i = y * GW + x; if (!M[i]) continue; D[i] = Math.min(D[i], D[i - 1] + 3, D[i - GW] + 3, D[i - GW - 1] + 4, D[i - GW + 1] + 4); }
  for (let y = GH - 2; y > 0; y--) for (let x = GW - 2; x > 0; x--) { const i = y * GW + x; if (!M[i]) continue; D[i] = Math.min(D[i], D[i + 1] + 3, D[i + GW] + 3, D[i + GW + 1] + 4, D[i + GW - 1] + 4); }
  // amincissement de Zhang-Suen
  let fg = []; for (let i = 0; i < NN; i++) if (M[i]) fg.push(i);
  const O = [-GW, -GW + 1, 1, GW + 1, GW, GW - 1, -1, -GW - 1];
  for (let changed = true; changed;) { changed = false;
    for (let pass = 0; pass < 2; pass++) { const del = [];
      for (const i of fg) { if (!M[i]) continue; const p = O.map(o => M[i + o]); let B = 0, A = 0; for (let k = 0; k < 8; k++) { B += p[k]; if (!p[k] && p[(k + 1) % 8]) A++; }
        if (B < 2 || B > 6 || A !== 1) continue;
        if (pass === 0 ? (p[0] && p[2] && p[4]) || (p[2] && p[4] && p[6]) : (p[0] && p[2] && p[6]) || (p[0] && p[4] && p[6])) continue;
        del.push(i); }
      if (del.length) { changed = true; for (const i of del) M[i] = 0; } }
    fg = fg.filter(i => M[i]); }
  // graphe : voisins en 4-connexité, et en diagonale seulement sans raccourci par un voisin commun (escaliers = 2 voisins)
  const adj = i => { const r = []; for (const o of [-GW, 1, GW, -1]) if (M[i + o]) r.push(i + o);
    for (const [o, a, b] of [[-GW + 1, -GW, 1], [GW + 1, 1, GW], [GW - 1, GW, -1], [-GW - 1, -1, -GW]]) if (M[i + o] && !M[i + a] && !M[i + b]) r.push(i + o); return r; };
  const deg = new Uint8Array(NN); for (const i of fg) deg[i] = adj(i).length;
  // croisements : pixels de degré ≥ 3 voisins regroupés, au barycentre
  const cl = new Int32Array(NN).fill(-1), cls = [];
  for (const i of fg) { if (deg[i] < 3 || cl[i] >= 0) continue; const id = cls.length, c = { px: [], x: 0, y: 0 }; cls.push(c); st.length = 0; st.push(i); cl[i] = id;
    while (st.length) { const k = st.pop(); c.px.push(k); c.x += k % GW; c.y += (k / GW) | 0; for (const o of O) { const q = k + o; if (M[q] && deg[q] >= 3 && cl[q] < 0) { cl[q] = id; st.push(q); } } }
    c.x /= c.px.length; c.y /= c.px.length; }
  const vis = new Set(), ek = (a, b) => a < b ? a * NN + b : b * NN + a, P = [];
  const walk = (s, n) => { const q = [s, n]; vis.add(ek(s, n)); let prev = s, cur = n;
    while (deg[cur] === 2) { const nx = adj(cur).find(k => k !== prev && !vis.has(ek(cur, k))); if (nx === undefined) break; vis.add(ek(cur, nx)); q.push(nx); prev = cur; cur = nx; }
    return q; };
  for (const i of fg) if (deg[i] !== 2) for (const k of adj(i)) if (!vis.has(ek(i, k))) { const q = walk(i, k); P.push({ q, a: cl[q[0]], b: cl[q[q.length - 1]], closed: false }); }
  for (const i of fg) if (deg[i] === 2) for (const k of adj(i)) if (!vis.has(ek(i, k))) { const q = walk(i, k); const c = q[q.length - 1] === q[0]; if (c) q.pop(); P.push({ q, a: -1, b: -1, closed: c }); }
  // branches : on retire celles qui vont d'un croisement à une extrémité libre et sont plus courtes que la largeur du trait
  let paths = P.filter(p => !(p.a >= 0 && p.a === p.b && p.q.length <= 3));
  const len = p => p.q.length;
  for (let it = 0; it < 3; it++) {
    const cnt = new Map(); for (const p of paths) for (const c of [p.a, p.b]) if (c >= 0) cnt.set(c, (cnt.get(c) || 0) + 1);
    const wAt = c => { let m = 0; for (const k of cls[c].px) m = Math.max(m, D[k]); return m / 3; };
    let cut = false; paths = paths.filter(p => { if (p.closed) return true; const free = (p.a < 0) !== (p.b < 0), c = p.a >= 0 ? p.a : p.b; if (free && (cnt.get(c) || 0) >= 3 && len(p) < Math.max(3, 1.6 * wAt(c))) { cnt.set(c, cnt.get(c) - 1); cut = true; return false; } return true; });
    // croisement qui ne relie plus que deux traits : un seul trait
    for (let again = true; again;) { again = false; const by = new Map(); for (const p of paths) for (const c of new Set([p.a, p.b])) if (c >= 0) (by.get(c) || by.set(c, []).get(c)).push(p);
      for (const [c, L] of by) { if (L.length !== 2 || L[0] === L[1]) continue; let [u, v] = L; const uq = u.b === c ? u.q : u.q.slice().reverse(), ua = u.b === c ? u.a : u.b, vq = v.a === c ? v.q : v.q.slice().reverse(), vb = v.a === c ? v.b : v.a;
        const m = { q: uq.concat(vq.slice(1)), a: ua, b: vb, closed: false }; if (ua === c && vb === c) { m.a = m.b = -1; m.closed = true; } paths = paths.filter(p => p !== u && p !== v); paths.push(m); again = true; break; } }
    if (!cut) break; }
  const minL = Math.max(3, 1 + l);
  const res = [];
  for (const p of paths) { if (!p.closed && p.a < 0 && p.b < 0 && len(p) < minL) continue; if (p.closed && len(p) < minL * 2) continue;
    let pts = p.q.map(k => [k % GW - 0.5, ((k / GW) | 0) - 0.5]); const n = pts.length;
    if (!p.closed) { if (p.a >= 0) pts[0] = [cls[p.a].x - 0.5, cls[p.a].y - 0.5]; if (p.b >= 0) pts[n - 1] = [cls[p.b].x - 0.5, cls[p.b].y - 0.5]; }
    for (let r = 0; r < 2; r++) pts = pts.map((q, i) => { if (!p.closed && (i === 0 || i === n - 1)) return q; const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n]; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]; }); // escaliers adoucis
    const tol = 0.35 + 0.22 * l;
    if (p.closed) { if (pts.length > 2) res.push({ pts: vzRdp(pts, tol), closed: true }); continue; }
    const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const sk = [[0, n - 1]];
    while (sk.length) { const [a, b] = sk.pop(); const A = pts[a], B = pts[b], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1e-9; let md = -1, mi = -1;
      for (let i = a + 1; i < b; i++) { const d = L > 1e-6 ? Math.abs((pts[i][0] - A[0]) * dy - (pts[i][1] - A[1]) * dx) / L : Math.hypot(pts[i][0] - A[0], pts[i][1] - A[1]); if (d > md) { md = d; mi = i; } }
      if (md > tol) { keep[mi] = 1; sk.push([a, mi], [mi, b]); } }
    res.push({ pts: pts.filter((_, i) => keep[i]), closed: false }); }
  return res;
}


function rvXYZ(mx, my) { const el = $('#rvXYZ'); if (!el) return; const h = typeof scHit3Any === 'function' ? scHit3Any(mx, my) : null; if (!h) { el.textContent = ''; return; } const o = outXY(h[0], h[1]), z = relZOut(h[0], h[1]), f = v => fr(v, 2);
  el.textContent = 'X ' + f(o[0]) + '  Y ' + f(o[1]) + (z != null ? '  Z ' + f(z) : ''); }
{ const c = $('#rvc'); if (c) c.addEventListener('pointerleave', () => { const el = $('#rvXYZ'); if (el) el.textContent = ''; }); }
