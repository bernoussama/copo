// COPO — démarrage, bulles, accueil, import PDF, paramètres, bibliothèque de machines, type de projet
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ===== croix de fermeture et formulaire de parcours dans le panneau =====
function peekSet(pane, on) { if (!pane) return; pane.classList.toggle('peek', !!on); const b = pane.querySelector('.peektab'); if (b) { b.setAttribute('aria-expanded', !!on); const t = on ? tr('Masquer') : (pane.dataset.pane === 'dessin' ? tr('Afficher les outils de dessin') : tr('Afficher les opérations et la liste des parcours')); b.title = t; b.setAttribute('aria-label', t); } }
(() => {
  document.querySelectorAll('.peektab').forEach(b => {
    const pane = b.closest('.pane'), zone = pane.dataset.pane === 'dessin' ? [b, pane.querySelector('#dgrid')] : [b, ...pane.querySelectorAll(':scope > section.blk')]; let t = 0;
    const open = () => { clearTimeout(t); if (pane.classList.contains('setm')) peekSet(pane, true); };
    const later = () => { clearTimeout(t); t = setTimeout(() => peekSet(pane, false), 400); };
    b.addEventListener('mouseenter', open);
    b.addEventListener('click', () => { clearTimeout(t); peekSet(pane, !pane.classList.contains('peek')); });
    zone.forEach(z => { if (!z) return; z.addEventListener('mouseenter', () => { if (pane.classList.contains('peek')) clearTimeout(t); }); z.addEventListener('mouseleave', e => { if (e.pointerType === 'touch') return; later(); }); });
    zone.slice(1).forEach(z => z && z.addEventListener('click', e => { if (e.target.closest('button,[data-tool],li')) setTimeout(() => peekSet(pane, false), 0); }));
  });
  // formulaire de parcours : intégré au panneau Parcours
  const w = $('#tpWin'), pp = document.querySelector('[data-pane="parcours"]'); if (!w || !pp) return;
  w.classList.add('docked'); w.setAttribute('role', 'region'); pp.appendChild(w);
  const sync = () => { const on = !w.hidden; pp.classList.toggle('setm', on); if (!on) { peekSet(pp, false); w.classList.remove('chgtype'); } else pp.scrollTop = 0; };
  new MutationObserver(sync).observe(w, { attributes: true, attributeFilter: ['hidden'] }); sync();
  $('#tpTypeLine').addEventListener('click', e => { if (e.target.closest('a')) { e.preventDefault(); w.classList.toggle('chgtype'); } });
  w.addEventListener('click', e => { if (e.target.closest('.seg[data-f="type"] button')) setTimeout(() => w.classList.remove('chgtype'), 0); });
})();
function relSetm() { const p = document.querySelector('[data-pane="relief"]'); if (p) p.classList.toggle('setm', !!(typeof relCur === 'function' && (relCur() || (typeof relGrpCur === 'function' && relGrpCur())))); }
{ const _rp = relPanel; relPanel = function (...a) { const r = _rp.apply(this, a); relSetm(); return r; }; }
{ const _rc = rightClick; rightClick = function () { if (!$('#tpWin').hidden) { act('tpCancel'); return; } if (S.relSel && curTab === 'relief') { act('relSetClose'); } return _rc(); }; }
function tpTypeSync() {
  const F = S.form || {}, b = document.querySelector('#tpForm .seg[data-f="type"] button[value="' + F.type + '"]'), el = $('#tpTypeLine'); if (!el) return;
  const nm = b ? b.textContent.trim() : '', tp = S.editTp && S.tps.find(x => x.id === S.editTp);
  el.innerHTML = '<span></span><a role="button" tabindex="0"></a>'; el.firstChild.textContent = tr('Type :') + ' ' + nm; el.lastChild.textContent = tr('changer');
  if (tp) $('#tpFormTitle').textContent = tp.name;
}
let vzRaf = 0;
// ---------- bulles ⓘ (.tipw > .tipi + .tipb) : position calculée à l'ouverture, au survol, au clic ou au toucher ----------
const TIP_GUIDE = [['[data-sec="text"]', 'texte', 'text'], ['[data-sec="nest"]', 'imbrication', 'nesting'], ['[data-sec="il"], [data-sec="ip"], #fb', 'lutherie', 'lutherie'], ['#box', 'boite', 'box'], ['#stDouble', 'double', 'double'], ['#machWin', 'machines', 'machines'], ['#cfg', 'param', 'settings'], ['#instDlg', 'installer', 'install'], ['#bug', 'bug', 'bug'], ['#lib', 'outils', 'tools'], ['#grad', 'graduations', 'graduations'], ['#tpWin, [data-pane="parcours"]', 'parcours', 'toolpaths'], ['[data-pane="gcode"]', 'gcode', 'gcode'], ['[data-pane="relief"]', 'relief', 'relief'], ['[data-pane="projet"]', 'brut', 'stock'], ['[data-pane="dessin"]', 'dessin', 'drawing']];
function tipMore(w) { const b = w.querySelector(':scope > .tipb'); if (!b) return; let a = b.querySelector(':scope > .tipmore'); const g = TIP_GUIDE.find(x => w.closest(x[0])); if (!g) { if (a) a.remove(); return; }
  if (!a) { a = document.createElement('a'); a.className = 'tipmore'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'En savoir plus'; b.appendChild(a); } a.href = 'guide.html#' + (LANG === 'fr' ? 'fr-' + g[1] : 'en-' + g[2]); }
function tipbPlace(w) { if (!w) return; tipMore(w); const b = w.querySelector(':scope > .tipb'), i = w.querySelector(':scope > .tipi') || w; if (!b) return; const r = i.getBoundingClientRect(), bw = Math.min(280, innerWidth - 16), h = b.offsetHeight;
  let x = w.classList.contains('tipr') ? r.right - bw + 6 : r.left - 6; x = Math.max(8, Math.min(x, innerWidth - bw - 8)); let y = r.bottom + 6; if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 6); b.style.left = x + 'px'; b.style.top = y + 'px'; }
document.addEventListener('pointerover', e => { const w = e.target.closest && e.target.closest('.tipw'); if (w && !(e.relatedTarget && w.contains(e.relatedTarget))) tipbPlace(w); }, true);
document.addEventListener('focusin', e => { const w = e.target.closest && e.target.closest('.tipw'); if (w) tipbPlace(w); });
document.addEventListener('click', e => { const i = e.target.closest && e.target.closest('.tipi'); if (!i) return; e.preventDefault(); e.stopPropagation(); if (document.activeElement === i && e.pointerType !== 'mouse') i.blur(); else { i.focus(); tipbPlace(i.closest('.tipw')); } }, true); // dans un <summary>, le clic n'ouvre pas la section
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('tipi')) document.activeElement.blur(); }, true);
document.addEventListener('scroll', () => { const a = document.activeElement; if (a && a.classList && a.classList.contains('tipi')) a.blur(); }, true);
(() => { const d = document.getElementById('vzBox'); if (!d) return; try { d.open = LS.get('copo.vzOpen') === '1'; } catch { } d.addEventListener('toggle', () => { try { LS.set('copo.vzOpen', d.open ? '1' : '0'); } catch { } if (d.open && S.imgSel) { const im = imgById(S.imgSel); if (im) vzSync(im); } }); })();

function vzSync(im) {
  const p = vzP(im), G = vzGray(im), cvs = $('#vzCv'); if (!cvs) return;
  if (!G) { $('#vzInfo').textContent = tr('Image en cours de chargement…'); const el = ensureImg(im.id); if (el && !el.complete) el.addEventListener('load', () => { if (S.imgSel === im.id) vzSync(im); }, { once: true }); return; }
  if (p.t == null) p.t = vzOtsu(G);
  const ctr = p.mode === 'ctr'; $$('#vzMode button').forEach(b => b.setAttribute('aria-pressed', b.value === (ctr ? 'ctr' : 'out'))); { const g = $('#vzGo'); if (g) g.textContent = tr(ctr ? 'Créer les lignes' : 'Créer les contours'); }
  $('#vzT').value = p.t; $('#vzL').value = p.l; { const sm = $('#vzSum'); if (sm) sm.textContent = (ctr ? tr('ligne médiane') + ' · ' : '') + trf('seuil {t} · lissage {l}', { t: p.t, l: p.l }); } $('#vzInv').checked = !!p.inv; $('#vzTv').textContent = p.t; $('#vzLv').textContent = p.l;
  cancelAnimationFrame(vzRaf); vzRaf = requestAnimationFrame(() => {
    const lines = ctr ? vzCenter(G, p.t, p.inv, p.l) : null, loops = ctr ? [] : vzTrace(G, p.t, p.inv, p.l), Wc = Math.max(80, Math.min(Math.round(cvs.parentElement.clientWidth - 22 || 280), Math.round(170 * G.W / G.H))), k = Wc / G.W, Hc = Math.round(G.H * k);
    cvs.width = Wc * devicePixelRatio; cvs.height = Hc * devicePixelRatio; cvs.style.height = Hc + 'px';
    const c = cvs.getContext('2d'); c.setTransform(devicePixelRatio * k, 0, 0, devicePixelRatio * k, 0, 0); c.fillStyle = tok('--v-white'); c.fillRect(0, 0, G.W, G.H);
    c.globalAlpha = 0.35; c.drawImage(ensureImg(im.id), 0, 0, G.W, G.H); c.globalAlpha = 1;
    c.beginPath(); for (const lp of loops) { c.moveTo(lp[0][0], lp[0][1]); for (const q of lp) c.lineTo(q[0], q[1]); c.closePath(); }
    c.fillStyle = tok('--v-trace-dim'); c.fill('evenodd'); c.lineWidth = 1.4 / k; const trace = tok('--v-trace'), traceEnd = tok('--v-trace-end'); c.strokeStyle = trace; c.stroke();
    if (lines) { c.beginPath(); for (const L of lines) { c.moveTo(L.pts[0][0], L.pts[0][1]); for (const q of L.pts) c.lineTo(q[0], q[1]); if (L.closed) c.closePath(); } c.lineWidth = 2 / k; c.lineJoin = c.lineCap = 'round'; c.strokeStyle = trace; c.stroke(); c.fillStyle = traceEnd; for (const L of lines) if (!L.closed) for (const q of [L.pts[0], L.pts[L.pts.length - 1]]) { c.beginPath(); c.arc(q[0], q[1], 2.2 / k, 0, 7); c.fill(); } }
    const nn = (lines || loops).reduce((a, lp) => a + (lp.pts || lp).length, 0); $('#vzInfo').textContent = lines ? trf('{n} traits · {m} points', { n: lines.length, m: nn }) : trf('{n} contours · {m} points', { n: loops.length, m: nn });
  });
}
function vzMake(im) {
  const p = vzP(im), G = vzGray(im); if (!G) return toast('Image pas encore chargée.');
  if (p.mode === 'ctr') { const lines = vzCenter(G, p.t ?? vzOtsu(G), p.inv, p.l); if (!lines.length) return toast('Aucun trait trouvé : ajustez le seuil ou cochez Inverser.');
    const f = imgFrame(im), map = q => f.P((q[0] / G.W - 0.5) * im.w, (0.5 - q[1] / G.H) * im.h), g = lines.length > 1 ? uid() : null; S.sel.clear(); S.imgSel = null; let n = 0;
    for (const L of lines) { if (L.pts.length < 2) continue; const sh = mkShape(vzNodes(L.pts, p.l, map, !L.closed), L.closed, { g }); if (sh) { S.sel.add(sh.id); n++; } }
    commit(); renderImgPanel(); renderSel(); draw(); return toast(trf('{n} traits créés (groupés). Vous pouvez masquer l’image.', { n })); }
  const loops = vzTrace(G, p.t ?? vzOtsu(G), p.inv, p.l); if (!loops.length) return toast('Aucun contour trouvé : ajustez le seuil ou cochez Inverser.');
  const f = imgFrame(im), map = q => f.P((q[0] / G.W - 0.5) * im.w, (0.5 - q[1] / G.H) * im.h), g = loops.length > 1 ? uid() : null;
  S.sel.clear(); S.imgSel = null; let n = 0;
  for (const lp of loops) { const sh = mkShape(vzNodes(lp, p.l, map), true, { g }); if (sh) { S.sel.add(sh.id); n++; } }
  commit(); renderImgPanel(); renderSel(); draw(); toast(trf('{n} contours créés (groupés). Vous pouvez masquer l’image.', { n }));
}
function imgSet(fn) { const im = S.imgSel && imgById(S.imgSel); if (!im) return; fn(im); commit(false); renderImgPanel(); draw(); }
function bindImgPanel() {
  const num = id => parseFloat(String($(id).value).replace(',', '.'));
  $('#imX').onchange = $('#imY').onchange = () => imgSet(im => { const q = inXY(isFinite(num('#imX')) ? num('#imX') : 0, isFinite(num('#imY')) ? num('#imY') : 0); im.x = q[0]; im.y = q[1]; });
  $('#imW').onchange = () => imgSet(im => { const v = num('#imW'); if (!(v > 0)) return; if ($('#imLockR').checked) im.h *= v / im.w; im.w = v; });
  $('#imH').onchange = () => imgSet(im => { const v = num('#imH'); if (!(v > 0)) return; if ($('#imLockR').checked) im.w *= v / im.h; im.h = v; });
  $('#imR').onchange = () => imgSet(im => { const v = num('#imR'); if (isFinite(v)) im.rot = ((v % 360) + 540) % 360 - 180; });
  $('#imO').oninput = () => { const im = S.imgSel && imgById(S.imgSel); if (!im) return; im.opacity = (+$('#imO').value) / 100; $('#imOv').textContent = $('#imO').value + ' %'; draw(); };
  $('#imO').onchange = () => commit(false);
  const vzIn = () => { const im = S.imgSel && imgById(S.imgSel); if (!im) return; const p = vzP(im); p.t = +$('#vzT').value; p.l = +$('#vzL').value; p.inv = $('#vzInv').checked; vzSync(im); };
  $('#vzT').oninput = $('#vzL').oninput = $('#vzInv').onchange = vzIn; $$('#vzMode button').forEach(b => b.onclick = () => { const im = S.imgSel && imgById(S.imgSel); if (!im) return; vzP(im).mode = b.value; commit(false); vzSync(im); }); $('#vzT').onchange = $('#vzL').onchange = () => commit(false);
  cw.addEventListener('dragover', e => { if ([...(e.dataTransfer.items || [])].some(i => i.kind === 'file')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  cw.addEventListener('drop', e => {
    const f = [...(e.dataTransfer.files || [])]; if (!f.length) return; e.preventDefault();
    const r = cv.getBoundingClientRect(), at = [wx(e.clientX - r.left), wy(e.clientY - r.top)];
    const tf = f.find(x => /\.copo-?tpl$/i.test(x.name)); if (tf) { (typeof projGuard === 'function' ? projGuard(tf.name) : Promise.resolve(true)).then(ok => ok && tf.text()).then(t => t && tplFromFile(t, tf.name)); return; }
    const pj = f.find(x => /\.(copo|json)$/i.test(x.name)); if (pj) { (typeof projGuard === 'function' ? projGuard(pj.name) : Promise.resolve(true)).then(ok => ok && pj.text()).then(t => { if (!t) return; try { openProjectText(t); setCurFile(pj.name); recentAdd(pj.name); } catch (er) { toast(er.message || 'Fichier illisible.'); } }); return; }
    const im = f.find(x => /^image\//.test(x.type) && !/svg/.test(x.type)), sv = f.find(x => /svg/.test(x.type) || /\.svg$/i.test(x.name)), pd = f.find(x => /\.(pdf|ai)$/i.test(x.name) || x.type === 'application/pdf');
    if (pd) { importPdfFile(pd); return; }
    { const m3 = f.find(x => MESH_EXT.test(x.name)); if (m3) { setTab('relief'); relImportStl(m3); return; } } /* 1.659 : modèle 3D déposé : relief */
    if (f.some(x => pcbGerberName(x.name))) { pcbOpen(f.filter(x => pcbGerberName(x.name) || /\.txt$/i.test(x.name))); return; }
    if (im) insertImageFile(im, at); else if (sv) sv.text().then(t => { try { const n = importSVG(t); commit(); renderSel(); fit(); toast(n + ' vecteur(s) importé(s).'); } catch (er) { toast(er.message); } });
    else toast('Déposez une image, un fichier SVG, PDF ou AI, ou un projet .copo.');
  });
  $('#fImg').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) insertImageFile(f); };
}
async function idbPutImg(id, src) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('images', 'readwrite'); tx.objectStore('images').put({ id, src }); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function idbGetImgs() { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction('images').objectStore('images').getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error); }); }
async function loadImgData() { try { for (const r of await idbGetImgs()) { if (r.id.startsWith('rel_')) relGrid[r.id.slice(4)] = relUnpack(r.src); else if (r.id.startsWith('relm_')) relMesh[r.id.slice(5)] = r.src; else if (r.id === WKY('tp_data') || (WIN_LEGACY && r.id === 'tp_data')) { try { tpUnpackAll(r.src); tpIdbKey = r.key || ''; } catch { } } else if (r.id !== 'send_dir' && !/^(proj_handle|tp_data|clone_|clip_rel)/.test(r.id)) imgData[r.id] = r.src; } } catch (e) { } relRegenOld(); relDirty = true;
  /* démarrage : les parcours n'ont pas été calculés pendant la reprise du projet ; ils le sont maintenant (reliefs chargés), repris de la mémoire du navigateur s'ils n'ont pas changé, sinon en tâche de fond (jamais de page figée), ou seulement marqués ⟳ en mode manuel */
  if (tpBoot) { tpBoot = false; recomputeAll.boot = 1; try { recomputeAll(); } finally { recomputeAll.boot = 0; } } relPanel(); renderImgPanel(); draw(); } // au démarrage, les reliefs arrivent après le calcul des parcours : on recalcule ceux qui en dépendent
function imgAct(a) {
  if (a === 'relImg') { $('#fRelImg').click(); return true; }
  if (a === 'relStl') { $('#fRelStl').click(); return true; }
  if (a === 'relTabAuto') { relSet(i => { if (i.tabs) relTabAuto(i); }); return true; }
  if (a === 'relJzAuto') { relSet(i => { if (relTwo(i)) { i.two.user = false; rvReraster(i, true); } }); return true; }
  if (a === 'relFit') { relSet(i => { const st = S.stock, k = Math.min(st.w / i.w, st.h / i.h) * 0.98; if ($('#rlLock').checked) i.zH *= k; i.w *= k; i.h *= k; i.rot = 0; i.x = st.w / 2; i.y = st.h / 2; }); return true; }
  if (a === 'relClip') { const it = relCur(); if (!it) return true; relClipPick = it.id; S.sel.clear(); (it.clip || []).forEach(id => { if (shapeById(id)) S.sel.add(id); }); renderSel(); if (S.ui.tool !== 'select') setTool('select'); relPanel(true); draw(); return true; }
  if (a === 'relClipOk') { const it = S.relief.items.find(x => x.id === relClipPick), sh = selShapes().filter(x => x.closed && x.pts && x.pts.length > 2); relClipPick = null; if (it && sh.length) { S.relSel = it.id; S.sel.clear(); renderSel(); relSet(i => { i.clip = sh.map(x => x.id); }); toast(trf('Relief limité par {n} vecteur(s).', { n: sh.length })); } else { S.sel.clear(); renderSel(); relPanel(true); draw(); } return true; }
  if (a === 'relClipNo') { relClipPick = null; S.sel.clear(); renderSel(); relPanel(true); draw(); return true; }
  if (a === 'relUnclip') { relSet(i => { delete i.clip; }); return true; }
  if (a === 'relClipCrop') { relClipCrop(); return true; }
  if (a === 'relUnder') { relSet(i => { relSetFace(i, 2); i.mode = 'sub'; }); toast(tr('Ce relief creuse maintenant la face 2, par-dessous : mettez à jour les parcours de relief.')); return true; }
  if (a === 'relExportRlf') { relExportRlf(); return true; }
  if (a === 'relLevels') { const it = relCur(); if (!it || it.kind !== 'stl') { toast(tr('Sélectionnez d’abord un relief tiré d’un modèle 3D.')); return true; } relLevels(it); return true; }
  if (a === 'relArray') { if (!relSelIds().length) { toast(tr('Sélectionnez d’abord un relief.')); return true; } S.ui.dsec = 'array'; setTab('dessin'); dRefresh(); toast(tr('Réglez la copie en réseau, puis « Copier » : elle s’applique aux reliefs sélectionnés.')); return true; }
  if (a === 'relMirLine' || a === 'relMirLineCopy') { relPickStart('mir', a === 'relMirLineCopy'); return true; }
  if (a === 'relSection') { relPickStart('sec'); return true; }
  if (a === 'relSculpt') { scOpen(); return true; }
  if (a === 'relFade') { fadeOpen(); return true; }
  if (a === 'relMergeSel') { relSelMerge(); return true; }
  if (a === 'relOutline') { const it = relCur(); if (!it) { toast(tr('Sélectionnez d’abord un relief.')); return true; } relOutline(it); return true; }
  if (a === 'relCenter') { const its = relItems(); if (its.length > 1) { const b = boxOf(its.map(relBox)), dx = S.stock.w / 2 - (b.x0 + b.x1) / 2, dy = S.stock.h / 2 - (b.y0 + b.y1) / 2; its.forEach(it => relMoveBy(it, dx, dy)); relOrgDone(); return true; } relSet(i => { i.x = S.stock.w / 2; i.y = S.stock.h / 2; }); return true; }
  if (a === 'relRot0') { relSet(i => { const t = (+i.rx || 0) || (+i.ry || 0); i.rot = 0; i.rx = 0; i.ry = 0; if (t && i.kind === 'stl') rvReraster(i, true); }); return true; }
  if (a === 'relDel') { const it = relCur(); if (!it) return true; relBump(); S.relief.items = S.relief.items.filter(x => x !== it && x.twin !== it.id); S.relSel = null; relDirty = true; commit(false); relPanel(); draw(); return true; }
  if (a === 'relView') { VIEWS.d3 = true; VIEWS.userHid3 = false; viewsApply(); return true; }
  if (a === 'relGray') { relFromImage(); return true; }
  if (a === 'relTex') { texOpen(); return true; } /* 1.747 (issue 84) */
  if (a === 'relTexEdit') { texOpen(relCur()); return true; }
  if (a === 'quit') { appQuit(); return true; }
  if (a === 'relProbe') { relProbeMenu(document.querySelector('[data-act="relProbe"]')); return true; }
  if (a === 'relDome' || a === 'relExt' || a === 'relSweep' || a === 'relLoft' || a === 'relSpin') { relFromDrawing({ relDome: 'dome', relExt: 'extrude', relSweep: 'sweep', relLoft: 'loft', relSpin: 'spin' }[a]); return true; }
  const im = S.imgSel && imgById(S.imgSel);
  if (a === 'imgInsert') { $('#fImg').click(); return true; }
  if (!im) { if (a.startsWith('img')) { toast('Sélectionnez d’abord une image.'); return true; } return false; }
  if (a === 'imgFit') imgSet(i => { const st = S.stock, k = Math.min(st.w / i.w, st.h / i.h); i.w *= k; i.h *= k; i.rot = 0; i.x = st.w / 2; i.y = st.h / 2; });
  else if (a === 'imgCenter') imgSet(i => { i.x = S.stock.w / 2; i.y = S.stock.h / 2; });
  else if (a === 'imgFlipH') imgSet(i => { i.fx = !i.fx; }); else if (a === 'imgFlipV') imgSet(i => { i.fy = !i.fy; }); // 1.712 : miroir
  else if (a === 'imgLock') imgSet(i => { i.locked = !i.locked; });
  else if (a === 'imgReset') imgSet(i => { i.rot = 0; });
  else if (a === 'imgTraceAuto') { const g = vzGray(im); if (!g) return toast('Image pas encore chargée.'), true; vzP(im).t = vzOtsu(g); commit(false); vzSync(im); }
  else if (a === 'imgTrace') vzMake(im);
  else if (a === 'imgDel') { S.images = S.images.filter(i => i !== im); S.imgSel = null; commit(false); renderImgPanel(); draw(); toast('Image retirée.'); }
  else return false;
  return true;
}

