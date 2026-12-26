// COPO — souris, polices, panneau Dessin, opérations, actions, fichiers, lissage, rotation, bibliothèque de dessins
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ---------- souris / tactile ----------
let penCont = null, drag = null, pen = [], arcSt = [], dimSt = [], hover = null, hoverCorner = null, hoverEdge = null; const pointers = new Map(); let pinch = null, spaceDown = false;
const DRAG_MIN = () => lastPtrType === 'touch' || lastPtrType === 'pen' ? 10 : 6; // seuil (px) avant qu'un glisser ne déplace l'objet
const ROT_CUR = 'url("data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2224%22 height=%2224%22 viewBox=%220 0 24 24%22%3E%3Cg fill=%22none%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22%3E%3Cpath d=%22M18.5 9.5A7 7 0 1 0 19 14%22 stroke=%22%23fff%22 stroke-width=%224.2%22/%3E%3Cpath d=%22M19.5 4.5v5h-5%22 stroke=%22%23fff%22 stroke-width=%224.2%22/%3E%3Cpath d=%22M18.5 9.5A7 7 0 1 0 19 14%22 stroke=%22%23111%22 stroke-width=%222%22/%3E%3Cpath d=%22M19.5 4.5v5h-5%22 stroke=%22%23111%22 stroke-width=%222%22/%3E%3C/g%3E%3C/svg%3E") 12 12, alias'; // curseur de rotation (flèche circulaire)
// pas de rotation : Maj ou Ctrl (Cmd) : 15° ; Maj + Ctrl (Cmd) ou Maj + Alt (Option) : 1° ; touches lues sur l'événement et au clavier
const rotStep = e => { const c = e.ctrlKey || e.metaKey || (typeof ctrlHeld !== 'undefined' && ctrlHeld), s = e.shiftKey || (typeof shiftHeld !== 'undefined' && shiftHeld); return s && (c || e.altKey) ? 1 : s || c ? 15 : 0; };
let lastPtrType = 'mouse', shiftHeld = false, ctrlHeld = false, altHeld = false; ['pointermove', 'pointerdown'].forEach(ev => window.addEventListener(ev, e => { altHeld = e.altKey; }, true)); window.addEventListener('keydown', e => { if (e.key === 'Alt') { altHeld = true; if (S.ui.tool === 'dim' || S.ui.tool === 'measure') e.preventDefault(); } }, true); window.addEventListener('keyup', e => { if (e.key === 'Alt') { altHeld = false; if (S.ui.tool === 'dim' || S.ui.tool === 'measure') e.preventDefault(); } }, true); window.addEventListener('blur', () => { altHeld = false; }); window.addEventListener('keydown', e => { if (e.key === 'Control' || e.key === 'Meta') ctrlHeld = true; }, true); window.addEventListener('keyup', e => { if (e.key === 'Control' || e.key === 'Meta') ctrlHeld = false; }, true); window.addEventListener('blur', () => { ctrlHeld = false; }); window.addEventListener('keydown', e => { if (e.key === 'Shift') shiftHeld = true; }, true); window.addEventListener('keyup', e => { if (e.key === 'Shift') shiftHeld = false; }, true); window.addEventListener('blur', () => { shiftHeld = false; }); const downHist = [];
const evPt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const restCursor = () => S.ui.tool === 'pan' ? 'grab' : (S.ui.tool === 'select' || S.ui.tool === 'nodes') ? 'default' : 'crosshair';
/* 1.606 : Ajuster (issue 66, comme la « Section interactive des tracés » d'Aspire) : un clic supprime la portion entre deux intersections, traits superposés compris
   (on supprime l'un puis l'autre) ; glisser supprime chaque portion survolée ; Maj+clic supprime un contour fermé qui ne croise rien ; option : rejoindre les morceaux en quittant l'outil */
let trimDrag = null; const trimMade = new Set();
function trimAt(p, quiet, shift) { const s = hitEdge(p, 8); if (!s) { if (!quiet) toast(tr('Cliquez sur un vecteur.')); return false; }
  const others = S.shapes.filter(o => o !== s && shown(o));
  if (s.closed && !intersParams(s, others).length) { if (!shift) { if (!quiet) toast(tr('Ce contour fermé ne croise rien : Maj+clic pour le supprimer.')); return false; } replaceShape(s, []); hoverEdge = null; renderSel(); draw(); return true; }
  const pieces = trimPieces(s, others, p);
  if (pieces === null) { if (!quiet) toast(tr('Il faut au moins deux intersections pour ajuster un contour fermé.')); return false; }
  const made = replaceShape(s, pieces.map(n => ({ nodes: n, closed: false }))); (made || []).forEach(m => trimMade.add(m.id)); trimMade.delete(s.id); hoverEdge = null; renderSel(); draw(); return true; }
/* rejoindre les morceaux laissés par Ajuster (bouts qui se touchent à 0,01 mm près), en quittant l'outil si l'option est cochée */
function trimJoinNow() { const ids = new Set([...trimMade].filter(id => S.shapes.some(x => x.id === id))); trimMade.clear(); if (!ids.size || !S.ui.trimJoin) return 0;
  const open = S.shapes.filter(x => !x.closed && x.nodes.length > 1 && shown(x) && editable(x)), tol = 0.01, E = x => [[x.nodes[0].x, x.nodes[0].y], [x.nodes[x.nodes.length - 1].x, x.nodes[x.nodes.length - 1].y]], par = open.map((_, i) => i), f = i => par[i] === i ? i : (par[i] = f(par[i]));
  for (let a = 0; a < open.length; a++) for (let b = a + 1; b < open.length; b++) { if (open[a].layer !== open[b].layer) continue; const A = E(open[a]), B = E(open[b]); if (A.some(u => B.some(v => Math.hypot(u[0] - v[0], u[1] - v[1]) <= tol))) par[f(a)] = f(b); }
  const G = new Map(); open.forEach((x, i) => { const r = f(i); if (!G.has(r)) G.set(r, []); G.get(r).push(x); }); let n = 0;
  for (const g of G.values()) { if (g.length < 2 || !g.some(x => ids.has(x.id))) continue; const r = joinNodes(g.map(x => x.nodes), tol, 'line'), gid = new Set(g.map(x => x.id)), at = S.shapes.indexOf(g[0]);
    const ns = refresh({ id: uid(), nodes: r.nodes, closed: r.closed, layer: g[0].layer, g: g[0].g }); if (ns.pts.length < 2) continue; S.shapes = S.shapes.filter(x => !gid.has(x.id)); S.shapes.splice(Math.min(at, S.shapes.length), 0, ns);
    for (const tp of S.tps) if (tp.shapeIds.some(id => gid.has(id))) tp.shapeIds = [...tp.shapeIds.filter(id => !gid.has(id)), ns.id]; gid.forEach(id => S.sel.delete(id)); n++; }
  if (n) { commit(); toast(trf('{n} vecteur(s) rejoint(s) après l’ajustement.', { n })); } return n; }
cv.addEventListener('pointerdown', e => {
  cv.focus({ preventScroll: true }); cv.setPointerCapture(e.pointerId); const [X, Y] = evPt(e); pointers.set(e.pointerId, [X, Y]); lastPtrType = e.pointerType;
  if (e.button === 0) { downHist.push({ xf: xfOn(), key: selKey(), tool: S.ui.tool }); if (downHist.length > 3) downHist.shift(); }
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s: S.view.s, ox: S.view.ox, oy: S.view.oy }; drag = null; return; }
  const p = [wx(X), wy(Y)], t = S.ui.tool;
  if (e.button === 1 || t === 'pan' || spaceDown) { drag = { mode: 'pan', X, Y, ox: S.view.ox, oy: S.view.oy }; cv.style.cursor = 'grabbing'; return; }
  if (e.button !== 0) return;
  if (X < RB || Y < RB) { if (X < RB && Y < RB) return; const axis = Y < RB ? 'y' : 'x'; S.guides[axis].push(axis === 'x' ? p[0] : p[1]); guideLk(axis); drag = { mode: 'guide', axis, i: S.guides[axis].length - 1 }; draw(); return; }
  if (t === 'select' && jtPick) { jtPickClick(p); return; }
  if (t === 'select' && arrCPick) { const q = snap(p), o = outXY(q[0], q[1]); S.ui.arrCx = +o[0].toFixed(3); S.ui.arrCy = +o[1].toFixed(3); arrCPick = false; snapMark = null; bindK(); toast(trf('Centre de la copie circulaire : X {x} · Y {y}.', { x: fr(o[0]), y: fr(o[1]) })); draw(); return; } /* 1.717 (issue 119) */
  if (t === 'select') {
    if (relVecPick) { relVecPickClick(p); return; } /* bouton « Sélectionner » d'un outil relief en attente */
    { const hs = relSwHandleAt(X, Y); if (hs) { drag = { mode: 'swEnd', it: hs.it, k: hs.k, r: hs.r, moved: false }; cv.style.cursor = 'grabbing'; return; } } /* bout d'une section du lissage */
    const ih = relHandleAt(X, Y) || imgHandleAt(X, Y);
    const xh = xfHandleAt(X, Y);
    if (xh) {
      const ss = selShapes(), orig = ss.map(s => [s, s.nodes.map(cloneNode), +s.rot || 0]), piv0 = PIV && PIV.key === selKey() ? PIV.p.slice() : null;
      if (xh.k === 'p') drag = { mode: 'pivot', moved: false };
      else if (xh.k === 'r') { const c = pivotPt().slice(); drag = { mode: 'srot', c, a0: Math.atan2(p[1] - c[1], p[0] - c[0]), orig, ra: orig.length ? shapeAng(orig[0][0]) : 0, ang: 0, moved: false }; cv.style.cursor = ROT_CUR; }
      else drag = { mode: 'sscale', h: xh, orig, piv0, moved: false, objs: alignObjs(), bb0: bbox(selShapes()) };
      draw(); return;
    }
    if (ih) { const im = ih.im; drag = ih.kind === 'iedge' ? { mode: 'iedge', im, sgn: ih.sgn, anchor: ih.anchor, w0: im.w, h0: im.h, zH0: +im.zH || 0, rel: !!ih.rel, p0: p } : ih.kind === 'irot' ? { mode: 'irot', im, rot0: im.rot || 0, a0: Math.atan2(p[1] - im.y, p[0] - im.x), rel: !!ih.rel } : { mode: 'iscale', im, sgn: ih.sgn, anchor: ih.anchor, w0: im.w, h0: im.h, zH0: +im.zH || 0, rel: !!ih.rel }; draw(); return; }
    if (relSwPick) { relSwClick(p); return; }
    const swKeep = curTab === 'relief' && (() => { const r = relCur(); return !!(r && r.gen && (r.gen.type === 'sweep' || r.gen.type === 'spin')); })(); /* lissage ouvert : choisir des vecteurs (rails, sections) sans fermer son panneau */ // lissage : point d'une section sur les rails
    if (relClipPick) { const hc = hitShape(p); if (hc && hc.closed) { S.sel.has(hc.id) ? S.sel.delete(hc.id) : S.sel.add(hc.id); renderSel(); relPanel(true); draw(); } else if (hc) toast(tr('Ce vecteur est ouvert : seuls les vecteurs fermés peuvent limiter un relief.')); return; } // choix des vecteurs qui limitent le relief
    const h = hitShape(p) || (!e.shiftKey ? hitSelInside(p) : null);
    if (h) {
      S.selDim = null; if (S.imgSel) { S.imgSel = null; renderImgPanel(); } if (S.relSel && !swKeep) { S.relSel = null; relPanel(); } const ids = groupIds(h), wasSel = S.sel.has(h.id) && !e.shiftKey;
      if (e.altKey) { ids.forEach(id => S.sel.delete(id)); renderSel(); draw(); return; } /* 1.645 (issue 92) : Alt+clic : retirer de la sélection */
      if (e.shiftKey) { const has = S.sel.has(h.id); ids.forEach(id => has ? S.sel.delete(id) : S.sel.add(id)); } else if (!S.sel.has(h.id)) { S.sel.clear(); ids.forEach(id => S.sel.add(id)); }
      renderSel(); drag = { mode: 'move', X0: X, Y0: Y, anc: moveAnchor(p), praw: p.slice(), p0: snap(p, S.sel), bb0: bbox(selShapes()), objs: alignObjs(), orig: selShapes().map(s => [s, s.nodes.map(cloneNode)]), moved: false, wasSel, piv0: PIV && PIV.key === selKey() ? PIV.p.slice() : null };
    } else {
      const dm = hitDim(p), gd = hitGuide(X, Y);
      RELBAR = null; const hi = !dm && !gd ? imgHit(p) : null, hr = !dm && !gd && !hi ? relHit(p) : null;
      const dpt = dimPtAt(p); if (dpt) { S.selDim = dpt.d.id; S.sel.clear(); renderSel(); drag = { mode: 'dimPt', id: dpt.d.id, key: dpt.key, moved: false }; draw(); return; }
      if (dm) { S.selDim = dm.id; S.sel.clear(); renderSel(); drag = { mode: 'dimMove', id: dm.id, moved: false }; }
      else if (gd) { drag = { mode: 'guide', axis: gd.axis, i: gd.i }; }
      else if (hi) { const was = S.imgSel === hi.id; if (!was) { IXF = false; selectImg(hi.id); } drag = { mode: 'imove', im: hi, off: [hi.x - p[0], hi.y - p[1]], toggleXf: was, X0: X, Y0: Y }; }
      else if (hr && !$('#tpWin').hidden) { tpRelPick(hr.id); }
      else if (hr && e.shiftKey && S.relSel && S.relSel !== hr.id) { relMulti.add(S.relSel); if (relMulti.has(hr.id)) relMulti.delete(hr.id); else relMulti.add(hr.id); selectRel(hr.id, true); toast(trf('{n} reliefs sélectionnés : alignez-les ou répartissez-les (Dessin › Aligner et répartir), ou groupez-les (Ctrl+G).', { n: relSelIds().length })); }
      else if (hr) { const G = relGrpOf(hr), inG = G && S.ui.relGrp === G.id && !S.relSel, was = inG || (!G && S.relSel === hr.id) || (G && S.relSel === hr.id); if (!was) { RXF = false; if (G && !(S.relSel === hr.id)) relGrpSel(G); else selectRel(hr.id); if (curTab !== 'relief') setTab('relief'); }
        const gm = G && S.ui.relGrp === G.id && !S.relSel ? relGrpMembers(G).filter(i => i !== hr).map(i => ({ it: i, x: i.x, y: i.y })) : null; /* 1.627 : groupe choisi : tous ses reliefs suivent ; relief choisi seul dans la liste : lui seul */
        drag = { mode: 'imove', im: hr, off: [hr.x - p[0], hr.y - p[1]], gx0: hr.x, gy0: hr.y, rel: true, toggleXf: was, X0: X, Y0: Y, gm }; if (!gm) relDragPrep(hr); }
      else { S.selDim = null; if (S.imgSel) { S.imgSel = null; renderImgPanel(); } if (S.relSel && !swKeep) { S.relSel = null; relPanel(); } if (!e.shiftKey && !e.altKey) S.sel.clear(); renderSel(); drag = { mode: 'band', sx0: X, sy0: Y, sx1: X, sy1: Y, w0: [wx(X), wy(Y)], alt: e.altKey }; }
    }
  } else if (t === 'nodes') nodesDown(p, e, X, Y);
  else if (['rect', 'ellipse', 'circle', 'polygon', 'slot'].includes(t)) { const q = snap(p); drag = { mode: t, p0: q, p1: q, shift: e.shiftKey }; }
  else if (t === 'poly') {
    const q = snap(p);
    if (!pen.length) penCont = penContAt(snapMark);
    if (penCont && pen.length > 1) { const sh = shapeById(penCont.sid), O = sh && (penCont.start ? sh.nodes[sh.nodes.length - 1] : sh.nodes[0]); if (O && Math.hypot(q[0] - O.x, q[1] - O.y) * S.view.s < 10) { finishPen(true); return; } }
    else if (!penCont && pen.length > 2 && Math.hypot(q[0] - pen[0].x, q[1] - pen[0].y) * S.view.s < 10) { finishPen(true); return; }
    const n = NODE(q[0], q[1]); pen.push(n); drag = { mode: 'pen', node: n, p0: q };
    if (penCont && pen.length === 1) toast(tr('Prolongement du vecteur sélectionné (glissez depuis ce point pour partir dans son axe). Pour un trait séparé : Échap, puis cliquez l’extrémité.'));
  } else if (t === 'arc') {
    const q = snap(p); arcSt.push(q);
    if (arcSt.length === 3) { const A = arcByMode(arcSt[0], arcSt[1], arcSt[2]), s = mkShape(A.nodes, false); arcSt = []; if (s) { S.sel.clear(); S.sel.add(s.id); renderSel(); commit(); cfFromArc(A, s); } }
  } else if (t === 'dim') { dimClick(p);
  } else if (t === 'measure') { const q = snap(p, null, { dim: true }); S.measure = { a: q, b: q }; drag = { mode: 'measure', X0: X, Y0: Y, p0: q, ra: snapRefOf(snapMark), rb: null }; } /* p0 : Ctrl (Cmd) = pas de 15° depuis le premier point, comme pour le tracé */
  else if (t === 'tabedit') tabDown(p);
  else if (t === 'text') {
    if (!S.font) { toast('Choisissez d’abord une police.'); act('fpGoto'); return; }
    if (!String(S.ui.text).trim()) { toast('Saisissez le texte à graver.'); return; }
    const m = txMode();
    if (m === 'between') { // texte entre deux courbes : 1er clic la base, 2e clic le haut
      const cs = hitEdge(p, 12); if (!cs) { toast(tr(textPick ? 'Cliquez la courbe du haut.' : 'Cliquez la courbe du bas (ligne de base), puis la courbe du haut.')); return; }
      if (!textPick) { textPick = cs.id; txUi(); draw(); toast(tr('Courbe du bas choisie : cliquez la courbe du haut.')); return; }
      const a = textPick; textPick = null; if (a === cs.id) { txUi(); toast(tr('Choisissez deux courbes différentes.')); return; }
      if (txMoveLive({ a, b: cs.id }, e)) return;
      const n = txCreate({ a, b: cs.id }); if (n) toast(trf('Texte placé entre les deux courbes ({n} contours, groupés).', { n })); return;
    }
    if (m !== 'line') {
      const cs = hitEdge(p, 12); if (!cs) { toast(tr('Cliquez sur une courbe ou un vecteur : ligne, arc, cercle, rectangle…')); return; }
      if (txMoveLive({ cid: cs.id, click: p.slice() }, e)) return;
      const n = txCreate({ cid: cs.id, click: p.slice() }); if (n) toast(trf('Texte placé sur la courbe ({n} contours, groupés) : les réglages le modifient en direct.', { n })); return;
    }
    if (txMoveLive({ at: snap(p) }, e)) return;
    const n = txCreate({ at: snap(p) }); if (n) toast(S.font.singleLine ? trf('Texte à trait unique créé ({n} traits, groupés) : usinez-le avec un profil « Sur la ligne ».', { n }) : trf('{n} contours de texte créés (groupés) : les réglages le modifient en direct.', { n }));
  } else if (t === 'dogbone') {
    const c = findCorner(p); if (!c) { toast('Aucun coin vif à cet endroit.'); return; }
    const D = +S.ui.dogDia; if (!(D > 0)) { toast('Indiquez le diamètre de la fraise.'); return; }
    const n = c.s.nodes.length; if (!segIsLine(c.s, (c.i - 1 + n) % n) || !segIsLine(c.s, c.i)) { toast('Dogbone et T-bone : seulement entre deux segments droits.'); return; }
    if (!applyDog(c.s, c.i, S.ui.dogKind === 'tbone' ? 'tbone' : 'dogbone', D)) { toast('Côtés trop courts pour ce diamètre.'); return; } hoverCorner = null; commit();
  } else if (t === 'chamfer' || t === 'fillet') {
    const c = findCorner(p), J = !c && findJunction(p); if (!c && !J) { toast('Aucun coin vif à cet endroit.'); return; }
    const v = t === 'chamfer' ? +S.ui.chamfer : +S.ui.fillet; if (!(v > 0)) { toast('Indiquez une valeur supérieure à 0.'); return; }
    if (J) { if (!cornerByJoin(J, t, v)) { toast(t === 'fillet' ? 'Rayon trop grand pour ce coin : réduisez-le.' : 'Distance trop grande pour ce coin : réduisez-la.'); return; } hoverCorner = null; commit(); toast(tr('Les deux vecteurs ont été joints pour faire le coin.')); }
    else {
    if (!applyCorner(c.s, c.i, t, v, 0.999)) { toast(t === 'fillet' ? 'Rayon trop grand pour ce coin : réduisez-le.' : 'Distance trop grande pour ce coin : réduisez-la.'); return; } hoverCorner = null; commit(); }
  } else if (t === 'trim') {
    trimDrag = { n: trimAt(p, false, e.shiftKey) ? 1 : 0 }; /* 1.606 : glisser sur d'autres portions les supprime aussi (une seule annulation pour le geste) */
  } else if (t === 'extend') { extClick(p); return;
  } else if (t === 'cut') {
    const s = hitEdge(p, 8); if (!s) { toast('Cliquez sur un vecteur.'); return; }
    const pieces = cutPieces(s, paramAt(s, p).u); if (!pieces) { toast('Impossible de couper à l’extrémité d’un vecteur ouvert.'); return; }
    replaceShape(s, pieces.map(n => ({ nodes: n, closed: false }))); renderSel(); commit(); toast(s.closed ? 'Contour ouvert à cet endroit.' : 'Vecteur coupé en deux.');
  }
  draw();
});
/* 1.581 : poignée de coin en proportions gardées : l'axe qui s'est aimanté (bord du brut, repère, point) donne l'échelle, sinon le plus grand des deux (avant : toujours le plus grand, l'accroche était perdue en diagonale) */
function sclPick(kx, ky, p, q, dxw, dyw, ax, ay) { const sx = Math.abs(q[0] - p[0]) > 1e-9, sy = Math.abs(q[1] - p[1]) > 1e-9, big = Math.abs(kx) > Math.abs(ky) ? kx : ky;
  if (sx && !sy) return kx; if (sy && !sx) return ky; if (sx && sy) { const rx = Math.abs(dxw) > 1e-9 ? (p[0] - ax) / dxw : kx, ry = Math.abs(dyw) > 1e-9 ? (p[1] - ay) / dyw : ky, r = Math.abs(rx) > Math.abs(ry) ? rx : ry; return Math.abs(kx - r) <= Math.abs(ky - r) ? kx : ky; } return big; }
// nœuds sélectionnés (plusieurs avec Maj ou un cadre)
function neSel() { const ne = S.ne; if (!ne) return []; if (ne.ms && ne.ms.size > 1) return [...ne.ms]; return ne.ni !== null && ne.ni !== undefined ? [ne.ni] : []; }
function neSetSel(list, primary) { const ne = S.ne; if (!ne) return; ne.h = null; ne.ms = new Set(list); ne.ni = list.length ? (primary !== undefined && list.includes(primary) ? primary : list[list.length - 1]) : null; ne.seg = null; }
// pas des flèches : réglable (Alt+flèche), 1 mm (1/16 po) par défaut, Maj ×10 ; Ctrl : pas fin selon le zoom (≈ 1 pixel de l'écran, arrondi à 1, 2 ou 5) ; Ctrl+Maj / Ctrl+Alt : alignement (1.662)
function nudgeStep(e) { const inch = UNIT.len === 'in', u = inch ? 25.4 : 1; let d;
  if (e.ctrlKey || e.metaKey) { const px = (e.shiftKey ? 10 : 1) / S.view.s / u, k = Math.pow(10, Math.floor(Math.log10(px))), m = px / k; d = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * k * u; }
  else { d = nudgeBase(); if (e.shiftKey) d *= 10; } NUDGE = d; return d; }
/* 1.662 (issue 97) : pas des flèches réglable (Alt+flèche ouvre la fenêtre, comme ArtCAM et Carveco), retenu par le navigateur ; Maj × 10, Ctrl : pas fin selon le zoom */
function nudgeBase() { let v = NaN; try { v = parseFloat(LS.get('copo.nudge')); } catch { } return v > 0 ? v : UNIT.len === 'in' ? 1.5875 : 1; }
function nudgeDlg() { const D = $('#nudgeDlg'); if (!D) return; const inch = UNIT.len === 'in', f = inch ? 25.4 : 1; $('#ndUnit').textContent = inch ? 'po' : 'mm'; const I = $('#ndStep'); I.value = String(+(nudgeBase() / f).toFixed(inch ? 4 : 3)).replace('.', ','); D.hidden = false; setTimeout(() => { I.focus(); I.select(); }, 0);
  const close = ok => { if (ok) { const v = parseFloat(String(I.value).replace(',', '.')) * f; if (v > 0 && v < 10000) { try { LS.set('copo.nudge', String(v)); } catch { } toast(trf('Pas des flèches : {d} (Maj : × 10).', { d: inch ? fr(v / 25.4, 4) + ' po' : fr(v, 3) + ' mm' })); } else { toast(tr('Indiquez une valeur supérieure à 0.')); return; } } D.hidden = true; I.blur(); };
  $('#ndOk').onclick = () => close(true); $('#ndCancel').onclick = () => close(false); I.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); close(true); } else if (e.key === 'Escape') { e.preventDefault(); close(false); } e.stopPropagation(); }; }
let NUDGE = 0, NUDGE_T = 0; const nudgeTell = () => { if (NUDGE === NUDGE_T) return; NUDGE_T = NUDGE; toast(trf('Pas fin des flèches (selon le zoom) : {d}', { d: UNIT.len === 'in' ? fr(NUDGE / 25.4, 4) + ' po' : fr(NUDGE, 3) + ' mm' })); };
function neMove(dx, dy) { const s = S.ne && shapeById(S.ne.sid), L = neSel(); if (!s || !L.length) return false; for (const i of L) { const n = s.nodes[i]; if (n) { n.x += dx; n.y += dy; } } refresh(s); return true; }
function nodesDown(p, e, X, Y) {
  const tol = 7 / S.view.s, s = S.ne && shapeById(S.ne.sid);
  if (s) {
    for (const h of visibleHandles(s)) if (hyp(h.p, p) < tol && h.w === 'arc') { S.ne.h = null; S.ne.seg = h.i; S.ne.ni = null; S.ne.ms = null; syncNe(); drag = { mode: 'arcctl', s, k: h.i, moved: false, X0: X, Y0: Y, off: [h.p[0] - p[0], h.p[1] - p[1]] }; draw(); return; }
    for (const h of visibleHandles(s)) if (hyp(h.p, p) < tol && h.w !== 'arc') { S.ne.h = { i: h.i, w: h.w }; syncNe(); drag = { mode: 'handle', s, i: h.i, w: h.w, alt: e.altKey, moved: false, X0: X, Y0: Y, off: [h.p[0] - p[0], h.p[1] - p[1]] }; draw(); return; }
    let bi = -1, bd = tol; s.nodes.forEach((n, i) => { const d = Math.hypot(n.x - p[0], n.y - p[1]); if (d < bd) { bd = d; bi = i; } });
    if (bi >= 0) {
      const cur = neSel();
      if (e.shiftKey) { const set = new Set(cur); if (set.has(bi)) set.delete(bi); else set.add(bi); neSetSel([...set], set.has(bi) ? bi : undefined); draw(); return; }
      if (!cur.includes(bi)) neSetSel([bi]); else { S.ne.ni = bi; S.ne.h = null; }
      const L = neSel(); drag = { mode: 'node', X0: X, Y0: Y, s, i: bi, ids: L, orig: L.map(i => [s.nodes[i].x, s.nodes[i].y]), p0: [s.nodes[bi].x, s.nodes[bi].y], moved: false }; return;
    }
    if (edgeDist(s, p) < tol) { S.ne.h = null; const u = paramAt(s, p).u; S.ne.seg = Math.min(nseg(s) - 1, Math.floor(u)); S.ne.ni = null; S.ne.ms = null; return; }
    const h0 = hitEdge(p, 7);
    if (!h0 || h0.id === s.id) { drag = { mode: 'nband', sx0: X, sy0: Y, sx1: X, sy1: Y, w0: [wx(X), wy(Y)], add: e.shiftKey, s }; return; }
  }
  const h = hitShape(p);
  if (h) { S.ne = { sid: h.id, ni: null, seg: null }; S.sel.clear(); S.sel.add(h.id); renderSel(); }
  else { S.ne = null; S.sel.clear(); renderSel(); }
}
let NE_HOV = null; cv.addEventListener('pointerleave', () => { NE_HOV = null; });
cv.addEventListener('pointermove', e => {
  const [X, Y] = evPt(e); if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [X, Y]);
  if (pinch && pointers.size === 2) { const [a, b] = [...pointers.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const s = Math.max(0.05, Math.min(200, pinch.s * d / pinch.d)); const wx0 = (pinch.c[0] - pinch.ox) / pinch.s, wy0 = (pinch.oy - pinch.c[1]) / pinch.s; S.view.s = s; S.view.ox = c[0] - wx0 * s; S.view.oy = c[1] + wy0 * s; draw(); return; }
  const p = [wx(X), wy(Y)], t = S.ui.tool, D = drag; NE_HOV = t === 'nodes' ? p : null; // 1.613 : point sous la souris (raccourcis de l'outil Nœuds, comme Aspire)
  if (!D && t === 'text') txGhostReq(p);
  if (D) {
    if (D.mode === 'pan') { S.view.ox = D.ox + X - D.X; S.view.oy = D.oy + Y - D.Y; draw(); return; }
    if (D.mode === 'swEnd') { relSwDragMove(D, p); return; }
    if (D.mode === 'guide') { const q = snap(p); S.guides[D.axis][D.i] = D.axis === 'x' ? q[0] : q[1]; setCoords(q, 'repère'); draw(); return; }
    if (D.mode === 'imove' || D.mode === 'iscale' || D.mode === 'irot' || D.mode === 'iedge') { if (D.mode === 'imove' && !D.moved && D.X0 !== undefined && Math.hypot(X - D.X0, Y - D.Y0) < DRAG_MIN()) return; imgDragMove(D, p, e); return; }
    if (D.mode === 'tabline') { D.cur = (e.shiftKey ? (() => { const d = sub(p, D.start), an = Math.round(Math.atan2(d[1], d[0]) / (Math.PI / 12)) * Math.PI / 12, l = Math.hypot(d[0], d[1]); return [D.start[0] + l * Math.cos(an), D.start[1] + l * Math.sin(an)]; })() : p); D.pts = hyp(D.start, D.cur) * S.view.s >= 5 ? tabLineHits(D.tp, D.start, D.cur) : []; draw(); return; }
    if (D.mode === 'tabdrag') { const pr = projectOnLoops(D.tp.loops, p); if (pr) { D.tp.p.tabPts[D.idx] = [pr.x, pr.y]; if (D.tp.tabs && D.tp.tabs[D.idx]) D.tp.tabs[D.idx] = { x: pr.x, y: pr.y, a: pr.a }; if (hyp(p, D.start) * S.view.s > 3) D.moved = true; draw(); } return; }
    if (D.mode === 'pivot') { const q = snap(p); PIV = { key: selKey(), p: q }; D.moved = true; const o = outXY(q[0], q[1]); setCoords(q, tr('Pivot') + ' ' + fr(o[0]) + ' / ' + fr(o[1])); rotSync(); draw(); return; }
    if (D.mode === 'srot') { let ang = (Math.atan2(p[1] - D.c[1], p[0] - D.c[0]) - D.a0) * 180 / Math.PI; ang = normDeg(ang); const r0 = D.ra || 0; { const q = rotStep(e); if (q) ang = normDeg(Math.round((r0 + ang) / q) * q - r0); } /* Maj seule : 15° aussi (habitude Mac, Illustrator…) */ // Ctrl : angle absolu par 15° (0, 15, 30…), Ctrl + Maj : par 1°
    const f = rotPts(D.c, ang); for (const [s, o] of D.orig) { s.nodes = o.map(cloneNode); transformShape(s, f); } D.ang = ang; D.moved = D.moved || Math.abs(ang) > 1e-9; setCoords(p, tr('Angle') + ' ' + fDeg(normDeg(r0 + ang))); draw(); return; }
    if (D.mode === 'sscale' && D.h.deg) { const h = D.h, a = h.deg * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), L = v => [v[0] * c + v[1] * sn, -v[0] * sn + v[1] * c], Wf = v => [v[0] * c - v[1] * sn, v[0] * sn + v[1] * c], q = L(snap(p, S.sel)), ax = h.la[0], ay = h.la[1], dxw = h.lw[0] - ax, dyw = h.lw[1] - ay;
      let kx = h.cx && Math.abs(dxw) > 1e-9 ? (q[0] - ax) / dxw : 1, ky = h.cy && Math.abs(dyw) > 1e-9 ? (q[1] - ay) / dyw : 1;
      if (h.cx && h.cy && ($('#selLock').checked !== e.shiftKey)) { const pl = L(p); kx = ky = sclPick(kx, ky, pl, q, dxw, dyw, ax, ay); }
      if (e.ctrlKey || e.metaKey) { const rd = (k, d) => Math.abs(d) > 1e-9 ? Math.sign(k || 1) * Math.max(1, Math.round(Math.abs(k * d))) / Math.abs(d) : k; if (h.cx) kx = rd(kx, dxw); if (h.cy) ky = rd(ky, dyw); }
      const cl = v => Math.abs(v) < 1e-3 ? (v < 0 ? -1e-3 : 1e-3) : v; kx = cl(kx); ky = cl(ky);
      const f = v => { const u = L(v); return Wf([ax + (u[0] - ax) * kx, ay + (u[1] - ay) * ky]); };
      for (const [s, o] of D.orig) { s.nodes = o.map(cloneNode); transformShape(s, f); }
      if (D.piv0) PIV = { key: selKey(), p: f(D.piv0) };
      D.moved = true; setCoords(p, fr(Math.abs((h.cx ? dxw * kx : 0) || (dyw * ky))) + ' mm'); draw(); return; }
    if (D.mode === 'sscale') {
      const h = D.h, q = snap(p, S.sel), ax = h.a[0], ay = h.a[1], dxw = h.w[0] - ax, dyw = h.w[1] - ay;
      if (!snapMark || ['gd', 'on', 'stkL', 'free', 'hor', 'ver', 'ext'].includes(snapMark.k)) { /* 1.736 (issue 101) : le bord tiré s'aimante aux bords des autres vecteurs, du brut et des repères */ const b0 = D.bb0, ex = h.cx ? edgeAlign(p[0], 0, b0, altHeld ? null : D.objs) : null, ey = h.cy ? edgeAlign(p[1], 1, b0, altHeld ? null : D.objs) : null; if (ex) q[0] = ex.v; if (ey) q[1] = ey.v; if (ex || ey) snapMark = alignMark(ex, ey, { x0: q[0], x1: q[0], y0: q[1], y1: q[1] }, 0, 0); }
      let kx = h.cx && Math.abs(dxw) > 1e-9 ? (q[0] - ax) / dxw : 1, ky = h.cy && Math.abs(dyw) > 1e-9 ? (q[1] - ay) / dyw : 1;
      if (h.cx && h.cy && ($('#selLock').checked !== e.shiftKey)) { kx = ky = sclPick(kx, ky, p, q, dxw, dyw, ax, ay); }
      if (e.ctrlKey || e.metaKey) { const rd = (k, d) => Math.abs(d) > 1e-9 ? Math.sign(k || 1) * Math.max(1, Math.round(Math.abs(k * d))) / Math.abs(d) : k; if (h.cx && h.cy && kx === ky) kx = ky = rd(kx, Math.max(Math.abs(dxw), Math.abs(dyw))); else { if (h.cx) kx = rd(kx, dxw); if (h.cy) ky = rd(ky, dyw); } }
      const cl = v => Math.abs(v) < 1e-3 ? (v < 0 ? -1e-3 : 1e-3) : v; kx = cl(kx); ky = cl(ky);
      const f = v => [ax + (v[0] - ax) * kx, ay + (v[1] - ay) * ky];
      for (const [s, o] of D.orig) { s.nodes = o.map(cloneNode); transformShape(s, f); }
      if (D.piv0) PIV = { key: selKey(), p: f(D.piv0) };
      D.moved = true; const b = bbox(selShapes()); setCoords(q, fr(b.w) + ' × ' + fr(b.h) + ' mm'); draw(); return;
    }
    if (D.mode === 'move' && !D.moved && D.X0 !== undefined && Math.hypot(X - D.X0, Y - D.Y0) < DRAG_MIN()) return; // un clic avec un léger tremblement ne déplace rien
    if (D.mode === 'move') { let dx, dy, q; if (D.anc) { q = snap([D.anc[0] + p[0] - D.praw[0], D.anc[1] + p[1] - D.praw[1]], S.sel); dx = q[0] - D.anc[0]; dy = q[1] - D.anc[1]; } else { q = snap(p, S.sel); const r0 = snapMark && snapMark.k !== 'gd' ? D.praw : D.p0; dx = q[0] - r0[0]; dy = q[1] - r0[1]; } /* issue 101 : accroché à un vecteur, c'est le point saisi qui arrive sur la cible (avant, le décalage de l'accroche au départ, souvent la grille, restait) */ /* l'objet saisi par un de ses points : c'est ce point qui s'accroche */ if (!snapMark || ['gd', 'on', 'stkL', 'free', 'hor', 'ver', 'ext'].includes(snapMark.k)) { const pm = snapMark, al = moveAlign(D.bb0, p[0] - D.praw[0], p[1] - D.praw[1], altHeld ? null : D.objs); if (al[2]) { dx = al[3] ? al[0] : dx; dy = al[4] ? al[1] : dy; if (!al[3] || !al[4]) { /* un seul axe aligné : l'autre garde l'accroche d'avant */ } } else snapMark = pm; } /* 1.736 (issue 101) : les bords du cadre s'alignent aussi sur les autres vecteurs (bord à bord, haut, bas, centre), avant l'accroche faible du point saisi (sur le tracé, grille) ; Alt : sans les autres vecteurs */ if (e.shiftKey || e.ctrlKey || e.metaKey) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; snapMark = null; } /* 1.645 (issue 92) : Maj ou Ctrl : déplacement horizontal ou vertical seulement */ for (const [s, o] of D.orig) { s.nodes = o.map(cloneNode); transformShape(s, v => [v[0] + dx, v[1] + dy]); } if (D.piv0) PIV = { key: selKey(), p: [D.piv0[0] + dx, D.piv0[1] + dy] }; D.moved = D.moved || Math.abs(dx) + Math.abs(dy) > 1e-9; setCoords(q, 'Δ ' + fr(dx) + ' / ' + fr(dy)); draw(); return; }
    if (D.mode === 'band') { D.sx1 = X; D.sy1 = Y; bandSync(D); draw(); return; }
    if (D.mode === 'node' && !D.moved && D.X0 !== undefined && Math.hypot(X - D.X0, Y - D.Y0) < DRAG_MIN()) return;
    if (D.mode === 'node') { let q = snap(p, new Set([D.s.id]), { ext: true, own: D.s, moving: D.ids });
      if (e.shiftKey || e.ctrlKey || e.metaKey) { /* 1.717 (issue 120) : Maj = horizontal ou vertical ; Ctrl = dans le sens du tracé (vers le nœud voisin, avant ou après) ; un point accroché est projeté sur cette direction */
        const raw = sub(p, D.p0); let u; if (e.shiftKey) u = Math.abs(raw[0]) >= Math.abs(raw[1]) ? [1, 0] : [0, 1];
        else { /* 1.731 (issue 120) : le long d'une ligne, dans son prolongement ; sur un arc, le nœud glisse sur le cercle (l'arc s'allonge ou raccourcit) ; sur une courbe de Bézier, le long de sa poignée (tangente) */
          const N = D.s.nodes, L = N.length, k = D.i, cl = D.s.closed, c = [], one = D.ids.length === 1; if (one && !D.b0) { D.b0 = N.map(n => n.b); D.h0 = N.map(n => ({ i: n.i ? n.i.slice() : null, o: n.o ? n.o.slice() : null })); }
          for (const j of [k - 1, k + 1]) { if (!cl && (j < 0 || j >= L)) continue; const jj = (j + L) % L, o = D.ids.indexOf(jj) >= 0 ? D.orig[D.ids.indexOf(jj)] : [N[jj].x, N[jj].y], sg = j < k ? jj : k;
            if (one && isArcB(D.b0[sg])) { const A = j < k ? arcOfB(o, D.p0, D.b0[sg]) : arcOfB(D.p0, o, D.b0[sg]); if (A && A.r > 1e-9) { c.push({ u: nrm([-(D.p0[1] - A.y), D.p0[0] - A.x]), arc: { A, sg, end: j < k, o } }); continue; } }
            const h = one ? (j < k ? D.h0[k].i : D.h0[k].o) : null; if (h && Math.hypot(h[0], h[1]) > 1e-9) { c.push({ u: nrm(h) }); continue; }
            const v = sub(o, D.p0); if (Math.hypot(v[0], v[1]) > 1e-9) c.push({ u: nrm(v) }); }
          const best = c.length ? c.reduce((b, v) => Math.abs(v.u[0] * raw[0] + v.u[1] * raw[1]) > Math.abs(b.u[0] * raw[0] + b.u[1] * raw[1]) ? v : b) : { u: [1, 0] }; u = best.u; D.arcK = best.arc || null; }
        const src = snapMark && snapMark.k !== 'gd' ? q : p;
        if (!e.shiftKey && D.arcK) { const { A, sg, end, o } = D.arcK, v = sub(src, [A.x, A.y]), lv = Math.hypot(v[0], v[1]) || 1; q = [A.x + v[0] / lv * A.r, A.y + v[1] / lv * A.r];
          const P0 = end ? o : q, P3 = end ? q : o; let d = Math.atan2(P3[1] - A.y, P3[0] - A.x) - Math.atan2(P0[1] - A.y, P0[0] - A.x); const TP = 2 * Math.PI; if (A.sw > 0) { while (d <= 1e-6) d += TP; while (d > TP) d -= TP; } else { while (d >= -1e-6) d -= TP; while (d < -TP) d += TP; } d = Math.max(-TP + 0.02, Math.min(TP - 0.02, d)); D.s.nodes[sg].b = Math.tan(d / 4); D.bSet = sg; }
        else { if (D.bSet !== undefined && D.b0) { const n = D.s.nodes[D.bSet]; if (isArcB(D.b0[D.bSet])) n.b = D.b0[D.bSet]; D.bSet = undefined; } const l = (src[0] - D.p0[0]) * u[0] + (src[1] - D.p0[1]) * u[1]; q = [D.p0[0] + u[0] * l, D.p0[1] + u[1] * l]; } if (!(snapMark && snapMark.k !== 'gd')) snapMark = { p: q.slice(), k: e.shiftKey ? (u[0] ? 'hor' : 'ver') : 'tan', from: D.p0 }; else snapMark = { ...snapMark, p: q.slice() }; }
      if (!(e.shiftKey || e.ctrlKey || e.metaKey) && D.bSet !== undefined && D.b0) { const n = D.s.nodes[D.bSet]; if (isArcB(D.b0[D.bSet])) n.b = D.b0[D.bSet]; D.bSet = undefined; }
      const dx = q[0] - D.p0[0], dy = q[1] - D.p0[1]; D.ids.forEach((i, k) => { const n = D.s.nodes[i]; if (n) { n.x = D.orig[k][0] + dx; n.y = D.orig[k][1] + dy; } }); refresh(D.s); D.moved = true; setCoords(q, D.ids.length > 1 ? 'Δ ' + fr(dx) + ' / ' + fr(dy) : ''); draw(); return; }
    if (D.mode === 'nband') { D.sx1 = X; D.sy1 = Y; bandSync(D); draw(); return; }
    if (D.mode === 'handle' && !D.moved && D.X0 !== undefined && Math.hypot(X - D.X0, Y - D.Y0) < 3) return;
    if (D.mode === 'arcctl') { // point de contrôle d'un arc : l'arc passe par le pointeur, ses extrémités restent en place
      if (!D.moved && Math.hypot(X - D.X0, Y - D.Y0) < 3) return; const s = D.s, n = s.nodes.length, a = s.nodes[D.k], b2 = s.nodes[(D.k + 1) % n], m = snap([p[0] + D.off[0], p[1] + D.off[1]], new Set([s.id]), { own: s, moving: [] }), nb = bOf3([a.x, a.y], m, [b2.x, b2.y]);
      if (nb != null && Math.abs(nb) < 1e3) { a.b = nb; ARC_H.delete(a); refresh(s); const A = segOf(s, D.k).arc; if (A) setCoords(m, trf('Arc : rayon {r}', { r: UNIT.len === 'in' ? fr(A.r / 25.4, 4) + ' po' : fr(A.r, 3) + ' mm' })); }
      D.moved = true; syncNe(); draw(); return; }
    if (D.mode === 'handle') { const n = D.s.nodes[D.i], raw = [p[0] + (D.off ? D.off[0] : 0), p[1] + (D.off ? D.off[1] : 0)];
      let q, v; if (e.shiftKey) { const dx = raw[0] - n.x, dy = raw[1] - n.y, hz = Math.abs(dx) >= Math.abs(dy); v = hz ? [dx, 0] : [0, dy]; q = [n.x + v[0], n.y + v[1]]; snapMark = { p: q.slice(), k: hz ? 'hor' : 'ver', from: [n.x, n.y] }; } // Maj : poignée horizontale ou verticale par rapport au nœud
      else if (e.ctrlKey || e.metaKey) { /* 1.645 (issue 92) : Ctrl : poignée dans le prolongement de ce qui arrive de l'autre côté du nœud (courbe tangente à la ligne ou à la courbe voisine) */
        const N = D.s.nodes, k = D.i, L = N.length, cl = D.s.closed, oth = D.w === 'o' ? (n.i ? [n.x + n.i[0], n.y + n.i[1]] : (k > 0 || cl) ? [N[(k - 1 + L) % L].x, N[(k - 1 + L) % L].y] : null) : (n.o ? [n.x + n.o[0], n.y + n.o[1]] : (k < L - 1 || cl) ? [N[(k + 1) % L].x, N[(k + 1) % L].y] : null);
        if (oth && hyp(oth, [n.x, n.y]) > 1e-9) { const d = nrm(sub([n.x, n.y], oth)), l = Math.max(0.01, (raw[0] - n.x) * d[0] + (raw[1] - n.y) * d[1]); v = [d[0] * l, d[1] * l]; q = [n.x + v[0], n.y + v[1]]; snapMark = { p: q.slice(), k: 'tan' }; } else { q = raw; v = [raw[0] - n.x, raw[1] - n.y]; } }
      else { q = snap(raw, new Set([D.s.id]), { ext: true, own: D.s, moving: [] }); v = [q[0] - n.x, q[1] - n.y]; } n[D.w] = v; setCoords(q, tr('Poignée')); const ow = D.w === 'i' ? 'o' : 'i', N0 = D.s.nodes.length, owArc = ow === 'o' ? isArcB(n.b) : isArcB(D.s.nodes[(D.i - 1 + N0) % N0].b); if (owArc) { } else if (n.sm && !D.alt && !e.altKey && n[ow]) { if (n.sym) n[ow] = [-v[0], -v[1]]; else { const L = Math.hypot(n[ow][0], n[ow][1]), u = nrm(v); n[ow] = [-u[0] * L, -u[1] * L]; } } else if (e.altKey || D.alt) { n.sm = false; delete n.sym; } refresh(D.s); D.moved = true; syncNe(); draw(); return; }
    if (D.mode === 'pen' && penCont && D.node === pen[0]) { const d = penCont.dir, v = [p[0] - D.p0[0], p[1] - D.p0[1]], l = v[0] * d[0] + v[1] * d[1]; if (Math.hypot(v[0], v[1]) * S.view.s > DRAG_MIN() + 4 && l > 0) { penCont.len = l; } else penCont.len = null; draw(); return; }
    if (D.mode === 'pen') { const v = [p[0] - D.p0[0], p[1] - D.p0[1]]; if (Math.hypot(v[0], v[1]) * S.view.s > DRAG_MIN() + 4) { D.node.o = v; D.node.i = [-v[0], -v[1]]; D.node.sm = true; } else { D.node.o = null; D.node.i = null; D.node.sm = false; } draw(); return; } // petit tremblement au clic : point anguleux, pas de poignée
    if (D.mode === 'measure') { let q = snap(p, null, { dim: true }); D.rb = snapRefOf(snapMark); if (e.shiftKey) { const a = S.measure.a, hz = Math.abs(q[0] - a[0]) >= Math.abs(q[1] - a[1]); q = hz ? [q[0], a[1]] : [a[0], q[1]]; snapMark = { p: q.slice(), k: hz ? 'hor' : 'ver', from: a }; D.rb = null; } /* 1.656 (issue 101) : Maj = mesure horizontale ou verticale */ S.measure.b = q; S.measure.ra = D.ra; S.measure.rb = D.rb; if (Math.hypot(X - D.X0, Y - D.Y0) > 3) D.moved = true; measHov = null; measUi(); draw(); return; }
    if (D.mode === 'dimPt') { const d = S.dims.find(x => x.id === D.id); if (d) { const q = snap(p, null, { dim: true }), rk = { a: 'ra', b: 'rb', c: 'rc' }[D.key], r = snapRefOf(snapMark); d[D.key] = q; if (r) d[rk] = r; else delete d[rk]; hover = q; D.moved = true; } draw(); return; }
    if (D.mode === 'dimMove') { const d = S.dims.find(x => x.id === D.id); if (d) { dimSetPos(d, p); D.moved = true; } draw(); return; }
    if (['rect', 'ellipse', 'circle', 'polygon', 'slot'].includes(D.mode)) { D.p1 = snap(p); D.shift = e.shiftKey; D.ctr = e.ctrlKey || e.metaKey; const q = D.p1, a = D.p0; setCoords(q, D.mode === 'slot' ? (() => { const g = slotFromDrag(D); return g ? fr(g.w) + ' × ' + fr(g.h) + ' mm · ' + fr(g.rot) + '°' : ''; })() : D.mode === 'circle' || D.mode === 'polygon' ? 'R ' + fr(hyp(q, a)) + ' mm' : fr(Math.abs(q[0] - a[0])) + ' × ' + fr(Math.abs(q[1] - a[1])) + ' mm'); draw(); return; }
  }
  if (['poly', 'rect', 'ellipse', 'circle', 'polygon', 'slot', 'text', 'arc', 'dim', 'measure'].includes(t)) {
    const q = t === 'dim' && dimPlacing() ? (snapMark = null, p.slice()) : t === 'dim' || t === 'measure' ? snap(p, null, { dim: true }) : snap(p); hover = q; if (t === 'measure') { const h = segAt(p), k = h ? h.s.id + ':' + h.g : '', o = measHov ? measHov.sid + ':' + measHov.g : ''; if (k !== o) { measHov = h ? { sid: h.s.id, g: h.g } : null; measUi(); } }
    if (pen.length) { const l = pen[pen.length - 1]; setCoords(q, fr(Math.hypot(q[0] - l.x, q[1] - l.y)) + ' mm · ' + fr(Math.atan2(q[1] - l.y, q[0] - l.x) * 180 / Math.PI, 1) + '°'); }
    else if (arcSt.length === 1 || dimSt.length === 1) { const a = (arcSt[0] || dimSt[0]); setCoords(q, fr(hyp(a, q)) + ' mm'); }
    else setCoords(q);
    draw(); return;
  }
  if (t === 'chamfer' || t === 'fillet' || t === 'dogbone') { hoverCorner = findCorner(p) || (t !== 'dogbone' ? findJunction(p) : null); draw(); }
  if (t === 'trim') { if (trimDrag && (e.buttons & 1)) { if (trimAt(p, true, e.shiftKey)) trimDrag.n++; return; } const s = hitEdge(p, 8); hoverEdge = s ? edgePortion(s, p) : null; draw(); }
  if (t === 'extend') extHover(p);
  if (t === 'select' && !spaceDown) cv.style.cursor = (relSwHandleAt(X, Y) ? 'grab' : '') || xfCursor(X, Y) || imgCursor(X, Y) || 'default';
  cenHint = [];
  if (t === 'select' && jtPick) { const h = jtHit(p); JT.hov = h; cv.style.cursor = h ? 'pointer' : 'crosshair'; setCoords(p); draw(); return; }
  if (t === 'select' && arrCPick) { const q = snap(p); cv.style.cursor = 'crosshair'; setCoords(q, tr('Centre')); draw(); return; }
  if (t === 'select' && !spaceDown && S.sel.size && !relVecPick && !relSwPick) { /* 1.717 (issue 120) : survol d'un nœud, milieu ou centre de la sélection : repère d'accroche (c'est ce point qui s'accrochera au déplacement) */
    const a = moveAnchor(p); if (a) { const C = getSnapCache(); let k = 'end'; for (const c of C.pts) if (c.ids.some(id => S.sel.has(id)) && hyp(c.p, a) < 1e-6) { k = c.k === 'int' ? 'end' : c.k; break; } if (!snapMark || hyp(snapMark.p, a) > 1e-9 || snapMark.k !== k) { snapMark = { p: a.slice(), k }; draw(); } cv.style.cursor = 'move'; setCoords(a); return; } }
  if (snapMark) { snapMark = null; draw(); }
  setCoords(p);
});
function endPointer(e) {
  pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null; if (trimDrag) { if (trimDrag.n) commit(); trimDrag = null; }
  const D = drag; drag = null; if (!D) return;
  const [X, Y] = evPt(e);
  if (D.mode === 'pan') cv.style.cursor = restCursor();
  else if (D.mode === 'swEnd') { cv.style.cursor = 'default'; relSwDragEnd(D); }
  else if (D.mode === 'guide') { if (X < RB || Y < RB || X > W || Y > H) guideDel(D.axis, D.i); renderGuides(); commit(false); }
  else if (D.mode === 'move') { if (D.moved) { commit(); renderSel(); } else if (D.wasSel) { S.xf = !xfOn(); S.xfKey = selKey(); draw(); } }
  else if (D.mode === 'pivot') { rotSync(); draw(); }
  else if (D.mode === 'srot') { cv.style.cursor = ROT_CUR; if (D.moved) { for (const [s, , r0] of D.orig) s.rot = normDeg(r0 + D.ang); commit(); renderSel(); } }
  else if (D.mode === 'sscale') { if (D.moved) { commit(); renderSel(); } }
  else if (D.mode === 'tabline') tabLineEnd(D);
  else if (D.mode === 'tabdrag') { if (!D.moved) D.tp.p.tabPts.splice(D.idx, 1); tabChanged(D.tp); }
  else if (D.mode === 'imove' || D.mode === 'iscale' || D.mode === 'irot' || D.mode === 'iedge') { if (D.rel) { relDragEnd(); if (D.moved) { relGenFollowEnd(D, D.im); relBump(); relDirty = true; commit(false); draw(); } else { if (D.toggleXf) { RXF = !RXF; draw(); } relBarShow('cw', X, Y); } relPanel(); } else { if (D.moved) commit(false); else if (D.toggleXf) { IXF = !IXF; draw(); } renderImgPanel(); } }
  else if (D.mode === 'node' || D.mode === 'handle' || D.mode === 'arcctl') { if (D.moved) commit(); }
  else if (D.mode === 'nband') { bandSync(D);
    if (Math.abs(D.sx1 - D.sx0) + Math.abs(D.sy1 - D.sy0) <= 4) { if (!D.add) { S.ne = null; S.sel.clear(); renderSel(); } }
    else { const x0 = wx(Math.min(D.sx0, D.sx1)), x1 = wx(Math.max(D.sx0, D.sx1)), y0 = wy(Math.max(D.sy0, D.sy1)), y1 = wy(Math.min(D.sy0, D.sy1)); const inR = []; D.s.nodes.forEach((n, i) => { if (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1) inR.push(i); }); neSetSel(D.add ? [...new Set([...neSel(), ...inR])] : inR); }
    syncNe();
  }
  else if (D.mode === 'band') { bandSync(D);
    const a = [wx(Math.min(D.sx0, D.sx1)), wy(Math.max(D.sy0, D.sy1))], b = [wx(Math.max(D.sx0, D.sx1)), wy(Math.min(D.sy0, D.sy1))];
    const touch = D.sx1 < D.sx0; // tiré vers la gauche : tout ce que le cadre touche ; vers la droite : ce qui est entièrement dedans
    const picked = s => { if (touch) return ptsTouchRect(s.pts, s.closed, a[0], a[1], b[0], b[1]); const bb = bbox([s]); return bb.x0 >= a[0] && bb.x1 <= b[0] && bb.y0 >= a[1] && bb.y1 <= b[1]; };
    if (Math.abs(D.sx1 - D.sx0) + Math.abs(D.sy1 - D.sy0) > 4) for (const s of S.shapes) if (editable(s) && picked(s)) groupIds(s).forEach(id => D.alt ? S.sel.delete(id) : S.sel.add(id)); /* Alt : le cadre retire de la sélection */
    renderSel();
  }
  else if (['rect', 'ellipse', 'circle', 'polygon', 'slot'].includes(D.mode)) { const tmp = previewShape(D); if (tmp && tmp.pts.length > 2) { const s = mkShape(tmp.nodes, true); if (s) { S.sel.clear(); S.sel.add(s.id); renderSel(); commit(); cfFromDrag(D, s); } } }
  else if (D.mode === 'measure') { if (!D.moved) { S.measure = null; const h = segAt([wx(X), wy(Y)]); measPick = h ? { sid: h.s.id, g: h.g } : null; } measUi(); }
  else if (D.mode === 'dimMove') { if (D.moved) commit(false); }
  else if (D.mode === 'dimPt') { hover = null; snapMark = null; if (D.moved) commit(false); draw(); }
  snapMark = null; cenHint = []; draw();
}
$('#cw').addEventListener('contextmenu', e => { if (e.target.closest('input, select, textarea')) return; e.preventDefault(); if (lastPtrType === 'touch' || pointers.size > 1) return; if (e.target === cv && S.ui.tool === 'select' && !pen.length && !arcSt.length && !dimSt.length && !drag) { cm2D(e); return; } rightClick(); });
cv.addEventListener('pointerup', endPointer); cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('pointerleave', () => { hover = null; if (txGhost) { txGhost = null; txGhP = null; } if (!drag) { hoverCorner = null; hoverEdge = null; snapMark = null; cenHint = []; draw(); } });
cv.addEventListener('dblclick', e => {
  const [X, Y] = evPt(e), p = [wx(X), wy(Y)];
  if (S.ui.tool === 'select' && !hitShape(p)) { const gd = hitGuide(X, Y, true); if (gd) { guideOpen(gd); return; } }
  if (S.ui.tool === 'select' && !hitShape(p)) { const hr = relHit(p); if (hr && !imgHit(p)) { selectRel(hr.id); setTab('relief'); return; } }
  if (DBL_TOOLS.includes(S.ui.tool) && X > RB && Y > RB) {
    const h = hitShape(p);
    if (h) {
      const first = downHist.length >= 2 ? downHist[downHist.length - 2] : null;
      if (S.ui.tool === 'select' && first && first.tool === 'select' && first.xf && first.key.split(',').includes(h.id)) { S.sel.clear(); S.sel.add(h.id); S.xf = false; setTool('nodes'); renderSel(); dRefresh(); toast(tr('Édition des nœuds : glissez les nœuds et les poignées. Clic droit ou Échap pour revenir à la sélection.')); draw(); return; }
      if (S.ui.tool !== 'select') setTool('select');
      if (S.imgSel) { S.imgSel = null; renderImgPanel(); }
      S.selDim = null; S.sel.clear(); groupIds(h).forEach(id => S.sel.add(id)); S.xf = true; S.xfKey = selKey(); drag = null;
      renderSel(); dRefresh(); draw(); return;
    }
  }
  if (S.ui.tool === 'poly' && pen.length) { while (pen.length > 1 && Math.hypot(pen[pen.length - 1].x - pen[pen.length - 2].x, pen[pen.length - 1].y - pen[pen.length - 2].y) < 1e-6) pen.pop(); finishPen(false); return; }
  if (S.ui.tool === 'nodes' && S.ne) { const s = shapeById(S.ne.sid); if (s && edgeDist(s, p) < 7 / S.view.s) { const k = insertNode(s, paramAt(s, p).u); if (k >= 0) { S.ne.ni = k; S.ne.ms = null; S.ne.seg = null; commit(); draw(); } } }
});
cv.addEventListener('wheel', e => { e.preventDefault(); if (wheelKind(e) === 'pan') { S.view.ox -= e.deltaX; S.view.oy -= e.deltaY; draw(); return; } const [X, Y] = evPt(e); const f = Math.exp(-e.deltaY * (e.ctrlKey && Math.abs(e.deltaY) < 40 ? 0.012 : 0.0015)); /* pincement du pavé tactile (Ctrl + petits pas) : plus rapide */ const s = Math.max(0.05, Math.min(200, S.view.s * f)); const px = wx(X), py = wy(Y); S.view.s = s; S.view.ox = X - px * s; S.view.oy = Y + py * s; draw(); }, { passive: false });
gesturePinch(cv, (k, e) => { const [X, Y] = evPt(e), s = Math.max(0.05, Math.min(200, S.view.s * k)), px = wx(X), py = wy(Y); S.view.s = s; S.view.ox = X - px * s; S.view.oy = Y + py * s; draw(); });
// ---------- polices SVG (polices à trait unique : Hershey, EMS, Relief, Routed Gothic…) ----------
function svgFontFrom(data) {
  const upm = +data.upm || 1000, G = new Map(), K = new Map(), dflt = +data.adv || upm / 2;
  for (const ch in data.g) { const [adv, d] = data.g[ch]; G.set(ch, { u: ch, advanceWidth: adv == null ? dflt : +adv, d: d || '', _sub: null }); }
  for (const [a, b, k] of data.k || []) K.set(a + '\u0000' + b, -k);
  const sub = g => g._sub || (g._sub = (() => { if (!g.d) return []; try { return parsePathNodes(g.d); } catch (e) { return []; } })());
  let cap = 0; const H = G.get('H') || G.get('I') || G.get('E'); if (H) for (const s of sub(H)) for (const n of s.nodes) cap = Math.max(cap, n.y);
  if (!(cap > 0)) cap = +data.cap || upm * 0.7;
  const space = G.get(' ') || { u: ' ', advanceWidth: dflt * 0.6, d: '' };
  const gOf = ch => G.get(ch) || G.get(ch.normalize('NFD')[0]) || (/\s/.test(ch) ? space : { u: ch, advanceWidth: dflt, d: '' });
  const cmdsOf = (g, x, y, sc, out) => {
    for (const s of sub(g)) {
      const N = s.nodes; if (!N.length) continue; out.push({ type: 'M', x: x + N[0].x * sc, y: y - N[0].y * sc });
      const seg = (a, b) => { if (!a.o && !b.i) out.push({ type: 'L', x: x + b.x * sc, y: y - b.y * sc }); else out.push({ type: 'C', x1: x + (a.x + (a.o ? a.o[0] : 0)) * sc, y1: y - (a.y + (a.o ? a.o[1] : 0)) * sc, x2: x + (b.x + (b.i ? b.i[0] : 0)) * sc, y2: y - (b.y + (b.i ? b.i[1] : 0)) * sc, x: x + b.x * sc, y: y - b.y * sc }); };
      for (let i = 1; i < N.length; i++) seg(N[i - 1], N[i]); if (s.closed) { if (N.length > 1) seg(N[N.length - 1], N[0]); out.push({ type: 'Z' }); }
    }
    return out;
  };
  const f = {
    svg: true, singleLine: data.single !== false, unitsPerEm: upm, tables: { os2: { sCapHeight: cap } }, family: data.family,
    stringToGlyphs: str => [...str].map(gOf),
    getKerningValue: (a, b) => K.get(a.u + '\u0000' + b.u) || 0,
    getPath(str, x, y, size) { const sc = size / upm, out = [], gl = f.stringToGlyphs(str); let cx = x; gl.forEach((g, i) => { cmdsOf(g, cx, y, sc, out); cx += (g.advanceWidth + (i < gl.length - 1 ? f.getKerningValue(g, gl[i + 1]) : 0)) * sc; }); return { commands: out }; }
  };
  for (const g of [...G.values(), space]) g.getPath = (x, y, size) => ({ commands: cmdsOf(g, x, y, size / upm, []) });
  return f;
}
function svgFontParseText(txt, fname) {
  const doc = new DOMParser().parseFromString(txt, 'image/svg+xml'), fe = doc.getElementsByTagName('font')[0]; if (!fe) throw new Error('svgfont');
  const ff = doc.getElementsByTagName('font-face')[0], upm = +(ff && ff.getAttribute('units-per-em')) || 1000, meta = doc.getElementsByTagName('metadata')[0], mm = meta && /Font name:\s*(.+)/.exec(meta.textContent);
  const g = {}, names = {}; let nM = 0, nZ = 0;
  for (const e of doc.getElementsByTagName('glyph')) { const u = e.getAttribute('unicode'); if (u == null || [...u].length !== 1) continue; const d = e.getAttribute('d') || '', a = e.getAttribute('horiz-adv-x'); g[u] = [a == null ? null : +a, d]; const n = e.getAttribute('glyph-name'); if (n) names[n] = u; nM += (d.match(/[Mm]/g) || []).length; nZ += (d.match(/[Zz]/g) || []).length; }
  const ex = (us, gs) => [...(us ? us.split(',').map(t => t.trim()).filter(t => [...t].length === 1) : []), ...(gs ? gs.split(',').map(t => names[t.trim()]).filter(Boolean) : [])];
  const k = []; for (const e of doc.getElementsByTagName('hkern')) { const A = ex(e.getAttribute('u1'), e.getAttribute('g1')), B = ex(e.getAttribute('u2'), e.getAttribute('g2')), kv = +e.getAttribute('k') || 0; for (const a of A) for (const b of B) k.push([a, b, kv]); }
  return { family: ((mm && mm[1].trim()) || (ff && ff.getAttribute('font-family')) || fe.getAttribute('id') || String(fname || 'SVG').replace(/\.svg$/i, '')).replace(/\s+/g, ' '), upm, adv: +fe.getAttribute('horiz-adv-x') || upm / 2, cap: +(ff && ff.getAttribute('cap-height')) || null, single: nZ < 0.5 * Math.max(1, nM), g, k };
}
function svgPreview(font, txt, px) {
  px = px || 22; const cap = font.tables.os2.sCapHeight, size = px * 0.6 * font.unitsPerEm / cap, cm = font.getPath(txt, 2, px * 0.8, size).commands; let d = '', x1 = 10;
  const n = v => v.toFixed(1);
  for (const c of cm) { if (c.type === 'M') d += 'M' + n(c.x) + ' ' + n(c.y); else if (c.type === 'L') d += 'L' + n(c.x) + ' ' + n(c.y); else if (c.type === 'C') d += 'C' + n(c.x1) + ' ' + n(c.y1) + ' ' + n(c.x2) + ' ' + n(c.y2) + ' ' + n(c.x) + ' ' + n(c.y); else if (c.type === 'Z') d += 'Z'; if (c.x != null) x1 = Math.max(x1, c.x); }
  return '<svg viewBox="0 0 ' + Math.ceil(x1 + 4) + ' ' + px + '" height="' + px + '" style="max-width:100%;overflow:visible" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"' + (font.singleLine ? '' : ' fill-rule="evenodd"') + '/></svg>';
}
let VF = [];
function registerVF() { if (!Array.isArray(window.COPO_SVG_FONTS)) return; VF = window.COPO_SVG_FONTS.map(d => ({ kind: 'v', family: d.family, style: 'Regular', full: d.family, group: d.group, data: d, font: null })); }
function vfFont(v) { return v.font || (v.font = svgFontFrom(v.data)); }
function selectVF(v, silent, keepOpen) {
  S.font = vfFont(v); S.fontLabel = v.full; setTimeout(() => { txLive(); txUi(); }, 0); fpCur = { kind: 'v', family: v.family };
  const nm = $('#fontName'); nm.textContent = v.full; nm.style.fontFamily = '';
  LS.set('copo.font', 'v:' + v.family); fpMsg(''); if (!keepOpen) fpClose();
  if (!silent) toast('Police à trait unique « ' + v.full + ' » prête. Outil Texte : cliquez dans la vue 2D, puis usinez avec un profil « Sur la ligne ».');
  if (S.ui.tool === 'text') setTool('text');
}
// ---------- polices : dossier de l'utilisateur (tous navigateurs) + polices installées (Chrome / Edge) ----------
const escHtml = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FONT_RE = /\.(ttf|otf|woff|ttc|svg)$/i;
let UF = [], ufSeq = 0, LF = null, lfFail = null, famU = new Map(), famS = new Map(), famV = new Map(), fpCur = null, ufArm = 0;
function parseFontBuf(buf, ps) {
  const dv = new DataView(buf);
  if (dv.getUint32(0) !== 0x74746366) return opentype.parse(buf);
  const n = dv.getUint32(8); let first = null;
  for (let k = 0; k < n; k++) {
    const off = dv.getUint32(12 + 4 * k), nt = dv.getUint16(off + 4), len = 12 + 16 * nt; let minOff = Infinity;
    for (let i = 0; i < nt; i++) minOff = Math.min(minOff, dv.getUint32(off + 12 + 16 * i + 8));
    if (minOff < len) continue;
    const copy = buf.slice(0); new Uint8Array(copy).set(new Uint8Array(buf, off, len), 0);
    try { const f = opentype.parse(copy); if (!first) first = f; const nm = f.names && f.names.postScriptName; if (!ps || (nm && Object.values(nm).includes(ps))) return f; } catch (e) { }
  }
  if (first) return first; throw new Error('collection');
}
function idb() { return new Promise((res, rej) => { try { const r = indexedDB.open('copo', 3); r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('recent')) db.createObjectStore('recent', { keyPath: 'key' }); if (!db.objectStoreNames.contains('fonts')) db.createObjectStore('fonts', { keyPath: 'name' }); if (!db.objectStoreNames.contains('images')) db.createObjectStore('images', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); }
async function idbAll() { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction('fonts').objectStore('fonts').getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error); }); }
async function idbPut(items) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('fonts', 'readwrite'), st = tx.objectStore('fonts'); items.forEach(it => st.put(it)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function idbClear() { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('fonts', 'readwrite'); tx.objectStore('fonts').clear(); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
function nameOf(f, k) { const n = f.names && f.names[k]; return n ? (n.fr || n.en || Object.values(n)[0] || '') : ''; }
function registerUF(name, buf, src) {
  if (/\.svg$/i.test(name)) { let d; try { d = svgFontParseText(new TextDecoder().decode(buf), name); } catch (e) { return null; } UF = UF.filter(u => u.name !== name); const u = { kind: 'u', name, family: d.family, style: 'Regular', full: d.family, css: '', svg: true, font: svgFontFrom(d), src }; UF.push(u); return u; }
  if (!window.opentype) return null; let f; try { f = parseFontBuf(buf); } catch (e) { return null; }
  UF = UF.filter(u => u.name !== name);
  const family = nameOf(f, 'preferredFamily') || nameOf(f, 'fontFamily') || name.replace(FONT_RE, ''), style = nameOf(f, 'preferredSubfamily') || nameOf(f, 'fontSubfamily') || 'Regular';
  const full = nameOf(f, 'fullName') || family + ' ' + style, css = 'copo-uf-' + (++ufSeq);
  try { const ff = new FontFace(css, buf.slice(0)); ff.load().then(x => { document.fonts.add(x); }).catch(() => { }); } catch (e) { }
  const u = { kind: 'u', name, family, style, full, css, font: f, src }; UF.push(u); return u;
}
function updateUFCount() { const n = UF.filter(u => u.src !== 'copo').length, el = $('#ufCount'); el.hidden = !n; el.textContent = n ? n + ' police' + (n > 1 ? 's' : '') + ' dans votre dossier de polices COPO.' : ''; $('#ufClear').hidden = !UF.some(u => u.src === 'idb'); }
async function addFontFiles(files) {
  const list = files.filter(f => FONT_RE.test(f.name)); if (!list.length) { toast('Aucun fichier .ttf, .otf, .woff ou .svg dans cette sélection.'); return; }
  if (!window.opentype && !list.every(f => /\.svg$/i.test(f.name))) { toast('Lecteur de polices indisponible.'); return; }
  const ok = [], items = []; let bad = 0;
  for (const file of list) { try { const buf = await file.arrayBuffer(), u = registerUF(file.name, buf, 'idb'); if (u) { ok.push(u); items.push({ name: file.name, buf }); } else bad++; } catch (e) { bad++; } }
  let kept = true; try { await idbPut(items); } catch (e) { kept = false; }
  updateUFCount();
  if (!ok.length) { toast('Aucune police lisible dans cette sélection.'); return; }
  selectUF(ok[0], true);
  toast(ok.length + ' police' + (ok.length > 1 ? 's ajoutées' : ' ajoutée') + (bad ? ' · ' + bad + ' illisible' + (bad > 1 ? 's' : '') : '') + (kept ? '.' : ' (non mémorisées : stockage du navigateur indisponible).'));
  act('fpGoto'); fpOpen(true);
}
function selectUF(u, silent, keepOpen) {
  S.font = u.font; S.fontLabel = u.full; setTimeout(() => { txLive(); txUi(); }, 0); fpCur = { kind: 'u', family: u.family };
  const nm = $('#fontName'); nm.textContent = u.full; nm.style.fontFamily = u.css ? '"' + u.css + '", sans-serif' : '';
  $$('#fpStyles button').forEach(b => b.classList.toggle('on', b.textContent === u.style));
  LS.set('copo.font', 'u:' + u.name); fpMsg('');
  if (!keepOpen) fpClose();
  if (!silent) toast('Police « ' + u.full + ' » prête. Outil Texte : cliquez dans la vue 2D.');
  if (S.ui.tool === 'text') setTool('text');
}
function fpMsg(m) { const h = $('#fpHint'); h.textContent = m; h.hidden = !m; }
function fpClose() { $('#fpPop').hidden = true; $('#fpBtn').setAttribute('aria-expanded', 'false'); }
function groupBy(list) { const m = new Map(); for (const f of list) { if (!m.has(f.family)) m.set(f.family, []); m.get(f.family).push(f); } return new Map([...m].sort((a, b) => a[0].localeCompare(b[0], 'fr'))); }
async function fpOpen(force) {
  copoFonts();
  const pop = $('#fpPop'); if (!pop.hidden && !force) { fpClose(); return; }
  if ('queryLocalFonts' in window && !LF && !lfFail) { try { LF = await window.queryLocalFonts(); } catch (e) { lfFail = (e && e.name) || 'erreur'; } }
  famU = groupBy(UF); famS = LF ? groupBy(LF) : new Map(); famV = groupBy(VF);
  if (!famU.size && !famS.size && !famV.size) {
    fpMsg(!('queryLocalFonts' in window) ? 'Ce navigateur ne donne pas la liste des polices installées. Ouvrez votre dossier de polices avec le bouton ci-dessous : elles apparaîtront ici avec leur aperçu.'
      : lfFail === 'NotAllowedError' ? 'L’accès aux polices de l’ordinateur a été refusé. Autorisez-le dans les réglages du site, ou ouvrez un dossier de polices avec le bouton ci-dessous.'
      : 'Les polices de l’ordinateur ne sont pas accessibles ici. Ouvrez un dossier de polices avec le bouton ci-dessous.');
    return;
  }
  fpMsg(''); $('#fpSearch').value = ''; fpRender(''); pop.hidden = false; $('#fpBtn').setAttribute('aria-expanded', 'true'); $('#fpSearch').focus();
}
function fpShow() { try { const o = JSON.parse(LS.get('copo.fpShow') || 'null'); if (o) return { v: o.v !== false, s: o.s !== false }; } catch { } return { v: true, s: true }; }
function fpShowSet() { const o = { v: $('#fpShowV').checked, s: $('#fpShowS').checked }; try { LS.set('copo.fpShow', JSON.stringify(o)); } catch { } fpRender($('#fpSearch').value); }
function fpRender(q) {
  { const sh = fpShow(); $('#fpShowV').checked = sh.v; $('#fpShowS').checked = sh.s; }
  const ul = $('#fpList'), norm = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), nq = norm(q || ''), sample = String(S.ui.text || '').trim() || 'AaBbCc 0123';
  ul.innerHTML = ''; $('#fpStyles').innerHTML = ''; let n = 0;
  const famUo = groupBy(UF.filter(u => u.src !== 'copo')), famC = groupBy(UF.filter(u => u.src === 'copo'));
  const secs = [['Mon dossier de polices', famUo, 'u'], ['Polices à trait unique (fournies avec COPO)', famV, 'v'], ['Polices décoratives (fournies avec COPO)', famC, 'u', 'c'], ['Polices de l’ordinateur', famS, 's']];
  const show = fpShow();
  for (const [title, map, kind, grp] of secs) {
    if (!map.size || ((kind === 'v' || grp === 'c') && !show.v) || (kind === 's' && !show.s)) continue; let head = null;
    for (const [fam, list] of map) {
      if (nq && !norm(fam).includes(nq)) continue; if (++n > 800) break;
      if (!head) { head = document.createElement('li'); head.className = 'fp-sec'; head.textContent = title; ul.appendChild(head); }
      const li = document.createElement('li'); li.setAttribute('role', 'option'); li.tabIndex = -1; li.className = fpCur && fpCur.kind === kind && fpCur.family === fam ? 'on' : '';
      li.innerHTML = '<span class="fp-name"></span><span class="fp-prev"></span>'; li.querySelector('.fp-name').textContent = fam + (list.length > 1 ? ' · ' + list.length + ' styles' : '');
      const reg = list.find(f => /^(regular|normal|standard|book|roman)$/i.test(f.style)) || list[0], pv = li.querySelector('.fp-prev'); pv.textContent = sample;
      if (kind === 'v' || reg.svg) { pv.textContent = ''; pv.innerHTML = svgPreview(kind === 'v' ? vfFont(reg) : reg.font, sample.slice(0, 16)); } else pv.style.fontFamily = kind === 'u' ? '"' + reg.css + '", sans-serif' : '"' + fam.replace(/"/g, '') + '", sans-serif';
      li.onclick = () => fpPickFamily(kind, fam, li); li.onkeydown = e => { if (e.key === 'Enter') li.click(); };
      ul.appendChild(li);
    }
  }
  if (show.s && !famS.size && famU.size && !nq) { const li = document.createElement('li'); li.className = 'fp-none'; li.textContent = 'Polices de l’ordinateur : disponibles dans Chrome ou Edge.'; ul.appendChild(li); }
  if (!n) ul.insertAdjacentHTML('afterbegin', '<li class="fp-none">' + tr(nq ? 'Aucune police ne correspond.' : (!show.v && !show.s ? 'Cochez « Polices de COPO » ou « Polices de l’ordinateur ».' : 'Aucune police dans les catégories cochées.')) + '</li>');
}
function fpPickFamily(kind, fam, li) {
  $$('#fpList li.on').forEach(x => x.classList.remove('on')); li.classList.add('on');
  const list = (kind === 'u' ? famU : kind === 'v' ? famV : famS).get(fam), box = $('#fpStyles'); box.innerHTML = '';
  const reg = list.find(f => /^(regular|normal|standard|book|roman)$/i.test(f.style)) || list[0], load = (f, keep) => kind === 'u' ? selectUF(f, false, keep) : kind === 'v' ? selectVF(f, false, keep) : fpLoad(f, false, keep);
  if (list.length === 1) { load(reg, false); return; }
  for (const f of list) { const b = document.createElement('button'); b.type = 'button'; b.textContent = f.style; b.onclick = () => load(f, false); if (f === reg) b.classList.add('on'); if (kind === 'u') b.style.fontFamily = '"' + f.css + '", sans-serif'; box.appendChild(b); }
  load(reg, true);
}
async function fpLoad(fd, silent, keepOpen) {
  try {
    if (!window.opentype) throw new Error('lib');
    const buf = await (await fd.blob()).arrayBuffer(); S.font = parseFontBuf(buf, fd.postscriptName); S.fontLabel = fd.fullName; setTimeout(() => { txLive(); txUi(); }, 0); fpCur = { kind: 's', family: fd.family };
    const nm = $('#fontName'); nm.textContent = fd.fullName; nm.style.fontFamily = '"' + fd.family.replace(/"/g, '') + '", sans-serif';
    $$('#fpStyles button').forEach(b => b.classList.toggle('on', b.textContent === fd.style));
    LS.set('copo.font', 's:' + fd.postscriptName); fpMsg('');
    if (!keepOpen) fpClose();
    if (!silent) toast('Police « ' + fd.fullName + ' » prête. Outil Texte : cliquez dans la vue 2D.');
    if (S.ui.tool === 'text') setTool('text');
  } catch (e) { if (!silent) toast(e.message === 'lib' ? 'Lecteur de polices indisponible.' : 'Cette police ne peut pas être lue (format non pris en charge). Essayez un autre style ou une autre police.'); }
}
$('#fpShowV').onchange = $('#fpShowS').onchange = fpShowSet;
document.addEventListener('click', e => { if (!e.target.closest('#fontPick') && !e.target.closest('[data-act="fpGoto"]') && !$('#fpPop').hidden) fpClose(); });
$('#fpSearch').addEventListener('input', e => fpRender(e.target.value));
$('#fpSearch').addEventListener('keydown', e => { if (e.key === 'Escape') { fpClose(); $('#fpBtn').focus(); } if (e.key === 'ArrowDown') { const f = $('#fpList li[role=option]'); if (f) { e.preventDefault(); f.focus(); } } });
$('#fpList').addEventListener('keydown', e => { const li = e.target.closest('li'); if (!li) return; if (e.key === 'ArrowDown' && li.nextElementSibling) { e.preventDefault(); li.nextElementSibling.focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); (li.previousElementSibling || $('#fpSearch')).focus(); } if (e.key === 'Escape') { fpClose(); $('#fpBtn').focus(); } });
/* 1.739 (audit du code) : les polices fournies avec COPO (6,5 Mo) ne sont plus chargées au démarrage, mais à la première utilisation
   (outil Texte, choix de police, édition d'un texte, numéros du tranchage, assistant), ou si la dernière police choisie en fait partie. */
let copoFontsP = null;
function copoFonts() {
  if (copoFontsP) return copoFontsP;
  const js = src => new Promise(res => { const sc = document.createElement('script'); sc.src = src; sc.onload = sc.onerror = () => res(); document.head.appendChild(sc); });
  return copoFontsP = (async () => {
    if (!window.COPO_DECO_FONTS) await js('fonts/polices-decoratives.js');
    if (Array.isArray(window.COPO_DECO_FONTS)) for (const d of window.COPO_DECO_FONTS) { try { const bin = atob(d.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); const u = registerUF(d.name, u8.buffer, 'copo'); if (u && d.family) { u.family = d.family; u.full = d.family + ' ' + u.style; } } catch (e) { } }
    updateUFCount();
    if (!window.COPO_SVG_FONTS) await js('fonts/polices-trait-unique.js');
    registerVF(); if (!$('#fpPop').hidden) fpOpen(true);
  })();
}
(async () => {
  await COPO_READY; // polices de l'utilisateur : chargées une fois toute l'application prête (elles appellent l'interface)
  try { for (const it of await idbAll()) registerUF(it.name, it.buf, 'idb'); } catch (e) { }
  if (/^https?:$/.test(location.protocol)) { try { const r = await fetch('fonts/fonts.json', { cache: 'no-cache' }); if (r.ok) { for (const n of await r.json()) { try { const b = await (await fetch('fonts/' + encodeURIComponent(n))).arrayBuffer(); registerUF(n, b, 'site'); } catch (e) { } } } } catch (e) { } }
  const last = LS.get('copo.font') || '';
  updateUFCount();
  if (/^[vu]:/.test(last) && !(last.startsWith('u:') && UF.find(x => x.name === last.slice(2)))) await copoFonts(); /* la police choisie la dernière fois est une police fournie avec COPO */
  if (last.startsWith('v:')) { const v = VF.find(x => x.family === last.slice(2)); if (v) selectVF(v, true, true); return; }
  if (last.startsWith('u:')) { const u = UF.find(x => x.name === last.slice(2)); if (u) selectUF(u, true, true); return; }
  try { if (!last || !('queryLocalFonts' in window) || !navigator.permissions) return; const st = await navigator.permissions.query({ name: 'local-fonts' }); if (st.state !== 'granted') return; const r = await window.queryLocalFonts({ postscriptNames: [last.replace(/^s:/, '')] }); if (r && r[0]) fpLoad(r[0], true, true); } catch (e) { }
})();
function tabTpCur() { return S.tabTp && S.tps.find(x => x.id === S.tabTp); }
function tabCountUi() { const el = $('#tabCount'), tp = tabTpCur(); if (el) el.textContent = tp ? tp.name + ' · ' + ((tp.tabs || []).length) + ' pont(s)' : ''; }
function tabDown(p) {
  const tp = tabTpCur(); if (!tp || !tp.loops) { toast('Ouvrez un parcours de profil puis « Placer à la main ».'); return; }
  if (tp.p.tabMode !== 'manual') { tp.p.tabMode = 'manual'; tp.p.tabPts = (tp.tabs || []).map(t => [t.x, t.y]); }
  const rHit = Math.max(9 / S.view.s, ((+tp.p.tabL || 0) + 2) / 2), idx = tp.p.tabPts.findIndex(q => hyp(q, p) < rHit);
  if (idx >= 0) { drag = { mode: 'tabdrag', tp, idx, moved: false, start: p }; return; }
  drag = { mode: 'tabline', tp, start: p, cur: p, pts: [] }; /* 1.718 (issue 70) : un clic ajoute un pont ; un glisser trace une ligne de ponts (aperçu, Échap pour annuler) */
}
/* points où le segment a-b croise les contours usinés ; deux croisements trop proches sur un même contour (moins d'une longueur de pont) n'en font qu'un */
function tabLineHits(tp, a, b) { const out = [], L = +tp.p.tabL || 6;
  for (const l of tp.loops || []) { const n = l.length; for (let i = 0; i < n; i++) { const p0 = l[i], p1 = l[(i + 1) % n]; if (hyp(p0, p1) < 1e-9) continue; const r = [b[0] - a[0], b[1] - a[1]], q = [p1[0] - p0[0], p1[1] - p0[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-12) continue;
      const w = [p0[0] - a[0], p0[1] - a[1]], t = (w[0] * q[1] - w[1] * q[0]) / den, u = (w[0] * r[1] - w[1] * r[0]) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue; const x = [a[0] + r[0] * t, a[1] + r[1] * t]; if (!out.some(o => o.l === l && hyp(o.p, x) < L)) out.push({ p: x, t, l }); } }
  return out.sort((m, k) => m.t - k.t).map(o => o.p); }
function tabLineEnd(D) { const tp = D.tp; if (tp.p.tabMode !== 'manual' || !Array.isArray(tp.p.tabPts)) { tp.p.tabMode = 'manual'; tp.p.tabPts = (tp.tabs || []).map(t => [t.x, t.y]); } if (hyp(D.start, D.cur) * S.view.s < 5) { const pr = projectOnLoops(tp.loops, D.start); if (pr && pr.d * S.view.s < 14) { tp.p.tabPts.push([pr.x, pr.y]); tabChanged(tp); } else toast(tr('Cliquez sur le parcours pour y ajouter un pont, ou glissez pour tracer une ligne de ponts.')); return; }
  const L = +tp.p.tabL || 6, add = tabLineHits(tp, D.start, D.cur).filter(x => !tp.p.tabPts.some(q => hyp(q, x) < L)); if (!add.length) { toast(tr('La ligne ne croise aucun contour du parcours.')); draw(); return; }
  tp.p.tabPts.push(...add); tabChanged(tp); toast(trf('{n} pont(s) posé(s) le long de la ligne.', { n: add.length })); }
function tabChanged(tp) {
  tp.p.tabs = true;
  if (S.editTp === tp.id && S.form) { S.form.tabs = true; S.form.tabMode = tp.p.tabMode; S.form.tabPts = clone(tp.p.tabPts || []); }
  computeTP(tp); commit(false); gcDirty = true; renderTpList(); renderForm(); tabCountUi(); draw();
}
function shapeToSvgD(s, X, Y) {
  const f = v => String(Math.round(v * 10000) / 10000), P = (x, y) => f(X(x)) + ' ' + f(Y(y)), n0 = s.nodes[0]; let d = 'M' + P(n0.x, n0.y);
  const sx = X(1) - X(0), sy = Y(1) - Y(0), same = Math.abs(Math.abs(sx) - Math.abs(sy)) <= 1e-9 * Math.abs(sx);
  for (let k = 0; k < nseg(s); k++) { const g = segOf(s, k);
    if (g.arc && same) { const A = g.arc; d += ' A' + f(A.r * Math.abs(sx)) + ' ' + f(A.r * Math.abs(sx)) + ' 0 ' + (Math.abs(A.sw) > Math.PI ? 1 : 0) + ' ' + (A.sw * sx * sy > 0 ? 1 : 0) + ' ' + P(g.p3[0], g.p3[1]); continue; } // vrai arc
    d += g.line ? ' L' + P(g.p3[0], g.p3[1]) : ' C' + P(g.c1[0], g.c1[1]) + ' ' + P(g.c2[0], g.c2[1]) + ' ' + P(g.p3[0], g.p3[1]); }
  return d + (s.closed ? ' Z' : '');
}
function exportSVG(onlySel) { const svg = svgString(onlySel); if (svg) { const b = projBase(); saveFile(onlySel ? (b ? b + '-selection' : 'selection-copo') + '.svg' : (b || 'dessin-copo') + '.svg', svg, 'SVG'); } }
function svgString(onlySel) {
  const list = onlySel ? selShapes() : S.shapes.slice(); /* calques masqués : exportés masqués (display:none), comme dans COPO */ if (!list.length) { toast(onlySel ? 'Sélectionnez d’abord des vecteurs.' : 'Aucun vecteur à exporter.'); return null; }
  const b = bbox(list), x0 = onlySel ? b.x0 : Math.min(0, b.x0), y0 = onlySel ? b.y0 : Math.min(0, b.y0), x1 = onlySel ? b.x1 : Math.max(S.stock.w, b.x1), y1 = onlySel ? b.y1 : Math.max(S.stock.h, b.y1);
  const W = Math.max(0.01, x1 - x0), H = Math.max(0.01, y1 - y0), X = x => x - x0, Y = y => y1 - y, f = v => String(Math.round(v * 10000) / 10000), esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let body = '';
  for (const l of S.layers) { const ss = list.filter(sh => (sh.layer || S.layers[0].id) === l.id); if (!ss.length) continue; body += '  <g id="' + esc(l.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_')) + '" data-name="' + esc(l.name) + '" inkscape:groupmode="layer" inkscape:label="' + esc(l.name) + '"' + (l.visible === false && !onlySel ? ' style="display:none"' : '') + ' fill="none" stroke="' + esc(l.color || '#000000') + '" stroke-width="0.25">\n' + ss.map(sh => '    <path d="' + shapeToSvgD(sh, X, Y) + '"/>').join('\n') + '\n  </g>\n'; }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="' + f(W) + 'mm" height="' + f(H) + 'mm" viewBox="0 0 ' + f(W) + ' ' + f(H) + '">\n  <title>COPO</title>\n' + body + '</svg>\n';
}
var textPick = null;
// texte déformé pour remplir l'espace entre une courbe du bas et une courbe du haut (enveloppe)
function textBetween(str, A, B, quiet) {
  const hb = +S.ui.textH || 20, loops = (+S.ui.textSpace ? textLine(str, hb, [0, 0]).map(l => Object.assign(l.nodes, { open: !l.closed })) : textNodes(str, hb, [0, 0])); if (!loops.length) { if (!quiet) toast(tr('Rien à écrire.')); return null; }
  const polys = loops.map(l => { const sh = refresh({ nodes: l.map(cloneNode), closed: !l.open }), P = sh.pts.slice(); if (sh.closed && P.length > 1 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 1e-9) P.pop(); return { P, closed: sh.closed }; });
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const { P } of polys) for (const q of P) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const W = Math.max(1e-6, x1 - x0), Hh = Math.max(1e-6, y1 - y0), dmax = Math.max(0.05, Math.min(W, Hh) / 60);
  const prep = sh => { let P = sh.pts.slice(); if (sh.closed) P.push(P[0]); if (P[P.length - 1][0] < P[0][0]) P = P.reverse(); const c = cumLen(P); return { P, c, L: c[c.length - 1] }; }, CA = prep(A), CB = prep(B);
  if (CA.L < 1e-6 || CB.L < 1e-6) { if (!quiet) toast(tr('Courbe trop courte.')); return null; }
  const at = (C, u) => ptAtOpen(C.P, C.c, Math.max(0, Math.min(1, u)) * C.L), mg = Math.max(0, +S.ui.textOff || 0), map = q => { const u = (q[0] - x0) / W, v = (q[1] - y0) / Hh; let a = at(CA, u), b = at(CB, u); if (mg) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.min(mg, L / 2 - 1e-3); if (L > 1e-9 && m > 0) { const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; a = [a[0] + ux * m, a[1] + uy * m]; b = [b[0] - ux * m, b[1] - uy * m]; } } return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v]; };
  return polys.map(({ P, closed }) => { const D = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; D.push(a); if (!closed && i === P.length - 1) break; const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / dmax); for (let k = 1; k < n; k++) D.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    return { nodes: D.map(q => { const m = map(q); return NODE(m[0], m[1]); }), closed }; }).filter(l => l.nodes.length > 1);
}
// placement du texte : 'line' (droit), 'above' / 'on' / 'below' (au-dessus, sur, sous la courbe), 'between' (entre deux courbes)
function txMode() { let m = S.ui.textMode || 'line'; if (m === 'curve') m = S.ui.textSide === 'down' ? 'below' : 'above'; return ['line', 'above', 'on', 'below', 'between'].includes(m) ? m : 'line'; }
const TX_KEYS = ['text', 'textH', 'textSpace', 'textOff', 'textMode', 'textAlign', 'textOrient', 'textFlip'];
function txGlyphs(str, h) { const f = S.font, upm = f.unitsPerEm || 1000, cap = (f.tables.os2 && f.tables.os2.sCapHeight) || upm * 0.7, size = h * upm / cap, k = h / cap, sp = +S.ui.textSpace || 0, gl = f.stringToGlyphs(str), adv = gl.map((g, i) => (g.advanceWidth || 0) * k + (i < gl.length - 1 && f.getKerningValue ? f.getKerningValue(g, gl[i + 1]) * k : 0)), total = adv.reduce((a, b) => a + b, 0) + sp * Math.max(0, gl.length - 1); return { gl, adv, total, size, sp }; }
function textLine(str, h, at) { const G = txGlyphs(str, h), al = S.ui.textAlign || 'left', x0 = al === 'mid' ? -G.total / 2 : al === 'right' ? -G.total : 0, out = []; let x = x0;
  G.gl.forEach((g, i) => { for (const l of textNodes('', h, [at[0] + x, at[1]], g.getPath(0, 0, G.size).commands)) out.push({ nodes: l, closed: !l.open }); x += G.adv[i] + G.sp; }); return out; }
function txGen(A) { const str = String(S.ui.text || ''), h = +S.ui.textH || 20, m = txMode(); if (!S.font || !str.trim()) return null;
  if (m === 'line') return A.at ? textLine(str, h, A.at) : null;
  if (m === 'between') { const a = shapeById(A.a), b = shapeById(A.b); return a && b && a !== b ? textBetween(str, a, b, true) : null; }
  const c = shapeById(A.cid); if (!c || !A.click) return null; const r = textOnCurve(str, h, c, A.click); return r.loops.map(l => ({ nodes: l, closed: !l.open })); }
// texte « vivant » : tant que l'outil Texte reste actif, le dernier texte placé suit les réglages
function txShapes(tid) { return tid ? S.shapes.filter(x => x.txt && x.txt.tid === tid) : []; }
function txSnap(A, tid) { const o = { tid, anchor: A }; for (const k of TX_KEYS) o[k] = S.ui[k]; o.textMode = txMode(); o.font = S.fontLabel || ''; return o; }
// texte en cours de modification (encore sélectionné) : cliquer une autre courbe le déplace dessus au lieu d'en créer un second ; Maj + clic en place un autre
function txMoveLive(A, e) { const tid = S.ui.liveTxt, old = tid ? txShapes(tid) : []; if (!old.length || (e && e.shiftKey) || !old.some(x => S.sel.has(x.id))) return false;
  let L = null; try { L = txGen(A); } catch { L = null; } if (!L || !L.length) { toast(tr('Le texte ne tient pas sur cette courbe.')); return true; }
  old.forEach(x => x.txt = { ...x.txt, anchor: A }); txRegen(); clearTimeout(txComT); commit(); toast(tr(A.at ? 'Texte déplacé ici (Maj + clic pour placer un autre texte).' : 'Texte déplacé sur cette courbe (Maj + clic pour placer un autre texte).')); return true; }
function txCreate(A) { const loops = txGen(A); if (!loops || !loops.length) return null; const tid = uid(), g = loops.length > 1 ? uid() : null; S.sel.clear(); const tx = txSnap(A, tid);
  for (const l of loops) { const n = mkShape(l.nodes, l.closed, { g }); if (n) { n.txt = tx; S.sel.add(n.id); } } S.ui.liveTxt = tid; renderSel(); commit(); txUi(); return loops.length; }
let txRegT = 0, txComT = 0;
function txLive() { if (!S.ui.liveTxt || S.ui.tool !== 'text') return; cancelAnimationFrame(txRegT); txRegT = requestAnimationFrame(txRegen); }
function txRegen() { const tid = S.ui.liveTxt, old = txShapes(tid); if (!old.length) { S.ui.liveTxt = null; txUi(); return; } const A = old[0].txt.anchor, loops = txGen(A); if (!loops || !loops.length) return;
  const lay = old[0].layer, g = loops.length > 1 ? (old[0].g || uid()) : null, ids = old.map(x => x.id), tx = txSnap(A, tid); S.shapes = S.shapes.filter(x => !(x.txt && x.txt.tid === tid)); S.sel.clear();
  loops.forEach((l, i) => { const n = mkShape(l.nodes, l.closed, { g, layer: lay }); if (n) { if (i < ids.length) n.id = ids[i]; n.txt = tx; S.sel.add(n.id); } });
  renderSel(); draw(); clearTimeout(txComT); txComT = setTimeout(() => commit(), 450); }
function txEdit() { const ss = selShapes(), tid = ss.length && ss[0].txt && ss[0].txt.tid; if (!tid || !ss.every(x => x.txt && x.txt.tid === tid)) return; const t = ss[0].txt; for (const k of TX_KEYS) if (t[k] !== undefined) S.ui[k] = t[k]; setTool('text'); S.ui.liveTxt = tid; S.sel.clear(); txShapes(tid).forEach(x => S.sel.add(x.id)); renderSel(); bindK(); txUi(); if (t.font && t.font !== S.fontLabel) toast(trf('Ce texte a été écrit avec la police « {f} » : choisissez-la si besoin, le texte suivra.', { f: t.font })); }
function txSelIsText() { const ss = selShapes(), tid = ss.length && ss[0].txt && ss[0].txt.tid; return !!tid && ss.every(x => x.txt && x.txt.tid === tid); }
// aperçu en pointillé sous le pointeur
let txGhost = null, txGhRaf = 0, txGhP = null;
function txGhostReq(p) { txGhP = p; if (!txGhRaf) txGhRaf = requestAnimationFrame(() => { txGhRaf = 0; const p = txGhP, m = txMode(); let A = null;
  if (p) { if (m === 'line') A = { at: snap(p) }; else { const cs = hitEdge(p, 12); if (cs && !(cs.txt && cs.txt.tid === S.ui.liveTxt)) A = m === 'between' ? (textPick && cs.id !== textPick ? { a: textPick, b: cs.id } : null) : { cid: cs.id, click: p }; } }
  let L = null; try { L = A ? txGen(A) : null; } catch (e) { L = null; } txGhost = L ? L.map(l => refresh({ nodes: l.nodes.map(cloneNode), closed: l.closed })) : null; draw(); }); }
function drawTxGhost(C) { if (S.ui.tool !== 'text' || !txGhost) return; ctx.save(); ctx.strokeStyle = C.acc; ctx.globalAlpha = 0.75; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]); for (const g of txGhost) { pathOf(g.pts, g.closed); ctx.stroke(); } ctx.restore(); }
function txUi() { const m = txMode(), cur = m !== 'line' && m !== 'between';
  $$('input[name="txMode"]').forEach(r => r.checked = r.value === m); $$('input[name="txAlign"]').forEach(r => r.checked = r.value === (S.ui.textAlign || (m === 'line' ? 'left' : 'mid'))); $$('input[name="txOrient"]').forEach(r => r.checked = r.value === (S.ui.textOrient || 'curve'));
  const sh = (id, on) => { const e = $(id); if (e) e.hidden = !on; }; sh('#txOffRow', m !== 'line'); sh('#txAlignRow', m !== 'between'); sh('#txOrientRow', cur); sh('#txFlipRow', cur);
  const w = $('#txWhat'); if (w) w.textContent = !S.font ? tr('Choisissez d’abord une police.') : m === 'line' ? tr('Cliquez dans la vue 2D au point de départ du texte (alignement : gauche = le texte commence au clic).') : m === 'between' ? tr(textPick ? 'Cliquez maintenant la courbe du haut.' : 'Cliquez la courbe du bas (ligne de base), puis la courbe du haut.') : tr('Cliquez sur une courbe ou un vecteur : ligne, arc, cercle, rectangle…');
  const lv = $('#txLive'); if (lv) lv.hidden = !(S.ui.liveTxt && S.ui.tool === 'text' && txShapes(S.ui.liveTxt).length); }
function textOnCurve(str, h, s, click) {
  const f = S.font, upm = f.unitsPerEm || 1000, cap = (f.tables.os2 && f.tables.os2.sCapHeight) || upm * 0.7, size = h * upm / cap, k = h / cap, sp = +S.ui.textSpace || 0;
  const gl = f.stringToGlyphs(str), adv = gl.map((g, i) => (g.advanceWidth || 0) * k + (i < gl.length - 1 && f.getKerningValue ? f.getKerningValue(g, gl[i + 1]) * k : 0));
  const total = adv.reduce((a, b) => a + b, 0) + sp * Math.max(0, gl.length - 1);
  let P = s.pts.slice(); if (s.closed) P.push(P[0]);
  let c = cumLen(P), per = c[c.length - 1];
  let sc = 0, bd = Infinity; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((click[0] - a[0]) * dx + (click[1] - a[1]) * dy) / L2)), d = Math.hypot(click[0] - a[0] - dx * t, click[1] - a[1] - dy * t); if (d < bd) { bd = d; sc = c[i - 1] + (c[i] - c[i - 1]) * t; } }
  const at = q => s.closed ? ptAtLoop(P, c, q) : ptAtOpen(P, c, q);
  const tA = at(sc - 0.5), tB = at(sc + 0.5);
  if ((tB[0] - tA[0] < 0) !== !!S.ui.textFlip) { P = P.slice().reverse(); c = cumLen(P); sc = per - sc; } /* lecture de gauche à droite ; « de l'autre côté » : sens inversé */
  const al = S.ui.textAlign || 'mid'; let start = s.closed ? (al === 'left' ? sc : al === 'right' ? sc - total : sc - total / 2) : (al === 'left' ? 0 : al === 'right' ? per - total : (per - total) / 2), warn = false;
  if (!s.closed) { if (start < 0) { start = 0; } if (start + total > per + 1e-6) { warn = true; } }
  const out = []; let acc = 0;
  gl.forEach((g, i) => {
    const mid = start + acc + adv[i] / 2; acc += adv[i] + sp;
    if (!s.closed && (mid < 0 || mid > per)) return;
    const Pt = at(mid), A = at(mid - 0.6), B = at(mid + 0.6), an = Math.atan2(B[1] - A[1], B[0] - A[0]), co = Math.cos(an), si = Math.sin(an), dOff = +S.ui.textOff || 0, md = txMode(), off = md === 'below' ? -h - dOff : md === 'on' ? -h / 2 + dOff : dOff, up = S.ui.textOrient === 'vertical';
    const loops = textNodes('', h, [0, 0], g.getPath(0, 0, size).commands), cx = Pt[0] - (off + h / 2) * si, cy = Pt[1] + (off + h / 2) * co;
    for (const l of loops) { const sh = { nodes: l, closed: !l.open }; transformShape(sh, q => { const lx = q[0] - adv[i] / 2; if (up) return [cx + lx, cy + q[1] - h / 2]; const ly = q[1] + off; return [Pt[0] + lx * co - ly * si, Pt[1] + lx * si + ly * co]; }); out.push(sh.nodes); }
  });
  return { loops: out, warn };
}
// saisie au clavier du point suivant : X/Y absolus, ou angle + longueur, ou dx/dy depuis le dernier point ; les six champs restent liés
const CI_IDS = ['ciX', 'ciY', 'ciAng', 'ciLen', 'ciDx', 'ciDy'];
function ciLast() { return pen.length ? outXY(pen[pen.length - 1].x, pen[pen.length - 1].y) : [0, 0]; }
function ciNum(id) { const el = $('#' + id); if (!el || el.value === '') return NaN; return parseFloat(String(el.value).replace(',', '.')); }
function ciPut(id, v) { const el = $('#' + id); if (el && document.activeElement !== el) el.value = isFinite(v) ? String(+v.toFixed(id === 'ciAng' ? 2 : 4)) : ''; }
function ciSync(src) {
  const L0 = ciLast(); let X, Y;
  if (src === 'ciX' || src === 'ciY') { X = ciNum('ciX'); Y = ciNum('ciY'); if (!isFinite(X)) X = isFinite(Y) ? L0[0] : NaN; if (!isFinite(Y)) Y = isFinite(X) ? L0[1] : NaN; }
  else if (src === 'ciDx' || src === 'ciDy') { const dx = ciNum('ciDx'), dy = ciNum('ciDy'); if (isFinite(dx) || isFinite(dy)) { X = L0[0] + (isFinite(dx) ? dx : 0); Y = L0[1] + (isFinite(dy) ? dy : 0); } }
  else { const a = ciNum('ciAng'), l = ciNum('ciLen'); if (isFinite(l)) { const r = (isFinite(a) ? a : 0) * Math.PI / 180; X = L0[0] + l * Math.cos(r); Y = L0[1] + l * Math.sin(r); } }
  const ok = isFinite(X) && isFinite(Y), dx = X - L0[0], dy = Y - L0[1];
  if (src !== 'ciX' && src !== 'ciY') { ciPut('ciX', X); ciPut('ciY', Y); }
  if (src !== 'ciDx' && src !== 'ciDy') { ciPut('ciDx', dx); ciPut('ciDy', dy); }
  if (src !== 'ciAng' && src !== 'ciLen') { ciPut('ciLen', ok ? Math.hypot(dx, dy) : NaN); ciPut('ciAng', ok && Math.hypot(dx, dy) > 1e-9 ? Math.atan2(dy, dx) * 180 / Math.PI : NaN); }
  const b = $('#ciAddB'); if (b) b.disabled = !ok; ciPrev = ok ? inXY(X, Y) : null; draw();
}
var ciPrev = null;
function ciClear() { CI_IDS.forEach(id => { const el = $('#' + id); if (el) el.value = ''; }); ciPrev = null; const b = $('#ciAddB'); if (b) b.disabled = true; }
function ciBind() {
  CI_IDS.forEach((id, k) => { const el = $('#' + id); if (!el) return; el.addEventListener('input', () => ciSync(id)); el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if ((id === 'ciX' || id === 'ciAng' || id === 'ciDx') && !$('#' + CI_IDS[k + 1]).value) { $('#' + CI_IDS[k + 1]).focus(); return; } act('ciAdd'); } else if (e.key === 'Escape') { ciClear(); el.blur(); draw(); } }); });
}
function ciAdd() {
  if (!$('#ciX')) return; const X = ciNum('ciX'), Y = ciNum('ciY');
  if (!isFinite(X) || !isFinite(Y)) { toast('Saisissez X et Y, ou un angle et une longueur, ou dx et dy.'); $('#ciX').focus(); return; }
  const q = inXY(X, Y), last = pen.length ? [pen[pen.length - 1].x, pen[pen.length - 1].y] : null;
  if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 1e-6) { toast('Ce point est déjà le dernier.'); return; }
  if (pen.length > 2 && Math.hypot(q[0] - pen[0].x, q[1] - pen[0].y) < 1e-6) { ciClear(); finishPen(true); toast('Forme fermée.'); return; }
  pen.push(NODE(q[0], q[1])); setCoords(q, pen.length + ' point' + (pen.length > 1 ? 's' : '')); ciClear(); draw(); const f = $('#ciX'); f.focus();
}
function ciUndo() { if (!pen.length) { toast('Aucun point à annuler.'); return; } pen.pop(); ciSync('ciX'); setCoords(pen.length ? [pen[pen.length - 1].x, pen[pen.length - 1].y] : [0, 0], pen.length ? pen.length + ' point' + (pen.length > 1 ? 's' : '') : ''); draw(); }
function syncNe() { const X = $('#neX'), Y = $('#neY'); if (!X) return; $$('#neMode button').forEach(b => b.setAttribute('aria-pressed', (b.value === 'rel') === !!S.ui.neRel)); X.title = Y.title = tr(S.ui.neRel ? 'Relatif : tapez un déplacement puis Entrée (tous les nœuds sélectionnés)' : 'Absolu : position du nœud'); const s = S.ne && shapeById(S.ne.sid), H = neHandle(), n = s && neSel().length ? s.nodes[neSel()[0]] : null; X.disabled = Y.disabled = !n && !H;
  { const w = $('#neWhat'); if (w) w.innerHTML = H ? '<b>' + escHtml(tr(H.w === 'i' ? 'Poignée d’entrée' : 'Poignée de sortie')) + '</b> ' + escHtml(trf('du nœud {n}', { n: H.i + 1 })) : n ? escHtml(neSel().length > 1 ? trf('{n} nœuds sélectionnés', { n: neSel().length }) : trf('Nœud {n}', { n: neSel()[0] + 1 })) : (() => { const k = S.ne && S.ne.seg, g = s && k !== null && k !== undefined && k < nseg(s) ? segOf(s, k) : null; return g && g.arc ? '<b>' + escHtml(trf('Arc : rayon {r}', { r: UNIT.len === 'in' ? fr(g.arc.r / 25.4, 4) + ' po' : fr(g.arc.r, 3) + ' mm' })) + '</b> · ' + escHtml(fr(Math.abs(g.arc.sw) * 180 / Math.PI, 1) + '°') : escHtml(tr('Cliquez un nœud ou une poignée.')); })(); }
  { const r = $('#neHRow'); if (r) { r.hidden = !H; if (H) { const v = H.n[H.w], L = $('#neHL'), A = $('#neHA'); if (document.activeElement !== L) L.value = +Math.hypot(v[0], v[1]).toFixed(3); if (document.activeElement !== A) A.value = +(Math.atan2(v[1], v[0]) * 180 / Math.PI).toFixed(2); } } }
  if (H) { if (S.ui.neRel) { if (document.activeElement !== X) X.value = 0; if (document.activeElement !== Y) Y.value = 0; return; } const o = outXY(H.p[0], H.p[1]); if (document.activeElement !== X) X.value = +o[0].toFixed(3); if (document.activeElement !== Y) Y.value = +o[1].toFixed(3); return; } if (n && S.ui.neRel) { if (document.activeElement !== X) X.value = 0; if (document.activeElement !== Y) Y.value = 0; return; } if (!n) { if (document.activeElement !== X) X.value = ''; if (document.activeElement !== Y) Y.value = ''; return; } const o = outXY(n.x, n.y); if (document.activeElement !== X) X.value = +o[0].toFixed(3); if (document.activeElement !== Y) Y.value = +o[1].toFixed(3); }
// poignée sélectionnée (outil Nœuds) : nœud, côté et position
function neHandle() { const ne = S.ne, s = ne && shapeById(ne.sid); if (!s || !ne.h) return null; const n = s.nodes[ne.h.i], v = n && n[ne.h.w]; if (!v) return null; return { s, n, i: ne.h.i, w: ne.h.w, p: [n.x + v[0], n.y + v[1]] }; }
function neHandleSet(H, q) { const n = H.n, v = [q[0] - n.x, q[1] - n.y]; n[H.w] = v; const ow = H.w === 'i' ? 'o' : 'i', N0 = H.s.nodes.length; if (ow === 'o' ? isArcB(n.b) : isArcB(H.s.nodes[(H.i - 1 + N0) % N0].b)) { } else if (n.sm && n.sym && n[ow]) n[ow] = [-v[0], -v[1]]; else if (n.sm && n[ow]) { const L = Math.hypot(n[ow][0], n[ow][1]), u = nrm(v); if (Math.hypot(v[0], v[1]) > 1e-9) n[ow] = [-u[0] * L, -u[1] * L]; } refresh(H.s); }
function neHandleLA() { const H = neHandle(); if (!H) return; const v = H.n[H.w], pv = id => { const x = parseFloat(String($(id).value).replace(',', '.')); return isFinite(x) ? x : null; };
  let L = pv('#neHL'), a = pv('#neHA'); if (L === null) L = Math.hypot(v[0], v[1]); if (a === null) a = Math.atan2(v[1], v[0]) * 180 / Math.PI; L = Math.max(0.001, L); const r = a * Math.PI / 180;
  neHandleSet(H, [H.n.x + L * Math.cos(r), H.n.y + L * Math.sin(r)]); commit(); syncNe(); draw(); }
function neFromInputs() { { const H = neHandle(); if (H) { const pv = id => { const v = parseFloat(String($(id).value).replace(',', '.')); return isFinite(v) ? v : null; };
    if (S.ui.neRel) { const d0 = inXY(0, 0), d1 = inXY(pv('#neX') || 0, pv('#neY') || 0); neHandleSet(H, [H.p[0] + d1[0] - d0[0], H.p[1] + d1[1] - d0[1]]); }
    else { const o = outXY(H.p[0], H.p[1]), x = pv('#neX'), y = pv('#neY'); neHandleSet(H, inXY(x === null ? o[0] : x, y === null ? o[1] : y)); }
    commit(); syncNe(); draw(); return; } }
  if (S.ui.neRel) { const pv = id => { const v = parseFloat(String($(id).value).replace(',', '.')); return isFinite(v) ? v : 0; }, d0 = inXY(0, 0), d1 = inXY(pv('#neX'), pv('#neY')); if (neMove(d1[0] - d0[0], d1[1] - d0[1])) { commit(); draw(); } syncNe(); return; } const s = S.ne && shapeById(S.ne.sid); if (!s || S.ne.ni === null) return; const n = s.nodes[S.ne.ni], o = outXY(n.x, n.y), x = parseFloat(String($('#neX').value).replace(',', '.')), y = parseFloat(String($('#neY').value).replace(',', '.')); const q = inXY(isFinite(x) ? x : o[0], isFinite(y) ? y : o[1]); n.x = q[0]; n.y = q[1]; refresh(s); commit(); draw(); }
// prolonger une ligne ouverte depuis une extrémité : direction de la tangente en ce bout
function penContAt(m) {
  if (!m || m.k !== 'end' || !m.ref || m.ref.ni === undefined || !m.ref.ids) return null; const sh = shapeById(m.ref.ids[0]); if (!sh || sh.closed || sh.nodes.length < 2) return null;
  if (!S.sel.has(sh.id)) return null; // comme Inkscape : on prolonge seulement le vecteur sélectionné ; sinon, nouveau vecteur accroché à son extrémité
  const N = sh.nodes, last = N.length - 1, ni = m.ref.ni; if (ni !== 0 && ni !== last) return null; const start = ni === 0 && last > 0, E = N[ni];
  let d; if (start) d = E.o && Math.hypot(...E.o) > 1e-9 ? [-E.o[0], -E.o[1]] : [E.x - N[1].x, E.y - N[1].y]; else d = E.i && Math.hypot(...E.i) > 1e-9 ? [-E.i[0], -E.i[1]] : [E.x - N[last - 1].x, E.y - N[last - 1].y];
  const l = Math.hypot(d[0], d[1]); if (l < 1e-9) return null; return { sid: sh.id, start, dir: [d[0] / l, d[1] / l], len: null };
}
// poignée de départ dans l'axe de la ligne prolongée (longueur : 1/3 de la distance au point suivant, ou celle réglée au glisser)
function penTan(list) { if (!penCont || !penCont.len || list.length < 2) return list; /* tangence seulement si l'on a glissé depuis l'extrémité ; sinon, un coin */ const a = list[0], b = list[1], L = penCont.len || Math.hypot(b.x - a.x, b.y - a.y) / 3; a.o = [penCont.dir[0] * L, penCont.dir[1] * L]; a.i = null; a.sm = false; return list; }
function finishPen(closed) {
  if (penCont) { const sh = shapeById(penCont.sid), P = penTan(pen.map(cloneNode)); if (sh && P.length > 1) {
      const N = sh.nodes.map(cloneNode), J = P[0], add = P.slice(1);
      if (penCont.start) { const rev = add.reverse().map(n => { const m = cloneNode(n); const t = m.i; m.i = m.o; m.o = t; return m; }); N[0].i = J.o; N[0].sm = !!N[0].o; sh.nodes = rev.concat(N); }
      else { const E = N[N.length - 1]; E.o = J.o; E.sm = !!E.i; sh.nodes = N.concat(add); }
      if (closed) sh.closed = true; refresh(sh); if (typeof snapVer !== 'undefined') snapVer++; S.sel.clear(); S.sel.add(sh.id); renderSel(); commit(); }
    penCont = null; pen = []; hover = null; draw(); return; }
  if ((closed && pen.length > 2) || (!closed && pen.length > 1)) { const s = mkShape(pen.map(cloneNode), closed); if (s) { S.sel.clear(); S.sel.add(s.id); renderSel(); commit(); } }
  pen = []; hover = null; draw();
}
function setCoords(p, extra) { const o = outXY(p[0], p[1]), pad = v => (UNIT.len === 'in' ? uNum(v, 'len', 3, true) : fr(v)).padStart(8, ' '); $('#coords').textContent = 'X ' + pad(o[0]) + '  Y ' + pad(o[1]); $('#coordsx').textContent = extra || ''; }
function measUi() { const el = $('#measOut'); if (!el) return; const L = v => dimLenTxt(v), XY = q => { const o = outXY(q[0], q[1]); return 'X ' + uNum(o[0], 'len') + ' · Y ' + uNum(o[1], 'len'); }, row = (k, v) => '<dt>' + escHtml(tr(k)) + '</dt><dd>' + v + '</dd>', ar = a => UNIT.len === 'in' ? fr(a / 645.16, 3) + ' in²' : fr(a) + ' mm²';
  let h = ''; const m = S.measure;
  if (m && hyp(m.a, m.b) > 1e-9) { const dx = m.b[0] - m.a[0], dy = m.b[1] - m.a[1]; h += '<h4>' + tr('Entre deux points') + '</h4><dl>' + row('Distance', '<b>' + L(Math.hypot(dx, dy)) + '</b>') + row('Angle', fr(Math.atan2(dy, dx) * 180 / Math.PI) + '°') + row('Écart X', L(Math.abs(dx))) + row('Écart Y', L(Math.abs(dy))) + row('1er point', XY(m.a)) + row('2e point', XY(m.b)) + '</dl><div class="row"><button data-act="measToDim">' + tr('Transformer en cote') + '</button></div>'; }
  const r = measSeg(measHov) || measSeg(measPick);
  if (r) { const { s, seg } = r, A = segArcOf(seg), ty = seg.line ? 'Ligne' : A ? 'Arc' : 'Courbe de Bézier';
    h += '<h4>' + tr('Segment') + ' <span class="msr-ty">' + tr(ty) + '</span></h4><dl>' + row('Longueur', '<b>' + L(segLen(seg)) + '</b>') + row('Départ', '<i class="msr-d g"></i>' + XY(seg.p0)) + row('Fin', '<i class="msr-d r"></i>' + XY(seg.p3));
    if (seg.line) h += row('Angle', fr(Math.atan2(seg.p3[1] - seg.p0[1], seg.p3[0] - seg.p0[0]) * 180 / Math.PI) + '°');
    if (A) h += row('Centre', XY([A.x, A.y])) + row('Rayon', L(A.r)) + row('Diamètre', L(2 * A.r)) + row('Ouverture', fr(Math.abs(A.sw) * 180 / Math.PI) + '°');
    const bb = bbox([s]); h += '</dl><h4>' + tr('Vecteur') + ' <span class="msr-ty">' + tr(s.closed ? 'Fermé' : 'Ouvert') + '</span></h4><dl>' + row(s.closed ? 'Périmètre' : 'Longueur', '<b>' + L(shapeLen(s)) + '</b>') + (s.closed ? row('Surface', ar(Math.abs(area(s.pts)))) : '') + row('Largeur × hauteur', L(bb.x1 - bb.x0).replace(/ (mm|in)$/, '') + ' × ' + L(bb.y1 - bb.y0)) + row('Segments', String(nseg(s))) + '</dl>';
    if (!measHov && measPick) h += '<p class="hint">' + tr('Gardé : Échap pour le relâcher.') + '</p>'; }
  const sel = S.shapes.filter(s => S.sel.has(s.id)); if (sel.length > 1) { let Lt = 0, At = 0; for (const s of sel) { Lt += shapeLen(s); if (s.closed) At += Math.abs(area(s.pts)); } h += '<h4>' + trf('Sélection : {n} vecteurs', { n: sel.length }) + '</h4><dl>' + row('Longueur totale', L(Lt)) + (At ? row('Surface des fermés', ar(At)) : '') + '</dl>'; }
  if (!h) h = '<p class="hint msr-empty">' + tr('Survolez un vecteur pour voir ses mesures, cliquez pour les garder. Glissez pour mesurer entre deux points.') + ' ' + tr('En glissant : Maj = horizontale ou verticale, Ctrl (Cmd) = par pas de 15°.') + '</p>';
  el.innerHTML = h; }

window.addEventListener('keydown', e => {
  const tg = e.target.tagName; if (tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT') return;
  const k = e.key, mod = e.ctrlKey || e.metaKey;
  if (typeof kbRun === 'function' && kbRun(e)) return; // raccourcis (personnalisables : Paramètres › Raccourcis clavier)
  if (typeof kbRun !== 'function') { // (secours : raccourcis d'origine)
  if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
  if (mod && (k === 'd' || k === 'D')) { e.preventDefault(); act('dup'); return; }
  if (mod && !e.shiftKey && (k === 'c' || k === 'C') && !(window.getSelection && String(window.getSelection()))) { e.preventDefault(); act('clipCopy'); return; }
  if (mod && !e.shiftKey && (k === 'x' || k === 'X')) { e.preventDefault(); act('clipCut'); return; }
  if (mod && !e.shiftKey && (k === 'v' || k === 'V')) { e.preventDefault(); act('clipPaste'); return; }
  if (mod && (k === 'g' || k === 'G')) { e.preventDefault(); act(e.shiftKey ? 'ungroup' : 'group'); return; }
  if (mod && (e.code === 'BracketRight' || k === ']' || k === '}')) { e.preventDefault(); arrange(e.shiftKey ? 'zFront' : 'zUp'); return; }
  if (mod && (e.code === 'BracketLeft' || k === '[' || k === '{')) { e.preventDefault(); arrange(e.shiftKey ? 'zBack' : 'zDown'); return; }
  if (mod && (k === 's' || k === 'S')) { e.preventDefault(); act(e.shiftKey ? 'saveAs' : 'save'); return; }
  if (mod && (k === 'o' || k === 'O')) { e.preventDefault(); act('open'); return; }
  if (mod && (k === 'a' || k === 'A') && S.ui.tool === 'nodes' && S.ne && shapeById(S.ne.sid)) { e.preventDefault(); neSetSel(shapeById(S.ne.sid).nodes.map((_, i) => i)); syncNe(); draw(); return; }
  if (mod && (k === 'a' || k === 'A')) { e.preventDefault(); S.shapes.forEach(s => { if (editable(s)) S.sel.add(s.id); }); renderSel(); draw(); return; }
  }
  if (k === ' ' && S.ui.tool === 'poly' && pen.length && !e.repeat) { e.preventDefault(); while (pen.length > 1 && Math.hypot(pen[pen.length - 1].x - pen[pen.length - 2].x, pen[pen.length - 1].y - pen[pen.length - 2].y) < 1e-6) pen.pop(); finishPen(false); ciClear(); toast(tr('Ligne terminée : cliquez pour en commencer une nouvelle.')); return; }
  if (k === ' ') { spaceDown = true; e.preventDefault(); return; }
  if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); if (S.imgSel && !S.sel.size) { imgAct('imgDel'); return; } if (S.relSel && !S.sel.size && (document.activeElement === document.body || document.activeElement === cv || (document.activeElement && document.activeElement.id === 'rvc'))) { imgAct('relDel'); return; } if (S.ui.tool === 'nodes' && S.ne && (neSel().length || (S.ne.seg !== null && S.ne.seg !== undefined))) act('neDel'); else if (S.selDim) { S.dims = S.dims.filter(d => d.id !== S.selDim); S.selDim = null; commit(false); draw(); } else act('del'); return; }
  if (k === 'Escape' && jtPick) { jtPick = 0; JT.hov = null; draw(); return; }
  if (k === 'Escape' && arrCPick) { arrCPick = false; snapMark = null; draw(); return; }
  if (k === 'Escape' && relVecPick) { relVecPick = null; relPanel(true); return; }
  if (k === 'Escape' && relSwPick) { relSwPick = null; relPanel(true); draw(); return; }
  if (k === 'Escape' && relClipPick) { act('relClipNo'); return; }
  if (k === 'Escape' && S.ui.tool === 'tabedit' && drag && drag.mode === 'tabline') { drag = null; draw(); return; }
  if (k === 'Escape' && S.ui.tool === 'tabedit') { setTool('select'); return; }
  if (k === 'Escape' && S.ui.tool === 'extend' && extSt) { extSt = null; extHov = null; draw(); return; }
  if (k === 'Escape' && S.ui.dsec && S.ui.tool === 'select' && !S.sel.size) { S.ui.dsec = null; dRefresh(); return; }
  if (k === 'Escape') { if (pen.length) { pen = []; penCont = null; } else if (arcSt.length || dimSt.length || dimArc || dimLn) { arcSt = []; dimSt = []; dimArc = null; dimLn = null; } else if (S.ui.tool === 'measure' && (measPick || S.measure)) { measPick = null; S.measure = null; measUi(); } else if (S.ui.tool === 'nodes') { setTool('select'); dRefresh(); } else { S.sel.clear(); S.selDim = null; if (S.ne) S.ne = null; if (S.imgSel) { S.imgSel = null; renderImgPanel(); } renderSel(); } draw(); return; }
  if (k === 'Enter' && pen.length) { finishPen(false); return; }
  if (k.startsWith('Arrow') && e.altKey && !mod) { e.preventDefault(); nudgeDlg(); return; } /* 1.662 (issue 97) : Alt+flèche : pas des flèches */
  if (k.startsWith('Arrow') && mod && (e.shiftKey || e.altKey) && S.ui.tool !== 'nodes' && (S.sel.size || relSelIds().length)) { e.preventDefault(); /* Ctrl+Maj+flèche : aligner les bords ; Ctrl+Alt+flèche : aligner les centres (référence : « Aligner sur ») */
    doAlign(e.shiftKey ? { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'T', ArrowDown: 'B' }[k] : (k === 'ArrowLeft' || k === 'ArrowRight' ? 'CH' : 'CV')); return; }
  if (k.startsWith('Arrow') && S.imgSel && !S.sel.size) { e.preventDefault(); const d = nudgeStep(e); if (mod) nudgeTell(); imgSet(im => { im.x += k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0; im.y += k === 'ArrowDown' ? -d : k === 'ArrowUp' ? d : 0; }); return; }
  if (k.startsWith('Arrow') && S.ui.tool === 'nodes' && neSel().length) { e.preventDefault(); const d = nudgeStep(e); if (mod) nudgeTell(); if (neMove(k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0, k === 'ArrowDown' ? -d : k === 'ArrowUp' ? d : 0)) { commit(); syncNe(); draw(); } return; }
  if (k.startsWith('Arrow') && S.sel.size) { e.preventDefault(); const d = nudgeStep(e); if (mod) nudgeTell(); const dx = k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0, dy = k === 'ArrowDown' ? -d : k === 'ArrowUp' ? d : 0; selShapes().forEach(s => transformShape(s, q => [q[0] + dx, q[1] + dy])); commit(); renderSel(); draw(); return; }
  if (mod || typeof kbRun === 'function') return;
  const map = { v: 'select', n: 'nodes', h: 'pan', r: 'rect', e: 'ellipse', c: 'circle', o: 'polygon', l: 'slot', p: 'poly', a: 'arc', t: 'text', k: 'chamfer', f: 'fillet', b: 'dogbone', x: 'trim', u: 'cut', m: 'measure', d: 'dim' };
  if (map[k.toLowerCase()]) setTool(map[k.toLowerCase()]);
});
window.addEventListener('keyup', e => { if (e.key === ' ') spaceDown = false; });

// ---------- panneau Dessin ----------
function syncStock() {
  const st = S.stock; st.originXY = originKey(st); if (st.offX === undefined) st.offX = 0; if (st.offY === undefined) st.offY = 0;
  if (!st.flip) st.flip = 'x'; $('#stFlip').value = st.flip;
  $('#stW').value = st.w; $('#stH').value = st.h; $('#stT').value = st.t; $('#stOZ').value = st.originZ; $('#stOX').value = st.offX; $('#stOY').value = st.offY;
  $$('#stOrigin button').forEach(b => b.setAttribute('aria-pressed', b.dataset.o === st.originXY));
  /* 1.712 : les champs d'abord ; une erreur plus bas (mode rotatif, origines de travail) ne doit pas les laisser vides */
  try { rotAxSync(); } catch (e) { console.warn(e); } try { if (typeof orgRender === 'function') { orgRender(); tlRender(); } } catch (e) { console.warn(e); } /* origines de travail et zones (issue 58) */
  const o = originOf(st); $('#originHint').textContent = 'X0 Y0 du G-code : ' + originLabel(st) + ', soit à ' + fr(o[0]) + ' / ' + fr(o[1]) + ' mm du coin bas gauche du brut.';
}
function rotAxSync() { if (typeof pjModeSync === 'function') pjModeSync(); }
$('#stFlip').onchange = e => { S.stock.flip = e.target.value; illRefresh(); recomputeAll(); commit(false); };
$('#faceView').onchange = e => { S.ui.faceView = e.target.value; snapVer++; relDirty = true; for (const id of [...S.sel]) { const s = shapeById(id); if (s && !shown(s)) S.sel.delete(id); } renderSel(); draw(); };
function originChanged() { syncStock(); commit(false); renderSel(); renderGuides(); draw(); gcDirty = true; if (curTab === 'gcode') renderGcode(); }
$$('#stOrigin button').forEach(b => b.onclick = () => { S.stock.originXY = b.dataset.o; originChanged(); });
$('#stOX').addEventListener('change', e => { S.stock.offX = +e.target.value || 0; originChanged(); });
$('#stOY').addEventListener('change', e => { S.stock.offY = +e.target.value || 0; originChanged(); });
[['#stW', 'w'], ['#stH', 'h'], ['#stT', 't']].forEach(([id, k]) => $(id).addEventListener('change', e => { const v = +e.target.value; if (v > 0) { S.stock[k] = v; originChanged(); if (k === 't' && typeof jtStock === 'function') jtStock(); } }));
$('#stOZ').onchange = e => { S.stock.originZ = e.target.value; illRefresh(); commit(false); gcDirty = true; };
function renderSel() {
  const ss = selShapes(), ids = ['#selX', '#selY', '#selW', '#selH']; $('#selCount').textContent = ss.length + (ss.length && units(ss).length !== ss.length ? ' · ' + units(ss).length + ' obj.' : '');
  if (!S.editTp) $('#tpApply').textContent = 'Calculer sur la sélection (' + S.sel.size + ')';
  tpSelInfo(); rotSync(); fitSoon(); layerSelSync(); draw();
  $$('#selAnchor button').forEach(b => b.setAttribute('aria-pressed', b.dataset.a === S.ui.selAnchor));
  { const a = $('#selRot'); if (a) a.disabled = !ss.length; if (!ss.length && a) a.value = ''; }
  if (!ss.length) { ids.forEach(i => { $(i).value = ''; $(i).disabled = true; }); $('#selHint').textContent = ''; { const b = $('#cfEditB'); if (b) b.hidden = true; } if (CF_T.includes(S.ui.tool)) cfBtns(S.ui.tool); return; }
  ids.forEach(i => $(i).disabled = false); const SF = selFrame(), b = { w: SF.w, h: SF.h }, pa = SF.pa, o = outXY(pa[0], pa[1]);
  $('#selHint').textContent = 'X / Y : position du point « ' + ORIGIN_LBL[S.ui.selAnchor] + ' » de la sélection, par rapport à l’origine. Largeur et hauteur changent en gardant ce point fixe.' + (SF.deg ? ' ' + tr('Cadre rotatif : largeur et hauteur sont mesurées dans le sens du vecteur tourné.') : '');
  { const b = $('#txEditB'); if (b) b.hidden = !txSelIsText(); }
  { const b = $('#cfEditB'); if (b) b.hidden = !(ss.length === 1 && ss[0].cf && cfFor(ss[0])); }
  if (CF_T.includes(S.ui.tool)) cfBtns(S.ui.tool);
  $('#selX').value = +o[0].toFixed(3); $('#selY').value = +o[1].toFixed(3); $('#selW').value = +b.w.toFixed(3); $('#selH').value = +b.h.toFixed(3);
  { const a = $('#selRot'); if (a && document.activeElement !== a) a.value = +(+selRot()).toFixed(2); }
  $('#selW').disabled = b.w < 1e-6; $('#selH').disabled = b.h < 1e-6;
  if (typeof dRefresh === 'function') dRefresh();
}
// boîte de la sélection dans le repère du cadre (tourné si « Cadre rotatif » est coché et que les formes ont un angle commun)
function selFrame() { const deg = typeof xfAng === 'function' ? xfAng() : 0; if (!deg) { const b = bbox(selShapes()); return { deg: 0, w: b.w, h: b.h, pa: anchorPt(b, S.ui.selAnchor) }; }
  const F = oFrame(deg), la = anchorPt({ x0: F.x0, y0: F.y0, x1: F.x1, y1: F.y1 }, S.ui.selAnchor); return { deg, F, la, w: F.x1 - F.x0, h: F.y1 - F.y0, pa: F.W(la) }; }
function applySelBox(which) {
  const ss = selShapes(); if (!ss.length) return; const b = bbox(ss), SF = selFrame();
  if (SF.deg) { const pa = SF.pa, F = SF.F;
    if (which === 'X' || which === 'Y') { const tgt = inXY(+$('#selX').value || 0, +$('#selY').value || 0); const dx = which === 'X' ? tgt[0] - pa[0] : 0, dy = which === 'Y' ? tgt[1] - pa[1] : 0; ss.forEach(s => transformShape(s, q => [q[0] + dx, q[1] + dy])); }
    else { const lock = $('#selLock').checked; let fx = SF.w > 1e-6 ? (+$('#selW').value || SF.w) / SF.w : 1, fy = SF.h > 1e-6 ? (+$('#selH').value || SF.h) / SF.h : 1; if (lock) { if (which === 'W') fy = fx; else fx = fy; } if (!(fx > 0) || !(fy > 0)) return; const la = SF.la; ss.forEach(s => transformShape(s, q => { const u = F.L(q); return F.W([la[0] + (u[0] - la[0]) * fx, la[1] + (u[1] - la[1]) * fy]); })); }
    commit(); renderSel(); draw(); return; }
  const pa = anchorPt(b, S.ui.selAnchor);
  if (which === 'X' || which === 'Y') { const tgt = inXY(+$('#selX').value || 0, +$('#selY').value || 0); const dx = which === 'X' ? tgt[0] - pa[0] : 0, dy = which === 'Y' ? tgt[1] - pa[1] : 0; ss.forEach(s => transformShape(s, q => [q[0] + dx, q[1] + dy])); }
  else { const lock = $('#selLock').checked; let fx = b.w > 1e-6 ? (+$('#selW').value || b.w) / b.w : 1, fy = b.h > 1e-6 ? (+$('#selH').value || b.h) / b.h : 1; if (lock) { if (which === 'W') fy = fx; else fx = fy; } if (!(fx > 0) || !(fy > 0)) return; ss.forEach(s => transformShape(s, q => [pa[0] + (q[0] - pa[0]) * fx, pa[1] + (q[1] - pa[1]) * fy])); }
  commit(); renderSel(); draw();
}
['X', 'Y', 'W', 'H'].forEach(k => $('#sel' + k).addEventListener('change', () => applySelBox(k)));
function anchorPt(b, k) { const r = k[0], c = k[1]; return [c === 'l' ? b.x0 : c === 'c' ? (b.x0 + b.x1) / 2 : b.x1, r === 'b' ? b.y0 : r === 'm' ? (b.y0 + b.y1) / 2 : b.y1]; }
$$('#selAnchor button').forEach(bt => bt.onclick = () => { S.ui.selAnchor = bt.dataset.a; renderSel(); draw(); });

// calques
// supprimer un calque : vide, il part tout de suite ; sinon on demande : déplacer ses vecteurs sur un autre calque, ou les supprimer avec lui
let layerDragId = null;
function layerMove(l, to) { const i = S.layers.indexOf(l); to = Math.max(0, Math.min(S.layers.length - 1, to)); if (i < 0 || to === i) return; S.layers.splice(to, 0, S.layers.splice(i, 1)[0]); commit(false); renderLayers(); }
function layerDup(l) { const nl = { ...JSON.parse(JSON.stringify(l)), id: uid(), name: l.name + ' ' + tr('(copie)'), visible: true, locked: false }; S.layers.splice(S.layers.indexOf(l) + 1, 0, nl); const ss = S.shapes.filter(s => s.layer === l.id); if (ss.length) copyToLayer(ss, nl); else { commit(false); renderLayers(); } }
function layerMenu(l, li, x, y) {
  const i = S.layers.indexOf(l), n = S.layers.length, mine = S.shapes.filter(s => s.layer === l.id);
  cmOpen([
    { label: 'Renommer', fn: () => { const t = li.querySelector('input[type=text]'); t.focus(); t.select(); } },
    { label: 'Dupliquer (avec ses vecteurs)', ico: 'dup', fn: () => layerDup(l) },
    { label: 'Copier le calque', ico: 'copy', fn: () => clipCopyLayer(l), off: !mine.length },
    { label: 'Coller', ico: 'paste', fn: () => clipPaste() },
    { label: 'Sélectionner ses vecteurs', fn: () => { S.sel.clear(); mine.forEach(s => { if (editable(s)) S.sel.add(s.id); }); renderSel(); draw(); }, off: !mine.length || l.locked || !l.visible },
    { label: 'Rendre actif', fn: () => { S.layerActive = l.id; renderLayers(); autosave(); }, off: S.layerActive === l.id },
    { label: l.clamp ? 'Calque normal (plus de bridage)' : 'Calque de bridage', fn: () => { l.clamp = !l.clamp; if (l.clamp && !(+l.clampH > 0)) l.clampH = 15; commit(true); renderLayers(); renderTpList(); draw(); toast(l.clamp ? trf('« {n} » est un calque de bridage : ses formes fermées sont des brides que les parcours évitent. Réglez leur hauteur sous le nom du calque.', { n: l.name }) : trf('« {n} » est redevenu un calque normal.', { n: l.name })); } },
    { label: l.v3 ? 'Retirer de la vue 3D éclatée' : 'Placer dans la vue 3D éclatée', fn: () => { if (l.v3) delete l.v3; else l.v3 = { z: 0, e: '' }; commit(true); renderLayers(); draw(); if (typeof rvSync === 'function') rvSync(); if (l.v3) toast(trf('« {n} » : réglez sa hauteur et son épaisseur dans la vue 3D sous le nom du calque. L’usinage n’en tient pas compte.', { n: l.name })); } },
    '-',
    { label: 'Mettre en premier', ico: 'top', fn: () => layerMove(l, 0), off: i === 0 },
    { label: 'Mettre en dernier', ico: 'bottom', fn: () => layerMove(l, n - 1), off: i === n - 1 },
    { label: 'Afficher seulement celui-ci', fn: () => { layerVis(l, true); } },
    '-',
    { label: 'Supprimer le calque', ico: 'del', danger: true, fn: () => layerDel(l), off: n < 2 }], x, y, l.name);
}
function layerDel(l) { const to = S.layers.find(x => x.id === S.layerActive && x !== l) || S.layers.find(x => x !== l); if (!to) return; const mine = S.shapes.filter(s => s.layer === l.id);
  const done = m => { S.layers = S.layers.filter(x => x !== l); if (S.layerActive === l.id) S.layerActive = to.id; commit(); renderLayers(); renderSel(); renderTpList(); draw(); toast(m); };
  if (!mine.length) return done(trf('Calque « {n} » supprimé.', { n: l.name }));
  const ids = new Set(mine.map(s => s.id)), used = S.tps.filter(t => (t.shapeIds || []).some(i => ids.has(i)));
  notice(trf('Le calque « {n} » contient {k} vecteur(s)', { n: l.name, k: mine.length }) + (used.length ? ' ' + trf('utilisé(s) par {p} parcours', { p: used.length }) : '') + '.', [
    { t: trf('Les déplacer sur « {m} »', { m: to.name }), primary: 1, fn: () => { mine.forEach(s => s.layer = to.id); done(trf('Calque supprimé ; ses vecteurs passent sur « {m} ».', { m: to.name })); } },
    { t: tr('Les supprimer aussi'), fn: () => { S.shapes = S.shapes.filter(s => !ids.has(s.id)); for (const id of ids) S.sel.delete(id); for (const t of used) { t.shapeIds = t.shapeIds.filter(i => !ids.has(i)); t.stale = true; } done(trf('Calque « {n} » et ses vecteurs supprimés.', { n: l.name }) + (used.length ? ' ' + tr('Vérifiez les parcours qui les utilisaient.') : '')); } }]); }
// Alt+clic (ou Ctrl/⌘+clic, ou appui long sur tablette) sur un œil : seul cet élément reste affiché ; encore une fois sur le seul affiché : tout réapparaît
function tpVis(tp, solo) { if (solo) { const so = soloVis(S.tps, tp); toast(so ? trf('Seul le parcours « {n} » est affiché et exporté (Alt+clic encore : tous).', { n: tp.name }) : tr('Tous les parcours sont affichés.')); } else tp.visible = !tp.visible; commit(false); gcDirty = true; renderTpList(); draw(); }
function soloVis(list, it) { const alone = it.visible && list.every(x => x === it || !x.visible); for (const x of list) x.visible = alone ? true : x === it; return !alone; }
const soloKey = e => !!(e && (e.altKey || e.ctrlKey || e.metaKey));
function longPress(b, fn) { if (!b) return; let t = 0, x0 = 0, y0 = 0, lpT = 0, on = false;
  /* au doigt : la ligne n'est pas glissable (sur iPad, le glisser natif annulait l'appui long), un petit tremblement ne l'annule pas, et le clic du relâchement ne rouvre pas l'élément sous le menu.
     Safari (iPhone, iPad) lance son propre geste d'appui long vers 500 ms et annule alors le pointeur (pointercancel) : on déclenche avant (450 ms) et l'annulation n'arrête pas l'appui tant que le doigt n'a pas bougé (le défilement, lui, le fait bouger) */
  const stop = () => { on = false; clearTimeout(t); if (b._dg) setTimeout(() => { b.draggable = true; b._dg = 0; }, 0); };
  const moved = (x, y) => { if (on && Math.hypot(x - x0, y - y0) > 10) stop(); };
  b.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; if (b.draggable) { b._dg = 1; b.draggable = false; } x0 = e.clientX; y0 = e.clientY; on = true; clearTimeout(t); t = setTimeout(() => { on = false; b._lp = fn(e) !== false; if (b._lp) { lpT = Date.now(); setTimeout(() => { b._lp = false; }, 900); } }, 450); /* la marque ne vit que le temps du relâchement : sinon l'option choisie ensuite dans le menu (Supprimer, Modifier) était avalée */ }); /* fn renvoie false : appui long ignoré */
  b.addEventListener('pointermove', e => moved(e.clientX, e.clientY));
  b.addEventListener('touchmove', e => { const p = e.touches[0]; if (p) moved(p.clientX, p.clientY); }, { passive: true });
  b.addEventListener('pointerup', stop); b.addEventListener('touchend', stop, { passive: true });
  b.addEventListener('pointercancel', () => { if (b._dg) setTimeout(() => { b.draggable = true; b._dg = 0; }, 0); });
  b.addEventListener('click', e => { if (Date.now() - lpT < 900) { lpT = 0; b._lp = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  b.addEventListener('contextmenu', e => { if (on || b._lp || Date.now() - lpT < 900) e.preventDefault(); }); }
function layerVis(l, solo) { if (solo) { const so = soloVis(S.layers, l); toast(so ? trf('Seul le calque « {n} » est affiché (Alt+clic encore : tous).', { n: l.name }) : tr('Tous les calques sont affichés.')); } else l.visible = !l.visible; const hid = new Set(S.layers.filter(x => !x.visible).map(x => x.id)); S.shapes.filter(s => hid.has(s.layer)).forEach(s => S.sel.delete(s.id)); commit(false); renderLayers(); renderSel(); draw(); }
/* pastille de chaque calque : « sélectionnés/total » encadrée quand une forme du calque est sélectionnée (indépendant de la couleur et du calque actif) */
function layerSelSync() { const ul = document.getElementById('layerList'); if (!ul) return; const tot = new Map(), sel = new Map(), l0 = S.layers[0] && S.layers[0].id;
  for (const sh of S.shapes) { const k = sh.layer || l0; tot.set(k, (tot.get(k) || 0) + 1); if (S.sel.has(sh.id)) sel.set(k, (sel.get(k) || 0) + 1); }
  for (const li of ul.querySelectorAll('li.layer')) { const c = li.querySelector('.chip'); if (!c) continue; const n = tot.get(li.dataset.lid) || 0, k = sel.get(li.dataset.lid) || 0, t = k ? k + '/' + n : String(n);
    if (c.textContent !== t) c.textContent = t; c.classList.toggle('lsel', k > 0); c.title = k ? trf('{k} forme(s) sélectionnée(s) sur {n} dans ce calque', { k, n }) : trf('{n} forme(s) dans ce calque', { n }); } }
function renderLayers() { snapVer++;
  const ul = $('#layerList'); ul.innerHTML = ''; setTimeout(layerSelSync, 0);
  for (const l of S.layers) {
    const n = S.shapes.filter(s => s.layer === l.id).length, li = document.createElement('li'); li.className = 'layer' + (l.id === S.layerActive ? ' on' : '');
    li.innerHTML = '<input type="radio" name="actLayer" aria-label="Calque actif"><input type="color" class="lcol" title="Couleur des traits du calque" aria-label="Couleur des traits du calque"><input type="text" aria-label="Nom du calque"><span class="chip mono"></span>'
      + '<button class="fbadge' + (l.face === 2 ? ' f2' : '') + '" data-l="face" title="' + (l.clamp ? 'Brides utilisées pour : cliquer pour changer (F1, F2, F1+2 : les deux faces)' : 'Face usinée : cliquer pour changer (F1 = dessus, F2 = dessous)') + '">' + (l.face === 'both' ? 'F1+2' : l.face === 2 ? 'F2' : 'F1') + '</button>'
      + '<button class="iconbtn" data-l="vis" title="' + escHtml(tr(l.visible ? 'Masquer' : 'Afficher') + ' · ' + tr('Alt+clic : seulement ce calque (encore : tous)')) + '" aria-label="Visibilité"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>' + (l.visible ? '' : '<path d="M4 4l16 16"/>') + '</svg></button>'
      + '<button class="iconbtn" data-l="lock" title="' + (l.locked ? 'Déverrouiller' : 'Verrouiller') + '" aria-label="Verrou"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="9" rx="1.5"/>' + (l.locked ? '<path d="M8 11V8a4 4 0 0 1 8 0v3"/>' : '<path d="M8 11V8a4 4 0 0 1 7.5-2"/>') + '</svg></button>'
      + '<button class="iconbtn lmv" data-l="up" title="Monter" aria-label="Monter"' + (S.layers.indexOf(l) ? '' : ' disabled') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 15 6-6 6 6"/></svg></button><button class="iconbtn lmv" data-l="down" title="Descendre" aria-label="Descendre"' + (S.layers.indexOf(l) < S.layers.length - 1 ? '' : ' disabled') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg></button>'
      + '<button class="iconbtn ldel" data-l="del" title="Supprimer le calque" aria-label="Supprimer le calque"' + (S.layers.length > 1 ? '' : ' disabled') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>'; // corbeille (1.563) ; Supprimer, Dupliquer… aussi au clic droit sur le calque
    const rad = li.querySelector('input[type=radio]'), name = li.querySelector('input[type=text]'), col = li.querySelector('input[type=color]'); rad.checked = l.id === S.layerActive; name.value = l.name;
    col.value = l.color || '#161616'; col.oninput = () => { l.color = col.value; draw(); }; col.onchange = () => { l.color = col.value; commit(false); draw(); }; li.dataset.lid = l.id; li.querySelector('.chip').textContent = n;
    rad.onchange = () => { S.layerActive = l.id; renderLayers(); autosave(); };
    if (l.clamp) { li.classList.add('lclamp'); const d = document.createElement('div'); d.className = 'lclampv'; d.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 20h16M7 20v-6h10v6M9 14V6h6v8M6 6h12"/></svg><span>' + escHtml(tr('Brides · hauteur')) + '</span><input type="number" min="0" step="1" aria-label="' + escHtml(tr('Hauteur des brides au-dessus du brut (mm)')) + '" title="' + escHtml(tr('Hauteur des brides au-dessus du brut (mm)')) + '"><span>mm</span>'; const inp = d.querySelector('input'); inp.value = +l.clampH || 0; inp.onchange = () => { l.clampH = Math.max(0, +inp.value || 0); commit(true); renderTpList(); draw(); }; inp.onclick = e => e.stopPropagation(); li.appendChild(d); }
    if (l.v3) { const d = document.createElement('div'); d.className = 'lclampv l3dv'; d.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/></svg><span>' + escHtml(tr('Vue 3D · Z')) + '</span><input type="number" step="1" data-k="z" title="' + escHtml(tr('Hauteur du dessus des pièces de ce calque dans la vue 3D (mm, 0 = dessus du brut). Pour voir l’assemblage ; l’usinage n’en tient pas compte.')) + '"><span>' + escHtml(tr('ép.')) + '</span><input type="number" min="0" step="0.5" data-k="e" placeholder="' + fr(+S.stock.t || 0, 1) + '" title="' + escHtml(tr('Épaisseur des pièces dans la vue 3D (vide : celle du brut)')) + '"><span>mm</span>';
      d.querySelectorAll('input').forEach(inp => { const k = inp.dataset.k; inp.value = l.v3[k] === '' || l.v3[k] == null ? '' : l.v3[k]; inp.onchange = () => { l.v3[k] = inp.value === '' ? (k === 'z' ? 0 : '') : +inp.value; commit(true); draw(); if (typeof rvSync === 'function') rvSync(); }; inp.onclick = e => e.stopPropagation(); }); li.appendChild(d); } /* 1.720 (issue 113) : position du calque dans une vue 3D éclatée, sans effet sur l'usinage */
    name.onchange = () => { l.name = name.value.trim() || l.name; commit(false); };
    li.querySelectorAll('[data-l]').forEach(b => b.onclick = ev => {
      const a = b.dataset.l;
      if (a === 'face' && l.clamp) { l.face = l.face === 2 ? 'both' : l.face === 'both' ? 1 : 2; commit(true); renderLayers(); draw(); toast(trf('Brides de « {n} » : {f}.', { n: l.name, f: l.face === 'both' ? tr('les deux faces') : trf('face {f}', { f: l.face === 2 ? 2 : 1 }) })); return; } /* 1.644 : bride : face 1, face 2 ou les deux */
      if (a === 'face') { l.face = l.face === 2 ? 1 : 2; for (const tp of S.tps) { const sh = tp.shapeIds.map(shapeById).filter(Boolean); if (sh.length && sh.every(x => x.layer === l.id)) tp.face = l.face; } commit(true); renderLayers(); draw(); toast('Calque « ' + l.name + ' » : face ' + l.face + (l.face === 2 ? ' (dessous)' : ' (dessus)') + '.'); return; }
      if (a === 'vis') { if (b._lp) { b._lp = false; return; } layerVis(l, soloKey(ev)); return; }
      if (a === 'lock') { l.locked = !l.locked; if (l.locked) S.shapes.filter(s => s.layer === l.id).forEach(s => S.sel.delete(s.id)); }
      if (a === 'del') { layerDel(l); return; }
      if (a === 'up' || a === 'down') { layerMove(l, S.layers.indexOf(l) + (a === 'up' ? -1 : 1)); return; }
      commit(false); renderLayers(); renderSel(); draw();
    });
    longPress(li.querySelector('[data-l="vis"]'), () => layerVis(l, true));
    // clic droit (appui long sur tablette) : menu du calque ; glisser-déposer pour le ranger (les flèches font la même chose)
    li.addEventListener('contextmenu', e => { if (e.target === name && document.activeElement === name) return; /* nom en cours de saisie : menu du navigateur (copier, coller) */ e.preventDefault(); e.stopPropagation(); layerMenu(l, li, e.clientX, e.clientY); });
    longPress(li, e => { if (e.target !== name && e.target.closest('button, input') || document.activeElement === name) return false; const r = li.getBoundingClientRect(); layerMenu(l, li, r.left + 40, r.top + r.height / 2); });
    li.draggable = true; li.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') li.draggable = !e.target.closest('input'); });
    li.addEventListener('dragstart', e => { layerDragId = l.id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', l.id); } catch { } li.classList.add('dragging'); });
    li.addEventListener('dragend', () => { layerDragId = null; li.classList.remove('dragging'); $$('#layerList .dropb, #layerList .dropa').forEach(x => x.classList.remove('dropb', 'dropa')); });
    li.addEventListener('dragover', e => { if (!layerDragId || layerDragId === l.id) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const r = li.getBoundingClientRect(), af = e.clientY > r.top + r.height / 2; li.classList.toggle('dropa', af); li.classList.toggle('dropb', !af); });
    li.addEventListener('dragleave', () => li.classList.remove('dropb', 'dropa'));
    li.addEventListener('drop', e => { if (!layerDragId || layerDragId === l.id) return; e.preventDefault(); const r = li.getBoundingClientRect(), af = e.clientY > r.top + r.height / 2, from = S.layers.findIndex(x => x.id === layerDragId); if (from < 0) return; const m = S.layers.splice(from, 1)[0]; S.layers.splice(S.layers.indexOf(l) + (af ? 1 : 0), 0, m); layerDragId = null; commit(false); renderLayers(); });
    ul.appendChild(li);
  }
}
// repères
function renderGuides() {
  const ul = $('#guideList'); ul.innerHTML = ''; const all = [...S.guides.x.map((v, i) => ['x', i, v]), ...S.guides.y.map((v, i) => ['y', i, v])];
  if (!all.length) { ul.innerHTML = '<li class="hint">Aucun repère.</li>'; return; }
  for (const [axis, i, v] of all) {
    const li = document.createElement('li'); li.dataset.g = axis + i; const lk = guideLk(axis); li.innerHTML = '<span class="mono"></span><input data-u="len" type="number" step="0.1" aria-label="Position du repère"><button class="iconbtn glk" aria-pressed="' + !!lk[i] + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="' + (lk[i] ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V8a4 4 0 0 1 7.5-2') + '"/></svg></button><button class="iconbtn gdel" title="Supprimer" aria-label="Supprimer le repère"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
    { const b = li.querySelector('.glk'), t = tr(lk[i] ? 'Débloquer le repère' : 'Bloquer le repère (il ne se déplace plus à la souris)'); b.title = t; b.setAttribute('aria-label', t); b.onclick = () => { lk[i] = !lk[i]; commit(false); renderGuides(); draw(); }; }
    li.querySelector('span').textContent = axis === 'x' ? 'Vertical X =' : 'Horizontal Y =';
    const inp = li.querySelector('input'); inp.value = +(axis === 'x' ? outXY(v, 0)[0] : outXY(0, v)[1]).toFixed(3);
    inp.onchange = () => { const w = axis === 'x' ? inXY(+inp.value, 0)[0] : inXY(0, +inp.value)[1]; S.guides[axis][i] = w; commit(false); draw(); };
    li.querySelector('.gdel').onclick = () => { guideDel(axis, i); commit(false); renderGuides(); draw(); };
    ul.appendChild(li);
  }
}

// ---------- opérations ----------
function regionPaths(shapes) {
  const inside = (P, Q) => { const st = Math.max(1, Math.floor(P.length / 64)); for (let k = 0; k < P.length; k += st) if (!pip(P[k], Q)) return false; return true; }; // contenu en entier (pas seulement son premier point : deux cercles égaux qui se chevauchent donnaient un OU exclusif)
  const cl = shapes.filter(s => s.closed && s.pts.length > 2);
  return cl.map(s => { const a = Math.abs(area(s.pts)), depth = cl.filter(o => o !== s && Math.abs(area(o.pts)) > a * (1 + 1e-9) && inside(s.pts, o.pts)).length; const pos = area(s.pts) > 0; return toCP(pos === (depth % 2 === 0) ? s.pts : s.pts.slice().reverse()); });
}
function cBool(type, subj, clip) { const c = new ClipperLib.Clipper(); c.AddPaths(subj, ClipperLib.PolyType.ptSubject, true); if (clip.length) c.AddPaths(clip, ClipperLib.PolyType.ptClip, true); const s = []; c.Execute(type, s, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero); return s; }
function simplifyLoop10(l) { const q = l.map(p => [p[0], p[1], 0]); q.push(q[0]); const r = rdp3(q, 0.01); r.pop(); return r.length >= 3 ? r.map(p => [p[0], p[1]]) : l; }
function simplifyLoop(l) { const q = l.map(p => [p[0], p[1], 0]); q.push(q[0]); const r = rdp3(q, 0.003); r.pop(); return r.map(p => [p[0], p[1]]); }
function replaceMany(olds, loops, layer) {
  const ids = new Set(olds.map(s => s.id)); S.shapes = S.shapes.filter(s => !ids.has(s.id)); S.sel.clear();
  const made = loops.map(l => mkShape(arcNodesFrom(l, true) || nodesFromPts(simplifyLoop(l)), true, { layer })).filter(Boolean); made.forEach(m => S.sel.add(m.id));
  for (const tp of S.tps) if (tp.shapeIds.some(id => ids.has(id))) tp.shapeIds = [...tp.shapeIds.filter(id => !ids.has(id)), ...made.map(m => m.id)];
  return made;
}
function arrange(kind) {
  const im = S.imgSel && imgById(S.imgSel);
  const reorder = (arr, isSel) => {
    if (kind === 'zFront') return arr.filter(x => !isSel(x)).concat(arr.filter(isSel));
    if (kind === 'zBack') return arr.filter(isSel).concat(arr.filter(x => !isSel(x)));
    const a = arr.slice();
    if (kind === 'zUp') { for (let i = a.length - 2; i >= 0; i--) if (isSel(a[i]) && !isSel(a[i + 1])) [a[i], a[i + 1]] = [a[i + 1], a[i]]; }
    else { for (let i = 1; i < a.length; i++) if (isSel(a[i]) && !isSel(a[i - 1])) [a[i], a[i - 1]] = [a[i - 1], a[i]]; }
    return a;
  };
  if (im && !S.sel.size) { S.images = reorder(S.images, x => x === im); commit(false); renderImgPanel(); draw(); return; }
  if (!S.sel.size) { toast('Sélectionnez des vecteurs ou une image.'); return; }
  S.shapes = reorder(S.shapes, x => S.sel.has(x.id)); commit(false); draw();
}
function doBool(kind) {
  const ord = selOrdered().filter(s => s.closed && s.pts.length > 2); if (ord.length < 2) return toast('Sélectionnez au moins deux formes fermées.');
  const first = ord[0], base = first.g ? ord.filter(s => s.g === first.g) : [first], others = ord.filter(s => !base.includes(s));
  let res;
  if (kind === 'union') res = cBool(ClipperLib.ClipType.ctUnion, regionPaths(ord), []);
  else { if (!others.length) return toast('Sélectionnez aussi les vecteurs à ' + (kind === 'sub' ? 'soustraire.' : 'croiser.')); res = cBool(kind === 'sub' ? ClipperLib.ClipType.ctDifference : ClipperLib.ClipType.ctIntersection, regionPaths(base), regionPaths(others)); }
  const loops = loopsOf(res); if (!loops.length) return toast('Le résultat est vide.');
  replaceMany(ord, loops, first.layer); commit(); renderSel(); draw(); toast(loops.length + ' contour(s) obtenu(s).');
}
function relMoveBy(it, dx, dy) { it.x += dx; it.y += dy; if (relLinked(it)) { const im = imgById(it.src); if (im) { im.x = it.x; im.y = it.y; } } }
function relOrgDone() { relBump(); relDirty = true; commit(false); relPanel(true); if (typeof renderImgPanel === 'function') renderImgPanel(true); draw(); }
const relItems = () => relSelIds().map(id => S.relief.items.find(i => i.id === id)).filter(Boolean);
const boxOf = bs => ({ x0: Math.min(...bs.map(b => b.x0)), y0: Math.min(...bs.map(b => b.y0)), x1: Math.max(...bs.map(b => b.x1)), y1: Math.max(...bs.map(b => b.y1)) });
function relAlign(kind) {
  let us = relItems(), ref; const mode = S.ui.alignRef || 'sel'; if (!us.length) return toast(tr('Sélectionnez un relief.'));
  if (mode === 'first') { if (us.length < 2) return toast(tr('Sélectionnez au moins deux reliefs (Maj + clic) : le premier sert de référence.')); ref = relBox(us[0]); us = us.slice(1); }
  else if (mode === 'last') { if (us.length < 2) return toast(tr('Sélectionnez au moins deux reliefs (Maj + clic) : le dernier sert de référence.')); const L = us[us.length - 1]; ref = relBox(L); us = us.slice(0, -1); }
  else ref = mode === 'stock' || us.length === 1 ? { x0: 0, y0: 0, x1: S.stock.w, y1: S.stock.h } : boxOf(us.map(relBox));
  for (const it of us) { const b = relBox(it); let dx = 0, dy = 0;
    if (kind === 'L') dx = ref.x0 - b.x0; if (kind === 'CH') dx = (ref.x0 + ref.x1) / 2 - (b.x0 + b.x1) / 2; if (kind === 'R') dx = ref.x1 - b.x1;
    if (kind === 'T') dy = ref.y1 - b.y1; if (kind === 'CV') dy = (ref.y0 + ref.y1) / 2 - (b.y0 + b.y1) / 2; if (kind === 'B') dy = ref.y0 - b.y0; relMoveBy(it, dx, dy); }
  relOrgDone(); if (mode === 'sel' && us.length === 1) toast(tr('Un seul relief : aligné sur le brut.'));
}
function relDistribute(axis) {
  const mode = S.ui.alignRef || 'sel', all = relItems(), X = axis === 'x', lo = b => X ? b.x0 : b.y0, size = b => X ? b.w : b.h, mv = (it, d) => relMoveBy(it, X ? d : 0, X ? 0 : d);
  if (mode === 'first') { if (all.length < 2) return toast(tr('Sélectionnez au moins deux reliefs (Maj + clic) : le premier sert de point de départ.')); const gap = Math.max(0, +S.ui.distGap || 0); let pos = X ? relBox(all[0]).x1 : relBox(all[0]).y1;
    for (const it of all.slice(1)) { const b = relBox(it); mv(it, pos + gap - lo(b)); pos += gap + size(b); } return relOrgDone(); }
  const bs = all.map(it => ({ it, b: relBox(it) })).sort((a, c) => lo(a.b) - lo(c.b));
  if (mode === 'stock') { if (!bs.length) return toast(tr('Sélectionnez un relief.')); const Lg = X ? S.stock.w : S.stock.h, gap = (Lg - bs.reduce((a, o) => a + size(o.b), 0)) / (bs.length + 1); let pos = gap; for (const o of bs) { mv(o.it, pos - lo(o.b)); pos += size(o.b) + gap; } return relOrgDone(); }
  if (bs.length < 3) return toast(tr('Sélectionnez au moins trois reliefs (Maj + clic).'));
  const span = (X ? bs[bs.length - 1].b.x1 : bs[bs.length - 1].b.y1) - lo(bs[0].b), gap = (span - bs.reduce((a, o) => a + size(o.b), 0)) / (bs.length - 1); let pos = lo(bs[0].b);
  for (const o of bs) { mv(o.it, pos - lo(o.b)); pos += size(o.b) + gap; } relOrgDone();
}
function doAlign(kind) {
  const ss = selShapes(); if (!ss.length && relSelIds().length) return relAlign(kind); if (!ss.length) return toast('Sélectionnez des vecteurs.');
  const mode = S.ui.alignRef || 'sel', stockB = { x0: 0, y0: 0, x1: S.stock.w, y1: S.stock.h };
  let us = units(ss), ref;
  if (mode === 'first') { if (us.length < 2) return toast('Sélectionnez au moins deux vecteurs : le premier sert de référence.');
    const fu = firstUnit(us); ref = bbox(fu); us = us.filter(u => u !== fu); }
  else if (mode === 'last') { if (us.length < 2) return toast('Sélectionnez au moins deux vecteurs : le dernier sert de référence.'); /* 1.656 (issue 101) : on sélectionne ce qui bouge, puis la référence en dernier */
    const lu = lastUnit(us); ref = bbox(lu); us = us.filter(u => u !== lu); }
  else ref = mode === 'stock' || us.length === 1 ? stockB : bbox(ss);
  for (const u of us) { const b = bbox(u); let dx = 0, dy = 0;
    if (kind === 'L') dx = ref.x0 - b.x0; if (kind === 'CH') dx = (ref.x0 + ref.x1) / 2 - (b.x0 + b.x1) / 2; if (kind === 'R') dx = ref.x1 - b.x1;
    if (kind === 'T') dy = ref.y1 - b.y1; if (kind === 'CV') dy = (ref.y0 + ref.y1) / 2 - (b.y0 + b.y1) / 2; if (kind === 'B') dy = ref.y0 - b.y0;
    u.forEach(s => transformShape(s, q => [q[0] + dx, q[1] + dy])); }
  commit(); renderSel(); draw(); if (mode === 'sel' && us.length === 1) toast('Un seul vecteur : aligné sur le brut.');
}
function lastUnit(us) { const o = selOrdered(), f = o[o.length - 1]; return us.find(u => u.includes(f)) || us[us.length - 1]; }
function firstUnit(us) { const f = selOrdered()[0]; return us.find(u => u.includes(f)) || us[0]; }
function selOrderUnits(us) { const ord = selOrdered(), rank = u => Math.min(...u.map(s => { const k = ord.indexOf(s); return k < 0 ? 1e9 : k; })); return us.slice().sort((a, b) => rank(a) - rank(b)); }
function doDistribute(axis) {
  if (!selShapes().length && relSelIds().length) return relDistribute(axis);
  const mode = S.ui.alignRef || 'sel', all = units(selShapes());
  if (mode === 'first') {
    if (all.length < 2) return toast('Sélectionnez au moins deux vecteurs : le premier sert de point de départ.');
    const us = selOrderUnits(all), gap = Math.max(0, +S.ui.distGap || 0); let pos = axis === 'x' ? bbox(us[0]).x1 : bbox(us[0]).y1;
    for (const u of us.slice(1)) { const b = bbox(u), d = pos + gap - (axis === 'x' ? b.x0 : b.y0); u.forEach(s => transformShape(s, q => axis === 'x' ? [q[0] + d, q[1]] : [q[0], q[1] + d])); pos += gap + (axis === 'x' ? b.w : b.h); }
    commit(); renderSel(); draw(); return;
  }
  if (mode === 'stock') {
    if (!all.length) return toast('Sélectionnez des vecteurs.');
    const bs = all.map(u => ({ u, b: bbox(u) })).sort((a, c) => axis === 'x' ? a.b.x0 - c.b.x0 : a.b.y0 - c.b.y0), L = axis === 'x' ? S.stock.w : S.stock.h;
    const tot = bs.reduce((a, o) => a + (axis === 'x' ? o.b.w : o.b.h), 0), gap = (L - tot) / (bs.length + 1); let pos = gap;
    for (const o of bs) { const d = pos - (axis === 'x' ? o.b.x0 : o.b.y0); o.u.forEach(s => transformShape(s, q => axis === 'x' ? [q[0] + d, q[1]] : [q[0], q[1] + d])); pos += (axis === 'x' ? o.b.w : o.b.h) + gap; }
    commit(); renderSel(); draw(); if (gap < 0) toast('Les vecteurs sont plus grands que le brut.'); return;
  }
  const us = all; if (us.length < 3) return toast('Sélectionnez au moins trois vecteurs.');
  const bs = us.map(u => ({ u, b: bbox(u) })).sort((a, c) => axis === 'x' ? a.b.x0 - c.b.x0 : a.b.y0 - c.b.y0);
  const size = b => axis === 'x' ? b.w : b.h, lo = b => axis === 'x' ? b.x0 : b.y0;
  const span = (axis === 'x' ? bs[bs.length - 1].b.x1 : bs[bs.length - 1].b.y1) - lo(bs[0].b), gap = (span - bs.reduce((a, o) => a + size(o.b), 0)) / (bs.length - 1);
  let pos = lo(bs[0].b); for (const o of bs) { const d = pos - lo(o.b); o.u.forEach(s => transformShape(s, q => axis === 'x' ? [q[0] + d, q[1]] : [q[0], q[1] + d])); pos += size(o.b) + gap; }
  commit(); renderSel(); draw();
}
// copie la sélection sur un calque (les copies sont sélectionnées, les originaux restent en place)
/* nouveau calque (nom « Calque N » libre, couleur suivante), ajouté à la liste ; 1.700 : aussi depuis le clic droit « Mettre / Copier sur le calque » */
function newLayer() { const pal = ['#161616', '#c0392b', '#1f6fe0', '#12935a', '#9b3ad1', '#d35400', '#00838f', '#7f8c8d']; let n = S.layers.length + 1; while (S.layers.some(x => x.name === tr('Calque') + ' ' + n)) n++; const l = { id: uid(), name: tr('Calque') + ' ' + n, visible: true, locked: false, color: pal[S.layers.length % pal.length] }; S.layers.push(l); return l; }
function moveToLayer(ss, l) { ss.forEach(s => s.layer = l.id); commit(false); renderLayers(); renderSel(); draw(); toast(trf('Déplacé sur le calque « {n} ».', { n: l.name })); }
function copyToLayer(ss, l) { const gm = new Map(), made = []; for (const s of ss) { const n = copyShapes([s], q => [q[0], q[1]], gm)[0]; if (!n) continue; n.layer = l.id; if (s.rot) n.rot = s.rot; made.push(n); } S.sel.clear(); made.forEach(n => S.sel.add(n.id)); commit(); renderLayers(); renderSel(); draw(); toast(trf('{n} vecteur(s) copié(s) sur le calque « {l} ».', { n: made.length, l: l.name })); }
// presse-papiers de COPO : vecteurs (gardé aussi dans le navigateur, pour coller dans un autre projet ou un autre onglet) ou relief
let CLIP = null, clipN = 0;
function clipCopy(cut) {
  const ss = selShapes();
  if (!ss.length && !cut && curTab === 'parcours' && !S.relSel) { const tp = S.tps.find(t => t.id === S.activeTp); if (tp) return clipCopyTps([tp]); } /* onglet Parcours, aucun vecteur sélectionné : le parcours actif */
  if (!ss.length && S.relSel) return clipCopyRel(S.relSel);
  if (!ss.length) return toast(tr('Sélectionnez des vecteurs à copier.'));
  CLIP = { kind: 'shapes', src: WID, t: Date.now(), items: ss.map(x => ({ nodes: x.nodes.map(cloneNode), closed: x.closed, layer: x.layer, g: x.g || null, rot: x.rot || 0 })), layers: S.layers.filter(l => ss.some(x => x.layer === l.id)).map(l => ({ id: l.id, name: l.name, color: l.color })) }; clipN = 0;
  try { LS.set('copo.clip', JSON.stringify(CLIP)); } catch { }
  if (cut) { const ids = new Set(ss.map(x => x.id)); S.shapes = S.shapes.filter(x => !ids.has(x.id)); S.sel.clear(); S.ne = null; commit(); renderSel(); draw(); }
  toast(trf(cut ? '{n} vecteur(s) coupé(s) : Ctrl+V pour les coller.' : '{n} vecteur(s) copié(s) : Ctrl+V pour les coller.', { n: ss.length }));
}
function clipPaste() {
  let C = CLIP; { let o = null; try { o = JSON.parse(LS.get('copo.clip') || 'null'); } catch { } /* le presse-papiers du navigateur est commun aux fenêtres : le plus récent l'emporte */ if (o && (o.items || o.tps || o.kind === 'relief') && (!C || (o.t || 0) >= (C.t || 0))) C = o; }
  if (!C) return toast(tr('Rien à coller : copiez d’abord des vecteurs (Ctrl+C).'));
  if (C.kind === 'tps' || C.kind === 'layer') return clipPasteTps(C);
  if (C.kind === 'relief') return clipPasteRel(C);
  const other = C.src && C.src !== WID, d = other ? 0 : 10 * ++clipN, gm = new Map(); S.sel.clear(); /* depuis une autre fenêtre : collé au même endroit */ S.selDim = null; if (S.relSel) { S.relSel = null; relPanel(); }
  for (const it of C.items) { let g = null; if (it.g) { if (!gm.has(it.g)) gm.set(it.g, uid()); g = gm.get(it.g); }
    const n = mkShape(it.nodes.map(cloneNode), it.closed, { layer: other ? clipLayerFor(C, it.layer) : S.layers.some(l => l.id === it.layer) ? it.layer : S.layerActive, g }); if (!n) continue; transformShape(n, q => [q[0] + d, q[1] - d]); if (it.rot) n.rot = it.rot; S.sel.add(n.id); }
  if (curTab !== 'dessin' && curTab !== 'parcours') setTab('dessin'); commit(); renderLayers(); renderSel(); draw(); toast(d ? trf('{n} vecteur(s) collé(s), décalé(s) de {d} mm.', { n: S.sel.size, d }) : trf('{n} vecteur(s) collé(s) au même endroit.', { n: S.sel.size }));
}
// ---- copier-coller de reliefs, aussi d'une fenêtre à l'autre : l'élément et sa grille de hauteurs passent par la mémoire du navigateur (trop gros pour le presse-papiers simple) ----
async function clipCopyRel(id) { const it = S.relief.items.find(i => i.id === id); if (!it) return; const g = relGrid[id]; if (!g) return toast(tr('Relief encore en chargement.'));
  const t = Date.now(); try { await idbPutImg('clip_rel', { t, it: JSON.parse(JSON.stringify(it)), g: relPack(g), mesh: relMesh[id] || null }); } catch { return toast(tr('Copie impossible : la mémoire du navigateur est pleine.')); }
  clipSet({ kind: 'relief', src: WID, t, id, name: it.name }, trf('Relief « {n} » copié : Ctrl+V pour le coller (ici ou dans une autre fenêtre de COPO).', { n: it.name })); }
async function clipPasteRel(C) {
  let r = null; try { const db = await idb(); r = await new Promise((res, rej) => { const q = db.transaction('images').objectStore('images').get('clip_rel'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch { }
  const D = r && r.src && r.src.t === C.t ? r.src : null; if (!D) return toast(tr('Le relief copié n’a pas été retrouvé : copiez-le de nouveau.'));
  const other = C.src !== WID, d = other ? 0 : 10 * ++clipN, c = JSON.parse(JSON.stringify(D.it)); delete c.id; c.name = other ? D.it.name : D.it.name + ' ' + tr('(copie)'); c.x = (+c.x || 0) + d; c.y = (+c.y || 0) - d; if (c.kind === 'image') c.linked = false;
  const g = relUnpack(D.g); if (!g) return toast(tr('Le relief copié n’a pas été retrouvé : copiez-le de nouveau.'));
  if (curTab !== 'relief') setTab('relief'); relAdd(c, g); if (D.mesh) { relMesh[c.id] = D.mesh; idbPutImg('relm_' + c.id, D.mesh).catch(() => { }); if (relTwo(c)) relTwinRaster(c, true); }
  toast(d ? trf('Relief collé, décalé de {d} mm.', { d }) : tr('Relief collé au même endroit.')); }
// ---- copier-coller de parcours et de calques, aussi d'une fenêtre de COPO à l'autre (issue 45) ----
// calque d'arrivée d'un vecteur venu d'une autre fenêtre : le calque du même nom, sinon il est créé (même couleur)
function clipLayerFor(C, lid) { const src = (C.layers || []).find(l => l.id === lid); if (!src) return S.layerActive; let l = S.layers.find(x => x.name === src.name); if (!l) { l = { id: uid(), name: src.name, visible: true, locked: false, ...(src.color ? { color: src.color } : {}) }; S.layers.push(l); } return l.id; }
const TP_KEEP = ['id', 'name', 'nameAuto', 'type', 'toolId', 'shapeIds', 'relIds', 'p', 'visible', 'face', 'vclrOf', 'ownShapes'];
function clipPack(tps, extraShapes) {
  const set = new Set(tps), more = S.tps.filter(x => x.vclrOf && tps.some(t => t.id === x.vclrOf)); more.forEach(x => set.add(x)); /* dégagement lié d'un V-carving : copié avec lui */
  const L = S.tps.filter(t => set.has(t)), sid = new Set(extraShapes ? extraShapes.map(s => s.id) : []), tid = new Set();
  for (const t of L) { (t.shapeIds || []).forEach(i => sid.add(i)); ((t.p && t.p.ilFrames) || []).forEach(i => sid.add(i)); [t.toolId, t.p && t.p.toolId, t.p && t.p.roughTool, t.p && t.p.restTool, t.p && t.p.clrTool, ...((t.p && t.p.clrTools) || [])].forEach(i => i && tid.add(i)); }
  const ss = S.shapes.filter(s => sid.has(s.id));
  return { src: WID, t: Date.now(), tps: L.map(t => { const o = {}; for (const k of TP_KEEP) if (t[k] !== undefined) o[k] = JSON.parse(JSON.stringify(t[k])); return o; }),
    shapes: ss.map(x => ({ id: x.id, nodes: x.nodes.map(cloneNode), closed: x.closed, layer: x.layer, g: x.g || null, rot: x.rot || 0 })), tools: S.tools.filter(t => tid.has(t.id)).map(t => JSON.parse(JSON.stringify(t))),
    layers: S.layers.filter(l => ss.some(x => x.layer === l.id)).map(l => ({ id: l.id, name: l.name, color: l.color })) }; }
function clipSet(C, msg) { CLIP = C; clipN = 0; try { LS.set('copo.clip', JSON.stringify(C)); } catch { toast(tr('Trop gros pour le presse-papiers de COPO.')); return; } toast(msg); }
function clipCopyTps(tps) { const C = { kind: 'tps', ...clipPack(tps) }; clipSet(C, trf('{n} parcours copié(s), avec leurs vecteurs et leurs fraises : Ctrl+V pour les coller (ici ou dans une autre fenêtre de COPO).', { n: C.tps.length })); }
function clipCopyLayer(l) { const ss = S.shapes.filter(s => s.layer === l.id), ids = new Set(ss.map(s => s.id)), tps = S.tps.filter(t => !t.vclrOf && t.shapeIds && t.shapeIds.length && t.shapeIds.every(i => ids.has(i)));
  const C = { kind: 'layer', layer: { name: l.name, color: l.color }, ...clipPack(tps, ss) }; clipSet(C, trf('Calque « {l} » copié ({n} vecteur(s), {p} parcours) : Ctrl+V pour le coller.', { l: l.name, n: ss.length, p: C.tps.length })); }
// même fraise : mêmes forme et réglages (sinon elle est ajoutée au projet)
function toolSame(a, b) { const K = ['type', 'dia', 'angle', 'tipR', 'flat', 'flen', 'noCenter', 'flutes', 'rpm', 'feed', 'plunge', 'pass', 'over', 'num']; return K.every(k => String(a[k] ?? '') === String(b[k] ?? '')); }
function clipPasteTps(C) {
  const other = C.src !== WID, asLayer = C.kind === 'layer', useSel = !asLayer && S.sel.size > 0, d = other ? 0 : 10 * ++clipN;
  /* fraises */ const tm = new Map(); let nt = 0; for (const t of C.tools || []) { let x = S.tools.find(q => q.id === t.id && toolSame(q, t)) || S.tools.find(q => toolSame(q, t)); if (!x) { x = { ...t, id: uid() }; S.tools.push(x); nt++; } tm.set(t.id, x.id); }
  /* calque */ let lay = null; if (asLayer) { const nm = C.layer.name, taken = S.layers.some(l => l.name === nm); lay = { id: uid(), name: taken ? nm + ' ' + tr('(copie)') : nm, visible: true, locked: false, ...(C.layer.color ? { color: C.layer.color } : {}) }; S.layers.splice(S.layers.findIndex(l => l.id === S.layerActive) + 1, 0, lay); }
  /* vecteurs */ const sm = new Map(), gm = new Map(), made = [];
  if (!useSel) for (const it of C.shapes || []) { let g = null; if (it.g) { if (!gm.has(it.g)) gm.set(it.g, uid()); g = gm.get(it.g); }
    const n = mkShape(it.nodes.map(cloneNode), it.closed, { layer: lay ? lay.id : other ? clipLayerFor(C, it.layer) : S.layers.some(l => l.id === it.layer) ? it.layer : S.layerActive, g }); if (!n) continue; if (d) transformShape(n, q => [q[0] + d, q[1] - d]); if (it.rot) n.rot = it.rot; sm.set(it.id, n.id); made.push(n); }
  /* parcours */ const pm = new Map(), im = new Map(), names = new Set(S.tps.map(t => t.name)), out = [], sel = [...S.sel];
  const nm = n => { if (!names.has(n)) { names.add(n); return n; } let k = 2; const b = String(n).replace(/ \(\d+\)$/, ''); let o = b + ' (' + k + ')'; while (names.has(o)) o = b + ' (' + ++k + ')'; names.add(o); return o; };
  for (const t of C.tps || []) pm.set(t.id, uid());
  for (const t0 of C.tps || []) { const t = JSON.parse(JSON.stringify(t0)), p = t.p || (t.p = {}); t.id = pm.get(t0.id); t.name = nm(t0.name); t.nameAuto = false; t.stale = true;
    const T = id => (id && tm.get(id)) || ''; t.toolId = T(t0.toolId) || t0.toolId; if (p.toolId) p.toolId = t.toolId; if (p.roughTool) p.roughTool = T(p.roughTool); if (p.restTool) p.restTool = T(p.restTool); if (p.clrTool) p.clrTool = T(p.clrTool); if (p.clrTools) p.clrTools = p.clrTools.map(T).filter(Boolean);
    if (useSel && !t0.vclrOf) { t.shapeIds = sel.slice(); if (p.ilFrames) p.ilFrames = []; } else { t.shapeIds = (t0.shapeIds || []).map(i => sm.get(i) || (useSel ? i : null)).filter(Boolean); if (p.ilFrames) p.ilFrames = p.ilFrames.map(i => sm.get(i)).filter(Boolean); }
    if (t0.vclrOf) t.vclrOf = pm.get(t0.vclrOf) || undefined; if (p.ilId) { if (!im.has(p.ilId)) im.set(p.ilId, uid()); p.ilId = im.get(p.ilId); }
    t.relIds = (t0.relIds || []).filter(i => S.relief.items.some(r => r.id === i)); out.push(t); }
  S.tps.push(...out); if (out.length) S.activeTp = out[0].id; S.sel.clear(); made.forEach(n => S.sel.add(n.id));
  commit(); gcDirty = true; renderLayers(); renderSel(); renderTools && renderTools(); renderTpList(); draw(); recomputeAll();
  const where = useSel ? tr('sur les vecteurs sélectionnés') : d ? trf('décalés de {d} mm', { d }) : tr('au même endroit');
  toast((asLayer ? trf('Calque « {l} » collé : {n} vecteur(s), {p} parcours, {w}.', { l: lay.name, n: made.length, p: out.length, w: where }) : trf('{p} parcours collé(s) {w}.', { p: out.length, w: where })) + (nt ? ' ' + trf('{n} fraise(s) ajoutée(s) au projet.', { n: nt }) : ''));
}
function copyShapes(ss, f, gmap) { return ss.map(s => { let g = null; if (s.g) { if (!gmap.has(s.g)) gmap.set(s.g, uid()); g = gmap.get(s.g); } const n = mkShape(s.nodes.map(cloneNode), s.closed, { layer: s.layer, g }); if (n) transformShape(n, f); return n; }).filter(Boolean); }
function doArray() {
  const ss = selShapes(); if (!ss.length) return toast('Sélectionnez les vecteurs à copier.'); const b = bbox(ss), made = [], U = S.ui;
  if (U.arrMode === 'path') { // répétition le long d'une courbe : la courbe est le dernier vecteur sélectionné
    const ids = [...S.sel], guide = shapeById(ids[ids.length - 1]), objs = ss.filter(x => x !== guide && !(guide.g && x.g === guide.g));
    if (!guide || !guide.pts || guide.pts.length < 2) return toast(tr('Sélectionnez en dernier la courbe guide.')); if (!objs.length) return toast(tr('Sélectionnez les vecteurs à répéter, puis en dernier la courbe guide (Maj+clic).'));
    const P = guide.closed ? guide.pts.concat([guide.pts[0]]) : guide.pts, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const L = cum[cum.length - 1]; if (L < 1e-6) return toast(tr('La courbe guide est trop courte.'));
    const at = d => { d = guide.closed ? ((d % L) + L) % L : Math.max(0, Math.min(L, d)); let k = 1; while (k < cum.length - 1 && cum[k] < d) k++; const t = (d - cum[k - 1]) / Math.max(1e-12, cum[k] - cum[k - 1]), a = P[k - 1], c = P[k]; return { p: [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t], ang: Math.atan2(c[1] - a[1], c[0] - a[0]) }; };
    const n = Math.max(1, Math.round(+U.arrPN || 1)), off = Math.max(0, +U.arrPOff || 0), D = [];
    if (U.arrPFit) { if (guide.closed) for (let k = 0; k < n; k++) D.push(off + k * L / n); else for (let k = 0; k < n; k++) D.push(n === 1 ? off : off + k * (L - off) / (n - 1)); }
    else { const gap = Math.max(0.1, +U.arrPGap || 10); for (let k = 0; k < n; k++) { const d = off + k * gap; if (!guide.closed && d > L + 1e-6) break; D.push(d); } }
    const ob = bbox(objs), cc = [ob.x0 + ob.w / 2, ob.y0 + ob.h / 2], a0 = at(D[0]).ang;
    for (const d of D) { const { p, ang } = at(d), r = U.arrPRot ? ang : 0, co = Math.cos(r), si = Math.sin(r); made.push(...copyShapes(objs, q => [p[0] + (q[0] - cc[0]) * co - (q[1] - cc[1]) * si, p[1] + (q[0] - cc[0]) * si + (q[1] - cc[1]) * co], new Map())); }
    if (!U.arrPKeep) { const del = new Set(objs.map(o => o.id)); S.shapes = S.shapes.filter(x => !del.has(x.id)); }
    S.sel.clear(); made.forEach(m => S.sel.add(m.id)); commit(); renderSel(); draw(); toast(trf('{n} copie(s) le long de la courbe.', { n: D.length })); return;
  }
  if (U.arrMode === 'grid') {
    const nx = Math.max(1, Math.round(U.arrNx)), ny = Math.max(1, Math.round(U.arrNy)); if (nx * ny < 2) return toast('Indiquez au moins 2 colonnes ou 2 lignes.');
    /* 1.648 (issue 93) : écart entre les cadres ou pas ; une ligne / colonne sur deux décalée (quinconce) ; une copie sur deux tournée de 180° (tête-bêche) */
    const pt = U.arrSp === 'pitch', sx0 = pt ? (+U.arrGx || 0) : b.w + (+U.arrGx || 0), sy0 = pt ? (+U.arrGy || 0) : b.h + (+U.arrGy || 0), cxb = b.x0 + b.w / 2, cyb = b.y0 + b.h / 2;
    if (pt && (Math.abs(sx0) < 1e-6 && nx > 1 || Math.abs(sy0) < 1e-6 && ny > 1)) return toast(tr('Indiquez un pas X et Y : la distance d’une copie à la suivante.'));
    const orig = new Set(ss.map(x => x.id));
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { const dx = c * sx0 + (r % 2 ? +U.arrOffX || 0 : 0), dy = r * sy0 + (c % 2 ? +U.arrOffY || 0 : 0), fl = U.arrFlip && (r + c) % 2 === 1;
      if (!r && !c) continue; made.push(...copyShapes(ss, fl ? q => [2 * cxb - q[0] + dx, 2 * cyb - q[1] + dy] : q => [q[0] + dx, q[1] + dy], new Map())); }
    { const cl = ss.concat(made).filter(x => x.closed && x.pts && x.pts.length > 2); let np = 0; for (const x of cl) np += x.pts.length; if (cl.length > 1 && np < 300000) { const ua = L => { let u = 0; for (const l of loopsOf(cUnion(L.map(x => toCP(x.pts))))) u += area(l); return Math.abs(u); }, o0 = ss.filter(x => x.closed && x.pts && x.pts.length > 2), sum = ua(o0) * nx * ny, u = ua(cl); if (o0.length && u < sum * 0.999 - 0.01) setTimeout(() => toast(tr('Attention : des copies se chevauchent. Augmentez l’écart ou le pas, ou changez les décalages.')), 1200); } }
  } else {
    const n = Math.max(2, Math.round(U.arrN)), tot = +U.arrAng || 360, step = Math.abs(tot - 360) < 1e-6 ? 360 / n : tot / (n - 1), C = inXY(+U.arrCx || 0, +U.arrCy || 0), cc = [b.x0 + b.w / 2, b.y0 + b.h / 2];
    for (let j = 1; j < n; j++) { const a = step * j * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), rot = q => [C[0] + (q[0] - C[0]) * co - (q[1] - C[1]) * si, C[1] + (q[0] - C[0]) * si + (q[1] - C[1]) * co];
      if (U.arrRot) made.push(...copyShapes(ss, rot, new Map())); else { const rc = rot(cc), dx = rc[0] - cc[0], dy = rc[1] - cc[1]; made.push(...copyShapes(ss, q => [q[0] + dx, q[1] + dy], new Map())); } }
  }
  made.forEach(m => S.sel.add(m.id)); commit(); renderSel(); draw(); toast(made.length + ' vecteur(s) copiés.');
}

// ---------- imbrication ----------
function nestPartOf(u) {
  const cl = u.filter(s => s.closed && s.pts.length > 2), area = l => Math.abs(l.reduce((a, q, i) => { const r = l[(i + 1) % l.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0) / 2);
  const outer = cl.filter(a => !cl.some(b => b !== a && area(b.pts) > area(a.pts) && pip(a.pts[0], b.pts)));
  const lines = u.filter(s => !s.closed || s.pts.length <= 2).map(s => s.pts.map(q => [q[0], q[1]]));
  return { loops: outer.map(s => s.pts.map(q => [q[0], q[1]])), lines };
}
function doNest() {
  const U = S.ui; let ss = selShapes(); const all = !ss.length; if (all) ss = S.shapes.slice(); if (!ss.length) return toast('Rien à imbriquer : dessinez ou sélectionnez des pièces.');
  const us = units(ss), N = Math.max(1, Math.round(+U.nestN || 1)), st = S.stock;
  const angs = { none: [0], '180': [0, 180], '90': [0, 90, 180, 270], '45': [0, 45, 90, 135, 180, 225, 270, 315] }[U.nestRot] || [0];
  const q = { fast: 1.8, normal: 1, fine: 0.55 }[U.nestQ] || 1, cell = Math.max(0.25, Math.min(6, Math.sqrt(st.w * st.h) / 500 * q));
  const parts = [], info = [];
  us.forEach((u, k) => { const pp = nestPartOf(u); if (!pp.loops.length && !pp.lines.length) return; for (let c = 0; c < N; c++) parts.push({ id: k + ':' + c, loops: pp.loops, lines: pp.lines }); info[k] = u; });
  if (!parts.length) return toast('Aucune pièce exploitable dans la sélection.');
  const t0 = performance.now();
  const r = nestParts(parts, { x0: 0, y0: 0, w: st.w, h: st.h }, { cell, spacing: Math.max(0, +U.nestGap || 0), margin: Math.max(0, +U.nestMargin || 0), angles: angs.map(a => a * Math.PI / 180) });
  const byUnit = new Map(); for (const pl of r.placed) { const k = +pl.id.split(':')[0]; if (!byUnit.has(k)) byUnit.set(k, []); byUnit.get(k).push(pl); }
  S.sel.clear(); let copies = 0;
  info.forEach((u, k) => {
    if (!u) return; const pls = byUnit.get(k) || [];
    if (!pls.length) { u.forEach(s => S.sel.add(s.id)); return; }
    const fOf = pl => { const co = Math.cos(pl.ang), si = Math.sin(pl.ang); return qq => [qq[0] * co - qq[1] * si + pl.tx, qq[0] * si + qq[1] * co + pl.ty]; };
    pls.slice(1).forEach(pl => {
      const f = fOf(pl);
      const made = copyShapes(u, f, new Map()); copies++;
      if (U.nestTp) { const ids = new Map(u.map((s, i) => [s.id, made[i] && made[i].id])); for (const tp of S.tps) if (tp.shapeIds.some(id => ids.has(id))) tp.shapeIds = [...tp.shapeIds, ...tp.shapeIds.filter(id => ids.has(id)).map(id => ids.get(id)).filter(Boolean)]; }
    });
    const f0 = fOf(pls[0]); u.forEach(s => transformShape(s, f0));
  });
  const miss = r.failed.length, pc = Math.round(r.usage * 100);
  const msg = r.placed.length + ' pièce(s) placée(s)' + (copies ? ' dont ' + copies + ' copie(s)' : '') + (miss ? ' · ' + miss + ' ne tienne(nt) pas sur le brut (laissée(s) sélectionnée(s))' : '') + ' · occupation ' + pc + ' %';
  $('#nestInfo').textContent = msg + ' · ' + Math.round(performance.now() - t0) + ' ms. Annulez avec Ctrl+Z si le résultat ne convient pas.';
  commit(); renderSel(); draw(); toast(msg + '.');
}

// ---------- actions ----------
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) { act.shift = e.shiftKey; act(b.dataset.act, b); act.shift = false; } });
let openMenu = null;
function closeMenus() { $$('.msubw.on').forEach(w => { w.classList.remove('on'); w.firstElementChild.setAttribute('aria-expanded', 'false'); }); $$('.mdrop').forEach(d => d.hidden = true); $$('.mtop').forEach(b => b.setAttribute('aria-expanded', 'false')); openMenu = null; }
function refreshToggles() { $$('[data-tgl]').forEach(b => { const on = b.dataset.tgl === 'relShow' ? S.relief.show !== false : b.dataset.tgl === 'showDims' ? !S.dimsOff : S.ui[b.dataset.tgl] !== false && !!S.ui[b.dataset.tgl]; b.classList.toggle('on', on); if (b.classList.contains('tg')) b.setAttribute('aria-pressed', on); });  const sb = $('#snapBar'); if (sb) sb.classList.toggle('snapoff', S.ui.snapAll === false); stDot(); }
/* 1.632 : point orange sur l'œil quand un élément présent est masqué */
function stDot() { const d = $('#viewEye .stdot'); if (!d) return; const h = []; if (S.relief.show === false && S.relief.items.length) h.push(tr('reliefs')); if (S.dimsOff && S.dims.length) h.push(tr('cotes')); if (!S.ui.showTP && S.tps.length) h.push(tr('parcours')); d.hidden = !h.length; d.title = h.length ? trf('Masqués : {l}', { l: h.join(', ') }) : ''; }
$$('.mtop').forEach(b => {
  b.onclick = e => { e.stopPropagation(); const d = b.nextElementSibling, was = !d.hidden; closeMenus(); if (!was) { refreshToggles(); d.hidden = false; b.setAttribute('aria-expanded', 'true'); openMenu = b; } };
  b.onmouseenter = () => { if (openMenu && openMenu !== b) b.click(); };
});
// sous-menus : ouverts au survol (souris) ou au clic (tactile, clavier) ; un seul à la fois
$$('.msubw').forEach(w => { const b = w.firstElementChild, set = on => { if (on) $$('.msubw.on').forEach(o => { if (o !== w) { o.classList.remove('on'); o.firstElementChild.setAttribute('aria-expanded', 'false'); } }); w.classList.toggle('on', on); b.setAttribute('aria-expanded', String(on)); };
  b.onclick = e => { e.stopPropagation(); set(true); { const f = w.querySelector('.msub button'); if (f && e.detail === 0) f.focus(); } };
  w.onmouseenter = () => set(true); w.onmouseleave = () => set(false);
  b.onkeydown = e => { if (e.key === 'ArrowRight') { e.preventDefault(); set(true); const f = w.querySelector('.msub button'); if (f) f.focus(); } };
  w.querySelector('.msub').onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); set(false); b.focus(); } };
  for (const x of w.parentElement.children) if (x !== w && x.tagName === 'BUTTON') x.addEventListener('mouseenter', () => set(false)); });
document.addEventListener('click', e => { if (!e.target.closest('.menu')) closeMenus(); else if ((e.target.closest('.mdrop [data-act]') || e.target.closest('.mdrop a')) && !e.target.closest('[data-keep]')) setTimeout(closeMenus, 0); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && openMenu) closeMenus(); if (e.key === 'Escape' && !$('#about').hidden) $('#about').hidden = true; if (e.key === 'Escape' && !$('#instDlg').hidden) $('#instDlg').hidden = true; });
$('#about').addEventListener('click', e => { if (e.target.id === 'about') e.target.hidden = true; });
$('#shRefresh').onclick = () => sheetRefresh();
$('#shClose').onclick = () => { $('#sheet').hidden = true; };
$('#shSave').onclick = () => { if (!sheetLast) sheetRefresh(); const b = projBase(); saveFile((b ? b + '-fiche' : 'fiche-copo') + '.html', sheetLast, tr('Fiche de gamme')); };
$('#shPrint').onclick = () => { try { $('#shFrame').contentWindow.focus(); $('#shFrame').contentWindow.print(); } catch (e) { toast('Impression impossible ici : enregistrez la fiche puis imprimez-la depuis votre navigateur.'); } };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden && e.target.tagName !== 'TEXTAREA') $('#sheet').hidden = true; });
// fenêtres (role=dialog) : Échap ferme la dernière ouverte qui ne le fait pas déjà elle-même (par son bouton « Fermer »),
// le clavier passe dans la fenêtre à l'ouverture et revient à l'élément de départ à la fermeture (sauf la fenêtre de parcours, ancrée)
const dlgVis = d => d.id !== 'tpWin' && d.getClientRects().length > 0;
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented) return; const L = [...document.querySelectorAll('[role=dialog]')].filter(dlgVis); if (!L.length) return;
  for (let w = L[L.length - 1]; w && w !== document.body; w = w.parentElement) { const b = w.querySelector('[data-act$="Close"]'); if (b && b.getClientRects().length) { e.preventDefault(); b.click(); return; } }
});
{ const from = new Map(), seen = new Set(), sync = () => { for (const d of document.querySelectorAll('[role=dialog]')) { const v = dlgVis(d);
      if (v && !seen.has(d)) { seen.add(d); const a = document.activeElement; from.set(d, a && a !== document.body ? a : null); setTimeout(() => { if (!dlgVis(d) || d.contains(document.activeElement)) return; const f = d.querySelector('[autofocus], input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]):not([data-act$="Close"]):not(.tipi), a[href], [tabindex]:not(.tipi):not([tabindex="-1"])'); if (f && f.getClientRects().length) f.focus({ preventScroll: true }); }, 60); }
      else if (!v && seen.has(d)) { seen.delete(d); const o = from.get(d); from.delete(d); if (o && o.isConnected && o.getClientRects().length && (!document.activeElement || document.activeElement === document.body || d.contains(document.activeElement))) o.focus({ preventScroll: true }); } } };
  // boutons-icônes : leur bulle (data-tip) sert aussi de nom pour les lecteurs d'écran ; tr() la traduit comme le reste
  const tips = () => { for (const b of document.querySelectorAll('button[data-tip]:not([aria-label])')) if (!b.textContent.trim()) b.setAttribute('aria-label', tr(b.dataset.tip)); };
  let raf = 0; new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; sync(); tips(); }); }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] }); tips(); }
let CTX3 = null; // (barre flottante remplacée par le menu du clic droit)
function placeCtx() {
  { const b = $('#ctxbar'); if (b) b.hidden = true; return; }
  const bar = $('#ctxbar'), ss = selShapes();
  if (CTX3 && (!VIEWS.d3 || !ss.length || !ss.some(x => CTX3.ids.includes(x.id)))) CTX3 = null;
  const host = CTX3 ? $('#rv3') : $('#cw'); if (bar.parentElement !== host) host.appendChild(bar);
  if (CTX3) { if (S.ui.tool !== 'select' || !$('#tpWin').hidden) { bar.hidden = true; return; } const us = units(ss), oneGroup = us.length === 1 && !!ss[0].g, gb = $('#cxGroup'); gb.hidden = !(oneGroup || us.length > 1); gb.dataset.act = oneGroup ? 'ungroup' : 'group'; gb.textContent = oneGroup ? 'Dégrouper' : 'Grouper'; $('#cxWeld').hidden = ss.filter(x => x.closed).length < 2;
    bar.hidden = false; const hw = host.clientWidth, hh = host.clientHeight, bw = bar.offsetWidth || 300, bh = bar.offsetHeight || 40; bar.style.left = Math.max(bw / 2 + 6, Math.min(hw - bw / 2 - 6, CTX3.x)) + 'px'; bar.style.top = Math.max(6, Math.min(hh - bh - 6, CTX3.y + 18)) + 'px'; return; }
  if (S.ui.tool !== 'select' || !ss.length || !$('#tpWin').hidden || (drag && (drag.mode === 'move' || drag.mode === 'band'))) { bar.hidden = true; return; }
  const b = bbox(ss), us = units(ss), oneGroup = us.length === 1 && !!ss[0].g;
  const gb = $('#cxGroup'); gb.hidden = !(oneGroup || us.length > 1); gb.dataset.act = oneGroup ? 'ungroup' : 'group'; gb.textContent = oneGroup ? 'Dégrouper' : 'Grouper';
  $('#cxWeld').hidden = ss.filter(s => s.closed).length < 2;
  bar.hidden = false; const bw = bar.offsetWidth || 360, bh = bar.offsetHeight || 40;
  const gap = xfOn() ? 34 : 16; let X = (sx(b.x0) + sx(b.x1)) / 2, Y = sy(b.y0) + gap;
  if (Y + bh > H - 8) Y = sy(b.y1) - bh - gap; X = Math.max(bw / 2 + RB + 6, Math.min(W - bw / 2 - 6, X)); Y = Math.max(RB + 6, Math.min(H - bh - 6, Y));
  bar.style.left = X + 'px'; bar.style.top = Y + 'px';
}
let newArm = 0;
function act(a, btn) {
  if ((a.startsWith('img') || a.startsWith('rel')) && imgAct(a)) return;
  const ss = selShapes(), ne = S.ne, nes = ne && shapeById(ne.sid);
  switch (a) {
    case 'new': {
      const b = $('#btnNew'); if (Date.now() - newArm > 3000) { newArm = Date.now(); b.textContent = 'Tout effacer ?'; b.classList.add('armed'); setTimeout(() => { b.textContent = 'Nouveau'; b.classList.remove('armed'); }, 3000); return; }
      newArm = 0; b.textContent = 'Nouveau'; b.classList.remove('armed'); closeMenus(); projKeep(null); setCurFile(''); S.shapes = []; S.tps = []; S.dims = []; S.images = []; S.imgSel = null; S.relief = { items: [], show: true, res: 0.3 }; S.relSel = null; relGrid = {}; relMesh = {}; relSm.clear(); relDirty = true; relCache = null; if (typeof RXF !== 'undefined') RXF = false; S.guides = { x: [], y: [] }; S.layers = DEFAULT_LAYERS(); S.layerActive = 'l1'; S.sel.clear(); S.editTp = null; S.activeTp = null; S.ne = null; S.form = newForm(); S.meta = {}; commit(); renderSel(); renderForm(); renderLayers(); renderGuides(); fit(); if (typeof RV !== 'undefined') { RV.fitted = false; RV.touched = false; } setTab('projet'); { const dk = typeof tplDefKey === 'function' ? tplDefKey() : ''; if (dk) { tplGet(dk).then(e => { if (e) tplStart(e.text, e.name); else { LS.set('copo.tplDef', ''); toast('Projet vide.'); } }); return; } } toast('Projet vide.'); return; /* modèle par défaut : « Nouveau » part de lui */
    }
    case 'v3d': tpEnsure(() => busyRun(tr('Calcul de la simulation…'), v3Open), tr('la simulation')); return;
    case 'fpOpen': fpOpen(); return;
    case 'txEdit': txEdit(); return;
    case 'dlibOpen': dlibOpen(); return;
    case 'dlibClose': $('#dlib').hidden = true; return;
    case 'dlibCfg': cfgOpen('dlib'); return;
    case 'dlibGrant': dlRoot(true).then(h => { if (!h) toast(tr('Accès refusé par le navigateur.')); else { DLB.cur = ''; DLB.sel = null; } dlibCfgSync(); dlibRender(); }); return;
    case 'dlibIdb': LS.set('copo.dlibMode', 'idb'); DLB.cur = ''; DLB.sel = null; dlibCfgSync(); dlibRender(); return;
    case 'dlibPickDir': dlibPickDir().then(() => { dlibCfgSync(); if (!$('#dlib').hidden) dlibRender(); }); return;
    case 'dlibMkdir': dlibMkdir(); return;
    case 'dlibAddFiles': $('#dlibFiles').click(); return;
    case 'dlibAddDir': $('#dlibDirIn').click(); return;
    case 'dlibImport': $('#dlibLibIn').click(); return;
    case 'cfgExport': cfgExport(); return;
    case 'cfgImport': $('#cfgConfIn').click(); return;
    case 'cfgReset': cfgReset(); return;
    case 'dlibExport': dlibExport(); return;
    case 'dlibSaveCur': dlibSaveAsk(); return;
    case 'dlibSaveCurMenu': dlibOpen().then(() => dlibSaveAsk()); return;
    case 'dlibSaveOk': dlibSaveCur(); return;
    case 'dlibSaveNo': $('#dlibName').hidden = true; return;
    case 'dlibUse': dlibUse(DLB.sel); return;
    case 'dlibCopy': dlibCopy(); return;
    case 'fpGoto': { setTab('dessin'); if (S.ui.tool !== 'text') { S.ui.dsec = 'text'; setTool('select'); S.ui.dsec = 'text'; dRefresh(); } const d = document.querySelector('[data-sec="text"]'); d.scrollIntoView({ block: 'nearest' }); if ($('#fpPop').hidden) fpOpen(); return; }
    case 'tabEdit': { const tp = S.editTp && S.tps.find(x => x.id === S.editTp); if (!tp) return toast('Calculez d’abord le parcours.'); if (tp.type !== 'profile') return toast('Les ponts concernent les parcours de profil.'); if (!tp.p.tabs) { tp.p.tabs = true; if (S.form) S.form.tabs = true; computeTP(tp); } if (!tp.loops || !tp.loops.length) return toast('Ce parcours n’a pas de contour fermé.'); S.tabTp = tp.id; S.activeTp = tp.id; setTool('tabedit'); renderTpList(); return; }
    case 'tabAuto': { const tp = S.editTp && S.tps.find(x => x.id === S.editTp); if (!tp) return; tp.p.tabMode = 'auto'; tp.p.tabPts = null; if (S.form) { S.form.tabMode = 'auto'; S.form.tabPts = null; } computeTP(tp); commit(false); gcDirty = true; renderTpList(); renderForm(); draw(); toast('Ponts répartis automatiquement.'); return; }
    case 'tabDone': setTool('select'); return;
    case 'svgAll': exportSVG(false); return;
    case 'svgSel': exportSVG(true); return;
    case 'ciAdd': ciAdd(); return;
    case 'ciClose': if (pen.length > 2) finishPen(true); else toast('Il faut au moins trois points pour fermer.'); return;
    case 'ciUndo': ciUndo(); return;
    case 'ciEnd': if (pen.length > 1) finishPen(false); else toast('Il faut au moins deux points.'); return;
    case 'tgl': { const id = btn && btn.dataset.tgl, cb = id && $('#' + id); if (id === 'showDims') { S.dimsOff = !S.dimsOff; if (S.dimsOff) S.selDim = null; refreshToggles(); draw(); return; } if (cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change')); } else if (id) S.ui[id] = !S.ui[id]; if (SNAP_PREF.includes(id)) { snapVer++; snapSave(); if (!$('#cfg').hidden) snapFill(); } refreshToggles(); draw(); return; }
    case 'selAll': S.shapes.forEach(s => { if (editable(s)) S.sel.add(s.id); }); renderSel(); draw(); return;
    case 'tpRecalc': { const st = S.tps.some(t => t.stale); if (!st) for (const c of TPC.values()) c.list = []; recomputeAll.now = 1; try { recomputeAll(!st); } finally { recomputeAll.now = 0; } return; }
    case 'gcExport': tpEnsure(() => { setTab('gcode'); renderGcode(); saveFile(gcName(), $('#gcOut').value, 'G-code'); }, tr('le G-code exporté')); return;
    case 'tabParcours': setTab('parcours'); if (!S.editTp) { S.form = S.form || newForm(); const os = selShapes(); if (os.length && os.every(x => !x.closed)) { S.form.type = 'profile'; S.form.side = 'on'; } renderForm(); } fwOpen('tpWin'); return;
    case 'tabOutils': case 'libOpen': libOpen(); return;
    case 'libClose': libClose(); return;
    case 'tpToolPick': libOpen({ ftype: (S.form || {}).type, toolId: (S.form || {}).toolId }); return;
    case 'libProfPick': libProfPick(); return;
    case 'libUse': { const t = libTool(libSel); if (!t || !libPick || !libFits(libPick.ftype, t)) return; const pt = libToProject(t, projMat()); if (libPick.cb) { const cb = libPick.cb; libClose(); cb(pt); commit(false); return; } S.form.toolId = pt.id; S.form.pass = pt.pass; commit(false); libClose(); renderForm(); toast(trf('Outil « {n} » choisi ; profondeur de passe {p} mm.', { n: t.name, p: fr(pt.pass) })); return; }
    case 'libAdd': { const g = libCurGroup(), t = { id: 'u' + uid(), group: g, order: LIB.tools.length, type: 'flat', units: 'mm', dia: 6, angle: 0, flat: 0, flutes: 2, num: null, notes: '', cut: {} }; t.name = libToolName(t); LIB.tools.push(t); if (g) libOpenG.add(g); libSel = t.id; libSave(); libRender(); return; }
    case 'libFolder': { const t = libTool(libSel), parent = t ? (t.group || null) : (LIB.groups.some(g => g.id === libSel) ? libSel : null), g = { id: 'g' + uid(), name: tr('Nouveau dossier'), parent, order: LIB.groups.length }; LIB.groups.push(g); if (parent) libOpenG.add(parent); libSel = g.id; libSave(); libRender(); return; }
    case 'libDup': { const t = libTool(libSel), gg = !t && LIB.groups.find(x => x.id === libSel); if (gg) { libDupGroup(gg); return; } if (!t) return toast(tr('Choisissez un outil ou un dossier.')); const n = { ...JSON.parse(JSON.stringify(t)), id: 'u' + uid(), name: t.name + ' ' + tr('(copie)'), order: (t.order || 0) + 0.5 }; LIB.tools.push(n); libSel = n.id; libSave(); libRender(); return; }
    case 'libDel': { const t = libTool(libSel); if (t) { if (S.tools.some(x => x.libId === t.id && S.tps.some(tp => tp.toolId === x.id))) return toast(tr('Cet outil sert à un parcours du projet : changez d’outil dans ces parcours d’abord.')); LIB.tools = LIB.tools.filter(x => x !== t); libForget(t); S.tools = S.tools.filter(x => x.libId !== t.id || S.tps.some(tp => tp.toolId === x.id)); S.tools.forEach(x => { if (x.libId === t.id) delete x.libId; }); /* 1.726 (issue 99) : retirée du projet aussi (si aucun parcours ne s'en sert), et plus jamais rajoutée depuis un projet */ libSel = null; libSave(); libRender(); return; } const g = LIB.groups.find(x => x.id === libSel); if (!g) return toast(tr('Choisissez un outil ou un dossier.')); { const ids = new Set(libSub(g.id)), ts = LIB.tools.filter(x => ids.has(x.group)); if (ts.some(t => S.tools.some(x => x.libId === t.id && S.tps.some(tp => tp.toolId === x.id)))) return toast(tr('Un outil de ce dossier sert à un parcours du projet : changez d’outil dans ces parcours d’abord.'));
      if (ts.length || ids.size > 1) { if (Date.now() - (libDel.arm || 0) > 3000) { libDel.arm = Date.now(); return toast(trf('Le dossier « {g} » contient {n} outil(s) : cliquez encore une fois sur Supprimer pour tout effacer.', { g: tr(g.name), n: ts.length })); } libDel.arm = 0; }
      const tids = new Set(ts.map(t => t.id)); ts.forEach(libForget); S.tools = S.tools.filter(x => !tids.has(x.libId) || S.tps.some(tp => tp.toolId === x.id)); /* 1.734 (issue 99) : un dossier supprimé = chacun de ses outils supprimé (retenu, retiré du projet s'il ne sert pas) ; avant, ils revenaient au démarrage dans « Outils des projets » */
      LIB.tools = LIB.tools.filter(x => !ids.has(x.group)); LIB.groups = LIB.groups.filter(x => !ids.has(x.id)); S.tools.forEach(x => { if (x.libId && !libTool(x.libId)) delete x.libId; }); } libSel = null; libSave(); libRender(); return; }
    case 'libPropose': { const t = libTool(libSel); if (!t) return; const mat = projMat(), f = libFlat(t, mat), z = Math.max(1, +f.flutes || 2), rpm = +f.rpm > 0 ? +f.rpm : 18000, mx = (S.machine && +S.machine.maxFeed) || 2000; /* 1.574 : avance = milieu de la plage d'avance par dent × vitesse × dents, plafonnée à l'avance max de la machine */
      const fz = fzRow(mat, +t.dia || 3)[1], feed = Math.max(50, Math.round(Math.min(mx, fz * z * rpm) / 10) * 10), vt = ['v', 'engrave', 'engball', 'taper'].includes(t.type), plunge = Math.max(30, Math.round(feed / (vt ? 2 : 3) / 10) * 10);
      const c = t.cut[mat] = { ...libCut(t, mat) }; delete c.src; delete c.est; c.user = 1; c.rpm = rpm; c.feed = feed; c.plunge = plunge; libChanged(t); libRender();
      toast(trf('Proposé : avance {f} mm/min, descente {p} mm/min à {r} tr/min (avance par dent {z} mm). Adaptez à votre machine et suivez les données du fabricant de la fraise.', { f: feed, p: plunge, r: rpm, z: fr(feed / (z * rpm), 3) })); return; }
    case 'libOrig': { const t = libTool(libSel); if (!t) return; const mat = projMat(), o = libOrigCut(t, mat); if (!o) return; if (o.est) delete t.cut[mat]; else t.cut[mat] = o; libChanged(t); libRender(); toast(trf('Réglages d’origine rétablis pour {m}.', { m: libMatName(mat) })); return; }
    case 'libImport': $('#fLib').click(); return;
    case 'libExport': libExportSel(); return;
    case 'gcNumAuto': gcNumAuto(); break;
    case 'libReset': { if (Date.now() - libResetArm > 3000) { libResetArm = Date.now(); toast(tr('Cliquez encore une fois pour revenir à la bibliothèque par défaut (vos modifications seront perdues).')); return; } libResetArm = 0; LIB = DEFAULT_LIB(); libSel = null; libSave(); libLinkProject(); libSyncProject(); libRender(); toast(tr('Bibliothèque par défaut rétablie.')); return; }
    case 'libMatAdd': { const nm = (window.prompt && window.prompt(tr('Nom du nouveau matériau'), '')) || ''; if (!nm.trim()) return; const id = 'm_' + uid(); LIB.materials.push({ id, name: nm.trim() }); libSave(); libSetMat(id); return; }
    case 'tabGcode': setTab('gcode'); return;
    case 'sample': loadSample(); projKeep(null); setCurFile(tr('Exemple')); toast('Projet d’exemple chargé.'); return;
    case 'sampleRot': loadSample(true); projKeep(null); setCurFile(tr('Exemple rotatif')); setTab('projet'); toast('Exemple rotatif chargé : cylindre Ø 90 mm, texte en V-carving et filet enroulés autour.'); return;
    case 'open': projOpen(); return;
    case 'import': $('#fSvg').click(); return;
    case 'font': $('#fFont').click(); return;
    case 'fontDir': $('#fFontDir').click(); return;
    case 'ufClear': { const b = $('#ufClear'); if (Date.now() - ufArm > 3000) { ufArm = Date.now(); b.textContent = 'Vider ?'; b.classList.add('armed'); setTimeout(() => { b.textContent = 'Vider'; b.classList.remove('armed'); }, 3000); return; } ufArm = 0; b.textContent = 'Vider'; b.classList.remove('armed'); idbClear().catch(() => { }); UF = UF.filter(u => u.src !== 'idb'); updateUFCount(); if (!$('#fpPop').hidden) fpOpen(true); toast('Dossier de polices vidé (les fichiers sur votre ordinateur ne sont pas touchés).'); return; }
    case 'save': projSave(false); return;
    case 'quit': appQuit(); return;
    case 'saveAs': projSave(true); return;
    case 'undo': undo(); return;
    case 'redo': redo(); return;
    case 'fit': fit(); return;
    case 'clipCopy': case 'clipCut': clipCopy(a === 'clipCut'); return;
    case 'clipPaste': clipPaste(); return;
    case 'del': if (!ss.length) return; { const ids = new Set(ss.map(s => s.id)); S.shapes = S.shapes.filter(s => !ids.has(s.id)); S.sel.clear(); S.ne = null; commit(); renderSel(); draw(); } return;
    case 'dup': { if (!ss.length) return; if (drag && drag.mode === 'move') { copyShapes(ss, q => [q[0], q[1]], new Map()); commit(); draw(); toast(tr('Copie posée ici : continuez à glisser, Ctrl+D pour en poser une autre.')); return; } /* 1.645 (issue 91) : pendant un glissement, la copie reste sur place et on continue de déplacer la sélection */ S.sel.clear(); copyShapes(ss, q => [q[0], q[1]], new Map()).forEach(n => S.sel.add(n.id)); commit(); renderSel(); draw(); toast(tr('Copie créée sur place et sélectionnée : faites-la glisser ou utilisez les flèches pour la déplacer.')); return; } // sur place, comme dans la plupart des logiciels de dessin
    case 'center': { if (!ss.length && relSelIds().length) { imgAct('relCenter'); return; } if (!ss.length) return; const b = bbox(ss), dx = S.stock.w / 2 - (b.x0 + b.w / 2), dy = S.stock.h / 2 - (b.y0 + b.h / 2); ss.forEach(s => transformShape(s, q => [q[0] + dx, q[1] + dy])); commit(); renderSel(); draw(); return; }
    case 'rotate': case 'rot90': { if (!ss.length) return toast(tr('Sélectionnez un vecteur.')); rotateSel(+(btn && btn.dataset.q) || 90); commit(); renderSel(); draw(); return; }
    case 'rotApply': rotApply(); return;
    case 'fitApply': fitApply(); return;
    case 'dsecClose': S.ui.dsec = null; dRefresh(); draw(); return;
    case 'relSetClose': { RXF = false; S.relSel = null; S.ui.relGrp = null; relMulti.clear(); if (typeof RV !== 'undefined') RV.tool = null; relPanel(); draw(); return; }
    case 'setClose': { if (pen.length) finishPen(false); arcSt = []; dimSt = []; if (!['select', 'pan'].includes(S.ui.tool)) setTool('select'); S.ui.dsec = null; dRefresh(); draw(); return; }
    case 'mirH': case 'mirV': case 'mirT': case 'mirB': case 'mirL': case 'mirR': case 'mirLine': mirrorSel(a); return;
    case 'traceOutline': {
      if (S.imgSel) { S.ui.dsec = null; if (S.ui.tool !== 'select') setTool('select'); dRefresh(); const d = $('#vzBox'); if (d) { d.open = true; d.scrollIntoView({ block: 'nearest' }); } toast(tr('Réglez le seuil et le lissage, puis cliquez « Créer les contours ».')); return; }
      const it = relCur(); if (it) { relOutline(it); return; }
      toast(tr('Sélectionnez d’abord une image (dans la vue 2D) ou un relief (dans la vue 2D, dans la vue 3D ou dans l’onglet Relief).')); return; }
    case 'cfCreate': cfCreate(); return;
    case 'cfOk': cfOk(); return;
    case 'cfEdit': cfEdit(); return;
    case 'relBarMachine': { RELBAR = null; tpNew('relief'); return; }
    case 'relBarProfile': { RELBAR = null; tpNew('profile'); return; }
    case 'relBarDup': relDup(); return;
    case 'ordFromSel': { const F = S.form; if (!F) return; const ids = [...S.sel].filter(id => { const x = shapeById(id); return x && x.pts; }); if (!ids.length) return toast(tr('Cliquez les vecteurs dans l’ordre voulu (Maj+clic pour ajouter), puis ce bouton.')); F.orderIds = ids; F.cutOrder = 'sel'; renderForm(); toast(trf('Ordre pris : {n} vecteurs.', { n: ids.length })); return; }
    case 'neStart': { const s = S.ne && shapeById(S.ne.sid), k = S.ne && S.ne.ni; if (!s || k == null || k < 0) return toast(tr('Choisissez d’abord un nœud.')); /* 1.643 : point de départ du vecteur (issue 79) */
      if (s.closed) { s.nodes = s.nodes.slice(k).concat(s.nodes.slice(0, k)); S.ne.ni = 0; if (S.ne.ms) S.ne.ms = null; }
      else if (k === s.nodes.length - 1) { s.nodes = reverseNodes(s.nodes); S.ne.ni = 0; S.ne.ms = null; }
      else if (k !== 0) return toast(tr('Sur un vecteur ouvert, le départ est à une extrémité.'));
      refresh(s); commit(); if (typeof syncNe === 'function') syncNe(); draw(); toast(tr('Point de départ placé (point vert).')); return; }
    case 'neAlX': case 'neAlY': { /* 1.717 (issue 120) : aligner les nœuds choisis sur une même verticale (X) ou horizontale (Y), à leur position moyenne */
      const s = S.ne && shapeById(S.ne.sid), L = s ? neSel() : []; if (!s || L.length < 2) return toast(tr('Choisissez au moins deux nœuds (Maj+clic ou cadre).'));
      const ax = a === 'neAlX' ? 'x' : 'y', m = L.reduce((a, i) => a + s.nodes[i][ax], 0) / L.length; L.forEach(i => { s.nodes[i][ax] = m; }); refresh(s); commit(); if (typeof syncNe === 'function') syncNe(); draw(); toast(trf(a === 'neAlX' ? '{n} nœuds alignés en X ({v}).' : '{n} nœuds alignés en Y ({v}).', { n: L.length, v: fr(outXY(ax === 'x' ? m : 0, ax === 'y' ? m : 0)[ax === 'x' ? 0 : 1]) })); return; }
    case 'neRev': { const s = S.ne && shapeById(S.ne.sid); const L = s ? [s] : selShapes(); if (!L.length) return toast(tr('Sélectionnez des vecteurs.')); L.forEach(x => { x.nodes = reverseShapeNodes(x); refresh(x); }); if (S.ne) { S.ne.ni = null; S.ne.ms = null; } commit(); if (typeof syncNe === 'function') syncNe(); draw(); toast(tr('Sens inversé.')); return; }
    case 'reverse': { if (!ss.length) return toast('Sélectionnez des vecteurs.'); ss.forEach(s => { s.nodes = reverseShapeNodes(s); refresh(s); }); commit(); draw(); toast('Sens inversé.'); return; }
    case 'zFront': case 'zUp': case 'zDown': case 'zBack': arrange(a); return;
    case 'group': { if (relGrpCtx()) return relGroup(); if (ss.length < 2) return toast('Sélectionnez au moins deux vecteurs.'); const g = uid(); ss.forEach(s => s.g = g); commit(false); renderSel(); toast('Groupe créé (' + ss.length + ' vecteurs).'); return; }
    case 'ungroup': { if (relGrpCtx()) return relUngroup(); if (!ss.some(s => s.g)) return toast('La sélection ne contient pas de groupe.'); ss.forEach(s => s.g = null); commit(false); renderSel(); toast('Groupe défait.'); return; }
    case 'alignL': case 'alignCH': case 'alignR': case 'alignT': case 'alignCV': case 'alignB': doAlign(a.slice(5)); return;
    case 'distH': doDistribute('x'); return;
    case 'distV': doDistribute('y'); return;
    case 'boolU': doBool('union'); return;
    case 'toArcs': { if (!ss.length) return toast('Sélectionnez des vecteurs.'); let n = 0, v = 0; for (const s of ss) { const c = toArcsShape(s); if (c) { n += c; v++; } } if (!n) return toast(tr('Aucun arc de cercle trouvé dans la sélection.')); commit(); renderSel(); draw(); toast(trf('{n} arc(s) converti(s) dans {v} vecteur(s).', { n, v })); return; }
    case 'boolS': doBool('sub'); return;
    case 'boolI': doBool('inter'); return;
    case 'array': doArray(); return;
    case 'arrPath': S.ui.arrMode = 'path'; dSec('array'); bindK(); return;
    case 'arrPickC': arrCPick = !arrCPick; if (arrCPick && S.ui.tool !== 'select') setTool('select'); toast(tr(arrCPick ? 'Cliquez dans la vue 2D le centre de la copie circulaire (Échap : annuler).' : 'Choix du centre annulé.')); draw(); return;
    case 'nest': doNest(); return;
    case 'sheet': tpEnsure(sheetOpen, tr('la fiche de gamme')); return;
    case 'sheetPdf': tpEnsure(sheetPdf, tr('la fiche de gamme')); return;
    case 'lang': setLang(btn.dataset.lang); fsSync(); return;
    case 'about': $('#about').hidden = false; return;
    case 'bugOpen': bugOpen('bug'); return;
    case 'ideaOpen': bugOpen('idea'); return;
    case 'install': if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; }); return; } { const st = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone; $('#instDone').hidden = !st; $('#instHow').hidden = !!st; $('#instDlg').hidden = false; } return;
    case 'instClose': $('#instDlg').hidden = true; return;
    case 'fbOpen': fbOpen(); return;
    case 'boxOpen': boxOpen(); return;
    case 'jtOpen': jtOpen(); return;
    case 'slOpen': slOpen(); return;
    case 'slClose': fwClose('slice'); return;
    case 'slMake': slMake(); return;
    case 'jtClose': jtPick = 0; fwClose('joint'); draw(); return;
    case 'jtPick1': jtPickStart(1); return;
    case 'jtPick2': jtPickStart(2); return;
    case 'jtMake': jtMake(); return;
    case 'jtDel': jtDel(+btn.dataset.i); return;
    case 'boxClose': fwClose('box'); return;
    case 'boxReset': { const o = BOX_DEF(); o.t = S.stock.t; boxFill(o); boxDraw(); return; }
    case 'boxMake': boxMake(); return;
    case 'grOpen': grOpen(); return;
    case 'grClose': fwClose('grad'); return;
    case 'sfOpen': sfOpen(); return;
    case 'sfClose': fwClose('surfWin'); return;
    case 'sfMake': sfMake(); return;
    case 'sfStock': $('#sfW').value = S.stock.w; $('#sfH').value = S.stock.h; S.ui.sfAnc = 'mc'; sfInfo(); return;
    case 'pcbOpen': pcbOpen(); return;
    case 'pcbClose': fwClose('pcbWin'); return;
    case 'pcbPick': $('#fPcb').click(); return;
    case 'pcbClear': PCB.files = []; pcbRender(); return;
    case 'pcbMake': pcbMake(); return;
    case 'pcbTpMake': pcbTpMake(); return;
    case 'pcbLibAdd': pcbLibAdd(); return;
    case 'grReset': grFill(GR_DEF()); grDraw(); return;
    case 'grMake': grMake(); return;
    case 'ilOpen': ilOpen(); return;
    case 'ilClose': gadSec(null); return;
    case 'ipOpen': ipOpen(); return;
    case 'ipClose': gadSec(null); return;
    case 'ipMake': ipMake(); return;
    case 'rotFit': { const st = S.stock, C = +(Math.PI * st.t).toFixed(3); if ((st.rotary || {}).axis === 'y') st.w = C; else st.h = C; syncStock(); commit(false); recomputeAll(); draw(); toast(trf('Brut ajusté : {c} mm dans le sens enroulé.', { c: fr(C, 2) })); return; }
    case 'vpImport': $('#fVp').click(); return;
    case 'vpRemove': { const id = String(S.machine.post).slice(4); try { LS.set('copo.vposts', JSON.stringify(vpUserList().filter(x => x.id !== id))); } catch { } S.machine.post = 'grbl'; delete S.machine.vpText; delete S.machine.vpName; autosave(); syncMachine(); pjSummary(); gcDirty = true; renderGcode(); toast(tr('Post-processeur retiré.')); return; }
    case 'ipRoughLib': libOpen({ ftype: 'flatonly', toolId: $('#ipRoughBtn').dataset.id, cb: pt => { $('#ipRoughBtn').dataset.id = pt.id; $('#ipRough').checked = true; ipInfo(); toast(trf('Fraise « {n} » choisie.', { n: pt.name })); } }); return;
    case 'ipLib': libOpen({ ftype: 'flatonly', toolId: $('#ipTool').value, cb: pt => { ipTools(pt.id); ipInfo(); toast(trf('Fraise « {n} » choisie.', { n: pt.name })); } }); return;
    case 'tpRoughLib': libOpen({ ftype: 'flatonly', toolId: S.form && S.form.roughTool, cb: pt => { const cur = S.tools.find(t => t.id === S.form.toolId); if (cur && pt.dia <= cur.dia + 1e-6) { toast(tr('Choisissez une fraise plus grosse que celle du parcours.')); return; } S.form.roughTool = pt.id; S.form.restFrom = '__new'; S.form.rest = true; renderForm(); toast(trf('Fraise « {n} » choisie.', { n: pt.name })); } }); return;
    case 'tpClrLib': libOpen({ ftype: 'flatonly', cb: pt => { const F = S.form; F.clrTools = vcClrIds(F); if (!F.clrTools.includes(pt.id)) F.clrTools.push(pt.id); F.clrTools = vcClrTools(F).map(t => t.id); renderForm(); toast(trf('Fraise « {n} » ajoutée.', { n: pt.name })); } }); return;
    case 'ilClrLib': libOpen({ ftype: 'flatonly', cb: pt => { if (!ilClrIds.includes(pt.id)) ilClrIds.push(pt.id); ilClrRender(); ilInfo(); toast(trf('Fraise « {n} » ajoutée.', { n: pt.name })); } }); return;
    case 'ilLib': libOpen({ ftype: 'vonly', toolId: $('#ilTool').value, cb: pt => { ilFill('#ilTool', 'v', pt.id); ilInfo(); toast(trf('Fraise « {n} » choisie.', { n: pt.name })); } }); return;
    case 'ilMake': ilMake(); return;
    case 'ilPrep': ilPrep(); return;
    case 'fbClose': fwClose('fb'); return;
    case 'fullscreen': fsToggle(); return;
    case 'snapOpen': snapOpen(); return;
    case 'snapClose': case 'cfgClose': cfgClose(); return;
    case 'cfgOpen': cfgOpen(); return;
    case 'cfgMachine': case 'machOpen': machOpen(); return;
    case 'machClose': machClose(); return;
    case 'machNew': machNew(); return;
    case 'machCat': machCatShow(true); return;
    case 'machCatBack': machCatShow(false); return;
    case 'machDup': machDup(); return;
    case 'machDel': machDel(); return;
    case 'machExport': machExport(); return;
    case 'machImport': $('#fMach').click(); return;
    case 'snapReset': Object.assign(S.ui, SNAP_DEF); snapSave(); snapBarSync(); snapFill(); draw(); return;
    case 'fbReset': fbFill(FB_DEF()); fbDraw(); return;
    case 'fbMake': fbMake(); return;
    case 'bugClose': $('#bug').hidden = true; return;
    case 'bugSend': bugSend(); return;
    case 'aboutClose': $('#about').hidden = true; return;
    case 'histOpen': histOpen(); return;
    case 'histClose': $('#histDlg').hidden = true; return;
    case 'tourStart': cfgClose(); coWelClose(); coTour(); return;
    case 'kbResetAll': case 'kbExport': case 'kbImport': kbAct(a); return;
    case 'welcome': closeMenus(); coWelcome(); return;
    case 'cloneWin': cloneWin(); return;
    case 'tplSave': tplSaveAs(); return;
    case 'tplNew': closeMenus(); coWelcome(); return;
    case 'tipsReset': coTipsReset(); return;
    case 'nestOpen': { setTab('dessin'); dSec('nest'); return; }
    case 'dsecGo': { setTab('dessin'); if (S.ui.tool !== 'select') setTool('select'); S.ui.dsec = btn.dataset.sec; dRefresh(); return; }
    case 'toolGo': { setTab('dessin'); setTool(btn.dataset.tool); dRefresh(); return; }
    case 'join': {
      const open = selOrdered().filter(s => !s.closed); if (!open.length) return toast('Sélectionnez des vecteurs ouverts.');
      const r = joinNodes(open.map(s => s.nodes), Math.max(0.001, +S.ui.joinTol || 0.5), S.ui.joinMode), first = open[0];
      const ids = new Set(open.map(s => s.id)); S.shapes = S.shapes.filter(s => !ids.has(s.id)); S.sel.clear();
      const n = mkShape(r.nodes, r.closed, { layer: first.layer, g: first.g }); if (n) S.sel.add(n.id);
      for (const tp of S.tps) if (tp.shapeIds.some(id => ids.has(id))) tp.shapeIds = [...tp.shapeIds.filter(id => !ids.has(id)), n.id];
      commit(); renderSel(); draw(); toast(open.length + ' vecteur(s) joint(s)' + (r.closed ? ', contour fermé.' : '.')); return;
    }
    case 'close': {
      const open = ss.filter(s => !s.closed && s.nodes.length > 2); if (!open.length) return toast('Sélectionnez un vecteur ouvert d’au moins trois points.');
      for (const s of open) { const N = s.nodes, f = N[0], l = N[N.length - 1]; if (Math.hypot(f.x - l.x, f.y - l.y) < Math.max(0.001, +S.ui.joinTol || 0.5)) { f.i = l.i; N.pop(); } else if (S.ui.joinMode === 'curve') bridgeNodes(l, N[N.length - 2], f, N[1]); s.closed = true; refresh(s); }
      commit(); draw(); toast(open.length + ' vecteur(s) fermé(s).'); return;
    }
    case 'toolDog': setTool('dogbone'); return;
    case 'chamferAll': case 'filletAll': {
      const cl = ss.filter(s => s.nodes.length > 2); if (!cl.length) return toast('Sélectionnez au moins un vecteur.');
      const kind = a === 'chamferAll' ? 'chamfer' : 'fillet', v = kind === 'chamfer' ? +S.ui.chamfer : +S.ui.fillet; if (!(v > 0)) return toast('Indiquez une valeur supérieure à 0.');
      let n = 0; for (const s of cl) n += cornerAllNodes(s, kind, v);
      if (!n) return toast('Aucun coin vif dans la sélection.'); commit(); renderSel(); draw(); toast(n + ' coin(s) modifié(s).'); return;
    }
    case 'offset': {
      let d = +S.ui.offDist; if (!d) return toast('Indiquez une distance.');
      let side = S.ui.offSide || 'out'; if (d < 0) { d = -d; side = side === 'out' ? 'in' : side === 'in' ? 'out' : side; } // distance négative : de l'autre côté
      const sharp = S.ui.offSharp !== false, cl = ss.filter(x => x.closed && x.pts.length > 2), op = ss.filter(x => !x.closed && x.pts.length > 1);
      if (!cl.length && !op.length) return toast('Sélectionnez des vecteurs (ouverts ou fermés).');
      const made = [], add = (pts, closed) => { const q = pts.map(p => [p[0], p[1], 0]); if (closed) q.push(q[0]); let r = rdp3(q, 0.003); if (closed) r.pop(); const n = mkShape(arcNodesFrom(pts, closed) || nodesFromPts(r.map(p => [p[0], p[1]])), closed); if (n) made.push(n); };
      if (cl.length) { const base = baseLoops(cl); for (const sg of side === 'both' ? [1, -1] : [side === 'in' ? -1 : 1]) for (const l of loopsOf(cOffsetJ(base.map(toCP), sg * d, sharp))) add(l, true); }
      for (const o of op) {
        if (side === 'both') { for (const l of loopsOf(cOffsetJ([toCP(o.pts)], d, sharp, sharp ? ClipperLib.EndType.etOpenButt : ClipperLib.EndType.etOpenRound))) add(l, true); }
        else { const r = sideOffset(o.pts, d, side === 'in' ? 'left' : 'right', sharp); if (r && r.length > 1) add(r, false); }
      }
      if (!made.length) return toast('Le décalage intérieur fait disparaître le vecteur.');
      if (S.ui.offDel) { const ids = new Set(ss.map(x => x.id)); S.shapes = S.shapes.filter(x => !ids.has(x.id)); for (const tp of S.tps) tp.shapeIds = tp.shapeIds.filter(id => !ids.has(id)); }
      S.sel.clear(); made.forEach(n => S.sel.add(n.id)); commit(); renderSel(); draw(); toast(made.length + ' vecteur(s) décalé(s) créé(s).'); return;
    }
    case 'layerAdd': { const l = newLayer(); S.layerActive = l.id; commit(false); renderLayers(); return; }
    case 'layerCopy': { if (!ss.length) return toast(tr('Sélectionnez des vecteurs.')); const l = S.layers.find(x => x.id === S.layerActive); if (l) copyToLayer(ss, l); return; }
    case 'layerMove': { if (!ss.length) return toast('Sélectionnez des vecteurs.'); ss.forEach(s => s.layer = S.layerActive); commit(false); renderLayers(); draw(); toast(ss.length + ' vecteur(s) déplacé(s) sur le calque actif.'); return; }
    case 'guideV': S.guides.x.push(S.stock.w / 2); guideLk('x'); commit(false); renderGuides(); draw(); return;
    case 'guideH': S.guides.y.push(S.stock.h / 2); guideLk('y'); commit(false); renderGuides(); draw(); return;
    case 'guideClear': S.guides = { x: [], y: [] }; commit(false); renderGuides(); draw(); return;
    case 'stgPin': { const g = btn.closest('.stfold'), on = !g.classList.contains('pin'); g.classList.toggle('pin', on); stgOpen(g, on); return; }
    case 'dimClear': S.dims = []; S.selDim = null; commit(false); draw(); return;
    case 'dimType': S.ui.dimT = btn.dataset.v; dimSt = []; dimRefs = []; dimArc = null; dimLn = null; dimUi(); draw(); return;
    case 'measToDim': { const m = S.measure; if (!m || hyp(m.a, m.b) < 1e-9) return; const d = { id: uid(), t: 'al', a: m.a.slice(), b: m.b.slice(), off: 8 / S.view.s * 3 }; if (m.ra) d.ra = m.ra; if (m.rb) d.rb = m.rb; S.dims.push(d); S.measure = null; commit(false); measUi(); draw(); toast(tr('Cote ajoutée au dessin.')); return; }
    // nœuds
    case 'neExplode': { // scinder : chaque segment devient un vecteur ouvert
      const src = S.ui.tool === 'nodes' && S.ne && shapeById(S.ne.sid) ? [shapeById(S.ne.sid)] : selShapes().filter(x => x.nodes && x.nodes.length > 1);
      if (!src.length) return toast(tr('Sélectionnez un profil à scinder.')); let n = 0; const ids = [];
      for (const sh of src) { const ns = nseg(sh); if (ns < 2 && !sh.closed) continue; const pieces = []; for (let k = 0; k < ns; k++) pieces.push(extractNodes(sh, k, k + 1)); const made = replaceShape(sh, pieces.map(nd => ({ nodes: nd, closed: false }))); n += made.length; made.forEach(m => ids.push(m.id)); }
      if (!n) return toast(tr('Ce profil n’a qu’un segment.')); S.ne = null; S.sel.clear(); ids.forEach(id => S.sel.add(id)); commit(); renderSel(); draw(); toast(trf('Profil scindé en {n} vecteurs.', { n })); return;
    }
    case 'neSmooth': case 'neSym': case 'neCusp': case 'neCorner': case 'neDel': case 'neSplit': {
      const L = neSel();
      if (a === 'neDel' && nes && !L.length && ne.seg !== null && ne.seg !== undefined) { // supprimer le segment sélectionné
        const N = nes.nodes.map(cloneNode), n = N.length, k = ne.seg, pieces = [];
        if (nes.closed) { const P = N.slice(k + 1).concat(N.slice(0, k + 1)); P[0].i = null; P[P.length - 1].o = null; pieces.push(P); }
        else { const A = N.slice(0, k + 1), B = N.slice(k + 1); if (A.length) A[A.length - 1].o = null; if (B.length) B[0].i = null; if (A.length > 1) pieces.push(A); if (B.length > 1) pieces.push(B); }
        const made = replaceShape(nes, pieces.map(nd => ({ nodes: nd, closed: false })));
        if (!made.length) { S.ne = null; toast(tr('Segment supprimé : la ligne n’avait plus assez de nœuds et a été effacée.')); } else toast(tr(made.length > 1 ? 'Segment supprimé : la ligne est coupée en deux.' : 'Segment supprimé.'));
        commit(); renderSel(); draw(); return;
      }
      if (!nes || !L.length) return toast(tr('Sélectionnez un nœud ou un segment avec l’outil Nœuds.'));
      if (a === 'neSplit') { const pieces = cutPieces(nes, ne.ni !== null ? ne.ni : L[0]); if (!pieces) return toast('Impossible de couper à l’extrémité d’un vecteur ouvert.'); replaceShape(nes, pieces.map(nd => ({ nodes: nd, closed: false }))); commit(); renderSel(); draw(); return; }
      if (a === 'neDel') { const N = nes.nodes.length, min = nes.closed ? 3 : 2; if (N - L.length < min) return toast('Le vecteur doit garder au moins ' + min + ' nœuds.'); [...L].sort((x, y) => y - x).forEach(i => { const M = nes.nodes.length, pi = (i - 1 + M) % M, P = nes.nodes[pi], V = nes.nodes[i], gP = (nes.closed || i > 0) && isArcB(P.b) ? segOf(nes, pi).arc : null, gV = isArcB(V.b) && (nes.closed || i < M - 1) ? segOf(nes, i).arc : null; // nœud entre deux arcs du même cercle : un seul arc
        if (gP && gV && Math.hypot(gP.x - gV.x, gP.y - gV.y) < 1e-6 * Math.max(1, gP.r) && Math.abs(gP.r - gV.r) < 1e-6 * Math.max(1, gP.r) && Math.abs(gP.sw + gV.sw) < 2 * Math.PI - 1e-6) { P.b = Math.tan((gP.sw + gV.sw) / 4); ARC_H.delete(P); } else if (gP) { delete P.b; }
        nes.nodes.splice(i, 1); }); ne.ni = null; ne.ms = null; refresh(nes); commit(); syncNe(); draw(); return; }
      const N = nes.nodes.length;
      for (const idx of L) {
        const n = nes.nodes[idx]; if (!n) continue;
        if (a !== 'neSym') delete n.sym;
        const pv = nes.nodes[(idx - 1 + N) % N], arcIn = (nes.closed || idx > 0) && isArcB(pv.b), arcOut = isArcB(n.b) && (nes.closed || idx < N - 1), keepI = arcIn ? n.i : undefined, keepO = arcOut ? n.o : undefined; // côtés en arc : laissés tels quels
        if (a === 'neCorner') { n.sm = false; n.i = null; n.o = null; }
        if (a === 'neCusp') { // nœud brisé : deux poignées indépendantes
          const prev = nes.closed || idx > 0 ? nes.nodes[(idx - 1 + N) % N] : null, next = nes.closed || idx < N - 1 ? nes.nodes[(idx + 1) % N] : null;
          n.sm = false; if (!n.i && prev) n.i = [(prev.x - n.x) / 3, (prev.y - n.y) / 3]; if (!n.o && next) n.o = [(next.x - n.x) / 3, (next.y - n.y) / 3];
        }
        if (a === 'neSmooth' || a === 'neSym') {
          const prev = nes.closed || idx > 0 ? nes.nodes[(idx - 1 + N) % N] : null, next = nes.closed || idx < N - 1 ? nes.nodes[(idx + 1) % N] : null;
          let dir; if (n.i && n.o) dir = nrm([n.o[0] - n.i[0], n.o[1] - n.i[1]]); else dir = nrm([(next || n).x - (prev || n).x, (next || n).y - (prev || n).y]);
          const li = n.i ? Math.hypot(...n.i) : prev ? Math.hypot(n.x - prev.x, n.y - prev.y) / 3 : 0, lo = n.o ? Math.hypot(...n.o) : next ? Math.hypot(n.x - next.x, n.y - next.y) / 3 : 0;
          const lm = a === 'neSym' && prev && next ? (li + lo) / 2 : null; n.i = prev ? [-dir[0] * (lm ?? li), -dir[1] * (lm ?? li)] : null; n.o = next ? [dir[0] * (lm ?? lo), dir[1] * (lm ?? lo)] : null; n.sm = true; if (a === 'neSym') n.sym = true;
        }
        if (keepI !== undefined) n.i = keepI; if (keepO !== undefined) n.o = keepO;
      }
      refresh(nes); commit(); draw(); return;
    }
    case 'neLine': case 'neCurve': case 'neAdd': case 'neArc': {
      if (!nes) return toast('Sélectionnez un vecteur avec l’outil Nœuds.');
      const nn = nes.nodes.length, ns = nseg(nes); let k = ne.seg; if (k === null && ne.ni !== null) k = Math.min(ne.ni, ns - 1);
      /* 1.677 : plusieurs nœuds choisis : tous les segments entre eux ; rien de choisi : tout le vecteur (un cercle passe en 4 courbes d'un coup) */
      let segs; const sel = neSel(); if (a !== 'neAdd' && sel.length > 1) { const S2 = new Set(sel); segs = []; for (let q = 0; q < ns; q++) if (S2.has(q) && S2.has((q + 1) % nn)) segs.push(q); if (!segs.length) segs = [k]; }
      else if (a !== 'neAdd' && (k === null || k < 0)) segs = [...Array(ns).keys()]; else segs = [k];
      if (k === null && a === 'neAdd') return toast('Cliquez d’abord sur un segment.');
      if (a === 'neAdd') { refresh(nes); const idx = insertNode(nes, k + 0.5); ne.ni = idx; ne.ms = null; ne.seg = null; commit(); draw(); return; }
      let ch = 0;
      for (const q of segs) { const A = nes.nodes[q], B = nes.nodes[(q + 1) % nn];
        if (a === 'neArc') { const g = segOf(nes, q); if (g.arc) continue; const nb = g.line ? 0.2 : bOf3(g.p0, bez(g, 0.5), g.p3); A.b = nb != null ? nb : 0.2; ARC_H.delete(A); A.sm = false; B.sm = false; ch++; continue; } // segment en arc : passe par le milieu de la courbe (une droite devient un arc de 45°)
        if (a === 'neLine') { delete A.b; A.o = null; B.i = null; A.sm = false; B.sm = false; ch++; continue; }
        if (a === 'neCurve') { if (isArcB(A.b)) { delete A.b; ARC_H.delete(A); ch++; continue; } // l'arc devient une courbe (poignées de la Bézier la plus proche)
          if (!A.o) A.o = [(B.x - A.x) / 3, (B.y - A.y) / 3]; if (!B.i) B.i = [(A.x - B.x) / 3, (A.y - B.y) / 3]; ch++; } }
      if (a === 'neArc' && !ch) return toast(tr('Ce segment est déjà un arc : tirez son point de contrôle (losange) pour changer son rayon.'));
      refresh(nes); commit(); draw(); return;
    }
    case 'neClose': {
      if (!nes) return toast('Sélectionnez un vecteur avec l’outil Nœuds.');
      if (nes.closed) { const pieces = cutPieces(nes, ne.ni !== null ? ne.ni : 0); replaceShape(nes, pieces.map(nd => ({ nodes: nd, closed: false }))); }
      else { if (nes.nodes.length < 3) return toast('Il faut au moins trois nœuds pour fermer.'); const f = nes.nodes[0], l = nes.nodes[nes.nodes.length - 1]; if (Math.hypot(f.x - l.x, f.y - l.y) < 1e-3) { f.i = l.i; nes.nodes.pop(); } nes.closed = true; refresh(nes); }
      commit(); renderSel(); draw(); return;
    }
    case 'tpApply': if (!WK.off) applyForm(); else busyRun(tr('Calcul du parcours…'), applyForm); return;
    case 'view2d': case 'view3d': if (act.shift) viewToggle(a === 'view2d' ? 'd2' : 'd3'); else viewSet(a === 'view2d' ? 'd2' : 'd3'); return; // 1.593 : un clic = cette vue seule ; Maj + clic : l'ajouter ou la retirer (issue 25)
    case 'viewBoth': if (VIEWS.d2 && VIEWS.d3) VIEWS.split = VIEWS.split === 'h' ? 'v' : 'h'; else VIEWS.split = 'v'; viewSet('both'); return; /* 1.611 : vue scindée : 1er clic côte à côte, clic suivant l'une au-dessus de l'autre, puis de nouveau côte à côte */
    case 'rvDraw': RV.showDraw = !RV.showDraw; rvSave(); rvReq(); return;
    case 'rvAxes': RV.showAxes = !RV.showAxes; rvSave(); rvReq(); return;
    case 'rvStock': RV.showStock = !RV.showStock; rvSave(); rvReq(); return;
    case 'rvTp': RV.showTp = !RV.showTp; rvSave(); rvReq(); return;
    case 'rvFit': rvFit(false); return;
    case 'usinerGcode': if (typeof window.cncOpenGcode === 'function') window.cncOpenGcode(); return;
    case 'tpAutoTog': { const m = tpManual() ? 'auto' : 'manual'; LS.set('copo.tpAuto', m); const sel = $('#cfgTpAuto'); if (sel) sel.value = m; if (m === 'auto') recomputeAll(); tpStaleUi(); toast(tr(m === 'auto' ? 'Recalcul automatique des parcours activé.' : 'Recalcul automatique désactivé : cliquez sur « Recalculer les parcours » quand vous voulez.')); return; }
    case 'tpAllVis': { const any = S.tps.some(t => t.visible); S.tps.forEach(t => t.visible = !any); commit(false); gcDirty = true; renderTpList(); draw(); return; }
    case 'cncClean': if (typeof window.cncCleanTrail === 'function') window.cncCleanTrail(); return;
    case 'rvMove': case 'rvRotate': case 'rvScale': { const t = { rvMove: 'move', rvRotate: 'rotate', rvScale: 'scale' }[a]; RV.tool = RV.tool === t ? null : t; rvToolsSync(); rvReq(); return; }
    case 'rvDropB': case 'rvDropT': { const it = relCur(); if (!it) { toast(tr('Sélectionnez un relief (clic dans la vue 3D, dans la vue 2D ou dans la liste).')); return; } it.top = a === 'rvDropT' ? 0 : S.stock.t - (+it.zH || 0) - relBase(it); relAfterXf(it, true); return; }
    case 'tpCancel': S.editTp = null; S.activeTp = null; S.form = newForm(); fwClose('tpWin'); if (S.ui.tool === 'tabedit') setTool('select'); renderForm(); renderTpList(); draw(); return;
    case 'toolAdd': { const t = { id: uid(), num: Math.max(0, ...S.tools.map(x => +x.num || 0)) + 1, name: tr('Nouvelle fraise 4 mm'), type: 'flat', dia: 4, angle: 90, rpm: 18000, feed: 1500, plunge: 400, pass: 2, over: 40 }; S.tools.push(t); S.toolSel = t.id; toolsChanged(); fwOpen('toolWin'); return; }
    case 'toolDup': { const t0 = S.tools.find(t => t.id === S.toolSel); if (!t0) return; const t = { ...t0, id: uid(), num: Math.max(0, ...S.tools.map(x => +x.num || 0)) + 1, name: t0.name + tr(' (copie)') }; S.tools.push(t); S.toolSel = t.id; toolsChanged(); fwOpen('toolWin'); return; }
    case 'toolDel': { const used = S.tps.filter(t => t.toolId === S.toolSel).length; if (used) return toast('Cet outil sert à ' + used + ' parcours : changez-les d’abord.'); S.tools = S.tools.filter(t => t.id !== S.toolSel); S.toolSel = S.tools[0] && S.tools[0].id; fwClose('toolWin'); toolsChanged(); return; }
    case 'toolsExport': saveFile('bibliotheque-outils.json', JSON.stringify(S.tools, null, 2), 'Bibliothèque d’outils'); return;
    case 'toolsImport': $('#fTools').click(); return;
    case 'mcReset': S.machine.custom = CUSTOM_POST(); syncMachine(); autosave(); gcDirty = true; renderGcode(); return;
    case 'gcSplit': gcSplitOpen(); return;
    case 'orgAdd': orgAdd(); return;
    case 'tlAuto': { const a = tlAutoLen(tlGet().mode); if (!a) return toast(tr('Course de la machine inconnue : indiquez-la dans Projet › Machine.')); tlSet(a.len2 ? { len: a.len, len2: a.len2 } : { len: a.len }); return; }
    case 'gcSave': { renderGcode(); saveFile(gcName(), $('#gcOut').value, 'G-code'); return; }
    case 'gcCopy': { renderGcode(); copyText($('#gcOut')); return; }
  }
}

// ---------- fichiers ----------
let DL = null;
(async () => { try { if (window.claude && window.claude.use) DL = await window.claude.use('downloads'); } catch { DL = null; } })();
// ---------- schémas explicatifs (sobres, monochromes + couleur d'accent) ----------
const SVG64 = b => '<svg viewBox="0 0 64 44" aria-hidden="true">' + b + '</svg>';
const SVG24 = b => '<svg viewBox="0 0 24 24" aria-hidden="true">' + b + '</svg>';
// double flèche de cote
const DIM = (x1, y1, x2, y2) => { const a = Math.atan2(y2 - y1, x2 - x1), h = 2.6, w = 1.6, head = (x, y, s) => { const c = Math.cos(a) * s, d = Math.sin(a) * s; return 'M' + (x - c * h - d * w).toFixed(1) + ' ' + (y - d * h + c * w).toFixed(1) + 'L' + x + ' ' + y + 'L' + (x - c * h + d * w).toFixed(1) + ' ' + (y - d * h - c * w).toFixed(1); }; return '<path class="dm" d="M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + head(x2, y2, 1) + head(x1, y1, -1) + '"/>'; };
// flèche de sens sur une trajectoire
const ARW = (x, y, ang) => { const c = Math.cos(ang), s = Math.sin(ang), p = (dx, dy) => (x + dx * c - dy * s).toFixed(1) + ' ' + (y + dx * s + dy * c).toFixed(1); return '<path class="aw" d="M' + p(-3.4, -2.6) + 'L' + p(1.4, 0) + 'L' + p(-3.4, 2.6) + 'z"/>'; };
const FLUTE = (x0, x1, y0, y1) => { let d = ''; for (let y = y0 + 4; y < y1 - 1; y += 5) d += 'M' + x0 + ' ' + (y + 2) + 'L' + x1 + ' ' + (y - 1.5); return '<path class="fl" d="' + d + '"/>'; };
const ICO = {
  type_profile: "<svg class=\"tpi tpf\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.2\" y=\"3.2\" width=\"17.6\" height=\"17.6\" rx=\"2.6\" fill=\"none\" stroke=\"var(--pf)\" stroke-width=\"2.2\"/><rect x=\"7.6\" y=\"7.6\" width=\"8.8\" height=\"8.8\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\"/></svg>",
  type_pocket: "<svg class=\"tpi tpf\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.2\" y=\"3.2\" width=\"17.6\" height=\"17.6\" rx=\"2.6\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\"/><rect x=\"7.2\" y=\"7.2\" width=\"9.6\" height=\"9.6\" fill=\"var(--pk)\"/></svg>",
  type_vcarve: "<svg class=\"tpi tpf\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M7.6 3H16.4L12 15Z\" fill=\"var(--vc)\"/><path d=\"M2 7.2H7L12 21L17 7.2H22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\" stroke-linejoin=\"round\"/></svg>",
  type_drill: "<svg class=\"tpi tpf\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"7.4\" fill=\"none\" stroke=\"var(--dr)\" stroke-width=\"1.5\"/><path d=\"M12 2.5V7.6M12 16.4V21.5M2.5 12H7.6M16.4 12H21.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\"/><circle cx=\"12\" cy=\"12\" r=\"1.9\" fill=\"currentColor\"/></svg>",
  type_relief: "<svg class=\"tpi tpf\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M3 16.4A9 9.6 0 0 1 21 16.4Z\" fill=\"var(--rl)\"/><ellipse cx=\"12\" cy=\"16.4\" rx=\"9\" ry=\"2.8\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\"/></svg>",
  type_chamfer: "<svg class=\"tpi tpf\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M2.5 21.5V9.5H10.5L17.5 16.5V21.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\" stroke-linejoin=\"round\"/><path d=\"M10.5 9.5L17.5 16.5\" fill=\"none\" stroke=\"var(--ch)\" stroke-width=\"2.6\" stroke-linecap=\"round\"/><path d=\"M13.2 2.5H22.2L17.7 9.2Z\" fill=\"var(--ch)\"/></svg>",
  type_moulding: "<svg class=\"tpi tpf\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M2.5 21.5V6.5H7.5C7.5 10 9.5 11.5 12 11.5C15 11.5 15.5 15 21.5 15V21.5Z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\" stroke-linejoin=\"round\"/><path d=\"M7.5 6.5C7.5 10 9.5 11.5 12 11.5C15 11.5 15.5 15 21.5 15\" fill=\"none\" stroke=\"var(--ml)\" stroke-width=\"2.6\" stroke-linecap=\"round\"/></svg>",
  type_thread: "<svg class=\"tpi tpf\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M9 3V19.4L12 21.6L15 19.4V3\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\" stroke-linejoin=\"round\"/><path d=\"M7 9L17 5.6M7 13.6L17 10.2M7 18.2L17 14.8\" fill=\"none\" stroke=\"var(--th)\" stroke-width=\"2.3\" stroke-linecap=\"round\"/></svg>",
  side_out: SVG24('<rect class="sm" x="8" y="8" width="8" height="8"/><rect class="sp" x="4" y="4" width="16" height="16" rx="4"/>'),
  side_in: SVG24('<rect class="sm" x="4" y="4" width="16" height="16"/><rect class="sp" x="8" y="8" width="8" height="8" rx="1"/>'),
  side_on: SVG24('<rect class="sm" x="5" y="5" width="14" height="14" style="opacity:.45"/><rect class="sp sp2" x="5" y="5" width="14" height="14"/>'),
};
const BICO = {
  fit: SVG24('<path class="bo bfa" d="M3 20L7 4l10 16 4-16"/><path class="bo bfc" d="M3 20Q7 4 12 12T21 4"/>'), /* 1.561 : trois segments droits bleus et la courbe lisse claire qui passe par leurs extrémités et le milieu du segment central */
  rotate: SVG24('<rect class="bo" x="3.5" y="9.5" width="11" height="11" rx="1"/><path class="bo" d="M9.5 4.6a8.5 8.5 0 0 1 10.6 9.6"/><path class="bo" d="M17.4 12.2l2.7 2.6 2.4-2.9"/>'),
  boolU: SVG24('<path class="bf" d="M3 3h11v5.2A7 7 0 1 1 8.2 14H3z"/>'),
  boolS: SVG24('<path class="bf" d="M3 3h11v5.2A7 7 0 0 0 8.2 14H3z"/><circle class="bo" cx="15" cy="15" r="7"/>'),
  boolI: SVG24('<rect class="bo" x="3" y="3" width="11" height="11"/><circle class="bo" cx="15" cy="15" r="7"/><path class="bf" d="M8.2 14A7 7 0 0 1 14 8.2V14z"/>'),
  offset: SVG24('<rect class="bo bs" x="8" y="8" width="8" height="8"/><rect class="bo bd" x="3.5" y="3.5" width="17" height="17" rx="4"/>'),
  join: SVG24('<path class="bo bs" d="M3 19l8-8M13 11l8-6"/><circle class="bf" cx="12" cy="11" r="2.2"/>'),
  close: SVG24('<path class="bo bs" d="M5 18V6h14v12"/><path class="bo bd" d="M5 18h14"/>'),
  chamferAll: SVG24('<path class="bo bs" d="M4 20V10l6-6h10"/>'),
  filletAll: SVG24('<path class="bo bs" d="M4 20v-8a8 8 0 0 1 8-8h8"/>'),
  group: SVG24('<rect class="bo bd" x="2.5" y="2.5" width="19" height="19" rx="2"/><rect class="bo bs" x="6" y="6" width="6" height="6"/><circle class="bo bs" cx="15.5" cy="15.5" r="3"/>'),
  ungroup: SVG24('<rect class="bo bs" x="3" y="3" width="7" height="7"/><circle class="bo bs" cx="17" cy="17" r="3.5"/>'),
};
const CURFIG = {
  chamfer: () => SVG64('<path class="dl" d="M10 22V10h12"/><path class="vk" d="M10 40V22l12-12h34"/>' + DIM(4, 22, 4, 40).replace('dm', 'dm hide') + DIM(14, 26, 26, 14)),
  fillet: () => SVG64('<path class="dl" d="M10 26V10h16"/><path class="vk" d="M10 40V26a16 16 0 0 1 16-16h30"/><path class="dm" d="M26 26l-11.3-11.3"/><circle class="af" cx="26" cy="26" r="1.4"/>'),
  dogbone: () => (S.ui.dogKind === 'tbone'
    ? SVG64('<path class="dl" d="M10 24V10h10"/><circle class="tc" cx="10" cy="17" r="7"/><path class="vk" d="M10 40V24A7 7 0 0 1 10 10H56"/>')
    : SVG64('<path class="dl" d="M10 20V10h10"/><circle class="tc" cx="14.95" cy="14.95" r="7"/><path class="vk" d="M10 40V19.9A7 7 0 1 1 19.9 10H56"/>')),
  polygon: () => S.ui.polyStar ? SVG64('<path class="st" d="M32 3l6.2 12.6 13.8 2-10 9.8 2.4 13.8L32 34.7l-12.4 6.5 2.4-13.8-10-9.8 13.8-2z"/>') : SVG64('<path class="st" d="M32 3l17 9.8v19.6L32 42 15 32.4V12.8z"/>'),
  rect: () => S.ui.rectCorner === 'fillet' ? SVG64('<rect class="st" x="8" y="8" width="48" height="30" rx="7"/>') : S.ui.rectCorner === 'chamfer' ? SVG64('<path class="st" d="M15 8h34l7 7v16l-7 7H15l-7-7V15z"/>') : SVG64('<rect class="st" x="8" y="8" width="48" height="30"/>'),
};
// schémas du formulaire de parcours, même style que ceux des inlays : matière orange, outil gris, cotes à traits d'arrêt (lettres et cotes en bleu par CSS, comme la bibliothèque)
const FGC = { mat: '#c46a2b', tool: '#bdb9ae', out: '#1a1a1a', dim: '#8fb2ff', path: '#6d97ff', halo: '#262626' };
function FB(w, h) {
  const P = [], H = [], L = [], T = [], ln = (d, c, wd) => { H.push('<path d="' + d + '" fill="none" stroke="' + FGC.halo + '" stroke-width="' + (wd + 2.2) + '" stroke-linejoin="round"/>'); L.push('<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + wd + '" stroke-linejoin="round"/>'); };
  const b = {
    poly(d, f, ex = '') { P.push('<path d="' + d + '" fill="' + f + '" stroke="' + FGC.out + '" stroke-width="1.2" stroke-linejoin="round"' + ex + '/>'); return b; },
    raw(x) { P.push(x); return b; },
    dash(x1, y, x2) { if (x2 - x1 > 2) P.push('<path d="M' + x1 + ' ' + y + 'H' + x2 + '" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3"/>'); return b; },
    ln(x1, y1, x2, y2, wd = 1.3) { ln('M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2, FGC.dim, wd); return b; },
    dv(x, y1, y2, t = 3.5) { return b.ln(x, y1, x, y2, 1.6).ln(x - t, y1, x + t, y1, 1.6).ln(x - t, y2, x + t, y2, 1.6); },
    dd(x1, y1, x2, y2, t = 3.5) { const L = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / L * t, ny = (x2 - x1) / L * t, r = v => +v.toFixed(2); return b.ln(r(x1), r(y1), r(x2), r(y2), 1.6).ln(r(x1 - nx), r(y1 - ny), r(x1 + nx), r(y1 + ny), 1.6).ln(r(x2 - nx), r(y2 - ny), r(x2 + nx), r(y2 + ny), 1.6); },
    dh(y, x1, x2, t = 3.5) { return b.ln(x1, y, x2, y, 1.6).ln(x1, y - t, x1, y + t, 1.6).ln(x2, y - t, x2, y + t, 1.6); },
    path(d, dash) { H.push('<path d="' + d + '" fill="none" stroke="' + FGC.halo + '" stroke-width="4.6" stroke-linejoin="round" stroke-linecap="round"/>'); L.push('<path d="' + d + '" fill="none" stroke="' + FGC.path + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"' + (dash ? ' stroke-dasharray="5 3.5"' : '') + '/>'); return b; },
    arrow(x, y, a) { const c = Math.cos(a), s = Math.sin(a), q = (u, v) => (x + u * c - v * s).toFixed(1) + ' ' + (y + u * s + v * c).toFixed(1); L.push('<path d="M' + q(3, 0) + 'L' + q(-6, -4.5) + 'L' + q(-6, 4.5) + 'Z" fill="' + FGC.path + '" stroke="' + FGC.halo + '" stroke-width="1"/>'); return b; },
    dot(x, y, r = 4.5) { T.push('<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + FGC.tool + '" stroke="' + FGC.out + '" stroke-width="1.2"/>'); return b; },
    tool(x0, y0, w, h) { P.push('<path d="M' + (x0 + w * 0.2) + ' ' + (y0 - h * 0.35) + 'h' + (w * 0.6) + 'v' + (h * 0.35) + 'h-' + (w * 0.6) + 'Z" fill="' + FGC.tool + '" stroke="' + FGC.out + '" stroke-width="1.2"/><path d="M' + x0 + ' ' + y0 + 'h' + w + 'v' + h + 'h-' + w + 'Z" fill="' + FGC.tool + '" stroke="' + FGC.out + '" stroke-width="1.2"/>'); let d = ''; for (let k = 0; k < 4; k++) { const y = y0 + h * (k + 0.6) / 4; d += 'M' + x0 + ' ' + (y + w * 0.3).toFixed(1) + 'L' + (x0 + w) + ' ' + (y - w * 0.3).toFixed(1); } P.push('<path d="' + d + '" stroke="#5c5850" stroke-width="1.2"/>'); return b; },
    tx(x, y, t, an = 'middle') { T.push('<text x="' + x + '" y="' + y + '" text-anchor="' + an + '" fill="#fff" stroke="' + FGC.halo + '" stroke-width="3" paint-order="stroke">' + t + '</text>'); return b; },
    svg() { return '<svg class="tpfig" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true" font-family="sans-serif" font-size="15" font-weight="600" data-notr>' + P.join('') + H.join('') + L.join('') + T.join('') + '</svg>'; },
  };
  return b;
}
const RLICO = {"rlCut": "<svg viewBox=\"0 0 96 64\"><defs>\n<linearGradient id=\"toolRCut\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#5c5f63\"/><stop offset=\".35\" stop-color=\"#d9dcdf\"/><stop offset=\".6\" stop-color=\"#9a9da1\"/><stop offset=\"1\" stop-color=\"#45484c\"/></linearGradient>\n<radialGradient id=\"domeRCut\" cx=\"38%\" cy=\"30%\" r=\"75%\"><stop offset=\"0\" stop-color=\"#ffd4a3\"/><stop offset=\".45\" stop-color=\"#f29a4a\"/><stop offset=\"1\" stop-color=\"#b85d1d\"/></radialGradient>\n</defs><path class=\"rtp\" d=\"M5.3 38.8 48.0 14.2 90.6 38.8\" fill=\"none\" stroke=\"#4aa3ff\" stroke-width=\"2.2\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M83.5 33.5 48.0 54.0 48.0 64.6 83.5 44.1Z\" fill=\"#b85f1d\"/><path d=\"M12.4 33.5 48.0 54.0 48.0 64.6 12.4 44.1Z\" fill=\"#d9772c\"/><path d=\"M48.0 13.0 83.5 33.5 48.0 54.0 12.4 33.5Z\" fill=\"#f2a056\"/><path d=\"M12.4 33.5 48.0 54.0 83.5 33.5\" fill=\"none\" stroke=\"#ffd2a0\" stroke-width=\".7\" stroke-linejoin=\"round\"/><path d=\"M30.4 33.5A17.5 10.1 0 0 0 65.5 33.5A17.5 17.5 0 0 0 30.4 33.5Z\" fill=\"url(#domeRCut)\"/><path class=\"rtp\" d=\"M90.6 38.8 48.0 63.4 5.3 38.8\" fill=\"none\" stroke=\"#4aa3ff\" stroke-width=\"2.2\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M27.4 45.9 20.5 49.9 20.5 52.9 27.4 48.9Z\" fill=\"#2f8c60\" stroke=\"#1a1a1a\" stroke-width=\".5\" stroke-linejoin=\"round\"/><path d=\"M26.0 53.1 20.5 49.9 20.5 52.9 26.0 56.1Z\" fill=\"#267a52\" stroke=\"#1a1a1a\" stroke-width=\".5\" stroke-linejoin=\"round\"/><path d=\"M27.4 45.9 33.0 49.1 26.0 53.1 20.5 49.9Z\" fill=\"#46c08a\" stroke=\"#1a1a1a\" stroke-width=\".5\" stroke-linejoin=\"round\"/><path d=\"M68.5 45.9 75.4 49.9 75.4 52.9 68.5 48.9Z\" fill=\"#2f8c60\" stroke=\"#1a1a1a\" stroke-width=\".5\" stroke-linejoin=\"round\"/><path d=\"M75.4 49.9 69.9 53.1 69.9 56.1 75.4 52.9Z\" fill=\"#267a52\" stroke=\"#1a1a1a\" stroke-width=\".5\" stroke-linejoin=\"round\"/><path d=\"M63.0 49.1 68.5 45.9 75.4 49.9 69.9 53.1Z\" fill=\"#46c08a\" stroke=\"#1a1a1a\" stroke-width=\".5\" stroke-linejoin=\"round\"/><path d=\"M74.2 25.2L74.2 46.2A3.6 2.0 0 0 0 81.4 46.2L81.4 25.2Z\" fill=\"url(#toolRCut)\" stroke=\"#2e3033\" stroke-width=\".5\"/><path d=\"M74.4 46.2Q77.8 45.6 81.2 43.7\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M74.4 43.4Q77.8 42.8 81.2 40.9\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M74.4 40.6Q77.8 40.0 81.2 38.1\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M74.4 37.8Q77.8 37.2 81.2 35.3\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><ellipse cx=\"77.8\" cy=\"25.2\" rx=\"3.6\" ry=\"2.0\" fill=\"#c9ccd0\" stroke=\"#2e3033\" stroke-width=\".5\"/></svg>", "rlRough": "<svg viewBox=\"0 0 96 64\"><defs>\n<linearGradient id=\"toolRRough\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#5c5f63\"/><stop offset=\".35\" stop-color=\"#d9dcdf\"/><stop offset=\".6\" stop-color=\"#9a9da1\"/><stop offset=\"1\" stop-color=\"#45484c\"/></linearGradient>\n<linearGradient id=\"sideRRough\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#e88a3a\"/><stop offset=\".5\" stop-color=\"#d06f22\"/><stop offset=\"1\" stop-color=\"#a9541a\"/></linearGradient>\n<radialGradient id=\"domeRRough\" cx=\"38%\" cy=\"30%\" r=\"75%\"><stop offset=\"0\" stop-color=\"#ffd4a3\"/><stop offset=\".45\" stop-color=\"#f29a4a\"/><stop offset=\"1\" stop-color=\"#b85d1d\"/></radialGradient>\n</defs><path d=\"M83.5 33.5 48.0 54.0 48.0 64.6 83.5 44.1Z\" fill=\"#b85f1d\"/><path d=\"M12.4 33.5 48.0 54.0 48.0 64.6 12.4 44.1Z\" fill=\"#d9772c\"/><path d=\"M48.0 13.0 83.5 33.5 48.0 54.0 12.4 33.5Z\" fill=\"#f2a056\"/><path d=\"M12.4 33.5 48.0 54.0 83.5 33.5\" fill=\"none\" stroke=\"#ffd2a0\" stroke-width=\".7\" stroke-linejoin=\"round\"/><path d=\"M27.9 33.5A20.0 11.6 0 0 0 68.0 33.5L68.0 29.4A20.0 11.6 0 0 1 27.9 29.4Z\" fill=\"url(#sideRRough)\"/><ellipse cx=\"48.0\" cy=\"29.4\" rx=\"20.0\" ry=\"11.6\" fill=\"#f6ae68\"/><path d=\"M27.9 29.4A20.0 11.6 0 0 0 68.0 29.4\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M33.9 29.4A14.0 8.1 0 0 0 62.0 29.4L62.0 25.3A14.0 8.1 0 0 1 33.9 25.3Z\" fill=\"url(#sideRRough)\"/><ellipse cx=\"48.0\" cy=\"25.3\" rx=\"14.0\" ry=\"8.1\" fill=\"#f9bc7d\"/><path d=\"M33.9 25.3A14.0 8.1 0 0 0 62.0 25.3\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M39.9 25.3A8.0 4.6 0 0 0 56.0 25.3L56.0 21.2A8.0 4.6 0 0 1 39.9 21.2Z\" fill=\"url(#sideRRough)\"/><ellipse cx=\"48.0\" cy=\"21.2\" rx=\"8.0\" ry=\"4.6\" fill=\"#fcca93\"/><path d=\"M39.9 21.2A8.0 4.6 0 0 0 56.0 21.2\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M55.7 7.2L55.7 27.7A3.6 2.0 0 0 0 62.9 27.7L62.9 7.2Z\" fill=\"url(#toolRRough)\" stroke=\"#2e3033\" stroke-width=\".5\"/><path d=\"M55.9 27.7Q59.3 27.2 62.8 25.2\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 24.9Q59.3 24.3 62.8 22.4\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 22.1Q59.3 21.5 62.8 19.5\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 19.3Q59.3 18.7 62.8 16.7\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><ellipse cx=\"59.3\" cy=\"7.2\" rx=\"3.6\" ry=\"2.0\" fill=\"#c9ccd0\" stroke=\"#2e3033\" stroke-width=\".5\"/></svg>", "rlFinish": "<svg viewBox=\"0 0 96 64\"><defs>\n<linearGradient id=\"toolRFinish\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#5c5f63\"/><stop offset=\".35\" stop-color=\"#d9dcdf\"/><stop offset=\".6\" stop-color=\"#9a9da1\"/><stop offset=\"1\" stop-color=\"#45484c\"/></linearGradient>\n<linearGradient id=\"sideRFinish\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#e88a3a\"/><stop offset=\".5\" stop-color=\"#d06f22\"/><stop offset=\"1\" stop-color=\"#a9541a\"/></linearGradient>\n<radialGradient id=\"domeRFinish\" cx=\"38%\" cy=\"30%\" r=\"75%\"><stop offset=\"0\" stop-color=\"#ffd4a3\"/><stop offset=\".45\" stop-color=\"#f29a4a\"/><stop offset=\"1\" stop-color=\"#b85d1d\"/></radialGradient>\n</defs><path d=\"M83.5 33.5 48.0 54.0 48.0 64.6 83.5 44.1Z\" fill=\"#b85f1d\"/><path d=\"M12.4 33.5 48.0 54.0 48.0 64.6 12.4 44.1Z\" fill=\"#d9772c\"/><path d=\"M48.0 13.0 83.5 33.5 48.0 54.0 12.4 33.5Z\" fill=\"#f2a056\"/><path d=\"M12.4 33.5 48.0 54.0 83.5 33.5\" fill=\"none\" stroke=\"#ffd2a0\" stroke-width=\".7\" stroke-linejoin=\"round\"/><path d=\"M28.4 33.5A19.5 11.3 0 0 0 67.5 33.5A19.5 19.5 0 0 0 28.4 33.5Z\" fill=\"url(#domeRFinish)\"/><path d=\"M56.1 5.0L56.1 20.9A3.6 3.6 0 0 0 63.3 20.9L63.3 5.0Z\" fill=\"url(#toolRFinish)\" stroke=\"#2e3033\" stroke-width=\".5\"/><path d=\"M56.2 20.9Q59.7 20.6 63.1 19.3\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M56.2 19.1Q59.7 18.7 63.1 17.4\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M56.2 17.2Q59.7 16.8 63.1 15.5\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M56.2 15.4Q59.7 15.0 63.1 13.7\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><ellipse cx=\"59.7\" cy=\"5.0\" rx=\"3.6\" ry=\"2.0\" fill=\"#c9ccd0\" stroke=\"#2e3033\" stroke-width=\".5\"/></svg>", "rlZ": "<svg viewBox=\"0 0 96 64\"><defs>\n<linearGradient id=\"toolRZ\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#5c5f63\"/><stop offset=\".35\" stop-color=\"#d9dcdf\"/><stop offset=\".6\" stop-color=\"#9a9da1\"/><stop offset=\"1\" stop-color=\"#45484c\"/></linearGradient>\n<linearGradient id=\"sideRZ\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#e88a3a\"/><stop offset=\".5\" stop-color=\"#d06f22\"/><stop offset=\"1\" stop-color=\"#a9541a\"/></linearGradient>\n<radialGradient id=\"domeRZ\" cx=\"38%\" cy=\"30%\" r=\"75%\"><stop offset=\"0\" stop-color=\"#ffd4a3\"/><stop offset=\".45\" stop-color=\"#f29a4a\"/><stop offset=\"1\" stop-color=\"#b85d1d\"/></radialGradient>\n</defs><path d=\"M83.5 33.5 48.0 54.0 48.0 64.6 83.5 44.1Z\" fill=\"#b85f1d\"/><path d=\"M12.4 33.5 48.0 54.0 48.0 64.6 12.4 44.1Z\" fill=\"#d9772c\"/><path d=\"M48.0 13.0 83.5 33.5 48.0 54.0 12.4 33.5Z\" fill=\"#f2a056\"/><path d=\"M12.4 33.5 48.0 54.0 83.5 33.5\" fill=\"none\" stroke=\"#ffd2a0\" stroke-width=\".7\" stroke-linejoin=\"round\"/><path d=\"M48.0 15.9L78.5 33.5L48.0 51.1L17.5 33.5L45.5 17.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M64.2 42.8L62.4 43.8L58.4 45.3L56.2 45.8L51.6 46.5L49.2 46.7L44.4 46.5L42.1 46.2L37.6 45.3L33.6 43.8L31.8 42.8L28.8 40.7L27.6 39.5L26.7 38.2L25.4 35.6L25.2 34.2L25.2 32.8L25.4 31.4L26.7 28.8L28.8 26.3L30.2 25.2L33.6 23.2L37.6 21.7L42.1 20.8L44.4 20.5L49.2 20.3L53.9 20.8L58.4 21.7L62.4 23.2L65.8 25.2L68.4 27.5L69.3 28.8L70.6 31.4L70.8 32.8L70.8 34.2L70.6 35.6L69.3 38.2L67.2 40.7L64.2 42.8\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M27.9 33.5A20.0 11.6 0 0 0 68.0 33.5L68.0 29.4A20.0 11.6 0 0 1 27.9 29.4Z\" fill=\"url(#sideRZ)\"/><ellipse cx=\"48.0\" cy=\"29.4\" rx=\"20.0\" ry=\"11.6\" fill=\"#f6ae68\"/><path d=\"M27.9 29.4A20.0 11.6 0 0 0 68.0 29.4\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M59.9 36.3L58.6 36.9L55.6 38.1L50.6 39.0L45.4 39.0L40.4 38.1L37.4 36.9L36.1 36.3L34.9 35.5L33.0 33.8L32.3 32.9L31.4 30.9L31.2 29.9L31.4 27.9L31.8 26.9L33.0 25.0L34.9 23.3L37.4 21.9L40.4 20.7L43.6 20.0L47.1 19.7L52.4 20.0L55.6 20.7L58.6 21.9L61.1 23.3L63.0 25.0L63.7 25.9L64.6 27.9L64.8 28.9L64.6 30.9L63.7 32.9L62.1 34.7L59.9 36.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M33.9 29.4A14.0 8.1 0 0 0 62.0 29.4L62.0 25.3A14.0 8.1 0 0 1 33.9 25.3Z\" fill=\"url(#sideRZ)\"/><ellipse cx=\"48.0\" cy=\"25.3\" rx=\"14.0\" ry=\"8.1\" fill=\"#f9bc7d\"/><path d=\"M33.9 25.3A14.0 8.1 0 0 0 62.0 25.3\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M55.6 29.7L52.9 30.9L49.7 31.5L46.3 31.5L43.1 30.9L40.4 29.7L38.4 28.1L37.3 26.3L37.3 24.3L37.9 23.1L39.6 21.4L41.2 20.5L43.1 19.7L45.2 19.3L48.6 19.1L50.8 19.3L52.9 19.7L54.8 20.5L56.4 21.4L57.6 22.5L58.7 24.3L58.8 25.6L58.4 26.9L57.1 28.7L55.6 29.7\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M39.9 25.3A8.0 4.6 0 0 0 56.0 25.3L56.0 21.2A8.0 4.6 0 0 1 39.9 21.2Z\" fill=\"url(#sideRZ)\"/><ellipse cx=\"48.0\" cy=\"21.2\" rx=\"8.0\" ry=\"4.6\" fill=\"#fcca93\"/><path d=\"M39.9 21.2A8.0 4.6 0 0 0 56.0 21.2\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M55.7 7.2L55.7 27.7A3.6 2.0 0 0 0 62.9 27.7L62.9 7.2Z\" fill=\"url(#toolRZ)\" stroke=\"#2e3033\" stroke-width=\".5\"/><path d=\"M55.9 27.7Q59.3 27.2 62.8 25.2\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 24.9Q59.3 24.3 62.8 22.4\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 22.1Q59.3 21.5 62.8 19.5\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 19.3Q59.3 18.7 62.8 16.7\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><ellipse cx=\"59.3\" cy=\"7.2\" rx=\"3.6\" ry=\"2.0\" fill=\"#c9ccd0\" stroke=\"#2e3033\" stroke-width=\".5\"/></svg>", "rlRaster": "<svg viewBox=\"0 0 96 64\"><defs>\n<linearGradient id=\"toolRRaster\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#5c5f63\"/><stop offset=\".35\" stop-color=\"#d9dcdf\"/><stop offset=\".6\" stop-color=\"#9a9da1\"/><stop offset=\"1\" stop-color=\"#45484c\"/></linearGradient>\n<linearGradient id=\"sideRRaster\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#e88a3a\"/><stop offset=\".5\" stop-color=\"#d06f22\"/><stop offset=\"1\" stop-color=\"#a9541a\"/></linearGradient>\n<radialGradient id=\"domeRRaster\" cx=\"38%\" cy=\"30%\" r=\"75%\"><stop offset=\"0\" stop-color=\"#ffd4a3\"/><stop offset=\".45\" stop-color=\"#f29a4a\"/><stop offset=\"1\" stop-color=\"#b85d1d\"/></radialGradient>\n</defs><path d=\"M83.5 33.5 48.0 54.0 48.0 64.6 83.5 44.1Z\" fill=\"#b85f1d\"/><path d=\"M12.4 33.5 48.0 54.0 48.0 64.6 12.4 44.1Z\" fill=\"#d9772c\"/><path d=\"M48.0 13.0 83.5 33.5 48.0 54.0 12.4 33.5Z\" fill=\"#f2a056\"/><path d=\"M12.4 33.5 48.0 54.0 83.5 33.5\" fill=\"none\" stroke=\"#ffd2a0\" stroke-width=\".7\" stroke-linejoin=\"round\"/><path d=\"M46.2 16.9L55.6 22.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M55.8 22.4L55.8 18.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M66.6 24.6L66.6 28.7\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M66.6 28.7L75.9 34.0L68.4 38.3L66.8 37.4\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M40.5 18.1L40.5 22.2\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M40.5 22.2L38.8 21.2L31.3 25.5L32.0 25.9\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M32.2 26.0L32.2 21.9\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M60.4 42.3L61.0 42.6L53.5 46.9L49.6 44.7\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M27.9 28.1L27.9 32.2\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M27.9 32.2L23.9 29.8\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M27.9 33.5A20.0 11.6 0 0 0 68.0 33.5L68.0 29.4A20.0 11.6 0 0 1 27.9 29.4Z\" fill=\"url(#sideRRaster)\"/><ellipse cx=\"48.0\" cy=\"29.4\" rx=\"20.0\" ry=\"11.6\" fill=\"#f6ae68\"/><path d=\"M27.9 29.4A20.0 11.6 0 0 0 68.0 29.4\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M55.8 18.3L66.5 24.5\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M66.6 37.3L66.6 33.2\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M66.6 33.2L61.8 30.4\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M45.5 16.9L45.5 21.0\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M45.5 21.0L40.7 18.2\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M32.2 21.9L36.3 24.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M36.5 24.4L36.5 20.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M56.2 35.8L60.2 38.1\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M60.4 38.2L60.4 42.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M49.4 44.6L49.4 40.5\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M49.4 40.5L42.5 36.5\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M35.0 32.2L28.1 28.2\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M33.9 29.4A14.0 8.1 0 0 0 62.0 29.4L62.0 25.3A14.0 8.1 0 0 1 33.9 25.3Z\" fill=\"url(#sideRRaster)\"/><ellipse cx=\"48.0\" cy=\"25.3\" rx=\"14.0\" ry=\"8.1\" fill=\"#f9bc7d\"/><path d=\"M33.9 25.3A14.0 8.1 0 0 0 62.0 25.3\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M61.7 30.3L61.7 26.2\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M61.7 26.2L53.9 21.7\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M53.7 21.6L53.7 17.5\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M53.5 17.4L53.5 21.5\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M53.5 21.5L45.7 17.0\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M36.5 20.3L40.7 22.7\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M40.9 22.8L40.9 18.7\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M51.7 29.1L56.0 31.6\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M56.2 31.7L56.2 35.8\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M42.3 36.4L42.3 32.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M42.3 32.3L35.2 28.2\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M35.0 28.1L35.0 32.2\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M39.9 25.3A8.0 4.6 0 0 0 56.0 25.3L56.0 21.2A8.0 4.6 0 0 1 39.9 21.2Z\" fill=\"url(#sideRRaster)\"/><ellipse cx=\"48.0\" cy=\"21.2\" rx=\"8.0\" ry=\"4.6\" fill=\"#fcca93\"/><path d=\"M39.9 21.2A8.0 4.6 0 0 0 56.0 21.2\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M40.9 18.7L51.6 24.9\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M51.7 25.0L51.7 29.1\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M55.7 7.2L55.7 27.7A3.6 2.0 0 0 0 62.9 27.7L62.9 7.2Z\" fill=\"url(#toolRRaster)\" stroke=\"#2e3033\" stroke-width=\".5\"/><path d=\"M55.9 27.7Q59.3 27.2 62.8 25.2\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 24.9Q59.3 24.3 62.8 22.4\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 22.1Q59.3 21.5 62.8 19.5\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 19.3Q59.3 18.7 62.8 16.7\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><ellipse cx=\"59.3\" cy=\"7.2\" rx=\"3.6\" ry=\"2.0\" fill=\"#c9ccd0\" stroke=\"#2e3033\" stroke-width=\".5\"/></svg>", "rlFRaster": "<svg viewBox=\"0 0 96 64\"><defs>\n<linearGradient id=\"toolRFRaster\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#5c5f63\"/><stop offset=\".35\" stop-color=\"#d9dcdf\"/><stop offset=\".6\" stop-color=\"#9a9da1\"/><stop offset=\"1\" stop-color=\"#45484c\"/></linearGradient>\n<linearGradient id=\"sideRFRaster\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#e88a3a\"/><stop offset=\".5\" stop-color=\"#d06f22\"/><stop offset=\"1\" stop-color=\"#a9541a\"/></linearGradient>\n<radialGradient id=\"domeRFRaster\" cx=\"38%\" cy=\"30%\" r=\"75%\"><stop offset=\"0\" stop-color=\"#ffd4a3\"/><stop offset=\".45\" stop-color=\"#f29a4a\"/><stop offset=\"1\" stop-color=\"#b85d1d\"/></radialGradient>\n</defs><path d=\"M83.5 33.5 48.0 54.0 48.0 64.6 83.5 44.1Z\" fill=\"#b85f1d\"/><path d=\"M12.4 33.5 48.0 54.0 48.0 64.6 12.4 44.1Z\" fill=\"#d9772c\"/><path d=\"M48.0 13.0 83.5 33.5 48.0 54.0 12.4 33.5Z\" fill=\"#f2a056\"/><path d=\"M12.4 33.5 48.0 54.0 83.5 33.5\" fill=\"none\" stroke=\"#ffd2a0\" stroke-width=\".7\" stroke-linejoin=\"round\"/><path d=\"M28.4 33.5A19.5 11.3 0 0 0 67.5 33.5A19.5 19.5 0 0 0 28.4 33.5Z\" fill=\"url(#domeRFRaster)\"/><path d=\"M73.9 32.4L76.4 33.8L70.9 37.0L67.4 35.0L67.0 31.7L66.1 28.4L64.5 24.7L62.6 21.6L60.2 18.8L57.6 16.4L54.9 14.8L52.3 13.9\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M41.6 14.5L43.2 14.1L44.8 14.0L46.6 14.2L48.5 14.9L50.3 15.7L52.3 17.0L54.2 18.6L56.0 20.4L58.8 24.0L61.3 28.3L62.6 31.3L63.4 34.2L64.0 37.2L64.2 39.5L65.4 40.2L59.9 43.4L58.7 42.6L58.1 38.7L57.4 35.8L56.3 32.9L54.7 29.6L52.8 26.5L50.7 23.9L48.2 21.4L45.7 19.6L43.9 18.6L42.1 17.9L40.4 17.4L38.8 17.3L37.3 17.5L35.9 17.9L34.7 18.7L33.6 19.7\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M28.6 30.1L29.2 27.8L30.2 25.9L31.7 24.6L33.6 23.9L35.8 23.9L38.2 24.7L40.7 26.1L43.0 28.1L46.0 31.7L48.4 35.7L49.8 39.7L50.5 44.3L54.4 46.5L48.9 49.7L19.1 32.5\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M56.1 5.0L56.1 20.9A3.6 3.6 0 0 0 63.3 20.9L63.3 5.0Z\" fill=\"url(#toolRFRaster)\" stroke=\"#2e3033\" stroke-width=\".5\"/><path d=\"M56.2 20.9Q59.7 20.6 63.1 19.3\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M56.2 19.1Q59.7 18.7 63.1 17.4\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M56.2 17.2Q59.7 16.8 63.1 15.5\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M56.2 15.4Q59.7 15.0 63.1 13.7\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><ellipse cx=\"59.7\" cy=\"5.0\" rx=\"3.6\" ry=\"2.0\" fill=\"#c9ccd0\" stroke=\"#2e3033\" stroke-width=\".5\"/></svg>", "rlFOffset": "<svg viewBox=\"0 0 96 64\"><defs>\n<linearGradient id=\"toolRFOffset\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#5c5f63\"/><stop offset=\".35\" stop-color=\"#d9dcdf\"/><stop offset=\".6\" stop-color=\"#9a9da1\"/><stop offset=\"1\" stop-color=\"#45484c\"/></linearGradient>\n<linearGradient id=\"sideRFOffset\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#e88a3a\"/><stop offset=\".5\" stop-color=\"#d06f22\"/><stop offset=\"1\" stop-color=\"#a9541a\"/></linearGradient>\n<radialGradient id=\"domeRFOffset\" cx=\"38%\" cy=\"30%\" r=\"75%\"><stop offset=\"0\" stop-color=\"#ffd4a3\"/><stop offset=\".45\" stop-color=\"#f29a4a\"/><stop offset=\"1\" stop-color=\"#b85d1d\"/></radialGradient>\n</defs><path d=\"M83.5 33.5 48.0 54.0 48.0 64.6 83.5 44.1Z\" fill=\"#b85f1d\"/><path d=\"M12.4 33.5 48.0 54.0 48.0 64.6 12.4 44.1Z\" fill=\"#d9772c\"/><path d=\"M48.0 13.0 83.5 33.5 48.0 54.0 12.4 33.5Z\" fill=\"#f2a056\"/><path d=\"M12.4 33.5 48.0 54.0 83.5 33.5\" fill=\"none\" stroke=\"#ffd2a0\" stroke-width=\".7\" stroke-linejoin=\"round\"/><path d=\"M28.4 33.5A19.5 11.3 0 0 0 67.5 33.5A19.5 19.5 0 0 0 28.4 33.5Z\" fill=\"url(#domeRFOffset)\"/><path d=\"M48.0 14.0L49.8 14.2L51.4 14.6L52.9 15.2L53.9 16.0L54.6 17.0L54.9 18.0L54.6 19.0L53.9 20.0L52.9 20.8L51.4 21.4L49.8 21.8L48.0 22.0L46.2 21.8L44.6 21.4L43.1 20.8L42.1 20.0L41.4 19.0L41.1 18.0L41.4 17.0L42.1 16.0L43.1 15.2L44.6 14.6L46.2 14.2L48.0 14.0\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M56.7 15.3L58.3 16.2L59.6 17.1L60.6 18.2L61.4 19.4L61.8 20.7L61.8 21.9L61.5 23.2L60.9 24.4L60.0 25.5L58.7 26.5L55.5 28.2L52.3 29.1L48.0 29.5L43.7 29.1L40.5 28.2L37.3 26.5L36.0 25.5L35.1 24.4L34.5 23.2L34.2 21.9L34.2 20.7L34.6 19.4L35.4 18.2L36.4 17.1L37.7 16.2L39.3 15.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M65.6 23.7L66.3 25.3L66.5 26.4L66.3 28.6L65.3 30.8L64.5 31.8L63.0 33.2L59.7 35.3L56.4 36.5L52.8 37.3L48.0 37.7L44.1 37.4L39.6 36.5L36.3 35.3L33.0 33.2L31.5 31.8L30.7 30.8L29.7 28.6L29.5 27.0L29.6 25.8L30.4 23.7\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M68.1 32.2L67.9 34.7L66.8 37.0L64.9 39.2L63.0 40.6L59.9 42.3L56.2 43.5L52.2 44.2L48.0 44.5L44.8 44.3L40.8 43.7L37.0 42.6L33.7 41.1L31.1 39.2L29.2 37.0L28.1 34.7L27.9 32.2\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M56.1 5.0L56.1 20.9A3.6 3.6 0 0 0 63.3 20.9L63.3 5.0Z\" fill=\"url(#toolRFOffset)\" stroke=\"#2e3033\" stroke-width=\".5\"/><path d=\"M56.2 20.9Q59.7 20.6 63.1 19.3\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M56.2 19.1Q59.7 18.7 63.1 17.4\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M56.2 17.2Q59.7 16.8 63.1 15.5\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M56.2 15.4Q59.7 15.0 63.1 13.7\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><ellipse cx=\"59.7\" cy=\"5.0\" rx=\"3.6\" ry=\"2.0\" fill=\"#c9ccd0\" stroke=\"#2e3033\" stroke-width=\".5\"/></svg>", "rlFWater": "<svg viewBox=\"0 0 96 64\"><defs>\n<linearGradient id=\"toolRW\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#5c5f63\"/><stop offset=\".35\" stop-color=\"#d9dcdf\"/><stop offset=\".6\" stop-color=\"#9a9da1\"/><stop offset=\"1\" stop-color=\"#45484c\"/></linearGradient>\n<linearGradient id=\"sideRW\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#e88a3a\"/><stop offset=\".5\" stop-color=\"#d06f22\"/><stop offset=\"1\" stop-color=\"#a9541a\"/></linearGradient>\n<radialGradient id=\"domeRW\" cx=\"38%\" cy=\"30%\" r=\"75%\"><stop offset=\"0\" stop-color=\"#ffd4a3\"/><stop offset=\".45\" stop-color=\"#f29a4a\"/><stop offset=\"1\" stop-color=\"#b85d1d\"/></radialGradient>\n</defs><path d=\"M83.5 33.5 48.0 54.0 48.0 64.6 83.5 44.1Z\" fill=\"#b85f1d\"/><path d=\"M12.4 33.5 48.0 54.0 48.0 64.6 12.4 44.1Z\" fill=\"#d9772c\"/><path d=\"M48.0 13.0 83.5 33.5 48.0 54.0 12.4 33.5Z\" fill=\"#f2a056\"/><path d=\"M12.4 33.5 48.0 54.0 83.5 33.5\" fill=\"none\" stroke=\"#ffd2a0\" stroke-width=\".7\" stroke-linejoin=\"round\"/><path d=\"M48.0 15.9L78.5 33.5L48.0 51.1L17.5 33.5L45.5 17.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M64.2 42.8L62.4 43.8L58.4 45.3L56.2 45.8L51.6 46.5L49.2 46.7L44.4 46.5L42.1 46.2L37.6 45.3L33.6 43.8L31.8 42.8L28.8 40.7L27.6 39.5L26.7 38.2L25.4 35.6L25.2 34.2L25.2 32.8L25.4 31.4L26.7 28.8L28.8 26.3L30.2 25.2L33.6 23.2L37.6 21.7L42.1 20.8L44.4 20.5L49.2 20.3L53.9 20.8L58.4 21.7L62.4 23.2L65.8 25.2L68.4 27.5L69.3 28.8L70.6 31.4L70.8 32.8L70.8 34.2L70.6 35.6L69.3 38.2L67.2 40.7L64.2 42.8\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M27.9 33.5A20.0 11.6 0 0 0 68.0 33.5L68.0 29.4A20.0 11.6 0 0 1 27.9 29.4Z\" fill=\"url(#sideRW)\"/><ellipse cx=\"48.0\" cy=\"29.4\" rx=\"20.0\" ry=\"11.6\" fill=\"#f6ae68\"/><path d=\"M27.9 29.4A20.0 11.6 0 0 0 68.0 29.4\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M59.9 36.3L58.6 36.9L55.6 38.1L50.6 39.0L45.4 39.0L40.4 38.1L37.4 36.9L36.1 36.3L34.9 35.5L33.0 33.8L32.3 32.9L31.4 30.9L31.2 29.9L31.4 27.9L31.8 26.9L33.0 25.0L34.9 23.3L37.4 21.9L40.4 20.7L43.6 20.0L47.1 19.7L52.4 20.0L55.6 20.7L58.6 21.9L61.1 23.3L63.0 25.0L63.7 25.9L64.6 27.9L64.8 28.9L64.6 30.9L63.7 32.9L62.1 34.7L59.9 36.3\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M33.9 29.4A14.0 8.1 0 0 0 62.0 29.4L62.0 25.3A14.0 8.1 0 0 1 33.9 25.3Z\" fill=\"url(#sideRW)\"/><ellipse cx=\"48.0\" cy=\"25.3\" rx=\"14.0\" ry=\"8.1\" fill=\"#f9bc7d\"/><path d=\"M33.9 25.3A14.0 8.1 0 0 0 62.0 25.3\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M55.6 29.7L52.9 30.9L49.7 31.5L46.3 31.5L43.1 30.9L40.4 29.7L38.4 28.1L37.3 26.3L37.3 24.3L37.9 23.1L39.6 21.4L41.2 20.5L43.1 19.7L45.2 19.3L48.6 19.1L50.8 19.3L52.9 19.7L54.8 20.5L56.4 21.4L57.6 22.5L58.7 24.3L58.8 25.6L58.4 26.9L57.1 28.7L55.6 29.7\" fill=\"none\" stroke=\"#1f8fff\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M39.9 25.3A8.0 4.6 0 0 0 56.0 25.3L56.0 21.2A8.0 4.6 0 0 1 39.9 21.2Z\" fill=\"url(#sideRW)\"/><ellipse cx=\"48.0\" cy=\"21.2\" rx=\"8.0\" ry=\"4.6\" fill=\"#fcca93\"/><path d=\"M39.9 21.2A8.0 4.6 0 0 0 56.0 21.2\" fill=\"none\" stroke=\"#ffe0bd\" stroke-width=\".6\"/><path d=\"M55.7 7.2L55.7 27.7A3.6 2.0 0 0 0 62.9 27.7L62.9 7.2Z\" fill=\"url(#toolRW)\" stroke=\"#2e3033\" stroke-width=\".5\"/><path d=\"M55.9 27.7Q59.3 27.2 62.8 25.2\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 24.9Q59.3 24.3 62.8 22.4\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 22.1Q59.3 21.5 62.8 19.5\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><path d=\"M55.9 19.3Q59.3 18.7 62.8 16.7\" fill=\"none\" stroke=\"#3a3c40\" stroke-width=\".6\" opacity=\".8\"/><ellipse cx=\"59.3\" cy=\"7.2\" rx=\"3.6\" ry=\"2.0\" fill=\"#c9ccd0\" stroke=\"#2e3033\" stroke-width=\".5\"/></svg>"};
const FIG = {
  profDepth() { // profil ou poche : départ D, coupe C, passes P
    const G = 4, f = FB(132, 96).poly('M10 8H26V28H40V78H74V92H10Z', FGC.mat);
    [38, 48, 58, 68].forEach(y => f.dash(43, y, 72));
    f.ln(26 + G, 8, 116, 8).ln(40 + G, 28, 116, 28).ln(74 + G, 78, 116, 78).dv(112, 8, 28).dv(112, 28, 78).tx(124, 23, 'D').tx(124, 58, 'C');
    f.ln(75, 48, 92, 48).ln(75, 58, 92, 58).dv(88, 48, 58).tx(99, 58, 'P');
    return f.svg();
  },
  vDepth(open) { // V-carve : fond plat à la profondeur max, ou pointe si C = 0
    const G = 4, xb = open ? 45 : 38, sl = (xb - 22) / 62, xl = y => 22 + (y - 8) * sl, xr = y => 68 - (y - 8) * sl;
    const f = FB(132, 96).poly(open ? 'M8 8H22L45 70L68 8H84V92H8Z' : 'M8 8H22L38 70H52L68 8H84V92H8Z', FGC.mat);
    [24, 36, 48, 60].forEach(y => f.dash(+(xl(y) + 2).toFixed(1), y, +(xr(y) - 2).toFixed(1)));
    f.ln(84 + G, 8, 116, 8).ln(84 + G, 24, 116, 24).ln((open ? 45 : 52) + G, 70, 116, 70).dv(112, 8, 24).dv(112, 24, 70).tx(124, 21, 'D').tx(124, 52, 'C');
    f.ln(+(xr(36) + G).toFixed(1), 36, 96, 36).ln(+(xr(48) + G).toFixed(1), 48, 96, 48).dv(92, 36, 48).tx(102, 47, 'P');
    return f.svg();
  },
  chamfer() { // 1.615 : chanfrein à la fraise en V : largeur W sur le dessus, dégagement G de la pointe sous le bas du chanfrein
    const G = 4, f = FB(132, 96).poly('M8 30H66L86 50V92H8Z', FGC.mat);
    f.raw('<g opacity=".55"><path d="M74 4H118V26H74Z" fill="' + FGC.tool + '" stroke="' + FGC.out + '" stroke-width="1.2"/><path d="M62 26H130L96 60Z" fill="' + FGC.tool + '" stroke="' + FGC.out + '" stroke-width="1.2"/></g>').path('M66 30L86 50');
    f.ln(66, 30 + G, 66, 76).ln(86, 50 + G, 86, 76).dh(72, 66, 86).tx(76, 89, 'W');
    f.ln(100, 60, 126, 60).ln(108, 50, 126, 50).dv(122, 50, 60).tx(122, 76, 'G');
    return f.svg();
  },
  drill(peck) { // perçage : départ D, longueur percée C (la pointe dépasse)
    const G = 4, f = FB(132, 96).poly('M8 8H50V70L58 78L66 70V8H96V92H8Z', FGC.mat).dash(51, 28, 65);
    f.raw('<path d="M55 0H61V10H55Z" fill="' + FGC.tool + '" stroke="' + FGC.out + '" stroke-width="1.2"/><path d="M52 10H64V56L58 62L52 56Z" fill="' + FGC.tool + '" stroke="' + FGC.out + '" stroke-width="1.2"/><path d="M52 18L64 14M52 28L64 24M52 38L64 34M52 48L64 44" stroke="#5c5850" stroke-width="1.2"/>');
    if (peck) f.path('M36 30V58').arrow(36, 60, Math.PI / 2).path('M26 58V32').arrow(26, 30, -Math.PI / 2);
    f.ln(96 + G, 8, 116, 8).ln(66 + G, 28, 116, 28).ln(66 + G, 70, 116, 70).dv(112, 8, 28).dv(112, 28, 70).tx(124, 23, 'D').tx(124, 54, 'C');
    return f.svg();
  },
  thread(out) { // filetage : départ D, longueur filetée C, pas P, diamètre nominal M
    const G = 4, T = 42, B = 90, p = 12, f = FB(132, 112); let d;
    if (!out) { // taraudage : filets dans la paroi du trou
      d = 'M8 22H46V' + T; for (let y = T; y < B; y += p) d += 'L50 ' + (y + p / 2) + 'L46 ' + (y + p); d += 'V98H86V' + B; for (let y = B; y > T; y -= p) d += 'L82 ' + (y - p / 2) + 'L86 ' + (y - p); d += 'V22H100V108H8Z';
      f.poly(d, FGC.mat).ln(46, 22 - G, 46, 6).ln(86, 22 - G, 86, 6).dh(10, 46, 86).tx(40, 15, 'M', 'end');
      f.ln(46 - G, T + p, 24, T + p).ln(46 - G, T + 2 * p, 24, T + 2 * p).dv(28, T + p, T + 2 * p).tx(17, T + 2 * p, 'P');
      f.ln(100 + G, 22, 120, 22).ln(86 + G, T, 120, T).ln(86 + G, B, 120, B);
    } else { // vis : filets sur le tenon
      d = 'M46 22H86V' + T; for (let y = T; y < B; y += p) d += 'L90 ' + (y + p / 2) + 'L86 ' + (y + p); d += 'V96H100V108H8V96H46V' + B; for (let y = B; y > T; y -= p) d += 'L42 ' + (y - p / 2) + 'L46 ' + (y - p); d += 'Z';
      f.poly(d, FGC.mat).ln(42, T + p / 2 - G, 42, 6).ln(90, T + p / 2 - G, 90, 6).dh(10, 42, 90).tx(36, 15, 'M', 'end');
      f.ln(42 - G, T + p / 2, 24, T + p / 2).ln(42 - G, T + 1.5 * p, 24, T + 1.5 * p).dv(28, T + p / 2, T + 1.5 * p).tx(17, T + 1.5 * p + 1, 'P');
      f.ln(86 + G, 22, 120, 22).ln(90 + G, T, 120, T).ln(90 + G, B, 120, B);
    }
    return f.dv(116, 22, T).dv(116, T, B).tx(127, 37, 'D').tx(127, 71, 'C').svg();
  },
  stock() { // brut en perspective : X, Y, Z
    const f = FB(100, 84).poly('M18 24L50 12L90 24L58 36Z', '#d98a4e').poly('M18 24L58 36V56L18 44Z', FGC.mat).poly('M58 36L90 24V44L58 56Z', '#a5551f');
    const side = (ax, ay, bx, by, lab) => { const L = Math.hypot(bx - ax, by - ay), nx = (by - ay) / L, ny = -(bx - ax) / L, o = 7, r = v => +v.toFixed(1);
      f.ln(r(ax + nx * 3), r(ay + ny * 3), r(ax + nx * 11), r(ay + ny * 11)).ln(r(bx + nx * 3), r(by + ny * 3), r(bx + nx * 11), r(by + ny * 11)).dd(ax + nx * o, ay + ny * o, bx + nx * o, by + ny * o).tx(r((ax + bx) / 2 + nx * 17), r((ay + by) / 2 + ny * 17 + 5), lab); };
    side(58, 56, 18, 44, 'Y'); side(90, 44, 58, 56, 'X');
    return f.ln(14, 24, 4, 24).ln(14, 44, 4, 44).dv(8, 24, 44).tx(8, 17, 'Z').svg();
  },
  zzero() { // zéro Z : dessus du brut ou table
    const top = (S.stock.originZ || 'top') !== 'bottom', y = top ? 16 : 40, f = FB(96, 62).poly('M18 16H80V40H18Z', FGC.mat).poly('M4 40H92V47H4Z', FGC.tool);
    return f.path('M8 ' + y + 'H90').dot(18, y, 3.5).tx(4, top ? 11 : 60, 'Z0', 'start').svg();
  },
  flip() { // retournement pour la face 2
    const y = (S.stock.flip || 'x') === 'y', f = FB(96, 64).poly('M18 12H78V52H18Z', FGC.mat);
    if (y) f.raw('<path d="M48 4V60" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3"/>').path('M32 32c0-12 32-12 32 0').arrow(64, 33, Math.PI / 2);
    else f.raw('<path d="M8 32H88" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3"/>').path('M40 18c-14 0-14 28 0 28').arrow(41, 46, 0);
    return f.svg();
  },
  allow() { const G = 4; return FB(96, 78).poly('M6 28H40V74H6Z', FGC.mat).tool(52, 30, 16, 44).ln(40, 28 - G, 40, 10).ln(52, 30 - G, 52, 10).dh(14, 40, 52).tx(46, 10, 'a').svg(); },
  dir(F) {
    const climb = F.dir !== 'conv', side = F.side || 'out', ccw = side === 'in' ? !climb : climb, f = FB(96, 72);
    if (side === 'in') f.poly('M8 6H88V66H8Z', FGC.mat).raw('<path d="M24 20H72V52H24Z" fill="' + FGC.halo + '" stroke="' + FGC.out + '" stroke-width="1.2"/>').path('M30 26H66V46H30Z');
    else if (side === 'on') f.poly('M20 16H76V56H20Z', FGC.mat).path('M20 16H76V56H20Z');
    else f.poly('M24 20H72V52H24Z', FGC.mat).path('M14 18a8 8 0 0 1 8-8h52a8 8 0 0 1 8 8v36a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8z');
    const y = side === 'in' ? 26 : side === 'on' ? 16 : 10; f.arrow(48, y, ccw ? Math.PI : 0).dot(side === 'in' ? 30 : side === 'on' ? 20 : 17, side === 'out' ? 13 : y);
    return f.svg();
  },
  entry(F) {
    const e = F.entry || 'plunge', f = FB(96, 64);
    if (e === 'arc' || e === 'arcramp') return f.poly('M4 46H92V60H4Z', FGC.mat).path('M14 12a28 28 0 0 0 28 28h40', e === 'arcramp').arrow(84, 40, 0).dot(14, 12).svg();
    f.poly('M4 30H92V60H4Z', FGC.mat).tool(9, 6, 10, 22);
    const d = { plunge: 'M14 30V50H80', rampzz: 'M14 30L62 42L16 50H80', ramp: 'M14 30L50 50H80', helix: 'M14 30l8 3.5-8 3.5 8 3.5-8 3.5 8 3.5-8 2.5H80' }[e] || 'M14 30V50H80';
    return f.path(d).arrow(83, 50, 0).svg();
  },
  tabs() { return FB(96, 64).poly('M4 6H92V60H4Z', FGC.mat).raw('<path d="M12 14H84V52H12Z" fill="' + FGC.halo + '" stroke="' + FGC.out + '" stroke-width="1.2"/>').poly('M18 20H78V46H18Z', FGC.mat).poly('M42 13H54V21H42Z', '#e0a070').svg(); },
  ptype(k) {
    const f = FB(96, 64);
    if (k === 'rotary') { f.poly('M22 20H74A7 12 0 0 1 74 44H22A7 12 0 0 1 22 20Z', FGC.mat).raw('<ellipse cx="22" cy="32" rx="7" ry="12" fill="#e0a070" stroke="' + FGC.out + '" stroke-width="1.2"/>').path('M84 18A10 14 0 1 1 84 46').arrow(84, 46, Math.PI * 0.95).raw('<path d="M8 32H90" stroke="' + FGC.out + '" stroke-width="1" stroke-dasharray="4 3"/>'); return f.svg(); }
    f.poly('M10 34H86V50H10Z', FGC.mat);
    if (k === 'double') f.path('M24 26A24 16 0 0 1 72 26').arrow(72, 27, Math.PI * 0.42).poly('M10 34H86V38H10Z', '#e0a070');
    else f.tool(43, 8, 10, 20);
    return f.svg();
  },
  rz0() { // zéro Z rotatif : surface ou axe du cylindre (vue de côté)
    const ax = ((S.stock.rotary || {}).z0 || 'surface') === 'axis', f = FB(96, 64).poly('M18 14H78A6 18 0 0 1 78 50H18A6 18 0 0 1 18 14Z', FGC.mat).raw('<ellipse cx="18" cy="32" rx="6" ry="18" fill="#e0a070" stroke="' + FGC.out + '" stroke-width="1.2"/>');
    if (!ax) f.raw('<path d="M6 32H90" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3"/>');
    const y = ax ? 32 : 14; return f.path('M8 ' + y + 'H90').dot(48, y, 3.5).tx(ax ? 70 : 60, ax ? 27 : 9, 'Z0').svg();
  },
  rax() { // axe de rotation : le long de X ou de Y
    const y = ((S.stock.rotary || {}).axis || 'x') === 'y', f = FB(96, 64);
    if (y) { f.poly('M33 18V52A15 6 0 0 0 63 52V18Z', FGC.mat).raw('<ellipse cx="48" cy="18" rx="15" ry="6" fill="#e0a070" stroke="' + FGC.out + '" stroke-width="1.2"/>').raw('<path d="M48 8V62" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3"/>').dv(76, 14, 56).tx(86, 40, 'Y'); f.path('M30 30A18 6 0 0 0 66 30').arrow(66, 30, -Math.PI / 2.4); }
    else { f.poly('M18 24H74A6 12 0 0 1 74 48H18A6 12 0 0 1 18 24Z', FGC.mat).raw('<ellipse cx="18" cy="36" rx="6" ry="12" fill="#e0a070" stroke="' + FGC.out + '" stroke-width="1.2"/>').raw('<path d="M6 36H90" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3"/>').dh(12, 14, 80).tx(48, 9, 'X'); f.path('M84 26A7 12 0 1 1 84 48').arrow(84, 48, Math.PI * 0.95); }
    return f.svg();
  },
  oxy() { // origine XY sur la feuille déroulée
    const o = (typeof originKey === 'function' ? originKey(S.stock) : S.stock.originXY) || 'bl', vy = ((S.stock.rotary || {}).axis || 'x') === 'y', x0 = vy ? 28 : 16, x1 = vy ? 68 : 80, y0 = vy ? 6 : 12, y1 = vy ? 58 : 52, X = { l: x0, c: (x0 + x1) / 2, r: x1 }[o[1]], Y = { t: y0, m: (y0 + y1) / 2, b: y1 }[o[0]], f = FB(96, 64).poly('M' + x0 + ' ' + y0 + 'H' + x1 + 'V' + y1 + 'H' + x0 + 'Z', FGC.mat); // feuille déroulée : le pointillé est le dessus du cylindre
    f.raw(vy ? '<path d="M48 ' + y0 + 'V' + y1 + '" stroke="#fff" stroke-width="1.2" stroke-dasharray="3 3"/>' : '<path d="M16 32H80" stroke="#fff" stroke-width="1.2" stroke-dasharray="3 3"/>').path('M' + X + ' ' + Y + 'h14').arrow(X + 15, Y, 0).path('M' + X + ' ' + Y + 'v-14').arrow(X, Y - 15, -Math.PI / 2).dot(X, Y, 4);
    return f.svg();
  },
  cyl() {
    const G = 4, f = FB(132, 96).poly('M20 30H96A10 18 0 0 1 96 66H20A10 18 0 0 1 20 30Z', FGC.mat).raw('<ellipse cx="20" cy="48" rx="10" ry="18" fill="#e0a070" stroke="' + FGC.out + '" stroke-width="1.2"/>');
    f.ln(10, 30 - G, 10, 12).ln(106, 30 - G, 106, 12).dh(16, 10, 106).tx(58, 12, 'L').ln(106 + G, 30, 124, 30).ln(106 + G, 66, 124, 66).dv(120, 30, 66).tx(112, 84, 'D', 'end');
    return f.svg();
  },
  // usinage de relief : coupes (ébauche en escalier, finition lisse, niveaux Z, balayage 3D) et vues de dessus (balayage, décalage)
  rlBound(k) { // limite d'usinage du relief : bloc orange en perspective, oiseau en relief, trait bleu selon le choix
    const wingL = 'M60 33C50 24 34 17 10 20L16 26L11 30L20 32L15 37L25 38L22 43L35 41L44 46L56 42Z', wingR = 'M60 33C70 24 86 17 110 20L104 26L109 30L100 32L105 37L95 38L98 43L85 41L76 46L64 42Z', body = 'M54 33C54 27 66 27 66 33L66 50L72 63L60 58L48 63L54 50Z', head = 'M56 27a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0', bird = wingL + wingR + body + head;
    const hw = 86, cx = hw + 5, cy = 5 + hw / 2, T = 15, BL = '#1f8fff', A = [cx, cy - hw / 2], B = [cx + hw, cy], C = [cx, cy + hw / 2], D = [cx - hw, cy], pt = a => a.map(x => +x.toFixed(1)).join(' ');
    const sc = 1.1, g = (inner, dy) => '<g transform="matrix(' + sc + ' 0 0 ' + sc / 2 + ' ' + (cx - 60 * sc).toFixed(1) + ' ' + (cy - 20.5 * sc + dy).toFixed(1) + ')">' + inner + '</g>'; // dessin à plat sur le dessus du brut (vu en biais)
    let b = '<defs><linearGradient id="rlbTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7b36a"/><stop offset="1" stop-color="#ee9a4c"/></linearGradient><linearGradient id="rlbBird" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe6c8"/><stop offset="1" stop-color="#fbc589"/></linearGradient></defs>';
    b += '<path d="M' + pt(B) + 'L' + pt(C) + 'L' + pt([C[0], C[1] + T]) + 'L' + pt([B[0], B[1] + T]) + 'Z" fill="#b85f1d"/>';
    b += '<path d="M' + pt(D) + 'L' + pt(C) + 'L' + pt([C[0], C[1] + T]) + 'L' + pt([D[0], D[1] + T]) + 'Z" fill="#d9772c"/>';
    b += '<path d="M' + pt(A) + 'L' + pt(B) + 'L' + pt(C) + 'L' + pt(D) + 'Z" fill="url(#rlbTop)"/><path d="M' + pt(D) + 'L' + pt(C) + 'L' + pt(B) + '" fill="none" stroke="#ffd2a0" stroke-width=".9" stroke-linejoin="round"/>';
    // contour du modèle : trait bleu fin à quelques millimètres autour de l'oiseau ; sélection : une boucle libre autour
    if (k === 'model') b += g('<path d="' + bird + '" fill="none" stroke="' + BL + '" stroke-width="12" stroke-linejoin="round"/><path d="' + bird + '" fill="none" stroke="#f2a85f" stroke-width="7" stroke-linejoin="round"/>', 0);
    if (k === 'sel') b += g('<path d="M2 36C0 12 34 2 60 6C90 2 122 12 118 36C116 62 88 76 60 76C30 76 4 62 2 36Z" fill="none" stroke="' + BL + '" stroke-width="4" stroke-linejoin="round"/>', 0);
    // oiseau en relief : flancs plus sombres puis dessus clair
    for (let i = 0; i < 4; i++) b += g('<path d="' + bird + '" fill="' + (i ? '#c0601e' : '#9c4c18') + '"/>', -i);
    b += g('<path d="' + bird + '" fill="url(#rlbBird)" stroke="#d9772c" stroke-width=".8" stroke-linejoin="round"/><path d="M60 32V56M57 35C48 28 34 23 16 23M63 35C72 28 86 23 104 23M56 39C47 35 36 33 22 33M64 39C73 35 84 33 98 33" fill="none" stroke="#e48c3e" stroke-width="1.8" stroke-linecap="round"/>', -4);
    if (k === 'stock') b += '<path d="M' + pt(A) + 'L' + pt(B) + 'L' + pt(C) + 'L' + pt(D) + 'Z" fill="none" stroke="' + BL + '" stroke-width="3" stroke-linejoin="round"/>';
    return '<svg viewBox="0 0 ' + (2 * hw + 10) + ' ' + (hw + T + 10) + '" aria-hidden="true">' + b + '</svg>';
  },
  // usinage de relief : icônes en perspective (bloc orange, outil gris, trajets bleus) — générées par relprop/gen5.py
  relf(k) { return RLICO[k] || ''; },
  strat(k) {
    const f = FB(96, 64).poly('M6 6H90V58H6Z', FGC.mat), A = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]), D = P => 'M' + P.map(q => q.join(' ')).join('L');
    const SP = [[44, 32], [54, 32], [54, 40], [34, 40], [34, 24], [64, 24], [64, 48], [24, 48], [24, 16], [74, 16], [74, 50]];
    if (k === 'adaptive') { const P = []; for (let i = 0; i <= 6 * 24; i++) { const t = -Math.PI / 2 + i / 24 * 2 * Math.PI, u = i / 24; P.push([+(19 + 10 * u + 8 * Math.sin(t)).toFixed(1), +(32 - 19 * Math.cos(t)).toFixed(1)]); }
      const n = P.length; f.path(D(P)).arrow(P[n - 1][0], P[n - 1][1], A(P[n - 2], P[n - 1])).dot(P[0][0], P[0][1], 4); return f.svg(); } // 1.591 : ébauche adaptative : boucles qui avancent, la fraise ne prend qu'une fine tranche
    if (k === 'rings' || k === 'ringsIn') { const P = k === 'rings' ? SP : SP.slice().reverse(), n = P.length; f.path(D(P)).arrow(P[n - 1][0], P[n - 1][1], A(P[n - 2], P[n - 1])).dot(P[0][0], P[0][1], 4); }
    else { const x0 = k === 'raster' ? 20 : 14, x1 = k === 'raster' ? 76 : 82, y0 = k === 'raster' ? 19 : 14, ny = k === 'raster' ? 5 : 6, dy = k === 'raster' ? 6.5 : 7.2; let d = 'M' + x0 + ' ' + y0; for (let i = 0; i < ny; i++) { const y = +(y0 + i * dy).toFixed(1); d += (i ? 'L' + (i % 2 ? x1 : x0) + ' ' + y : '') + 'L' + (i % 2 ? x0 : x1) + ' ' + y; }
      if (k === 'raster') f.path('M12 12H84V52H12Z', true); f.path(d).dot(x0, y0, 4); }
    return f.svg();
  },
};
/* Illustrations des outils de la bibliothèque : outil gris à plat (ombre légère), cotes bleues = champs de la fiche outil */
const TOOLFIG = (() => {
  const C = { l: '#BAC1C9', m: '#AFB6BF', d: '#98A1AC', b: '#2E6AD1' };
  const n = v => +v.toFixed(1);
  const head = (x, y, dx, dy) => { const s = 8, w = 3.6, k = Math.hypot(dx, dy); dx /= k; dy /= k; const bx = x - dx * s, by = y - dy * s;
    return '<path d="M' + n(x) + ' ' + n(y) + 'L' + n(bx - dy * w) + ' ' + n(by + dx * w) + 'L' + n(bx + dy * w) + ' ' + n(by - dx * w) + 'Z" fill="' + C.b + '"/>'; };
  const ln = (x1, y1, x2, y2) => '<path d="M' + n(x1) + ' ' + n(y1) + 'L' + n(x2) + ' ' + n(y2) + '" stroke="' + C.b + '" stroke-width="1.6" fill="none"/>';
  const ex = (x1, y1, x2, y2) => '<path d="M' + n(x1) + ' ' + n(y1) + 'L' + n(x2) + ' ' + n(y2) + '" stroke="' + C.b + '" stroke-width="1" opacity=".8" fill="none"/>';
  const tx = (x, y, t, a = 'middle') => '<text x="' + n(x) + '" y="' + n(y) + '" fill="' + C.b + '" font-size="17" font-weight="600" font-style="' + (t === 'α' ? 'normal' : 'italic') + '" text-anchor="' + a + '" dominant-baseline="central" font-family="system-ui,Segoe UI,Arial,sans-serif">' + t + '</text>';
  const dimH = (y, x1, x2, t, below = true) => ln(x1, y, x2, y) + head(x1, y, -1, 0) + head(x2, y, 1, 0) + tx((x1 + x2) / 2, below ? y + 14 : y - 13, t);
  const dimV = (x, y1, y2, t, right = true) => ln(x, y1, x, y2) + head(x, y1, 0, -1) + head(x, y2, 0, 1) + tx(right ? x + 8 : x - 8, (y1 + y2) / 2, t, right ? 'start' : 'end');
  /* petite cote horizontale, flèches à l'extérieur pointant vers les lignes d'attache */
  const dimHo = (y, x1, x2, t) => ln(x1 - 18, y, x1, y) + head(x1, y, 1, 0) + ln(x2, y, x2 + 18, y) + head(x2, y, -1, 0) + tx(x2 + 24, y, t, 'start');
  const P = (cx, cy, r, a) => [cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)];
  /* cote d'angle : arc de a1 à a2 (degrés, sens croissant), flèches tangentes à l'arc, lignes d'attache depuis r0 */
  const dimA = (cx, cy, r, a1, a2, r0, lab) => {
    const [x1, y1] = P(cx, cy, r, a1), [x2, y2] = P(cx, cy, r, a2), t = a => [-Math.sin(a * Math.PI / 180), Math.cos(a * Math.PI / 180)];
    const [e1x, e1y] = P(cx, cy, r0, a1), [f1x, f1y] = P(cx, cy, r + 6, a1), [e2x, e2y] = P(cx, cy, r0, a2), [f2x, f2y] = P(cx, cy, r + 6, a2);
    const t1 = t(a1), t2 = t(a2);
    return ex(e1x, e1y, f1x, f1y) + ex(e2x, e2y, f2x, f2y) +
      '<path d="M' + n(x1) + ' ' + n(y1) + 'A' + r + ' ' + r + ' 0 0 1 ' + n(x2) + ' ' + n(y2) + '" stroke="' + C.b + '" stroke-width="1.6" fill="none"/>' +
      head(x1, y1, -t1[0], -t1[1]) + head(x2, y2, t2[0], t2[1]) + tx(lab[0], lab[1], 'α', lab[2] || 'middle');
  };
  const body = (d, f = C.l) => '<path d="' + d + '" fill="' + f + '"/>';
  /* goujures : bandes obliques découpées dans la forme */
  const flutes = (id, d, x1, x2, y1, y2, pitch, slope, w) => { const rise = (x2 - x1) * slope; let s = '';
    for (let y = y1 - rise; y < y2 + pitch; y += pitch) s += '<path d="M' + x1 + ' ' + n(y) + 'L' + x2 + ' ' + n(y - rise) + 'V' + n(y - rise + w) + 'L' + x1 + ' ' + n(y + w) + 'Z" fill="' + C.d + '"/>';
    return '<clipPath id="' + id + '"><path d="' + d + '"/></clipPath><g clip-path="url(#' + id + ')">' + s + '</g>'; };
  const shade = (x, y, w, h) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + C.m + '"/>';
  const svg = b => '<svg viewBox="0 -24 200 286" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + b + '</svg>';

  const F = {
    flat(p) { const d = 'M76 20H124V215H76Z';
      return svg(body(d) + shade(106, 20, 18, 195) + flutes(p, 'M76 112H124V215H76Z', 76, 124, 112, 215, 30, .9, 13) +
        ex(76, 218, 76, 246) + ex(124, 218, 124, 246) + dimH(240, 76, 124, 'D')); },
    ball(p) { const d = 'M76 20H124V191A24 24 0 0 1 76 191Z';
      return svg(body(d) + shade(106, 20, 18, 172) + flutes(p, 'M76 112H124V191A24 24 0 0 1 76 191Z', 76, 124, 112, 220, 30, .9, 13) +
        ex(76, 194, 76, 246) + ex(124, 194, 124, 246) + dimH(240, 76, 124, 'D')); },
    drill(p) { const d = 'M80 20H120V195L100 207L80 195Z';
      return svg(body(d) + flutes(p, d, 80, 120, 30, 210, 46, .8, 16) +
        ex(80, 198, 80, 246) + ex(120, 198, 120, 246) + dimH(240, 80, 120, 'D') +
        dimA(100, 207, 40, 211, 329, 4, [52, 176, 'end'])); },
    v() { const d = 'M82 20H118V120H148V130L100 178L52 130V120H82Z';
      return svg(body(d) + shade(106, 20, 12, 100) + body('M118 120H148V130L118 160Z', C.m) +
        ex(52, 132, 52, 218) + ex(148, 132, 148, 218) + dimH(212, 52, 148, 'D') +
        dimA(100, 178, 40, 225, 315, 4, [100, 152])); },
    engrave() { const d = 'M80 20H120V135L104 163H96L80 135Z';
      return svg(body(d) + shade(108, 20, 12, 115) + body('M108 135H120L104 163H101Z', C.m) +
        ex(80, 18, 80, 4) + ex(120, 18, 120, 4) + dimH(10, 80, 120, 'D', false) +
        '<path d="M96 163L100 170L104 163" stroke="' + C.b + '" stroke-width="1" stroke-dasharray="3 2" opacity=".8" fill="none"/>' +
        dimA(100, 170, 30, 240, 300, 30, [76, 146, 'end']) +
        ex(96, 166, 96, 212) + ex(104, 166, 104, 212) + dimHo(205, 96, 104, 'd')); },
    taper(p) { const cone = 'M82 120H118L105 222A5 5 0 0 1 95 222Z';
      return svg(body('M82 20H118V120H82Z') + shade(106, 20, 12, 100) + body(cone, C.l) + flutes(p, cone, 80, 120, 124, 235, 17, .8, 7) +
        ex(82, 18, 82, 4) + ex(118, 18, 118, 4) + dimH(10, 82, 118, 'D', false) +
        ex(120, 120, 160, 120) + ex(102, 227, 160, 227) + dimV(152, 120, 227, 'L') +
        '<path d="M103.5 225.5L122 244" stroke="' + C.b + '" stroke-width="1.6" fill="none"/>' + head(103.5, 225.5, -1, -1) + tx(125, 249, 'R', 'start')); },
    thread() { const L = 'M70 20H100V206.2H85L50 186V182L85 161.8V75L70 62Z', R = 'M100 20H130V62L115 75V161.8L150 182V186L115 206.2H100Z';
      return svg(body(L) + body(R, C.l) + shade(115, 20, 15, 42) + body('M115 161.8L150 182V186L115 206.2Z', C.m) +
        dimA(46.5, 184, 34, 150, 210, 4, [17, 152]) +
        ex(117, 75, 184, 75) + ex(117, 206.2, 184, 206.2) + dimV(176, 75, 206.2, 'L') +
        ex(50, 189, 50, 246) + ex(150, 189, 150, 246) + dimH(240, 50, 150, 'D')); },
  };
  return (type, id = 'tf') => (F[type] || F.flat)(id + type);
})();
const ILL = {
  cyl() { return FIG.cyl(); },
  rz0() { return FIG.rz0(); },
  rax() { return FIG.rax(); },
  oxy() { return (S.stock.rotary || {}).on ? FIG.oxy() : ''; },
  curtool() { const f = CURFIG[S.ui.tool]; return f ? f() : ''; },
  depth(F) {
    if (F.type === 'profile' || F.type === 'pocket') return FIG.profDepth();
    if (F.type === 'vcarve') return FIG.vDepth(!(+F.depth > 0));
    if (F.type === 'vcarve-old') {
      const st = +F.vstart > 0;
      return SVG64('<path class="st" d="M3 10h11l11 23h13l11-23h12v30H3z"/><path class="dl" d="M17.3 17h28.4M46 17h12"/>' + DIM(8, 10, 8, 17) + DIM(55, 17, 55, 33) + '<text class="tx" x="1" y="16">D</text><text class="tx" x="58" y="28">C</text>' + '<path class="tl" d="M26.5 0h10v4l-5 17-5-17z"/>');
    }
    if (F.type === 'thread') return FIG.thread(F.thSide === 'out');
    if (F.type === 'thread-old') return SVG64('<path class="st" d="M3 12h22v24h14V12h22v28H3z"/><path class="ac" d="M27 34l10-3M27 29l10-3M27 24l10-3M27 19l10-3"/><path class="tl" d="M29 0h6v14h-6z"/><path class="tl" d="M27 14h10l-5 4z"/>' + DIM(57, 12, 57, 36));
    if (F.type === 'drill') return FIG.drill(+F.peck > 0);
    return SVG64('<path class="st" d="M3 10h11v7h7v16h22V17h7v-7h11v30H3z"/><path class="dl" d="M14 10h36M50 17h8"/><path class="tl" d="M27 0h10v33H27z"/>' + FLUTE(27, 37, 18, 33) + '<path class="ad" d="M21 22h22M21 27.5h22"/>' + DIM(8, 10, 8, 17) + DIM(55, 17, 55, 33) + '<text class="tx" x="1" y="16">D</text><text class="tx" x="58" y="28">C</text>');
  },
  allow() { return FIG.allow(); },
  strat(F) {
    const climb = F.dir !== 'conv';
    if (F.strategy === 'raster') { let d = 'M10 9'; for (let k = 0; k < 6; k++) { const y = 9 + k * 5.2; d += (k ? 'L' + (k % 2 ? 54 : 10) + ' ' + y.toFixed(1) : '') + 'L' + (k % 2 ? 10 : 54) + ' ' + y.toFixed(1); } return SVG64('<rect class="sh" x="5" y="4" width="54" height="36"/><path class="ac" d="' + d + '"/>' + ARW(32, 9, climb ? 0 : Math.PI) + '<circle class="tc" cx="54" cy="9" r="4"/>'); }
    return SVG64('<rect class="sh" x="5" y="4" width="54" height="36"/><rect class="ac" x="9.5" y="8.5" width="45" height="27" rx="1.5"/><rect class="ac" x="16" y="15" width="32" height="14"/><path class="ac" d="M22.5 21.5h19"/>' + ARW(32, 8.5, climb ? 0 : Math.PI) + '<circle class="tc" cx="9.5" cy="8.5" r="4"/>');
  },
  chamfer(F) { return FIG.chamfer(); },
  order() { return ''; },
  dir(F) { return F.type === 'chamfer' ? FIG.dir({ ...F, side: F.chSide === 'in' ? 'in' : 'out' }) : F.type === 'profile' ? FIG.dir(F) : F.type === 'pocket' ? FIG.dir({ ...F, side: 'in' }) : ''; },
  entry(F) { return FIG.entry(F); },
  tabs() { return FIG.tabs(); },
  stock() { return FIG.stock(); },
  zzero() { return FIG.zzero(); },
  flip() { return FIG.flip(); },
  tool() {
    const t0 = libTool(libSel); if (!t0 || $('#lib').hidden) return '';
    return TOOLFIG(t0.type === 'engball' ? 'taper' : t0.type);
  },
};
function sfigInit() { document.querySelectorAll('[data-sfig]').forEach(el => { if (!el.firstChild) el.innerHTML = el.dataset.sfig.startsWith('rl') ? FIG.relf(el.dataset.sfig) : FIG.strat(el.dataset.sfig); }); }
function illRefresh() { sfigInit();
  const F = S.form || newForm();
  document.querySelectorAll('[data-ill]').forEach(el => { const f = ILL[el.dataset.ill]; if (!f) return; const h = f(F) || ''; if (el._h !== h) { el.innerHTML = h; el._h = h; } el.style.display = h ? '' : 'none'; if (el.parentElement.classList.contains('figrow')) el.parentElement.classList.toggle('nofig', !h); });
}
function icoInit() {
  document.querySelectorAll('[data-pane="dessin"] .row button[data-act]').forEach(b => { const ic = BICO[b.dataset.act]; if (ic && !b.querySelector('svg')) b.insertAdjacentHTML('afterbegin', ic.replace('<svg', '<svg class="bico"')); });
  document.querySelectorAll('.seg[data-f="type"] button, .seg[data-f="side"] button').forEach(b => { const k = (b.parentElement.dataset.f === 'type' ? 'type_' : 'side_') + b.value; if (ICO[k] && !b.querySelector('svg')) { b.insertAdjacentHTML('afterbegin', ICO[k]); b.parentElement.classList.add('ico'); } });
}


// ---------- panneau Dessin : grille d'icônes + zone de contexte ----------
const DI = {
  arrPath: SVG24('<path class="bo bd" d="M2.5 19c4-11 15-11 19-3"/><rect class="bo" x="3" y="12.5" width="4" height="4" transform="rotate(-55 5 14.5)"/><rect class="bo" x="10" y="6.5" width="4" height="4"/><rect class="bo" x="16.5" y="9" width="4" height="4" transform="rotate(35 18.5 11)"/>'),
  neExplode: SVG24('<path class="bo" d="M2.5 19.5l3.5-7M9.5 9h5M18 12.5l3.5 7"/><path class="bo bd" d="M7 13.5l2-2M15 11.5l2 2"/>'),
  img: SVG24('<rect class="bo" x="2.5" y="4.5" width="19" height="15" rx="1.5"/><circle class="bo bd" cx="16.5" cy="9" r="2"/><path class="bo" d="M3 18l5.5-6.5 3.5 4 2.5-2.5L21 18"/>'),
  img0: SVG24('<rect class="bo" x="3" y="5" width="18" height="14" rx="1.5"/><circle class="bo" cx="8.5" cy="10" r="1.6"/><path class="bo" d="M3.5 17l5-5 4 4 3-3 5 5"/>'),
  align: SVG24('<path class="bo" d="M4 3v18"/><rect class="bo" x="7" y="6" width="12" height="4"/><rect class="bo" x="7" y="14" width="7" height="4"/>'),
  array: SVG24('<rect class="bo" x="3" y="3" width="5" height="5"/><rect class="bo" x="10" y="3" width="5" height="5"/><rect class="bo" x="17" y="3" width="4" height="5"/><rect class="bo" x="3" y="10" width="5" height="5"/><rect class="bo" x="10" y="10" width="5" height="5"/><rect class="bo" x="3" y="17" width="5" height="4"/>'),
  nest: SVG24('<rect class="bo bd" x="2.5" y="2.5" width="19" height="19" rx="1"/><path class="bo" d="M5 5h6v5H5zM13 5l6 0-3 6zM5 13h4v6H5zM12 14a3 3 0 1 0 6 0 3 3 0 1 0-6 0"/>'),
  center: SVG24('<rect class="bo bd" x="2.5" y="4.5" width="19" height="15" rx="1"/><rect class="bo" x="8" y="9" width="8" height="6"/><path class="bo" d="M12 2v4M12 18v4"/>'),
  mirH: SVG24('<path class="bo bd" d="M12 2v20"/><path class="bo" d="M9 6L3 18h6zM15 6l6 12h-6z"/>'),
  mirV: SVG24('<path class="bo bd" d="M2 12h20"/><path class="bo" d="M6 9L18 3v6zM6 15l12 6v-6z"/>'),
  guides: SVG24('<path class="bo bd" d="M8 2v20M2 15h20"/><path class="bo" d="M14 5h6M17 2v6"/>'),
  dlibOpen: SVG24('<path class="bo" d="M5 4v16M9 4v16M13 4v16"/><path class="bo bd" d="M16.5 4.5l3.5 15"/>'),
  fb: SVG24('<path class="bo" d="M2 8l20-2v12L2 16z"/><path class="bo" d="M7 7.5v9M11 7.1v9.8M14.5 6.8v10.4M17.5 6.5v11"/>'),
  box: SVG24('<path class="bo" d="M3 8l9-4 9 4v9l-9 4-9-4z"/><path class="bo" d="M3 8l9 4 9-4M12 12v9"/><path class="bo bd" d="M6 10.5v2.5M9 12v2.5M15 12v2.5M18 10.5v2.5"/>'),
  gr: SVG24('<ellipse class="bo" cx="6" cy="12" rx="3" ry="8"/><path class="bo" d="M6 4h12M6 20h12M18 4a3 8 0 0 1 0 16"/><path class="bo bd" d="M9 7.5h4M9.5 12h7M9 16.5h4"/>'),
  ip: SVG24('<path class="bo" d="M3 10h5v4h8v-4h5"/><path class="bo bd" d="M8.5 4.5h7v5h-7z"/>'),
  il: SVG24('<path class="bo" d="M3 7h6l3 5 3-5h6"/><path class="bo bd" d="M3 17h6l3-5 3 5h6"/>'),
};
DI.mirror = DI.mirH;
DI.traceOutline = SVG24('<path class="bo" d="M6.5 16.5l3.4-5.2 2.4 2.8 2-2.6 3.2 5"/><path class="bo" stroke-dasharray="2.6 2" d="M3.5 7.5a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3z"/>');
const DGRID = [ // [titre, zone de la grille, colonnes, icônes]
  ['Sélection', 'sel', 2, [['t', 'select'], ['t', 'nodes']]],
  ['Bibliothèque', 'lib', 1, [['a', 'dlibOpen', 'Bibliothèque de dessins et d’images', 0]]],
  ['Mesurer', 'mes', 3, [['t', 'measure'], ['t', 'dim'], ['s', 'guides', 'Repères']]],
  ['Créer', 'cre', 4, [['t', 'poly'], ['t', 'rect'], ['t', 'circle'], ['t', 'arc'], ['t', 'ellipse'], ['t', 'polygon'], ['t', 'slot'], ['t', 'text'], ['s', 'offset', 'Contour décalé'], ['s', 'img', 'Importer (image / vectoriel)'], ['a', 'traceOutline', 'Contour : vectoriser l’image sélectionnée ou créer le contour du relief sélectionné', 0]]],
  ['Modifier', 'mod', 3, [['t', 'chamfer'], ['t', 'fillet'], ['t', 'dogbone'], ['t', 'trim'], ['t', 'cut'], ['t', 'extend'], ['s', 'join', 'Joindre et relier des vecteurs'], ['s', 'fit', 'Lisser (adapter des courbes)'], ['a', 'neExplode', 'Scinder : couper le profil à chaque nœud', 1]]],
  ['Disposer', 'dis', 4, [['s', 'align', 'Aligner et répartir'], ['s', 'rotate', 'Rotation'], ['s', 'array', 'Copie en réseau'], ['a', 'arrPath', 'Répéter le long d’une courbe', 2], ['s', 'nest', 'Imbrication'], ['a', 'center', 'Centrer sur le brut', 1], ['s', 'mirror', 'Miroir']]],
  ['Combiner', 'com', 3, [['a', 'boolU', 'Souder', 2], ['a', 'boolS', 'Soustraire (à partir du premier vecteur sélectionné)', 2], ['a', 'boolI', 'Intersection (à partir du premier vecteur sélectionné)', 2], ['a', 'group', 'Grouper (Ctrl+G)', 2], ['a', 'ungroup', 'Dégrouper (Ctrl+Maj+G)', 1]]],
];
function offSegSync() { const v = S.ui.offSide || 'out'; document.querySelectorAll('#offSeg button').forEach(b => b.setAttribute('aria-pressed', b.value === v)); }
function dgInit() {
  document.querySelectorAll('#offSeg button').forEach(b => b.onclick = () => { S.ui.offSide = b.value; offSegSync(); }); offSegSync();
  const g = $('#dgrid'); if (!g || g.childElementCount) return;
  for (const [title, area, cols, items] of DGRID) {
    const grp = document.createElement('div'); grp.className = 'dg-group'; grp.style.gridArea = area; grp.innerHTML = '<span>' + title + '</span><div class="dg-icons"></div>'; const box = grp.lastChild; box.style.setProperty('--n', cols);
    for (const [kind, key, label, need] of items) {
      const b = document.createElement('button'); b.type = 'button';
      if (kind === 't') { const pb = document.querySelector('.palette button[data-tool="' + key + '"]'); if (!pb) continue; b.dataset.tool = key; b.title = pb.title || pb.dataset.tip || ''; b.setAttribute('aria-label', pb.getAttribute('aria-label') || pb.title); b.innerHTML = pb.querySelector('svg').outerHTML; b.onclick = () => { S.ui.dsec = null; setTool(key); }; } if (kind === 't' && typeof kbTips === 'function') kbTips();
      else if (kind === 's') { b.dataset.sec = key; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = (DI[key] || BICO[key] || '').replace('<svg', '<svg class="bico"'); b.onclick = () => dSec(key); }
      else { b.dataset.dact = key; b.dataset.need = need || 0; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = ((BICO[key] || DI[{ fbOpen: 'fb', ilOpen: 'il', ipOpen: 'ip', boxOpen: 'box', grOpen: 'gr' }[key] || key]) || '').replace('<svg', '<svg class="bico"'); b.onclick = () => act(key); }
      box.appendChild(b);
    }
    g.appendChild(grp);
  }
}
function dSec(key) { const same = S.ui.dsec === key && S.ui.tool === 'select'; if (S.ui.tool !== 'select') setTool('select'); S.ui.dsec = same ? null : key; if (key === 'img' && !same && !S.images.length) { } dRefresh(); }
function dRefresh() {
  const t = S.ui.tool, pane = document.querySelector('[data-pane="dessin"]'); if (!pane) return;
  const toolForm = !['select', 'pan'].includes(t) && t !== 'tabedit';
  let show = null;
  if (toolForm) show = t === 'text' ? 'text' : null;
  else if (S.ui.dsec) show = S.ui.dsec;
  else if (S.imgSel) show = 'img';
  else if (S.sel.size) show = 'sel';
  $('#toolBlk').hidden = !toolForm;
  pane.querySelectorAll('.dsec').forEach(el => { el.hidden = el.dataset.sec !== show; });
  $('#dEmpty').hidden = !!(toolForm || show);
  const n = S.sel.size;
  pane.querySelectorAll('#dgrid [data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t));
  pane.querySelectorAll('#dgrid [data-sec]').forEach(b => b.setAttribute('aria-pressed', !toolForm && b.dataset.sec === show && !!S.ui.dsec));
  pane.querySelectorAll('#dgrid [data-dact]').forEach(b => { b.disabled = n < +b.dataset.need; });
  { const setm = !!(toolForm || S.ui.dsec); pane.classList.toggle('setm', setm); pane.classList.toggle('imgsel', !!S.imgSel); if (!setm) peekSet(pane, false); }
  rotSync(); joinSync(); fitPreview(); if (show === 'text') txUi(); if (show === 'ip' && typeof ipInfo === 'function') ipInfo(); if (show === 'il' && typeof ilInfo === 'function') { const e = document.getElementById('ilSel'); if (e) e.textContent = trf('{n} vecteur(s) sélectionné(s) comme motif.', { n: ilSel().length }); ilInfo(); } draw();
}

// ---------- lisser : adapter des arcs, des courbes de Bézier ou des lignes aux tracés ----------
const v2 = { sub: (a, b) => [a[0] - b[0], a[1] - b[1]], add: (a, b) => [a[0] + b[0], a[1] + b[1]], mul: (a, k) => [a[0] * k, a[1] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1], len: a => Math.hypot(a[0], a[1]), norm: a => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; } };
function segDist2(p, a, b) { const d = v2.sub(b, a), L = v2.dot(d, d); let t = L > 0 ? v2.dot(v2.sub(p, a), d) / L : 0; t = Math.max(0, Math.min(1, t)); const q = [a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1]]; return q[0] * q[0] + q[1] * q[1]; }
// indices conservés par Douglas-Peucker (polyligne ouverte)
function rdpIdx(P, i0, i1, tol, out) {
  let md = -1, mi = -1; const t2 = tol * tol;
  for (let k = i0 + 1; k < i1; k++) { const d = segDist2(P[k], P[i0], P[i1]); if (d > md) { md = d; mi = k; } }
  if (md > t2 && mi > 0) { rdpIdx(P, i0, mi, tol, out); out.push(mi); rdpIdx(P, mi, i1, tol, out); }
}
// densifie les segments plus longs que le pas, en gardant l'indice d'origine de chaque point
function fitDensify(P, closed, step) {
  const out = [], org = [], n = P.length, m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) { const a = P[i], b = P[(i + 1) % n], L = v2.len(v2.sub(b, a)), k = Math.max(1, Math.ceil(L / step)); org.push(out.length); for (let j = 0; j < k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); }
  if (!closed) { org.push(out.length); out.push(P[n - 1].slice()); }
  return { D: out, org };
}
// --- courbes de Bézier (méthode de Schneider) ---
function bzPt(b, t) { const s = 1 - t; return [s * s * s * b[0][0] + 3 * s * s * t * b[1][0] + 3 * s * t * t * b[2][0] + t * t * t * b[3][0], s * s * s * b[0][1] + 3 * s * s * t * b[1][1] + 3 * s * t * t * b[2][1] + t * t * t * b[3][1]]; }
function bzD1(b, t) { const s = 1 - t; return [3 * (s * s * (b[1][0] - b[0][0]) + 2 * s * t * (b[2][0] - b[1][0]) + t * t * (b[3][0] - b[2][0])), 3 * (s * s * (b[1][1] - b[0][1]) + 2 * s * t * (b[2][1] - b[1][1]) + t * t * (b[3][1] - b[2][1]))]; }
function bzD2(b, t) { const s = 1 - t; return [6 * (s * (b[2][0] - 2 * b[1][0] + b[0][0]) + t * (b[3][0] - 2 * b[2][0] + b[1][0])), 6 * (s * (b[2][1] - 2 * b[1][1] + b[0][1]) + t * (b[3][1] - 2 * b[2][1] + b[1][1]))]; }
function bzGen(P, u, t1, t2) {
  const p0 = P[0], p3 = P[P.length - 1]; let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i < P.length; i++) {
    const t = u[i], s = 1 - t, b0 = s * s * s, b1 = 3 * s * s * t, b2 = 3 * s * t * t, b3 = t * t * t, A1 = v2.mul(t1, b1), A2 = v2.mul(t2, b2);
    c00 += v2.dot(A1, A1); c01 += v2.dot(A1, A2); c11 += v2.dot(A2, A2);
    const tmp = v2.sub(P[i], v2.add(v2.mul(p0, b0 + b1), v2.mul(p3, b2 + b3))); x0 += v2.dot(A1, tmp); x1 += v2.dot(A2, tmp);
  }
  const det = c00 * c11 - c01 * c01, seg = v2.len(v2.sub(p3, p0)), eps = 1e-6 * seg;
  let a1 = det !== 0 ? (x0 * c11 - x1 * c01) / det : 0, a2 = det !== 0 ? (c00 * x1 - c01 * x0) / det : 0;
  if (!(a1 > eps) || !(a2 > eps) || a1 > seg * 2 || a2 > seg * 2) { a1 = a2 = seg / 3; }
  return [p0, v2.add(p0, v2.mul(t1, a1)), v2.add(p3, v2.mul(t2, a2)), p3];
}
function bzFitRun(P, t1, t2, tol, out, depth = 0) {
  if (P.length === 2) { const d = v2.len(v2.sub(P[1], P[0])) / 3; out.push([P[0], v2.add(P[0], v2.mul(t1, d)), v2.add(P[1], v2.mul(t2, d)), P[1]]); return; }
  let u = [0]; for (let i = 1; i < P.length; i++) u.push(u[i - 1] + v2.len(v2.sub(P[i], P[i - 1]))); const L = u[u.length - 1] || 1; u = u.map(x => x / L);
  let b = bzGen(P, u, t1, t2), e = bzErr(P, b, u);
  if (e.d <= tol * tol) { out.push(b); return; }
  if (e.d <= 16 * tol * tol) for (let it = 0; it < 6; it++) {
    u = u.map((t, i) => { const d = v2.sub(bzPt(b, t), P[i]), d1 = bzD1(b, t), d2 = bzD2(b, t), num = v2.dot(d, d1), den = v2.dot(d1, d1) + v2.dot(d, d2); return Math.abs(den) > 1e-12 ? Math.max(0, Math.min(1, t - num / den)) : t; });
    b = bzGen(P, u, t1, t2); e = bzErr(P, b, u); if (e.d <= tol * tol) { out.push(b); return; }
  }
  let k = e.i; if (k <= 0) k = 1; if (k >= P.length - 1) k = P.length - 2;
  if (depth > 40) { out.push(b); return; }
  const tc = v2.norm(v2.sub(P[k - 1], P[k + 1]));
  bzFitRun(P.slice(0, k + 1), t1, tc, tol, out, depth + 1); bzFitRun(P.slice(k), v2.mul(tc, -1), t2, tol, out, depth + 1);
}
function bzErr(P, b, u) { let d = 0, i = Math.floor(P.length / 2); for (let k = 1; k < P.length - 1; k++) { const q = v2.sub(bzPt(b, u[k]), P[k]), dd = v2.dot(q, q); if (dd >= d) { d = dd; i = k; } } return { d, i }; }
// tangente estimée sur quelques points (à une distance d'au moins w)
function tanAt(P, i, dir, w) { const a = P[i]; let j = i + dir, best = null; while (j >= 0 && j < P.length) { best = P[j]; if (v2.len(v2.sub(P[j], a)) >= w) break; j += dir; } return best ? v2.norm(v2.sub(best, a)) : [1, 0]; }
// --- arcs : extension gloutonne d'arcs (ou de droites) tant que l'écart reste sous la tolérance ---
function arcFitRun(P, tol, push, sag) { // sag : flèche maximale de chaque corde sous l'arc (refuse un polygone dont les sommets sont sur un cercle)
  const n = P.length;
  const test = (i, j) => {
    if (j - i < 2) return { line: true };
    let lineOk = true; for (let k = i + 1; k < j; k++) if (segDist2(P[k], P[i], P[j]) > tol * tol) { lineOk = false; break; }
    if (lineOk) return { line: true };
    const m = (i + j) >> 1, c = circle3(P[i], P[m], P[j]); if (!c || c.r > 1e5) return null;
    for (let k = i + 1; k < j; k++) if (Math.abs(v2.len(v2.sub(P[k], c.C)) - c.r) > tol) return null;
    if (sag) { let mx = 0; const ha = k => Math.asin(Math.min(1, v2.len(v2.sub(P[k + 1], P[k])) / 2 / c.r)); for (let k = i + 1; k < j - 1; k++) mx = Math.max(mx, ha(k)); // Clipper fait un pas un peu plus long au début et à la fin d'un arrondi
      for (let k = i; k < j; k++) { const h = v2.len(v2.sub(P[k + 1], P[k])) / 2; if (h > c.r) return null; const sg = c.r - Math.sqrt(c.r * c.r - h * h); if (sg > sag && !(j - i > 3 && (k === i || k === j - 1) && sg <= 3 * sag && ha(k) <= 1.6 * mx)) return null; } }
    const a0 = Math.atan2(P[i][1] - c.C[1], P[i][0] - c.C[0]), a1 = Math.atan2(P[j][1] - c.C[1], P[j][0] - c.C[0]), am = Math.atan2(P[m][1] - c.C[1], P[m][0] - c.C[0]), T = 2 * Math.PI, nm = a => ((a % T) + T) % T;
    const s1 = nm(a1 - a0), sweep = nm(am - a0) < s1 ? s1 : s1 - T;
    // les points doivent progresser dans le même sens que l'arc
    let prev = 0; for (let k = i + 1; k <= j; k++) { const ak = Math.atan2(P[k][1] - c.C[1], P[k][0] - c.C[0]), r = sweep > 0 ? nm(ak - a0) : nm(a0 - ak); if (r + 1e-6 < prev && k < j) return null; if (sag && k < j && r - prev > Math.PI / 3) return null; prev = r; }
    if (sag && c.r < 0.05) return null; // pas d'arc minuscule (bruit)
    return { C: c.C, r: c.r, a0, sweep };
  };
  let i = 0;
  while (i < n - 1) {
    let lo = i + 1, f = test(i, lo), step = 2, hi = null;
    while (true) { const j = Math.min(n - 1, i + step); const t = test(i, j); if (t) { lo = j; f = t; if (j === n - 1) break; step *= 2; } else { hi = j; break; } }
    if (hi !== null) { while (hi - lo > 1) { const mid = (lo + hi) >> 1, t = test(i, mid); if (t) { lo = mid; f = t; } else hi = mid; } }
    push(i, lo, f); i = lo;
  }
}
// polyligne (résultat de Clipper, contour aplati…) -> nœuds : les parties posées sur un cercle redeviennent de vrais arcs (≤ 90° chacun),
// les parties droites des segments ; écart ≤ tol aux sommets, cordes à moins de sag de l'arc (sinon c'est un polygone, gardé tel quel)
function arcNodesFrom(pts, closed, tol = 0.003, sag = 0.012) {
  let P = []; for (const p of pts) if (!P.length || hyp(P[P.length - 1], p) > 1e-6) P.push([p[0], p[1]]);
  if (closed && P.length > 2 && hyp(P[0], P[P.length - 1]) < 1e-6) P.pop();
  if (P.length < (closed ? 3 : 2)) return null;
  if (closed) { const n = P.length; let bk = 0, bt = -1; for (let k = 0; k < n; k++) { const a = P[(k - 1 + n) % n], b = P[k], c = P[(k + 1) % n], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]], t = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])); if (t > bt + 1e-9) { bt = t; bk = k; } } P = P.slice(bk).concat(P.slice(0, bk)); P.push(P[0]); } // départ sur le coin le plus vif
  const fit = () => { const o = []; arcFitRun(P, tol, (i, j, f) => o.push(f.line ? { line: true, i, j } : { C: f.C, r: f.r, a0: f.a0, sw: f.sweep, i, j }), sag); return o; };
  let runs = fit();
  if (closed && runs.length > 1) { let best = null; for (const r of runs) if (r.line && (!best || hyp(P[r.i], P[r.j]) > hyp(P[best.i], P[best.j]))) best = r; // départ au début de la plus longue droite (pas au milieu d'un arrondi)
    if (best && best.i > 0) { P.pop(); P = P.slice(best.i).concat(P.slice(0, best.i)); P.push(P[0]); runs = fit(); } }
  const onC = (A, q) => Math.abs(hyp(q, A.C) - A.r) < tol, absorb = (r, A) => { const h = hyp(P[r.i], P[r.j]) / 2; if (!A || A.line || h > A.r || A.r - Math.sqrt(A.r * A.r - h * h) > 3 * sag || !onC(A, P[r.i]) || !onC(A, P[r.j])) return false;
    const a0 = Math.atan2(P[r.i][1] - A.C[1], P[r.i][0] - A.C[0]); let sw = Math.atan2(P[r.j][1] - A.C[1], P[r.j][0] - A.C[0]) - a0; sw = Math.atan2(Math.sin(sw), Math.cos(sw)); if (Math.sign(sw) !== Math.sign(A.sw)) return false;
    Object.assign(r, { line: false, C: A.C, r: A.r, a0, sw }); return true; }; // corde seule restée entre deux morceaux d'un même arc
  runs.forEach((r, k) => { if (!r.line || r.j - r.i !== 1) return; const pr = runs[k - 1] || (closed ? runs[runs.length - 1] : null), nx = runs[k + 1] || (closed ? runs[0] : null); absorb(r, pr) || absorb(r, nx); });
  const T = 2 * Math.PI, NP = P.length - 1, same = (a, b) => !a.line && !b.line && !a.bad && !b.bad && Math.sign(a.sw) === Math.sign(b.sw) && hyp(a.C, b.C) < 4 * tol && Math.abs(a.r - b.r) < 4 * tol;
  const endSw = (a0, approx, C, q) => { let d = Math.atan2(q[1] - C[1], q[0] - C[0]) - (a0 + approx); d = Math.atan2(Math.sin(d), Math.cos(d)); return approx + d; };
  // l'arc fusionné doit encore passer par tous les points, dans l'ordre (sinon on garde les morceaux)
  const okArc = (A, i, j) => { const sg = Math.sign(A.sw), W = Math.abs(A.sw), et = 2 * tol / A.r; if (!(W <= T + 1e-3)) return false;
    let prev = 0, k = i; for (let c = 0; c <= NP + 1; c++) { const q = P[k]; if (Math.abs(hyp(q, A.C) - A.r) > 2 * tol) return false;
      let u = (Math.atan2(q[1] - A.C[1], q[0] - A.C[0]) - A.a0) * sg; u = ((u % T) + T) % T; if (c === 0 && u > T - et) u = 0; if (u < prev - et && prev > T - 0.1 && W > T - 0.1) u += T; // dernier point d'un tour complet
      if (u < prev - et || u - prev > Math.PI / 3 || u > W + et) return false; prev = Math.max(prev, u);
      if (k === j && c > 0) return Math.abs(prev - W) < Math.max(et, 1e-3); k++; if (k > NP) { if (!closed) return false; k = 1; } }
    return false; };
  runs.forEach(r => { if (!r.line && !okArc(r, r.i, r.j)) r.bad = true; }); // arc douteux : gardé en segments droits
  const R = []; for (const r of runs) { const l = R[R.length - 1]; if (l && same(l, r)) { const m = { C: l.C, r: l.r, a0: l.a0, sw: endSw(l.a0, l.sw + r.sw, l.C, P[r.j]), i: l.i, j: r.j }; if (okArc(m, m.i, m.j)) { Object.assign(l, m); continue; } } R.push(r); } // arcs voisins du même cercle : un seul
  if (closed && R.length > 1 && same(R[0], R[R.length - 1])) { const l = R[R.length - 1], f = R[0], m = { C: l.C, r: l.r, a0: l.a0, sw: endSw(l.a0, l.sw + f.sw, l.C, P[f.j]), i: l.i, j: f.j }; if (okArc(m, m.i, m.j)) { R.pop(); Object.assign(f, m); } }
  const out = [];
  for (const r of R) { const s0 = NODE(P[r.i][0], P[r.i][1]); out.push(s0); if (r.bad) { const q = P.slice(r.i, r.j + 1).map(p => [p[0], p[1], 0]), d = rdp3(q, tol); for (let k = 1; k < d.length - 1; k++) out.push(NODE(d[k][0], d[k][1])); continue; } if (r.line) continue;
    const m = Math.max(1, Math.ceil(Math.abs(r.sw) / (Math.PI / 2) - 1e-6)), b = Math.tan(r.sw / m / 4); s0.b = b;
    for (let q = 1; q < m; q++) { const a = r.a0 + r.sw * q / m, nd = NODE(r.C[0] + r.r * Math.cos(a), r.C[1] + r.r * Math.sin(a)); nd.b = b; nd.sm = true; out.push(nd); } }
  if (!closed) out.push(NODE(P[P.length - 1][0], P[P.length - 1][1]));
  if (closed) { for (let k = 0; k < out.length; k++) { const a = out[(k - 1 + out.length) % out.length], v = out[k]; if (isArcB(a.b) && isArcB(v.b) && Math.sign(a.b) === Math.sign(v.b) && R.length === 1) v.sm = true; } }
  return out.length >= (closed ? 2 : 2) ? out : null;
}
// Convertir en arcs : les courbes de Bézier qui sont des arcs (poignées 4/3·tan(θ/4)·r, ou à moins de 0,01 mm d'un arc) deviennent de vrais arcs ;
// un vecteur fait seulement de segments droits (polyligne importée, ancienne soudure…) est relu en arcs et droites
function toArcsShape(s, tol = 0.01) {
  const ns = nseg(s); let n = 0;
  if (ns && s.nodes.every((a, k) => k >= ns || !a.o && !s.nodes[(k + 1) % s.nodes.length].i)) { // polyligne
    const nn = arcNodesFrom(s.nodes.map(a => [a.x, a.y]), s.closed, 0.003, 0.012); if (!nn || !nn.some(a => isArcB(a.b))) return 0;
    const c = nn.filter(a => isArcB(a.b)).length; s.nodes = nn; refresh(s); return c; }
  for (let k = 0; k < ns; k++) { const a = s.nodes[k]; if (isArcB(a.b)) continue; const g = segOf(s, k); if (g.line || g.arc) continue;
    let b = null; const ca = bezArc(g);
    if (ca) b = Math.tan(ca.sw / 4);
    else { const m = bez(g, 0.5), nb = bOf3(g.p0, m, g.p3); if (nb != null && Math.abs(nb) < 1 && Math.abs(nb) > 1e-4) { const A = arcOfB(g.p0, g.p3, nb); let ok = !!A; for (let q = 1; ok && q < 16; q++) { const p = bez(g, q / 16); if (Math.abs(hyp(p, [A.x, A.y]) - A.r) > tol) ok = false; }
      const t0 = [g.c1[0] - g.p0[0], g.c1[1] - g.p0[1]], at = [-(g.p0[1] - (A ? A.y : 0)) * Math.sign(nb), (g.p0[0] - (A ? A.x : 0)) * Math.sign(nb)]; if (ok && Math.hypot(...t0) > 1e-9 && t0[0] * at[0] + t0[1] * at[1] <= 0) ok = false; // même sens de départ
      if (ok) b = nb; } }
    if (b != null) { a.b = b; ARC_H.delete(a); n++; } }
  if (n) refresh(s); return n;
}
function fitNodesPush(out, seg) { if (out.length && Math.hypot(out[out.length - 1].x - seg[0].x, out[out.length - 1].y - seg[0].y) < 1e-6) { out[out.length - 1].o = seg[0].o; if ('b' in seg[0]) out[out.length - 1].b = seg[0].b; out.push(...seg.slice(1)); } else out.push(...seg); }
function fitShape(s, o) {
  let P = s.pts.map(q => q.slice()); const closed = s.closed && P.length > 2;
  if (P.length < 2) return null;
  const tol = Math.max(0.001, +o.tol || 0.1);
  // coins : sommets Douglas-Peucker dont le changement de direction dépasse l'angle max
  const keep = [0]; if (closed) { let far = 0, fd = -1; for (let k = 1; k < P.length; k++) { const d = v2.len(v2.sub(P[k], P[0])); if (d > fd) { fd = d; far = k; } } const Q = P.concat([P[0]]); rdpIdx(Q, 0, far, tol, keep); keep.push(far); rdpIdx(Q, far, P.length, tol, keep); } else { rdpIdx(P, 0, P.length - 1, tol, keep); keep.push(P.length - 1); }
  if (o.type === 'line') { let idx = [...new Set(keep)].sort((a, b) => a - b); if (closed && idx[idx.length - 1] === P.length) idx.pop(); return { nodes: idx.map(k => NODE(P[k][0], P[k][1])), closed }; }
  const corners = [];
  if (o.corner) { const K = [...new Set(keep)].filter(k => k < P.length).sort((a, b) => a - b), lim = (+o.ang || 60) * Math.PI / 180; K.forEach((k, j) => { if (!closed && (j === 0 || j === K.length - 1)) return; const a = P[K[(j - 1 + K.length) % K.length]], b = P[k], c = P[K[(j + 1) % K.length]], d1 = v2.norm(v2.sub(b, a)), d2 = v2.norm(v2.sub(c, b)), t = Math.acos(Math.max(-1, Math.min(1, v2.dot(d1, d2)))); if (t > lim) corners.push(k); }); }
  // densifie pour que l'écart soit contrôlé le long des segments droits
  const step = Math.max(tol, 0.05), { D, org } = fitDensify(P, closed, step); let Dc = D, cIdx = corners.map(k => org[k]);
  if (Dc.length > 40000) return null;
  let runs = [], loop = false;
  if (closed) {
    if (cIdx.length) { const s0 = cIdx[0], R = Dc.slice(s0).concat(Dc.slice(0, s0)), n = Dc.length; const cc = cIdx.map(k => (k - s0 + n) % n).sort((a, b) => a - b); R.push(R[0]); cc.push(n); for (let j = 0; j < cc.length - 1; j++) runs.push(R.slice(cc[j], cc[j + 1] + 1)); }
    else { const R = Dc.concat([Dc[0]]); runs.push(R); loop = true; }
  } else { const cc = [0, ...cIdx.sort((a, b) => a - b), Dc.length - 1]; for (let j = 0; j < cc.length - 1; j++) if (cc[j + 1] > cc[j]) runs.push(Dc.slice(cc[j], cc[j + 1] + 1)); }
  const out = [], w = Math.max(tol * 2, step * 2);
  for (const R of runs) {
    if (R.length < 2) continue;
    if (o.type === 'bez') {
      let t1 = tanAt(R, 0, 1, w), t2 = tanAt(R, R.length - 1, -1, w);
      if (loop) { const tt = v2.norm(v2.sub(tanAt(R, 0, 1, w), tanAt(R, R.length - 1, -1, w))); t1 = tt; t2 = v2.mul(tt, -1); }
      const segs = []; bzFitRun(R, t1, t2, tol, segs);
      for (const b of segs) { const flat = segDist2(b[1], b[0], b[3]) < (tol * 0.05) ** 2 && segDist2(b[2], b[0], b[3]) < (tol * 0.05) ** 2; fitNodesPush(out, flat ? [NODE(b[0][0], b[0][1]), NODE(b[3][0], b[3][1])] : [NODE(b[0][0], b[0][1], null, [b[1][0] - b[0][0], b[1][1] - b[0][1]]), NODE(b[3][0], b[3][1], [b[2][0] - b[3][0], b[2][1] - b[3][1]], null)]); }
    } else {
      arcFitRun(R, tol, (i, j, f) => { if (f.line) fitNodesPush(out, [NODE(R[i][0], R[i][1]), NODE(R[j][0], R[j][1])]); else fitNodesPush(out, arcNodes(f.C, f.r, f.a0, f.sweep)); });
    }
  }
  if (closed && out.length > 1) { const f = out[0], l = out[out.length - 1]; if (Math.hypot(f.x - l.x, f.y - l.y) < 1e-6) { f.i = l.i; out.pop(); } }
  // nœuds lisses : poignées alignées
  for (const nd of out) if (nd.i && nd.o) { const a = v2.norm(v2.mul(nd.i, -1)), b = v2.norm(nd.o); nd.sm = v2.dot(a, b) > Math.cos(4 * Math.PI / 180); }
  return out.length >= 2 ? { nodes: out, closed } : null;
}
let FITPREV = null, fitT = 0;
const fitOpts = () => ({ type: S.ui.fitType || 'arc', tol: +S.ui.fitTol || 0.1, corner: S.ui.fitCorner !== false, ang: +S.ui.fitAng || 60 });
function fitPreview() {
  const sec = document.querySelector('section.dsec[data-sec="fit"]'); if (!sec || sec.hidden) { if (FITPREV) { FITPREV = null; draw(); } return; }
  $$('#fitType button').forEach(b => b.setAttribute('aria-pressed', b.value === (S.ui.fitType || 'arc')));
  $('#fitAngRow').hidden = (S.ui.fitType || 'arc') === 'line' || S.ui.fitCorner === false; $('#fitCornerRow').hidden = (S.ui.fitType || 'arc') === 'line';
  const ss = selShapes(), o = fitOpts(); let n0 = 0, n1 = 0; FITPREV = [];
  for (const s of ss) { const r = fitShape(s, o); n0 += s.nodes.length; if (r) { r.pts = refresh({ nodes: r.nodes, closed: r.closed }).pts; FITPREV.push(r); n1 += r.nodes.length; } else n1 += s.nodes.length; }
  $('#fitInfo').textContent = ss.length ? trf('{s} vecteur(s) : {a} nœuds → {b} nœuds', { s: ss.length, a: n0, b: n1 }) : tr('Sélectionnez les vecteurs à lisser.');
  draw();
}
function fitSoon() { clearTimeout(fitT); fitT = setTimeout(fitPreview, 120); }
function fitApply() {
  const ss = selShapes(); if (!ss.length) return toast(tr('Sélectionnez les vecteurs à lisser.'));
  const o = fitOpts(), repl = S.ui.fitRepl !== false; let n = 0; const made = [];
  for (const s of ss) { const r = fitShape(s, o); if (!r) continue; n++; if (repl) { s.nodes = r.nodes; s.closed = r.closed; refresh(s); } else { const m = mkShape(r.nodes, r.closed, { layer: s.layer }); if (m) made.push(m.id); } }
  if (!repl && made.length) { S.sel.clear(); made.forEach(id => S.sel.add(id)); }
  commit(); renderSel(); fitPreview(); toast(n ? trf('{n} vecteur(s) lissé(s).', { n }) : tr('Rien à lisser.'));
}
function drawFitPrev(C) {
  if (!FITPREV || !FITPREV.length) return; ctx.save(); ctx.strokeStyle = C.hi; ctx.lineWidth = 1.6; ctx.setLineDash([5, 3]);
  for (const r of FITPREV) { pathOf(r.pts, r.closed); ctx.stroke(); }
  ctx.setLineDash([]); ctx.fillStyle = C.hi; for (const r of FITPREV) for (const nd of r.nodes) ctx.fillRect(sx(nd.x) - 2, sy(nd.y) - 2, 4, 4);
  ctx.restore();
}
$$('#fitType button').forEach(b => b.onclick = () => { S.ui.fitType = b.value; fitPreview(); });
document.querySelector('section.dsec[data-sec="fit"]').addEventListener('input', fitSoon); document.querySelector('section.dsec[data-sec="fit"]').addEventListener('change', fitSoon);
function joinSync() { $$('#joinMode button').forEach(b => b.setAttribute('aria-pressed', b.value === (S.ui.joinMode || 'line'))); }
$$('#joinMode button').forEach(b => b.onclick = () => { S.ui.joinMode = b.value; joinSync(); });
// ---------- rotation : pivot et poignées de transformation ----------
const selKey = () => [...S.sel].sort().join(',');
let PIV = null;
const normDeg = a => { a = ((a % 360) + 540) % 360 - 180; return Math.abs(a) < 1e-9 ? 0 : +a.toFixed(6); };
function pivotPt() { const ss = selShapes(); if (!ss.length) return null; if (PIV && PIV.key === selKey()) return PIV.p; const b = bbox(ss); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; }
function pivotSet(q) { PIV = { key: selKey(), p: q.slice() }; rotSync(); draw(); }
const xfOn = () => !!S.xf && S.xfKey === selKey() && S.sel.size > 0;
const pivotShown = () => S.ui.tool === 'select' && S.sel.size > 0 && !S.imgSel && $('#tpWin').hidden && (xfOn() || S.ui.dsec === 'rotate');
function rotPts(c0, deg) { const an = deg * Math.PI / 180, c = Math.cos(an), sn = Math.sin(an); return q => [c0[0] + (q[0] - c0[0]) * c - (q[1] - c0[1]) * sn, c0[1] + (q[0] - c0[0]) * sn + (q[1] - c0[1]) * c]; }
function rotateSel(deg, piv) { const ss = selShapes(); if (!ss.length || !deg) return; const f = rotPts(piv || pivotPt(), deg); ss.forEach(o => { transformShape(o, f); o.rot = normDeg((+o.rot || 0) + deg); }); }
const selRot = () => { const ss = selShapes(); return ss.length ? (+ss[0].rot || 0) : 0; };
const fDeg = v => (LANG === 'fr' ? fr(v, 2) : String(+v.toFixed(2))) + '°';
function rotSync() {
  const sec = document.querySelector('section.dsec[data-sec="rotate"]'); if (!sec || sec.hidden) return;
  const mode = S.ui.rotMode || 'rel', ss = selShapes(), P = pivotPt();
  $$('#rotMode button').forEach(b => b.setAttribute('aria-pressed', b.value === mode));
  $$('#rotAnchor button').forEach(b => { const on = !!(P && ss.length) && (() => { const q = anchorPt(bbox(ss), b.dataset.a); return Math.hypot(q[0] - P[0], q[1] - P[1]) < 1e-6; })(); b.setAttribute('aria-pressed', on); });
  if (P) { const o = outXY(P[0], P[1]); if (document.activeElement !== $('#rotX')) $('#rotX').value = +o[0].toFixed(3); if (document.activeElement !== $('#rotY')) $('#rotY').value = +o[1].toFixed(3); } else { $('#rotX').value = ''; $('#rotY').value = ''; }
  ['#rotX', '#rotY', '#rotDeg'].forEach(id => { $(id).disabled = !ss.length; });
  $('#rotInfo').textContent = !ss.length ? tr('Sélectionnez les vecteurs à faire pivoter.') : mode === 'abs' ? trf('Absolue : la sélection prend l’angle indiqué. Angle actuel : {a}.', { a: fDeg(selRot()) }) : tr('Relative : la sélection tourne de l’angle indiqué. Angle positif = sens inverse des aiguilles d’une montre.');
}
function rotApply() {
  const ss = selShapes(); if (!ss.length) return toast(tr('Sélectionnez les vecteurs à faire pivoter.'));
  const deg = +$('#rotDeg').value || 0, d = (S.ui.rotMode || 'rel') === 'abs' ? normDeg(deg - selRot()) : deg;
  if (Math.abs(d) < 1e-9) return toast(tr('Angle nul : rien à faire.'));
  rotateSel(d); commit(); renderSel(); draw(); toast(trf('Rotation de {a} appliquée.', { a: fDeg(d) }));
}
for (const [nm, key] of [['txMode', 'textMode'], ['txAlign', 'textAlign'], ['txOrient', 'textOrient']]) $$('input[name="' + nm + '"]').forEach(r => r.addEventListener('change', () => { if (!r.checked) return; S.ui[key] = r.value; if (key === 'textMode') { textPick = null; if (!S.ui.textAlign || S.ui.textAlign === (r.value === 'line' ? 'mid' : 'left')) S.ui.textAlign = r.value === 'line' ? 'left' : 'mid'; } txUi(); txLive(); txGhost = null; if (txGhP) txGhostReq(txGhP); }));
{ const c = document.getElementById('selRotFrame'); if (c) c.addEventListener('change', () => { renderSel(); draw(); }); }
for (const [bi, ci, on] of [['selLockB', 'selLock', 'Garder les proportions'], ['rlLockB', 'rlLock', 'Garder les proportions (Z suit la taille)']]) { const b = document.getElementById(bi), c = document.getElementById(ci); if (b && c) b.addEventListener('click', () => { c.checked = !c.checked; b.setAttribute('aria-pressed', c.checked); b.title = tr(c.checked ? on : 'Proportions libres'); }); } // 1.619 : même bouton pour les reliefs
/* angle de la sélection (comme dans les logiciels de dessin) : la valeur tapée devient l'angle, autour du pivot */
{ const a = document.getElementById('selRot'); if (a) { const go = () => { const v = +a.value; if (!isFinite(v) || !selShapes().length) return; const d = normDeg(v - selRot()); if (Math.abs(d) > 1e-9) { rotateSel(d); commit(); renderSel(); draw(); } }; a.addEventListener('change', go); a.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } }); } }
$$('#rotMode button').forEach(b => b.onclick = () => { S.ui.rotMode = b.value; if (b.value === 'abs') $('#rotDeg').value = +selRot().toFixed(2); rotSync(); });
$$('#rotAnchor button').forEach(b => b.onclick = () => { const ss = selShapes(); if (ss.length) pivotSet(anchorPt(bbox(ss), b.dataset.a)); });
['#rotX', '#rotY'].forEach(id => $(id).addEventListener('change', () => { if (!S.sel.size) return; pivotSet(inXY(+$('#rotX').value || 0, +$('#rotY').value || 0)); }));
$('#rotDeg').addEventListener('keydown', e => { if (e.key === 'Enter') rotApply(); });
// poignées : 8 carrés (redimensionner) et 4 ronds (tourner) autour de la sélection
// cadre rotatif : le cadre des poignées prend l'angle commun des formes sélectionnées
// angle propre d'une forme : son angle de rotation, ou pour une ligne droite (ou une polyligne alignée) son orientation
function shapeAng(o) { const r = +o.rot || 0; if (Math.abs(r) > 1e-6) return r; if (o.closed || !o.nodes || o.nodes.length < 2) return 0; const A = o.nodes[0], B = o.nodes[o.nodes.length - 1], dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy); if (L < 1e-9) return 0;
  if (o.nodes.some(n => Math.abs((n.x - A.x) * dy - (n.y - A.y) * dx) / L > 1e-6 || (n.i && Math.abs(n.i[0] * dy - n.i[1] * dx) / L > 1e-6) || (n.o && Math.abs(n.o[0] * dy - n.o[1] * dx) / L > 1e-6))) return 0;
  let a = Math.atan2(dy, dx) * 180 / Math.PI; if (a > 90) a -= 180; if (a <= -90) a += 180; return Math.abs(a) < 1e-6 ? 0 : a; }
function xfAng() { const c = $('#selRotFrame'); if (!c || !c.checked) return 0; const ss = selShapes(); if (!ss.length) return 0; const r = shapeAng(ss[0]); return Math.abs(r) > 1e-6 && ss.every(o => { const d = normDeg(shapeAng(o) - r); return Math.abs(d) < 1e-6 || Math.abs(Math.abs(d) - 180) < 1e-6; }) ? r : 0; }
function oFrame(deg) { const a = deg * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), L = q => [q[0] * c + q[1] * sn, -q[0] * sn + q[1] * c], W = q => [q[0] * c - q[1] * sn, q[0] * sn + q[1] * c]; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const o of selShapes()) for (const q of o.pts) { const u = L(q); if (u[0] < x0) x0 = u[0]; if (u[0] > x1) x1 = u[0]; if (u[1] < y0) y0 = u[1]; if (u[1] > y1) y1 = u[1]; } return { x0, y0, x1, y1, L, W, c, sn }; }
function xfHandles() {
  if (!xfOn() || !pivotShown()) return []; const deg = xfAng(); if (deg) return xfHandlesRot(deg); const b = bbox(selShapes()), H = [], pad = 7, rp = 18;
  for (const cx of [-1, 0, 1]) for (const cy of [-1, 0, 1]) {
    if (!cx && !cy) continue;
    const wxp = cx < 0 ? b.x0 : cx > 0 ? b.x1 : (b.x0 + b.x1) / 2, wyp = cy < 0 ? b.y0 : cy > 0 ? b.y1 : (b.y0 + b.y1) / 2;
    const ax = cx < 0 ? b.x1 : cx > 0 ? b.x0 : wxp, ay = cy < 0 ? b.y1 : cy > 0 ? b.y0 : wyp;
    H.push({ k: 's', cx, cy, w: [wxp, wyp], a: [ax, ay], X: sx(wxp) + cx * pad, Y: sy(wyp) - cy * pad });
    if (cx && cy) H.push({ k: 'r', cx, cy, X: sx(wxp) + cx * rp, Y: sy(wyp) - cy * rp });
  }
  return H;
}
function xfHandlesRot(deg) { const F = oFrame(deg), H = [], pad = 7, rp = 18;
  for (const cx of [-1, 0, 1]) for (const cy of [-1, 0, 1]) { if (!cx && !cy) continue;
    const lw = [cx < 0 ? F.x0 : cx > 0 ? F.x1 : (F.x0 + F.x1) / 2, cy < 0 ? F.y0 : cy > 0 ? F.y1 : (F.y0 + F.y1) / 2], la = [cx < 0 ? F.x1 : cx > 0 ? F.x0 : lw[0], cy < 0 ? F.y1 : cy > 0 ? F.y0 : lw[1]], w = F.W(lw), dir = F.W([cx, cy]), dl = Math.hypot(dir[0], dir[1]) || 1;
    H.push({ k: 's', cx, cy, deg, lw, la, w, a: F.W(la), X: sx(w[0]) + dir[0] / dl * pad * (cx && cy ? 1.41 : 1), Y: sy(w[1]) - dir[1] / dl * pad * (cx && cy ? 1.41 : 1) });
    if (cx && cy) H.push({ k: 'r', cx, cy, X: sx(w[0]) + dir[0] / dl * rp * 1.41, Y: sy(w[1]) - dir[1] / dl * rp * 1.41 }); }
  return H; }
function xfHandleAt(X, Y) { if (!pivotShown()) return null; const P = pivotPt(); if (P && Math.hypot(sx(P[0]) - X, sy(P[1]) - Y) < 9) return { k: 'p' }; let best = null, bd = 8; for (const h of xfHandles()) { const d = Math.hypot(h.X - X, h.Y - Y); if (d < bd) { bd = d; best = h; } } return best; }
function xfCursor(X, Y) { const h = xfHandleAt(X, Y); if (!h) return null; if (h.k === 'p') return 'move'; if (h.k === 'r') return ROT_CUR; const hs = xfHandles().filter(q => q.k !== 'r' && q.k !== 'p'); if (hs.length > 2) { const cX = hs.reduce((s, q) => s + q.X, 0) / hs.length, cY = hs.reduce((s, q) => s + q.Y, 0) / hs.length; if (Math.hypot(h.X - cX, h.Y - cY) > 1) return resizeCur(h.X - cX, h.Y - cY); } return !h.cx ? 'ns-resize' : !h.cy ? 'ew-resize' : h.cx * h.cy > 0 ? 'nesw-resize' : 'nwse-resize'; }
function drawXf(C) {
  if (!pivotShown()) return;
  const hs = xfHandles();
  if (hs.length) {
    const deg = xfAng(); ctx.save(); ctx.strokeStyle = C.acc; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
    if (deg) { const F = oFrame(deg), m = 7 / S.view.s; ctx.beginPath(); [[F.x0 - m, F.y0 - m], [F.x1 + m, F.y0 - m], [F.x1 + m, F.y1 + m], [F.x0 - m, F.y1 + m]].forEach((q, i) => { const w = F.W(q); i ? ctx.lineTo(sx(w[0]), sy(w[1])) : ctx.moveTo(sx(w[0]), sy(w[1])); }); ctx.closePath(); ctx.stroke(); }
    else { const b = bbox(selShapes()); ctx.strokeRect(sx(b.x0) - 7, sy(b.y1) - 7, b.w * S.view.s + 14, b.h * S.view.s + 14); } ctx.setLineDash([]);
    for (const h of hs) { ctx.beginPath(); if (h.k === 's') ctx.rect(h.X - 4.5, h.Y - 4.5, 9, 9); else ctx.arc(h.X, h.Y, 5, 0, 7); ctx.fillStyle = h.k === 's' ? C.panel : C.acc; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = C.acc; ctx.stroke(); }
    ctx.restore();
  }
  const P = pivotPt(); if (!P) return; const X = sx(P[0]), Y = sy(P[1]);
  ctx.save(); ctx.strokeStyle = C.hi; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, 7, 0, 7); ctx.moveTo(X - 11, Y); ctx.lineTo(X + 11, Y); ctx.moveTo(X, Y - 11); ctx.lineTo(X, Y + 11); ctx.stroke(); ctx.restore();
}

// ---------- bibliothèque de dessins et d'images : dans le navigateur (IndexedDB) ou dans un dossier de l'ordinateur ----------
const DLIB_EXT = /\.(svg|dxf|pdf|ai|png|jpe?g|webp|gif|bmp)$/i, DLIB_IMG = /\.(png|jpe?g|webp|gif|bmp)$/i;
const DLB = { cur: '', sel: null, open: new Set(['', '@copo']), urls: [] };
const DLIB = { mode: () => (LS.get('copo.dlibMode') === 'dir' && window.showDirectoryPicker) ? 'dir' : 'idb' };
function dldb() { return new Promise((res, rej) => { const r = indexedDB.open('copo-dlib', 1); r.onupgradeneeded = () => { const db = r.result; db.createObjectStore('files', { keyPath: 'path' }); db.createObjectStore('dirs', { keyPath: 'path' }); db.createObjectStore('meta', { keyPath: 'k' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function dlTx(store, mode, fn) { const db = await dldb(); return new Promise((res, rej) => { const tx = db.transaction(store, mode), st = tx.objectStore(store); let out; const r = fn(st); if (r) r.onsuccess = () => { out = r.result; }; tx.oncomplete = () => res(out); tx.onerror = () => rej(tx.error); }); }
const dlMetaGet = async k => { try { const r = await dlTx('meta', 'readonly', st => st.get(k)); return r ? r.v : null; } catch { return null; } };
const dlMetaSet = (k, v) => dlTx('meta', 'readwrite', st => st.put({ k, v }));
const dlJoin = (a, b) => a ? a + '/' + b : b, dlParent = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '', dlBase = p => p.slice(p.lastIndexOf('/') + 1);
async function dlRoot(ask) { const h = await dlMetaGet('dir'); if (!h) return null; let st = await h.queryPermission({ mode: 'readwrite' }); if (st !== 'granted' && ask) st = await h.requestPermission({ mode: 'readwrite' }); return st === 'granted' ? h : null; }
async function dlDirH(path, create) { let h = await dlRoot(true); if (!h) throw new Error(tr('Accès au dossier de la bibliothèque refusé : choisissez-le à nouveau dans Paramètres › Bibliothèque.')); for (const p of path.split('/').filter(Boolean)) h = await h.getDirectoryHandle(p, { create: !!create }); return h; }
/* Bibliothèque COPO : dessins et reliefs fournis avec le site (bibliotheque/catalogue.json), en lecture seule, sous le chemin virtuel « @copo » */
const SITE_ROOT = '@copo', SLIB = { dirs: new Map(), files: new Map(), lbl: new Map(), p: null };
const isSite = p => p === SITE_ROOT || String(p || '').startsWith(SITE_ROOT + '/');
function slibLoad() {
  if (SLIB.p) return SLIB.p;
  SLIB.p = (async () => {
    const LOC = !/^https?:$/.test(location.protocol); /* 1.728 : version hors ligne (file://) : catalogue et fichiers chargés comme scripts (bibliotheque/local, fait par tools/biblio-local.js) */
    try {
      let c; if (LOC) { if (!window.COPO_SLIB_CAT) await slibScript('bibliotheque/local/catalogue.js'); c = window.COPO_SLIB_CAT; if (!c) return false; } else { const r = await fetch('bibliotheque/catalogue.json', { cache: 'no-cache' }); if (!r.ok) return false; c = await r.json(); } const root = { dirs: [], files: [] }; SLIB.dirs.set(SITE_ROOT, root);
      for (const t of c.categories || []) { const tp = SITE_ROOT + '/' + t.id, td = { dirs: [], files: [] }; root.dirs.push(t.id); SLIB.lbl.set(tp, t); SLIB.dirs.set(tp, td);
        for (const sc of t.sous || []) { const sp = tp + '/' + sc.id, fl = []; td.dirs.push(sc.id); SLIB.lbl.set(sp, sc); SLIB.dirs.set(sp, { dirs: [], files: fl });
          for (const e of sc.elements || []) { const name = e.nom + ((e.fichier.match(/\.[^.]+$/) || [''])[0]), path = sp + '/' + name; if (LOC && !(e.n >= 0)) continue; fl.push({ name, path }); SLIB.files.set(path, { url: 'bibliotheque/' + e.fichier, js: LOC ? 'bibliotheque/local/f/' + e.n + '.js' : '', n: e.n, th: e.apercu ? 'bibliotheque/' + e.apercu : '' }); } } }
      return root.dirs.length > 0;
    } catch { return false; }
  })();
  return SLIB.p;
}
const slibLabel = p => { if (p === SITE_ROOT) return tr('Bibliothèque COPO'); const l = SLIB.lbl.get(p); return l ? (l[LANG] || l.fr) : dlBase(p); };
const dlName = p => isSite(p) ? slibLabel(p) : dlBase(p);
const slibRO = () => { throw new Error(tr('La bibliothèque COPO est en lecture seule : copiez l’élément dans « Ma bibliothèque » pour le modifier.')); };
// liste d'un dossier : { dirs: [noms], files: [{ name, path }] }
async function dlList(path) {
  if (isSite(path)) { await slibLoad(); const d = SLIB.dirs.get(path); if (!d) throw new Error(tr('Dossier introuvable.')); return { dirs: [...d.dirs], files: d.files.map(f => ({ ...f })) }; }
  if (DLIB.mode() === 'dir') { const h = await dlDirH(path), dirs = [], files = []; for await (const [n, e] of h.entries()) { if (n.startsWith('.')) continue; if (e.kind === 'directory') dirs.push(n); else if (DLIB_EXT.test(n)) files.push({ name: n, path: dlJoin(path, n) }); } return { dirs: dirs.sort((a, b) => a.localeCompare(b)), files: files.sort((a, b) => a.name.localeCompare(b.name)) }; }
  const all = await dlTx('files', 'readonly', st => st.getAll()) || [], ds = await dlTx('dirs', 'readonly', st => st.getAll()) || [], dirs = new Set(), files = [];
  for (const d of ds) if (dlParent(d.path) === path && d.path) dirs.add(dlBase(d.path));
  for (const f of all) { const par = dlParent(f.path); if (par === path) files.push({ name: dlBase(f.path), path: f.path }); else if (par.startsWith(path ? path + '/' : '')) { const rest = par.slice(path ? path.length + 1 : 0); if (rest) dirs.add(rest.split('/')[0]); } }
  return { dirs: [...dirs].sort((a, b) => a.localeCompare(b)), files: files.sort((a, b) => a.name.localeCompare(b.name)) };
}
function slibScript(src) { return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = () => { sc.remove(); res(); }; sc.onerror = () => { sc.remove(); rej(new Error(tr('Fichier indisponible.'))); }; document.head.appendChild(sc); }); }
const SLIB_JS = new Map(); window.COPO_SLIB_PUT = (n, d) => { SLIB_JS.set(n, d); };
function slibDataBlob(u) { const i = u.indexOf(','), head = u.slice(5, i), type = head.split(';')[0] || 'application/octet-stream'; if (/;base64$/.test(head)) { const b = atob(u.slice(i + 1)), a = new Uint8Array(b.length); for (let k = 0; k < b.length; k++) a[k] = b.charCodeAt(k); return new Blob([a], { type }); } return new Blob([decodeURIComponent(u.slice(i + 1))], { type }); }
async function dlRead(path) { if (isSite(path)) { const f = SLIB.files.get(path); if (!f) throw new Error(tr('Fichier introuvable.')); if (f.js) { if (!SLIB_JS.has(f.n)) await slibScript(f.js); const d = SLIB_JS.get(f.n); if (!d) throw new Error(tr('Fichier indisponible.')); SLIB_JS.delete(f.n); return slibDataBlob(d); } const r = await fetch(f.url); if (!r.ok) throw new Error(tr('Fichier indisponible : vérifiez la connexion.')); return r.blob(); } if (DLIB.mode() === 'dir') { const h = await dlDirH(dlParent(path)); return (await h.getFileHandle(dlBase(path))).getFile(); } const r = await dlTx('files', 'readonly', st => st.get(path)); if (!r) throw new Error(tr('Fichier introuvable.')); return r.blob; }
async function dlWrite(path, blob) { if (isSite(path)) slibRO(); if (DLIB.mode() === 'dir') { const h = await dlDirH(dlParent(path), true), fh = await h.getFileHandle(dlBase(path), { create: true }), w = await fh.createWritable(); await w.write(blob); await w.close(); return; } await dlTx('files', 'readwrite', st => st.put({ path, blob, ts: Date.now() })); }
async function dlMk(path) { if (isSite(path)) slibRO(); if (DLIB.mode() === 'dir') { await dlDirH(path, true); return; } await dlTx('dirs', 'readwrite', st => st.put({ path })); }
async function dlDel(path, isDir) { if (isSite(path)) slibRO(); if (DLIB.mode() === 'dir') { const h = await dlDirH(dlParent(path)); await h.removeEntry(dlBase(path), { recursive: !!isDir }); return; }
  if (!isDir) { await dlTx('files', 'readwrite', st => st.delete(path)); return; } const all = await dlTx('files', 'readonly', st => st.getAll()) || [], ds = await dlTx('dirs', 'readonly', st => st.getAll()) || [], pre = path + '/';
  await dlTx('files', 'readwrite', st => { for (const f of all) if (f.path.startsWith(pre)) st.delete(f.path); }); await dlTx('dirs', 'readwrite', st => { for (const d of ds) if (d.path === path || d.path.startsWith(pre)) st.delete(d.path); }); }
async function dlUnique(path) { const { files, dirs } = await dlList(dlParent(path)), names = new Set([...files.map(f => f.name.toLowerCase()), ...dirs.map(d => d.toLowerCase())]), b = dlBase(path), m = /^(.*?)(\.[^.]+)?$/.exec(b); let n = b, k = 2; while (names.has(n.toLowerCase())) n = m[1] + ' (' + k++ + ')' + (m[2] || ''); return dlJoin(dlParent(path), n); }
async function dlibPickDir() { if (!window.showDirectoryPicker) { toast(tr('Ce navigateur ne permet pas d’utiliser un dossier de l’ordinateur (Firefox ; dans Brave, activez brave://flags/#file-system-access-api) : la bibliothèque reste dans le navigateur. Pour garder la configuration hors du navigateur : Paramètres › Sauvegarde, Exporter la configuration.')); return false; } try { const h = await showDirectoryPicker({ id: 'copo-dlib', mode: 'readwrite', startIn: 'documents' }); await dlMetaSet('dir', h); LS.set('copo.dlibMode', 'dir'); DLB.cur = ''; DLB.open = new Set(['']); toast(trf('Bibliothèque : dossier « {d} ».', { d: h.name })); if (typeof confDirCheck === 'function') setTimeout(confDirCheck, 300); return true; } catch (e) { return false; } }
async function dlibCfgSync() { const m = DLIB.mode(), h = await dlMetaGet('dir'), sel = $('#cfgDlibMode'); if (sel) sel.value = m; const row = $('#cfgDlibDirRow'); if (row) row.hidden = m !== 'dir'; const d = $('#cfgDlibDir'); if (d) d.textContent = h ? trf('Dossier : {d}', { d: h.name }) : tr('Aucun dossier choisi.'); const w = $('#dlibWhere'); if (w) w.textContent = m === 'dir' ? (h ? trf('Dossier : {d}', { d: h.name }) : '') : tr('Dans ce navigateur');  if (typeof cfgConfSync === 'function') cfgConfSync(); }
function dlibThSync() { const g = $('#dlibGrid'); if (g) g.style.setProperty('--th', (LS.get('copo.dlibTh') || '132') + 'px'); }
async function dlibOpen() { closeMenus && closeMenus(); $('#dlib').hidden = false; dlibThSync(); dlibCfgSync(); await dlibRender(); }
const DLI = { site: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/><path d="M7 8h2M15 8h2"/>', dir: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>', del: '<path d="M6 6l12 12M18 6 6 18"/>' };
async function dlibRender() {
  const tree = $('#dlibTree'), grid = $('#dlibGrid'), info = $('#dlibInfo'), q = ($('#dlibSearch').value || '').trim().toLowerCase(); for (const u of DLB.urls) URL.revokeObjectURL(u); DLB.urls = [];
  try {
    // arbre des dossiers
    tree.innerHTML = ''; const walk = async (path, dep) => { const { dirs } = await dlList(path); for (const d of dirs) { const p = dlJoin(path, d), op = DLB.open.has(p), li = document.createElement('li'); li.className = 'grp' + (DLB.cur === p ? ' on' : ''); li.style.paddingLeft = (6 + dep * 14) + 'px'; li.innerHTML = '<span class="tw">' + (op ? '▾' : '▸') + '</span><svg viewBox="0 0 24 24">' + DLI.dir + '</svg><span data-notr></span>'; li.lastChild.textContent = dlName(p); li.onclick = e => { if (e.target.classList.contains('tw')) { op ? DLB.open.delete(p) : DLB.open.add(p); } else { DLB.cur = p; DLB.open.add(p); DLB.sel = null; } dlibRender(); }; tree.appendChild(li); if (op) await walk(p, dep + 1); } };
    { const li = document.createElement('li'); li.className = 'grp' + (DLB.cur === '' ? ' on' : ''); li.innerHTML = '<svg viewBox="0 0 24 24">' + '<path d="M5 4v16M9 4v16M13 4v16"/><path d="M16.5 4.5l3.5 15"/>' + '</svg><span></span>'; li.lastChild.textContent = tr('Ma bibliothèque'); li.onclick = () => { DLB.cur = ''; DLB.sel = null; dlibRender(); }; tree.appendChild(li); }
    let uErr = null; try { await walk('', 1); } catch (e) { uErr = e; tree.lastChild.classList.add('err'); tree.lastChild.title = tr('Dossier de la bibliothèque inaccessible'); } // dossier de l'ordinateur pas (encore) autorisé : la bibliothèque COPO reste disponible
    if (uErr && !isSite(DLB.cur) && !DLB.uErrShown && await slibLoad()) { DLB.cur = SITE_ROOT; DLB.open.add(SITE_ROOT); DLB.sel = null; } DLB.uErrShown = !!uErr;
    if (await slibLoad()) { const p = SITE_ROOT, op = DLB.open.has(p), li = document.createElement('li'); li.className = 'grp slib' + (DLB.cur === p ? ' on' : ''); li.innerHTML = '<span class="tw">' + (op ? '▾' : '▸') + '</span><svg viewBox="0 0 24 24">' + DLI.site + '</svg><span></span>'; li.lastChild.textContent = tr('Bibliothèque COPO'); li.title = tr('Dessins et reliefs libres fournis avec COPO (lecture seule)'); li.onclick = e => { if (e.target.classList.contains('tw')) { op ? DLB.open.delete(p) : DLB.open.add(p); } else { DLB.cur = p; DLB.open.add(p); DLB.sel = null; } dlibRender(); }; tree.appendChild(li); if (op) await walk(p, 1); }
    else if (isSite(DLB.cur)) { DLB.cur = ''; DLB.sel = null; }
    const ro = isSite(DLB.cur); for (const a of ['dlibMkdir', 'dlibAddFiles', 'dlibAddDir', 'dlibSaveCur']) { const b = $('[data-act="' + a + '"]'); if (b) b.disabled = ro; } $('#dlibCopy').hidden = !ro;
    // contenu du dossier ouvert
    if (uErr && !isSite(DLB.cur)) { const h = await dlMetaGet('dir'); grid.innerHTML = '<div class="dlerr"><p>' + escHtml(h ? trf('COPO n’a plus l’autorisation d’ouvrir le dossier « {d} » de votre bibliothèque (le navigateur la redemande après chaque redémarrage).', { d: h.name }) : tr('Aucun dossier choisi pour votre bibliothèque.')) + '</p><div class="row">' + (h ? '<button class="primary" data-act="dlibGrant">' + escHtml(trf('Autoriser l’accès à « {d} »', { d: h.name })) + '</button>' : '') + '<button data-act="dlibPickDir">' + escHtml(tr('Choisir un autre dossier…')) + '</button><button data-act="dlibIdb">' + escHtml(tr('Garder la bibliothèque dans ce navigateur')) + '</button></div></div>'; info.textContent = tr('La bibliothèque COPO, plus bas dans la liste, reste disponible.'); $('#dlibUse').disabled = $('#dlibCopy').disabled = true; return; }
    const { dirs, files } = await dlList(DLB.cur); grid.innerHTML = '';
    if (DLB.cur) { const c = document.createElement('button'); c.type = 'button'; c.className = 'dlcard dir'; c.innerHTML = '<span class="th"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></span><span>' + escHtml(tr('Dossier parent')) + '</span>'; c.onclick = () => { DLB.cur = dlParent(DLB.cur); DLB.sel = null; dlibRender(); }; grid.appendChild(c); }
    for (const d of dirs) { const p = dlJoin(DLB.cur, d), dn = dlName(p); if (q && !dn.toLowerCase().includes(q)) continue; const c = document.createElement('button'); c.type = 'button'; c.className = 'dlcard dir'; c.innerHTML = '<span class="th"><svg viewBox="0 0 24 24">' + DLI.dir + '</svg></span><span data-notr></span>' + (ro ? '' : '<span class="dx" role="button" title="' + escHtml(tr('Supprimer le dossier et son contenu')) + '"><svg viewBox="0 0 24 24">' + DLI.del + '</svg></span>'); c.children[1].textContent = dn; c.onclick = e => { if (e.target.closest('.dx')) { dlibDelete(p, true); return; } DLB.cur = p; DLB.open.add(p); DLB.sel = null; dlibRender(); }; grid.appendChild(c); }
    let n = 0; for (const f of files) { if (q && !f.name.toLowerCase().includes(q)) continue; n++; const c = document.createElement('button'); c.type = 'button'; c.className = 'dlcard' + (DLB.sel === f.path ? ' on' : ''); c.title = f.name; c.innerHTML = '<span class="th' + (ro ? ' site' : '') + '"></span><span data-notr></span>' + (ro ? '' : '<span class="dx" role="button" title="' + escHtml(tr('Supprimer')) + '"><svg viewBox="0 0 24 24">' + DLI.del + '</svg></span>'); c.children[1].textContent = f.name.replace(/\.[^.]+$/, '');
      c.onclick = e => { if (e.target.closest('.dx')) { dlibDelete(f.path, false); return; } DLB.sel = f.path; $$('#dlibGrid .dlcard').forEach(x => x.classList.toggle('on', x === c)); $('#dlibUse').disabled = $('#dlibCopy').disabled = false; };
      c.ondblclick = () => { if (LS.get('copo.dlibDbl') !== '0') dlibUse(f.path, true); }; grid.appendChild(c); dlibThumb(f, c.firstChild); }
    $('#dlibUse').disabled = $('#dlibCopy').disabled = !DLB.sel || !files.some(f => f.path === DLB.sel);
    info.textContent = ro && !files.length ? tr('Dessins et reliefs libres fournis avec COPO, rangés par catégorie. Ouvrez un dossier.') : !dirs.length && !files.length ? tr('Dossier vide : ajoutez des fichiers ou un dossier, ou enregistrez le dessin en cours.') : trf('{n} fichier(s). Cliquez un aperçu puis « Ajouter au dessin » (ou double-cliquez).', { n });
  } catch (e) { grid.innerHTML = ''; info.textContent = e.message || String(e); }
}
async function dlibThumb(f, box) { const ext = (f.name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
  if (isSite(f.path)) { const s = SLIB.files.get(f.path); if (s && s.th) { const im = new Image(); im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; im.src = s.th; box.appendChild(im); return; } }
  try { if (DLIB_IMG.test(f.name) || ext === 'svg') { let b = await dlRead(f.path); if (ext === 'svg') { let t = await b.text(); t = t.replace(/(<svg[^>]*>)/i, '$1<style>*{vector-effect:non-scaling-stroke}path,line,polyline,polygon,circle,ellipse,rect{stroke-width:1.4px}</style>'); b = new Blob([t], { type: 'image/svg+xml' }); } const u = URL.createObjectURL(b); DLB.urls.push(u); const im = new Image(); im.alt = ''; im.src = u; box.appendChild(im); return; } } catch { }
  box.innerHTML = '<b>' + escHtml(ext.toUpperCase()) + '</b>'; }
async function dlibDelete(path, isDir) { const b = dlBase(path); if (!confirm(trf(isDir ? 'Supprimer le dossier « {n} » et tout son contenu ?' : 'Supprimer « {n} » de la bibliothèque ?', { n: b }))) return; try { await dlDel(path, isDir); if (DLB.sel === path) DLB.sel = null; if (isDir && (DLB.cur === path || DLB.cur.startsWith(path + '/'))) DLB.cur = dlParent(path); dlibRender(); } catch (e) { toast(e.message || String(e)); } }
async function dlibMkdir() { if (isSite(DLB.cur)) { toast(tr('La bibliothèque COPO est en lecture seule.')); return; } const n = (prompt(tr('Nom du nouveau dossier :'), tr('Nouveau dossier')) || '').trim().replace(/[\\/:*?"<>|]/g, '-'); if (!n) return; try { const p = await dlUnique(dlJoin(DLB.cur, n)); await dlMk(p); DLB.open.add(DLB.cur); DLB.cur = p; dlibRender(); } catch (e) { toast(e.message || String(e)); } }
async function dlibAddFiles(list, keepTree) { if (isSite(DLB.cur)) { toast(tr('La bibliothèque COPO est en lecture seule.')); return; } let n = 0; try { for (const f of list) { if (!DLIB_EXT.test(f.name)) continue; const rel = keepTree && f.webkitRelativePath ? f.webkitRelativePath : f.name, p = await dlUnique(dlJoin(DLB.cur, rel.split('/').map(x => x.replace(/[\\:*?"<>|]/g, '-')).join('/'))); if (keepTree) for (let d = dlParent(p); d && d !== DLB.cur; d = dlParent(d)) await dlMk(d); await dlWrite(p, f); n++; } } catch (e) { toast(e.message || String(e)); } toast(trf('{n} fichier(s) ajouté(s) à la bibliothèque.', { n })); dlibRender(); }
// ajouter un fichier de la bibliothèque au dessin
async function dlibUse(path, close) { if (!path) return; try { const b = await dlRead(path), name = dlBase(path), f = new File([b], name, { type: b.type || (DLIB_IMG.test(name) ? 'image/' + name.split('.').pop().toLowerCase().replace('jpg', 'jpeg') : '') });
  if (DLIB_IMG.test(name)) { if (curTab !== 'dessin') setTab('dessin'); await insertImageFile(f); }
  else if (/\.(pdf|ai)$/i.test(name)) await importPdfFile(f);
  else importVecText(await b.text(), f);
  if (close) $('#dlib').hidden = true; } catch (e) { toast(e.message || String(e)); } }
// copier un élément de la bibliothèque COPO dans « Ma bibliothèque » (mêmes dossiers, noms lisibles)
async function dlibCopy() { const p = DLB.sel; if (!p || !isSite(p)) return; try { const segs = p.split('/'), dirs = []; for (let i = 2; i < segs.length; i++) dirs.push(slibLabel(segs.slice(0, i).join('/')).replace(/[\\/:*?"<>|]/g, '-')); let d = ''; for (const x of dirs) { d = dlJoin(d, x); await dlMk(d); } const dst = await dlUnique(dlJoin(d, dlBase(p))); await dlWrite(dst, await dlRead(p)); toast(trf('« {n} » copié dans Ma bibliothèque.', { n: dlBase(dst).replace(/\.[^.]+$/, '') })); } catch (e) { toast(e.message || String(e)); } }
// enregistrer le dessin en cours (ou la sélection) en SVG dans le dossier ouvert
function dlibSaveAsk() { if (isSite(DLB.cur)) { toast(tr('La bibliothèque COPO est en lecture seule.')); return; } const has = S.shapes.some(shown); if (!has) { toast(tr('Aucun vecteur à enregistrer.')); return; } const b = $('#dlibName'); b.hidden = false; const i = $('#dlibNameIn'); i.value = ((S.meta && S.meta.name) || tr('Dessin')) + (S.sel.size ? ' – ' + tr('sélection') : ''); i.focus(); i.select(); }
async function dlibSaveCur() { const nm = ($('#dlibNameIn').value || '').trim().replace(/[\\/:*?"<>|]/g, '-') || tr('Dessin'), svg = svgString(S.sel.size > 0); if (!svg) return; try { const p = await dlUnique(dlJoin(DLB.cur, nm + '.svg')); await dlWrite(p, new Blob([svg], { type: 'image/svg+xml' })); $('#dlibName').hidden = true; DLB.sel = p; toast(trf('« {n} » enregistré dans la bibliothèque.', { n: dlBase(p) })); dlibRender(); } catch (e) { toast(e.message || String(e)); } }
// exporter / importer toute la bibliothèque (un fichier .copolib)
async function dlibCollect() { const out = { copolib: 1, dirs: [], files: [] }, walk = async path => { const { dirs, files } = await dlList(path); for (const d of dirs) { const p = dlJoin(path, d); out.dirs.push(p); await walk(p); } for (const f of files) { const b = await dlRead(f.path), u = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); }); out.files.push({ path: f.path, data: u }); } }; await walk(''); return out; }
async function dlibExport() { try { const out = await dlibCollect(); if (!out.files.length && !out.dirs.length) { toast(tr('La bibliothèque est vide.')); return; } saveFile('ma-bibliotheque.copolib', JSON.stringify(out), tr('Bibliothèque COPO')); } catch (e) { toast(e.message || String(e)); } }
async function dlibImportLib(txt) { const o = JSON.parse(txt); if (!o || !o.copolib || !Array.isArray(o.files)) throw new Error(tr('Ce fichier n’est pas une bibliothèque COPO.')); let n = 0; toast(trf('Import de {n} fichier(s)…', { n: o.files.length })); DLB.cur = ''; DLB.sel = null; for (const d of o.dirs || []) await dlMk(d); for (const f of o.files) { const r = await fetch(f.data), b = await r.blob(), p = await dlUnique(f.path); for (let d = dlParent(p); d; d = dlParent(d)) await dlMk(d); await dlWrite(p, b); n++; } toast(trf('{n} fichier(s) importé(s) dans la bibliothèque.', { n })); dlibRender(); }
$('#dlibFiles').addEventListener('change', e => { const l = [...e.target.files]; e.target.value = ''; dlibAddFiles(l, false); });
$('#dlibDirIn').addEventListener('change', e => { const l = [...e.target.files]; e.target.value = ''; dlibAddFiles(l, true); });
$('#dlibLibIn').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await dlibImportLib(await f.text()); } catch (er) { toast(er.message || String(er)); } });
$('#dlibSearch').addEventListener('input', () => dlibRender());
$('#dlibNameIn').addEventListener('keydown', e => { if (e.key === 'Enter') dlibSaveCur(); else if (e.key === 'Escape') { e.stopPropagation(); $('#dlibName').hidden = true; } });
$('#dlib').addEventListener('pointerdown', e => { if (e.target.id === 'dlib') $('#dlib').hidden = true; });
// ---------- plein écran ----------
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
const fsOk = () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen) && (document.fullscreenEnabled !== false || document.webkitFullscreenEnabled);
function fsToggle() {
  const d = document.documentElement;
  try { if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document); else { const r = (d.requestFullscreen || d.webkitRequestFullscreen).call(d); if (r && r.catch) r.catch(() => toast(tr('Le plein écran n’est pas disponible ici.'))); } } catch (e) { toast(tr('Le plein écran n’est pas disponible ici.')); }
}
function fsSync() { const on = !!fsEl(); document.documentElement.classList.toggle('isfs', on); const b = $('#fsBtn'); if (b) { const t = tr(on ? 'Quitter le plein écran (Échap)' : 'Plein écran'); b.title = t; b.setAttribute('aria-label', t); b.setAttribute('aria-pressed', on); } const m = $('#fsMenu'); if (m) m.textContent = tr(on ? 'Quitter le plein écran' : 'Plein écran'); }
document.addEventListener('fullscreenchange', fsSync); document.addEventListener('webkitfullscreenchange', fsSync);
if (!fsOk()) { const w = document.querySelector('.fsw'); if (w) w.hidden = true; const m = $('#fsMenu'); if (m) m.hidden = true; }
// ---------- fenêtres flottantes (réglages des parcours et des outils) ----------
function fwOpen(id, anchor) { if (id === 'tpWin') setTimeout(() => { if (typeof rvReq === 'function') rvReq(); }, 0);
  const w = $('#' + id); if (!w.hidden) return;
  if (anchor) { w.hidden = false; const r = w.getBoundingClientRect(), a = anchor.getBoundingClientRect(); w.style.left = Math.max(4, Math.min(a.right - r.width, innerWidth - r.width - 4)) + 'px'; w.style.top = Math.max(4, a.top - r.height - 8) + 'px'; return; } // fenêtre posée juste au-dessus du bouton qui l'ouvre
  let pos = null; try { pos = JSON.parse(LS.get('copo.fwin2.' + id) || 'null'); } catch { }
  const pr = document.querySelector('.panel').getBoundingClientRect();
  w.hidden = false; const r = w.getBoundingClientRect();
  let x = pos ? pos.x : pr.right + 10, y = pos ? pos.y : pr.top + 4;
  x = Math.max(4, Math.min(x, innerWidth - r.width - 4)); y = Math.max(4, Math.min(y, innerHeight - 80));
  w.style.left = x + 'px'; w.style.top = y + 'px';
}
function fwClose(id) { const w = $('#' + id); if (w) w.hidden = true; if (id === 'tpWin') { if (S.tpRels) S.tpRels.clear(); draw(); if (typeof rvReq === 'function') rvReq(); } }
document.querySelectorAll('.fwin-head').forEach(h => h.addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return; const w = h.parentElement, r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; h.setPointerCapture(e.pointerId);
  const mv = ev => { const x = Math.max(4, Math.min(ev.clientX - dx, innerWidth - r.width - 4)), y = Math.max(4, Math.min(ev.clientY - dy, innerHeight - 40)); w.style.left = x + 'px'; w.style.top = y + 'px'; };
  const up = () => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); try { LS.set('copo.fwin2.' + w.id, JSON.stringify({ x: parseFloat(w.style.left), y: parseFloat(w.style.top) })); } catch { } };
  h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
}));
function tpNew(type) {
  setTab('parcours'); S.editTp = null; S.activeTp = null; const f = newForm(); f.type = type; S.tpRels = new Set(type === 'profile' && S.relSel ? [S.relSel] : []);
  const os = selShapes(); if (type === 'profile' && os.length && os.every(x => !x.closed)) f.side = 'on';
  if (type !== 'profile') f.depth = 6;
  if (type === 'thread') { const t = S.tools.find(t => t.type === 'thread'); if (t) f.toolId = t.id; f.depth = 10; }
  if (type === 'relief') { const fl = relToolDef(false); if (fl) f.toolId = fl.id; }
  if (type === 'vcarve') { f.depth = 0; const v = S.tools.find(t => t.type === 'v'); if (v) f.toolId = v.id; }
  if (type === 'chamfer') { const v = S.tools.find(t => t.type === 'v') || S.tools.find(t => CH_TOOLS.includes(t.type)); if (v) f.toolId = v.id; }
  if (type === 'moulding') { const v = S.tools.find(t => t.type === 'ball') || S.tools.find(t => t.type === 'taper'); if (v) f.toolId = v.id; }
  if (type === 'profile' && S.tpRels.size) { const d = tpRelDepth(S.tpRels); if (d) f.depth = d; }
  S.form = f; renderForm(); renderTpList(); draw(); fwOpen('tpWin');
}
/* 1.615 : fiche de chaque opération (survol des boutons « Nouveau parcours ») : schéma, à quoi elle sert, ce qu'il faut, fraise conseillée, mode d'emploi, astuce. Textes en français, traduits par l'observateur de la page. */
const TPINFO = {
  profile: { n: 'Profil', fig: () => FIG.profDepth(), d: 'Découpe ou contourne les vecteurs : à l’extérieur pour garder la pièce, à l’intérieur pour évider, ou sur la ligne.', need: 'Vecteurs fermés ou ouverts.', tool: 'Fraise droite ; fraise en V pour graver sur la ligne.', how: 'Sélectionnez les vecteurs, choisissez le côté et la profondeur, et des ponts d’attache pour détourer.', tip: 'Détourez en dernier : la pièce reste tenue pendant les autres usinages.' },
  pocket: { n: 'Poche', fig: () => FIG.strat('rings'), d: 'Vide l’intérieur des formes fermées jusqu’à la profondeur choisie, en spirale ou en lignes parallèles.', need: 'Vecteurs fermés ; une forme dans une autre fait un îlot.', tool: 'Fraise droite.', how: 'Sélectionnez les formes, choisissez la stratégie, la profondeur et le pas latéral.', tip: 'Videz à la grosse fraise, puis reprenez les coins à la petite : bien plus rapide.' },
  vcarve: { n: 'V-carve', fig: () => FIG.vDepth(true), d: 'Grave en V : la profondeur suit la largeur du tracé, pour des lettres et des motifs aux angles vifs.', need: 'Vecteurs fermés (lettres, motifs).', tool: 'Fraise en V (60° ou 90°).', how: 'Sélectionnez les formes, choisissez la fraise en V et, au besoin, une profondeur maximale.', tip: 'Avec une profondeur maximale, ajoutez une fraise de dégagement : les fonds plats sont vidés plus vite.' },
  drill: { n: 'Perçage', fig: () => FIG.drill(true), d: 'Perce un trou au centre de chaque forme fermée, d’un trait ou avec débourrage.', need: 'Cercles ou formes fermées aux emplacements des trous.', tool: 'Foret ; ou fraise droite pour percer en hélice.', how: 'Sélectionnez les cercles, réglez la profondeur et le débourrage.', tip: 'Pour un trou débouchant, ajoutez la longueur de la pointe du foret.' },
  thread: { n: 'Filetage', fig: () => FIG.thread(false), d: 'Taraude un trou ou file une vis autour d’un cylindre.', need: 'Cercles au diamètre nominal (8 pour M8).', tool: 'Fraise à fileter.', how: 'Sélectionnez les cercles, choisissez intérieur ou extérieur, le pas et la longueur filetée.', tip: 'Dans le bois, un petit jeu radial aide la vis à entrer sans forcer.' },
  chamfer: { n: 'Chanfrein', fig: () => FIG.chamfer(), d: 'Chanfreine le bord supérieur des pièces ou des trous, avec la largeur de votre choix.', need: 'Vecteurs fermés : bords des pièces ou des trous.', tool: 'Fraise en V.', how: 'Sélectionnez les vecteurs, choisissez le bord (pièce ou trou), la largeur du chanfrein et le dégagement de la pointe.', tip: 'Le dégagement fait passer la pointe sous le bas du chanfrein : la face sort nette, sans marche en bas.' },
  relief: { n: 'Relief', fig: () => FIG.relf('rlFinish'), d: 'Usine les reliefs 3D (images en niveaux de gris, STL) : ébauche, finition ou détourage.', need: 'Un relief, ajouté dans l’onglet Relief.', tool: 'Fraise droite pour l’ébauche ; hémisphérique ou en V pour la finition.', how: 'Choisissez l’opération et les reliefs, puis la stratégie.', tip: 'Laissez une surépaisseur à l’ébauche : la finition enlève alors une épaisseur régulière.' },
};
(function tpCardInit() {
  const card = document.createElement('div'); card.className = 'tpcard'; card.hidden = true; card.setAttribute('role', 'tooltip'); document.body.appendChild(card); let tm = 0;
  const sec = (h, t) => '<h5>' + h + '</h5><p>' + t + '</p>', hide = () => { clearTimeout(tm); card.hidden = true; };
  const show = b => { const k = b.dataset.newtp, I = TPINFO[k]; if (!I) return;
    card.innerHTML = '<div class="tpc-h">' + (ICO['type_' + k] || '') + '<b>' + I.n + '</b></div><div class="tpc-fig">' + I.fig() + '</div><p>' + I.d + '</p>' + sec('Ce qu’il faut', I.need) + sec('Fraise conseillée', I.tool) + sec('Mode d’emploi', I.how) + '<p class="tpc-tip"><b>Astuce</b> : ' + I.tip + '</p>';
    card.hidden = false; const pr = (b.closest('.pane') || b).getBoundingClientRect(), br = b.getBoundingClientRect(), h = card.offsetHeight, w = card.offsetWidth;
    let x = pr.right + 10; if (x + w > innerWidth - 8) x = Math.max(8, br.left - w - 10); card.style.left = x + 'px'; card.style.top = Math.max(8, Math.min(innerHeight - h - 8, br.top - 30)) + 'px'; };
  document.querySelectorAll('#tpNew [data-newtp]').forEach(b => { b.addEventListener('pointerenter', e => { if (e.pointerType === 'touch') return; clearTimeout(tm); tm = setTimeout(() => show(b), card.hidden ? 350 : 60); }); b.addEventListener('pointerleave', hide); b.addEventListener('click', hide); });
})();
document.querySelectorAll('#tpNew [data-newtp]').forEach(b => { b.insertAdjacentHTML('afterbegin', ICO['type_' + b.dataset.newtp] || ''); b.onclick = () => tpNew(b.dataset.newtp); });

/* 1.632 : barres de la vue 2D repliées : l'aimant et l'œil seuls ; survol = la barre se déplie par-dessus la vue (clic sur l'œil = la garder ouverte) ; au doigt, un appui l'ouvre */
function stgOpen(g, on) { g.classList.toggle('open', on); const h = g.querySelector('.stg-h'); if (h) h.setAttribute('aria-expanded', on); }
$$('.stfold').forEach(g => { let t = 0; const set = (on, ms) => { clearTimeout(t); t = setTimeout(() => { if (!on && (g.classList.contains('pin') || g.contains(document.activeElement) && document.activeElement.tagName === 'SELECT')) return; stgOpen(g, on); }, ms); };
  g.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') set(true, 150); });
  g.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') set(false, 400); });
  g.addEventListener('focusin', () => set(true, 0)); g.addEventListener('focusout', () => setTimeout(() => { if (!g.contains(document.activeElement)) set(false, 0); }, 0));
  g.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || g.classList.contains('open')) return; const h = e.target.closest('.stg-h, [data-tgl="snapAll"]'); if (h) { e.preventDefault(); e.stopPropagation(); stgOpen(g, true); g.dataset.tapOpen = '1'; } }, true);
  g.addEventListener('click', e => { if (g.dataset.tapOpen) { delete g.dataset.tapOpen; e.preventDefault(); e.stopPropagation(); } }, true); });
document.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; $$('.stfold.open').forEach(g => { if (!g.contains(e.target) && !g.classList.contains('pin')) stgOpen(g, false); }); });

/* 1.730 (issue 127) : cadre de sélection attaché au dessin : son coin de départ suit le zoom et le déplacement de la vue */
function bandSync(D) { if (D && D.w0) { D.sx0 = sx(D.w0[0]); D.sy0 = sy(D.w0[1]); } }
/* 1.738 (audit) : « Aller au panneau » : le focus va au premier champ ou bouton de l'onglet ouvert (sans ce lien, ~40 Tab pour y arriver) */
$('#skipPanel').addEventListener('click', e => { e.preventDefault(); const pn = document.querySelector('.panel .pane:not([hidden])') || document.querySelector('.panel'); const f = pn && [...pn.querySelectorAll('button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')].find(x => !x.disabled && x.offsetParent !== null); if (f) f.focus(); });