// ---------- divers ----------
let toastT = 0; function notice(m, btns) { const t = $('#note'); t.querySelector('span').textContent = m; const nb = t.querySelector('.nb'); nb.textContent = ''; for (const b of (btns || []).concat([{ t: '×', x: 1 }])) { const e = document.createElement('button'); e.type = 'button'; e.textContent = b.t; if (b.primary) e.className = 'primary'; if (b.x) { e.className = 'x'; e.title = tr('Fermer'); } e.onclick = () => { t.hidden = true; if (b.fn) b.fn(); }; nb.appendChild(e); } t.hidden = false; }
/* message avec un bouton d'action (reste 12 s) */
function toastAct(m, label, fn) { const t = $('#toast'); t.textContent = m + ' '; const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.textContent = label; b.onclick = () => { t.hidden = true; fn(); }; t.appendChild(b); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 12000); }
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, Math.max(3200, Math.min(9000, String(m).length * 55))); } // en haut de la zone de travail, au-dessus des barres flottantes ; reste affiché plus longtemps quand le message est long
snapLoad();
$('#gridStep').onchange = e => { S.ui.gridStep = +e.target.value; snapSave(); };
gridOptions(); unitsUi(); snapBarSync();
new ResizeObserver(resize).observe(cw);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });

// ---------- exemple ----------
/* SAMPLE_ROTARY : dans data/exemples.js (1.739) */
/* SAMPLE_PROJECT : dans data/exemples.js (1.739) */
function loadSample(rot) {
  const o = JSON.parse(JSON.stringify(rot ? SAMPLE_ROTARY : SAMPLE_PROJECT)), T = x => tr(x);
  o.layers.forEach(l => l.name = T(l.name)); o.tps.forEach(t => t.name = T(t.name)); o.meta.name = T(o.meta.name); o.meta.material = T(o.meta.material);
  // la bibliothèque de l'utilisateur est conservée ; seuls les outils manquants de l'exemple y sont ajoutés
  o.tools = o.tools.map(t => ({ ...t, name: T(t.name) })); S.sel.clear(); S.editTp = null; S.activeTp = null; S.ne = null; S.imgSel = null;
  restore(JSON.stringify(o)); S.form = newForm(); hist = []; hi = -1; commit(); renderSel(); renderTools(); renderForm(); renderLayers(); renderGuides(); fit(); if (typeof RV !== 'undefined') { RV.fitted = false; RV.touched = false; if (typeof rvSync === 'function') rvSync(); }
}

// ---------- démarrage ----------
var BLANK_START = false;
(function init() {
  if (!window.ClipperLib) $('#libErr').hidden = false;
  try { const m = JSON.parse(LS.get('copeau.machine') || 'null'); if (m) S.machine = { ...S.machine, ...m }; } catch { }
  S.ui.arrCx = S.stock.w / 2; S.ui.arrCy = S.stock.h / 2;
  syncMachine(); bindK(); setTool('select'); resize();
  let loaded = false; let saved = LS.get(WKY('copeau.project')); tpBoot = true;
  const big = !!(saved && saved.startsWith('{"__idb"')); if (big) saved = null; /* 1.739 (audit du code) : projet trop gros pour le stockage local : la sauvegarde automatique est dans IndexedDB */
  const boot = saved => { let ok = false; if (saved) { try { const o = JSON.parse(saved); if (projHasContent(o)) { restore(saved); hist = [histEntry(null)]; delete hist[0].full; hi = 0; S.form = newForm(); renderForm(); ok = true; } } catch (e) { console.warn(e); } }
    if (!ok) { tpBoot = false; if (!LS.get('copo.used') && !WIN_LEGACY) loadSample(); else { BLANK_START = true; COPO_READY.then(() => { libLinkProject(); renderTools(); }); } } /* première visite : l'exemple ; ensuite une nouvelle fenêtre s'ouvre sur un document vierge */
    else { let alive = false; try { alive = sessionStorage.getItem('copo.alive') === '1'; } catch { }
      if (!alive) { // nouvelle session (pas un simple rechargement de la page) : document vierge ; la session précédente reste dans les fichiers récents
        try { const o = JSON.parse(saved), f = LS.get(WKY('copo.curFile')) || ''; recentPut({ key: '~session:' + WID, name: f || tr('Sans titre'), file: f, when: Date.now(), text: saved, thumb: projThumb(o) }); } catch { }
        BLANK_START = true; COPO_READY.then(() => { tpBoot = false; newArm = Date.now(); act('new'); libLinkProject(); renderTools(); /* 1.734 (issue 99) : outils de départ reliés à la bibliothèque (ceux qu'on y a supprimés ne reviennent plus) */ hist = [histEntry(null)]; delete hist[0].full; hi = 0; }); } }
    return ok; };
  if (big) { const alive0 = (() => { try { return sessionStorage.getItem('copo.alive') === '1'; } catch { return false; } })();
    projBigGet(WKY('proj_big')).then(t => { try { sessionStorage.setItem('copo.alive', alive0 ? '1' : ''); } catch { } if (boot(t)) { try { sessionStorage.setItem('copo.alive', '1'); } catch { } renderTools(); renderSel(); renderLayers(); renderGuides(); requestAnimationFrame(fit); } }); }
  else loaded = boot(saved);
  try { sessionStorage.setItem('copo.alive', '1'); } catch { } LS.set('copo.used', '1');
  bindImgPanel(); bindRelPanel(); bindRelGrp(); relPanel(); loadImgData(); viewsApply(); dgInit(); icoInit(); dRefresh();
  renderTools(); renderSel(); renderLayers(); renderGuides(); renderImgPanel(); trStart(); requestAnimationFrame(fit);
})();

// ---------- infobulles : style sobre, intention de survol (~250 ms après l'arrêt de la souris), disparition immédiate, enchaînement sans délai ----------
const TIPS = {"[data-tab=\"projet\"]": "Brut, origine des coordonnées, unités et machine", "[data-tab=\"dessin\"]": "Outils pour dessiner et modifier les vecteurs, calques", "[data-tab=\"relief\"]": "Reliefs 3D : images en niveaux de gris, modèles STL, dômes, extrusions, lissages", "[data-tab=\"parcours\"]": "Parcours d’outils créés à partir de la sélection, outils et simulation", "[data-tab=\"gcode\"]": "Programme pour la machine et fiche de gamme", "#gridStep": "Pas de la grille d’accroche", ".stbar [data-act=\"fit\"]": "Recadre la vue sur le brut et le dessin", "#stW": "Dimension du brut le long de l’axe X", "#stH": "Dimension du brut le long de l’axe Y", "#stT": "Épaisseur du brut (axe Z)", "#pjMat": "Description libre de la matière, reprise dans la fiche de gamme et le G-code", "#pjLibMat": "Matériau utilisé pour choisir les vitesses de coupe dans la bibliothèque d’outils", "#stOX": "Décalage de l’origine X du G-code par rapport au point choisi sur le brut", "#stOY": "Décalage de l’origine Y du G-code par rapport au point choisi sur le brut", "#stOZ": "Position de Z = 0 : dessus du brut ou table de la machine", "#stFlip": "Axe autour duquel la pièce est retournée pour usiner la face 2", "#faceView": "Faces dont les vecteurs et parcours s’affichent dans la vue 2D", "#uLen": "Unité des longueurs affichées ; les calculs restent en millimètres", "#uFeed": "Unité des vitesses d’avance affichées", "#mPost": "Dialecte du G-code selon le contrôleur de votre machine", "#mRapid": "Vitesse des déplacements rapides (G0), utilisée pour estimer la durée", "#mMaxFeed": "Avance maximale : les avances plus élevées sont plafonnées dans le G-code", "#mSafe": "Hauteur au-dessus du brut pour les déplacements rapides entre deux zones", "#mClear": "Hauteur de départ et de fin du programme, et pour les changements d’outil", "#mComments": "Commentaires lisibles (nom des parcours, outils) dans le fichier", "#mArcs": "Arcs écrits en G2/G3 au lieu de nombreux petits segments", "#mCyc": "Perçages en cycles G81/G82/G83 ; décochez si votre contrôleur ne les connaît pas", "#relShow": "Montre ou cache les reliefs ombrés dans la vue 2D", "[data-layer-add],[data-act=\"layerAdd\"]": "Ajoute un calque vide et le rend actif", "[data-act=\"layerMove\"]": "Déplace les vecteurs sélectionnés sur le calque actif", ".libcard": "Ouvre la bibliothèque : choix des fraises et de leurs vitesses de coupe", ".simbtn": "Simulation 3D de l’enlèvement de matière, pas à pas", "[data-act=\"gcSave\"]": "Enregistre le fichier G-code à envoyer à la machine", "[data-act=\"gcCopy\"]": "Copie le G-code dans le presse-papiers", "#tab-gcode [data-act=\"v3d\"],.panel [data-act=\"v3d\"]:not(.simbtn)": "Simulation 3D de l’usinage", "[data-act=\"sheet\"]": "Fiche récapitulative des outils, parcours et réglages, à imprimer", "#gcFace": "Choisir les faces à inclure dans le fichier", "[data-f=\"name\"]": "Nom affiché dans la liste des parcours et dans le G-code", "[data-f=\"depth\"]": "Profondeur finale sous le point de départ D", "[data-f=\"vstart\"]": "Début de l’usinage : 0 = dessus du brut, positive = dessous, négative = au-dessus", "[data-f=\"pass\"]": "Épaisseur enlevée à chaque passe, jusqu’à la profondeur de coupe", "[data-f=\"allow\"]": "Matière laissée sur les bords, retirée par la passe de finition", "[data-f=\"dir\"]": "Sens d’usinage : avalant (meilleure surface) ou en opposition", "[data-f=\"entry\"]": "Entrée dans la matière : plongée verticale, ou rampe et hélice pour ménager la fraise", "[data-f=\"rampLen\"]": "Longueur parcourue pendant la descente en rampe", "[data-f=\"finish\"]": "Quand enlever la surépaisseur : à la dernière passe ou dans une passe de finition séparée", "[data-f=\"tabs\"]": "Petits ponts de matière qui gardent la pièce attachée au brut à la fin du détourage", "[data-f=\"strategy\"]": "Anneaux : contours parallèles depuis le bord ; balayage : lignes parallèles", "[data-f=\"rest\"]": "Usinage de la matière restée dans les coins après une fraise plus grosse", "[data-f=\"face\"]": "Face sur laquelle ce parcours est usiné ; « selon le calque » suit le calque des vecteurs", "[data-f=\"dwell\"]": "Pause au fond du trou, en secondes", "[data-f=\"peck\"]": "Remontée pour casser les copeaux tous les N millimètres ; 0 = perçage d’une traite", "[data-f=\"helixHoles\"]": "Trous plus grands que la fraise usinés en hélice au bon diamètre", "[data-f=\"helixPitch\"]": "Descente par tour d’hélice", "[data-f=\"vstep\"]": "Écart entre les points du calcul ; plus petit = plus précis mais plus lent", "[data-f=\"thD\"]": "Diamètre nominal du filetage ; 0 reprend le diamètre du cercle dessiné", "[data-f=\"thHand\"]": "Filet à droite (vis standard) ou à gauche", "[data-f=\"thPasses\"]": "Nombre de passes pour atteindre la profondeur du filet", "[data-f=\"thPitch\"]": "Distance entre deux filets", "[data-f=\"rlAllow\"]": "Matière laissée sur le relief pour la finition", "[data-f=\"rlAng\"]": "Direction des lignes de balayage (0° = le long de X)", "[data-f=\"rlBound\"]": "Zone usinée : contour du relief, tout le brut ou les vecteurs sélectionnés", "[data-f=\"rlEdge\"]": "Bord de l’outil à l’intérieur de la limite, ou centre de l’outil sur la limite", "[data-f=\"rlOff\"]": "Agrandissement (+) ou réduction (−) de la limite d’usinage", "[data-f=\"rlStep\"]": "Écart entre deux lignes de balayage, en % du diamètre de l’outil"}; // infobulles explicatives des réglages sans title
(function tipInit() {
  const tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.appendChild(tip);
  let cur = null, timer = 0, lastHide = 0, lx = 0, ly = 0, lt = 0, shown = false;
  const conv = el => { if (!el.getAttribute || el.closest('svg') && el.tagName !== 'svg') return; const t = el.getAttribute('title'); if (!t) return; const O = trAOrig.get(el), S2 = trASet.get(el) || {}; el.dataset.tip = O && O.title && S2.title === t ? O.title : t; el.removeAttribute('title'); };
  const tipsApply = root => { for (const sel in TIPS) { const L = root.querySelectorAll ? [...root.querySelectorAll(sel)] : []; if (root.matches && root.matches(sel)) L.push(root); for (const m of L) { if (m.closest('.menu, .mdrop')) continue; const host = m.closest('label') || m; if (!host.dataset.tip && !host.hasAttribute('title')) host.dataset.tip = TIPS[sel]; } } }; // infobulles des réglages sans title, posées comme un title
  document.querySelectorAll('[title]').forEach(conv); tipsApply(document);
  new MutationObserver(recs => { for (const r of recs) { if (r.type === 'attributes') conv(r.target); else r.addedNodes.forEach(n => { if (n.nodeType !== 1) return; conv(n); n.querySelectorAll && n.querySelectorAll('[title]').forEach(conv); tipsApply(n); }); } }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
  const textOf = el => { const t = el.getAttribute('title'); if (t) { const O = trAOrig.get(el), S2 = trASet.get(el) || {}; el.dataset.tip = O && O.title && S2.title === t ? O.title : t; el.removeAttribute('title'); } const v = el.dataset.tip || ''; let r = v && trOn() ? disp(v) : v; const o = el.dataset.kbo, n = el.dataset.kbn; if (n !== undefined && r) { if (o) r = r.replace(' (' + o + ')', n ? ' (' + n + ')' : '').replace('(' + o + ')', n ? '(' + n + ')' : ''); else if (n) r += ' (' + n + ')'; } return r; }; // 1.613 : raccourci actuel (Paramètres › Raccourcis clavier) // texte source gardé en français, traduit à l'affichage
  const target = n => { const e0 = n && n.nodeType === 1 ? n : n && n.parentElement; if (e0 && e0.closest && e0.closest('.tipw')) return null; if (e0 && e0.closest && e0.closest('.stfold.open') && e0.closest('.stg-h, [data-tgl="snapAll"]')) return null; /* 1.632 : la barre ouverte au-dessus remplace la bulle */ for (let e = n; e && e !== document.body; e = e.parentElement) { if (e.nodeType !== 1) continue; if (e.hasAttribute('title') || e.dataset.tip) return e; if (e.tagName === 'BUTTON' && !e.dataset.tip && !e.textContent.trim() && e.getAttribute('aria-label')) { e.dataset.tip = e.getAttribute('aria-label'); return e; } }
    return null; };
  const GL = [[["Z de dégagement", "hauteur de dégagement"], ["clearance Z", "clearance height"], "Hauteur où l’outil monte au début, à la fin et pour changer d’outil", "Height the tool rises to at the start, at the end and for tool changes"], [["fraise de dégagement"], ["clearance tool"], "Fraise droite qui vide d’abord les fonds plats, avant la fraise en V", "End mill that clears flat areas first, before the V-bit"], [["dogbone", "T-bone", "dégagement dogbone"], ["dogbone", "T-bone"], "Encoche dans un coin intérieur : une pièce à angle vif peut s’y emboîter malgré le rayon de la fraise", "Notch in an inside corner so a square-cornered part fits despite the tool radius"], [["débourrage"], ["peck", "pecking"], "Remontées régulières de l’outil pendant le perçage, pour évacuer les copeaux", "Regular retracts of the tool while drilling, to clear the chips"], [["temporisation"], ["dwell"], "Pause de l’outil au fond du trou, en secondes", "Pause of the tool at the bottom of the hole, in seconds"], [["avance par dent"], ["feed per tooth"], "Épaisseur de copeau enlevée par chaque dent à chaque tour", "Chip thickness removed by each tooth on each turn"], [["chanfrein"], ["chamfer"], "Coin coupé en biais par un segment droit", "Corner cut off at an angle by a straight segment"], [["congé"], ["fillet"], "Coin arrondi par un arc de cercle", "Corner rounded by an arc"], [["pause M0", "M0"], ["M0 pause", "M0"], "Arrêt du programme : la machine attend que vous la relanciez", "Program stop: the machine waits for you to resume"], [["changement d’outil"], ["tool change"], "Arrêt de la machine pour monter l’outil suivant", "Machine stop to fit the next tool"], [["imbrication"], ["nesting"], "Placement automatique des pièces sur le brut, pour économiser la matière", "Automatic layout of the parts on the stock, to save material"], [["ponts d’attache", "pont d’attache", "ponts", "pont"], ["tabs", "holding tabs"], "Petites languettes de matière qui tiennent la pièce au brut pendant le détourage", "Small bridges of material that hold the part to the stock while it is cut out"], [["finition"], ["finishing", "finish pass"], "Dernière passe, légère, qui donne la cote et l’état de surface", "Last, light pass that gives the final size and surface"], [["ébauche"], ["roughing"], "Passes qui enlèvent le gros de la matière, avant la finition", "Passes that remove most of the material before finishing"], [["hélice"], ["helix"], "Descente en spirale : l’outil tourne en descendant, comme un tire-bouchon", "Spiral descent: the tool circles as it goes down, like a corkscrew"], [["rampe"], ["ramp"], "Descente en biais : l’outil s’enfonce en avançant au lieu de plonger", "Angled descent: the tool goes down while moving instead of plunging"], [["pas latéral"], ["stepover"], "Écart entre deux passages voisins de l’outil", "Distance between two neighboring passes of the tool"], [["profondeur de passe"], ["pass depth"], "Épaisseur enlevée à chaque passe, avant de descendre plus bas", "Depth removed by each pass before going deeper"], [["vectoriser", "vectorisation"], ["vectorize", "tracing"], "Transformer une image en vecteurs en suivant le bord des zones sombres", "Turning an image into vectors by following the edges of the dark areas"], [["reprise de matière", "reprise"], ["rest machining"], "Usinage, avec une fraise plus fine, des coins que la précédente n’a pas atteints", "Machining, with a smaller tool, the corners the previous one could not reach"], [["fiche de gamme"], ["setup sheet"], "Feuille à imprimer : outils, parcours et réglages, dans l’ordre d’usinage", "Printable sheet: tools, toolpaths and settings, in machining order"], [["plongée", "plongée droite"], ["plunge", "straight plunge"], "Descente verticale de l’outil dans la matière", "Straight vertical descent of the tool into the material"], [["niveaux de gris"], ["grayscale"], "Image en nuances de gris : le clair donne le haut du relief, le foncé le bas", "Image in shades of gray: light gives the top of the relief, dark the bottom"], [["origine XY"], ["XY origin"], "Point du brut qui correspond à X0 Y0 dans le G-code", "Point of the stock that is X0 Y0 in the G-code"], [["G53", "Z machine"], ["G53", "machine Z"], "Coordonnées machine : positions fixes, indépendantes du zéro de la pièce", "Machine coordinates: fixed positions, independent of the part zero"], [["Z de sécurité"], ["safe Z"], "Hauteur au-dessus du brut pour les déplacements rapides", "Height above the stock for rapid moves"], [["tolérance"], ["tolerance"], "Écart maximal accepté entre le résultat et l’original", "Largest gap allowed between the result and the original"], [["post-processeur"], ["post-processor"], "Traducteur qui écrit le G-code dans le dialecte de votre machine", "Translator that writes the G-code in your machine’s dialect"], [["surépaisseur"], ["allowance"], "Matière laissée volontairement, enlevée ensuite par la finition", "Material deliberately left, removed later by finishing"], [["avance"], ["feed rate"], "Vitesse de déplacement de l’outil dans la matière", "Speed at which the tool moves through the material"], [["balayage"], ["raster"], "Passages en lignes parallèles, en aller-retour", "Passes in parallel lines, back and forth"], [["vitesse de broche"], ["spindle speed"], "Vitesse de rotation de l’outil, en tours par minute", "Rotation speed of the tool, in revolutions per minute"], [["Z0", "zéro Z"], ["Z0", "Z zero"], "Hauteur de référence des profondeurs : dessus du brut ou table", "Reference height for depths: top of the stock or table"], [["axe médian"], ["medial axis"], "Ligne qui passe au milieu du trait, à égale distance des deux bords", "Line through the middle of the stroke, equidistant from both edges"], [["mandrin"], ["chuck"], "Mâchoires qui tiennent la pièce par un bout, sur l’axe rotatif", "Jaws that hold one end of the part on the rotary axis"], [["contre-pointe"], ["tailstock"], "Pointe qui soutient l’autre bout de la pièce, face au mandrin", "Point that supports the other end of the part, facing the chuck"], [["avalant"], ["climb"], "La fraise tourne dans le sens de l’avance : meilleur état de surface", "The tool turns in the feed direction: better surface finish"], [["opposition"], ["conventional"], "La fraise tourne contre le sens de l’avance : moins de vibrations sur une machine légère", "The tool turns against the feed direction: less chatter on a light machine"], [["planche martyr"], ["spoilboard"], "Planche sacrifiée sous le brut, que l’outil peut entamer", "Sacrificial board under the stock that the tool may cut into"], [["incrustation"], ["inlay"], "Pièce d’une autre matière collée dans une poche de même forme", "Piece of another material glued into a matching pocket"], [["V-carve", "V-carving", "gravure en V"], ["V-carve", "V-carving"], "Gravure à la fraise en V : la profondeur suit la largeur du trait", "Engraving with a V-bit: the depth follows the stroke width"]];
  const glK = new Map(); for (const [f, e, df, de] of GL) { for (const k of f) glK.set(k.toLowerCase(), [df, de]); for (const k of e) glK.set(k.toLowerCase(), [df, de]); }
  const glRe = new RegExp('(?<![A-Za-zÀ-ÿŒœ0-9-])(?:' + [...glK.keys()].sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?:s|es)?(?![A-Za-zÀ-ÿŒœ0-9-])', 'gi');
  let gl = null, glT = 0, glX = -1, glY = -1;
  // mot du glossaire sous le pointeur : texte simple seulement (pas dans un champ, un menu, la vue 2D ni la 3D)
  const glAt = (x, y) => { const el = document.elementFromPoint(x, y); if (!el || !el.closest || el.closest('input, textarea, select, canvas, svg, code, .menu, .mdrop, #tip, [data-notr], #gcOut')) return null;
    let node, off; if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (!p) return null; node = p.offsetNode; off = p.offset; } else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (!r) return null; node = r.startContainer; off = r.startOffset; } else return null;
    if (!node || node.nodeType !== 3 || !el.contains(node)) return null; const t = node.data.replace(/'/g, '’'); glRe.lastIndex = 0; let m;
    while ((m = glRe.exec(t))) { if (m.index > off) break; if (off > m.index + m[0].length) continue; const g = document.createRange(); g.setStart(node, m.index); g.setEnd(node, m.index + m[0].length);
      for (const rc of g.getClientRects()) if (x >= rc.left - 1 && x <= rc.right + 1 && y >= rc.top - 1 && y <= rc.bottom + 1) { const k = m[0].toLowerCase(), d = glK.get(k) || glK.get(k.replace(/e?s$/, '')) || glK.get(k.replace(/s$/, '')); return d ? { node, i: m.index, rect: rc, txt: LANG === 'fr' ? d[0] : LANG === 'en' ? d[1] : ((LD() && LD().GL && LD().GL[m[0].toLowerCase()]) || d[1]) } : null; }
      return null; } return null; };
  const glShow = g => { tip.textContent = g.txt; tip.hidden = false; shown = true; const r = g.rect, w = tip.offsetWidth, h = tip.offsetHeight; let x = r.left + r.width / 2 - w / 2, y = r.bottom + 6; if (y + h > innerHeight - 4) y = r.top - h - 6; x = Math.max(6, Math.min(x, innerWidth - w - 6)); tip.style.left = x + 'px'; tip.style.top = Math.max(4, y) + 'px'; };
  const glMove = e => { if (Math.abs(e.clientX - glX) < 2 && Math.abs(e.clientY - glY) < 2) return; glX = e.clientX; glY = e.clientY; const g = glAt(e.clientX, e.clientY);
    if (gl && g && g.node === gl.node && g.i === gl.i) return; if (gl) { clearTimeout(glT); if (shown) { lastHide = performance.now(); shown = false; tip.hidden = true; } } gl = g; if (g) glT = setTimeout(() => { if (gl === g) glShow(g); }, performance.now() - lastHide < 700 ? 60 : 350); };
  const hide = () => { clearTimeout(timer); timer = 0; clearTimeout(glT); gl = null; if (shown) lastHide = performance.now(); shown = false; tip.hidden = true; };
  const place = el => {
    const txt = textOf(el); if (!txt) return; tip.textContent = txt; tip.hidden = false; shown = true;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight; let x = r.left + r.width / 2 - w / 2, y = r.bottom + 8;
    if (y + h > innerHeight - 4) y = r.top - h - 8; x = Math.max(6, Math.min(x, innerWidth - w - 6)); tip.style.left = x + 'px'; tip.style.top = Math.max(4, y) + 'px';
  };
  const arm = () => { clearTimeout(timer); const warm = performance.now() - lastHide < 700; timer = setTimeout(() => { if (cur && cur.isConnected) place(cur); }, warm ? 60 : 260); };
  document.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch') return; const el = target(e.target);
    if (el === cur) return; hide(); cur = el; if (el) { textOf(el); lx = e.clientX; ly = e.clientY; lt = performance.now(); arm(); }
  }, true);
  document.addEventListener('pointermove', e => { // le décompte ne repart que si la souris ralentit sur l'élément
    if (!cur && e.pointerType !== 'touch') { const u = document.elementFromPoint(e.clientX, e.clientY), el = u && u.closest && u.closest(':disabled, [aria-disabled="true"]') && target(u); if (el) { cur = el; lx = e.clientX; ly = e.clientY; lt = performance.now(); arm(); return; } }
    else if (cur && cur.matches && cur.matches(':disabled') && !cur.contains(document.elementFromPoint(e.clientX, e.clientY))) { hide(); cur = null; return; }
    if (!cur) { if (e.pointerType !== 'touch') glMove(e); return; } if (shown) return; const now = performance.now(), dt = Math.max(1, now - lt), v = Math.hypot(e.clientX - lx, e.clientY - ly) / dt; lx = e.clientX; ly = e.clientY; lt = now;
    if (v > 0.35 && performance.now() - lastHide >= 700) arm();
  }, true);
  document.addEventListener('pointerout', e => { if (cur && (!e.relatedTarget || !cur.contains(e.relatedTarget))) { hide(); cur = null; } else if (gl && !e.relatedTarget) hide(); }, true);
  document.addEventListener('pointerup', e => { if (e.pointerType !== 'touch') return; const u = document.elementFromPoint(e.clientX, e.clientY); if (!u || u.closest('button, a, input, select, textarea, label, summary')) return; const g = glAt(e.clientX, e.clientY); if (!g) return; setTimeout(() => { gl = g; glShow(g); clearTimeout(glT); glT = setTimeout(hide, 4000); }, 0); }, true); // au toucher : la définition reste 4 s
  ['pointerdown', 'wheel', 'keydown', 'blur'].forEach(ev => window.addEventListener(ev, () => { hide(); }, true));
  document.addEventListener('scroll', hide, true);
})();

// ---------- accueil, visite rapide et astuces par onglet (textes FR/EN en dur : la bulle n'est pas traduite par fragments) ----------
const CO = { ready: false, busy: false, tabT: 0 };
const coT = f => { if (LANG === 'fr') return f; const X = LD(); return X && X.I18N[f] !== undefined ? X.I18N[f] : I18N_EN[f] !== undefined ? I18N_EN[f] : f; }; // accueil, visite, astuces : traduction exacte dans I18N_EN (jamais par morceaux, les textes contiennent du HTML)
const coL = o => (Array.isArray(o.fr) ? o.fr.map(coT) : coT(o.fr));
const coOn = k => LS.get(k) === '1';
const CO_TOUR = [
  { sel: ['.tabs'], fr: ['Les étapes', 'Le travail se fait de gauche à droite : <b>Projet</b> (le brut et la machine), <b>Dessin</b>, <b>Relief</b>, <b>Parcours</b>, puis <b>G-code</b>.'] },
  { sel: ['.viewsw'], fr: ['Les vues 2D et 3D', 'Affichez la vue 2D, la vue 3D ou les deux. Le bouton du milieu les met côte à côte ; cliquez encore pour les mettre l’une au-dessus de l’autre.'] },
  { sel: ['#cw .stbar', '#rv3 .rvtools', '#rv3 .rvxf'], fr: ['Les barres d’outils', 'Sous chaque vue : l’accroche, la grille et l’affichage en 2D ; l’orientation, le déplacement, la rotation et la taille en 3D.'] },
  { sel: ['#views'], fr: ['Le clic droit', 'Faites un clic droit sur un vecteur ou dans une vue : les actions utiles (copier, miroir, aligner, supprimer…) sont là.'] },
  { sel: ['#views'], fr: ['Ctrl et Maj', 'En redimensionnant ou en tournant à la souris : <b>Ctrl</b> arrondit à 1 mm ou à 15° (0, 15, 30…), <b>Ctrl + Maj</b> tourne par 1°, <b>Maj</b> libère les proportions. Avec les flèches : <b>Ctrl</b> déplace par petits pas, adaptés au zoom.'] },
  { sel: ['.menubar .menu:last-child .mtop'], fr: ['L’aide', 'Le guide complet, en PDF ou en ligne, est dans le menu <b>Aide</b>, où vous pouvez aussi relancer cette visite. Bon usinage !'] },
];
const CO_TIPS = {
  projet: [
    { sel: ['#stW', '#stOrigin'], up: 'section', fr: 'Indiquez la taille du brut et l’origine <b>Z0</b> (dessus ou dessous de la pièce) : tous les calculs en dépendent.' },
    { sel: ['#pjMachBtn'], fr: 'Choisissez votre <b>machine</b> ici. Chacune garde son post-processeur (58 fournis, ou le vôtre en .pp), ses vitesses et ses hauteurs de sécurité : « Changer… » ouvre la bibliothèque de machines.' },
    { sel: ['#stMode'], fr: '<b>Type de projet</b> : simple face, double face (pièce retournée) ou <b>rotatif</b> (4ᵉ axe, pièce cylindrique). Les réglages en dessous s’adaptent au choix.' },
  ],
  dessin: [
    { sel: ['#dgrid'], fr: 'Toutes les fonctions de dessin sont ici : créer (formes, texte, import SVG, DXF, PDF ou AI), modifier, disposer, mesurer. Cliquez sur un vecteur de la vue 2D pour saisir ses valeurs exactes.' },
    { sel: ['#dgrid [data-tool="text"]'], fr: 'Outil <b>Texte</b> : avec <b>Placement</b>, le texte peut suivre une ou deux courbes ; le <b>Décalage</b> l’en écarte.' },
    { sel: ['#mExt'], fr: 'Les <b>incrustations</b> (en V ou en poche), la touche de guitare et la boîte à entures sont dans le menu <b>Extensions</b> : elles créent d’un coup les dessins et leurs parcours.' },
  ],
  relief: [
    { sel: ['[data-pane="relief"] .rseg'], fr: 'Importez un modèle <b>STL</b> ou une image en <b>niveaux de gris</b>, ou créez un dôme, une extrusion, un lissage…' },
    { sel: ['[data-pane="relief"] > section.blk:nth-of-type(2)'], fr: 'Sélectionnez un élément pour l’orienter avec les <b>angles X, Y et Z</b>. Plusieurs reliefs peuvent s’<b>ajouter</b> ou se <b>soustraire</b>.' },
  ],
  parcours: [
    { sel: ['#tpNew'], fr: '<b>Sélectionnez d’abord</b> les vecteurs dans la vue, puis choisissez le type de parcours.' },
    { sel: ['#tpNew'], fr: 'Survolez un mot technique (rampe, ponts, pas latéral…) pour voir sa définition ; touchez-le sur une tablette.' },
    { sel: ['#tpList'], up: 'section', fr: 'L’œil masque un parcours : il ne sera pas exporté. L’ordre de la liste est l’ordre d’usinage.' },
  ],
  gcode: [
    { sel: ['[data-pane="gcode"] [data-act="gcSave"]'], fr: 'Vérifiez les faces à exporter, puis <b>enregistrez</b> le fichier. Le post-processeur se choisit avec la machine, dans l’onglet Projet.' },
    { sel: ['[data-pane="gcode"] [data-act="sheet"]'], fr: 'La <b>Fiche de gamme</b> imprime la liste des outils et des opérations pour l’atelier.' },
  ],
};
function coEls(step) {
  const out = [];
  for (const q of step.sel) for (let el of document.querySelectorAll(q)) { if (step.up) el = el.closest(step.up) || el; const r = el.getBoundingClientRect(); if (r.width > 2 && r.height > 2 && !el.closest('[hidden]')) out.push(el); }
  return out;
}
function coRect(els) {
  if (!els.length) return null; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const el of els) { const r = el.getBoundingClientRect(); x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); }
  const p = 5; x0 = Math.max(2, x0 - p); y0 = Math.max(2, y0 - p); x1 = Math.min(innerWidth - 2, x1 + p); y1 = Math.min(innerHeight - 2, y1 + p);
  return x1 - x0 > 4 && y1 - y0 > 4 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
function coMk(cls, parent) { const d = document.createElement('div'); d.className = cls; d.dataset.notr = ''; (parent || document.body).appendChild(d); return d; }
function coPlace(bub, hole, r, side) { /* 1.738 : side = bord droit du panneau : la bulle d'astuce se pose à côté du panneau, sur la vue, au lieu de cacher ses champs */
  if (r) { hole.hidden = false; Object.assign(hole.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }); } else hole.hidden = true;
  const bw = bub.offsetWidth, bh = bub.offsetHeight, m = 12, W = innerWidth, H = innerHeight; let x, y;
  if (side && r && side + m + bw < W - 8) { x = side + m; y = r.y; }
  else if (!r) { x = (W - bw) / 2; y = (H - bh) / 2; }
  else if (r.y + r.h + m + bh < H - 8) { y = r.y + r.h + m; x = r.x + r.w / 2 - bw / 2; }
  else if (r.y - m - bh > 8) { y = r.y - m - bh; x = r.x + r.w / 2 - bw / 2; }
  else if (r.x - m - bw > 8) { x = r.x - m - bw; y = r.y + r.h / 2 - bh / 2; }
  else if (r.x + r.w + m + bw < W - 8) { x = r.x + r.w + m; y = r.y + r.h / 2 - bh / 2; }
  else { x = r.x + r.w / 2 - bw / 2; y = r.y + r.h / 2 - bh / 2; } // la zone remplit l'écran : bulle au milieu
  bub.style.left = Math.max(8, Math.min(x, W - bw - 8)) + 'px'; bub.style.top = Math.max(8, Math.min(y, H - bh - 8)) + 'px';
}
// une séquence de bulles ; opt : { dim, title(i), body(i), btns(i, n), onEnd(how) }
function coRun(steps, opt) {
  coStop(); CO.busy = true;
  const blk = opt.dim ? coMk('cotour-block') : null, hole = coMk('cohole ' + (opt.dim ? 'dim' : 'ring tip')), bub = coMk('cobub' + (opt.dim ? '' : ' tip'));
  bub.setAttribute('role', 'dialog'); bub.setAttribute('aria-live', 'polite'); let i = 0;
  const end = how => { cleanup(); CO.busy = false; opt.onEnd && opt.onEnd(how); };
  const show = () => {
    const st = steps[i], els = coEls(st); if (els[0] && els[0].scrollIntoView) { const pn = els[0].closest('.pane, .panel'); if (pn) els[0].scrollIntoView({ block: 'nearest' }); }
    bub.innerHTML = opt.html(i, steps.length); const pnl = !opt.dim && els[0] && els[0].closest('.panel'); coPlace(bub, hole, coRect(coEls(st)), pnl ? pnl.getBoundingClientRect().right : 0);
    bub.querySelectorAll('[data-co]').forEach(b => b.onclick = e => { e.stopPropagation(); const a = b.dataset.co; if (a === 'next') { if (++i >= steps.length) end('done'); else show(); } else if (a === 'prev') { if (i > 0) { i--; show(); } } else end(a); });
    const f = bub.querySelector('.primary'); if (f) f.focus({ preventScroll: true });
  };
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end('skip'); } else if (opt.dim && (e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); bub.querySelector('[data-co="next"]').click(); } else if (opt.dim && e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); e.stopPropagation(); i--; show(); } };
  const re = () => show();
  const out = e => { if (!bub.contains(e.target)) end('away'); }; /* 1.738 : astuce d'onglet : un clic ailleurs (menu, fenêtre, outil) la referme, et son cadre avec */
  const cleanup = () => { [blk, hole, bub].forEach(n => n && n.remove()); document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', out, true); removeEventListener('resize', re); CO.stop = null; };
  document.addEventListener('keydown', key, true); if (!opt.dim) document.addEventListener('pointerdown', out, true); addEventListener('resize', re); CO.stop = cleanup; show();
}
function coStop() { if (CO.stop) CO.stop(); CO.busy = false; }
function coTour() {
  coStop(); closeMenus(); clearTimeout(CO.tabT);
  if (typeof VIEWS !== 'undefined' && !VIEWS.d3) { VIEWS.d3 = true; viewsApply(); }
  const T = coT;
  coRun(CO_TOUR, {
    dim: true,
    html: (i, n) => { const t = coL(CO_TOUR[i]); return '<h4>' + t[0] + '<small>' + (i + 1) + '/' + n + '</small></h4><p>' + t[1] + '</p><div class="cb-row">' + (i < n - 1 ? '<button class="lnk" data-co="skip">' + T('Passer') + '</button>' : '') + '<span class="sp"></span>' + (i ? '<button data-co="prev">' + T('Précédent') + '</button>' : '') + '<button class="primary" data-co="next">' + (i < n - 1 ? T('Suivant') : T('Terminer')) + '</button></div>'; },
    onEnd: how => { LS.set('copo.tourDone', '1'); if (how === 'skip') LS.set('copo.tipsOff', '1'); else coTabSoon(curTab, 700); }, // passer la visite coupe aussi les astuces
  });
}
function coTab(t) {
  if (!CO.ready || CO.busy || coOn('copo.tipsOff') || !$('#about').hidden || document.querySelector('.cowel')) return;
  const tips = CO_TIPS[t]; if (!tips) return; let seen = []; try { seen = JSON.parse(LS.get('copo.tipsSeen') || '[]'); } catch { }
  if (seen.includes(t) || CO.sess) return; const steps = tips.filter(st => coEls(st).length); if (!steps.length) return; CO.sess = true; /* 1.738 : une seule série d'astuces par session (les autres onglets attendent la prochaine ouverture) */
  const T = coT;
  coRun(steps, {
    dim: false,
    html: (i, n) => '<h4>' + T('Astuce') + (n > 1 ? '<small>' + (i + 1) + '/' + n + '</small>' : '') + '</h4><p>' + coL(steps[i]) + '</p><div class="cb-row"><button class="lnk" data-co="off">' + T('Ne plus afficher les astuces') + '</button><span class="sp"></span><button class="primary" data-co="next">' + T('J’ai compris') + '</button></div>',
    onEnd: how => { if (how === 'off') LS.set('copo.tipsOff', '1'); seen.push(t); LS.set('copo.tipsSeen', JSON.stringify(seen)); },
  });
}
function coTabSoon(t, ms) { clearTimeout(CO.tabT); if (!CO.ready) return; if (CO.busy && CO.stop && !document.querySelector('.cotour-block')) coStop(); CO.tabT = setTimeout(() => coTab(t), ms || 350); }
function coTipsReset() { LS.set('copo.tipsOff', ''); LS.set('copo.tipsSeen', '[]'); toast('Astuces réactivées : elles s’afficheront à l’ouverture de chaque onglet.'); coTabSoon(curTab, 500); }
// ---------- fichiers récents (copie du projet, aperçu, accès au fichier quand le navigateur le permet) ----------
const RECENT_MAX = 8;
async function recentAll() { try { const db = await idb(); return await new Promise((res, rej) => { const q = db.transaction('recent').objectStore('recent').getAll(); q.onsuccess = () => res((q.result || []).filter(x => !isTpl(x.key)).sort((a, b) => isSess(b.key) - isSess(a.key) || b.when - a.when)); q.onerror = () => rej(q.error); }); } catch { return []; } }
async function recentPut(e) { try { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction('recent', 'readwrite'), st = tx.objectStore('recent'); st.put(e); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  const A = await recentAll(), L = A.filter(x => !isSess(x.key)), Ss = A.filter(x => isSess(x.key)), del = [...(L.length > RECENT_MAX - 1 ? L.slice(RECENT_MAX - 1) : []), ...Ss.slice(3)]; /* au plus 3 sessions non enregistrées */ if (del.length) { const tx = db.transaction('recent', 'readwrite'); for (const x of del) tx.objectStore('recent').delete(x.key); } } catch { } }
function isSess(k) { return typeof k === 'string' && k.startsWith('~session'); }
async function recentDel(key) { try { const db = await idb(); const tx = db.transaction('recent', 'readwrite'); tx.objectStore('recent').delete(key); } catch { } }
// aperçu : brut et vecteurs (couleur du calque), dessiné à partir du projet lui-même
function projThumb(o, W = 220, H = 140) {
  try {
    const c = document.createElement('canvas'), k0 = 2; c.width = W * k0; c.height = H * k0; const x = c.getContext('2d'); x.scale(k0, k0);
    const st = o.stock || { w: 100, h: 100 }, col = {}; (o.layers || []).forEach(l => col[l.id] = l.color);
    const sh = (o.shapes || []).map(s => { try { return { pts: refresh({ nodes: s.nodes.map(n => ({ ...n })), closed: s.closed }).pts, closed: s.closed, c: col[s.layer] } } catch { return null; } }).filter(q => q && q.pts.length);
    let x0 = 0, y0 = 0, x1 = st.w, y1 = st.h; for (const s of sh) for (const p of s.pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const m = 10, k = Math.min((W - 2 * m) / Math.max(1e-6, x1 - x0), (H - 2 * m) / Math.max(1e-6, y1 - y0)), ox = (W - (x1 - x0) * k) / 2 - x0 * k, oy = (H + (y1 - y0) * k) / 2 + y0 * k, X = v => ox + v * k, Y = v => oy - v * k;
    x.fillStyle = tok('--v-thumb-bg'); x.fillRect(0, 0, W, H); x.fillStyle = tok('--v-thumb-stock'); x.fillRect(X(0), Y(st.h), st.w * k, st.h * k); x.strokeStyle = tok('--v-thumb-edge'); x.lineWidth = 1; x.strokeRect(X(0) + 0.5, Y(st.h) + 0.5, st.w * k - 1, st.h * k - 1);
    x.lineJoin = 'round'; x.lineWidth = 1.1; const thLine = tok('--v-thumb-line');
    for (const s of sh) { x.beginPath(); s.pts.forEach((p, i) => i ? x.lineTo(X(p[0]), Y(p[1])) : x.moveTo(X(p[0]), Y(p[1]))); if (s.closed) x.closePath(); x.strokeStyle = s.c || thLine; x.stroke(); }
    return c.toDataURL('image/png');
  } catch { return ''; }
}
/* 1.777 : un projet sans vecteur (un modèle 3D seul, des images, des parcours de relief) n'est pas vide : avant, il n'était ni repris au rechargement de la page ni mis dans les fichiers récents */
function projHasContent(o) { const n = a => Array.isArray(a) && a.length > 0; return !!o && (n(o.shapes) || n(o.tps) || n(o.images) || !!(o.relief && n(o.relief.items))); }
function recentText() { const o = JSON.parse(projJSON()); delete o.tpData; return o; }
// mémorise le projet en cours (après ouverture ou enregistrement)
function recentAdd(name, handle) { if (!name) return; setTimeout(() => { try { const o = recentText(); if (!projHasContent(o)) return; recentPut({ key: 'f:' + name, name, when: Date.now(), text: JSON.stringify(o), thumb: projThumb(o), handle: handle || null }); } catch { } }, 50); }
async function recentOpen(e) {
  if (e.handle && e.handle.getFile) { try { let ok = !e.handle.queryPermission || (await e.handle.queryPermission({ mode: 'read' })) === 'granted' || (await e.handle.requestPermission({ mode: 'read' })) === 'granted'; if (ok) { const t = await (await e.handle.getFile()).text(); openProjectText(t); projKeep(/\.copo$/i.test(e.handle.name) ? e.handle : null); setCurFile(e.handle.name); recentAdd(e.handle.name, e.handle); return; } } catch { } } // le fichier a pu être déplacé : copie mémorisée
  openProjectText(e.text); projKeep(null); setCurFile(isSess(e.key) ? (e.file || '') : e.name); if (!isSess(e.key)) recentAdd(e.name, null); else { projDirty(true); recentDel(e.key); } /* session reprise : elle vit maintenant dans cette fenêtre */
}

// ---------- modèles de projet : bibliothèque dans le navigateur (même magasin que les récents, clés « tpl: »), fichiers .copotpl pour échanger ----------
const isTpl = k => typeof k === 'string' && k.startsWith('tpl:');
async function tplAll() { try { const db = await idb(); return await new Promise((res, rej) => { const q = db.transaction('recent').objectStore('recent').getAll(); q.onsuccess = () => res((q.result || []).filter(x => isTpl(x.key)).sort((a, b) => a.name.localeCompare(b.name))); q.onerror = () => rej(q.error); }); } catch { return []; } }
async function tplGet(key) { try { const db = await idb(); return await new Promise((res, rej) => { const q = db.transaction('recent').objectStore('recent').get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); } catch { return null; } }
async function tplPut(e) { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction('recent', 'readwrite'); tx.objectStore('recent').put(e); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); if (typeof confDirty === 'function') confDirty(); }
function tplText() { const o = JSON.parse(projJSON()); delete o.tpData; return o; } /* les parcours se recalculent à l'ouverture */
async function tplSaveAs() { closeMenus(); /* 1.723 (issue 99) : un modèle peut ne contenir que des réglages (brut, origine, machine, outils) */
  const def = (curFile || '').replace(/\.copo(-tpl)?$/i, '') || tr('Mon modèle'), nm = ((window.prompt && window.prompt(tr('Nom du modèle'), def)) || '').trim(); if (!nm) return;
  const L = await tplAll(), ex = L.find(x => x.name.toLowerCase() === nm.toLowerCase()); if (ex && !(window.confirm && window.confirm(trf('Le modèle « {n} » existe déjà. Le remplacer ?', { n: ex.name })))) return;
  try { const o = tplText(); await tplPut({ key: ex ? ex.key : 'tpl:' + uid(), name: nm, when: Date.now(), text: JSON.stringify(o), thumb: projThumb(o) }); toast(trf('Modèle « {n} » enregistré : il est sur l’écran d’accueil (Fichier › Nouveau à partir d’un modèle).', { n: nm })); } catch { toast(tr('Copie impossible : la mémoire du navigateur est pleine.')); } }
/* un modèle ouvre toujours un document « Sans titre » : Ctrl+S demande un nom, le modèle n'est jamais écrasé */
function tplStart(text, name) { openProjectText(text); projKeep(null); setCurFile(''); if (S.meta) S.meta.name = ''; /* nouveau projet : pas le nom du projet d'où vient le modèle (on risquait d'écraser ce fichier) */ projDirty(false); hist = [histEntry(null)]; delete hist[0].full; hi = 0; if (name) toast(trf('Nouveau document à partir du modèle « {n} ».', { n: name })); }
async function tplOpen(key) { const e = await tplGet(key); if (!e) return toast(tr('Modèle introuvable.')); if (!(await projGuard())) return; tplStart(e.text, e.name); }
function tplDefKey() { return LS.get('copo.tplDef') || ''; }
async function tplExport(key) { const e = await tplGet(key); if (!e) return; const nm = e.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'modele';
  const blob = new Blob([e.text], { type: 'application/x-copo-template' }); if (window.showSaveFilePicker && !window.claude) { try { const h = await window.showSaveFilePicker({ suggestedName: nm + '.copotpl', id: 'copo-modele', startIn: 'documents', types: [{ description: tr('Modèle COPO'), accept: { 'application/x-copo-template': ['.copotpl'] } }] }); const w = await h.createWritable(); await w.write(blob); await w.close(); toast(trf('Modèle exporté dans « {f} ».', { f: h.name })); return; } catch (er) { if (er && er.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nm + '.copotpl'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
/* fichier .copotpl ouvert (Ouvrir…, glisser-déposer, double-clic sur COPO installé) : nouveau document à partir de lui, et proposition de le garder dans la bibliothèque */
async function tplFromFile(text, fname) { const nm = String(fname || '').replace(/^.*[\\/]/, '').replace(/\.copo-?tpl$/i, '') || tr('Modèle');
  let o; try { o = JSON.parse(text); if (!o.shapes || !o.stock) throw 0; } catch { return toast(tr('Ce fichier n’est pas un modèle COPO.')); }
  tplStart(text, nm); const L = await tplAll(); if (L.some(x => x.text === text)) return;
  toastAct(trf('Modèle « {n} » ouvert en nouveau document.', { n: nm }), tr('Ajouter à mes modèles'), async () => { await tplPut({ key: 'tpl:' + uid(), name: nm, when: Date.now(), text, thumb: projThumb(o) }); toast(trf('Modèle « {n} » ajouté à vos modèles.', { n: nm })); }); }
function tplMenu(key, name, x, y, card) { const isDef = tplDefKey() === key;
  cmOpen([{ label: 'Nouveau document à partir de ce modèle', fn: () => card.click() },
    { label: isDef ? 'Ne plus utiliser pour « Nouveau »' : 'Utiliser pour « Nouveau document »', fn: () => { LS.set('copo.tplDef', isDef ? '' : key); document.querySelectorAll('.cowel [data-tpl]').forEach(c => c.classList.toggle('cw-def', !isDef && c.dataset.tpl === key)); toast(isDef ? tr('« Nouveau document » repart d’un document vierge.') : trf('« Nouveau document » part maintenant du modèle « {n} ».', { n: name })); } },
    { label: 'Renommer', fn: async () => { const e = await tplGet(key); if (!e) return; const nm = ((window.prompt && window.prompt(tr('Nom du modèle'), e.name)) || '').trim(); if (!nm) return; e.name = nm; await tplPut(e); const c = card.querySelector('.cw-nm'); if (c) c.textContent = nm; } },
    { label: 'Exporter (.copotpl)…', ico: 'copy', fn: () => tplExport(key) },
    '-',
    { label: 'Supprimer', ico: 'del', danger: true, fn: async () => { if (!(window.confirm && window.confirm(trf('Supprimer le modèle « {n} » ?', { n: name })))) return; await recentDel(key); if (tplDefKey() === key) LS.set('copo.tplDef', ''); card.remove(); const sec = document.querySelector('#cwTplSec'); if (sec && !sec.querySelector('.cw-it')) sec.hidden = true; } }], x, y, name); }
// exemples
const EXAMPLES = [
  { id: 'sample', name: 'Exemple COPO', obj: () => SAMPLE_PROJECT },
  { id: 'sampleRot', name: 'Exemple rotatif (4ᵉ axe)', obj: () => SAMPLE_ROTARY },
  { id: 'bass', name: 'Corps de basse (double face, relief)', url: 'exemples/corps-basse.copo' },
];
async function exampleOpen(x) {
  if (x.id === 'sample' || x.id === 'sampleRot') { act(x.id); return; }
  try { const t = await (await fetch(x.url)).text(); openProjectText(t); projKeep(null); setCurFile(tr(x.name)); toast(trf('Exemple « {n} » chargé.', { n: tr(x.name) })); } catch (er) { toast(tr('Exemple introuvable (hors ligne ?).')); }
}
// ---------- écran d'accueil ----------
function coWelClose() { const w = document.querySelector('.cowel'); if (!w) return false; LS.set('copo.welcomeOff', w.querySelector('#cwShow').checked ? '' : '1'); const tour = w.querySelector('#cwTour').checked; if (!tour) LS.set('copo.tourDone', '1'); /* décochée : ne plus la proposer */ w.remove(); return tour; }
function coWelcome() {
  if (document.querySelector('.cowel')) return;
  const T = coT, w = coMk('cowel'); w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'cwT');
  const tourDef = LS.get('copo.tourDone') !== '1';
  w.innerHTML = '<div class="about-card cw-card"><div class="about-head"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 24h12"/><path d="M15 24c4.5 0 8-2.4 8.8-6 .8-3.7-1.6-7-5.2-7-3 0-5.2 2.4-4.8 5.1.3 2.3 2.5 3.6 4.5 2.8 1.7-.7 2.3-2.6 1.4-4"/><path d="M24 24h5"/></svg><div><b id="cwT">' + T('Bienvenue dans COPO') + '</b><span class="mono">' + T('Version') + ' ' + ($('#aboutVer') ? $('#aboutVer').textContent : '') + '</span></div></div>'
    + '<p>' + T('Logiciel libre de FAO : dessinez, ajoutez du relief, créez vos parcours d’outils et sortez le G-code de votre machine, directement dans le navigateur.') + '</p><div class="cw-rule" aria-hidden="true"></div>'
    + '<div class="cw-sec" id="cwRecSec" hidden><h5>' + T('Fichiers récents') + '</h5><div class="cw-strip" id="cwRec"></div></div>'
    + '<div class="cw-sec" id="cwTplSec" hidden><h5>' + T('Modèles') + '</h5><div class="cw-strip" id="cwTpl"></div></div>'
    + '<div class="cw-sec"><h5>' + T('Exemples') + '</h5><div class="cw-strip" id="cwEx"></div></div>'
    + '<div class="cw-foot"><label><input type="checkbox" id="cwShow"' + (LS.get('copo.welcomeOff') === '1' ? '' : ' checked') + '> ' + T('Montrer à chaque fois') + '</label><label><input type="checkbox" id="cwTour"' + (tourDef ? ' checked' : '') + '> ' + T('Visite rapide') + '</label><span class="sp"></span>'
    + '<button data-cw="open">' + T('Ouvrir…') + '</button><button class="primary" data-cw="new">' + T('Nouveau document') + '</button></div></div>';
  const card = (name, sub, thumb, data) => { const b = document.createElement('button'); b.className = 'cw-it'; Object.assign(b.dataset, data); b.innerHTML = '<span class="cw-th">' + (thumb ? '<img alt="" src="' + thumb + '">' : '') + '</span><span class="cw-nm"></span><span class="cw-sub mono"></span>'; b.querySelector('.cw-nm').textContent = name; b.querySelector('.cw-sub').textContent = sub || ''; b.title = name; return b; };
  const ex = w.querySelector('#cwEx');
  for (const x of EXAMPLES) { const b = card(T(x.name), '', x.obj ? projThumb(x.obj()) : '', { ex: x.id }); ex.appendChild(b);
    if (x.url) fetch(x.url).then(r => r.json()).then(o => { const im = b.querySelector('.cw-th'); im.innerHTML = '<img alt="" src="' + projThumb(o) + '">'; }).catch(() => { }); }
  const when = t => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString(LANG === 'fr' ? 'fr-FR' : undefined, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(LANG === 'fr' ? 'fr-FR' : undefined, { day: 'numeric', month: 'short' }); };
  let REC = [];
  { const st = w.querySelector('#cwRec'); st.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && st.scrollWidth > st.clientWidth) { e.preventDefault(); st.scrollLeft += e.deltaY; } }, { passive: false }); } // 1.618 : la molette fait défiler les fichiers récents de côté
  recentAll().then(L => { REC = L; if (!L.length) return; const box = w.querySelector('#cwRec'); w.querySelector('#cwRecSec').hidden = false;
    for (const e of L) { const b = card(isSess(e.key) ? T('Session non enregistrée') : e.name.replace(/\.copo$/i, ''), (isSess(e.key) ? (e.file ? e.file.replace(/\.copo$/i, '') + ' · ' : '') : '') + when(e.when), e.thumb, { rec: e.key }); if (isSess(e.key)) b.classList.add('cw-sess');
      const x = document.createElement('span'); x.className = 'cw-x'; x.setAttribute('role', 'button'); x.setAttribute('aria-label', T('Retirer de la liste')); x.title = T('Retirer de la liste'); x.textContent = '×'; x.dataset.recx = e.key; b.appendChild(x); box.appendChild(b); } });
  tplAll().then(L => { if (!L.length) return; const box = w.querySelector('#cwTpl'); w.querySelector('#cwTplSec').hidden = false; const def = tplDefKey();
    for (const e of L) { const b = card(e.name, e.key === def ? T('utilisé par « Nouveau »') : '', e.thumb, { tpl: e.key }); if (e.key === def) b.classList.add('cw-def'); b.title = T('Clic droit : utiliser pour « Nouveau », renommer, exporter, supprimer');
      b.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); tplMenu(e.key, e.name, ev.clientX, ev.clientY, b); }); longPress(b, ev => { const r = b.getBoundingClientRect(); tplMenu(e.key, e.name, r.left + 30, r.top + 30, b); }); box.appendChild(b); } });
  const go = fn => { const tour = coWelClose(); Promise.resolve(fn && fn()).finally(() => { if (tour) setTimeout(coTour, 400); else coTabSoon(curTab, 600); }); };
  w.addEventListener('click', e => {
    const rx = e.target.closest('[data-recx]'); if (rx) { e.stopPropagation(); const k = rx.dataset.recx; recentDel(k); rx.closest('.cw-it').remove(); if (!w.querySelector('#cwRec .cw-it')) w.querySelector('#cwRecSec').hidden = true; return; }
    const b = e.target.closest('[data-cw],[data-ex],[data-rec],[data-tpl]'); if (!b && e.target !== w) return;
    if (!b) return go();
    if (b.dataset.cw === 'new') return go(() => { if (S.shapes.length || S.tps.length || S.images.length || tplDefKey()) { newArm = Date.now(); act('new'); } });
    if (b.dataset.cw === 'open') return go(() => act('open'));
    if (b.dataset.ex) return go(() => exampleOpen(EXAMPLES.find(x => x.id === b.dataset.ex)));
    if (b.dataset.rec) { const r = REC.find(x => x.key === b.dataset.rec); if (r) return go(() => recentOpen(r)); }
    if (b.dataset.tpl) return go(() => tplOpen(b.dataset.tpl));
  });
  w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); go(); } });
  setTimeout(() => { const f = w.querySelector('.primary'); if (f) f.focus(); }, 30);
}
(function coInit() {
  setTimeout(() => { CO.ready = true; if (!coOn('copo.welcomeOff')) coWelcome(); else { if (BLANK_START) toast(tr('Nouveau document. Votre dernière session est dans Fichier › Fichiers récents et exemples.')); coTabSoon(curTab, 800); } }, 600);
})();


// ---------- import PDF / AI (tracés vectoriels de la première page, courbes conservées ; PDF.js chargé à la demande) ----------
let pdfjsP = null;
function pdfjsLoad() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  return pdfjsP || (pdfjsP = new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = 'lib/pdf.js'; sc.onload = () => { if (!window.pdfjsLib) return ko(new Error('PDF.js')); window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.js'; ok(window.pdfjsLib); }; sc.onerror = () => { pdfjsP = null; ko(new Error('Le lecteur de PDF n’a pas pu se charger : vérifiez la connexion ou ouvrez COPO depuis le site.')); }; document.head.appendChild(sc); }));
}
async function importPdfFile(f) {
  try {
    const buf = await f.arrayBuffer(), head = new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)));
    if (!/%PDF-/.test(head)) throw new Error(/^%!PS/.test(head) ? 'Ce fichier AI est d’un ancien format (PostScript) : réenregistrez-le depuis Illustrator avec « Créer un fichier compatible PDF », ou exportez-le en PDF ou en SVG.' : 'Ce fichier n’est pas un PDF lisible.');
    toast('Lecture du fichier…');
    const lib = await pdfjsLoad(), doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    const r = await importPDFDoc(doc, lib); commit(); renderSel(); fit(); setTool('select');
    toast(trf('{n} vecteur(s) importé(s) en mm, courbes conservées', { n: r.n }) + (r.layers > 1 ? ', ' + trf('{l} calques', { l: r.layers }) : '') + (r.pages > 1 ? ' (' + trf('page 1 sur {p}', { p: r.pages }) + ')' : '') + (r.text ? '. ' + tr('Les textes non vectorisés sont ignorés : vectorisez-les avant l’export.') : '.'));
  } catch (e) { toast(e.message || 'Fichier illisible.'); }
}
async function importPDFDoc(doc, lib) {
  const page = await doc.getPage(1), ol = await page.getOperatorList(), O = lib.OPS, k = 25.4 / 72, out = [];
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  let M = [1, 0, 0, 1, 0, 0], text = false; const stack = [], mc = [], ocNow = () => { for (let q = mc.length - 1; q >= 0; q--) if (mc[q]) return mc[q]; return null; }, PAINT = new Set([O.stroke, O.closeStroke, O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke].filter(v => v !== undefined));
  let pend = null;
  const build = (ops, c, T) => { // sous-chemins en nœuds de Bézier, en mm
    const P = (x, y) => [(T[0] * x + T[2] * y + T[4]) * k, (T[1] * x + T[3] * y + T[5]) * k], subs = []; let cur = null, j = 0, cx = 0, cy = 0, sx = 0, sy = 0;
    const flush = () => { if (cur && cur.nodes.length > 1) subs.push(cur); cur = null; };
    const start = () => { if (!cur) { const p = P(cx, cy); cur = { nodes: [NODE(p[0], p[1])], closed: false }; } };
    const cub = (x1, y1, x2, y2, x3, y3) => { start(); const l = cur.nodes[cur.nodes.length - 1], a = P(x1, y1), b = P(x2, y2), e = P(x3, y3); l.o = [a[0] - l.x, a[1] - l.y]; cur.nodes.push(NODE(e[0], e[1], [b[0] - e[0], b[1] - e[1]])); cx = x3; cy = y3; };
    const close = () => { if (cur) { const a = cur.nodes[0], b = cur.nodes[cur.nodes.length - 1]; if (cur.nodes.length > 1 && Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) { a.i = b.i; cur.nodes.pop(); } cur.closed = true; flush(); } cx = sx; cy = sy; };
    for (const op of ops) {
      if (op === O.moveTo) { flush(); cx = sx = c[j++]; cy = sy = c[j++]; start(); }
      else if (op === O.lineTo) { start(); cx = c[j++]; cy = c[j++]; const p = P(cx, cy); cur.nodes.push(NODE(p[0], p[1])); }
      else if (op === O.curveTo) { const v = c.slice(j, j + 6); j += 6; cub(...v); }
      else if (op === O.curveTo2) { const v = c.slice(j, j + 4); j += 4; cub(cx, cy, v[0], v[1], v[2], v[3]); } // v : 1er point de contrôle = point courant
      else if (op === O.curveTo3) { const v = c.slice(j, j + 4); j += 4; cub(v[0], v[1], v[2], v[3], v[2], v[3]); } // y : 2e point de contrôle = point final
      else if (op === O.closePath) close();
      else if (op === O.rectangle) { flush(); const x = c[j++], y = c[j++], w = c[j++], h = c[j++]; cx = sx = x; cy = sy = y; const q = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => P(a, b)); subs.push({ nodes: q.map(p => NODE(p[0], p[1])), closed: true }); }
    }
    flush(); return subs;
  };
  const F = ol.fnArray, A = ol.argsArray;
  for (let i = 0; i < F.length; i++) {
    const fn = F[i], a = A[i];
    if (fn === O.save) stack.push(M);
    else if (fn === O.restore) { M = stack.pop() || [1, 0, 0, 1, 0, 0]; pend = null; }
    else if (fn === O.transform) M = mul(M, a);
    else if (fn === O.paintFormXObjectBegin) { stack.push(M); if (a && a[0]) M = mul(M, a[0]); }
    else if (fn === O.paintFormXObjectEnd) M = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === O.constructPath) pend = build(a[0], a[1], M); // le tracé n'est gardé que s'il est peint (pas les masques de détourage)
    else if (fn === O.beginMarkedContent) mc.push(null);
    else if (fn === O.beginMarkedContentProps) { const d = a && a[0] === 'OC' ? a[1] : null; mc.push(d ? (d.type === 'OCG' ? d.id : d.ids && d.ids[0]) || null : null); } /* calque PDF (groupe de contenu optionnel) */
    else if (fn === O.endMarkedContent) mc.pop();
    else if (PAINT.has(fn)) { const oc = ocNow(); if (pend) for (const sp of pend) { const sh = { nodes: sp.nodes, closed: sp.closed, oc }; refresh(sh); if (sh.pts && sh.pts.length > 1) out.push(sh); } pend = null; }
    else if (fn === O.endPath || fn === O.clip || fn === O.eoClip) { if (fn === O.endPath) pend = null; }
    else if (fn === O.showText || fn === O.showSpacedText) text = true;
  }
  // un même tracé peint deux fois (fond + contour) n'est gardé qu'une fois
  const key = s => (s.oc || '') + '|' + s.nodes.length + ':' + s.nodes.map(n => n.x.toFixed(3) + ',' + n.y.toFixed(3)).join(';'), seen = new Set(), uniq = out.filter(s => { const q = key(s); if (seen.has(q)) return false; seen.add(q); return true; });
  if (!uniq.length) throw new Error(text ? 'Aucun vecteur dans ce fichier, seulement du texte : vectorisez les textes (Illustrator : Texte › Vectoriser) puis réexportez.' : 'Aucun vecteur trouvé (le fichier ne contient peut-être qu’une image).');
  let cfg = null; try { cfg = await doc.getOptionalContentConfig(); } catch { }
  const ids = [...new Set(uniq.map(s => s.oc).filter(Boolean))], gname = id => { try { const g = cfg && cfg.getGroup(id); return (g && g.name) || id; } catch { return id; } };
  if (ids.length + (uniq.some(s => !s.oc) ? 1 : 0) > 1) { const L = ids.map(id => { let h = false; try { const g = cfg && cfg.getGroup(id); h = !!(g && g.visible === false); } catch { } return { name: gname(id), hidden: h }; });
    if (uniq.some(s => !s.oc)) L.unshift({ name: tr('Sans calque') }); const map = impLayers(L); for (const s of uniq) s.layer = map[s.oc ? gname(s.oc) : tr('Sans calque')]; }
  const n = placeImported(uniq); return { n, pages: doc.numPages, text, layers: ids.length };
}


// ---------- paramètres (Édition › Paramètres) : rubriques à gauche, contenu qui défile à droite ----------
/* 1.655 : au premier lancement sur cette machine, petit calcul d'essai (un dixième de seconde environ) : sur un ordinateur lent, la résolution du relief part en Standard
   (en Haute, un gros projet de reliefs peut saturer la mémoire et figer tout le PC) ; ne joue qu'une fois, et jamais si la personne a déjà choisi */
function relQAuto() { try { if (LS.get('copo.relQ') || LS.get('copo.relQauto')) return; LS.set('copo.relQauto', '1');
  const n = 1 << 20, a = new Float32Array(n), b = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = (i * 2654435761 % 1000) / 1000;
  let best = Infinity, s = 0; for (let k = 0; k < 3; k++) { const t0 = performance.now(); for (let r = 0; r < 6; r++) { for (let i = 1; i < n - 1; i++) { const v = Math.max(a[i - 1], a[i], a[i + 1]) * 0.5 + Math.sqrt(a[i] + r); b[i] = v; s += v; } a.set(b); } best = Math.min(best, performance.now() - t0); }
  const mem = navigator.deviceMemory; /* Chrome, Edge, Brave seulement, en Go arrondis */
  relQAuto.ms = Math.round(best); /* machine récente : 10 à 30 ms ; PC portable des années 2010 : 50 ms et plus */
  if (best > 45 || (mem && mem <= 2)) { LS.set('copo.relQ', 'std'); setTimeout(() => toast(tr('Ordinateur peu rapide : résolution du relief réglée sur Standard pour éviter les blocages (Paramètres › Affichage pour la changer).')), 2500); }
  return s; } catch { } }
relQAuto();
const relLevel = () => { const v = LS.get('copo.relQ'); return v === 'std' || v === 'fast' ? 0 : v === 'vhigh' ? 2 : 1; }; /* résolution d'affichage du relief : standard, haute (défaut), très haute */
const CFG_ICO = { ia: '<path d="M12 3l1.9 4.9L19 10l-5.1 2.1L12 17l-1.9-4.9L5 10l5.1-2.1z"/><path d="M19 15l.8 1.9 1.9.8-1.9.8L19 20.5l-.8-2-1.9-.8 1.9-.8z"/>', data: '<path d="M12 3v11M7.5 9.5 12 14l4.5-4.5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>', keys: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M8 14h8"/>', dlib: '<path d="M5 4v16M9 4v16M13 4v16"/><path d="M16.5 4.5l3.5 15"/>', nav3d: '<path d="M12 3l7 4v8l-7 4-7-4V7z"/><path d="M5 7l7 4 7-4M12 11v8"/><path d="M3 18c3 3.5 15 3.5 18 0"/>', gen: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M5.5 18.5l1.9-1.9M16.6 7.4l1.9-1.9"/>', units: '<path d="M3 16.5 16.5 3l4.5 4.5L7.5 21z"/><path d="M7 13l1.8 1.8M10 10l1.8 1.8M13 7l1.8 1.8"/>', machine: '<rect x="4" y="3" width="16" height="7" rx="1"/><path d="M12 10v5M9.5 15h5l-1 3h-3z"/><path d="M3 21h18"/>', snap: '<path d="M5 4v7a7 7 0 0 0 14 0V4"/><path d="M5 8h4M15 8h4"/>', view: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>', sim: '<path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>' };
function cfgFill() {
  $('#cfgWelcome').checked = LS.get('copo.welcomeOff') !== '1'; $('#cfgTips').checked = LS.get('copo.tipsOff') !== '1';
  $('#cfgRelQ').value = ['std', 'high', 'vhigh'][relLevel()]; $('#cfgSimQ').value = $('#v3Q').value || '1'; $('#cfgRelShow').checked = !!(S.relief && S.relief.show !== false);
  $$('#cfg [data-cfgui]').forEach(c => { c.checked = S.ui[c.dataset.cfgui] !== false && !!S.ui[c.dataset.cfgui]; }); snapFill(); langMarks();
}
function cfgSpy() { const b = $('#cfgBody'), secs = $$('#cfgBody .cfg-sec'); let cur = secs[0]; for (const x of secs) if (x.offsetTop - b.offsetTop <= b.scrollTop + 24) cur = x; $$('#cfgNav button').forEach(n => { const on = n.dataset.go === cur.dataset.cfg; if (on && !n.classList.contains('on')) { const nv = n.parentElement; if (nv.scrollWidth > nv.clientWidth) nv.scrollLeft = Math.max(0, n.offsetLeft - nv.clientWidth / 2 + n.offsetWidth / 2); } n.classList.toggle('on', on); }); }
function cfgOpen(sec) {
  closeMenus(); const w = $('#cfg'); cfgFill(); w.hidden = false;
  const b = $('#cfgBody'), t = sec && b.querySelector('[data-cfg="' + sec + '"]'); b.style.scrollBehavior = 'auto'; b.scrollTop = t ? t.offsetTop - b.offsetTop : 0; b.style.scrollBehavior = ''; cfgSpy();
  setTimeout(() => { const f = w.querySelector('.cfg-nav button.on') || w.querySelector('.cfg-nav button'); if (f) f.focus({ preventScroll: true }); }, 0);
}
function cfgClose() { const w = $('#cfg'); if (w && !w.hidden) { w.hidden = true; renderGcode && (gcDirty = true, renderGcode()); } }
function gcPostName() { const el = $('#gcPostName'); if (!el) return; const o = $('#mPost') && $('#mPost').selectedOptions[0]; el.textContent = o ? o.textContent : ''; }
(function cfgInit() {
  const nav = $('#cfgNav'); for (const x of $$('#cfgBody .cfg-sec')) { const b = document.createElement('button'); b.type = 'button'; b.dataset.go = x.dataset.cfg; b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (CFG_ICO[x.dataset.ico] || '') + '</svg><span>' + x.querySelector('h2').textContent + '</span>'; b.onclick = () => { const bd = $('#cfgBody'); bd.scrollTop = x.offsetTop - bd.offsetTop; }; nav.appendChild(b); }
  $('#cfgBody').addEventListener('scroll', () => requestAnimationFrame(cfgSpy));
  $('#cfg').addEventListener('click', e => { if (e.target.id === 'cfg') cfgClose(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#cfg').hidden && !document.querySelector('.cobub, .cowel')) { e.preventDefault(); cfgClose(); } });
  $('#cfgWelcome').onchange = e => LS.set('copo.welcomeOff', e.target.checked ? '' : '1');
  $('#cfgTips').onchange = e => { if (e.target.checked) { LS.set('copo.tipsOff', ''); } else LS.set('copo.tipsOff', '1'); };
  $('#cfgDlibMode').value = DLIB.mode(); $('#cfgDlibMode').onchange = async e => { if (e.target.value === 'dir' && !window.showDirectoryPicker) { toast(tr('Ce navigateur ne permet pas d’utiliser un dossier de l’ordinateur (Firefox ; dans Brave, activez brave://flags/#file-system-access-api) : la bibliothèque reste dans le navigateur. Pour garder la configuration hors du navigateur : Paramètres › Sauvegarde, Exporter la configuration.')); e.target.value = 'idb'; return; } LS.set('copo.dlibMode', e.target.value); if (e.target.value === 'dir' && !(await dlMetaGet('dir'))) await dlibPickDir(); dlibCfgSync(); if (!$('#dlib').hidden) dlibRender(); };
  $('#cfgDlibTh').value = LS.get('copo.dlibTh') || '132'; $('#cfgDlibTh').onchange = e => { LS.set('copo.dlibTh', e.target.value); dlibThSync(); };
  $('#cfgDlibDbl').checked = LS.get('copo.dlibDbl') !== '0'; $('#cfgDlibDbl').onchange = e => LS.set('copo.dlibDbl', e.target.checked ? '1' : '0'); dlibCfgSync();
  $('#cfgTpAuto').value = tpManual() ? 'manual' : 'auto'; $('#cfgTpAuto').onchange = e => { LS.set('copo.tpAuto', e.target.value); if (e.target.value === 'auto') recomputeAll(); tpStaleUi(); }; tpAutoUi();
  $('#cfgTheme').value = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'; $('#cfgTheme').onchange = e => themeSet(e.target.value); $('#cfgSheet').value = sheetBlue() ? 'blue' : ''; $('#cfgSheet').onchange = e => sheetSet(e.target.value); $('#cfgView').value = viewDef(); $('#cfgView').onchange = e => { try { LS.set('copo.viewDef', e.target.value); } catch { } VIEWS.userHid3 = e.target.value === 'd2'; viewSet(e.target.value); };
  $('#cfgMat3d').value = MAT3D[LS.get('copo.mat3d')] ? LS.get('copo.mat3d') : 'orange'; $('#cfgMat3d').onchange = e => { LS.set('copo.mat3d', e.target.value); if (typeof rvReq === 'function') rvReq(); if (typeof V3 !== 'undefined' && V3.gl && !$('#v3d').hidden) v3Render(); };
  $('#cfgZoom3d').value = LS.get('copo.zoom3d') || 'cursor'; $('#cfgZoom3d').onchange = e => LS.set('copo.zoom3d', e.target.value);
  $('#cfgTrackpad').value = LS.get('copo.trackpad') || 'mac'; $('#cfgTrackpad').onchange = e => { LS.set('copo.trackpad', e.target.value); v3HelpSync(); }; $('#cfgTrackpad').closest('label').hidden = !IS_MAC;
  $('#cfgMouse3d').value = LS.get('copo.mouse3d') || 'cad'; $('#cfgMouse3d').onchange = e => { LS.set('copo.mouse3d', e.target.value); v3HelpSync(); };
  { const sync = () => { const v = LS.get('copo.orbit') || 'cursor'; for (const b of $$('#cfgOrbit button')) b.setAttribute('aria-pressed', b.dataset.orb === v); }; for (const b of $$('#cfgOrbit button')) b.onclick = () => { LS.set('copo.orbit', b.dataset.orb); sync(); }; sync(); }
  $('#cfgRelQ').onchange = e => { LS.set('copo.relQ', e.target.value); relDirty = true; if (typeof RV !== 'undefined') { RV.sig = ''; RV.lastBuild = 0; rvSync(); rvReq(); } if (typeof drawRelief !== 'undefined') drawRelief.last = 0; draw(); };
  $('#cfgSimQ').onchange = e => { $('#v3Q').value = e.target.value; LS.set('copo.simQ', e.target.value); };
  $('#cfgRelShow').onchange = e => { const c = $('#relShow'); if (c && c.checked !== e.target.checked) { c.checked = e.target.checked; c.dispatchEvent(new Event('change')); } };
  $$('#cfg [data-cfgui]').forEach(c => c.onchange = () => { const k = c.dataset.cfgui; S.ui[k] = c.checked; if (SNAP_PREF.includes(k)) { snapVer++; snapSave(); } refreshToggles(); draw(); if (k === 'tpLabels' && V3.S3) v3Ui(); });
  const mp = $('#mPost'); if (mp) { mp.addEventListener('change', () => setTimeout(gcPostName, 0)); new MutationObserver(gcPostName).observe(mp, { childList: true }); } gcPostName();
})();


// bouton Enregistrer : point bleu tant que des modifications ne sont pas enregistrées
/* nom du fichier en cours, affiché à côté de COPO et dans l'onglet du navigateur ; un point si des modifications ne sont pas enregistrées */
let curFile = ''; try { curFile = LS.get(WKY('copo.curFile')) || ''; } catch { }
function setCurFile(n) { curFile = String(n || ''); try { LS.set(WKY('copo.curFile'), curFile); } catch { } showCurFile(); }
function showCurFile() { const e = document.getElementById('curFile'), n = (curFile || tr('Sans titre')).replace(/\.copo$/i, ''); if (e) { e.textContent = n; e.title = tr('Fichier en cours') + ' : ' + n; e.classList.toggle('dirty', !!projDirtyV); } document.title = (projDirtyV ? '• ' : '') + n + ' — COPO'; }
setTimeout(showCurFile, 0);
let projDirtyV = false; function projDirty(v) { if (projDirtyV === v) return; projDirtyV = v; try { LS.set(WKY('copo.dirty'), v ? '1' : ''); } catch { } showCurFile(); const b = document.getElementById('tbSave'); if (b) { b.classList.toggle('dirty', v); b.dataset.tip = v ? tr('Enregistrer le projet (Ctrl+S) : modifications non enregistrées') : tr('Enregistrer le projet (Ctrl+S)'); } }

// ---------- bibliothèque de machines : plusieurs profils (nom, post-processeur, vitesses, Z, course, broche, notes) ----------
const MACH = { list: [], id: null };
function machStore() { const it = MACH.list.find(x => x.id === MACH.id); if (it) it.m = JSON.parse(JSON.stringify(S.machine)); LS.set('copo.machines', JSON.stringify(MACH.list)); LS.set('copo.machineId', MACH.id || ''); machUi(); if (typeof pjModeSync === 'function' && document.getElementById('stRotWarn')) pjModeSync(); }
function machLoad() {
  try { MACH.list = JSON.parse(LS.get('copo.machines') || '[]') || []; } catch { MACH.list = []; }
  if (!MACH.list.length) { const def = { id: 'm' + Date.now().toString(36), m: { ...MACH_DEF, name: 'Machine par défaut', ...POS_DEF() } }; MACH.list = [def]; const old = S.machine; if (old && old.post && old.post !== 'grbl') { const it = { id: 'm' + (Date.now() + 1).toString(36), m: { ...JSON.parse(JSON.stringify(old)), name: old.name || 'Ma machine (réglages précédents)' } }; MACH.list.push(it); MACH.id = it.id; LS.set('copo.machineId', it.id); } }
  else if (!LS.get('copo.machFix1')) { const d = MACH.list.find(x => /^(Machine par défaut|Default machine)$/.test(x.m.name || '')); if (d && d.m.post !== 'grbl') { d.m.name = 'Ma machine (réglages précédents)'; MACH.list.unshift({ id: 'm' + Date.now().toString(36), m: { ...MACH_DEF, name: 'Machine par défaut' } }); } } LS.set('copo.machFix1', '1');
  for (const x of MACH.list) { if (x.m.name === 'Default machine') x.m.name = 'Machine par défaut'; else if (x.m.name === 'My machine (previous settings)') x.m.name = 'Ma machine (réglages précédents)'; } /* noms enregistrés en français, traduits à l'affichage */
  if (!LS.get('copo.posDef2')) { for (const x of MACH.list) { const f = x.m.posF; if (x.m.name === 'Machine par défaut' && f && f.m === 'work' && f.z === 10 && f.x === undefined && f.y === undefined) { f.x = 0; f.y = 0; } } LS.set('copo.posDef2', '1'); }
  if (!LS.get('copo.posDef1')) { for (const x of MACH.list) if (x.m.name === 'Machine par défaut' && x.m.post === 'grbl' && !x.m.posS && !x.m.posE && !x.m.posF) Object.assign(x.m, POS_DEF()); LS.set('copo.posDef1', '1'); }
  MACH.id = LS.get('copo.machineId'); if (!MACH.list.some(x => x.id === MACH.id)) MACH.id = MACH.list[0].id;
  S.machine = { ...MACH_DEF, ...JSON.parse(JSON.stringify(MACH.list.find(x => x.id === MACH.id).m)) }; syncMachine(); machStore();
}
function machPostLabel(m) { try { return tr(postOf(m).name || postOf(m).short || m.post); } catch { return m.post; } }
function machUi() {
  const M = S.machine, nm = M.name || tr('Machine'); const b = $('#pjMachName'); if (b) { b.textContent = nm; $('#pjMachPost').textContent = machPostLabel(M); }
  const w = $('#pjMachWarn'); if (w) { const st = S.stock, ax = +M.areaX || 0, ay = +M.areaY || 0, az = +M.areaZ || 0, out = []; if (ax && st.w > ax + 1e-6) out.push('X ' + fr(st.w, 1) + ' > ' + fr(ax, 1)); if (ay && st.h > ay + 1e-6) out.push('Y ' + fr(st.h, 1) + ' > ' + fr(ay, 1)); if (az && st.t > az + 1e-6) out.push('Z ' + fr(st.t, 1) + ' > ' + fr(az, 1));
    w.hidden = !out.length; if (out.length) w.textContent = '⚠ ' + trf('Le brut dépasse la course de « {m} » ({d} mm) : la machine n’atteindra pas tout le brut. Vérifiez ses dimensions ou la machine choisie.', { m: nm, d: out.join(', ') }); }
  const L = $('#machList'); if (L && !$('#machWin').hidden) { const same = L.children.length === MACH.list.length && MACH.list.every((it, i) => L.children[i].dataset.id === it.id); if (!same) L.innerHTML = ''; // éléments gardés d'un rendu à l'autre : un clic n'est jamais perdu pendant une mise à jour
    MACH.list.forEach((it, i) => { const m = it.id === MACH.id ? S.machine : it.m; let el = same ? L.children[i] : null; if (!el) { el = document.createElement('button'); el.type = 'button'; el.dataset.id = it.id; el.setAttribute('role', 'option'); el.innerHTML = '<i class="ck"></i><b></b><small></small>'; el.onclick = () => machUse(it.id); L.appendChild(el); }
      el.className = 'mach-it' + (it.id === MACH.id ? ' on' : ''); el.setAttribute('aria-selected', it.id === MACH.id); const zone = m.areaX && m.areaY ? ' · ' + fr(+m.areaX, 0) + ' × ' + fr(+m.areaY, 0) + (m.areaZ ? ' × ' + fr(+m.areaZ, 0) : '') + ' mm' : '';
      el.querySelector('b').textContent = m.name || tr('Machine'); el.querySelector('small').textContent = machPostLabel(m) + zone; });
    $('#machDelBtn').disabled = MACH.list.length < 2; }
}
function machFill() { const M = S.machine; $('#mName').value = M.name || ''; $('#mRot').checked = !!M.rotary; $('#mRotL').value = M.rotL || 'A'; $('#mRotLRow').hidden = !M.rotary; for (const [id, k] of [['#mAreaX', 'areaX'], ['#mAreaY', 'areaY'], ['#mAreaZ', 'areaZ'], ['#mRpmMin', 'rpmMin'], ['#mRpmMax', 'rpmMax']]) $(id).value = M[k] ? M[k] : ''; $('#mNotes').value = M.notes || ''; }
function machAfter() { syncMachine(); if (typeof vpUiSync === 'function') vpUiSync(); if (typeof rotAxSync === 'function') rotAxSync(); if (typeof libSyncProject === 'function') { libSyncProject(); libRender && libRender(); } pjSummary(); gcDirty = true; renderGcode(); machFill(); LS.set('copeau.machine', JSON.stringify(S.machine)); machStore(); }
function machUse(id) { if (id === MACH.id) return; machStore(); const it = MACH.list.find(x => x.id === id); if (!it) return; MACH.id = id; S.machine = { ...MACH_DEF, ...JSON.parse(JSON.stringify(it.m)) }; machAfter(); toast(trf('Machine « {m} » choisie.', { m: S.machine.name || '' })); }
function machNew() { machStore(); const n = MACH.list.length + 1, it = { id: 'm' + Date.now().toString(36), m: { ...MACH_DEF, name: trf('Nouvelle machine {n}', { n }) } }; MACH.list.push(it); MACH.id = it.id; S.machine = { ...it.m }; machAfter(); setTimeout(() => { $('#machBody').scrollTop = 0; const i = $('#mName'); i.focus(); i.select(); }, 30); }
function machDup() { machStore(); const src = S.machine, it = { id: 'm' + Date.now().toString(36), m: { ...JSON.parse(JSON.stringify(src)), name: (src.name || tr('Machine')) + ' ' + tr('(copie)') } }; MACH.list.push(it); MACH.id = it.id; S.machine = { ...it.m }; machAfter(); }
function machDel() { if (MACH.list.length < 2) return; const i = MACH.list.findIndex(x => x.id === MACH.id), nm = S.machine.name || ''; if (!confirmArm('machDelBtn')) return; MACH.list.splice(i, 1); MACH.id = MACH.list[Math.max(0, i - 1)].id; S.machine = { ...MACH_DEF, ...JSON.parse(JSON.stringify(MACH.list.find(x => x.id === MACH.id).m)) }; machAfter(); toast(trf('Machine « {m} » supprimée.', { m: nm })); }
function confirmArm(id) { const b = document.getElementById(id), now = Date.now(); if (b.dataset.arm && now - +b.dataset.arm < 3000) { delete b.dataset.arm; b.textContent = tr('Supprimer'); b.classList.remove('armed'); return true; } b.dataset.arm = now; b.textContent = tr('Confirmer ?'); b.classList.add('armed'); setTimeout(() => { if (b.dataset.arm && Date.now() - +b.dataset.arm >= 2900) { delete b.dataset.arm; b.textContent = tr('Supprimer'); b.classList.remove('armed'); } }, 3000); return false; }
/* 1.741 (issue 114) : vitesses et courses lues sur la carte (GRBL, grblHAL, FluidNC) : $110/$111 = vitesse maxi X/Y (mm/min), $130-$132 = courses. */
async function machReadFromCnc() {
  if (typeof window.cncReadMachine !== 'function') return;
  const r = await window.cncReadMachine(); if (!r) { toast(tr('Connectez d’abord la machine dans l’onglet Usiner (USB ou Wi-Fi), puis revenez ici.')); return; }
  const g = k => { const v = +r.set[k]; return v > 0 ? v : 0; }, vx = g(110), vy = g(111), cx = g(130), cy = g(131), cz = g(132), M = S.machine, out = [];
  if (vx || vy) { const v = Math.round(Math.min(vx || vy, vy || vx)); M.rapid = v; M.maxFeed = v; out.push(trf('rapides et avance maximale {v} mm/min', { v: fr(v, 0) })); }
  if (cx && cy) { M.areaX = Math.round(cx); M.areaY = Math.round(cy); if (cz) M.areaZ = Math.round(cz); out.push(trf('course {x} × {y} × {z} mm', { x: fr(M.areaX, 0), y: fr(M.areaY, 0), z: cz ? fr(M.areaZ, 0) : '—' })); }
  if (!out.length) { toast(tr('La machine n’a pas donné ses réglages $110, $111, $130 et $131 : rien n’a été changé.')); return; }
  machAfter(); toast(tr('Lu sur la machine :') + ' ' + out.join(', ') + '.');
}
function machOpen() { closeMenus(); machFill(); $('#machWin').hidden = false; machUi(); $('#machBody').scrollTop = 0; setTimeout(() => { const f = document.querySelector('#machList .mach-it.on'); if (f) f.focus({ preventScroll: true }); }, 0); }
function machClose() { const w = $('#machWin'); if (w && !w.hidden) { w.hidden = true; machStore(); pjSummary(); gcDirty = true; renderGcode(); } }
(function machInit() {
  $('#mName').addEventListener('input', e => { S.machine.name = e.target.value.trim(); machStore(); });
  for (const [id, k] of [['#mAreaX', 'areaX'], ['#mAreaY', 'areaY'], ['#mAreaZ', 'areaZ'], ['#mRpmMin', 'rpmMin'], ['#mRpmMax', 'rpmMax']]) $(id).addEventListener('change', e => { const v = +e.target.value; if (v > 0) S.machine[k] = v; else delete S.machine[k]; machStore(); if (k.startsWith('rpm')) { gcDirty = true; renderGcode(); } });
  $('#mNotes').addEventListener('change', e => { S.machine.notes = e.target.value; machStore(); });
  $('#mReadMach').addEventListener('click', machReadFromCnc);
  $('#mRot').addEventListener('change', e => { S.machine.rotary = e.target.checked; $('#mRotLRow').hidden = !e.target.checked; machStore(); pjModeSync && pjModeSync(); });
  $('#mRotL').addEventListener('change', e => { S.machine.rotL = e.target.value; machStore(); gcDirty = true; renderGcode(); pjModeSync && pjModeSync(); });
  $('#machWin').addEventListener('change', () => setTimeout(() => { pjSummary(); machStore(); }, 0));
  $('#machWin').addEventListener('click', e => { if (e.target.id === 'machWin') machClose(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#machWin').hidden && !document.querySelector('.cobub, .cowel')) { e.preventDefault(); machClose(); } });
  document.getElementById('pjMachine') && $('[data-pane="projet"]').addEventListener('change', () => setTimeout(machUi, 0));
  machLoad();
})();

// ---------- type de projet (simple face, double face, rotatif) et 4ᵉ axe ----------
function wrapInfo() { const st = S.stock, R = st.rotary || {}; if (!R.on || R.view3d === false) return null; const D = +st.t || 0; if (!(D > 0)) return null; const ax = R.axis === 'y' ? 1 : 0; return { ax, c: ax ? st.w / 2 : st.h / 2, R: D / 2 }; }
function wrapU(gl, prog) { const W = wrapInfo(), l = gl.getUniformLocation(prog, 'uWrap'); if (l) gl.uniform4f(l, W ? 1 : 0, W ? W.ax : 0, W ? W.c : 0, W ? W.R : 1); }
function wrapPt(p) { const W = wrapInfo(); if (!W) return p; const r = Math.max(W.R + p[2], 0); if (!W.ax) { const th = (p[1] - W.c) / W.R; return [p[0], W.c + r * Math.sin(th), r * Math.cos(th) - W.R]; } const th = (p[0] - W.c) / W.R; return [W.c + r * Math.sin(th), p[1], r * Math.cos(th) - W.R]; }
function wrapN_(a, b) { const W = wrapInfo(); if (!W) return 1; return Math.max(1, Math.min(400, Math.ceil(Math.abs((W.ax ? b[0] - a[0] : b[1] - a[1])) / 1.5))); } // nombre de morceaux pour suivre la courbure
function wrapSegs(segs, st) { if (!wrapInfo()) return segs; const out = []; for (let k = 0; k + 1 < segs.length; k += 2) { const a = segs[k], b = segs[k + 1], n = wrapN_(a, b); for (let i = 0; i < n; i++) { const A = a.map((v, j) => j < 3 ? v + (b[j] - v) * i / n : v), B = a.map((v, j) => j < 3 ? v + (b[j] - v) * (i + 1) / n : b[j]); out.push(A, B); } } return out; }
function stMode() { const st = S.stock; if ((st.rotary || {}).on) return 'rotary'; if (st.mode === 'single' || st.mode === 'double') return st.mode; return S.layers.some(l => l.face === 2) ? 'double' : 'single'; }
function rotDims() { const st = S.stock, R = st.rotary || {}; return { L: R.axis === 'y' ? st.h : st.w, D: +st.t || 0 }; }
function rotStockApply(L, D) { const st = S.stock, R = st.rotary || {}, C = +(Math.PI * D).toFixed(4); st.t = D; if (R.axis === 'y') { st.h = L; st.w = C; } else { st.w = L; st.h = C; } }
function pjAfter() { syncStock(); commit(false); recomputeAll(); pjSummary(); gcDirty = true; renderGcode(); if (typeof RV !== 'undefined') { RV.fitted = false; RV.touched = false; } machUi && machUi(); draw(); }
function setStMode(m) {
  const st = S.stock, was = stMode(); if (m === was) return; st.mode = m === 'rotary' ? 'single' : m;
  if (m === 'rotary') { st.flatDims = { w: st.w, h: st.h, t: st.t, o: st.originXY }; const L = st.w, D = st.t; st.rotary = { axis: 'x', z0: 'surface', view3d: true, ...(st.rotary || {}), on: true }; rotStockApply(L, D); st.originXY = st.rotary.axis === 'y' ? 'bc' : 'ml'; st.offX = 0; st.offY = 0; st.originZ = 'top'; }
  else if (was === 'rotary') { st.rotary = { ...(st.rotary || {}), on: false }; if (st.flatDims) { st.w = st.flatDims.w; st.h = st.flatDims.h; st.t = st.flatDims.t; if (st.flatDims.o) st.originXY = st.flatDims.o; } } // retour au brut plat d'avant
  pjAfter(); toast(m === 'rotary' ? trf('Projet rotatif : dessinez sur la surface déroulée du cylindre ({c} mm de tour).', { c: fr(Math.PI * st.t, 2) }) : m === 'double' ? tr('Projet double face : réglez le retournement ci-dessous.') : tr('Projet simple face.'));
}
function pjModeSync() {
  const m = stMode(), rot = m === 'rotary', st = S.stock, R = st.rotary || {}; $$('#stMode button').forEach(b => b.setAttribute('aria-pressed', b.value === m));
  $('#stFlatSize').hidden = rot; $('#stRotSize').hidden = $('#stRotInfo').hidden = !rot; $('#stDouble').hidden = m !== 'double'; $('#stOrient').hidden = !rot; $('#stOZRow').hidden = rot; $('#stRotZSec').hidden = !rot; $('#stOriginT').textContent = tr(rot ? 'Origine XY' : 'Origine'); { const or = document.querySelector('[data-pane="projet"] .orow'); if (or) or.classList.toggle('rot', rot); } { const zz = document.querySelector('[data-pane="projet"] .ofields [data-ill="zzero"]'); if (zz) zz.hidden = rot; } $('#stSizeT').textContent = tr(rot ? 'Taille du travail' : 'Brut');
  { const w = $('#stRotWarn'), M = S.machine; w.hidden = !(rot && !M.rotary); if (!w.hidden) w.textContent = '⚠ ' + trf('La machine « {m} » n’a pas d’axe rotatif déclaré. Vous pouvez dessiner et simuler, mais vérifiez avant d’usiner : Machine › Changer… › « Axe rotatif (4ᵉ axe) installé ».', { m: M.name || tr('Machine') }); }
  if (!rot) return; const d = rotDims(); $('#stRL').value = +d.L.toFixed(3); $('#stRD').value = +d.D.toFixed(3); $$('#stRotAxSeg button').forEach(b => b.setAttribute('aria-pressed', b.value === (R.axis || 'x'))); $$('#stRotZSeg button').forEach(b => b.setAttribute('aria-pressed', b.value === (R.z0 || 'surface'))); $('#stRotView').checked = R.view3d !== false;
  $('#stRotInfo').textContent = trf('Tour du cylindre : π × D = {c} mm. C’est la largeur de la feuille déroulée sur laquelle vous dessinez ({w}, de 0° à 360°) ; le milieu de la feuille est le dessus du cylindre.', { c: fr(Math.PI * d.D, 2), w: tr(R.axis === 'y' ? 'en X' : 'en Y') });
  const P = postOf(S.machine), W = P.vp ? vpGet(P.vp).wrap : null; $('#stRotPost').textContent = W ? (W.axis === (R.axis === 'y' ? 'X' : 'Y') ? tr('Le post-processeur choisi enroule bien cet axe : il sort en angle (axe A).') : tr('Attention : le post-processeur choisi enroule l’autre axe ; changez l’axe de rotation ou le post-processeur.')) : trf('Le post-processeur de la machine sortira la coordonnée enroulée en angle {l} (en degrés), sans arcs G2/G3.', { l: S.machine.rotL === 'B' ? 'B' : 'A' });
}
function drawRotGuides(C) { // 2D : lignes tous les 90° et jonction (0° = 360°) sur la feuille déroulée
  const st = S.stock, R = st.rotary || {}; if (!R.on || !(st.t > 0)) return; const ax = R.axis === 'y', tour = Math.PI * st.t, o = originOf(st), z = ax ? o[0] : o[1], len = ax ? st.w : st.h;
  ctx.save(); ctx.font = '600 10px ' + C.mono; ctx.lineWidth = 1;
  for (let k = -8; k <= 8; k++) { const v = z + k * tour / 4; if (v < -1e-6 || v > len + 1e-6) continue; const ang = ((k * 90) % 360 + 360) % 360, seam = Math.abs(v) < 1e-6 || Math.abs(v - len) < 1e-6;
    ctx.strokeStyle = seam ? C.acc : tok('--v-seam'); ctx.setLineDash(seam ? [] : [6, 5]); ctx.beginPath(); if (ax) { ctx.moveTo(sx(v), sy(0)); ctx.lineTo(sx(v), sy(st.h)); } else { ctx.moveTo(sx(0), sy(v)); ctx.lineTo(sx(st.w), sy(v)); } ctx.stroke();
    ctx.fillStyle = C.acc; const lbl = ang + '°'; if (ax) ctx.fillText(lbl, sx(v) + 3, sy(st.h) + 12); else ctx.fillText(lbl, sx(st.w) + 4, sy(v) + 3); }
  ctx.restore();
}
function pfigInit() { document.querySelectorAll('[data-pfig]').forEach(el => { if (!el.firstChild) el.innerHTML = FIG.ptype(el.dataset.pfig); }); }
(function pjTypeInit() {
  pfigInit(); $$('#stMode button').forEach(b => b.onclick = () => setStMode(b.value));
  $('#stRL').addEventListener('change', e => { const L = +e.target.value; if (!(L > 0)) return; rotStockApply(L, rotDims().D); pjAfter(); });
  $('#stRD').addEventListener('change', e => { const D = +e.target.value; if (!(D > 0)) return; rotStockApply(rotDims().L, D); pjAfter(); });
  $$('#stRotAxSeg button').forEach(b => b.onclick = () => { if (((S.stock.rotary || {}).axis || 'x') === b.value) return; const d = rotDims(); S.stock.rotary = { ...(S.stock.rotary || {}), axis: b.value }; rotStockApply(d.L, d.D); S.stock.originXY = b.value === 'y' ? 'bc' : 'ml'; pjAfter(); });
  $$('#stRotZSeg button').forEach(b => b.onclick = () => { S.stock.rotary = { ...(S.stock.rotary || {}), z0: b.value }; commit(false); gcDirty = true; renderGcode(); pjModeSync(); pjSummary(); draw(); });
  $('#stRotView').addEventListener('change', e => { S.stock.rotary = { ...(S.stock.rotary || {}), view3d: e.target.checked }; commit(false); if (typeof RV !== 'undefined') { RV.sig = ''; RV.lsig = ''; RV.fsig = ''; RV.fitted = false; rvSync && rvSync(); rvReq && rvReq(); } });
  pjModeSync();
})();

// ---------- catalogue : machines 3 axes de la bibliothèque Fusion 360 (course, broche, commande) ----------
/* MACH_CAT : dans data/machines.js (1.739) */
function machCatShow(on) { $('#machCatBox').hidden = !on; $('#machList').hidden = on; document.querySelector('#machWin .mach-act').hidden = on; if (on) { $('#machCatQ').value = ''; machCatRender(); setTimeout(() => $('#machCatQ').focus(), 0); } else machUi(); }
function machCatRender() { const L = $('#machCatList'), q = $('#machCatQ').value.trim().toLowerCase(), have = new Set(MACH.list.map(x => x.m.name)); L.innerHTML = '';
  MACH_CAT.forEach((c, i) => { const m = c.m; if (q && !(m.name + ' ' + c.ctrl).toLowerCase().includes(q)) return; const el = document.createElement('button'); el.type = 'button'; el.className = 'mach-it'; el.innerHTML = '<b></b><small></small>'; el.querySelector('b').textContent = m.name;
    el.querySelector('small').textContent = fr(m.areaX, 0) + ' × ' + fr(m.areaY, 0) + ' × ' + fr(m.areaZ, 0) + ' mm · ' + tr(c.ctrl) + (m.rpmMax ? ' · ' + fr(m.rpmMax, 0) + ' tr/min' : '') + (have.has(m.name) ? ' · ' + tr('déjà dans vos machines') : ''); el.onclick = () => machCatAdd(i); L.appendChild(el); });
  if (!L.children.length) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = tr('Aucune machine ne correspond.'); L.appendChild(p); } }
function machCatAdd(i) { const c = MACH_CAT[i]; if (!c) return; machStore(); const m = { ...MACH_DEF, ...JSON.parse(JSON.stringify(c.m)) }, names = new Set(MACH.list.map(x => x.m.name)); let nm = m.name, n = 2; while (names.has(nm)) nm = m.name + ' (' + n++ + ')'; m.name = nm;
  const it = { id: 'm' + Date.now().toString(36), m }; MACH.list.push(it); MACH.id = it.id; S.machine = { ...m }; machCatShow(false); machAfter(); toast(trf('Machine « {m} » ajoutée depuis le catalogue et choisie.', { m: nm })); }
function isoSync() { const b = $('#mIso'); if (!b) return; const on = postOf(S.machine).tc === 'iso'; b.hidden = !on; if (!on) return; const o = { ...ISO_DEF, ...(S.machine.isoOpt || {}) };
  $('#mIsoO').value = o.o; $('#mIsoCool').value = o.cool; $('#mIsoRet').value = o.ret; $('#mIsoM1').checked = !!o.m1; $('#mIsoPre').checked = !!o.pre; $('#mIsoN').checked = !!o.n; }
(function isoInit() { const upd = (k, v) => { S.machine.isoOpt = { ...ISO_DEF, ...(S.machine.isoOpt || {}), [k]: v }; autosave(); machStore(); gcDirty = true; renderGcode(); };
  $('#mIsoO').addEventListener('change', e => { const v = Math.round(+e.target.value); if (v > 0) upd('o', v); }); $('#mIsoCool').addEventListener('change', e => upd('cool', e.target.value)); $('#mIsoRet').addEventListener('change', e => upd('ret', e.target.value));
  for (const [id, k] of [['#mIsoM1', 'm1'], ['#mIsoPre', 'pre'], ['#mIsoN', 'n']]) $(id).addEventListener('change', e => upd(k, e.target.checked));
  $('#machCatQ').addEventListener('input', machCatRender); })();
function machExport() { machStore(); const data = JSON.stringify({ copo: 'machines', version: 1, machines: MACH.list.map(x => x.m) }, null, 1); saveFile('machines-copo.json', data, tr('Machines COPO')); }
// ---------- import de machines Fusion 360 (.mch) et FreeCAD 1.2+ (.fcm) ----------
// Le post-processeur d'origine (nom du .cps Fusion ou file_name FreeCAD) est relié au plus proche de COPO.
const MACH_POST_GUESS = [[/heidenhain|klartext|\btnc ?\d/, 'heid'], [/haas.*(next|ngc)/, 'haas'], [/haas/, 'haaspre'], [/robodrill/, 'robodrill'], [/makino/, 'makino'], [/yasnac|yaskawa/, 'yasnac'], [/meldas|mitsubishi/, 'meldas'],
  [/syntec/, 'syntec'], [/hurco/, 'hurco'], [/centroid|acorn/, 'centroid'], [/fadal/, 'fadal'], [/fanuc/, 'fanuc'], [/fluidnc/, 'fluidnc'], [/grblhal/, 'grblhal'], [/carbide|shapeoko|nomad/, 'carbide'],
  [/gsender/, 'gsender'], [/onefinity|buildbotics/, 'onefinity'], [/linuxcnc|rs274|emc2?\b|pathpilot/, 'linuxcnc'], [/mach ?[34]/, 'mach3'], [/stepcraft/, 'stepcraft'], [/uccnc/, 'uccnc'], [/masso/, 'masso'],
  [/estlcam/, 'estlcam'], [/tinyg|g2core/, 'tinyg'], [/wincnc/, 'wincnc'], [/winpc/, 'winpcnc'], [/grbl|smoothie|marlin|generic/, 'grbl']];
function machPostGuess(name) { const n = String(name || '').toLowerCase(); for (const [re, k] of MACH_POST_GUESS) if (re.test(n) && POSTS[k]) return k; return null; }
function machNotePost(m, src, post0, warn) { if (m.post === 'grbl' && !/grbl|generic|smoothie|marlin/i.test(post0)) warn.push(trf('post-processeur « {p} » inconnu de COPO : GRBL choisi, à changer', { p: post0 || '?' })); }
function machFromFusion(o, fn) {
  const g = o.general || {}, caps = g.capabilities || [], warn = [];
  if (caps.length && !caps.includes('milling')) return { err: trf('Machine Fusion non importée : ce n’est pas une fraiseuse ({c}).', { c: caps.join(', ') }) };
  const K = (o.kinematics && o.kinematics.default) || {}, k = (K.units && K.units.length) === 'inch' ? 25.4 : 1, lin = {}, rot = [], sp = [];
  (function walk(ps) { for (const p of ps || []) { if (p.type === 'linear' && /^[XYZ]$/.test(p.name || p.id)) lin[p.name || p.id] = p; else if (p.type === 'rotary') rot.push(p); if (p.spindle) sp.push(p.spindle); walk(p.parts); } })(K.parts);
  if (rot.length > 1) return { err: trf('Machine Fusion non importée : « {m} » a {n} axes rotatifs (5 axes). COPO usine en 3 axes, avec un 4ᵉ axe enroulé au plus.', { m: g.description || fn, n: rot.length }) };
  const C = (o.controller && (o.controller.default || o.controller.synced_configuration)) || {}, P = C.parts || {}, vmax = key => Math.max(0, ...['X', 'Y', 'Z'].map(a => +((P[a] || {})[key]) || 0));
  const post0 = String(((o.post || {}).default || {}).path || '').replace(/^.*[\/:]/, '').replace(/\.cps$/i, '');
  const m = { ...MACH_DEF, name: String(g.description || [g.vendor, g.model].filter(Boolean).join(' ') || fn.replace(/\.mch$/i, '')).trim(), post: machPostGuess(post0) || 'grbl' };
  for (const a of 'XYZ') { const L = lin[a]; if (L && isFinite(L.max - L.min) && L.max - L.min > 0) m['area' + a] = Math.round((L.max - L.min) * k); }
  const s0 = sp[0]; if (s0 && s0.max_speed > 0 && s0.max_speed < 99999) m.rpmMax = Math.round(s0.max_speed); if (s0 && s0.min_speed > 0) m.rpmMin = Math.round(s0.min_speed);
  const r = vmax('max_rapid_speed'), f = vmax('max_normal_speed'); if (r) m.rapid = Math.round(r * k); if (f) m.maxFeed = Math.round(f * k);
  if (rot.length === 1) { const n = String(rot[0].name || '').toUpperCase(); if (n === 'A' || n === 'B') { m.rotary = true; m.rotL = n; } else warn.push(trf('axe rotatif {a} non repris (COPO enroule en A ou B)', { a: n || '?' })); }
  const T = (o.tooling && o.tooling.default) || {}, notes = [trf('Importée de Fusion 360 ({f}).', { f: fn }), post0 ? trf('Post-processeur Fusion : {p}.', { p: post0 }) : ''];
  if (T.number_of_tools > 1) notes.push(trf('Magasin : {n} outils.', { n: T.number_of_tools }));
  machNotePost(m, 'Fusion', post0, warn); if (!m.areaX) warn.push(tr('course non trouvée'));
  m.notes = notes.filter(Boolean).join('\n'); return { m, warn };
}
function machFromFcm(o, fn) {
  const M0 = o.machine || {}, k = M0.units === 'imperial' ? 25.4 : 1, warn = [], lin = {}, rot = [];
  for (const [n, a] of Object.entries(M0.axes || {})) { if (!a || typeof a !== 'object') continue; const L = a.limits || a, ax = { n: n.toUpperCase(), min: +L.min, max: +L.max, v: +a.max_velocity || 0 }; if (a.type === 'linear') lin[ax.n] = ax; else if (a.type === 'rotary' || a.type === 'angular') rot.push(ax); }
  const heads = M0.toolheads || M0.spindles || [], h = heads[0] || {}, ht = String(h.toolhead_type || 'rotary').toLowerCase();
  if (/edm|wire/.test(ht)) return { err: trf('Machine FreeCAD non importée : « {m} » est une machine à fil (électroérosion).', { m: M0.name || fn }) };
  if (rot.length > 1) return { err: trf('Machine FreeCAD non importée : « {m} » a {n} axes rotatifs (5 axes). COPO usine en 3 axes, avec un 4ᵉ axe enroulé au plus.', { m: M0.name || fn, n: rot.length }) };
  const post0 = String((o.postprocessor || {}).file_name || ''), m = { ...MACH_DEF, name: String(M0.name || fn.replace(/\.fcm$/i, '')).replace(/_/g, ' ').trim(), post: machPostGuess(post0) || 'grbl' };
  for (const a of 'XYZ') { const L = lin[a]; if (L && isFinite(L.max - L.min) && L.max - L.min > 0) m['area' + a] = Math.round((L.max - L.min) * k); }
  if (h.max_rpm > 0) m.rpmMax = Math.round(h.max_rpm); if (h.min_rpm > 0) m.rpmMin = Math.round(h.min_rpm);
  const v = Math.max(0, ...Object.values(lin).map(a => a.v)); if (v) m.rapid = Math.round(v * k);
  if (rot.length === 1) { const n = rot[0].n; if (n === 'A' || n === 'B') { m.rotary = true; m.rotL = n; } else warn.push(trf('axe rotatif {a} non repris (COPO enroule en A ou B)', { a: n })); }
  if (POSTS[m.post] && POSTS[m.post].tc === 'iso' && (h.coolant_flood || h.coolant_mist)) m.isoOpt = { ...ISO_DEF, cool: h.coolant_flood ? 'M8' : 'M7' };
  const notes = [trf('Importée de FreeCAD ({f}).', { f: fn }), post0 ? trf('Post-processeur FreeCAD : {p}.', { p: post0 }) : '', M0.manufacturer ? trf('Fabricant : {m}.', { m: M0.manufacturer }) : '', M0.description || ''];
  if (h.tool_change === 'automatic') notes.push(tr('Changeur d’outil automatique.'));
  if (ht !== 'rotary') { notes.push(trf('Tête {t} : choisir un post-processeur laser, plasma ou jet d’eau (groupe .pp).', { t: ht })); warn.push(trf('tête {t}', { t: ht })); }
  machNotePost(m, 'FreeCAD', post0, warn); if (!m.areaX) warn.push(tr('course non trouvée'));
  m.notes = notes.filter(Boolean).join('\n'); return { m, warn };
}
function machImportText(txt, fn) {
  let o; try { o = JSON.parse(txt); } catch { return toast(tr('Fichier de machines illisible.')); }
  fn = String(fn || ''); const conv = o && o.kinematics && o.general ? machFromFusion(o, fn) : o && o.machine && typeof o.machine === 'object' && (o.freecad_version || o.postprocessor) ? machFromFcm(o, fn) : null;
  if (conv) { if (conv.err) return toast(conv.err); machStore(); const names = new Set(MACH.list.map(x => x.m.name)); let nm = conv.m.name || tr('Machine'); if (names.has(nm)) nm += ' ' + tr('(importée)'); conv.m.name = nm;
    const it = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), m: conv.m }; MACH.list.push(it); MACH.id = it.id; S.machine = { ...conv.m }; machAfter();
    return toast(trf('Machine « {m} » importée ({p}) et choisie.', { m: nm, p: postOf(conv.m).short || conv.m.post }) + (conv.warn.length ? ' ' + tr('À vérifier :') + ' ' + conv.warn.join(' ; ') + '.' : '')); }
  if (o && o.reglages) return toast(tr('Ce fichier contient les réglages de l’onglet Usiner (pas, capteur, manette, macros), pas des machines : importez-le dans Usiner › Paramètres machine › Importer…')); /* issue 105 */
  const arr = Array.isArray(o) ? o : Array.isArray(o.machines) ? o.machines : o && o.post ? [o] : null; if (!arr || !arr.length) return toast(tr('Aucune machine dans ce fichier.'));
  machStore(); const names = new Set(MACH.list.map(x => x.m.name)); let n = 0;
  for (const raw of arr) { const m0 = raw && raw.m ? raw.m : raw; if (!m0 || typeof m0 !== 'object' || !m0.post) continue; const m = { ...MACH_DEF, ...JSON.parse(JSON.stringify(m0)) }; let nm = m.name || tr('Machine'); if (names.has(nm)) nm += ' ' + tr('(importée)'); m.name = nm; names.add(nm); MACH.list.push({ id: 'm' + Date.now().toString(36) + (n++), m }); }
  if (!n) return toast(tr('Aucune machine dans ce fichier.')); machStore(); machUi(); toast(trf('{n} machine(s) importée(s) : cliquez sur une machine pour la choisir.', { n }));
}
$('#fMach').addEventListener('change', e => { const fs = [...e.target.files]; e.target.value = ''; for (const f of fs) f.text().then(t => machImportText(t, f.name)); });
/* 1.590 : prêt une fois le module Voronoï compilé (au plus 3 s), pour que les V-carvings calculés sur la page utilisent toujours le même axe médian */
Promise.race([Promise.all([typeof VOR_P !== 'undefined' && VOR_P, typeof ADP_P !== 'undefined' && ADP_P].filter(Boolean)), new Promise(r => setTimeout(r, 3000))]).then(() => copoReadyGo(), () => copoReadyGo());


// ---------- raccourcis clavier personnalisables (Paramètres › Raccourcis clavier) ----------
// combinaison écrite « Ctrl+Alt+Shift+Touche » ; Ctrl = Ctrl ou Cmd (Mac). Échap, Suppr, Entrée, Espace, Tab et les flèches restent fixes.
const KB_FIXED = new Set(['Escape', 'Delete', 'Backspace', 'Enter', 'Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const KB_BROWSER = new Set(['Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+Shift+N', 'Ctrl+Shift+T', 'Ctrl+Shift+W', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Ctrl+Q']);
const KB_CODE = { BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Slash: '/', Minus: '-', Equal: '=', Semicolon: ';', Quote: "'", Backslash: '\\', Backquote: '`' };
function kbCombo(e) {
  let k = e.key; if (!k || ['Control', 'Meta', 'Shift', 'Alt', 'AltGraph', 'CapsLock', 'Dead', 'Unidentified'].includes(k)) return null;
  const c = e.ctrlKey || e.metaKey, a = e.altKey, s = e.shiftKey;
  if (k === ' ') k = 'Space';
  else if ((c || a || s) && KB_CODE[e.code]) k = KB_CODE[e.code]; // touches de ponctuation : indépendantes de la disposition et de Maj
  else if ((c || a) && /^Key[A-Z]$/.test(e.code) && !/^[a-z]$/i.test(k)) k = e.code.slice(3); // Alt (Mac) donne un autre caractère
  else if ((c || a || s) && /^Digit\d$/.test(e.code)) k = e.code.slice(5);
  else if (k.length === 1) k = k.toUpperCase();
  return (c ? 'Ctrl+' : '') + (a ? 'Alt+' : '') + (s && (k.length > 1 || /[A-Z0-9[\],./\-=;'\\`]/.test(k)) ? 'Shift+' : '') + k;
}
const kbBase = c => c ? c.split('+').pop() : '';
function kbShow(c) { if (!c) return ''; const mac = /Mac|iPhone|iPad/.test(navigator.platform || ''); return c.split('+').map(p => p === 'Ctrl' ? (mac ? 'Cmd' : 'Ctrl') : p === 'Shift' ? (LANG === 'fr' ? 'Maj' : 'Shift') : p === 'Space' ? (LANG === 'fr' ? 'Espace' : 'Space') : p).join('+'); }
const KB_TOOLS = { select: 'V', nodes: 'N', pan: 'H', rect: 'R', ellipse: 'E', circle: 'C', polygon: 'O', poly: 'P', arc: 'A', text: 'T', chamfer: 'K', fillet: 'F', dogbone: 'B', trim: 'X', cut: 'U', measure: 'M', dim: 'D' };
const KB_ACT = { undo: 'undo', redo: 'redo', dup: 'dup', clipCopy: 'copy', clipCut: 'cut', clipPaste: 'paste', group: 'group', ungroup: 'ungroup', save: 'save', saveAs: 'saveAs', open: 'open', cfgOpen: 'cfg' }; // boutons de menu -> commandes de base
let KB_CMDS = null, KB_MAP = null, KB_MAPN = null;
/* 1.613 (issue 38) : raccourcis propres à l'outil Nœuds (touches d'Aspire par défaut) ; ils ne servent que pendant l'édition des nœuds et passent alors avant ceux des outils (C : couper au lieu de Cercle) */
const KB_NE = [['neSplit', 'Couper le vecteur au nœud', 'C'], ['neDel', 'Supprimer le nœud ou le segment', 'D'], ['neAdd', 'Insérer un nœud', 'I'], ['neSmoothT', 'Lisse / brisé (bascule)', 'S'], ['neCurve', 'Segment en courbe', 'B'], ['neArc', 'Segment en arc', 'A'], ['neLine', 'Segment droit', 'L'],
  ['neCusp', 'Nœud brisé', ''], ['neCorner', 'Coin vif', ''], ['neSmooth', 'Nœud lisse', ''], ['neSym', 'Nœud symétrique', ''], ['neExplode', 'Scinder à chaque nœud', ''], ['neClose', 'Ouvrir / fermer le profil', ''], ['neStart', 'Point de départ du vecteur (nœud choisi)', 'P'], ['neRev', 'Inverser le sens du vecteur', '']];
/* comme dans Aspire : la touche agit sur le nœud ou le segment sous la souris ; sinon sur la sélection */
function neKey(a) {
  const s = S.ne && shapeById(S.ne.sid), p = typeof NE_HOV !== 'undefined' ? NE_HOV : null;
  if (s && p) { const tol = 7 / S.view.s; let bi = -1, bd = tol; s.nodes.forEach((n, i) => { const d = Math.hypot(n.x - p[0], n.y - p[1]); if (d < bd) { bd = d; bi = i; } });
    if (bi >= 0) { if (!neSel().includes(bi)) neSetSel([bi]); else { S.ne.ni = bi; S.ne.h = null; } }
    else if (edgeDist(s, p) < tol) { S.ne.h = null; S.ne.seg = Math.min(nseg(s) - 1, Math.floor(paramAt(s, p).u)); S.ne.ni = null; S.ne.ms = null; } }
  if (a === 'neSmoothT') { const L = neSel(); a = s && L.length && L.every(i => s.nodes[i] && s.nodes[i].sm) ? 'neCusp' : 'neSmooth'; }
  if (a === 'neAdd' && s && p && S.ne.seg != null && edgeDist(s, p) < 7 / S.view.s) { const k = insertNode(s, paramAt(s, p).u); if (k >= 0) { S.ne.ni = k; S.ne.ms = null; S.ne.seg = null; commit(); syncNe(); draw(); return; } }
  act(a); if (typeof syncNe === 'function') syncNe(); draw();
}
function kbBaseCmds() {
  const G = 'Édition', F = 'Fichier';
  const L = [
    { id: 'undo', label: 'Annuler', grp: G, def: ['Ctrl+Z'], run: () => undo() },
    { id: 'redo', label: 'Rétablir', grp: G, def: ['Ctrl+Y', 'Ctrl+Shift+Z'], run: () => redo() },
    { id: 'cut', label: 'Couper', grp: G, def: ['Ctrl+X'], run: () => act('clipCut') },
    { id: 'copy', label: 'Copier', grp: G, def: ['Ctrl+C'], run: () => { if (window.getSelection && String(window.getSelection())) return false; act('clipCopy'); } },
    { id: 'paste', label: 'Coller', grp: G, def: ['Ctrl+V'], run: () => act('clipPaste') },
    { id: 'dup', label: 'Dupliquer', grp: G, def: ['Ctrl+D'], run: () => act('dup') },
    { id: 'selAll', label: 'Tout sélectionner', grp: G, def: ['Ctrl+A'], run: () => { if (S.ui.tool === 'nodes' && S.ne && shapeById(S.ne.sid)) { neSetSel(shapeById(S.ne.sid).nodes.map((_, i) => i)); syncNe(); draw(); return; } S.shapes.forEach(s => { if (editable(s)) S.sel.add(s.id); }); renderSel(); draw(); } },
    { id: 'group', label: 'Grouper', grp: G, def: ['Ctrl+G'], run: () => act('group') },
    { id: 'ungroup', label: 'Dégrouper', grp: G, def: ['Ctrl+Shift+G'], run: () => act('ungroup') },
    { id: 'zUp', label: 'Avancer d’un plan', grp: G, def: ['Ctrl+]'], run: () => arrange('zUp') },
    { id: 'zFront', label: 'Mettre au premier plan', grp: G, def: ['Ctrl+Shift+]'], run: () => arrange('zFront') },
    { id: 'zDown', label: 'Reculer d’un plan', grp: G, def: ['Ctrl+['], run: () => arrange('zDown') },
    { id: 'zBack', label: 'Mettre à l’arrière-plan', grp: G, def: ['Ctrl+Shift+['], run: () => arrange('zBack') },
    { id: 'open', label: 'Ouvrir un projet…', grp: F, def: ['Ctrl+O'], run: () => act('open') },
    { id: 'save', label: 'Enregistrer le projet', grp: F, def: ['Ctrl+S'], run: () => act('save') },
    { id: 'saveAs', label: 'Enregistrer sous…', grp: F, def: ['Ctrl+Shift+S'], run: () => act('saveAs') },
    { id: 'cfg', label: 'Paramètres…', grp: G, def: ['Ctrl+,'], run: () => { $('#cfg').hidden ? cfgOpen() : cfgClose(); } },
  ];
  for (const [t, k] of Object.entries(KB_TOOLS)) L.push({ id: 'tool:' + t, label: TNAME[t] || t, grp: 'Outils', def: [k], run: () => { if (t === 'pan') { setTool('pan'); return; } setTool(t); } });
  for (const [a, lbl, k] of KB_NE) L.push({ id: 'ne:' + a, label: lbl, grp: 'Outil Nœuds', ctx: 'nodes', def: k ? [k] : [], run: () => neKey(a) });
  return L;
}
// identifiant de commande d'un bouton de menu (null : bouton sans commande propre)
function kbBtnId(b) {
  const a = b.dataset.act; if (!a) return null; if (KB_ACT[a]) return KB_ACT[a];
  if (a === 'toolGo' && b.dataset.tool) return 'tool:' + b.dataset.tool;
  return 'm:' + a + (b.dataset.tool ? ':' + b.dataset.tool : '') + (b.dataset.sec ? ':' + b.dataset.sec : '');
}
function kbCmds() {
  if (KB_CMDS) return KB_CMDS; const L = kbBaseCmds(), have = new Set(L.map(c => c.id));
  for (const b of $$('#menubar .mdrop button[data-act]')) {
    const id = kbBtnId(b); if (!id || have.has(id) || b.closest('.langmenu') || b.dataset.act === 'new') continue; have.add(id);
    const menu = b.closest('.menu'), top = menu && menu.querySelector('.mtop'), cat = b.closest('.mcat'), mh = cat && cat.querySelector('.mh');
    const lbl = kbTxt(b); if (!lbl) continue;
    L.push({ id, label: lbl, grp: (top ? kbTxt(top) : '') + (mh ? ' › ' + kbTxt(mh) : ''), def: [], run: () => b.click() });
  }
  if (!have.has('new')) L.push({ id: 'new', label: 'Nouveau projet', grp: 'Fichier', def: [], run: () => { newArm = Date.now(); act('new'); } });
  const top = g => g.split(' › ')[0], ord = ['Fichier', 'Édition', 'Outils']; for (const c of L) if (!ord.includes(top(c.grp))) ord.push(top(c.grp)); // rangées par menu, dans l'ordre des menus
  L.forEach((c, i) => c.i = i); L.sort((a, b) => ord.indexOf(top(a.grp)) - ord.indexOf(top(b.grp)) || (a.grp === b.grp ? 0 : a.grp === top(a.grp) ? -1 : b.grp === top(b.grp) ? 1 : 0) || a.i - b.i);
  return KB_CMDS = L;
}
function kbTxt(el) { let t = ''; for (const n of el.childNodes) { if (n.nodeType === 3) t += trOrig.get(n) ?? n.data; else if (n.nodeType === 1 && !/^(KBD|svg|SVG)$/.test(n.tagName)) t += kbTxt(n); } return t.replace(/\s+/g, ' ').trim(); } // texte français d'origine (avant traduction)
function kbUser() { try { return JSON.parse(LS.get('copo.keys') || '{}') || {}; } catch { return {}; } }
function kbKeys(c, U = kbUser()) { return Array.isArray(U[c.id]) ? U[c.id] : c.def; }
function kbBuild() { const U = kbUser(); KB_MAP = new Map(); KB_MAPN = new Map(); for (const c of kbCmds()) for (const k of kbKeys(c, U)) { const M = c.ctx === 'nodes' ? KB_MAPN : KB_MAP; if (!M.has(k)) M.set(k, c); } kbLabels(); }
// raccourcis affichés dans les menus
function kbLabels() {
  const U = kbUser(), byId = new Map(kbCmds().map(c => [c.id, c]));
  for (const b of $$('#menubar .mdrop button[data-act]')) { const c = byId.get(kbBtnId(b)); if (!c) continue; const k = kbKeys(c, U)[0]; let kb = b.querySelector('kbd');
    if (!k) { if (kb) kb.remove(); continue; } if (!kb) { kb = document.createElement('kbd'); b.appendChild(kb); } kb.textContent = kbShow(k); kb.setAttribute('data-notr', ''); }
  kbTips();
}
/* 1.613 (issue 38) : infobulles des outils et des boutons du panneau Nœuds avec le raccourci enregistré (elles gardaient la touche d'origine) */
function kbTips() {
  try { kbCmds(); } catch { return; } // appelé par setTool avant la fin du chargement de ce fichier
  const U = kbUser(), byId = new Map(kbCmds().map(c => [c.id, c]));
  const keyOf = id => { const c = byId.get(id); return c ? { k: kbKeys(c, U)[0] || '', d: c.def[0] || '' } : null; };
  /* le texte de la bulle (data-tip, en français) garde la touche d'origine pour être traduit ; data-kbo / data-kbn : touche d'origine et touche actuelle, remplacées à l'affichage */
  for (const b of $$('button[data-tool]')) { if (b.closest('.mdrop')) continue; const K = keyOf('tool:' + b.dataset.tool); if (!K || !K.d) continue; const t = b.dataset.tip || b.getAttribute('title') || ''; if (!t.includes('(' + K.d + ')')) continue; b.dataset.kbo = K.d; b.dataset.kbn = K.k ? kbShow(K.k) : ''; }
  for (const b of $$('.nebar button[data-act^="ne"]')) { const K = keyOf('ne:' + b.dataset.act); if (!K) continue; if (!b.dataset.tip && !b.getAttribute('title')) b.dataset.tip = kbTxt(b); b.dataset.kbn = K.k ? kbShow(K.k) : ''; }
}
function kbLabel(id) { const c = kbCmds().find(x => x.id === id); const k = c && kbKeys(c)[0]; return k ? kbShow(k) : ''; }
function kbRun(e) {
  const c = kbCombo(e); if (!c || KB_FIXED.has(kbBase(c))) return false; if (!KB_MAP) kbBuild(); const cmd = (S.ui.tool === 'nodes' && S.ne && shapeById(S.ne.sid) && KB_MAPN.get(c)) || KB_MAP.get(c); /* 1.613 : touches de l'outil Nœuds quand un vecteur est en édition */ if (!cmd) return false;
  if (e.repeat && !cmd.id.startsWith('tool:') && !['undo', 'redo'].includes(cmd.id)) { e.preventDefault(); return true; }
  if (cmd.run(e) === false) return false; e.preventDefault(); return true;
}
function kbSet(id, keys) { const U = kbUser(), c = kbCmds().find(x => x.id === id); if (!c) return; if (!keys || JSON.stringify(keys) === JSON.stringify(c.def)) delete U[id]; else U[id] = keys; /* 1.613 : null = raccourci d'origine (il était vidé) */
  LS.set('copo.keys', JSON.stringify(U)); kbBuild(); kbRender(); }
// ---- page des paramètres ----
let KB_CAP = null; // commande en cours de saisie
function kbRender() {
  const box = $('#kbList'); if (!box) return; const q = ($('#kbQ').value || '').trim().toLowerCase(), U = kbUser(), L = kbCmds(); let html = '', grp = null;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  for (const c of L) { const keys = kbKeys(c, U), lbl = c.label, g = c.grp, has = x => x.toLowerCase().includes(q) || disp(x).toLowerCase().includes(q);
    if (q && !(has(lbl) || has(g) || keys.some(k => kbShow(k).toLowerCase().includes(q)))) continue;
    if (g !== grp) { grp = g; html += '<h4 class="kb-g">' + esc(g) + '</h4>'; }
    const cap = KB_CAP && KB_CAP.id === c.id, changed = Array.isArray(U[c.id]);
    html += '<div class="kb-row' + (cap ? ' cap' : '') + '" data-id="' + esc(c.id) + '"><span class="kb-l">' + esc(lbl) + '</span><button type="button" class="kb-k mono" data-kb="set">' + (cap ? '<span>Tapez une touche…</span>' : keys.length ? keys.map(k => '<kbd data-notr>' + esc(kbShow(k)) + '</kbd>').join(' ') : '<em>aucun</em>') + '</button>'
      + '<button type="button" class="kb-r" data-kb="reset"' + (changed ? '' : ' hidden') + ' title="' + esc('Raccourci d’origine') + (c.def.length ? ' : ' + esc(c.def.map(kbShow).join(', ')) : '') + '" aria-label="' + esc('Raccourci d’origine') + '">↺</button>'
      + (cap && KB_CAP.msg ? '<div class="kb-msg" data-notr>' + KB_CAP.msg + '</div>' : '') + '</div>'; }
  box.innerHTML = html || '<p class="hint">Aucune commande trouvée.</p>';
}
(function kbInit() {
  const box = $('#kbList'); if (!box) return;
  $('#kbQ').addEventListener('input', kbRender);
  box.addEventListener('click', e => { const b = e.target.closest('[data-kb]'), row = e.target.closest('.kb-row'); if (!b || !row) return; const id = row.dataset.id;
    if (b.dataset.kb === 'reset') { KB_CAP = null; kbSet(id, null); toast(tr('Raccourci d’origine rétabli.')); return; }
    if (b.dataset.kb === 'set') { KB_CAP = KB_CAP && KB_CAP.id === id ? null : { id }; kbRender(); const nb = box.querySelector('.kb-row.cap .kb-k'); if (nb) nb.focus(); return; }
    if (b.dataset.kb === 'swap') { const c = KB_CAP; KB_CAP = null; const other = kbCmds().find(x => x.id === c.other); if (other) kbSet(other.id, kbKeys(other).filter(k => k !== c.combo)); kbSet(c.id, [c.combo]); return; }
    if (b.dataset.kb === 'cancel') { KB_CAP = null; kbRender(); return; } });
  // saisie : la touche tapée est prise avant tout autre raccourci
  document.addEventListener('keydown', e => { if (!KB_CAP || $('#cfg').hidden) return; e.preventDefault(); e.stopPropagation(); const c = kbCombo(e); if (!c) return; const T = tr;
    if (c === 'Escape') { KB_CAP = null; kbRender(); return; }
    if (c === 'Delete' || c === 'Backspace') { const id = KB_CAP.id; KB_CAP = null; kbSet(id, []); return; }
    if (KB_FIXED.has(kbBase(c))) { KB_CAP.msg = T('Cette touche est réservée (Échap, Suppr, Entrée, Espace, Tab, flèches).'); kbRender(); return; }
    if (KB_BROWSER.has(c)) { KB_CAP.msg = trf('{k} est gardé par le navigateur : choisissez une autre combinaison.', { k: kbShow(c) }); kbRender(); return; }
    const U = kbUser(), cx = (kbCmds().find(x => x.id === KB_CAP.id) || {}).ctx, other = kbCmds().find(x => x.id !== KB_CAP.id && (x.ctx || '') === (cx || '') && kbKeys(x, U).includes(c)); // 1.613 : doublon seulement dans le même groupe (Outil Nœuds à part)
    if (other) { Object.assign(KB_CAP, { combo: c, other: other.id, msg: trf('{k} est déjà utilisé par « {c} ».', { k: '<kbd>' + kbShow(c) + '</kbd>', c: tr(other.label) }) + ' <button type="button" data-kb="swap" class="primary">' + T('Remplacer') + '</button><button type="button" data-kb="cancel">' + T('Annuler') + '</button>' }); kbRender(); return; }
    const id = KB_CAP.id; KB_CAP = null; kbSet(id, [c]); }, true);
  $('#fKeys').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { try { const o = JSON.parse(t), U = o && o.copoKeys; if (!U || typeof U !== 'object') throw 0; LS.set('copo.keys', JSON.stringify(U)); kbBuild(); kbRender(); toast(tr('Raccourcis importés.')); } catch { toast(tr('Ce fichier ne contient pas de raccourcis COPO.')); } }); e.target.value = ''; });
  kbRender();
})();
function kbAct(a) {
  if (a === 'kbResetAll') { LS.set('copo.keys', '{}'); KB_CAP = null; kbBuild(); kbRender(); toast(tr('Tous les raccourcis d’origine sont rétablis.')); return true; }
  if (a === 'kbExport') { saveFile('raccourcis-copo.json', JSON.stringify({ copoKeys: kbUser() }, null, 1), tr('Raccourcis clavier')); return true; }
  if (a === 'kbImport') { $('#fKeys').click(); return true; }
  return false;
}
COPO_READY.then(() => { try { kbBuild(); } catch (e) { console.warn(e); } });

// ---------- fermeture avec un projet non enregistré ; COPO ouvert dans plusieurs onglets ----------
const projHasWork = () => !!(S.shapes.length || S.tps.length || S.images.length || (S.relief && S.relief.items.length));
COPO_READY.then(() => { try { if (LS.get(WKY('copo.dirty')) === '1' && !BLANK_START && projHasWork()) projDirty(true); } catch { } }); // rechargement de la page : l'état « non enregistré » est gardé
window.addEventListener('beforeunload', e => { if (projDirtyV && projHasWork() && !window.COPO_NO_UNLOAD) { e.preventDefault(); e.returnValue = ''; } }); // le navigateur demande s'il faut quitter (son message, ses boutons)
// autre onglet de COPO : la sauvegarde automatique et les fichiers récents sont partagés entre les onglets d'un même navigateur
/* fenêtres de COPO ouvertes en même temps (issue 45) : chacune répond « présente » avec son identifiant.
   Au démarrage, les sauvegardes automatiques des fenêtres fermées passent dans les fichiers récents (« Session non enregistrée »), et un onglet dupliqué par le navigateur (même identifiant) reçoit le sien */
async function winIdbDel(ids) { try { const db = await idb(); const tx = db.transaction('images', 'readwrite'); for (const id of ids) tx.objectStore('images').delete(id); } catch { } }
async function winSweep(live) {
  const ids = new Set(); for (const k of LS.keys()) { const m = /^copeau\.project@(.+)$/.exec(k); if (m && m[1] !== WID && !live.has(m[1])) ids.add(m[1]); }
  for (const w of ids) { let txt = LS.get('copeau.project@' + w); if (txt && txt.startsWith('{"__idb"')) txt = await projBigGet('proj_big@' + w); const f = LS.get('copo.curFile@' + w) || '', dirty = LS.get('copo.dirty@' + w) === '1';
    try { const o = JSON.parse(txt); if (projHasContent(o) && (dirty || !f)) await recentPut({ key: '~session:' + w, name: f || tr('Sans titre'), file: f, when: Date.now(), text: txt, thumb: projThumb(o) }); } catch { } /* enregistré et pas modifié depuis : déjà dans les fichiers récents */
    for (const k of ['copeau.project@', 'copo.curFile@', 'copo.dirty@']) LS.del(k + w); winIdbDel(['tp_data@' + w, 'proj_handle@' + w, 'proj_big@' + w]); }
  if (WIN_LEGACY) winIdbDel(['tp_data', 'proj_handle']); }
function winNewId() { WID = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); try { sessionStorage.setItem('copo.wid', WID); } catch { } }
(() => { const live = new Set(); let bc = null; try { if (typeof BroadcastChannel === 'function') bc = new BroadcastChannel('copo-win' + (window.COPO_TEST ? '-test' : '')); } catch { }
  const me = Math.random().toString(36).slice(2); let dup = false;
  if (bc) { bc.onmessage = e => { const m = e.data || {}; if (m.from === me) return; if (m.t === 'who') bc.postMessage({ t: 'here', from: me, wid: WID }); else if (m.t === 'here') { live.add(m.wid); if (m.wid === WID) dup = true; } }; bc.postMessage({ t: 'who', from: me }); }
  COPO_READY.then(() => setTimeout(async () => {
    if (dup) { /* onglet dupliqué : c'est une copie, elle prend sa propre sauvegarde et n'écrit pas dans le fichier de l'autre fenêtre */ winNewId(); projHandle = null; idbPutImg(WKY('proj_handle'), null).catch(() => { }); setCurFile(curFile ? curFile.replace(/(\.copo)?$/i, ' ' + tr('(copie)') + '$1') : ''); projDirty(true); autosave(); }
    await winSweep(live); }, bc ? 700 : 0)); })();
/* Fichier › Ouvrir une copie dans une nouvelle fenêtre : le projet passe par la mémoire du navigateur, la nouvelle fenêtre le reprend puis l'efface */
async function cloneWin() { closeMenus(); const id = 'clone_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try { await idbPutImg(id, { text: projJSON(), file: curFile, when: Date.now() }); } catch { toast(tr('Copie impossible : la mémoire du navigateur est pleine.')); return; }
  const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('clone', id); if (window.COPO_TEST) u.searchParams.set('test', '1');
  /* sans « noopener » : dans COPO installé, le navigateur ouvre alors la copie dans une fenêtre de l'application (pas dans un onglet du navigateur) ; la copie coupe ensuite le lien avec cette fenêtre */
  /* COPO installé : une fenêtre « popup » ouverte par une application s'ouvre en fenêtre d'application (Chrome, Edge, Brave…), même là où le navigateur ne capture pas les liens ; elle prend la taille de la fenêtre actuelle, un peu décalée */
  const app = ['standalone', 'window-controls-overlay', 'minimal-ui', 'fullscreen'].some(m => matchMedia('(display-mode: ' + m + ')').matches);
  const feat = app ? 'popup,width=' + Math.round(outerWidth) + ',height=' + Math.round(outerHeight) + ',left=' + Math.round(screenX + 40) + ',top=' + Math.round(screenY + 40) : '';
  const w = window.open(u.href, '_blank', feat); if (!w) toast(tr('Le navigateur a bloqué l’ouverture de la nouvelle fenêtre.')); }
COPO_READY.then(async () => { const id = new URLSearchParams(location.search).get('clone'); if (!id || !/^clone_\w+$/.test(id)) return; try { window.opener = null; } catch { }
  try { const u = new URL(location.href); u.searchParams.delete('clone'); history.replaceState(null, '', u.pathname + (u.search.length > 1 ? u.search : '') + u.hash); } catch { }
  let r = null; try { const db = await idb(); r = await new Promise((res, rej) => { const q = db.transaction('images').objectStore('images').get(id); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch { }
  winIdbDel([id]); if (!r || !r.src || !r.src.text) { toast(tr('La copie du projet n’a pas été retrouvée.')); return; }
  setTimeout(() => { const w = document.querySelector('.cowel'); if (w) w.remove(); openProjectText(r.src.text); projKeep(null); const f = r.src.file || ''; setCurFile(f ? f.replace(/(\.copo)?$/i, ' ' + tr('(copie)') + '$1') : ''); projDirty(true); toast(tr('Copie du projet : ce que vous changez ici ne touche pas l’autre fenêtre.')); }, 650); });
// avant de remplacer un projet modifié et non enregistré : Enregistrer / Ne pas enregistrer / Annuler (vraie fenêtre de COPO)
function projAskSave(next) {
  return new Promise(res => {
    const w = coMk('cowel cw-ask'); w.setAttribute('role', 'alertdialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'caT');
    const T = coT, cur = (typeof curFile === 'string' && curFile) ? curFile.replace(/\.(copo|json)$/i, '') : T('Sans titre');
    w.innerHTML = '<div class="about-card"><b id="caT" style="font-size:15px">' + escHtml(trf('Enregistrer « {f} » avant de continuer ?', { f: cur })) + '</b><p>' + escHtml(next === '#quit' ? tr('Le projet en cours a des modifications non enregistrées ; la fenêtre va se fermer.') : next ? trf('Le projet en cours a des modifications non enregistrées ; ouvrir « {n} » va le remplacer.', { n: next }) : tr('Le projet en cours a des modifications non enregistrées ; il va être remplacé.')) + '</p>'
      + '<div class="cw-btns"><button data-r="cancel">' + T('Annuler') + '</button><button data-r="discard">' + T('Ne pas enregistrer') + '</button><button class="primary" data-r="save">' + T('Enregistrer') + '</button></div></div>';
    const done = r => { w.remove(); res(r); };
    w.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r); else if (e.target === w) done('cancel'); });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); done('cancel'); } });
    setTimeout(() => { const b = w.querySelector('.primary'); if (b) b.focus(); }, 30);
  });
}
async function projGuard(next) {
  if (!(projDirtyV && projHasWork())) return true;
  try { window.focus(); } catch { }
  const r = await projAskSave(next); if (r === 'cancel') return false; if (r === 'discard') return true;
  await projSave(false); return !projDirtyV; // enregistrement annulé ou impossible : on ne remplace pas le projet
}
/* application installée : Fichier › Quitter ferme la fenêtre (le travail en cours reste dans « Dernière session ») */
function appStandalone() { try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone === true; } catch { return false; } }
async function appQuit() { if (typeof projGuard === 'function' && !(await projGuard('#quit'))) return; projDirty(false); /* rien à perdre : pas de deuxième question du navigateur */ window.close(); setTimeout(() => { if (!window.closed) toast(tr('Le navigateur n’autorise pas COPO à fermer cette fenêtre : fermez-la avec sa croix (ou Cmd+Q sur Mac). Votre travail est gardé dans « Dernière session ».')); }, 300); }
document.querySelectorAll('.appOnly').forEach(x => { x.hidden = !appStandalone(); });

/* ---------- barres de raccourcis (ordinateur, issue 106) : une en haut de la vue, une sur le côté ; clic droit sur un bouton du panneau pour l'y ajouter ---------- */
const QB = { on: false, top: [], side: [] };
const QB_DEF = { top: ['dessin|tool=select', 'dessin|tool=nodes', '-', 'dessin|tool=poly', 'dessin|tool=rect', 'dessin|tool=circle', 'dessin|tool=ellipse', 'dessin|tool=polygon', 'dessin|tool=arc', 'dessin|tool=text', '-', 'dessin|sec=offset', 'dessin|sec=mirror', 'dessin|sec=array', 'dessin|sec=align', '-', 'dessin|dact=boolU', 'dessin|dact=boolS', 'dessin|dact=group', '-', 'dessin|tool=trim', 'dessin|tool=cut', 'dessin|tool=fillet', 'dessin|tool=chamfer', '-', 'dessin|tool=measure', 'dessin|tool=dim'],
  side: ['relief|act=relStl', 'relief|act=relGray', 'relief|act=relDome', 'relief|act=relExt', 'relief|act=relSweep', 'relief|act=relSpin', 'relief|act=relLoft', 'relief|act=relTex', '-', 'parcours|newtp=profile', 'parcours|newtp=pocket', 'parcours|newtp=vcarve', 'parcours|newtp=drill', 'parcours|newtp=chamfer', 'parcours|newtp=relief'] };
const QB_ATTR = ['tool', 'sec', 'dact', 'newtp', 'act'];
const QB_SKIP = '.setx, .tipi, .ogrid button, .lockb, .cfg button, .cmenu button, .qbar button, [data-act="tgl"], .libcard';
function qbLoad() { try { const o = JSON.parse(LS.get('copo.qbar') || 'null'); if (o) { QB.on = !!o.on; QB.top = Array.isArray(o.top) ? o.top : QB_DEF.top.slice(); QB.side = Array.isArray(o.side) ? o.side : QB_DEF.side.slice(); return; } } catch { } QB.on = true; QB.top = QB_DEF.top.slice(); QB.side = QB_DEF.side.slice(); } /* visibles par défaut : clic droit sur une barre › Masquer */
function qbSave() { try { LS.set('copo.qbar', JSON.stringify(QB)); } catch { } }
/* clé d'un bouton du panneau : onglet|attribut=valeur (|q=… pour les boutons qui en ont un) */
function qbKey(b) { const pane = b.closest('.pane'); if (!pane || b.closest(QB_SKIP) || b.matches(QB_SKIP)) return null; for (const a of QB_ATTR) { const v = b.dataset[a]; if (v) return pane.dataset.pane + '|' + a + '=' + v + (b.dataset.q ? '|q=' + b.dataset.q : ''); } return null; }
function qbSrc(k) { const m = /^([^|]+)\|([a-z]+)=([^|]+)(?:\|q=(.+))?$/.exec(k); if (!m) return null; const pane = document.querySelector('.pane[data-pane="' + m[1] + '"]'); if (!pane) return null; const sel = '[data-' + m[2] + '="' + CSS.escape(m[3]) + '"]' + (m[4] ? '[data-q="' + CSS.escape(m[4]) + '"]' : ''); return [...pane.querySelectorAll('button' + sel)].find(b => !b.closest(QB_SKIP)) || null; }
function qbLabel(b) { const t = (b.getAttribute('aria-label') || '').trim(), x = (b.textContent || '').replace(/\s+/g, ' ').trim(), ti = (b.title || b.dataset.tip || '').trim(); return x && !b.querySelector('svg') ? x : (ti || t || x); }
let qbObs = null;
function qbRender() {
  const st = document.querySelector('.stage'), T = $('#qbTop'), Sd = $('#qbSide'); if (!st || !T) return;
  const on = QB.on && !matchMedia('(max-width:900px)').matches; st.classList.toggle('qb', on); T.hidden = Sd.hidden = !on; if (qbObs) qbObs.disconnect(); if (!on) return;
  qbObs = new MutationObserver(qbSync);
  for (const [el, list, where] of [[T, QB.top, 'top'], [Sd, QB.side, 'side']]) {
    el.innerHTML = ''; el.setAttribute('aria-label', tr(where === 'top' ? 'Raccourcis' : 'Raccourcis (barre latérale)'));
    list.forEach((k, i) => {
      if (k === '-') { const s = document.createElement('span'); s.className = 'qsep'; s.dataset.i = i; s.dataset.w = where; s.draggable = true; el.appendChild(s); return; }
      const src = qbSrc(k); if (!src) return; const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k; b.dataset.i = i; b.dataset.w = where; b.draggable = true;
      const svg = src.querySelector('svg'), lab = qbLabel(src); if (svg) b.innerHTML = svg.outerHTML; else { b.textContent = lab; b.classList.add('txt'); } b.title = lab; b.setAttribute('aria-label', lab.split(/ [:(]/)[0]);
      b.onclick = () => qbRun(k); el.appendChild(b); qbObs.observe(src, { attributes: true, attributeFilter: ['disabled', 'aria-pressed'] });
    });
  }
  qbSync();
}
function qbSync() { for (const b of document.querySelectorAll('.qbar button[data-k]')) { const s = qbSrc(b.dataset.k); if (!s) continue; b.disabled = s.disabled; b.setAttribute('aria-pressed', s.getAttribute('aria-pressed') === 'true'); } }
function qbRun(k) { const s = qbSrc(k); if (!s || s.disabled) return; const pane = s.closest('.pane').dataset.pane; const tb = document.querySelector('.tabs [data-tab="' + pane + '"]'); if (tb && tb.getAttribute('aria-selected') !== 'true') tb.click(); s.click(); }
function qbAdd(k, where) { const L = QB[where]; if (L.includes(k)) return toast(tr('Ce bouton est déjà dans cette barre.')); L.push(k); QB.on = true; qbSave(); qbRender(); qbCfgSync(); }
function qbDel(where, i) { QB[where].splice(i, 1); qbSave(); qbRender(); }
function qbMove(fw, fi, tw, ti) { const it = QB[fw].splice(fi, 1)[0]; if (it === undefined) return; if (fw === tw && fi < ti) ti--; QB[tw].splice(Math.max(0, Math.min(ti, QB[tw].length)), 0, it); qbSave(); qbRender(); }
function qbCfgSync() { const c = $('#cfgQbar'); if (c) c.checked = QB.on; }
function qbSet(on) { QB.on = !!on; qbSave(); qbRender(); qbCfgSync(); }
function qbExport() { saveFile('copo-barres.json', JSON.stringify({ copo: 'barres', version: 1, top: QB.top, side: QB.side }, null, 1), tr('Barres de raccourcis COPO')); }
function qbImport() { const f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json'; f.onchange = () => { const x = f.files[0]; if (x) x.text().then(t => { try { const o = JSON.parse(t); if (o.copo !== 'barres' || !Array.isArray(o.top) || !Array.isArray(o.side)) throw 0; QB.top = o.top.map(String); QB.side = o.side.map(String); QB.on = true; qbSave(); qbRender(); qbCfgSync(); toast(tr('Barres de raccourcis importées.')); } catch { toast(tr('Fichier non reconnu : barres de raccourcis COPO (.json) attendues.')); } }); }; f.click(); }
function qbBarMenu(e, where, i) {
  const items = [];
  if (i != null) items.push({ label: 'Retirer de la barre', ico: 'del', fn: () => qbDel(where, i) }, { label: 'Ajouter un séparateur après', fn: () => { QB[where].splice(i + 1, 0, '-'); qbSave(); qbRender(); } }, '-');
  items.push({ label: 'Rétablir les raccourcis par défaut', fn: () => { QB[where] = QB_DEF[where].slice(); qbSave(); qbRender(); } }, { label: 'Vider cette barre', fn: () => { QB[where] = []; qbSave(); qbRender(); }, off: !QB[where].length }, '-', { label: 'Exporter les barres…', fn: qbExport }, { label: 'Importer des barres…', fn: qbImport }, '-', { label: 'Masquer les barres de raccourcis', fn: () => qbSet(false) });
  cmOpen(items, e.clientX, e.clientY, tr('Barres de raccourcis'));
}
if (/firefox/i.test(navigator.userAgent)) document.documentElement.classList.add('ff');
(function qbInit() {
  qbLoad(); const T = $('#qbTop'), Sd = $('#qbSide'); if (!T) return;
  for (const el of [T, Sd]) {
    el.addEventListener('contextmenu', e => { e.preventDefault(); const b = e.target.closest('[data-i]'); qbBarMenu(e, el === T ? 'top' : 'side', b ? +b.dataset.i : null); });
    el.addEventListener('dragstart', e => { const b = e.target.closest('[data-i]'); if (!b) return; e.dataTransfer.setData('text/x-copo-qb', b.dataset.w + ':' + b.dataset.i); e.dataTransfer.effectAllowed = 'move'; b.classList.add('drag'); });
    el.addEventListener('dragend', () => el.querySelectorAll('.drag').forEach(x => x.classList.remove('drag')));
    el.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('text/x-copo-qb')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } });
    el.addEventListener('drop', e => { const d = e.dataTransfer.getData('text/x-copo-qb'); if (!d) return; e.preventDefault(); const [fw, fi] = d.split(':'), tw = el === T ? 'top' : 'side', side = tw === 'side';
      const kids = [...el.querySelectorAll('[data-i]')]; let ti = QB[tw].length; for (const c of kids) { const r = c.getBoundingClientRect(); if (side ? e.clientY < r.top + r.height / 2 : e.clientX < r.left + r.width / 2) { ti = +c.dataset.i; break; } } qbMove(fw, +fi, tw, ti); });
  }
  /* clic droit sur un bouton du panneau : l'ajouter à une barre */
  document.addEventListener('contextmenu', e => { if (!e.target.closest || matchMedia('(max-width:900px)').matches) return; let b = e.target.closest('.pane button'); if (!b && e.target.closest('.pane')) b = [...e.target.closest('.pane').querySelectorAll('button:disabled')].find(x => { const r = x.getBoundingClientRect(); return r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; }); /* bouton grisé : Firefox ne lui envoie pas le clic droit (pointer-events coupé, voir .ff), on le retrouve sous le pointeur */ if (!b) return; const k = qbKey(b); if (!k) return; e.preventDefault();
    cmOpen([{ label: 'Ajouter à la barre du haut', fn: () => qbAdd(k, 'top'), off: QB.on && QB.top.includes(k) }, { label: 'Ajouter à la barre latérale', fn: () => qbAdd(k, 'side'), off: QB.on && QB.side.includes(k) }], e.clientX, e.clientY, tr('Barres de raccourcis')); }, true);
  const c = $('#cfgQbar'); if (c) { c.checked = QB.on; c.onchange = () => qbSet(c.checked); }
  matchMedia('(max-width:900px)').addEventListener('change', qbRender);
  if (typeof setLang === 'function') { const sl = setLang; setLang = async l => { await sl(l); qbRender(); }; }
  setTimeout(qbRender, 0);
})();

{ const c = document.getElementById('cfgNoFsa'); if (c) { c.checked = LS.get('copo.noFsa') === '1'; c.addEventListener('change', () => { LS.set('copo.noFsa', c.checked ? '1' : '0'); toast(tr('Rechargez la page pour appliquer ce changement.')); }); } }
try { syncStock(); } catch (e) { console.warn(e); } // 1.712 : brut et origine affichés dès le démarrage, quel que soit le chemin d'ouverture

/* ---------- 1.728 : sauvegarde de la configuration, réinitialisation ----------
   Fichier .copoconf : réglages (localStorage), et au choix modèles, polices importées, bibliothèque personnelle. Copie automatique dans le dossier de la bibliothèque (Chrome, Edge). */
const CONF_SKIP = k => k.includes('@') || /^copeau\.project/.test(k) || k === 'copo.iaKeys' || ['copo.alive', 'copo.wid'].includes(k);
const CONF_MACH = ['copo.machines', 'copo.machineId', 'copo.machFix1', 'copo.toollib', 'copo.vposts', 'copo.posDef1', 'copo.posDef2', 'copo.gridProbe'];
const b64Of = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
const bufOf = b => { const s = atob(b), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; };
async function confCollect(o) { o = o || {}; const c = { copoconf: 1, version: COPO_VERSION, date: new Date().toISOString(), ls: {} };
  for (const k of LS.keys()) if (!CONF_SKIP(k) && k !== 'copo.confDir') { const v = LS.get(k); if (v != null) c.ls[k] = v; }
  if (o.tpl !== false) c.tpl = (await tplAll()).map(e => JSON.parse(JSON.stringify(e)));
  if (o.font !== false) { try { c.fonts = (await idbAll()).filter(f => f && f.buf).map(f => ({ name: f.name, b64: b64Of(f.buf) })); } catch { } }
  if (o.lib) { try { c.lib = await dlibCollect(); } catch { } }
  return c; }
async function cfgExport() { try { const c = await confCollect({ tpl: $('#cfgXTpl').checked, font: $('#cfgXFont').checked, lib: $('#cfgXLib').checked }); saveFile('copo-configuration.copoconf', JSON.stringify(c), tr('Configuration COPO')); } catch (e) { toast(e.message || String(e)); } }
async function confApply(c, quiet) { if (!c || !c.copoconf || typeof c.ls !== 'object') throw new Error(tr('Ce fichier n’est pas une configuration COPO.'));
  for (const [k, v] of Object.entries(c.ls)) if (!CONF_SKIP(k) && typeof v === 'string') LS.set(k, v);
  if (Array.isArray(c.tpl)) for (const e of c.tpl) if (e && isTpl(e.key)) await tplPut(e);
  if (Array.isArray(c.fonts) && c.fonts.length) { try { await idbPut(c.fonts.map(f => ({ name: f.name, buf: bufOf(f.b64) }))); } catch { } }
  if (c.lib && c.lib.copolib) await dlibImportLib(JSON.stringify(c.lib));
  if (!quiet) toast(tr('Configuration reprise : COPO redémarre.')); setTimeout(() => location.reload(), 900); }
async function cfgImportFile(f) { try { const c = JSON.parse(await f.text()); if (!c || !c.copoconf) throw new Error(tr('Ce fichier n’est pas une configuration COPO.'));
  const what = [tr('réglages'), c.tpl && c.tpl.length ? trf('{n} modèle(s)', { n: c.tpl.length }) : '', c.fonts && c.fonts.length ? trf('{n} police(s)', { n: c.fonts.length }) : '', c.lib ? tr('bibliothèque') : ''].filter(Boolean).join(', ');
  if (!confirm(trf('Reprendre la configuration du {d} (COPO {v}) : {w} ? Les réglages actuels sont remplacés.', { d: new Date(c.date).toLocaleString(), v: c.version || '?', w: what }))) return; await confApply(c); } catch (e) { toast(e.message || String(e)); } }
$('#cfgConfIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) cfgImportFile(f); });
async function cfgReset() { const q = { set: $('#cfgRSet').checked, mach: $('#cfgRMach').checked, tpl: $('#cfgRTpl').checked, lib: $('#cfgRLib').checked, font: $('#cfgRFont').checked };
  if (!Object.values(q).some(Boolean)) return toast(tr('Cochez d’abord ce qu’il faut réinitialiser.'));
  if (!confirm(tr('Effacer ce qui est coché ? Ce n’est pas annulable (sauf avec une configuration exportée avant). COPO redémarre ensuite.'))) return;
  try {
    if (q.set) for (const k of LS.keys()) if (!CONF_SKIP(k) && !CONF_MACH.includes(k) && k !== 'copo.tplDef' && k !== 'copo.tpSaved' && k !== 'copo.dlibMode' && k !== 'copo.confDir') LS.del(k);
    if (q.mach) for (const k of CONF_MACH) LS.del(k);
    if (q.tpl) { LS.del('copo.tplDef'); LS.del('copo.tpSaved'); for (const e of await tplAll()) { try { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction('recent', 'readwrite'); tx.objectStore('recent').delete(e.key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); } catch { } } }
    if (q.lib) { LS.del('copo.dlibMode'); LS.del('copo.confDir'); for (const st of ['files', 'dirs', 'meta']) { try { await dlTx(st, 'readwrite', s => s.clear()); } catch { } } }
    if (q.font) { try { await idbClear(); } catch { } LS.del('copo.font'); }
  } catch (e) { toast(e.message || String(e)); return; }
  toast(tr('Réinitialisé : COPO redémarre.')); setTimeout(() => location.reload(), 900); }
/* copie automatique dans le dossier de la bibliothèque (mode « dossier », Chrome et Edge) */
const CONF_FILE = 'copo-configuration.copoconf'; let confT = 0, confBusy = false;
function confDirOn() { return DLIB.mode() === 'dir' && LS.get('copo.confDir') !== '0'; }
function confDirty() { if (!confDirOn()) return; clearTimeout(confT); confT = setTimeout(confWrite, 4000); }
async function confWrite() { if (confBusy || !confDirOn()) return; confBusy = true; try { const h = await dlRoot(false); if (!h) return; const c = await confCollect({ tpl: true, font: true, lib: false }), fh = await h.getFileHandle(CONF_FILE, { create: true }), w = await fh.createWritable(); await w.write(JSON.stringify(c)); await w.close(); LS.set('copo.confAt', c.date); const el = $('#cfgDirConfInfo'); if (el) el.textContent = trf('Dernière copie : {d}', { d: new Date(c.date).toLocaleString() }); } catch { } finally { confBusy = false; } }
async function confDirCheck() { /* dossier choisi (nouvelle installation, autre navigateur) : il contient une configuration plus récente ? */ try { const h = await dlRoot(false); if (!h) return; let fh; try { fh = await h.getFileHandle(CONF_FILE); } catch { return; } const c = JSON.parse(await (await fh.getFile()).text()); if (!c || !c.copoconf) return; const mine = LS.get('copo.confAt') || ''; if (mine && mine >= c.date) return;
    if (confirm(trf('Ce dossier contient une configuration COPO du {d} (COPO {v}). La reprendre ?', { d: new Date(c.date).toLocaleString(), v: c.version || '?' }))) { LS.set('copo.confAt', c.date); await confApply(c); } else LS.set('copo.confAt', c.date); } catch { } }
(() => { const set0 = LS.set; LS.set = function (k, v) { set0.call(LS, k, v); if (!CONF_SKIP(k) && !['copo.confAt', 'copo.dirty', 'copo.curFile', 'copo.used'].includes(k)) confDirty(); }; })();
window.addEventListener('pagehide', () => { if (confT) { clearTimeout(confT); confWrite(); } });
function cfgConfSync() { const row = $('#cfgDirConfRow'), cb = $('#cfgDirConf'), inf = $('#cfgDirConfInfo'); if (!row) return; const dir = DLIB.mode() === 'dir'; cb.disabled = !dir; cb.checked = dir && LS.get('copo.confDir') !== '0'; const at = LS.get('copo.confAt');
  inf.textContent = !dir ? tr('Disponible quand la bibliothèque est dans un dossier de l’ordinateur (section Bibliothèque, Chrome et Edge).') : at ? trf('Dernière copie : {d}', { d: new Date(at).toLocaleString() }) : ''; }
$('#cfgDirConf').addEventListener('change', e => { LS.set('copo.confDir', e.target.checked ? '1' : '0'); if (e.target.checked) confWrite(); cfgConfSync(); });
