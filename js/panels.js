// COPO — panneaux Parcours, Outils et G-code, bibliothèque d'outils
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ---------- panneau Parcours ----------
// renommer un parcours sur place (double-clic sur le nom, ou F2) : aucun recalcul, les parcours liés gardent leur nom
function tpRenameInline(tp, b) { const inp = document.createElement('input'); inp.type = 'text'; inp.value = tp.name; inp.className = 'tpren'; inp.setAttribute('aria-label', tr('Nom du parcours')); b.replaceWith(inp); inp.focus(); inp.select(); let done = false;
  const fin = ok => { if (done) return; done = true; const v = inp.value.trim(); if (ok && v && v !== tp.name) { tp.name = v; tp.nameAuto = false; if (S.editTp === tp.id && S.form) S.form.name = v; commit(false); gcDirty = true; } renderTpList(); if (S.editTp === tp.id) renderForm(); };
  inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') fin(true); if (e.key === 'Escape') fin(false); }; inp.onblur = () => fin(true); inp.onclick = e => e.stopPropagation(); }
var tpDragId = null;
let tpClickT = 0, tpClickId = null;
function renderTpList() { if (typeof RV !== 'undefined' && RV.hoverTp) RV.hoverTp = null; /* 1.786 : la liste refaite sous la souris ne prévient pas de la sortie : le survol restait collé (parcours redessiné par-dessus tout) */ if (typeof libCardSync === 'function') libCardSync();
  { const b = document.getElementById('tpAllVis'); if (b) { const any = S.tps.some(t => t.visible); b.hidden = !S.tps.length; b.title = tr(any ? 'Masquer tous les parcours (et les exclure du G-code)' : 'Afficher tous les parcours'); b.setAttribute('aria-label', b.title); b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>' + (any ? '' : '<path d="M4 4l16 16"/>') + '</svg>'; } } // œil général : tout afficher / tout masquer
  const ul = $('#tpList'); if (!S.tps.length) { ul.innerHTML = '<li class="empty">Aucun parcours. Sélectionnez des vecteurs dans la vue 2D, réglez le formulaire ci-dessous puis cliquez sur Calculer.</li>'; $('#tpTotal').textContent = ''; $('#topstats').textContent = ''; return; }
  ul.innerHTML = ''; let tot = 0;
  S.tps.forEach((tp, idx) => {
    const tool = S.tools.find(t => t.id === tp.toolId); if (tp.visible) tot += (tp.stats && tp.stats.min) || 0;
    const li = document.createElement('li'); li.className = 'tpitem' + (tp.id === S.activeTp ? ' on' : '') + (tp.visible ? '' : ' off'); li.tabIndex = 0; li.dataset.tp = tp.id;
    li.style.setProperty('--c', 'var(' + { profile: '--pf', pocket: '--pk', vcarve: '--vc', drill: '--dr', thread: '--th', chamfer: '--ch', moulding: '--ml', flute: '--fl', relief: '--rl' }[tp.type] + ')');
    const sub = (tp.face === 2 ? 'Face 2 · ' : '') + TYPE_LBL[tp.type] + (tp.type === 'profile' ? ' ' + SIDE_LBL[tp.p.side] : '') + ' · ' + (tool ? tool.name : '?') + (tp.info ? ' · ' + tp.info : '') + (tp.stats && tp.stats.min ? ' · ' + fmtTime(tp.stats.min) : '');
    const wl = [...((tp.type === 'relief' || ((tp.p.proj || (tp.relIds && tp.relIds.length)) && tp.relVer !== undefined)) && tp.relVer !== (S.relief.ver || 0) ? [tr('Relief modifié depuis le calcul : mettez à jour le parcours.')] : []), ...(tp.warns || []), ...(tp.type === 'relief' && tp.p.rlOp === 'finish' && !S.tps.slice(0, S.tps.indexOf(tp)).some(t => t.type === 'relief' && t.p.rlOp === 'rough' && (t.face === 2) === (tp.face === 2)) ? [tr('Aucune ébauche de relief avant cette finition : la finition suppose la matière déjà enlevée (la fraise descend en rapide jusqu’au-dessus du relief). Ajoutez une ébauche avant, ou placez-la avant dans la liste.')] : [])]; /* 1.683 */
    li.innerHTML = '<span class="sw"></span><div class="tpt"><b></b>' + (tpRepOf(tp) ? '<i class="tprep" title="' + escHtml(trf('Répété {n} fois (clic droit › Répéter…)', { n: tpRepN((S.tps.find(x => x.id === tp.vclrOf) || tp).rep) })) + '">×' + tpRepN((S.tps.find(x => x.id === tp.vclrOf) || tp).rep) + '</i>' : '') + (tp.stale ? '<i class="tpbad stale" title="' + escHtml(tr('Le dessin a changé : parcours à recalculer')) + '" aria-label="' + escHtml(tr('À recalculer')) + '">⟳</i>' : '') + (tp.err ? '<i class="tpbad err" aria-label="Erreur">!</i>' : wl.length ? '<i class="tpbad wrn" aria-label="Avertissement">!</i>' : '') + '</div><div class="acts">'
      + '<button class="iconbtn" data-a="up" title="Monter" aria-label="Monter"' + (idx ? '' : ' disabled') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 15 6-6 6 6"/></svg></button>'
      + '<button class="iconbtn" data-a="down" title="Descendre" aria-label="Descendre"' + (idx < S.tps.length - 1 ? '' : ' disabled') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg></button>'
      + '<button class="iconbtn" data-a="vis" title="' + escHtml(tr(tp.visible ? 'Masquer et exclure du G-code' : 'Afficher et inclure') + ' · ' + tr('Alt+clic : seulement ce parcours (encore : tous)')) + '" aria-label="Visibilité"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>' + (tp.visible ? '' : '<path d="M4 4l16 16"/>') + '</svg></button>'
      + '<button class="iconbtn tpdel" data-a="del" title="Supprimer le parcours (Suppr)" aria-label="Supprimer le parcours"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></div>'; // corbeille (1.563) ; Dupliquer, Supprimer… aussi au clic droit sur le parcours (appui long sur tablette)
    longPress(li.querySelector('[data-a="vis"]'), () => tpVis(tp, true)); li.querySelector('b').textContent = tp.name; li.querySelector('.tpt').dataset.tip = [tp.name, sub, tr('Double-clic sur le nom pour le renommer.') + ' ' + tr('Double-clic ailleurs : la vue cadre ce parcours. Alt+clic sur l’œil : ce parcours seul.'), tp.err ? '⚠ ' + tp.err : '', ...wl.map(w => '⚠ ' + w)].filter(Boolean).join('\n'); // titre seul, détails au survol
    li.onclick = e => { if (li._lp) { li._lp = false; return; } // appui long : le menu s'est ouvert
      const a = e.target.closest('[data-a]'); if (a) { e.stopPropagation();
        if (a.dataset.a === 'dup') { tpDuplicate(tp); return; }
        if (a.dataset.a === 'del' && S.tps.some(x => x.vclrOf === tp.id) && !a.dataset.go) { const n = S.tps.filter(x => x.vclrOf === tp.id).length, kind = tr(tp.type === 'pocket' ? 'ébauche' : 'dégagement');
          notice(trf('« {n} » a {k} parcours de {t} lié(s).', { n: tp.name, k: n, t: kind }), [{ t: tr('Les garder (indépendants)'), primary: 1, fn: () => { vclrDetach(tp); a.dataset.go = 1; a.click(); } }, { t: tr('Les supprimer aussi'), fn: () => { a.dataset.go = 1; a.click(); } }]); return; }
        if (a.dataset.a === 'del') { S.tps = S.tps.filter(x => x !== tp && x.vclrOf !== tp.id); if (tp.ownShapes) { const used = new Set(S.tps.flatMap(x => x.shapeIds)), ids = new Set(tp.shapeIds.filter(id => !used.has(id))); if (ids.size) { const lids = new Set(S.shapes.filter(x => ids.has(x.id)).map(x => x.layer)); S.shapes = S.shapes.filter(x => !ids.has(x.id)); for (const id of ids) S.sel.delete(id); S.layers = S.layers.filter(l => !lids.has(l.id) || S.shapes.some(x => x.layer === l.id) || S.layers.length < 2); if (!S.layers.some(l => l.id === S.layerActive) && S.layers[0]) S.layerActive = S.layers[0].id; renderLayers(); renderSel(); toast(tr('Parcours supprimé avec les contours qu’il avait créés.')); } } if (S.editTp === tp.id) { S.editTp = null; S.form = newForm(); fwClose('tpWin'); } commit(false); gcDirty = true; renderTpList(); renderForm(); draw(); }
        if (a.dataset.a === 'vis') { if (a._lp) { a._lp = false; return; } tpVis(tp, soloKey(e)); }
        if (a.dataset.a === 'up' && idx) { S.tps.splice(idx - 1, 0, S.tps.splice(idx, 1)[0]); commit(false); gcDirty = true; renderTpList(); }
        if (a.dataset.a === 'down' && idx < S.tps.length - 1) { S.tps.splice(idx + 1, 0, S.tps.splice(idx, 1)[0]); commit(false); gcDirty = true; renderTpList(); }
        return; }
      if (e.target.closest('input')) return; if (e.detail >= 2 && e.target.closest('b')) { clearTimeout(tpClickT); tpClickT = 0; return; } /* double-clic sur le nom : renommer */ if (tpClickT) { clearTimeout(tpClickT); tpClickT = 0; if (tpClickId === tp.id) { tpZoom(tp); return; } } tpClickId = tp.id; tpClickT = setTimeout(() => { tpClickT = 0; tpEditOpen(tp); }, 260); }; /* 1.784 : double-clic : la vue cadre ce parcours (le clic simple ouvre le réglage un quart de seconde plus tard) */
    const tpEditOpen = tp => {
      let t = tp; if (t.vclrOf) { const par = S.tps.find(x => x.id === t.vclrOf); if (par) { toast(trf('Parcours lié : réglez-le dans « {n} ».', { n: par.name })); t = par; } }
      S.editTp = t.id; S.activeTp = t.id; if (typeof RV !== 'undefined' && RV.idxOff === t.id) RV.idxOff = null; /* 1.787 : panneau des faces indexées rouvert */ S.form = allowNorm({ ...newForm(), ...clone(t.p), surc: t.p.surc, type: t.type, toolId: t.toolId, name: t.name, face: String(t.face === 2 ? 2 : 1), org: t.org || '' }); ilFormIn(t, S.form);
      S.sel = new Set(t.shapeIds.filter(id => shapeById(id))); S.tpRels = new Set(t.relIds || []); renderSel(); renderForm(); renderTpList(); draw(); fwOpen('tpWin');
    };
    li.draggable = true; // glisser-déposer pour changer l'ordre (les flèches ˄ ˅ font la même chose)
    li.addEventListener('dragstart', e => { tpDragId = tp.id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', tp.id); } catch { } li.classList.add('dragging'); });
    li.addEventListener('dragend', () => { tpDragId = null; li.classList.remove('dragging'); $$('#tpList .dropb, #tpList .dropa').forEach(x => x.classList.remove('dropb', 'dropa')); });
    li.addEventListener('dragover', e => { if (!tpDragId || tpDragId === tp.id) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const r = li.getBoundingClientRect(), af = e.clientY > r.top + r.height / 2; li.classList.toggle('dropa', af); li.classList.toggle('dropb', !af); });
    li.addEventListener('dragleave', () => li.classList.remove('dropb', 'dropa'));
    li.addEventListener('drop', e => { if (!tpDragId || tpDragId === tp.id) return; e.preventDefault(); const r = li.getBoundingClientRect(), af = e.clientY > r.top + r.height / 2, from = S.tps.findIndex(x => x.id === tpDragId); if (from < 0) return; const m = S.tps.splice(from, 1)[0]; let to = S.tps.indexOf(tp) + (af ? 1 : 0); S.tps.splice(to, 0, m); tpDragId = null; commit(false); gcDirty = true; renderTpList(); });
    li.querySelector('b').ondblclick = e => { e.stopPropagation(); tpRenameInline(tp, e.currentTarget); };
    li.onkeydown = e => { if (e.target.tagName === 'INPUT') return; if (e.key === 'Enter') li.click(); if (e.key === 'F2') tpRenameInline(tp, li.querySelector('b')); if (e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); li.querySelector('[data-a="del"]').click(); } if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = li.getBoundingClientRect(); tpMenu(tp, li, r.left + 40, r.bottom - 6); } };
    li.addEventListener('contextmenu', e => { if (e.target.closest('input')) return; e.preventDefault(); e.stopPropagation(); tpMenu(tp, li, e.clientX, e.clientY); });
    longPress(li, e => { if (e.target.closest('button, input')) return false; const r = li.getBoundingClientRect(); tpMenu(tp, li, r.left + 40, r.top + r.height / 2); });
    li.onmouseenter = () => { RV.hoverTp = tp.id; if (typeof rvReq === 'function') rvReq(); draw(); }; li.onmouseleave = () => { if (RV.hoverTp === tp.id) { RV.hoverTp = null; rvReq(); draw(); } }; /* 1.784 : survol mis en avant en 2D aussi */

    ul.appendChild(li);
  });
  $('#tpTotal').textContent = 'Temps d’usinage estimé : ' + fmtTime(tot) + ' (parcours visibles).';
  $('#topstats').textContent = S.tps.length + ' parcours · ' + fmtTime(tot);
}
// parcours en double (issue 71) : même type, face, outil, vecteurs, reliefs et réglages (le nom ne compte pas), dégagements liés compris
function tpSignature(tp) {
  const emp = v => v == null || v === '' || v === 0 || v === false || (Array.isArray(v) && !v.length), p = tp.p || {};
  return JSON.stringify([tp.type, tp.face === 2 ? 2 : 1, tp.toolId, [...(tp.shapeIds || [])].sort(), [...(tp.relIds || [])].sort(),
    Object.keys(p).filter(k => k !== 'restFrom' && !emp(p[k])).sort().map(k => [k, p[k]]), // restFrom : identifiant du parcours lié, comparé à la ligne suivante
    S.tps.filter(x => x.vclrOf === tp.id).map(tpSignature).sort()]);
}
// pour chaque série de doublons : le parcours gardé (le premier visible, pour ne rien retirer du G-code par mégarde) et les autres
function tpDuplicateGroups() {
  const by = new Map();
  for (const tp of S.tps) if (!tp.vclrOf) { const k = tpSignature(tp); if (!by.has(k)) by.set(k, []); by.get(k).push(tp); }
  return [...by.values()].filter(g => g.length > 1).map(g => { const keep = g.find(t => t.visible) || g[0]; return { keep, drop: g.filter(t => t !== keep) }; });
}
function tpRemoveDuplicates() {
  const groups = tpDuplicateGroups(); if (!groups.length) { toast(tr('Aucun parcours en double.')); return; }
  const ids = new Set(groups.flatMap(g => g.drop.map(t => t.id))), q = t => '« ' + t.name + ' »';
  const lines = groups.map(g => trf('Garder {a}, supprimer {b}', { a: q(g.keep), b: g.drop.map(q).join(', ') }));
  notice(tr('Parcours en double (même outil, mêmes vecteurs, mêmes réglages) :') + '\n' + lines.join('\n'), [{ t: trf('Supprimer {n} parcours', { n: ids.size }), primary: 1, fn: () => {
    const gone = new Set(tpDuplicateGroups().flatMap(g => g.drop.map(t => t.id)).filter(id => ids.has(id))); // la liste a pu changer entre-temps
    S.tps = S.tps.filter(t => !gone.has(t.id) && !gone.has(t.vclrOf));
    if (gone.has(S.editTp)) { S.editTp = null; S.form = newForm(); fwClose('tpWin'); }
    commit(false); gcDirty = true; renderTpList(); renderForm(); draw(); toast(trf('{n} parcours en double supprimé(s).', { n: gone.size }));
  } }]);
}
// menu du clic droit d'un parcours
function tpMenu(tp, li, x, y) {
  const i = S.tps.indexOf(tp), n = S.tps.length, mv = to => { if (to === i) return; S.tps.splice(to, 0, S.tps.splice(i, 1)[0]); commit(false); gcDirty = true; renderTpList(); };
  cmOpen([
    { label: 'Modifier', fn: () => li.click() },
    { label: 'Recalculer', ico: 'recalc', fn: () => { tp.stale = true; tp._sig = null; TPC.delete(tp.id); recomputeAll.now = 1; try { recomputeAll(); } finally { recomputeAll.now = 0; } renderTpList(); draw(); } },
    { label: 'Dupliquer', ico: 'dup', fn: () => tpDuplicate(tp) },
    { label: tpRepOf(tp) ? trf('Répéter… (×{n})', { n: tpRepN((S.tps.find(x => x.id === tp.vclrOf) || tp).rep) }) : 'Répéter (copie en réseau)…', fn: () => tpRepOpen(tp) },
    { label: 'Copier', ico: 'copy', kbd: 'Ctrl+C', fn: () => clipCopyTps([tp]) },
    { label: 'Coller', ico: 'paste', kbd: 'Ctrl+V', fn: () => clipPaste() },
    { label: 'Renommer', kbd: 'F2', fn: () => tpRenameInline(tp, li.querySelector('b')) },
    { label: 'Enregistrer ce parcours…', fn: () => tpsvSave(tp), off: !tpsvCan(tp) },
    '-',
    { label: 'Mettre en premier', ico: 'top', fn: () => mv(0), off: i === 0 },
    { label: 'Mettre en dernier', ico: 'bottom', fn: () => mv(n - 1), off: i === n - 1 },
    { label: tp.visible ? 'Masquer (exclure du G-code)' : 'Afficher (inclure au G-code)', fn: () => tpVis(tp, false) },
    { label: 'Afficher seulement celui-ci', fn: () => tpVis(tp, true) },
    '-',
    { label: 'Supprimer les parcours en double…', fn: tpRemoveDuplicates, off: n < 2 },
    { label: 'Supprimer', ico: 'del', kbd: 'Suppr', danger: true, fn: () => li.querySelector('[data-a="del"]').click() }], x, y, tp.name);
}
function tpSelInfo() {
  const el = document.getElementById('tpSelInfo'); if (!el) return; const ss = selShapes(), nc = ss.filter(x => x.closed).length, no = ss.length - nc, F = S.form || {};
  const rn = F.type === 'profile' ? [...(S.tpRels || [])].map(id => S.relief.items.find(x => x.id === id)).filter(Boolean).map(x => x.name) : [];
  if (rn.length) { el.classList.remove('bad'); el.textContent = trf('Contour du relief : {n}', { n: rn.join(', ') }) + (ss.length ? ' + ' + trf(ss.length > 1 ? '{n} vecteurs sélectionnés' : '{n} vecteur sélectionné', { n: ss.length }) : ''); return; }
  el.classList.toggle('bad', !ss.length && (F.type !== 'relief' || F.rlBound === 'sel'));
  if (!ss.length && F.type === 'relief' && F.rlBound !== 'sel') { el.textContent = tr('Aucun vecteur nécessaire pour cette limite.'); return; }
  if (!ss.length) { el.textContent = F.type === 'profile' && S.relief.items.length ? tr('Aucun vecteur sélectionné : cliquez dans la vue 2D les vecteurs à usiner (Maj pour en ajouter), ou cliquez un relief (2D ou 3D) pour suivre son contour.') : tr('Aucun vecteur sélectionné : cliquez dans la vue 2D les vecteurs à usiner (Maj pour en ajouter).'); return; }
  const parts = []; if (nc) parts.push(trf(nc > 1 ? '{n} fermés' : '{n} fermé', { n: nc })); if (no) parts.push(trf(no > 1 ? '{n} ouverts' : '{n} ouvert', { n: no }));
  let t = trf(ss.length > 1 ? '{n} vecteurs sélectionnés' : '{n} vecteur sélectionné', { n: ss.length }) + ' (' + parts.join(', ') + ')';
  el.textContent = t;
  if (no && F.type && F.type !== 'profile' && F.type !== 'flute') el.insertAdjacentHTML('beforeend', ' <small>' + escH(tr(nc ? 'Les vecteurs ouverts sont ignorés par ce parcours.' : 'Ce parcours demande des formes fermées.')) + '</small>');
  if (no && !nc && F.type && F.type !== 'profile' && F.type !== 'flute') el.classList.add('bad');
}
/* dernière passe séparée (case + mode) : finish = 'none' quand la case est décochée */
document.getElementById('fFinSep').addEventListener('change', e => { const F = S.form; F.finish = e.target.checked ? (document.getElementById('fFinMode').value || 'last') : 'none'; if (e.target.checked && !(+F.allow > 0)) F.allow = 0.3; renderForm(); });
document.querySelector('#tpForm [data-f="zFin"]').addEventListener('change', e => { if (e.target.checked && !(+S.form.zFinT > 0)) S.form.zFinT = 0.5; }); /* 1.612 : épaisseur par défaut de la dernière passe en profondeur */
document.getElementById('fFinMode').addEventListener('change', e => { S.form.finish = e.target.value; renderForm(); });
/* renderFormInfo : partie de renderForm (1.739, audit du code : fonction découpée en étapes ; même calcul, mêmes variables, reçues dans K). */
function renderFormInfo(K) {
  const { F, box_h, hb, tool } = K;
    const pass = +F.pass > 0 ? +F.pass : tool.pass, ZF = zFinOf(F) && +F.depth > zFinOf(F).t + 1e-6 ? zFinOf(F) : null, nP = +F.depth > 0 && pass > 0 ? depthLevelsP(+F.depth, pass, F).length : 0, passes = nP ? ' ' + (ZF ? trf('{n} passes de {p} mm, puis une dernière passe de {t} mm.', { n: nP - 1, p: fr((+F.depth - ZF.t) / (nP - 1)), t: fr(ZF.t) }) : trf(nP > 1 ? '{n} passes de {p} mm.' : '{n} passe de {p} mm.', { n: nP, p: fr(+F.depth / nP) })) : '';
    if (F.type === 'profile') {
      if (F.side === 'out') { box_h.v = tr('L’outil passe à l’extérieur du vecteur : la pièce est conservée.'); hb.push(tr('Sur une ligne ouverte, il passe à droite, dans le sens où elle a été dessinée.')); }
      else if (F.side === 'in') { box_h.v = tr('L’outil passe à l’intérieur du vecteur : l’intérieur est évidé ou découpé.'); hb.push(tr('Sur une ligne ouverte, il passe à gauche, dans le sens où elle a été dessinée.')); }
      else if ((F.openSide || 'on') === 'on') box_h.v = tr('L’axe de l’outil suit le vecteur, lignes ouvertes comprises.');
      else { box_h.v = tr(F.openSide === 'left' ? 'L’axe de l’outil suit les vecteurs fermés et passe à gauche des lignes ouvertes.' : 'L’axe de l’outil suit les vecteurs fermés et passe à droite des lignes ouvertes.'); hb.push(tr('La gauche et la droite se comptent dans le sens où la ligne a été dessinée (flèche bleue dans la vue 2D ; Dessin › Inverser le sens pour le changer).')); }
      box_h.v += passes;
      if (F.tabs) hb.push(trf('Ponts : {n} par contour, {l} mm de long et {e} mm d’épaisseur, au fond de la coupe.', { n: F.tabN || 4, l: fr(+F.tabL || 0), e: fr(+F.tabH || 0) }));
    }

    if (F.type === 'pocket' && F.rest) { const src = S.tps.find(t => t.id === F.restFrom), nt = F.restFrom === '__new' && S.tools.find(t => t.id === F.roughTool), bt = nt || (src && S.tools.find(t => t.id === src.toolId)), fin = +F.allow > 0 && F.finish !== 'none';
      box_h.v = bt ? trf('Reprise après « {p} » : seuls les restes de la fraise « {t} » sont usinés.', { p: nt ? tr('nouvelle ébauche') : src.name, t: bt.name }) + passes : tr('Choisissez le parcours de départ, ou « Faire un parcours… ».');
      if (nt) hb.push(tr('Une ébauche liée, avec la grosse fraise, sera créée avant ce parcours ; elle se règle ici.'));
      hb.push(tr(fin ? 'La petite fraise reprend les coins et finit les parois.' : +F.allow > 0 ? 'La petite fraise reprend les coins en laissant la surépaisseur (« Ne pas enlever la surépaisseur »).' : 'La petite fraise ne reprend que les coins que la grosse n’a pas atteints.'), tr('Profondeur, surépaisseur et retrait sont repris du parcours de départ : gardez la même profondeur.')); }
    else if (F.type === 'pocket') {
      box_h.v = (F.strategy === 'raster' ? trf('Lignes parallèles à {a}°, puis un tour du bord pour le nettoyer.', { a: +F.rasterAng || 0 }) : F.strategy === 'zigzag' ? trf('Lignes parallèles à {a}°, sans tour du bord.', { a: +F.rasterAng || 0 }) : F.strategy === 'ringsIn' ? tr('Spirale du bord vers le milieu.') : F.strategy === 'adaptive' ? tr('Adaptative : la fraise ne prend jamais plus qu’une fine tranche de matière, même dans les coins.') : tr('Spirale du milieu vers le bord.'))
        + ' ' + trf('Pas latéral {s} mm.', { s: fr(F.strategy === 'adaptive' && !(+F.stepPct > 0) ? stepBase(tool) * 0.2 : +F.stepPct > 0 ? stepBase(tool) * Math.max(5, Math.min(95, +F.stepPct)) / 100 : stepBase(tool) * Math.max(0.05, 1 - tool.over / 100)) }) + passes;
      if (F.strategy === 'zigzag') hb.push(tr('Sans tour du bord, les bords restent légèrement festonnés.'));
      if (F.strategy === 'adaptive') hb.push(tr('Pour gagner du temps, gardez un pas latéral de 15 à 20 % et passez 2 à 3 fois plus profond par passe : la fraise travaille sur sa hauteur, sans à-coups. Calcul plus long sur les formes complexes ; dans une zone trop étroite pour l’hélice d’entrée, COPO fait des anneaux.'));
      hb.push(trf('Recouvrement : {o} % du diamètre de l’outil. La rampe sert aux passes d’ébauche ; l’arc ne s’applique qu’au contour des parois.', { o: tool.over }));
    }
    if (F.type === 'relief') {
      const fo = F.rlOp === 'finish' && F.rlFStrat === 'offset', rr = F.rlOp !== 'finish' && F.rlRStrat === 'raster', fi = F.rlOp === 'finish', fw = fi && F.rlFStrat === 'waterline';
      box_h.v = tr(F.rlOp === 'cut' ? 'Détourage : la fraise droite fait le tour de la pièce, à l’extérieur, palier par palier, et laisse les ponts d’attache réglés dans l’onglet Relief.' : fw ? 'Finition par niveaux de Z (waterline) : la fraise fait le tour du relief à hauteur constante, de haut en bas.' : fo ? 'Finition en contours décalés, du bord de la limite vers l’intérieur.' : rr ? 'Ébauche en balayage 3D : chaque ligne suit la surface, plus la surépaisseur.' : fi ? 'Finition en balayage : l’outil suit la surface avec sa forme réelle.' : 'Ébauche par niveaux de Z à la fraise droite, en laissant la surépaisseur pour la finition.');
      hb.push(tr(F.rlOp === 'cut' ? 'Pièce en deux faces : un détourage par face jusqu’au joint, ou un seul sur toute l’épaisseur (de préférence en face 2, en dernier).' : fw ? 'Le pas latéral règle l’écart entre deux passages, mesuré sur la surface : les niveaux se resserrent tout seuls sur les pentes douces. Les replats horizontaux sont remplis de tours concentriques (Finir les zones plates).' : fo ? 'L’outil épouse la surface avec sa forme réelle.' : rr ? 'L’outil ne descend jamais sous le niveau en cours, et remonte moins souvent qu’en niveaux de Z.' : fi ? 'Préférez une fraise hémisphérique ou conique à bout sphérique. Un pas latéral de 8 à 12 % donne une surface lisse.' : 'Chaque niveau descend de la profondeur de passe ; la fraise reste à plat au niveau et ne remonte pas sur le relief : elle saute par-dessus.'));
    }
    else if (F.type === 'thread' && S.stock.rotary && S.stock.rotary.on) { box_h.v = tr('Filetage autour de l’axe : le brut tourne pendant que la fraise avance le long de l’axe, d’un pas par tour.'); hb.push(tr('Sélectionnez un vecteur (rectangle ou trait) qui couvre la longueur à fileter.'), tr('Diamètre 0 : celui du brut. Tournez d’abord le cylindre au diamètre de la vis.'), tr('Chaque passe est une hélice exacte ; les passes s’affinent vers le fond.')); }
    else if (F.type === 'thread') {
      box_h.v = tr(F.thSide === 'out' ? 'Filetage autour de chaque cercle sélectionné. Dégagez d’abord la matière autour du cylindre.' : 'Filetage dans chaque cercle sélectionné. Percez d’abord le trou au diamètre de perçage.');
      hb.push(tr('Dessinez le cercle au diamètre nominal (8 pour M8) ou indiquez-le ci-dessus.'), tr(F.thSide === 'out' ? 'L’outil tourne autour du cylindre en descendant.' : 'L’outil remonte en hélice depuis le fond.'), tr('Un tour d’hélice = un pas. L’avance indiquée est celle du tranchant : COPO la corrige au centre de l’outil.'));
    }
    else if (F.type === 'moulding') {
      box_h.v = tr(F.mlOp === 'rough' ? 'Ébauche de moulure : paliers en Z, chaque palier vidé en passes parallèles au rail, en laissant la surépaisseur sur le profil.' : 'Finition de moulure : le profil (section) est balayé le long du rail ; chaque passe suit le rail, du haut du profil vers le bas.');
      hb.push(tr('Sélectionnez le ou les rails, puis le profil en dernier (une ligne ouverte, dessinée comme une coupe : largeur à l’horizontale, profondeur à la verticale). Le début du profil se pose sur le rail ; son point le plus haut est au dessus du brut.'));
    }
    else if (F.type === 'chamfer') {
      box_h.v = tr(F.chSide === 'in' ? 'Chanfrein du bord supérieur de chaque trou sélectionné : la fraise en V tourne à l’intérieur du vecteur.' : 'Chanfrein du bord supérieur de chaque pièce sélectionnée : la fraise en V tourne à l’extérieur du vecteur.');
      hb.push(tr('Vecteurs fermés seulement. Faites le chanfrein avant le détourage, tant que la pièce est tenue.'));
    }
    else if (F.type === 'drill') {
      box_h.v = tr('Un trou au centre de chaque forme fermée sélectionnée.') + ' ' + (+F.peck > 0 ? trf('Débourrage tous les {p} mm.', { p: fr(+F.peck) }) : tr('Descente en une fois, sans débourrage.'));
      hb.push(tr('Dessinez un cercle à chaque emplacement.'));
      if (tool.type === 'drill') hb.push(trf('Foret : chaque trou a le diamètre du foret. La pointe dépasse de {p} mm la profondeur à pleine section : ajoutez-la pour un trou débouchant.', { p: fr(tool.dia / 2 / Math.tan((+tool.angle || 118) * Math.PI / 360)) }));
      else if (tool.type === 'flat' && F.helixHoles !== false) hb.push(tr('Les cercles plus grands que l’outil sont usinés en hélice au diamètre dessiné (fraise droite).'));
      if (+F.peck > 0) hb.push(tr('Débourrage : l’outil remonte au-dessus de la surface pour évacuer les copeaux.'));
      hb.push(trf('Vitesse de descente : {f} mm/min.', { f: tool.plunge }));
    }
    if (F.type === 'vcarve') {
      if (tool.type !== 'v') box_h.v = tr('Choisissez une fraise en V.');
      else {
        const vmax = tool.dia / 2 / Math.tan(tool.angle * Math.PI / 360), nv = +F.depth > 0 && pass > 0 ? Math.max(1, Math.ceil(Math.min(+F.depth, vmax) / pass - 1e-6)) : 0;
        box_h.v = tr('La fraise suit l’axe médian du vecteur : elle descend là où le trait est large.') + (nv ? ' ' + trf(nv > 1 ? 'Gravure en {n} paliers de {p} mm au plus.' : 'Gravure en {n} palier de {p} mm au plus.', { n: nv, p: fr(pass || 0) }) : '');
        hb.push(tr('Elle remonte jusqu’à la pointe de chaque coin. Une précision plus petite donne des pointes plus nettes, mais un calcul plus long.'), trf('Profondeur maximale de cette fraise : {p} mm ; au-delà, le fond devient plat.', { p: fr(vmax) }), tr('Paliers : profondeur de passe, celle de l’outil si elle est vide.'));
        { const T = vcClrTools(F); if (F.clrExt && T.length) hb.push(tr('Les fonds plats sont vidés par des parcours de dégagement indépendants ; la fraise en V ne reprend que le bord.')); else if (T.length > 1) hb.push(trf('Les fonds plats sont d’abord vidés à la fraise « {a} », puis chaque fraise plus petite reprend ce que la précédente n’a pas pu enlever (parcours « dégagement » ajoutés avant celui-ci) ; la fraise en V ne reprend que le bord.', { a: T[0].name })); else if (T.length) hb.push(tr('Les fonds plats sont d’abord vidés à la fraise droite (parcours « dégagement » ajouté avant celui-ci) ; la fraise en V ne reprend que le bord.')); }
      }
    }
    if ((F.type === 'profile' || F.type === 'pocket') && F.entry === 'helix') { const t = S.tools.find(x => x.id === F.toolId), hr = t ? helixROf({ helixD: F.helixD ?? '', arcR: F.arcR }, t) : 0; if (t) hb.push(trf('Hélice : l’outil descend en spirale ({p} mm par tour, Ø {d} mm, réduit si la place manque) ; sinon il passe en rampe.', { p: fr(helixPitchOf(F, hr), 2), d: fr(2 * hr + t.dia, 1) })); }
    if ((F.type === 'profile' || F.type === 'pocket') && F.entry === 'rampzz') hb.push(tr('Rampe aller-retour : l’outil descend en avançant, revient au point de départ à pleine profondeur, puis fait le tour : chaque passe commence et finit au même point.'));
    if ((F.type === 'profile' || F.type === 'pocket') && F.entry === 'ramp') hb.push(tr('Rampe continue : l’outil descend en avançant et enchaîne le tour ; la portion de rampe est recoupée à la fin.'));
    if ((F.type === 'profile' || F.type === 'pocket') && !(F.type === 'pocket' && F.rest) && !(F.type === 'profile' && F.side === 'on')) { const AL = allowOf(F);
      if (AL.surc > 0) hb.push(trf('Surcote {a} mm : toutes les passes laissent cette matière sur les parois (à enlever par un autre parcours).', { a: fL(AL.surc, 2) }));
      if (AL.surc < 0) hb.push(trf('Surcote {a} mm : toutes les passes coupent {b} mm plus loin, comme une fraise plus petite (fraise réaffûtée).', { a: fL(AL.surc, 2), b: fL(-AL.surc, 2) }));
      if (AL.fin > 0) hb.push(tr(F.finish === 'last' ? 'Dernière passe séparée : les passes d’ébauche laissent l’écart A, la dernière passe l’enlève.' : 'Dernière passe séparée : les passes d’ébauche laissent l’écart A, une passe de finition sur toute la hauteur l’enlève.')); }
  }
function renderForm() { setTimeout(tpTypeSync, 0); { const d = $('#tpAdvR'); if (d && !d.dataset.init) { d.dataset.init = 1; d.open = LS.get('copo.tpAdvR') !== '0'; d.addEventListener('toggle', () => LS.set('copo.tpAdvR', d.open ? '1' : '0')); } } { const d = $('#tpAdv'); if (d && !d.dataset.init) { d.dataset.init = 1; d.open = LS.get('copo.tpAdv') === '1'; d.addEventListener('toggle', () => LS.set('copo.tpAdv', d.open ? '1' : '0')); } }
  const F = S.form || (S.form = newForm()), root = $('#tpForm');
  $('#tpFormTitle').textContent = S.editTp ? 'Modifier le parcours' : 'Nouveau parcours';
  $('#tpApply').textContent = S.editTp ? 'Mettre à jour' : (F.type === 'relief' && (!S.sel.size || F.rlBound !== 'sel') ? tr('Calculer') : (S.sel.size || F.type !== 'profile' || !(S.tpRels && S.tpRels.size) ? 'Calculer sur la sélection (' + S.sel.size + ')' : tr('Calculer autour du relief')));
  $('#tpCancel').hidden = !S.editTp;
  { const by = f => S.tools.filter(f), mill = t => t.type === 'flat' || t.type === 'ball', list = F.type === 'vcarve' ? [...by(t => t.type === 'v'), ...by(mill)] : F.type === 'drill' ? [...by(t => t.type === 'drill'), ...by(mill), ...by(t => t.type === 'v')] : F.type === 'thread' ? (S.stock.rotary && S.stock.rotary.on ? [...by(t => t.type === 'v' || t.type === 'engrave'), ...by(t => t.type === 'ball'), ...by(t => t.type === 'flat'), ...by(t => t.type === 'thread')] : by(t => t.type === 'thread')) : F.type === 'chamfer' ? by(t => CH_TOOLS.includes(t.type)) : F.type === 'flute' ? [...by(t => t.type === 'ball'), ...by(t => t.type === 'v'), ...by(t => t.type === 'taper'), ...by(t => t.type === 'flat')] : F.type === 'moulding' ? (F.mlOp !== 'rough' ? [...by(t => t.type === 'ball'), ...by(t => t.type === 'taper'), ...by(t => t.type === 'v'), ...by(t => t.type === 'flat')] : [...by(t => t.type === 'flat'), ...by(t => t.type === 'ball')]) : F.type === 'relief' ? (F.rlOp === 'finish' ? [...by(t => t.type === 'ball'), ...by(t => t.type === 'v'), ...by(t => t.type === 'flat')] : [...by(t => t.type === 'flat'), ...by(t => t.type === 'ball')]) : [...by(mill), ...by(t => t.type === 'v'), ...(F.type === 'profile' ? by(t => t.type === 'round' || t.type === 'form') : [])];
  if (!S.tools.find(t => t.id === F.toolId)) F.toolId = list[0] && list[0].id; }
  if (F.type === 'drill') { const t = S.tools.find(x => x.id === F.toolId); if (F._peckTool === undefined && S.editTp) F._peckTool = F.toolId; else if (t && F._peckTool !== F.toolId) { F._peckTool = F.toolId; F.peck = t.peck ?? peckDef(t.dia, projMat()); } } /* perçage : débourrage repris de l'outil (selon le matériau) */
  { const t = S.tools.find(x => x.id === F.toolId); $('#fToolName').textContent = t ? t.name : tr('Choisir un outil…'); $('#fToolBtn').classList.toggle('bad', !t); }
  { const F = S.form, cb = document.getElementById('fFinSep'), md = document.getElementById('fFinMode'); if (cb) { allowNorm(F); cb.checked = F.finish !== 'none'; md.value = F.finish === 'full' ? 'full' : 'last'; document.querySelectorAll('#allowRow .finsep').forEach(e => e.hidden = !cb.checked); document.querySelectorAll('#allowRow .zfin').forEach(e => e.hidden = !F.zFin); } }
  root.querySelectorAll('[data-f]').forEach(el => { const k = el.dataset.f; if (el.classList.contains('seg')) el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.value === F[k])); else if (el.type === 'checkbox') el.checked = !!F[k]; else el.value = F[k] ?? ''; });
  root.querySelectorAll('[data-show]').forEach(el => { el.hidden = !el.dataset.show.split(' ').includes(F.type); }); { const et = S.editTp && S.tps.find(t => t.id === S.editTp), ilm = !!(et && et.p && et.p.ilRel && (et.p.ilRole === 'male' || et.p.ilRole === 'maleRough') && et.type === F.type), pj = root.querySelector('[data-f="proj"]'), nt = root.querySelector('#ilRelNote'); if (ilm && pj) pj.closest('label').hidden = true; if (nt) nt.hidden = !ilm; const cn = root.querySelector('#ilClrNote'); if (cn) cn.hidden = !(ilm && et.p.ilRole === 'male'); } /* 1.570 : mâle d'incrustation sur relief : « Projeter » remplacé par une explication */ { const fr = root.querySelector('#followRow'); if (fr && !(S.probe && S.probe.grids && S.probe.grids.length) && !F.follow) fr.hidden = true; } /* « Suivre la surface palpée » : seulement si le projet a un palpage */
  { const onL = F.type === 'profile' && F.side === 'on' && (F.openSide || 'on') === 'on'; /* 1.715 (issue 124) : sur la ligne, pas de paroi : surcote et écart cachés, mais la dernière passe en profondeur reste */
    const ar = $('#allowRow'); if (ar && !ar.hidden) { ar.querySelectorAll('[data-f="surc"], #fFinSep').forEach(e => { const l = e.closest('label') || e; l.style.display = onL ? 'none' : ''; }); if (onL) ar.querySelectorAll('.finsep').forEach(e => e.hidden = true); } }
  $('#openSideRow').hidden = !(F.type === 'profile' && F.side === 'on'); { const nc = $('#noClampRow'); if (nc) nc.hidden = !S.layers.some(l => l.clamp); }
  { const pr = F.type === 'profile', dg = $('#dirGrain'), dz = $('#dirZz'); if (dz) dz.hidden = dz.disabled = !pr; if (dg) { dg.hidden = dg.disabled = !pr; if (!pr && (F.dir === 'grain' || F.dir === 'zz')) { F.dir = 'climb'; const sl = root.querySelector('[data-f="dir"]'); if (sl) sl.value = 'climb'; } } /* 1.641 : fil du bois (profil seulement) : réglages visibles seulement si on le choisit */
    { const os = $('#ordSelRow'); if (os) { os.hidden = !pr || F.cutOrder !== 'sel'; const n = Array.isArray(F.orderIds) ? F.orderIds.length : 0; $('#ordSelInfo').textContent = n ? trf('{n} vecteurs dans l’ordre choisi.', { n }) : tr('Sans ordre pris : ordre dans lequel les vecteurs ont été sélectionnés.'); } }
    const gOn = pr && F.dir === 'grain'; $('#grainRow').hidden = !gOn; $('#grainARow').hidden = !gOn || F.grain !== 'a'; $('#grainLRow').hidden = !gOn || F.grain !== 'layer';
    const ls = $('#grainLayerSel'); if (ls && gOn && F.grain === 'layer') { ls.innerHTML = S.layers.map(l => '<option value="' + l.id + '">' + escHtml(l.name) + '</option>').join(''); if (!S.layers.some(l => l.id === F.grainLayer)) F.grainLayer = (S.layers[S.layers.length - 1] || {}).id; ls.value = F.grainLayer; } }
  if (F.type === 'pocket' && F.roughTool && !F.rest) F.rest = true; // projets 1.287 : l'ébauche liée est une reprise
  $('#tabRow').hidden = $('#tabShapeRow').hidden = $('#tabEditRow').hidden = !F.tabs;
  { const man = F.tabMode === 'manual', ti = $('#tabModeInfo'); ti.hidden = !F.tabs; ti.textContent = man ? 'Ponts placés à la main : ' + ((F.tabPts || []).length) + '. « Nombre par contour » est ignoré.' : (S.editTp ? 'Répartition automatique. « Placer à la main » pour ajouter, retirer ou glisser des ponts dans la vue 2D.' : 'Calculez le parcours, puis vous pourrez placer les ponts à la main.'); $('[data-f="tabN"]').disabled = man; }
  { const t = S.tools.find(x => x.id === F.toolId); root.querySelectorAll('[data-f="rampLen"]').forEach(el => { el.placeholder = t ? trf('auto : {v} ({a}°)', { v: uNum(rampAuto(F.pass, t), 'len', 1), a: rampAng() }) : tr('auto : 1,5 × Ø'); });
    const hr = t ? helixROf({ helixD: F.helixD ?? '', arcR: F.arcR }, t) : 0;
    root.querySelectorAll('[data-f="helixD"]').forEach(el => { el.placeholder = t ? trf('auto : {v}', { v: uNum(2 * hr + t.dia, 'len', 1) }) : 'auto'; });
    root.querySelectorAll('[data-f="helixPitch"]').forEach(el => { el.placeholder = t && F.type !== 'drill' ? trf('auto : {v} ({a}°)', { v: uNum(helixPitchOf({ helixPitch: '' }, hr), 'len', 2), a: rampAng() }) : tr('auto (angle du matériau)'); }); }
  root.querySelectorAll('[data-entry]').forEach(el => { const ok = { ramp: ['ramp', 'rampzz'], arc: ['arc', 'arcramp'], helix: ['helix'] }[el.dataset.entry] || []; el.hidden = !ok.includes(F.entry); });
  $('#rasterAngRow').hidden = (F.strategy !== 'raster' && F.strategy !== 'zigzag') || !!F.rest; { const rr = document.getElementById('ringSharpRow'); if (rr) rr.hidden = !(F.strategy === 'rings' || F.strategy === 'ringsIn' || !F.strategy) || !!F.rest; } { const zz = F.type === 'pocket' && F.strategy === 'zigzag' && !F.rest, cb = document.getElementById('fFinSep'); if (cb) cb.closest('label').hidden = zz; if (zz) document.querySelectorAll('#allowRow .finsep').forEach(e => e.hidden = true); } /* 1.608 (issue 63) : aller-retour seul : la surcote reste (toutes les passes : bouts de ligne plus près ou plus loin du bord) ; seule la dernière passe séparée n'a pas de sens, sans passe sur le bord */ $('#restPrevRow').hidden = !F.rest; { const ht = S.tools.find(x => x.id === F.toolId), flat = !!ht && ht.type === 'flat'; if (F.type === 'drill' && !flat) $('#helixHolesRow').hidden = true; $('#drillPitchRow').hidden = F.helixHoles === false || !flat;
    let nb = 0; if (F.type === 'drill' && flat && F.helixHoles === false) { const ids = S.editTp ? ((S.tps.find(t => t.id === S.editTp) || {}).shapeIds || []) : [...S.sel]; for (const sh of ids.map(shapeById).filter(x => x && x.closed && x.pts && x.pts.length > 2)) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of sh.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } if (Math.max(x1 - x0, y1 - y0) > ht.dia * 1.05) nb++; } }
    document.querySelectorAll('[data-mlrough]').forEach(e => e.hidden = F.type !== 'moulding' || F.mlOp !== 'rough'); // 1.709 : moulure, champs de l'ébauche
    if (F.type === 'flute') flCurveUi();
    if (F.type === 'chamfer') { const ci = $('#chInfo'), t = S.tools.find(x => x.id === F.toolId), f2 = v => fr(v, 2); if (ci) { if (!t || !CH_TOOLS.includes(t.type)) ci.textContent = tr('Choisissez une fraise en V pour le chanfrein.'); else { const K = chamferGeom(F, t); ci.textContent = K.W > 0 ? trf('La pointe descend à {d} mm : chanfrein {c} mm + dégagement {g} mm. Le centre de la fraise passe à {r} mm du bord.', { d: f2(K.D), c: f2(K.C), g: f2(K.G), r: f2(K.R) }) + (K.W > K.maxW + 1e-6 ? ' ' + trf('Fraise trop petite : {m} mm de large au plus.', { m: f2(K.maxW) }) : '') : tr('Indiquez la largeur du chanfrein.'); ci.classList.toggle('bad', K.W > K.maxW + 1e-6); } } }
    if (F.type === 'thread' && S.stock.rotary && S.stock.rotary.on) { /* 1.775 : filetage autour de l'axe */ const ti = $('#thInfo'), P = +F.thPitch || 0, Dn = +F.thD > 0 ? +F.thD : +S.stock.t; $('.thbox [data-f="thSide"]').hidden = true; $('#thDLbl').textContent = tr('Diamètre du filet (mm, 0 = celui du brut)'); ti.textContent = trf('Filet autour de l’axe, sur la longueur des vecteurs sélectionnés : Ø{d} au pas de {p} mm. Profondeur ISO d’une vis : {h} mm (0,61 × P). Fraise en V à 60° pour un filet métrique.', { d: fr(Dn, 2).replace(/,?0+$/, ''), p: String(+P.toFixed(3)).replace('.', ','), h: fr(0.6134 * P, 2) }); }
    else if (F.type === 'thread') { $('.thbox [data-f="thSide"]').hidden = false; $('#thDLbl').textContent = tr('Diamètre nominal (M) (mm, 0 = celui du cercle)'); const ti = $('#thInfo'), tl = S.tools.find(x => x.id === F.toolId), ids = S.editTp ? ((S.tps.find(t => t.id === S.editTp) || {}).shapeIds || []) : [...S.sel], sh = ids.map(shapeById).find(x => x && x.closed && x.pts && x.pts.length > 2); let d0 = 0; if (sh) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const q of sh.pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } d0 = Math.max(x1 - x0, y1 - y0); } const G = threadGeo(F, tl || { dia: 0 }, d0); ti.textContent = G.D > 0 ? (G.inner ? trf('M{d} × {p} : perçage préalable Ø{a} ; la fraise creuse le fond du filet jusqu’au Ø{f} (diamètre intérieur théorique de l’écrou : Ø{m}).', { d: fr(G.D, 2).replace(/,?0+$/, ''), f: fr(G.D + 2 * G.j, 2).replace(/,?0+$/, ''), p: String(+G.P.toFixed(3)).replace('.', ','), a: fr(G.tap, 2).replace(/,?0+$/, ''), m: fr(G.D1, 2) }) : trf('Vis Ø{d} × {p} : cylindre au Ø{d}, fond de filet Ø{m}.', { d: fr(G.D, 2).replace(/,?0+$/, ''), p: String(+G.P.toFixed(3)).replace('.', ','), m: fr(G.d3 - 2 * G.j, 2) })) + (tl && G.inner && tl.dia >= G.D1 ? ' ' + tr('Fraise trop grosse pour ce diamètre.') : '') : tr('Sélectionnez un cercle ou indiquez le diamètre nominal.'); }
    if (F.type === 'relief') { const fin = F.rlOp === 'finish', fo = fin && F.rlFStrat === 'offset'; $('#rlPassRow').hidden = fin; $('#rlAllowRow').hidden = fin; $('#rlEntryRow').hidden = fin; $('#rlRampRow').hidden = fin || F.rlEntry !== 'rampzz'; $('#rlHelixRow').hidden = $('#rlHelixDRow').hidden = fin || F.rlEntry !== 'helix'; $('#rlCrossRow').hidden = !fin || fo || F.rlFStrat === 'waterline' || !!F.rlAlong; $('#rlUnderRow').hidden = false; $('#rlUnderDRow').hidden = !F.rlUnder; $('#rlRStratRow').hidden = fin; $('#rlFStratRow').hidden = !fin; $('#rlDirRow').hidden = !(fo || (fin && F.rlFStrat === 'waterline')); { const wz = fin && F.rlFStrat === 'waterline', oz = $('#rlDirZZ'); $('#rlOrderRow').hidden = !wz; $('#rlFlatRow').hidden = !wz; $('#rlZModeRow').hidden = !wz; $('#rlZStepRow').hidden = !wz || F.rlZMode !== 'const'; if (oz) { oz.hidden = oz.disabled = !wz; if (!wz && F.rlDir === 'zz') { F.rlDir = 'climb'; const sl = oz.parentElement; if (sl) sl.value = 'climb'; } } } $('#rlFromRow').hidden = !fo; $('#rlAngRow').hidden = fo || (fin && F.rlFStrat === 'waterline') || (fin && F.rlFStrat !== 'offset' && !!F.rlAlong); $('#rlAlongRow').hidden = !fin || fo || F.rlFStrat === 'waterline'; { const cut = F.rlOp === 'cut'; $('#rlCutBox').hidden = !cut; $('#rlMartRow').hidden = !cut || F.rlCutD !== 'through'; if (cut) for (const id of ['#rlBoundBox', '#rlStratH', '#rlRStratRow', '#rlFStratRow', '#rlDirRow', '#rlFromRow', '#rlStepRow', '#rlAlongRow', '#rlAllowRow', '#rlEntryRow', '#rlRampRow', '#rlHelixRow', '#rlHelixDRow', '#rlCrossRow', '#rlUnderRow', '#rlUnderDRow', '#rlAngRow', '#rlOrderRow', '#rlZModeRow', '#rlZStepRow']) { const e = $(id); if (e) e.hidden = true; } else $('#rlBoundBox').hidden = $('#rlStratH').hidden = $('#rlStepRow').hidden = false; } // détourage : seulement la profondeur, la passe et les ponts
    if (F.type === 'relief') { const rot = !!(S.stock.rotary && S.stock.rotary.on), ar = rot && !!F.rlAround; $('#rlAroundRow').hidden = !rot || F.rlOp === 'cut'; $('#rlCoreRow').hidden = !ar; for (const id of ['#rlIdxRow']) $(id).hidden = !ar; for (const id of ['#rlIdxNRow', '#rlIdxARow', '#rlIdxRestRow']) $(id).hidden = !ar || !F.rlIdx; $('#rlSpiralRow').hidden = !ar || !!F.rlIdx; $('#rlPastEndRow').hidden = !ar || !!F.rlIdx; /* 1.775 */ { const ui = ar && !!F.rlIdx && F.rlOp !== 'cut'; $('#rlUnderLbl').textContent = tr(ui ? 'Descendre sous le plan de l’axe pour finir les flancs' : 'Descendre sous le bas du relief pour finir les bords (martyr, ou joint en double face)'); } /* 1.776 : faces indexées */ /* 1.714 : faces indexées */ if (ar) for (const id of ['#rlFStratRow', '#rlRStratRow', '#rlUnderRow', '#rlUnderDRow', '#rlEntryRow', '#rlRampRow', '#rlHelixRow', '#rlHelixDRow', '#rlCrossRow', '#rlDirRow', '#rlOrderRow', '#rlFlatRow', '#rlZModeRow', '#rlZStepRow']) { const e = $(id); if (e) e.hidden = true; } } // 1.707 : usinage autour de l'axe (projet rotatif)
    if (F.type === 'relief' && S.stock.rotary && S.stock.rotary.on && F.rlAround && F.rlIdx && F.rlOp !== 'cut') { $('#rlUnderRow').hidden = false; $('#rlUnderDRow').hidden = !F.rlUnder; } /* 1.776 : faces indexées : descendre sous le plan de l'axe */
      { const box = $('#rlItemsBox'), its = S.relief.items.filter(i => relGrid[i.id]); box.innerHTML = ''; if (!its.length) box.innerHTML = '<span class="hint">' + tr('Aucun relief : importez-le dans l’onglet Relief.') + '</span>';
        /* trois cases par relief : Usiner / Dessus / Éviter (aucune : ignoré, comme absent). 1.637 : « Dessus » : la fraise passe sur le relief sans l'usiner autour (attaches) */
        const all = its.map(i => i.id), stOf = id => !Array.isArray(F.rlItems) || F.rlItems.includes(id) ? 'm' : Array.isArray(F.rlIgnore) && F.rlIgnore.includes(id) ? 'i' : Array.isArray(F.rlOver) && F.rlOver.includes(id) ? 'o' : 'a';
        const setSt = (id, v) => { let m = Array.isArray(F.rlItems) ? F.rlItems.slice() : all.slice(), ig = Array.isArray(F.rlIgnore) ? F.rlIgnore.slice() : [], ov = Array.isArray(F.rlOver) ? F.rlOver.slice() : []; m = m.filter(x => x !== id); ig = ig.filter(x => x !== id); ov = ov.filter(x => x !== id); if (v === 'm') m.push(id); if (v === 'i') ig.push(id); if (v === 'o') ov.push(id); F.rlItems = all.every(x => m.includes(x)) ? null : m; F.rlIgnore = ig.length ? ig : null; F.rlOver = ov.length ? ov : null; };
        const syncAv = () => { const on = its.some(i => i.visible && stOf(i.id) === 'a'); for (const id of ['#rlAvoidRow', '#rlHopRow']) { const r = $(id); if (r) r.hidden = !on; } };
        if (its.length) { const h = document.createElement('div'); h.className = 'rlrow rlhead rl3'; h.innerHTML = '<span></span><span>' + tr('Usiner') + '</span><span>' + tr('Dessus') + '</span><span>' + tr('Éviter') + '</span>'; box.appendChild(h); }
        for (const it of its) { const row = document.createElement('div'); row.className = 'rlrow rl3'; const nm = document.createElement('span'); nm.className = 'rlnm'; nm.textContent = it.name + (relTwo(it) ? ' · ' + tr('face 1 (dessus)') : it.twin ? ' · ' + tr('face 2 (dessous)') : '') + (it.visible ? '' : ' (' + tr('masqué') + ')'); nm.title = it.name;
          const mk = (v, tt) => { const c = document.createElement('input'); c.type = 'checkbox'; c.disabled = !it.visible; c.title = tt; c.setAttribute('aria-label', tt + ' : ' + it.name); return c; };
          const cm = mk('m', tr('Usiner ce relief')), co = mk('o', tr('Passer dessus : la fraise suit ce relief sans l’usiner autour (attaches, pièces à laisser en place)')), ca = mk('a', tr('Éviter ce relief : la fraise ne passe jamais au-dessus (il reste dans la surface)'));
          const show = () => { const v = stOf(it.id); cm.checked = v === 'm'; co.checked = v === 'o'; ca.checked = v === 'a'; row.classList.toggle('ign', v === 'i'); row.title = v === 'i' ? tr('Ignoré : ce parcours fait comme si ce relief n’existait pas') : ''; };
          cm.onchange = () => { setSt(it.id, cm.checked ? 'm' : 'i'); show(); syncAv(); }; co.onchange = () => { setSt(it.id, co.checked ? 'o' : 'i'); show(); syncAv(); }; ca.onchange = () => { setSt(it.id, ca.checked ? 'a' : 'i'); show(); syncAv(); };
          show(); row.append(nm, cm, co, ca); box.appendChild(row); }
        syncAv(); }
      const nb = (S.editTp ? ((S.tps.find(t => t.id === S.editTp) || {}).shapeIds || []) : [...S.sel]).map(shapeById).filter(x => x && x.closed).length;
      { const f = $('#rlBoundFig'), k = F.rlBound || 'model'; if (f && f.dataset.k !== k) { f.innerHTML = FIG.rlBound(k); f.dataset.k = k; } }
      $('#rlTpInfo').textContent = F.rlBound === 'sel' ? (nb ? trf('Limite : {n} forme(s) fermée(s) sélectionnée(s).', { n: nb }) : tr('Sélectionnez dans la vue 2D les formes fermées qui limitent l’usinage.')) : F.rlBound === 'stock' ? tr('Limite : tout le brut.') : tr('Limite : contour des reliefs cochés (sans le fond transparent des images).'); }
    const dw = $('#drillWarn'); dw.hidden = !nb; if (nb) dw.textContent = trf('{n} trou(s) plus grand(s) que la fraise : percé(s) à Ø{d} au lieu du diamètre dessiné (cochez l’usinage en hélice).', { n: nb, d: String(+(+ht.dia).toFixed(3)).replace('.', ',') }); }
  { const rs = $('#fRestFrom'), cur = S.tools.find(t => t.id === F.toolId), me = S.editTp ? S.tps.findIndex(t => t.id === S.editTp) : S.tps.length, own = S.editTp ? S.tps.find(x => x.vclrOf === S.editTp) : null;
    const ids = new Set(S.editTp ? ((S.tps.find(t => t.id === S.editTp) || {}).shapeIds || []) : [...S.sel]), tl = t => S.tools.find(x => x.id === t.toolId);
    const ok = S.tps.slice(0, me < 0 ? S.tps.length : me).filter(t => t.type === 'pocket' && (!t.vclrOf || t === own) && (t.shapeIds || []).some(i => ids.has(i)) && tl(t) && cur && tl(t).dia > cur.dia + 1e-6);
    if (F.rest && F.restFrom !== '__new' && !ok.some(t => t.id === F.restFrom)) { // projets d'avant la 1.288 : la fraise indiquée retrouve sa poche
      const byTool = F.restTool && ok.filter(t => t.toolId === F.restTool).pop(); F.restFrom = (own && own.id) || (byTool && byTool.id) || (ok[ok.length - 1] || {}).id || ''; if (F.restFrom) restCopy(F); }
    if (F.restFrom !== '__new' && !(own && F.restFrom === own.id)) F.roughTool = '';
    rs.innerHTML = ''; const add = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; rs.appendChild(o); };
    if (!ok.length && F.restFrom !== '__new') add('', tr('Aucune poche avant, avec une fraise plus grosse'));
    for (const t of ok) add(t.id, t.name + ' (' + tl(t).name + ')');
    const nt = F.restFrom === '__new' && S.tools.find(x => x.id === F.roughTool); if (nt) add('__new', trf('Nouvelle ébauche ({t})', { t: nt.name }));
    add('__pick', tr('Faire un parcours…')); rs.value = F.restFrom || ''; }
  { const T = vcClrTools(F), L = $('#fClrList'); F.clrTools = T.map(t => t.id); L.innerHTML = ''; $('#fClrNone').hidden = !!T.length; T.forEach((t, i) => { const li = document.createElement('li'); li.innerHTML = '<b>' + (i + 1) + '</b><span></span><button type="button" title="Retirer" aria-label="Retirer">✕</button>'; li.querySelector('span').textContent = t.name; li.querySelector('button').onclick = () => { F.clrTools = F.clrTools.filter(x => x !== t.id); renderForm(); }; L.appendChild(li); }); }
  $('#depthLbl').textContent = tr(F.type === 'vcarve' ? 'Prof. coupe max (C) (0 = illimitée)' : F.type === 'thread' ? (S.stock.rotary && S.stock.rotary.on ? 'Profondeur du filet (C) (mm)' : 'Longueur filetée (C) (mm)') : 'Prof. coupe (C) (mm)');
  { const own = S.editTp && S.tps.find(t => t.id === S.editTp), vo = F.type === 'vcarve' && own && own.p && +own.p.vOff > 0 ? +own.p.vOff : 0, hn = $('#ilFormHint'); hn.hidden = !vo; if (vo) hn.textContent = trf('Mâle d’incrustation : la pente de la paroi est réglée par l’extension Incrustation en V pour que le mâle s’enfonce de {d} mm dans la femelle. Prof. coupe = hauteur totale du mâle.', { d: LANG === 'fr' ? fr(vo, 2) : vo.toFixed(2) }); }
  const tool = S.tools.find(t => t.id === F.toolId); let box_h = { v: '' }; const hb = [];
  { const k = uK('len'), ph = tool && +tool.pass > 0 ? tr('celle de l’outil') + (LANG === 'fr' ? ' : ' : ': ') + String(+(+tool.pass / k).toFixed(k === 1 ? 2 : 3)).replace('.', LANG === 'fr' ? ',' : '.') + ' ' + (k === 1 ? 'mm' : 'in') : tr("celle de l'outil"); $$('#tpForm input[data-f="pass"]').forEach(el => { el.placeholder = ph; }); }
  $$('#tpForm input[data-f="stepPct"]').forEach(el => { el.placeholder = tool ? tr('celui de l’outil') + (LANG === 'fr' ? ' : ' : ': ') + Math.round(100 - (+tool.over || 0)) + ' %' : tr('celui de l’outil'); });
  if (tool) { renderFormInfo({ F, box_h, hb, tool }); }
  { const t = S.tools.find(x => x.id === F.toolId); if (t && t.noCenter && (((F.type === 'profile' || F.type === 'pocket') && (F.entry || 'plunge') === 'plunge') || (F.type === 'relief' && F.rlOp !== 'finish' && (F.rlEntry || 'plunge') === 'plunge'))) box_h.v = tr('Cette fraise ne coupe pas au centre : COPO entre en rampe aller-retour au lieu de plonger.') + ' ' + box_h.v; if (t && t.noCenter && F.type === 'drill') box_h.v = tr('Cette fraise ne coupe pas au centre : ne percez qu’en hélice, dans des trous plus grands qu’elle.') + ' ' + box_h.v; }
  hintSet('tpHint', box_h.v, hb.join(' ')); tpSelInfo();
  illRefresh();
}
$('#tpForm').addEventListener('click', e => { const b = e.target.closest('.seg button'); if (!b) return; const k = b.parentElement.dataset.f, F = S.form; const prev = F[k]; F[k] = b.value;
  if (k === 'rlOp' && prev !== b.value) { F.rlStep = b.value === 'finish' ? 10 : 40; const pick = relToolDef(b.value === 'finish'); if (pick) F.toolId = pick.id; }
  if (k === 'type' && prev !== b.value) { const okT = t => b.value === 'vcarve' ? t.type === 'v' : b.value === 'drill' ? t.type === 'drill' : b.value === 'thread' ? (S.stock.rotary && S.stock.rotary.on ? ['v', 'engrave', 'ball', 'flat'].includes(t.type) : t.type === 'thread') : b.value === 'chamfer' ? CH_TOOLS.includes(t.type) : b.value === 'relief' ? (t.type === 'flat' || t.type === 'ball' || t.type === 'v') : b.value === 'moulding' || b.value === 'flute' ? (t.type === 'ball' || t.type === 'taper' || t.type === 'flat' || t.type === 'v') : (t.type === 'flat' || t.type === 'ball'); const cur = S.tools.find(t => t.id === F.toolId); if (!cur || !okT(cur)) { const t = toolDef(okT) || (b.value === 'drill' ? toolDef(t => t.type === 'flat') : null); if (t) F.toolId = t.id; } if (b.value === 'vcarve') F.depth = 0; else if (b.value === 'profile' && !S.editTp) F.depth = profDepth(); else if (b.value === 'thread' && S.stock.rotary && S.stock.rotary.on) F.depth = +(0.6134 * (+F.thPitch || 1.5)).toFixed(2); else if (!(+F.depth > 0)) F.depth = b.value === 'pocket' ? 4 : (b.value === 'drill' || b.value === 'thread') ? 10 : 6; }
  renderForm(); });
$('#tpForm').addEventListener('input', e => { const k = e.target.dataset.f; if (!k) return; const el = e.target; S.form[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value === '' ? '' : +el.value) : el.value; clearTimeout(renderForm.t); renderForm.t = setTimeout(renderForm, 250); });
$('#tpForm').addEventListener('change', e => { const k = e.target.dataset.f; if (!k) return;
  /* 1.711 : un pas latéral hors des bornes était ramené en silence : on le dit */ const lim = { stepPct: [5, 95], mlStep: [1, 100], rlStep: [2, 95] }[k], v = +e.target.value;
  if (lim && e.target.value !== '' && Number.isFinite(v) && (v < lim[0] || v > lim[1])) { const c = Math.max(lim[0], Math.min(lim[1], v)); S.form[k] = c; toast(trf('Pas latéral limité entre {a} et {b} % du diamètre : {v} % ramené à {c} %.', { a: lim[0], b: lim[1], v: fr(v, 0), c })); }
  renderForm(); });
/* 1.571 : dégagement d'un mâle d'incrustation sur relief. Le champ « Fraise de dégagement » du V-carving crée ou modifie le parcours
   « dégagement du mâle » (poche ilRole 'maleRough', qui suit le fond de la femelle, placée avant le mâle) au lieu d'une poche à plat qui ignore le relief. */
const ilIsRelMale = tp => !!(tp && tp.type === 'vcarve' && tp.p && tp.p.ilRel && tp.p.ilRole === 'male');
const ilRoughsOf = tp => S.tps.filter(x => x !== tp && x.p && x.p.ilId === tp.p.ilId && x.p.ilRole === 'maleRough');
function ilFormIn(tp, F) { if (!ilIsRelMale(tp)) return; const rs = ilRoughsOf(tp); F.clrTools = rs.map(r => r.toolId); F.clrTool = F.clrTools[0] || ''; F.clrExt = false; }
/* 1.573 : plusieurs fraises de dégagement : un parcours « dégagement du mâle » par fraise, de la plus grosse à la plus petite, juste avant le mâle */
function ilRoughPlan(tp, p) { if (!ilIsRelMale(tp) || p.ilRole !== 'male') return null; const want = (p.clrTools && p.clrTools.length ? p.clrTools : p.clrTool ? [p.clrTool] : []).slice(); p.clrTools = []; p.clrTool = ''; p.clrExt = false; const rs = ilRoughsOf(tp); if (JSON.stringify(rs.map(r => r.toolId)) === JSON.stringify(want)) return null; return { want, rs }; }
function ilRoughApply(tp, { want, rs }) {
  S.tps = S.tps.filter(x => !rs.includes(x) || want.length > rs.indexOf(x)); // dégagements en trop supprimés
  const P = tp.p, F = Math.max(0.1, (+P.ilD || 4) - (+P.ilJ || 0) + (+P.ilE || 0)), base = (tp.name || '').replace(/_vcarve.*$/, ''), list = [];
  want.forEach((id, k) => { const t0 = S.tools.find(t => t.id === id); let r = rs[k]; if (r) { if (r.toolId !== id) { r.toolId = id; r.stale = true; r.moves = null; if (r.nameAuto === false && t0) r.name = tpAutoName('clr', base, t0, 1); } }
    else r = { id: uid(), name: tpAutoName('clr', base, t0, 1), nameAuto: false, type: 'pocket', toolId: id, shapeIds: tp.shapeIds.slice(), p: { ...newForm(), type: 'pocket', depth: +F.toFixed(3), vstart: 0, zrel: 1, allow: 0, dir: 'climb', ilId: P.ilId, ilRole: 'maleRough', ilRel: 1, ilD: P.ilD, ilE: P.ilE, ilJ: P.ilJ, ilMx: P.ilMx, ilFrames: P.ilFrames, ilAllow: 0.3 }, visible: true, face: tp.face || 1 };
    list.push(r); });
  S.tps = S.tps.filter(x => !list.includes(x)); S.tps.splice(S.tps.indexOf(tp), 0, ...list); list.forEach(r => { r.stale = true; r.moves = null; }); // dans l'ordre, juste avant le mâle (un dégagement suivant dépend des précédents)
}
function applyForm() {
  const F = S.form, ids = [...S.sel].filter(id => !(F.type === 'flute' && F.flCurve && F.flCurve.id === id)), rids = F.type === 'profile' ? [...(S.tpRels || [])].filter(id => S.relief.items.some(x => x.id === id)) : [];
  const p = { mlOp: F.mlOp === 'rough' ? 'rough' : 'finish', mlStep: F.mlStep === '' || F.mlStep == null || !(+F.mlStep > 0) ? '' : Math.max(1, Math.min(100, +F.mlStep)), mlSide: F.mlSide === 'left' ? 'left' : 'right', mlSharp: !!F.mlSharp, mlVary: F.mlVary !== false, mlAllow: Math.max(0, +F.mlAllow || 0), mlZ: +F.mlZ || 0, mlOff: F.mlOff === '' || F.mlOff == null ? '' : Math.max(0, +F.mlOff || 0), side: F.side, depth: +F.depth || 0, pass: F.pass === '' ? '' : +F.pass, stepPct: F.stepPct === '' || F.stepPct == null || !(+F.stepPct > 0) ? '' : Math.max(5, Math.min(95, +F.stepPct)), surc: (allowNorm(F), +F.surc || 0), allow: Math.max(0, +F.allow || 0), finish: F.finish, noClamp: !!F.noClamp, ringSharp: !!F.ringSharp, dir: F.dir, cutOrder: F.cutOrder || 'opt', startAt: F.startAt === 'vec' ? 'vec' : 'auto', orderIds: Array.isArray(F.orderIds) && F.orderIds.length ? F.orderIds.slice() : null, grain: F.grain || 'h', grainA: +F.grainA || 0, grainLayer: F.grainLayer || null, entry: F.entry, rlEntry: F.rlEntry || 'plunge', rampLen: F.rampLen === '' ? '' : +F.rampLen || 0, arcR: +F.arcR || 0, vstep: +F.vstep || 0.1, clrTools: F.type === 'vcarve' ? vcClrTools(F).map(t => t.id) : [], clrTool: F.type === 'vcarve' ? ((vcClrTools(F)[0] || {}).id || '') : '', clrExt: F.type === 'vcarve' && !!F.clrExt, vstart: +F.vstart || 0, zrel: 1, peck: +F.peck || 0, dwell: +F.dwell || 0, openSide: F.openSide || 'on', tabs: !!F.tabs, proj: !!F.proj, follow: !!F.follow, tabN: +F.tabN || 4, tabL: F.tabL === '' ? 8 : +F.tabL, tabH: +F.tabH || 2, tabShape: F.tabShape || 'rect', tabMode: F.tabMode === 'manual' ? 'manual' : 'auto', tabPts: F.tabMode === 'manual' && Array.isArray(F.tabPts) ? clone(F.tabPts) : null, strategy: F.strategy || 'rings', rasterAng: +F.rasterAng || 0, rest: F.type === 'pocket' && !!F.rest, roughTool: F.type === 'pocket' && F.rest ? (F.roughTool || '') : '', restFrom: F.type === 'pocket' && F.rest && F.restFrom !== '__new' ? (F.restFrom || '') : '', restTool: '', restDia: 0, helixPitch: F.helixPitch === '' || F.helixPitch == null ? '' : +F.helixPitch || 1, helixD: F.helixD === '' || F.helixD == null ? '' : +F.helixD, helixHoles: F.helixHoles !== false, thSide: F.thSide === 'out' ? 'out' : 'in', thPitch: Math.max(0.2, +F.thPitch || 1.25), thD: Math.max(0, +F.thD || 0), thHand: F.thHand === 'L' ? 'L' : 'R', thPasses: Math.max(1, Math.min(10, Math.round(+F.thPasses || 1))), thStarts: Math.max(1, Math.min(8, Math.round(+F.thStarts || 1))), thClear: Math.max(0, +F.thClear || 0), rlOp: F.rlOp === 'finish' ? 'finish' : F.rlOp === 'cut' ? 'cut' : 'rough', rlCutD: F.rlCutD === 'through' ? 'through' : 'joint', rlMart: F.rlMart === '' || F.rlMart == null ? 0.3 : Math.max(0, +F.rlMart || 0), rlStep: Math.max(2, Math.min(95, +F.rlStep || 40)), rlAng: +F.rlAng || 0, rlAllow: Math.max(0, +F.rlAllow || 0), rlCross: !!F.rlCross && !F.rlAlong, rlAlong: F.rlAlong === '1' || F.rlAlong === true ? '1' : '', rlUnder: !!F.rlUnder, rlUnderD: F.rlUnderD === '' || F.rlUnderD == null ? '' : Math.max(0, +F.rlUnderD || 0), rlBound: ['model', 'stock', 'sel'].includes(F.rlBound) ? F.rlBound : 'model', rlOff: +F.rlOff || 0, rlRStrat: F.rlRStrat === 'raster' ? 'raster' : 'z', rlFStrat: F.rlFStrat === 'offset' || F.rlFStrat === 'waterline' ? F.rlFStrat : 'raster', rlDir: F.rlDir === 'conv' ? 'conv' : F.rlDir === 'zz' && F.rlOp === 'finish' && F.rlFStrat === 'waterline' ? 'zz' : 'climb', rlOrder: F.rlOrder === 'level' ? 'level' : 'zone', rlFlat: F.rlFlat !== false, rlAround: !!F.rlAround, rlIdx: !!F.rlAround && !!F.rlIdx, rlIdxN: Math.max(1, Math.min(24, Math.round(+F.rlIdxN || 4))), rlIdxA: +F.rlIdxA || 0, rlIdxRest: F.rlIdxRest === true, rlSpiral: !!F.rlSpiral, rlPastEnd: F.rlPastEnd !== false, rlCore: F.rlCore === '' || F.rlCore == null ? '' : Math.max(0, +F.rlCore || 0), rlZMode: F.rlZMode === 'const' ? 'const' : 'adapt', rlZStep: +F.rlZStep > 0 ? Math.max(0.02, +F.rlZStep) : '', rlFrom: F.rlFrom === 'in' ? 'in' : 'out', rlEdge: F.rlEdge === 'center' || F.rlEdge === 'outside' ? F.rlEdge : 'inside', rlItems: Array.isArray(F.rlItems) ? F.rlItems.slice() : null, rlIgnore: Array.isArray(F.rlIgnore) && F.rlIgnore.length ? F.rlIgnore.slice() : null, rlAvoidM: Math.max(0, +F.rlAvoidM || 0), rlOver: Array.isArray(F.rlOver) && F.rlOver.length ? F.rlOver.slice() : null, zFin: !!F.zFin, zFinT: +F.zFinT > 0 ? +F.zFinT : 0.5, zFinF: +F.zFinF > 0 ? Math.min(400, +F.zFinF) : 100, chW: Math.max(0, +F.chW || 0), chClr: Math.max(0, +F.chClr || 0), chSide: F.chSide === 'in' ? 'in' : 'out', ...(F.type === 'flute' ? { flRamp: Math.max(0, Math.min(50, +F.flRamp || 0)), flShape: ['lin', 's'].includes(F.flShape) ? F.flShape : 'round', flEnds: ['start', 'end', 'none'].includes(F.flEnds) ? F.flEnds : 'both', flCurve: F.flCurve && Array.isArray(F.flCurve.f) && F.flCurve.f.length > 1 ? { id: F.flCurve.id, f: F.flCurve.f.slice() } : null } : {}) }; /* 1.615 : dernière passe en profondeur (oubliée en 1.612) et chanfrein ; 1.773 : réglages de la cannelure (oubliés depuis la 1.753) et sa courbe de profondeur */
  const autoFace = sh => sh.length && sh.every(x => faceOf(x) === 2) ? 2 : 1, relF = () => { const its = F.type === 'relief' ? S.relief.items.filter(i => i.visible && relGrid[i.id] && (!Array.isArray(p.rlItems) || p.rlItems.includes(i.id))) : rids.map(id => S.relief.items.find(x => x.id === id)).filter(Boolean); return its.length && its.every(i => relFace(i) === 2) ? 2 : 1; },
    faceFor = idl => F.face === 'auto' || !F.face ? (F.type === 'relief' || (!idl.length && rids.length) ? relF() : autoFace(idl.map(shapeById).filter(Boolean))) : +F.face;
  if (S.editTp) { const tp = S.tps.find(t => t.id === S.editTp); if (!tp) return;
    const nf = F.type === 'relief' ? faceFor([]) : faceFor(ids.length ? ids : tp.shapeIds), emp = v => v == null || v === '' || v === 0 || v === false || (Array.isArray(v) && !v.length), peq = Object.keys(p).every(k => JSON.stringify(tp.p[k]) === JSON.stringify(p[k]) || (emp(tp.p[k]) && emp(p[k]))), same = peq && tp.type === F.type && tp.toolId === F.toolId && (tp.face || 1) === nf && ((!ids.length && !rids.length) || (JSON.stringify(tp.shapeIds) === JSON.stringify(ids) && JSON.stringify(tp.relIds || []) === JSON.stringify(rids)));
    for (const k of ['ilId', 'ilRole', 'ilRel', 'ilD', 'ilE', 'ilJ', 'ilMx', 'ilFrames', 'ilStep', 'ilAllow', 'vChamfer', 'vOff']) if (tp.p && tp.p[k] !== undefined && tp.type === F.type) p[k] = tp.p[k]; // réglages posés par l'extension Incrustation : gardés quand on modifie le parcours (1.570 : aussi ceux de l'incrustation sur relief, sinon le mâle perdait le lien avec la femelle)
    const ilR = ilRoughPlan(tp, p);
    const typed = (F.name || '').trim(); if (typed && typed !== tp.name) tp.nameAuto = false;
    { const no = F.org && orgOf(S.stock, F.org) ? F.org : ''; if ((tp.org || '') !== no) { if (no) tp.org = no; else delete tp.org; gcDirty = true; if (same && !tp.stale) { if (typed && typed !== tp.name) tp.name = typed; commit(false); renderTpList(); toast(trf('Origine du parcours : {o} (rien n’est recalculé).', { o: orgName(S.stock, no) })); return; } } } /* origine de travail (issue 58) : pas de recalcul */
    if (same && !tp.stale) { if (typed && typed !== tp.name) { tp.name = typed; commit(false); gcDirty = true; renderTpList(); toast(tr('Parcours renommé (rien n’est recalculé).')); } else toast(tr('Rien n’a changé.')); return; }
    if (ilR) ilRoughApply(tp, ilR);
    tp.face = nf; tp.type = F.type; tp.toolId = F.toolId; tp.p = p; if (ids.length || rids.length) { tp.shapeIds = ids; tp.relIds = rids; }
    if (typed && tp.nameAuto === false) tp.name = typed; else if (tp.nameAuto) { tp.name = tpAutoName(tpFn(tp.type, p), tpnLayer(tp.shapeIds, tp.relIds), S.tools.find(t => t.id === tp.toolId), tp.face, tp); S.form.name = tp.name; }
    const fin = () => { vclrSync(tp); restLink(tp); commit(false); gcDirty = true; renderTpList(); draw(); toast(tp.stale ? tr('Calcul abandonné : les parcours concernés restent à mettre à jour.') : tp.err ? tp.err : 'Parcours mis à jour.'); };
    if (!WK.off) { tp.stale = true; renderTpList(); tpRunWorker(tp).then(fin); return; } /* en tâche de fond : la page reste utilisable, bouton « Abandonner » */
    computeTP(tp); tpRepApply(tp); fin(); return; }
  if (!ids.length && !rids.length && (F.type !== 'relief' || F.rlBound === 'sel')) { toast(F.type === 'relief' ? tr('Limite « Vecteurs sélectionnés » : sélectionnez d’abord les formes fermées dans la vue 2D.') : 'Sélectionnez d’abord les vecteurs à usiner dans la vue 2D.'); return; }
  const n = S.tps.filter(t => t.type === F.type).length + 1;
  const fc = faceFor(F.type === 'relief' ? [] : ids), tp = { id: uid(), name: F.name || tpAutoName(tpFn(F.type, p), tpnLayer(ids, rids), S.tools.find(t => t.id === F.toolId), fc), nameAuto: !F.name, type: F.type, toolId: F.toolId, shapeIds: ids, relIds: rids, p, visible: true, face: fc, ...(F.org && orgOf(S.stock, F.org) ? { org: F.org } : {}) };
  const fin = () => { if (!S.tps.includes(tp)) return; vclrSync(tp); restLink(tp); commit(false); gcDirty = true; renderTpList(); renderForm(); draw(); toast(tp.stale ? tr('Calcul abandonné : les parcours concernés restent à mettre à jour.') : tp.err ? tp.err : 'Parcours calculé' + (tp.stats && tp.stats.min ? ' · ' + fmtTime(tp.stats.min) : '') + '.'); };
  S.tps.push(tp); S.activeTp = tp.id; S.editTp = tp.id; S.form.name = tp.name;
  if (!WK.off) { tp.stale = true; renderTpList(); tpRunWorker(tp).then(fin); return; }
  computeTP(tp); tpRepApply(tp); fin();
}

// ---------- panneau Outils ----------
// avance par dent fz = avance / (vitesse × nombre de dents)
const toolFz = t => (+t.rpm > 0 && +t.flutes > 0) ? (+t.feed || 0) / (+t.rpm * +t.flutes) : 0;
function toolFzSync(t, keepInput) {
  const fz = toolFz(t), inp = $('#tFz'), h = $('#tFzHint'); if (!inp || !h) return; h.classList.remove('warn');
  if (!keepInput) inp.value = fz > 0 ? +fz.toFixed(4) : '';
  if (t.type === 'drill') { h.textContent = +t.rpm > 0 ? trf('Foret : avance par tour {f} mm (vitesse de descente ÷ vitesse de broche).', { f: uNum((+t.plunge || 0) / +t.rpm, 'len', 3) }) : ''; return; }
  if (!(fz > 0)) { h.textContent = tr('Renseignez la vitesse de broche et le nombre de dents pour obtenir l’avance par dent.'); return; }
  // repères : bois et plastiques selon le diamètre ; métaux selon la méthode du calculateur (fz = Ø / k, k selon le nombre de dents)
  const mat = typeof projMat === 'function' ? projMat() : 'softwood', metal = mat === 'alu' || mat === 'brass';
  let lo, hi, what;
  [lo, hi] = fzRange(mat, +t.dia || 0); what = tr({ brass: 'pour le laiton', alu: 'pour l’aluminium', acrylic: 'pour l’acrylique', pvc: 'pour le PVC', hdpe: 'pour le PEHD', mdf: 'pour le MDF', hardwood: 'pour le bois dur' }[mat] || 'pour le bois');
  const st = fz < lo ? tr('faible : la fraise risque de frotter et de chauffer (brûlures, usure)') : fz > hi ? tr('élevée : risque de casse ou de mauvais état de surface') : tr('dans la plage courante');
  const D = +t.dia || 0, pk = apK(mat, D), pdeep = (t.type === 'flat' || t.type === 'ball') && D > 0 && +t.pass > pk * D * 1.001;
  const mx = (S.machine && +S.machine.maxFeed) || 0; h.classList.toggle('warn', fz < lo || fz > hi || pdeep || (mx > 0 && +t.feed > mx)); const cap = mx > 0 && +t.feed > mx ? ' ' + trf('Attention : l’avance dépasse l’avance maximale de la machine ({m} mm/min) ; les parcours la plafonneront.', { m: mx }) : '';
  h.textContent = trf('{f} par dent — {s}. Repère pour une CNC de loisir {w} avec ce diamètre : {a} à {b} (machines rigides : 3 à 5 fois plus) ; suivez en priorité les données du fabricant de la fraise.', { f: uNum(fz, 'len', 3) + ' ' + uLbl(), s: st, w: what, a: uNum(lo, 'len', 3), b: uNum(hi, 'len', 3) + ' ' + uLbl() }) + cap + (pdeep ? ' ' + trf('Profondeur de passe forte : au-delà de {k} × Ø ({m}) pour ce matériau, la fraise peut casser ou la machine perdre des pas.', { k: String(+pk.toFixed(2)).replace('.', ','), m: uNum(pk * D, 'len', 2) + ' ' + uLbl() }) : '');
}
function toolCalcText(t) { if (t.type === 'drill') return 'Longueur de pointe ' + fr(t.dia / 2 / Math.tan((+t.angle || 118) * Math.PI / 360)) + ' mm'; return t.type === 'v' ? 'Prof. max ' + fr(t.dia / 2 / Math.tan(t.angle * Math.PI / 360)) + ' mm' : 'Pas latéral ' + fr(t.dia * Math.max(0.05, 1 - t.over / 100)) + ' mm'; }
function renderTools() { libRender(); }
let tT = 0;
function toolsChanged(soft) { if (!soft) renderTools(); renderForm(); clearTimeout(tT); tT = setTimeout(() => { commit(false); recomputeAll(); }, soft ? 350 : 0); }
$('#toolForm').addEventListener('input', () => illRefresh());

// ---------- bibliothèque d'outils : lecture des bibliothèques Aspire (.vtdb = SQLite) ----------
// Lecteur SQLite minimal, en lecture seule : tables à rowid, pages de débordement, encodage UTF-8.
function sqliteRead(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (String.fromCharCode(...u8.slice(0, 15)) !== 'SQLite format 3') throw new Error('Ce fichier n’est pas une base SQLite.');
  let ps = dv.getUint16(16); if (ps === 1) ps = 65536; const U = ps - u8[20], td = new TextDecoder('utf-8');
  const pg = n => (n - 1) * ps;
  const varint = o => { let v = 0; for (let i = 0; i < 8; i++) { const b = u8[o + i]; v = v * 128 + (b & 127); if (b < 128) return [v, o + i + 1]; } return [v * 256 + u8[o + 8], o + 9]; };
  const payload = (o, P) => { // contenu local + débordement
    const X = U - 35; if (P <= X) return u8.subarray(o, o + P);
    const M = Math.floor((U - 12) * 32 / 255) - 23, K = M + ((P - M) % (U - 4)), L = K <= X ? K : M, out = new Uint8Array(P); out.set(u8.subarray(o, o + L)); let got = L, nx = dv.getUint32(o + L);
    while (got < P && nx) { const b = pg(nx), n = Math.min(U - 4, P - got); out.set(u8.subarray(b + 4, b + 4 + n), got); got += n; nx = dv.getUint32(b); }
    return out;
  };
  const record = p => { const d = new DataView(p.buffer, p.byteOffset, p.byteLength); let [hs, o] = (() => { let v = 0, i = 0; for (; i < 9; i++) { const b = p[i]; v = v * 128 + (b & 127); if (b < 128) break; } return [v, i + 1]; })(); const types = []; while (o < hs) { let v = 0; for (let i = 0; i < 9; i++) { const b = p[o++]; v = v * 128 + (b & 127); if (b < 128) break; } types.push(v); }
    let q = hs; const vals = [];
    for (const t of types) {
      if (t === 0) vals.push(null); else if (t === 8) vals.push(0); else if (t === 9) vals.push(1);
      else if (t >= 1 && t <= 6) { const n = [0, 1, 2, 3, 4, 6, 8][t]; let v = 0; for (let i = 0; i < n; i++) v = v * 256 + p[q + i]; if (p[q] & 128) v -= Math.pow(2, 8 * n); vals.push(v); q += n; }
      else if (t === 7) { vals.push(d.getFloat64(q)); q += 8; }
      else if (t >= 12) { const n = (t - (t % 2 ? 13 : 12)) / 2; const s = p.subarray(q, q + n); vals.push(t % 2 ? td.decode(s) : s.slice()); q += n; }
    }
    return vals;
  };
  const scan = (root, cb) => { const st = [root], seen = new Set(); while (st.length) { const n = st.pop(); if (seen.has(n)) continue; seen.add(n); const b = pg(n) + (n === 1 ? 100 : 0), type = u8[b], nc = dv.getUint16(b + 3), hdr = type === 5 || type === 2 ? 12 : 8;
      for (let i = 0; i < nc; i++) { const co = pg(n) + dv.getUint16(b + hdr + i * 2);
        if (type === 13) { let [P, o] = varint(co); let r; [r, o] = varint(o); cb(r, record(payload(o, P))); }
        else if (type === 5) st.push(dv.getUint32(co)); }
      if (type === 5) st.push(dv.getUint32(b + 8)); } };
  const cols = sql => { const a = sql.indexOf('('), b = sql.lastIndexOf(')'); const body = sql.slice(a + 1, b), out = []; let dep = 0, cur = ''; for (const ch of body) { if (ch === '(') dep++; if (ch === ')') dep--; if (ch === ',' && !dep) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur);
    return out.map(x => x.trim()).filter(x => x && !/^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)\b/i.test(x)).map(x => x.match(/^["`\[]?([^"`\]\s]+)/)[1]); };
  const tables = {};
  scan(1, (r, v) => { if (v[0] === 'table' && v[3]) tables[v[1]] = { root: v[3], cols: cols(v[4] || '') }; });
  const rows = name => { const t = tables[name]; if (!t) return []; const out = []; scan(t.root, (r, v) => { const o = {}; t.cols.forEach((c, i) => o[c] = i < v.length ? v[i] : null); out.push(o); }); return out; };
  return { tables, rows };
}
const LIB_MATS = [['softwood', 'Bois tendre'], ['hardwood', 'Bois dur'], ['mdf', 'MDF'], ['acrylic', 'Acrylique'], ['pvc', 'PVC'], ['hdpe', 'PEHD'], ['alu', 'Aluminium'], ['brass', 'Laiton']];
const VT_MAT = { softwood: 'softwood', hardwood: 'hardwood', mdf: 'mdf', acrylic: 'acrylic', 'bois tendre': 'softwood', 'bois dur': 'hardwood', acrylique: 'acrylic', pvc: 'pvc', aluminium: 'alu', aluminum: 'alu', laiton: 'brass', brass: 'brass', pehd: 'hdpe', hdpe: 'hdpe', pe: 'hdpe', 'pe-hd': 'hdpe' };
const VT_TYPE = { 0: 'ball', 1: 'flat', 3: 'v', 4: 'engrave', 6: 'drill' }; // 8 : outil de forme, 9 : pointe diamant (non gérés)
const VT_RATE = { 0: 60, 1: 1, 2: 1000, 3: 1524, 4: 25.4, 5: 304.8 };
function inchFrac(inch) { for (const d of [1, 2, 4, 8, 16, 32, 64]) { const n = inch * d; if (Math.abs(n - Math.round(n)) < 1e-4) { const w = Math.floor(Math.round(n) / d), r = Math.round(n) - w * d; return (w ? w + (r ? ' ' : '') : '') + (r ? r + '/' + d : '') + '"'; } } return String(+inch.toFixed(4)) + '"'; }
// fraise conique à bout sphérique : demi-angle du cône tangent à la bille de rayon R et passant par le Ø D à la longueur L
function taperLen(D, R, h) { const a = h * Math.PI / 180, rj = R * Math.cos(a); return a > 0 && D / 2 > rj ? R * (1 - Math.sin(a)) + (D / 2 - rj) / Math.tan(a) : 0; } // longueur de la partie qui coupe d'une V à bout rond, d'après son demi-angle
function taperHalfAngle(D, R, L) { const a = D / 2, b = L - R; if (!(a > R) || !(b > 0)) return 0; const rho = Math.hypot(a, b); return (Math.acos(R / rho) - Math.atan2(b, a)) * 180 / Math.PI; }
function libToolName(t) {
  const D = t.units === 'in' ? inchFrac(t.dia / 25.4) : String(+t.dia.toFixed(3)).replace('.', ',') + ' mm', f2 = v => String(+(+v || 0).toFixed(2)).replace('.', ',');
  // noms des catalogues : Fraise V 90° Ø12 mm ; Javelot 30° × 0,2 mm – Ø3,175 mm (1 dent) ; Fraise V à bout rond R0,25 – L15 – Ø3,175 mm
  if (t.type === 'taper') return 'Fraise V à bout rond R' + f2(t.tipR) + ' – L' + f2(t.flen) + ' – Ø' + D; // comme les catalogues : rayon, longueur de coupe, diamètre de queue (l'angle s'en déduit)
  if (t.type === 'v') return 'Fraise V ' + (+(+t.angle).toFixed(1)) + '° Ø' + D;
  if (t.type === 'round') return 'Fraise quart de rond R' + f2(t.tipR) + ' – Ø' + D;
  if (t.type === 'form') return 'Fraise de forme – Ø' + D;
  if (t.type === 'engrave') return 'Javelot ' + (+(+t.angle || 0).toFixed(1)) + '° × ' + f2(t.flat) + ' mm – Ø' + D + ' (' + (t.flutes || 1) + ((t.flutes || 1) > 1 ? ' dents)' : ' dent)');
  return t.type === 'flat' ? 'Fraise droite (' + D + ')' : t.type === 'ball' ? 'Fraise hémisphérique (' + D + ')' : t.type === 'v' ? 'Fraise en V (' + (+t.angle.toFixed(1)) + '° - ' + D + ')'
    : t.type === 'engball' ? 'Gravure bout rond (' + (+(t.angle / 2).toFixed(1)) + '°, R ' + String(+(+t.tipR || 0).toFixed(2)).replace('.', ',') + ' mm - ' + D + ')'
    : t.type === 'engrave' ? 'Javelot (' + (+(+t.angle || 0).toFixed(1)) + '°, plat ' + String(+(t.flat || 0).toFixed(2)).replace('.', ',') + ' mm - ' + D + ')' : t.type === 'drill' ? 'Foret (' + (+t.angle.toFixed(0)) + '° - ' + D + ')' : t.type === 'thread' ? 'Fraise à fileter (' + (+(t.angle || 60).toFixed(0)) + '° - ' + D + ')' : D;
}
// avance par dent pour CNC de loisir (mm/dent) : [Ø, bas, conseillé, haut], interpolée selon le diamètre.
// Conseillé : tableau CncFraises « hobby, très prudent » (Ø ≥ 1 mm) recoupé avec Sorotec pour les petits diamètres ;
// bas et haut : bornes au-delà desquelles la fraise frotte (brûle, s'use) ou risque de casser.
const FZ_TAB = {
  softwood: [[0.5, .006, .010, .020], [1, .008, .015, .030], [2, .012, .025, .045], [3, .020, .035, .060], [4, .022, .050, .090], [6, .030, .080, .150], [8, .040, .100, .180]],
  hardwood: [[0.5, .005, .008, .017], [1, .007, .012, .026], [2, .010, .020, .038], [3, .017, .030, .051], [4, .019, .045, .077], [6, .022, .070, .128], [8, .030, .085, .153]],
  mdf: [[0.5, .006, .010, .025], [1, .008, .015, .050], [2, .012, .030, .080], [3, .020, .050, .120], [4, .030, .080, .180], [6, .040, .120, .300], [8, .050, .150, .400]],
  acrylic: [[0.5, .003, .005, .014], [1, .005, .010, .022], [2, .010, .018, .035], [3, .015, .025, .060], [4, .018, .045, .080], [6, .025, .070, .120], [8, .030, .085, .140]],
  pvc: [[0.5, .003, .006, .020], [1, .005, .012, .040], [2, .010, .022, .060], [3, .015, .030, .150], [4, .018, .055, .200], [6, .025, .085, .350], [8, .030, .100, .400]],
  hdpe: [[0.5, .006, .010, .025], [1, .010, .020, .040], [2, .020, .040, .070], [3, .030, .060, .120], [4, .040, .080, .160], [6, .060, .120, .250], [8, .080, .150, .300]],
  alu: [[0.5, .002, .003, .006], [1, .003, .005, .010], [2, .006, .008, .016], [3, .008, .012, .025], [4, .010, .015, .030], [6, .015, .020, .050], [8, .020, .030, .060]],
  brass: [[0.5, .002, .003, .006], [1, .003, .005, .010], [2, .006, .008, .016], [3, .010, .015, .030], [4, .012, .022, .040], [6, .020, .035, .060], [8, .025, .045, .070]],
};
const VC_TAB = { softwood: 500, hardwood: 450, mdf: 450, acrylic: 250, pvc: 300, hdpe: 300, alu: 125, brass: 200 }; // vitesse de coupe (m/min)
// profondeur de passe ap = k × Ø (CncFraises ; sous Ø 2, non donné par CncFraises, repris des réglages éprouvés) : matériaux tendres, durs (acrylique), aluminium et laiton ; bois dur entre les deux
const AP_K = { tendre: [[0, 0.4], [2, 0.5], [3, 0.8], [4, 1]], dur: [[0, 0.35], [2, 0.35], [3, 0.4], [4, 0.5], [5, 0.6]], alu: [[0, 0.1], [2, 0.1], [3, 0.2], [4, 0.25], [5, 0.35]] };
function apK(mat, D) { const st = rows => { let r = rows[0][1]; for (const x of rows) if (D >= x[0]) r = x[1]; return r; }; return (mat === 'alu' || mat === 'brass') ? st(AP_K.alu) : mat === 'acrylic' ? st(AP_K.dur) : mat === 'hardwood' ? 0.7 * st(AP_K.tendre) : st(AP_K.tendre); }
function fzRow(mat, D) { const rows = FZ_TAB[mat] || FZ_TAB.softwood; if (D <= rows[0][0]) return rows[0].slice(1); for (let i = 1; i < rows.length; i++) if (D <= rows[i][0]) { const a = rows[i - 1], b = rows[i], u = (D - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(k => a[k] + (b[k] - a[k]) * u); } return rows[rows.length - 1].slice(1); }
function fzRange(mat, D) { const r = fzRow(mat, D); return [r[0], r[2]]; }
// conseils par matériau (tableau CncFraises et règles d'usage)
const MAT_TIPS = {
  softwood: 'Bois tendre : visez des copeaux, pas de la poussière. Bois brûlé : rotation trop haute ou avance trop faible.',
  hardwood: 'Bois dur : passes moins profondes que dans le bois tendre (environ 0,5 × Ø). Des brûlures viennent d’une avance trop faible ou d’une fraise émoussée.',
  mdf: 'MDF : il accepte une forte avance par dent mais use vite les fraises. Poussière très fine : aspiration et masque indispensables.',
  acrylic: 'Acrylique : fraise 1 dent conseillée. Si la matière fond et colle à la fraise, augmentez l’avance ou baissez la rotation ; un souffle d’air aide à évacuer les copeaux.',
  pvc: 'PVC : fraise 1 dent conseillée. Le PVC expansé (Forex) accepte une avance par dent bien plus forte que le PVC rigide. Ne le laissez pas chauffer : ses fumées sont toxiques.',
  hdpe: 'PEHD : il fond facilement. Fraise 1 dent bien affûtée, avance élevée, sans s’attarder sur place. Il est souple : bridez-le bien et évacuez les longs copeaux.',
  alu: 'Aluminium : fraise 1 dent ou spéciale alu, lubrification indispensable (alcool, huile de coupe ou micro-pulvérisation), passes faibles (0,1 à 0,35 × Ø).',
  brass: 'Laiton : fraise 1 dent ou spéciale alu, passes faibles, lubrification conseillée. Les copeaux sont coupants : lunettes indispensables.',
};
// familles de fraises : conseils et matériaux déconseillés (tableau CncFraises)
const FAM_TIPS = { jav1: 'Pointe javelot 1 dent : conseillée pour les plastiques, le stratifié, le laiton et l’aluminium.', jav2: 'Pointe javelot 2 dents : bois, MDF et plastiques ; pour l’aluminium, prenez une 1 dent.', carv: 'Fraise carving : bois, MDF et plastiques ; déconseillée pour les métaux et le stratifié.' };
const libFam = t => t.fam === 'jav' ? ((+t.flutes || 2) > 1 ? 'jav2' : 'jav1') : t.fam === 'carv' ? 'carv' : '';
const libAvoid = (t, mat) => { const f = libFam(t); return f === 'jav2' ? mat === 'alu' : f === 'carv' ? (mat === 'alu' || mat === 'brass') : false; };
// estimations pour les matériaux absents (machine de loisir, broche 8 000 à 18 000 tr/min, avance plafonnée à 2 000 mm/min) :
// fraises droites et hémisphériques d'après les tableaux ci-dessus ; passe = k × Ø × 0,6 (× 0,4 pour les métaux) car la fraise travaille souvent sur toute sa largeur, 3 mm au plus
function libEstimate(t, mat, base) {
  const r2 = (v, n = 2) => +v.toFixed(n), D = t.dia, z = Math.max(1, t.flutes || 2), rpmOf = (vc, lo = 8000, hi = 18000) => Math.round(Math.min(hi, Math.max(lo, vc * 1000 / (Math.PI * D))) / 100) * 100;
  if (mat === 'pvc') return base.acrylic ? { ...base.acrylic, est: 1 } : null;
  const mill = t.type === 'flat' || t.type === 'ball', metal = mat === 'alu' || mat === 'brass';
  if (mat === 'hdpe' && !mill) { const b = base.pvc || base.acrylic; return b ? { ...b, est: 1 } : null; }
  if (mill && FZ_TAB[mat]) {
    const fz = fzRow(mat, D)[1]; let rpm = rpmOf(VC_TAB[mat]); if (fz * z * rpm > 2000) rpm = Math.max(metal ? 8000 : 10000, Math.round(2000 / (fz * z) / 100) * 100);
    const feed = Math.round(Math.min(2000, fz * z * rpm) / 10) * 10;
    return { rpm, feed, plunge: Math.round(Math.min(metal ? 300 : 1000, feed / 3) / 10) * 10, pass: r2(Math.min(3, Math.max(0.02, apK(mat, D) * D * (metal ? 0.4 : 0.6))) * (t.type === 'ball' ? 0.8 : 1)), step: r2(D * (metal ? 0.3 : 0.4)), est: 1 };
  }
  if (!metal) return null;
  const brass = mat === 'brass', bf = brass ? 0.8 : 1;
  if (t.type === 'drill') { const rpm = rpmOf(brass ? 50 : 80), plunge = Math.round(0.01 * D * bf * rpm / 10) * 10; return { rpm, feed: plunge, plunge, pass: r2(D), step: 0, est: 1 }; }
  if (t.type === 'v' || t.type === 'engrave' || t.type === 'engball') { const rpm = 18000, feed = Math.round(Math.min(600, 0.01 * bf * z * rpm) / 10) * 10; return { rpm, feed, plunge: Math.round(feed / 3 / 10) * 10, pass: t.type === 'engrave' && +t.flat > 0 ? r2(Math.min(0.15, Math.max(0.05, t.flat * 0.5))) : 0.15, step: base.softwood ? base.softwood.step : r2(D * 0.1), est: 1 }; }
  return null;
}
// fraises ajoutées en 1.296 : pointes javelots carbure (queue 3,175 mm) et fraises carving en V carbure (queue 6 mm)
function libStdNew(vg) {
  const out = [], rd = v => Math.round(v / 10) * 10;
  for (const [a, f, z] of [[15, .1, 2], [15, .2, 2], [20, .2, 2], [22, .1, 2], [30, .1, 1], [30, .2, 2], [45, .1, 1], [45, .2, 2], [60, .1, 1], [60, .2, 2], [90, .1, 1], [90, .2, 2]]) {
    const fk = f < 0.15 ? 0.6 : 0.8, p = f < 0.15 ? 0.3 : 0.4, c = (feed, pass) => ({ rpm: 18000, feed: rd(feed * fk), plunge: rd(feed * fk / 3), pass: +pass.toFixed(2), step: +(f * 0.4).toFixed(3) });
    out.push({ id: 'std-jav-' + a + '-' + String(f).replace('.', '_') + '-' + z, group: 'grp-javelot', order: out.length, fam: 'jav', type: 'engrave', units: 'mm', dia: 3.175, angle: a, flat: f, flutes: z, notes: '', num: null,

      cut: { softwood: c(1000, p), hardwood: c(720, p * 0.8), mdf: c(900, p), acrylic: c(z > 1 ? 600 : 700, p * 0.6), pvc: c(z > 1 ? 600 : 700, p * 0.6), hdpe: c(800, p * 0.8) } });
  }
  const V = (rpm, feed, pass) => ({ rpm, feed, plunge: rd(feed / 3.5), pass, step: 0.25 });
  for (const [a, d] of [[45, 10], [60, 32], [90, 32], [120, 32], [150, 32]]) {
    const big = d > 20, t = { id: 'std-carv-' + a + '-' + d, group: vg, order: 20 + out.length, fam: 'carv', type: 'v', units: 'mm', dia: d, angle: a, flat: 0, flutes: 2, notes: '', num: null,
      cut: big ? { softwood: V(12000, 1300, 3), hardwood: V(12000, 950, 2.5), mdf: V(14000, 1600, 3), acrylic: V(12000, 1100, 2), pvc: V(12000, 1100, 2), hdpe: V(12000, 1200, 2.5) }
        : { softwood: V(16000, 900, 1.5), hardwood: V(16000, 650, 1.2), mdf: V(18000, 1000, 2), acrylic: V(16000, 700, 1), pvc: V(16000, 700, 1), hdpe: V(16000, 800, 1.2) } };
    t.name = libToolName(t); out.push(t);
  }
  for (const t of out) if (!t.name) t.name = libToolName(t);
  return out;
}
// bibliothèque v5 : PEHD, javelots et carving (sans doublon d'une fraise de même géométrie), estimations recalculées
function libUpgrade(o) {
  if ((+o.v || 0) >= 5) return libUpgrade6(o);
  o.materials = o.materials.filter(m => m.id !== 'hdpe'); const ip = o.materials.findIndex(m => m.id === 'pvc'); o.materials.splice(ip < 0 ? o.materials.length : ip + 1, 0, { id: 'hdpe', name: 'PEHD' });
  const met = (o.groups.find(g => !g.parent && /m[ée]tri/i.test(g.name)) || {}).id || null, vg = (o.groups.find(g => g.parent === met && /en V/i.test(g.name)) || {}).id || 'grp-javelot';
  if (!o.groups.some(g => g.id === 'grp-javelot')) o.groups.push({ id: 'grp-javelot', name: 'Javelots (carbure)', parent: met, order: 5 });
  const same = (a, b) => a.type === b.type && Math.abs(a.dia - b.dia) < 0.01 && Math.abs((a.angle || 0) - (b.angle || 0)) < 0.5 && (a.type !== 'engrave' || (Math.abs((a.flat || 0) - (b.flat || 0)) < 0.01 && (a.flutes || 2) === (b.flutes || 2)));
  for (const t of libStdNew(vg)) { const x = o.tools.find(x => x.id === t.id || same(x, t)); if (!x) o.tools.push(t); else if (!x.fam && t.fam === 'carv') x.fam = 'carv'; }
  for (const t of o.tools) for (const m in (t.cut || {})) if (t.cut[m] && t.cut[m].est) { const es = libEstimate(t, m, t.cut); if (es) t.cut[m] = es; }
  o.v = 5; return libUpgrade6(o);
}
// bibliothèque v6 : les deux fraises de gravure d'Aspire (et leurs équivalents en pouces) laissent la place aux javelots et aux fraises en V de 30°
const LIB_ENGR_OLD = ['c702876f-6690-4252-a694-c11d46f6ef67', '4c065674-20ee-4214-898c-58b93792b97f', '8c64bdc7-a4ac-4111-9911-d690a409e8c9', '44230771-834e-47a8-b2f2-d1c8de39d683'];
// bibliothèque v7 : rangement par famille (Fraises en V, Fraises javelot, Fraises V à bout rond) dans chaque dossier métrique / impérial,
// dossiers « Gravure » et « Javelots (carbure) » supprimés une fois vides, noms des catalogues pour les fraises nommées automatiquement
function libUpgrade7(o) {
  if ((+o.v || 0) >= 7) return libUpgrade8(o);
  const roots = { mm: (o.groups.find(g => !g.parent && /m[ée]tri/i.test(g.name)) || {}).id, in: (o.groups.find(g => !g.parent && /imp[ée]ri|pouce/i.test(g.name)) || {}).id };
  const fam = { v: ['Fraises en V', 2, /^fraises en v$/i], engrave: ['Fraises javelot', 3, /^fraises javelot$/i], taper: ['Fraises V à bout rond', 4, /^fraises v à bout rond$/i] };
  const grp = (root, k) => { const [nm, ord, re] = fam[k]; let g = o.groups.find(x => x.parent === root && re.test(x.name)); if (!g) { g = { id: 'grp-' + k + '-' + root, name: nm, parent: root, order: ord }; o.groups.push(g); } return g.id; };
  const old = new Set(o.groups.filter(g => /^(gravure|javelots \(carbure\)|fraises en v|outils de forme)$/i.test(g.name) || g.id === 'grp-javelot').map(g => g.id));
  for (const t of o.tools) { if (!fam[t.type]) continue; const root = roots[t.units === 'in' ? 'in' : 'mm']; if (!root || !(old.has(t.group) || !t.group)) continue; t.group = grp(root, t.type); }
  if (roots.mm) for (const k of ['v', 'engrave', 'taper']) grp(roots.mm, k); // les trois dossiers existent toujours en métrique
  o.groups = o.groups.filter(g => !(/^(gravure|javelots \(carbure\))$/i.test(g.name) && !o.tools.some(t => t.group === g.id) && !o.groups.some(x => x.parent === g.id)));
  for (const t of o.tools) if (fam[t.type] && /^(Fraise en V \(|Fraise V \d|Gravure \(|Gravure bout rond|Javelot |Fraise conique à bout)/.test(t.name || '')) t.name = libToolName(t);
  o.v = 7; return libUpgrade8(o);
}
// bibliothèque v8 : fraises V à bout rond du catalogue (R, longueur de coupe L, Ø de queue) ; réglages d'après le tableau du fabricant
// (diamètre de coupe = 2 R, bas de la plage, broche limitée à 18 000 tr/min), bois dur et plastiques 20 % plus bas, laiton comme l'alu moins 20 %
const VBR_CAT = [[0.25, 15, 3.175], [0.5, 15, 3.175], [0.75, 15, 3.175], [1, 15, 3.175], [0.25, 15, 4], [0.5, 15, 4], [0.75, 15, 4], [1, 15, 4], [0.25, 20.5, 4], [0.5, 20.5, 4], [0.75, 20.5, 4], [1, 20.5, 4],
  [0.25, 20, 6], [0.5, 20, 6], [0.75, 20, 6], [1, 20, 6], [1.5, 20, 6], [2, 20, 6], [0.25, 30.5, 6], [0.5, 30.5, 6], [0.75, 30.5, 6], [1, 30.5, 6], [1.5, 30.5, 6], [2, 30.5, 6], [0.5, 47, 8], [0.75, 47, 8], [1, 47, 8], [1.5, 47, 8], [2, 47, 8]];
// tableau « Recommend Cutting Parameters » : [Ø de coupe, tr/min bois (bas), avance bois (bas), avance alu/cuivre (bas)]
const VBR_CUT = [[0.5, 16000, 600, 500], [1, 14000, 800, 600], [1.5, 14000, 1000, 800], [2, 14000, 1100, 800], [2.5, 14000, 1200, 800], [3.1, 14000, 1400, 900], [4, 14000, 2000, 1200]];
function vbrCut(R) { const d = 2 * R; let r = VBR_CUT[0]; for (const x of VBR_CUT) if (d >= x[0] - 1e-9) r = x; const rpm = Math.min(18000, r[1]), w = r[2], al = r[3], pw = +Math.min(2, 2 * R).toFixed(2), pa = +Math.min(1, R).toFixed(2), st = +(2 * R * 0.15).toFixed(3), C = (feed, pass) => ({ rpm, feed, plunge: Math.round(feed / 3 / 10) * 10, pass, step: st });
  return { softwood: C(w, pw), mdf: C(w, pw), hardwood: C(Math.round(w * 0.8 / 10) * 10, +(pw * 0.8).toFixed(2)), acrylic: C(Math.round(w * 0.8 / 10) * 10, +(pw * 0.6).toFixed(2)), pvc: C(Math.round(w * 0.8 / 10) * 10, +(pw * 0.6).toFixed(2)), hdpe: C(Math.round(w * 0.9 / 10) * 10, +(pw * 0.8).toFixed(2)), alu: C(al, pa), brass: C(Math.round(al * 0.8 / 10) * 10, pa) }; }
// bibliothèque v9 : petits forets (0,4 / 0,8 / 0,9 mm) et leurs équivalents en pouces (1/64", 1/32", n° 65 = 0,035")
function libUpgrade9(o) {
  if ((+o.v || 0) >= 9) return libUpgrade10(o);
  const root = u => (o.groups.find(g => !g.parent && (u === 'in' ? /imp[ée]ri|pouce/i : /m[ée]tri/i).test(g.name)) || {}).id || null;
  const grp = u => { const r = root(u); let g = o.groups.find(x => x.parent === r && /^forets$/i.test(x.name)); if (!g) { g = { id: 'grp-drill-' + u, name: 'Forets', parent: r, order: 9 }; o.groups.push(g); } return g.id; };
  const L = [['mm', 0.4], ['mm', 0.8], ['mm', 0.9], ['in', 0.396875, '1/64"'], ['in', 0.79375, '1/32"'], ['in', 0.889, 'n° 65 – 0,035"']];
  L.forEach(([u, d, nm], i) => { const t = { id: 'std-drill-' + u + '-' + String(+d.toFixed(4)).replace('.', '_'), group: grp(u), order: -10 + i, type: 'drill', units: u, dia: d, angle: 118, flat: 0, flutes: 2, notes: '', num: null, cut: {} };
    const ref = o.tools.filter(x => x.type === 'drill' && x.cut && Object.keys(x.cut).length && x.dia >= 0.9).sort((a, b) => a.dia - b.dia)[0]; // réglages du plus petit foret existant, avance et débourrage proportionnels au diamètre
    if (ref) { const k = d / ref.dia; for (const [m, c] of Object.entries(ref.cut)) if (c) t.cut[m] = { rpm: c.rpm, feed: Math.max(30, Math.round(c.feed * k)), plunge: Math.max(30, Math.round((c.plunge || c.feed) * k)), pass: +Math.max(0.5, (+c.pass || 1) * k).toFixed(2), step: 0, est: 1 }; }
    t.name = nm ? 'Foret (118° - ' + nm + ')' : libToolName(t);
    if (!o.tools.some(x => x.id === t.id || (x.type === 'drill' && x.units === u && Math.abs(x.dia - d) < 0.005))) o.tools.push(t); });
  o.v = 9; return libUpgrade10(o);
}
// bibliothèque v10 (1.778) : fraise droite Ø25,4 mm, 10 mm de coupe (surfaçage du martyr, grands évidements), réglages estimés par matière
function libUpgrade10(o) {
  if ((+o.v || 0) >= 10) return o;
  const ref = o.tools.find(t => t.type === 'flat' && t.units === 'mm' && t.group) || o.tools.find(t => t.type === 'flat'), root = (o.groups.find(g => !g.parent && /m[ée]tri/i.test(g.name)) || {}).id || null;
  const t = { id: 'std-flat-mm-25_4-l10', group: ref ? ref.group : root, order: 90, type: 'flat', units: 'mm', dia: 25.4, flen: 10, angle: 90, flat: 0, flutes: 2, notes: '', num: null, cut: {} };
  for (const [m] of LIB_MATS) { const e = libEstimate(t, m, t.cut); if (e) t.cut[m] = e; }
  t.name = libToolName(t) + ' – L10';
  if (!o.tools.some(x => x.id === t.id || (x.type === 'flat' && Math.abs(x.dia - 25.4) < 0.01 && Math.abs((+x.flen || 0) - 10) < 0.05))) o.tools.push(t);
  o.v = 10; return o;
}
function libUpgrade8(o) {
  if ((+o.v || 0) >= 8) return libUpgrade9(o);
  const root = (o.groups.find(g => !g.parent && /m[ée]tri/i.test(g.name)) || {}).id || null;
  let gid = (o.groups.find(g => g.parent === root && /^fraises v à bout rond$/i.test(g.name)) || {}).id; if (!gid) { gid = 'grp-taper-' + root; o.groups.push({ id: gid, name: 'Fraises V à bout rond', parent: root, order: 4 }); }
  o.tools = o.tools.filter(t => !(/^std-vbr-/.test(t.id) && !Object.values(t.cut || {}).some(c => c && c.user))); // les trois fraises provisoires de la 1.308
  VBR_CAT.forEach(([R, L, D], i) => { const t = { id: 'std-vbr-' + [R, L, D].map(v => String(v).replace('.', '_')).join('-'), group: gid, order: i, type: 'taper', units: 'mm', dia: D, tipR: R, flen: L, flat: 0, flutes: 2, notes: '', num: null, cut: vbrCut(R) };
    t.angle = +(2 * taperHalfAngle(D, R, L)).toFixed(3); t.name = libToolName(t);
    if (!o.tools.some(x => x.id === t.id || (x.type === 'taper' && Math.abs(x.dia - D) < 0.01 && Math.abs((+x.tipR || 0) - R) < 0.01 && Math.abs((+x.flen || 0) - L) < 0.05))) o.tools.push(t); });
  for (const t of o.tools) if (t.type === 'taper' && /^Fraise (V à bout rond \d|conique à bout)/.test(t.name || '')) t.name = libToolName(t);
  o.v = 8; return libUpgrade9(o);
}
function libUpgrade6(o) {
  if ((+o.v || 0) >= 6) return libUpgrade7(o);
  o.tools = o.tools.filter(t => !(LIB_ENGR_OLD.includes(t.id) && !Object.values(t.cut || {}).some(c => c && c.user)));
  o.groups = o.groups.filter(g => !(/^gravure$/i.test(g.name) && !o.tools.some(t => t.group === g.id) && !o.groups.some(x => x.parent === g.id)));
  const met = (o.groups.find(g => !g.parent && /m[ée]tri/i.test(g.name)) || {}).id || null, vg = (o.groups.find(g => g.parent === met && /en V/i.test(g.name)) || {}).id || met;
  const V = (feed, pass) => ({ rpm: 18000, feed, plunge: Math.round(feed / 3 / 10) * 10, pass, step: 0.2 });
  for (const d of [3.175, 6]) { const k = d > 4 ? 1.2 : 1, t = { id: 'std-v30-' + String(d).replace('.', '_'), group: vg, order: 1, type: 'v', units: 'mm', dia: d, angle: 30, flat: 0, flutes: 2, notes: '', num: null,
    cut: { softwood: V(Math.round(900 * k), d > 4 ? 1.5 : 1), hardwood: V(Math.round(650 * k), d > 4 ? 1.2 : 0.8), mdf: V(Math.round(900 * k), d > 4 ? 1.5 : 1), acrylic: V(Math.round(600 * k), d > 4 ? 1 : 0.6), pvc: V(Math.round(600 * k), d > 4 ? 1 : 0.6), hdpe: V(Math.round(700 * k), d > 4 ? 1.2 : 0.8) } };
    t.name = libToolName(t); if (!o.tools.some(x => x.id === t.id || (x.type === 'v' && Math.abs(x.dia - d) < 0.01 && Math.abs((x.angle || 0) - 30) < 0.5))) o.tools.push(t); }
  o.v = 6; return libUpgrade7(o);
}
// conversion d'une base Aspire en bibliothèque COPO ; machineName : réglages de la machine à reprendre (sinon la première qui a des données)
function vtdbToLib(db, machineName) {
  const mats = db.rows('material'), macs = db.rows('machine'), tree = db.rows('tool_tree_entry'), geo = db.rows('tool_geometry'), cut = db.rows('tool_cutting_data'), ent = db.rows('tool_entity');
  const cutBy = new Map(cut.map(c => [c.id, c])), geoBy = new Map(geo.map(g => [g.id, g])), matKey = new Map(mats.map(m => [m.id, VT_MAT[String(m.name).toLowerCase()] || ('m_' + String(m.name).toLowerCase().replace(/[^a-z0-9]+/g, '_'))])), extraMats = mats.filter(m => !VT_MAT[String(m.name).toLowerCase()]).map(m => [matKey.get(m.id), m.name]);
  const withData = new Set(ent.filter(e => e.material_id).map(e => e.machine_id)); let mac = macs.find(m => m.name === machineName && withData.has(m.id)) || macs.find(m => withData.has(m.id)) || macs[0];
  const lib = { v: 3, source: 'Aspire' + (mac ? ' · ' + mac.name : ''), materials: LIB_MATS.concat(extraMats).map(([id, name]) => ({ id, name })), groups: [], tools: [] };
  const GN = { 'imperial tools': 'Outils impériaux (pouces)', 'metric tools': 'Outils métriques (mm)', 'end mills': 'Fraises droites', 'ball nose': 'Fraises hémisphériques', 'v-bits': 'Fraises en V', 'form tools': 'Outils de forme', engraving: 'Gravure', specialist: 'Spécialisés', drills: 'Forets' };
  const skipped = [];
  for (const e of tree) {
    if (!e.tool_geometry_id) { lib.groups.push({ id: e.id, name: GN[String(e.name || '').toLowerCase()] || e.name || 'Dossier', parent: e.parent_group_id || null, order: e.sibling_order || 0 }); continue; }
    const g = geoBy.get(e.tool_geometry_id); if (!g) continue; let type = VT_TYPE[g.tool_type]; if (+g.tip_radius > 0 && +g.included_angle > 0 && (!type || type === 'v' || type === 'engrave')) type = 'taper'; else if (type === 'v' && +g.flat_diameter > 0) type = 'engrave'; if (!type) { skipped.push(g.name_format); continue; }
    const k = g.units === 1 ? 25.4 : 1, t = { id: g.id, group: e.parent_group_id || null, order: e.sibling_order || 0, type, units: g.units === 1 ? 'in' : 'mm', dia: +(g.diameter * k).toFixed(4), angle: g.included_angle || (type === 'drill' ? 118 : type === 'v' ? 90 : 0), flat: g.flat_diameter ? +(g.flat_diameter * k).toFixed(3) : 0, flutes: g.num_flutes || (type === 'engrave' ? 1 : 2), notes: g.notes || '', num: null, cut: {} };
    if (type === 'taper') { const a = t.angle / 2 * Math.PI / 180, R = +(g.tip_radius * k).toFixed(4); t.tipR = R; t.flat = 0; t.flen = +(R * (1 - Math.sin(a)) + (t.dia / 2 - R * Math.cos(a)) / Math.tan(a)).toFixed(2); }
    for (const en of ent.filter(x => x.tool_geometry_id === g.id && (!mac || x.machine_id === mac.id))) {
      const c = cutBy.get(en.tool_cutting_data_id); if (!c) continue;
      if (!en.material_id) { if (c.tool_number) t.num = c.tool_number; continue; }
      const rk = VT_RATE[c.rate_units] || 1, lk = c.length_units === 1 ? 25.4 : 1, m = matKey.get(en.material_id);
      t.cut[m] = { rpm: c.spindle_speed || 0, feed: Math.round((c.feed_rate || c.plunge_rate || 0) * rk), plunge: Math.round((c.plunge_rate || 0) * rk), pass: +((c.stepdown || 0) * lk).toFixed(3), step: +((c.stepover || 0) * lk).toFixed(3) };
      if (c.notes) t.cut[m].notes = c.notes;
    }
    for (const [mid] of LIB_MATS) if (!t.cut[mid]) { const es = libEstimate(t, mid, t.cut); if (es) t.cut[mid] = es; }
    t.name = /\{/.test(g.name_format) ? libToolName(t) : g.name_format; lib.tools.push(t);
  }
  // dossiers vides (outils non gérés) retirés
  for (let ch = true; ch;) { ch = false; lib.groups = lib.groups.filter(g => { const keep = lib.tools.some(t => t.group === g.id) || lib.groups.some(x => x.parent === g.id); if (!keep) ch = true; return keep; }); }
  return { lib, skipped };
}
const DEFAULT_LIB = () => libUpgrade(JSON.parse(DEFAULT_LIB_JSON));
let LIBDEF = null; const libDefTool = id => (LIBDEF || (LIBDEF = DEFAULT_LIB())).tools.find(t => t.id === id);
/* DEFAULT_LIB_JSON : dans data/outils-defaut.js (1.739) */
let LIB = (() => { try { const o = JSON.parse(LS.get('copo.toollib') || 'null'); if (o && o.tools && o.groups) { if ((+o.v || 0) < 4) { const D = DEFAULT_LIB(), ids = new Set(o.tools.map(t => t.id)), gids = new Set(o.groups.map(g => g.id)); for (const t of D.tools) if (/^std-/.test(t.id) && !ids.has(t.id) && gids.has(t.group)) o.tools.push(t); o.v = 4; try { LS.set('copo.toollib', JSON.stringify(o)); } catch { } } return o; } } catch { } return DEFAULT_LIB(); })(); // v4 : fraises et forets standard ajoutés aux bibliothèques existantes
for (const [id, name] of LIB_MATS) if (!LIB.materials.some(m => m.id === id)) LIB.materials.push({ id, name });
if ((LIB.v || 1) < 3) { for (const t of LIB.tools) for (const m of ['softwood', 'hardwood', 'mdf', 'acrylic', 'alu', 'brass', 'pvc']) if (!t.cut[m] || t.cut[m].est) { const es = libEstimate(t, m, t.cut); if (es) t.cut[m] = es; } LIB.v = 3; try { LS.set('copo.toollib', JSON.stringify(LIB)); } catch { } }
if ((+LIB.v || 0) < 10) { libUpgrade(LIB); try { LS.set('copo.toollib', JSON.stringify(LIB)); } catch { } } // v5 : PEHD, javelots, carving en V
let libSel = null, libPick = null, libOpenG = new Set((() => { try { return JSON.parse(LS.get('copo.libOpen') || '[]'); } catch { return []; } })()), libResetArm = 0, libPendingDb = null;
if (!LIB.thr) {
  const par = (LIB.groups.find(g => !g.parent && /m[ée]tri/i.test(g.name)) || {}).id || null, gid = 'grp-thread';
  if (!LIB.groups.some(g => g.id === gid)) LIB.groups.push({ id: gid, name: 'Fraises à fileter', parent: par, order: 7 });
  const num = Math.max(0, ...LIB.tools.map(t => +t.num || 0));
  const cut = (w, a) => ({ softwood: { rpm: 16000, feed: w, plunge: 300, pass: 20, step: 0, est: 1 }, mdf: { rpm: 16000, feed: w, plunge: 300, pass: 20, step: 0, est: 1 }, hardwood: { rpm: 16000, feed: Math.round(w * 0.75), plunge: 250, pass: 20, step: 0, est: 1 }, acrylic: { rpm: 12000, feed: Math.round(w * 0.6), plunge: 200, pass: 20, step: 0, est: 1 }, pvc: { rpm: 12000, feed: Math.round(w * 0.6), plunge: 200, pass: 20, step: 0, est: 1 }, alu: { rpm: 12000, feed: a, plunge: 150, pass: 20, step: 0, est: 1 }, brass: { rpm: 10000, feed: Math.round(a * 0.8), plunge: 120, pass: 20, step: 0, est: 1 } });
  LIB.tools.push({ id: 'thr-4', group: gid, order: 0, type: 'thread', units: 'mm', dia: 4, angle: 60, flat: 0, flen: 12, flutes: 3, num: num + 1, notes: 'Monodent, carbure : du M5 au M12 environ.', name: 'Fraise à fileter (60° - 4 mm)', cut: cut(700, 250) });
  LIB.tools.push({ id: 'thr-8', group: gid, order: 1, type: 'thread', units: 'mm', dia: 8, angle: 60, flat: 0, flen: 20, flutes: 3, num: num + 2, notes: 'Monodent, carbure : à partir du M10.', name: 'Fraise à fileter (60° - 8 mm)', cut: cut(900, 350) });
  LIB.thr = 1; try { LS.set('copo.toollib', JSON.stringify(LIB)); } catch { }
}
// fraise ajoutée par erreur en 1.81 (dimensions déduites d'un angle) : retirée de la bibliothèque
if (!LIB.engbDel) { LIB.tools = LIB.tools.filter(t => t.id !== 'engb-10-025'); LIB.engb = 1; LIB.engbDel = 1; try { LS.set('copo.toollib', JSON.stringify(LIB)); } catch { } }
// une « gravure à bout rond » est une fraise conique à bout sphérique : conversion en D, R, L (L = hauteur où le cône atteint D)
{ let ch = false; for (const t of LIB.tools) if (t.type === 'engball') { const b = (+t.angle || 20) / 2 * Math.PI / 180, R = +t.tipR || 0.25, rt = R * Math.cos(b), L = R * (1 - Math.sin(b)) + (t.dia / 2 - rt) / Math.tan(b); t.type = 'taper'; t.flen = +L.toFixed(2); t.angle = +(2 * taperHalfAngle(t.dia, R, t.flen)).toFixed(3); t.name = libToolName(t); ch = true; } if (ch) try { LS.set('copo.toollib', JSON.stringify(LIB)); } catch { } }
{ let ch = false; const D0 = t => t.units === 'in' ? inchFrac(t.dia / 25.4) : String(+t.dia.toFixed(2)).replace('.', ',') + ' mm';
  for (const t of LIB.tools) {
    if (t.type === 'v' && +t.flat > 0) { t.type = 'engrave'; ch = true; }
    if (t.type === 'v' && +t.tipR > 0) { const a = (+t.angle || 20) / 2 * Math.PI / 180, R = +t.tipR; t.type = 'taper'; t.flen = +(R * (1 - Math.sin(a)) + (t.dia / 2 - R * Math.cos(a)) / Math.tan(a)).toFixed(2); t.name = libToolName(t); ch = true; }
    if (t.type === 'engrave' && t.name === 'Gravure (' + (+(t.angle / 2).toFixed(1)) + '°, pointe ' + String(+(t.flat || 0).toFixed(2)).replace('.', ',') + ' mm - ' + D0(t) + ')') { t.name = libToolName(t); ch = true; }
    if (t.type === 'taper' && /^Fraise conique à bout sphérique \(/.test(t.name)) { t.name = t.name.replace('bout sphérique', 'bout rond'); ch = true; } }
  if (ch) try { LS.set('copo.toollib', JSON.stringify(LIB)); } catch { } }
function libSave() { try { LS.set('copo.toollib', JSON.stringify(LIB)); } catch { } }
const projMat = () => (S.stock && LIB.materials.some(m => m.id === S.stock.mat)) ? S.stock.mat : (LIB.materials[0] || { id: 'softwood' }).id;
const libMatName = id => { const m = LIB.materials.find(x => x.id === id); return m ? tr(m.name) : id; };
const libTool = id => LIB.tools.find(t => t.id === id);
// réglages d'origine d'un outil pour un matériau : ceux livrés avec COPO, sinon l'estimation ; null si aucun
function libOrigCut(t, mat) { const d = libDefTool(t.id); if (d && d.cut && d.cut[mat]) return { ...d.cut[mat] }; const b = { ...t.cut }; delete b[mat]; return libEstimate(t, mat, b); }
// réglages modifiés par l'utilisateur (marqués depuis la 1.296, ou différents de ceux livrés avec COPO)
function libIsUser(t, mat) { const c = t.cut && t.cut[mat]; if (!c || c.est) return false; if (c.user) return true; const d = libDefTool(t.id), o = d && d.cut && d.cut[mat]; return !!o && ['rpm', 'feed', 'plunge', 'pass', 'step'].some(k => Math.abs((+c[k] || 0) - (+o[k] || 0)) > 1e-6); }
let libWarned = false; function libEditWarn() { if (libWarned) return; libWarned = true; toast(tr('Réglage enregistré dans la bibliothèque : il servira à tous les parcours et projets qui utilisent cet outil avec ce matériau. « Revenir aux valeurs d’origine » l’annule.')); }
const pct = (a, b) => b > 0 ? Math.round(100 * a / b) : 0;
// réglages de l'outil pour un matériau (repli : estimation, puis bois tendre, puis premier disponible)
// débourrage conseillé selon le matériau : métaux à copeaux longs (aluminium, cuivre, laiton) 0,5 × D ; aciers et fontes 1 × D ; plastiques 1 × D (évite de fondre) ; bois et MDF 2 × D
function peckK(mat) { const m = (LIB.materials.find(x => x.id === mat) || {}).name || mat || '', s = (mat + ' ' + m).toLowerCase(); return /alu|cuivre|copper|laiton|brass|bronze|zamak/.test(s) ? 0.5 : /acier|steel|fonte|iron|inox|titan/.test(s) ? 1 : /acryl|pvc|plast|pmma|polyc|abs|nylon|delrin|pom|hdpe|pehd/.test(s) ? 1 : 2; }
const peckDef = (dia, mat) => Math.max(0.5, Math.round(peckK(mat) * (+dia || 0) * 2) / 2);
function libCut(t, mat) { if (t.cut && t.cut[mat]) return { ...t.cut[mat], src: 'lib' }; const es = libEstimate(t, mat, t.cut || {}); if (es) return { ...es, src: 'est' }; const k = Object.keys(t.cut || {}); const c = t.cut.softwood || (k.length ? t.cut[k[0]] : null); return c ? { ...c, src: 'other' } : { rpm: 18000, feed: 1000, plunge: 300, pass: +(t.dia / 2).toFixed(2), step: +(t.dia * 0.4).toFixed(2), src: 'none' }; }
function libFlat(t, mat) { const c = libCut(t, mat), B = stepBase(t), vPt = (t.type === 'v' || t.type === 'engrave') && !(+t.flat > 0) && !(+t.tipR > 0), step = vPt && !c.user ? B * 0.2 : +c.step > 0 && +c.step <= B ? +c.step : B * 0.4; /* 1.577 : V pointue : pas latéral 20 % du Ø par défaut (paliers intermédiaires du V-carving, comme Aspire) */ /* pas ancien calculé sur la queue d'une fraise de gravure (plus grand que sa pointe) : remis à 40 % de la pointe */ return { tipR: t.tipR || '', flen: t.flen || '', shank: t.shank || '', stick: t.stick || '', name: t.name, type: t.type, dia: t.dia, angle: t.angle || (t.type === 'drill' ? 118 : 90), flat: t.flat || 0, flutes: t.flutes || 2, num: t.num || '', notes: t.notes || '', peck: c.peck ?? peckDef(t.dia, mat), rpm: c.rpm || 0, feed: c.feed || c.plunge || 0, plunge: c.plunge || Math.round((c.feed || 0) / 3), pass: c.pass || +(t.dia / 2).toFixed(2), step: +step.toFixed(3), stepPct: pct(step, B), stepF: +(+c.stepF > 0 && +c.stepF <= B ? +c.stepF : stepFDef(t)).toFixed(4), stepFPct: +(100 * (+c.stepF > 0 && +c.stepF <= B ? +c.stepF : stepFDef(t)) / B).toFixed(2), over: Math.max(0, Math.min(95, Math.round(100 * (1 - step / B)))), src: c.src, est: !!c.est }; }
// outil de la bibliothèque → outil du projet (copie des réglages pour le matériau du projet)
function libProjVals(t, mat) { const f = libFlat(t, mat), mx = (S.machine && +S.machine.maxFeed) || Infinity; return { ...(+t.num > 0 ? { num: +t.num } : {}), name: t.name, type: (t.type === 'engrave' || t.type === 'taper' || t.type === 'engball') ? 'v' : t.type, dia: t.dia, angle: t.angle || (t.type === 'drill' ? 118 : t.type === 'thread' ? 60 : 90), flen: +t.flen || 0, tipR: t.type === 'taper' || t.type === 'engball' || t.type === 'round' ? +t.tipR || 0 : 0, ...(t.type === 'form' && Array.isArray(t.prof) ? { prof: t.prof.map(q => q.slice()) } : {}), flat: t.type === 'engrave' ? Math.min(+t.flat || 0, t.dia * 0.99) : 0, noCenter: !!t.noCenter && (t.type === 'flat' || t.type === 'ball'), shank: +t.shank || 0, stick: +t.stick || 0, flutes: f.flutes, rpm: f.rpm, feed: Math.min(f.feed, mx), plunge: Math.min(f.plunge, mx), pass: f.pass, over: f.over, stepF: f.stepF, peck: f.peck }; }
function libToProject(t, mat) {
  let pt = S.tools.find(x => x.libId === t.id); const v = libProjVals(t, mat || projMat());
  if (!pt) { let num = +t.num; if (!(num > 0)) { num = 1; while (S.tools.some(x => +x.num === num)) num++; } pt = { id: uid(), libId: t.id, num, ...v }; S.tools.push(pt); } else Object.assign(pt, v);
  return pt;
}
function libSyncProject() { const mat = projMat(); let ch = false; for (const pt of S.tools) { const t = pt.libId && libTool(pt.libId); if (t) { const nm = pt.num; Object.assign(pt, libProjVals(t, mat)); if (pt.numSet && +nm > 0) pt.num = nm; ch = true; } } /* numéro réglé dans l'onglet G-code : propre au projet (issue 43) */ if (ch) { recomputeAll(); if (typeof renderForm === 'function') renderForm(); } }
// relie les outils d'un projet à la bibliothèque s'ils y sont identiques (forme et réglages de coupe), sinon les y ajoute tels quels :
// on ouvre un projet comme il a été enregistré, ses outils ne prennent jamais les valeurs d'un autre outil (issue 46)
function libSameTool(pt, m) { const v = libProjVals(m, projMat()), n = x => +x || 0, eq = (a, b, e) => Math.abs(n(a) - n(b)) <= e, rel = (a, b) => Math.abs(n(a) - n(b)) <= 0.005 * Math.max(1, Math.abs(n(a)));
  return v.type === pt.type && eq(v.dia, pt.dia, 0.005) && (pt.type === 'flat' || pt.type === 'ball' || eq(v.angle, pt.angle, 0.05)) && eq(v.tipR, pt.tipR, 0.005) && eq(v.flat, pt.flat, 0.005) && (!n(pt.tipR) || eq(v.flen, pt.flen, 0.05)) && !!v.noCenter === !!pt.noCenter
    && rel(v.rpm, pt.rpm) && rel(v.feed, pt.feed) && rel(v.plunge, pt.plunge) && rel(v.pass, pt.pass); }
function libLinkProject() {
  let added = 0; const drop = [];
  for (const pt of S.tools) {
    if (pt.libId && libTool(pt.libId)) continue;
    const m = LIB.tools.find(t => libSameTool(pt, t));
    if (m) { pt.libId = m.id; continue; } // identique : simplement relié, rien ne change dans le projet
    if (!S.tps.some(tp => tp.toolId === pt.id) && DEFAULT_TOOLS().some(d => d.id === pt.id && d.type === pt.type && Math.abs(d.dia - pt.dia) < 1e-6 && +d.feed === +pt.feed && +d.rpm === +pt.rpm && +d.pass === +pt.pass)) { /* 1.734 (issue 99) : outil de départ d'un nouveau document, pas encore utilisé : relié à son équivalent de la bibliothèque (mêmes type, diamètre, angle), dont il prend les réglages ; s'il n'y en a plus (supprimé par l'utilisateur), il quitte le projet. Avant, chacun était recopié dans « Outils des projets » et revenait après chaque suppression. */
      const eqv = LIB.tools.filter(t => t.type === pt.type && Math.abs(t.dia - pt.dia) < 0.01 && (pt.type === 'flat' || pt.type === 'ball' || Math.abs((+t.angle || 0) - (+pt.angle || 0)) < 0.1) && !(+t.flat > 0) && !(+t.tipR > 0)), m2 = eqv.find(t => t.group !== 'g_proj') || eqv[0];
      if (m2) { const num = pt.num; Object.assign(pt, libProjVals(m2, projMat())); if (S.tools.some(x => x !== pt && +x.num === +pt.num)) pt.num = num; pt.libId = m2.id; continue; }
      if (libGone(pt) || (LIB.gone || []).some(g => g.type === pt.type && Math.abs(g.dia - pt.dia) < 1e-3)) { drop.push(pt); continue; } }
    if (libGone(pt)) { if (!S.tps.some(tp => tp.toolId === pt.id)) drop.push(pt); continue; } // 1.726 (issue 99) : outil supprimé de la bibliothèque par l'utilisateur : on ne le recrée pas ; 1.734 : retiré aussi du projet (modèle, nouveau document) s'il ne sert à aucun parcours
    let g = LIB.groups.find(x => x.id === 'g_proj'); if (!g) { g = { id: 'g_proj', name: 'Outils des projets', parent: null, order: 99 }; LIB.groups.push(g); }
    const tipR = pt.type === 'v' ? +pt.tipR || 0 : 0, fl = pt.type === 'v' && !tipR ? +pt.flat || 0 : 0, type = tipR > 0 ? 'taper' : fl > 0 ? 'engrave' : pt.type; // V à bout rond, V à méplat : la bibliothèque garde leur vraie forme
    const step = stepBase(pt) * Math.max(0.05, 1 - (+pt.over || 40) / 100), t = { id: 'u' + uid(), group: g.id, order: LIB.tools.length, type, units: 'mm', dia: pt.dia, angle: pt.angle || 0, flat: fl, ...(tipR > 0 ? { tipR, flen: +pt.flen || 0 } : {}), ...(pt.noCenter ? { noCenter: true } : {}), flutes: pt.flutes || 2, num: pt.num || null, notes: '', name: pt.name, cut: { [projMat()]: { rpm: pt.rpm, feed: pt.feed, plunge: pt.plunge, pass: pt.pass, step: +step.toFixed(3), ...(pt.peck ? { peck: pt.peck } : {}) } } };
    LIB.tools.push(t); pt.libId = t.id; added++;
  }
  if (drop.length && drop.length < S.tools.length) { S.tools = S.tools.filter(t => !drop.includes(t)); }
  if (added) libSave();
}
// compatibilité outil / type de parcours
const libFits = (ft, t) => !ft || (ft === 'flatonly' ? t.type === 'flat' : ft === 'vonly' ? (t.type === 'v' || t.type === 'engrave' || t.type === 'taper') : ft === 'thread' ? t.type === 'thread' : ft === 'relief' ? (t.type === 'flat' || t.type === 'ball' || t.type === 'v' || t.type === 'taper' || t.type === 'engrave' || t.type === 'engball') : t.type === 'thread' ? false : ft === 'vcarve' ? (t.type === 'v' || t.type === 'engrave' || t.type === 'taper' || t.type === 'engball') : ft === 'drill' ? (t.type !== 'engrave' && t.type !== 'taper') : ft === 'profile' ? t.type !== 'drill' : (t.type === 'flat' || t.type === 'ball' || t.type === 'v'));
const LIB_ICO = { round: '<path d="M9 3h6v4H9zM10 7h4v5a4 4 0 0 0 4 4v2h-8z"/>', form: '<path d="M9 3h6v4H9zM10 7h4l2 3-2 3 3 3v3h-7z"/>', engball: '<path d="M9 3h6v4H9zM9 7h6l-2.2 11.5a.8.8 0 0 1-1.6 0z"/>', thread: '<path d="M9 3h6v4H9zM11 7h2v12h-2z"/><path d="M8 19l4-2 4 2-4 2z"/>', taper: '<path d="M9 3h6v4H9zM9 7h6l-2 12a1 1 0 0 1-2 0z"/>', flat: '<path d="M9 3h6v4H9zM10 7h4v14h-4z"/>', ball: '<path d="M9 3h6v4H9zM10 7h4v11a2 2 0 0 1-4 0z"/>', v: '<path d="M9 3h6v4H9zM9 7h6l-3 14z"/>', engrave: '<path d="M9 3h6v4H9zM9 7h6l-2 13h-2z"/>', drill: '<path d="M9 3h6v4H9zM10 7h4v11l-2 3-2-3z"/>' };
const GRP_ICO = '<path d="M3 7h6l2 2h10v10H3z"/>';
function libCardSync() { const el = document.getElementById('libCardSub'); if (!el) return; const n = new Set(S.tps.map(t => t.toolId)).size; el.textContent = trf('{m} · {n} outil(s) utilisé(s)', { m: libMatName(projMat()), n }); }
function libMatSync() { libCardSync(); for (const id of ['#libMat', '#pjLibMat']) { const sel = $(id); if (!sel) continue; sel.innerHTML = ''; for (const m of LIB.materials) { const o = document.createElement('option'); o.value = m.id; o.textContent = tr(m.name); sel.appendChild(o); } sel.value = projMat(); } }
function libSetMat(id) { S.stock.mat = id; libMatSync(); libSyncProject(); commit(false); pjSummary(); libRender(); }
function libRender() {
  const box = $('#lib'); if (!box || box.hidden) return; libMatSync();
  const q = ($('#libSearch').value || '').trim().toLowerCase(), ul = $('#libTree'); ul.innerHTML = '';
  const used = new Set(S.tools.filter(x => S.tps.some(tp => tp.toolId === x.id)).map(x => x.libId)), ft = libPick && libPick.ftype;
  const kids = pid => LIB.groups.filter(g => (g.parent || null) === pid).sort((a, b) => (a.order || 0) - (b.order || 0)), toolsIn = gid => LIB.tools.filter(t => (t.group || null) === gid && (!q || t.name.toLowerCase().includes(q))).sort((a, b) => String(a.type).localeCompare(String(b.type)) || (+a.dia || 0) - (+b.dia || 0) || String(a.name).localeCompare(String(b.name), 'fr', { numeric: true }));
  const hasMatch = gid => toolsIn(gid).length || kids(gid).some(g => hasMatch(g.id));
  const add = (html, cls, dep, onclick) => { const li = document.createElement('li'); li.className = cls; li.style.paddingLeft = (6 + dep * 16) + 'px'; li.innerHTML = html; li.onclick = onclick; ul.appendChild(li); return li; };
  const walk = (pid, dep) => {
    for (const g of kids(pid)) { if (q && !hasMatch(g.id)) continue; const open = q || libOpenG.has(g.id); const li = add('<span class="tw">' + (open ? '▾' : '▸') + '</span><svg viewBox="0 0 24 24">' + GRP_ICO + '</svg><span></span>', 'grp' + (libSel === g.id ? ' on' : ''), dep, () => { if (libOpenG.has(g.id)) libOpenG.delete(g.id); else libOpenG.add(g.id); try { LS.set('copo.libOpen', JSON.stringify([...libOpenG])); } catch { } libSel = g.id; libRender(); }); li.querySelector('span:last-child').textContent = tr(g.name); libDnd(li, 'g', g.id, g.id); li.ondblclick = e => { e.stopPropagation(); const nm = window.prompt && window.prompt(tr('Nom du dossier'), tr(g.name)); if (nm && nm.trim()) { g.name = nm.trim(); libSave(); libRender(); } }; if (open) walk(g.id, dep + 1); }
    for (const t of toolsIn(pid)) { const li = add('<svg viewBox="0 0 24 24">' + (LIB_ICO[t.type] || LIB_ICO.flat) + '</svg><span></span>' + (S.stock && S.stock.defTool === t.id ? '<span class="used" title="' + tr('Fraise par défaut des nouveaux parcours de ce projet') + '">★ ' + tr('par défaut') + '</span>' : '') + (used.has(t.id) ? '<span class="used">' + tr('utilisé') + '</span>' : ''), (libSel === t.id ? 'on' : '') + (ft && !libFits(ft, t) ? ' off' : ''), dep, () => { libSel = t.id; libRender(); }); li.querySelector('span').textContent = t.name; libDnd(li, 't', t.id, t.group || null); li.ondblclick = () => { if (libPick) act('libUse'); }; }
  };
  walk(null, 0);
  const t = libTool(libSel), form = $('#toolForm'); form.hidden = !t; $('#libEmpty').hidden = !!t;
  if (t) {
    const mat = projMat(), f = libFlat(t, mat);
    form.querySelectorAll('[data-t]').forEach(el => { if (el.type === 'checkbox') el.checked = !!t[el.dataset.t]; else if (document.activeElement !== el) el.value = f[el.dataset.t] ?? ''; });
    $$('#toolForm [data-tshow]').forEach(el => { el.style.display = el.dataset.tshow.split(' ').includes(t.type) ? '' : 'none'; });
    $('#tAngLbl').textContent = tr(t.type === 'drill' ? 'Angle de pointe α (°)' : t.type === 'thread' ? 'Angle du filet α (°)' : t.type === 'taper' ? 'Angle inclus α (°), ou longueur L' : 'Angle du V α (°)'); $('#tDiaLbl').textContent = tr(t.type === 'taper' ? 'Diamètre de queue D (mm)' : 'Diamètre D (mm)');
    $('#libCutH').textContent = trf('Réglages de coupe — {m}', { m: libMatName(mat) });
    const est = $('#libEst'); est.hidden = f.src === 'lib' && !f.est; est.textContent = f.src === 'none' ? tr('Aucun réglage pour ce matériau : valeurs génériques, à adapter.') : f.src === 'other' ? tr('Pas de réglage pour ce matériau : valeurs reprises d’un autre matériau, à adapter.') : tr('Valeurs de départ estimées pour une CNC de loisir, d’après les tableaux CncFraises et Sorotec (réglages prudents ; PVC comme l’acrylique). Validez-les par un essai et corrigez-les : elles deviendront les vôtres.');
    const usr = libIsUser(t, mat), org = usr && libOrigCut(t, mat); $('#libUser').hidden = !usr; $('#libOrig').hidden = !org;
    const av = $('#libAvoid'); av.hidden = !libAvoid(t, mat); av.textContent = av.hidden ? '' : tr(mat === 'brass' ? 'Fraise déconseillée pour le laiton (tableau CncFraises).' : 'Fraise déconseillée pour l’aluminium (tableau CncFraises).');
    $('#libTip').textContent = [FAM_TIPS[libFam(t)], MAT_TIPS[mat]].filter(Boolean).map(tr).join(' ');
    const flat = { ...f, type: (t.type === 'engrave' || t.type === 'taper' || t.type === 'engball') ? 'v' : t.type };
    { const cr = $('#tCrest'); if (cr) { const F = v => LANG === 'fr' ? fr(v, v < 0.1 ? 3 : 2) : v.toFixed(v < 0.1 ? 3 : 2), cs = crestOf(t, f.step), conic = t.type !== 'flat' && t.type !== 'ball'; cr.textContent = conic ? trf('Crêtes laissées sur un fond plat : {a} mm avec le pas latéral, {b} mm avec le pas de la dernière passe.', { a: F(cs), b: F(crestOf(t, f.stepF)) }) : t.type === 'ball' ? trf('Crêtes laissées sur un fond plat avec ce pas latéral : {a} mm.', { a: F(cs) }) : ''; cr.hidden = !cr.textContent; } }
    if (t.type === 'form') libProfShow(t);
    { const dt = $('#libDefTool'); if (dt) dt.checked = !!(S.stock && S.stock.defTool === t.id); }
    toolFzSync(flat); $('#toolCalc').textContent = t.type === 'taper' ? (() => { const h = taperHalfAngle(t.dia, t.tipR, t.flen); return h > 0 ? trf('Angle déduit : {a}° de dépouille (angle inclus {b}°)', { a: fr(h, 2), b: fr(2 * h, 2) }) : tr('Vérifiez D, R et L : il faut D/2 > R et L > R.'); })() : toolCalcText(flat);
  }
  illRefresh();
  const use = $('#libUse'); use.hidden = !libPick; if (libPick) { const ok = t && libFits(ft, t); use.disabled = !ok; $('#libPickInfo').textContent = !t ? tr('Choisissez l’outil du parcours (double-clic pour l’utiliser).') : ok ? '' : tr('Cet outil ne convient pas à ce type de parcours.'); } else $('#libPickInfo').textContent = '';
}
function libOpen(pick) {
  libPick = pick || null; libLinkProject(); renderTools();
  if (pick && pick.toolId) { const pt = S.tools.find(x => x.id === pick.toolId); if (pt && pt.libId) libSel = pt.libId; }
  if (!libTool(libSel) && !LIB.groups.some(g => g.id === libSel)) libSel = null;
  // ouvre les dossiers qui mènent à l'outil sélectionné
  const t = libTool(libSel); if (t) { let g = t.group; while (g) { libOpenG.add(g); const gg = LIB.groups.find(x => x.id === g); g = gg && gg.parent; } }
  if (!libOpenG.size) LIB.groups.filter(g => !g.parent).forEach(g => libOpenG.add(g.id));
  $('#lib').hidden = false; closeMenus && closeMenus(); libRender();
}
function libClose() { $('#lib').hidden = true; libPick = null; $('#libMach').hidden = true; illRefresh(); }
function libChanged(t) { libSave(); const pt = S.tools.find(x => x.libId === t.id); if (pt) { Object.assign(pt, libProjVals(t, projMat())); clearTimeout(libChanged.tm); libChanged.tm = setTimeout(() => { recomputeAll(); commit(false); renderForm(); }, 350); } }
$('#toolForm').addEventListener('input', e => {
  const k = e.target.dataset.t, t = libTool(libSel); if (!k || !t) return; const mat = projMat(), v = e.target.value, num = +v;
  if (k === 'noCenter') { t.noCenter = e.target.checked; libChanged(t); libRender(); return; }
  const geo = ['name', 'type', 'dia', 'angle', 'flat', 'tipR', 'flen', 'shank', 'stick', 'flutes', 'num', 'notes'];
  if (geo.includes(k)) { const auto = t.name === libToolName(t); t[k] = (k === 'name' || k === 'type' || k === 'notes') ? v : num; if (t.type === 'round' && !(t.tipR > 0 && t.tipR < t.dia / 2)) t.tipR = Math.max(0.5, Math.round(t.dia / 4)); if (t.type === 'taper') { if (!(t.tipR > 0)) t.tipR = 1; if (!(t.flen > 0)) t.flen = 20; if (k === 'angle' && num > 0 && num < 170) { const L = taperLen(t.dia, t.tipR, num / 2); if (L > 0) t.flen = +L.toFixed(3); else toast(tr('Angle impossible avec ce diamètre et ce rayon.')); } t.angle = +(2 * taperHalfAngle(t.dia, t.tipR, t.flen)).toFixed(3); } /* 1.706 : V à bout rond : on peut saisir l'angle annoncé par le fabricant, la longueur L s'en déduit (et l'inverse) */ if (auto && k !== 'name' && k !== 'notes') t.name = libToolName(t); }
  else { const c = t.cut[mat] = { ...libCut(t, mat) }; delete c.src; delete c.est; c.user = 1; libEditWarn(); if ((k === 'stepPct' || k === 'stepFPct') && num > 100) { /* 1.711 : au-delà de 100 % du Ø utile, la valeur était remise en silence au défaut : on la plafonne à 100 % et on le dit */ const B = stepBase(t), base = B < (+t.dia || 0) - 1e-9 ? trf('plat de pointe : {d} mm', { d: fr(B, 2) }) : trf('diamètre : {d} mm', { d: fr(B, 2) }); toast(trf('Pas latéral limité à 100 % du Ø utile ({b}) : au-delà, la fraise laisserait des bandes non usinées entre deux passes.', { b: base })); e.target.value = 100; }
    const nm = Math.min(100, num); if (k === 'stepPct') c.step = +(stepBase(t) * nm / 100).toFixed(3); else if (k === 'stepFPct') c.stepF = +(stepBase(t) * nm / 100).toFixed(4); else c[k] = num; }
  if (t.type === 'engrave' && ['flat', 'dia'].includes(k) && !(+t.flat > 0 && +t.flat < +t.dia)) toast(tr('Le diamètre du plat doit être plus grand que 0 et plus petit que le diamètre de la fraise.'));
  if (t.type === 'round' && ['tipR', 'dia'].includes(k) && !(+t.tipR > 0 && +t.tipR < +t.dia / 2)) toast(tr('Le rayon du quart de rond doit être plus petit que la moitié du diamètre (il reste un pilote au bout).'));
  if (t.type === 'taper' && ['tipR', 'dia'].includes(k) && !(+t.tipR > 0 && +t.tipR < +t.dia / 2)) toast(tr('Le rayon du bout doit être plus grand que 0 et plus petit que la moitié du diamètre.'));
  libChanged(t); libRender();
});
// diamètre modifié (validé) : vitesses, avances, passe et pas latéral suivent le rapport des estimations entre l'ancien et le nouveau diamètre
let libDia0 = null;
$('#toolForm').addEventListener('focusin', e => { if (e.target.dataset && e.target.dataset.t === 'dia') { const t = libTool(libSel); libDia0 = t ? { id: t.id, d: +t.dia } : null; } });
$('#toolForm').addEventListener('change', e => { if (!e.target.dataset || e.target.dataset.t !== 'dia' || !libDia0) return; const t = libTool(libSel); if (!t || t.id !== libDia0.id) return; const d0 = libDia0.d, d1 = +t.dia; libDia0 = { id: t.id, d: d1 };
  if (!(d0 > 0) || !(d1 > 0) || Math.abs(d1 - d0) < 1e-6 || (t.type !== 'flat' && t.type !== 'ball')) return; let n = 0;
  for (const m in t.cut) { const c = t.cut[m]; if (!c) continue; const e0 = libEstimate({ ...t, dia: d0 }, m, {}), e1 = libEstimate(t, m, {}); if (!e0 || !e1) continue; n++;
    if (c.est) { t.cut[m] = e1; continue; } const k = f => +e0[f] > 0 ? +e1[f] / +e0[f] : d1 / d0;
    t.cut[m] = { ...c, rpm: Math.round(c.rpm * k('rpm') / 100) * 100, feed: Math.round(c.feed * k('feed') / 10) * 10, plunge: Math.round(c.plunge * k('plunge') / 10) * 10, pass: +(c.pass * k('pass')).toFixed(2), step: +(c.step * d1 / d0).toFixed(3) }; }
  if (n) { libChanged(t); libRender(); toast(trf('Diamètre modifié : vitesses, avances, passes et pas latéraux recalculés pour {n} matériau(x). Vérifiez-les.', { n })); } });
$('#tFz').addEventListener('input', e => { e.stopPropagation(); const t = libTool(libSel); const fz = +e.target.value; if (!t) return; const mat = projMat(), c = t.cut[mat] = { ...libCut(t, mat) }; delete c.src; delete c.est; c.user = 1; libEditWarn(); if (!(fz > 0) || !(+c.rpm > 0)) return; c.feed = Math.round(fz * c.rpm * (t.flutes || 2)); libChanged(t); libRender(); });
$('#libSearch').addEventListener('input', () => libRender());
$('#libMat').addEventListener('change', e => libSetMat(e.target.value));
document.getElementById('pjLibMat').addEventListener('change', e => libSetMat(e.target.value));
function libCurGroup() { const t = libTool(libSel); if (t) return t.group || null; if (LIB.groups.some(g => g.id === libSel)) return libSel; return (LIB.groups.find(g => !g.parent) || {}).id || null; }
/* glisser-déposer dans l'arbre : un outil ou un dossier se dépose sur un dossier (un dossier déposé sur un outil rejoint le dossier de cet outil) */
let libDragId = null;
function libDnd(li, kind, id, target) {
  li.draggable = !$('#libSearch').value; li.addEventListener('dragstart', e => { libDragId = kind + ':' + id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', libDragId); } catch { } });
  li.addEventListener('dragend', () => { libDragId = null; $$('#libTree .drop').forEach(x => x.classList.remove('drop')); });
  li.addEventListener('dragover', e => { if (!libDragId || !libDropOk(libDragId, target)) return; e.preventDefault(); li.classList.add('drop'); });
  li.addEventListener('dragleave', () => li.classList.remove('drop'));
  li.addEventListener('drop', e => { e.preventDefault(); li.classList.remove('drop'); if (libDragId) libMoveTo(libDragId, target); });
}
const libSub = gid => { const o = [gid]; for (let k = 0; k < o.length; k++) for (const g of LIB.groups) if (g.parent === o[k]) o.push(g.id); return o; }; // dossier et ses sous-dossiers
function libDropOk(drag, gid) { const [k, id] = drag.split(':'); if (k === 't') return !!gid && (libTool(id) || {}).group !== gid; return !libSub(id).includes(gid) && ((LIB.groups.find(g => g.id === id) || {}).parent || null) !== (gid || null); }
function libMoveTo(drag, gid) { if (!libDropOk(drag, gid)) return; const [k, id] = drag.split(':');
  if (k === 't') { const t = libTool(id); t.group = gid; t.order = LIB.tools.length; } else { const g = LIB.groups.find(x => x.id === id); g.parent = gid || null; g.order = LIB.groups.length; }
  if (gid) libOpenG.add(gid); libSel = id; libSave(); libRender(); }
/* clé d'identité d'un outil (géométrie et nom) : sert à repérer les doublons à l'import */
const libKey = t => [t.type, t.units || 'mm', +(+t.dia || 0).toFixed(4), +(+t.angle || 0).toFixed(3), +(+t.flat || 0).toFixed(4), +(+t.tipR || 0).toFixed(4), +(+t.flen || 0).toFixed(3), +t.flutes || 0, String(t.name || '').trim().toLowerCase()].join('|');
const libPath = gid => { const o = []; let g = LIB.groups.find(x => x.id === gid); while (g) { o.unshift(String(g.name).trim().toLowerCase()); g = LIB.groups.find(x => x.id === g.parent); } return o.join('/'); };
/* export d'un dossier seul (avec ses sous-dossiers), ou de toute la bibliothèque */
function libExportSel() { const g = LIB.groups.find(x => x.id === libSel);
  if (!g) return saveFile('bibliotheque-outils-copo.json', JSON.stringify(LIB, null, 1), tr('Bibliothèque d’outils'));
  const ids = new Set(libSub(g.id)), groups = LIB.groups.filter(x => ids.has(x.id)).map(x => x.id === g.id ? { ...x, parent: null } : x), tools = LIB.tools.filter(t => ids.has(t.group));
  const used = new Set(tools.flatMap(t => Object.keys(t.cut || {}))), out = { v: LIB.v, source: 'COPO', materials: LIB.materials.filter(m => used.has(m.id)), groups, tools };
  saveFile('outils-' + String(tr(g.name)).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() + '.json', JSON.stringify(out, null, 1), tr('Bibliothèque d’outils'));
  toast(trf('Dossier « {g} » exporté : {n} outil(s).', { g: tr(g.name), n: tools.length })); }
/* copie d'un dossier avec ses sous-dossiers et ses outils */
function libDupGroup(g) { const map = new Map(), ids = libSub(g.id); for (const id of ids) map.set(id, 'g' + uid());
  for (const id of ids) { const o = LIB.groups.find(x => x.id === id); LIB.groups.push({ ...o, id: map.get(id), parent: id === g.id ? o.parent : map.get(o.parent), name: id === g.id ? tr(o.name) + ' ' + tr('(copie)') : o.name }); }
  for (const t of LIB.tools.filter(t => map.has(t.group))) LIB.tools.push({ ...JSON.parse(JSON.stringify(t)), id: 'u' + uid(), group: map.get(t.group) });
  libSel = map.get(g.id); libOpenG.add(libSel); libSave(); libRender(); }
const libDel = {};
function libImportLib(src, label, merge) { // fusionne une bibliothèque : dans un dossier racine (import Aspire), ou dans les dossiers de même nom, sans doublons (import COPO)
  if (merge) { const map = new Map(), byPath = new Map(LIB.groups.map(g => [libPath(g.id), g.id])), keys = new Map(LIB.tools.map(t => [libKey(t), t])); let n = 0, upd = 0, dup = 0;
    const sp = gid => { const o = []; let g = src.groups.find(x => x.id === gid); while (g) { o.unshift(String(g.name).trim().toLowerCase()); g = src.groups.find(x => x.id === g.parent); } return o.join('/'); };
    for (const g of [...src.groups].sort((a, b) => sp(a.id).split('/').length - sp(b.id).split('/').length)) { const path = sp(g.id); if (byPath.has(path)) { map.set(g.id, byPath.get(path)); continue; } const ng = { ...g, id: 'g' + uid(), parent: g.parent ? map.get(g.parent) || null : null, order: LIB.groups.length }; LIB.groups.push(ng); byPath.set(path, ng.id); map.set(g.id, ng.id); }
    for (const m of src.materials || []) if (!LIB.materials.some(x => x.id === m.id)) LIB.materials.push(m);
    for (const t of src.tools) { const k = libKey(t), ex = keys.get(k);
      if (ex) { if (JSON.stringify(ex.cut || {}) === JSON.stringify(t.cut || {})) { dup++; continue; } ex.cut = { ...(ex.cut || {}), ...JSON.parse(JSON.stringify(t.cut || {})) }; upd++; continue; }
      const nt = { ...JSON.parse(JSON.stringify(t)), id: 't' + uid(), group: map.get(t.group) || null }; LIB.tools.push(nt); keys.set(k, nt); n++; }
    for (const id of map.values()) libOpenG.add(id); libSave(); libLinkProject(); libSyncProject(); libRender(); return { n, upd, dup }; }
  const root = { id: 'g' + uid(), name: label, parent: null, order: Math.max(0, ...LIB.groups.filter(g => !g.parent).map(g => g.order || 0)) + 1 }, map = new Map();
  LIB.groups.push(root); for (const g of src.groups) { const ng = { ...g, id: 'g' + uid() }; map.set(g.id, ng.id); LIB.groups.push(ng); }
  for (const g of LIB.groups) if (map.has(g.parent)) g.parent = map.get(g.parent); for (const g of src.groups) { const ng = LIB.groups.find(x => x.id === map.get(g.id)); if (!g.parent) ng.parent = root.id; }
  for (const m of src.materials || []) if (!LIB.materials.some(x => x.id === m.id)) LIB.materials.push(m);
  let n = 0; for (const t of src.tools) { LIB.tools.push({ ...t, id: 't' + uid(), group: map.get(t.group) || root.id }); n++; }
  libOpenG.add(root.id); libSave(); libRender(); return n;
}
function libDoImportDb(db, mac) { const { lib, skipped } = vtdbToLib(db, mac); const n = libImportLib(lib, trf('Import Aspire {d}', { d: new Date().toLocaleDateString(LANG === 'fr' ? 'fr-FR' : 'en-GB') })); $('#libMach').hidden = true; toast(trf('{n} outils importés', { n }) + (skipped.length ? ' · ' + trf('{k} ignorés (outils de forme, pointe diamant)', { k: skipped.length }) : '') + '.'); }
readFile($('#fLib'), (data, f) => {
  if (/\.json$/i.test(f.name)) { const o = JSON.parse(new TextDecoder().decode(data));
    if (o && o.tools && o.groups) { const R = libImportLib(o, f.name.replace(/\.json$/i, ''), true); toast(trf('{n} outil(s) ajouté(s), {u} mis à jour, {d} déjà présent(s).', { n: R.n, u: R.upd, d: R.dup })); return; }
    if (Array.isArray(o) && o.every(t => t && t.dia > 0)) { const mat = projMat(), lib = { groups: [], tools: o.map((t, i) => ({ id: t.id || uid(), group: null, order: i, type: t.type || 'flat', units: 'mm', dia: t.dia, angle: t.angle || 0, flat: 0, flutes: t.flutes || 2, num: t.num || null, notes: '', name: t.name || libToolName(t), cut: { [mat]: { rpm: t.rpm, feed: t.feed, plunge: t.plunge, pass: t.pass, step: +(t.dia * Math.max(0.05, 1 - (+t.over || 40) / 100)).toFixed(3) } } })) }; const n = libImportLib(lib, f.name.replace(/\.json$/i, '')); toast(trf('{n} outils importés', { n }) + '.'); return; }
    throw new Error(tr('Bibliothèque invalide.')); }
  const db = sqliteRead(data), mats = db.rows('material'), macs = db.rows('machine'), ent = db.rows('tool_entity'), withData = macs.filter(m => ent.some(e => e.machine_id === m.id && e.material_id));
  if (!db.tables.tool_geometry) throw new Error(tr('Ce fichier n’est pas une bibliothèque d’outils Aspire.'));
  if (withData.length > 1) { libPendingDb = db; const box = $('#libMach'); box.innerHTML = '<span>' + escH(tr('Réglages de quelle machine ?')) + '</span>'; for (const m of withData) { const b = document.createElement('button'); b.textContent = m.name; b.onclick = () => libDoImportDb(libPendingDb, m.name); box.appendChild(b); } box.hidden = false; return; }
  libDoImportDb(db, withData[0] && withData[0].name);
}, true);

// ---------- panneau G-code ----------
$$('input[name=mTcMode]').forEach(r => r.addEventListener('change', e => { if (!e.target.checked) return; S.machine.tcMode = e.target.value === 'post' ? undefined : e.target.value; tcSync(); autosave(); gcDirty = true; renderGcode(); }));
[['#mTcPause', 'tcPause'], ['#mTcA', 'tcA'], ['#mTcB', 'tcB']].forEach(([id, k]) => $(id).addEventListener('change', e => { S.machine[k] = e.target.value; tcSync(); autosave(); gcDirty = true; renderGcode(); }));
$('#mTcN').addEventListener('change', e => { S.machine.tcN = e.target.checked; tcSync(); autosave(); gcDirty = true; renderGcode(); });
$('#mTcOn').addEventListener('change', e => { S.machine.tcOn = e.target.checked; $('#mTcZRow').hidden = !e.target.checked; autosave(); gcDirty = true; renderGcode(); });
$('#mTcZ').addEventListener('change', e => { const v = +e.target.value; if (!isFinite(v)) return; S.machine.tcZ = v; autosave(); gcDirty = true; renderGcode(); });
$('#uLen').onchange = e => setUnits({ len: e.target.value, feed: e.target.value === 'in' ? 'in/min' : 'mm/min' });
$('#uFeed').onchange = e => setUnits({ feed: e.target.value });
$('#uFrac').onchange = e => setUnits({ frac: e.target.checked });
$('#mG20').onchange = e => { S.machine.g20 = e.target.checked; autosave(); gcDirty = true; renderGcode(); };
function postSelFill() {
  const sel = $('#mPost'); sel.innerHTML = ''; const add = (par, k, lbl) => { const o = document.createElement('option'); o.value = k; o.textContent = lbl; par.appendChild(o); };
  for (const [k, p] of Object.entries(POSTS)) if (!p.group) add(sel, k, p.label);
  for (const [g, lb] of [['iso', 'Industrie (ISO type Fanuc)'], ['tnc', 'Industrie (Heidenhain)'], ['hob', 'Autres contrôleurs CNC']]) { const og = document.createElement('optgroup'); og.label = tr(lb); for (const [k, p] of Object.entries(POSTS)) if (p.group === g) add(og, k, tr(p.label)); sel.appendChild(og); }
  const g1 = document.createElement('optgroup'); g1.label = tr('Autres machines (format .pp)'); for (const [k, p] of Object.entries(POSTS)) if (p.group === 'vp') add(g1, k, LANG !== 'fr' && I18N_EN[p.label] !== undefined ? I18N_EN[p.label] : p.label); sel.appendChild(g1);
  const imp = vpUserList(); if (String(S.machine.post).startsWith('vpu:') && S.machine.vpText && !imp.some(x => 'vpu:' + x.id === S.machine.post)) imp.push({ id: S.machine.post.slice(4), name: S.machine.vpName || '?', text: S.machine.vpText });
  if (imp.length) { const g2 = document.createElement('optgroup'); g2.label = tr('Importés'); for (const x of imp) add(g2, 'vpu:' + x.id, x.name); sel.appendChild(g2); }
  vpUiSync();
}
function vpJetWarn(M) { const P = postOf(M || S.machine); if (!P.vp) return ''; const B = vpGet(P.vp).blocks, jetty = (!!B.JET_TOOL_ON && !vpSpindle(B)) || (!!B.PLUNGE_MOVE && !B.PLUNGE_MOVE.some(t => /\[Z\]/i.test(t))); if (!jetty) return '';
  const bad = S.tps.filter(t => t.visible && (t.type === 'profile' || t.type === 'pocket') && (t.p.entry || 'plunge') !== 'plunge'); return bad.length ? trf('Ce post-processeur allume l’outil (jet, laser) à la plongée : {n} parcours ont une entrée en rampe, en arc ou en hélice, l’outil ne s’y allumerait pas. Choisissez « Plongée droite » pour ces parcours.', { n: bad.length }) : tr('Ce post-processeur allume l’outil (jet, laser) à la plongée : gardez l’entrée « Plongée droite » pour vos parcours.'); }
function vpUiSync() { if (typeof tcSync === 'function') tcSync(); const P = postOf(S.machine), vp = !!P.vp, h = $('#mVpHint'); $('#vpRemove').hidden = !String(S.machine.post).startsWith('vpu:'); $('#mCycRow').hidden = vp || P.tc === 'heid'; $('#mComments').closest('label').hidden = vp;
  if (h) { h.hidden = !vp; if (vp) { const d = vpGet(P.vp); h.textContent = trf('Post-processeur au format .pp : unités ({u}), format des nombres, en-tête, changement d’outil et fin du programme viennent de sa définition ; fichier .{e}.', { u: d.inch ? tr('pouces') : 'mm', e: d.ext }) + (d.ignored.length ? ' ' + trf('Blocs non gérés, ignorés : {b}.', { b: d.ignored.join(', ') }) : '') + (vpJetWarn() ? ' ' + vpJetWarn() : '') + (/Drilloffset/.test(P.vp) ? ' ' + tr('Perceuse pneumatique ShopBot : à utiliser seulement avec des parcours de Perçage ; la machine doit avoir ses fichiers de décalage des perceuses (C#,90) configurés.') : ''); } } }
function tcSync() { const M = S.machine, P = postOf(M), m = ['none', 'pause', 'cmd'].includes(M.tcMode) ? M.tcMode : 'post'; isoSync(); const box = $('#mTcBox'); if (!box) return; box.hidden = !!P.vp || P.tc === 'iso' || P.tc === 'heid';
  box.querySelectorAll('input[name=mTcMode]').forEach(r => r.checked = r.value === m); $('#mTcPause').value = M.tcPause ?? 'M0'; $('#mTcA').value = M.tcA ?? 'T'; $('#mTcN').checked = M.tcN !== false; $('#mTcB').value = M.tcB ?? ' M6';
  $('#mTcPause').disabled = m !== 'pause'; ['#mTcA', '#mTcN', '#mTcB'].forEach(id => $(id).disabled = m !== 'cmd');
  const n = 6, ex = m === 'none' ? tr('aucune ligne (l’outil n’est indiqué qu’en commentaire)') : m === 'pause' ? '« ' + (M.tcPause || 'M0') + ' »' : m === 'cmd' ? '« ' + String(M.tcA ?? 'T') + (M.tcN !== false ? n : '') + String(M.tcB ?? ' M6') + ' »' : tr('celui du post-processeur choisi');
  $('#mTcEx').textContent = tr('Exemple pour l’outil n° 6 :') + ' ' + ex; }
function syncMachine() {
  postSelFill(); tcSync();
  if (!POSTS[S.machine.post] && !(String(S.machine.post).startsWith('vpu:') && S.machine.vpText)) S.machine.post = 'grbl';
  const cp = { ...CUSTOM_POST(), ...(S.machine.custom || {}) }; $('#mcHead').value = cp.head; $('#mcTc').value = cp.tc; $('#mcFoot').value = cp.foot; $('#mcExt').value = cp.ext; $('#mcG911').checked = !!cp.g911; $('#mCustom').hidden = S.machine.post !== 'custom';
  cycSync(); $('#mPost').value = S.machine.post; $('#mRapid').value = S.machine.rapid; $('#mMaxFeed').value = S.machine.maxFeed || 2000; $('#mSafe').value = S.machine.safeZ; $('#mRapAbove').checked = S.machine.rapAbove !== false; $('#mSpD').value = +S.machine.spD || ''; $('#mNutH').value = +S.machine.nutH || ''; $('#mNutD').value = +S.machine.nutD || ''; $('#mClear').value = S.machine.clearZ; $('#mRetr').value = retrOf(S.machine); $('#mComments').checked = S.machine.comments; if (typeof posSync === 'function') posSync(); $('#mArcs').checked = S.machine.arcs !== false; $('#mSmooth').value = +S.machine.smooth > 0 ? S.machine.smooth : ''; $('#mAcc').value = S.machine.acc == null || S.machine.acc === '' ? '' : S.machine.acc; $('#mTcZ').value = S.machine.tcZ === undefined ? -10 : S.machine.tcZ; $('#mTcRow').hidden = S.machine.post !== 'grblm' && S.machine.post !== 'custom'; $('#mTcOn').checked = !!S.machine.tcOn; $('#mTcZRow').hidden = !S.machine.tcOn; }
[['#mSpD', 'spD'], ['#mNutH', 'nutH'], ['#mNutD', 'nutD']].forEach(([id, k]) => $(id).addEventListener('change', e => { const v = +e.target.value; S.machine[k] = v > 0 ? v : 0; autosave(); recomputeAll(); })); /* broche et pince : contrôle des collisions */
[['#mPost', 'post', 0], ['#mRapid', 'rapid', 1], ['#mSafe', 'safeZ', 1], ['#mClear', 'clearZ', 1]].forEach(([id, k, n]) => $(id).addEventListener('change', e => { const v = n ? +e.target.value : e.target.value; if (n && !(v > 0)) return; S.machine[k] = v; autosave(); if (k === 'post') { $('#mTcRow').hidden = v !== 'grblm' && v !== 'custom'; $('#mCustom').hidden = v !== 'custom'; pjSummary(); gcDirty = true; renderGcode(); } else recomputeAll(); }));
$('#mRetr').addEventListener('change', e => { const v = +e.target.value; if (!(v >= 0)) return; S.machine.retr = v; autosave(); recomputeAll(); });
$('#mRapAbove').addEventListener('change', e => { S.machine.rapAbove = e.target.checked; autosave(); recomputeAll(); });
$('#gcFace').onchange = () => { gcDirty = true; renderGcode(); };
[['#mcHead', 'head'], ['#mcTc', 'tc'], ['#mcFoot', 'foot'], ['#mcExt', 'ext'], ['#mcG911', 'g911']].forEach(([id, k]) => $(id).addEventListener('change', e => { S.machine.custom = { ...CUSTOM_POST(), ...(S.machine.custom || {}), [k]: e.target.type === 'checkbox' ? e.target.checked : (k === 'ext' ? e.target.value.replace(/[^\w]/g, '') || 'nc' : e.target.value) }; autosave(); gcDirty = true; renderGcode(); }));
$('#mMaxFeed').addEventListener('change', e => { const v = +e.target.value; if (!(v > 0)) return; S.machine.maxFeed = v; autosave(); libSyncProject(); libRender(); gcDirty = true; });
function cycSync() { $('#mCyc').checked = S.machine.cycles === undefined ? !!postOf(S.machine).cyc : !!S.machine.cycles; }
$('#mCyc').onchange = e => { S.machine.cycles = e.target.checked; autosave(); gcDirty = true; renderGcode(); };
$('#mPost').addEventListener('change', () => { setTimeout(rotAxSync, 0); const v = S.machine.post; if (String(v).startsWith('vpu:')) { const x = vpUserList().find(q => 'vpu:' + q.id === v); if (x) { S.machine.vpText = x.text; S.machine.vpName = x.name; } } vpUiSync(); pjSummary(); delete S.machine.cycles; autosave(); cycSync(); gcDirty = true; renderGcode(); });
$('#fVp').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; (/\.con$/i.test(f.name) ? f.arrayBuffer().then(b => { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } }) : f.text()).then(t => { let cv = null; if (isConPost(t, f.name)) { cv = conToPP(t, f.name); t = cv.text; } /* 1.781 : post ArtCAM / Carveco converti en .pp */ const d = vpParse(t); if (!d.ok) return toast(cv ? tr('Ce fichier .con ne contient pas de mouvements utilisables (FEED_RATE_MOVE introuvable).') : tr('Ce fichier ne ressemble pas à un post-processeur .pp (blocs RAPID_MOVE et FEED_MOVE introuvables).'));
  const id = uid(), name = d.name || f.name.replace(/\.[^.]+$/, ''), list = vpUserList().filter(x => x.name !== name); list.push({ id, name, text: t }); try { LS.set('copo.vposts', JSON.stringify(list)); } catch { }
  S.machine.post = 'vpu:' + id; S.machine.vpText = t; S.machine.vpName = name; autosave(); syncMachine(); pjSummary(); gcDirty = true; renderGcode();
  toast(trf('Post-processeur « {n} » importé.', { n: name }) + (cv ? ' ' + tr('Converti depuis le format ArtCAM / Carveco.') + (cv.rotary ? ' ' + trf('Axe rotatif : {a} enroulé (projet Rotatif).', { a: cv.rotary }) : '') + (cv.notes.length ? ' ' + cv.notes.map(x => x[0].toUpperCase() + x.slice(1)).join(' ; ') + '.' : '') : '') + (d.ignored.length ? ' ' + trf('Blocs non gérés, ignorés : {b}.', { b: d.ignored.join(', ') }) : '')); }); };
$('#mAcc').onchange = e => { const t = String(e.target.value).trim(); if (t === '') delete S.machine.acc; else S.machine.acc = Math.max(0, +t.replace(',', '.') || 0); autosave(); S.tps.forEach(tp => { if (tp.moves) tp.stats = tpStatsOf(tp); }); renderTpList(); };
$('#mSmooth').onchange = e => { const v = +String(e.target.value).replace(',', '.'); S.machine.smooth = v > 0 ? Math.min(0.5, v) : 0; e.target.value = S.machine.smooth || ''; autosave(); gcDirty = true; renderGcode(); };
$('#mArcs').onchange = e => { S.machine.arcs = e.target.checked; autosave(); gcDirty = true; renderGcode(); };
$('#mComments').onchange = e => { S.machine.comments = e.target.checked; autosave(); gcDirty = true; renderGcode(); };
function gcTps() { const m = $('#gcFace').value, all = S.tps.filter(t => t.visible && !t.err && t.moves && t.moves.length); const f1 = all.filter(t => t.face !== 2), f2 = all.filter(t => t.face === 2); return m === '1' ? f1 : m === '2' ? f2 : f1.concat(f2); }
// deux outils différents du programme avec le même numéro : la machine prendrait le mauvais
function gcTcWarn(tps) { const P = postOf(S.machine);
  if (S.machine.post === 'fluidnc' && S.machine.tcMode === 'cmd' && /M0?6/i.test(String(S.machine.tcB ?? ' M6') + String(S.machine.tcA ?? 'T')) && new Set(tps.filter(t => t.moves && t.moves.length).map(t => t.toolId)).size > 1) return ' · ⚠ ' + tr('FluidNC n’exécute M6 que si config.yaml déclare un changeur d’outil (atc_manual) ; sinon la machine continue sans s’arrêter : choisissez la pause M0');
  if (S.machine.post === 'vp_carvera_mm') { const big = [...new Set(tps.filter(t => t.moves && t.moves.length).map(t => (S.tools.find(x => x.id === t.toolId) || {}).num || 1))].filter(n => n > 6).sort((a, b) => a - b); if (big.length) return ' · ⚠ ' + trf('La Carvera C1 n’a que 6 places (T1 à T6) : {l} hors du changeur. Donnez à ces outils un numéro de 1 à 6 dans « Outils du programme » (Carvera Air : changement à la main, tout numéro convient)', { l: big.map(n => 'T' + n).join(', ') }); }
  if (!P.vp) return ''; const B = vpGet(P.vp).blocks; if (B.TOOLCHANGE) return ''; const ids = new Set(tps.filter(t => t.moves && t.moves.length).map(t => t.toolId)); if (ids.size < 2) return '';
  return ' · ⚠ ' + (vpGcodeLike(B) ? tr('Ce post-processeur ne gère pas le changement d’outil : COPO arrête la broche (M5) et met en pause (M0) à chaque nouvel outil') : tr('Ce post-processeur ne gère pas le changement d’outil : enregistrez un fichier par outil')); }
function gcNumWarn(tps) { const by = new Map(); for (const tp of tps) { const t = S.tools.find(x => x.id === tp.toolId); if (!t) continue; const n = +t.num || 1; if (!by.has(n)) by.set(n, new Map()); by.get(n).set(t.id, t.name); }
  const bad = [...by].filter(([, m]) => m.size > 1); return bad.length ? ' · ⚠ ' + bad.map(([n, m]) => trf('T{n} est utilisé par plusieurs outils ({l}) : la machine prendrait le mauvais. Changez son numéro dans « Outils du programme »', { n, l: [...m.values()].join(', ') })).join(' · ') : ''; }
// ---- un fichier G-code par parcours (ou par outil), d'un seul coup : dossier choisi (Chrome, Edge) ou ZIP (autres navigateurs) ----
const fnSafe = t => String(t).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 90);
function gcSplitOpen() {
  let w = document.getElementById('gcSplitWin');
  if (!w) { w = document.createElement('div'); w.className = 'cfg'; w.id = 'gcSplitWin'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
    w.innerHTML = '<div class="cfg-card" style="max-width:480px;height:auto"><div class="cfg-head"><b>' + tr('Un fichier G-code par parcours') + '</b><button class="iconbtn" data-x="1" title="' + tr('Fermer (Échap)') + '" aria-label="' + tr('Fermer') + '">✕</button></div>'
      + '<div style="padding:14px 18px;display:grid;gap:12px"><label>' + tr('Parcours') + '<select id="gcsHid"><option value="all">' + tr('Tous, même les parcours masqués') + '</option><option value="vis">' + tr('Seulement les parcours affichés') + '</option></select></label>'
      + '<label>' + tr('Regrouper') + '<select id="gcsBy"><option value="tp">' + tr('Un fichier par parcours') + '</option><option value="tool">' + tr('Un fichier par outil (parcours qui se suivent avec la même fraise)') + '</option></select></label>'
      + '<p class="hint" id="gcsInfo" style="margin:0"></p><div class="row" style="justify-content:flex-end;gap:8px"><button data-x="1">' + tr('Annuler') + '</button><button class="primary" id="gcsGo">' + tr('Enregistrer') + '</button></div></div></div>';
    document.body.appendChild(w);
    w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-x]')) w.hidden = true; });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); w.hidden = true; } });
    const upd = () => { const G = gcSplitGroups(w.querySelector('#gcsHid').value === 'all', w.querySelector('#gcsBy').value === 'tool'); w.querySelector('#gcsInfo').textContent = G.length ? trf('{n} fichier(s), par exemple « {f} ». {w}', { n: G.length * ((tileZones(S.stock) || [0]).length), f: (tileZones(S.stock) ? 'Z1_' : '') + G[0].name, w: window.showDirectoryPicker && !window.claude ? tr('Vous choisirez le dossier où les écrire.') : tr('Ils seront réunis dans un fichier ZIP.') }) : tr('Aucun parcours calculé à enregistrer.'); };
    w.querySelector('#gcsHid').onchange = e => { LS.set('copo.gcsHid', e.target.value); upd(); }; w.querySelector('#gcsBy').onchange = e => { LS.set('copo.gcsBy', e.target.value); upd(); }; w._upd = upd;
    w.querySelector('#gcsGo').onclick = () => { w.hidden = true; const inc = w.querySelector('#gcsHid').value === 'all', by = w.querySelector('#gcsBy').value === 'tool'; tpEnsure(() => gcSplitSave(inc, by), tr('les fichiers G-code')); }; }
  w.querySelector('#gcsHid').value = LS.get('copo.gcsHid') === 'vis' ? 'vis' : 'all'; w.querySelector('#gcsBy').value = LS.get('copo.gcsBy') === 'tool' ? 'tool' : 'tp'; w._upd(); w.hidden = false; setTimeout(() => w.querySelector('#gcsGo').focus(), 30);
}
function gcSplitGroups(inc, byTool) {
  const all = S.tps.filter(t => (inc || t.visible) && !t.err && t.moves && t.moves.length), L = all.filter(t => t.face !== 2).concat(all.filter(t => t.face === 2)), G = [];
  for (const t of L) { const g = G[G.length - 1]; if (byTool && g && g.tps[0].toolId === t.toolId && (g.tps[0].face === 2) === (t.face === 2)) g.tps.push(t); else G.push({ tps: [t] }); }
  const ex = gcExt(), base = projBase() || 'programme-copo', two = all.some(t => t.face === 2), nd = Math.max(2, String(G.length).length);
  G.forEach((g, i) => { const t0 = g.tps[0], tool = S.tools.find(x => x.id === t0.toolId), tl = tool ? 'T' + (tool.num || '') + '-' + trTypo(tr(tool.name)) : ''; /* nom de la fraise dans la langue de l'interface (les noms de la bibliothèque sont en français) */
    g.name = fnSafe([base, String(i + 1).padStart(nd, '0'), two ? 'F' + (t0.face === 2 ? 2 : 1) : '', byTool ? '' : trTypo(tr(t0.name)), tl].filter(Boolean).join('_')) + (ex ? '.' + ex : ''); });
  return G;
}
function zipStore(files) { // ZIP sans compression (lisible partout)
  const CT = gcSplitGroups.crc || (gcSplitGroups.crc = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })());
  const D0 = new Date(), dt = (D0.getHours() << 11) | (D0.getMinutes() << 5) | (D0.getSeconds() >> 1), dd = ((D0.getFullYear() - 1980) << 9) | ((D0.getMonth() + 1) << 5) | D0.getDate(), crc = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CT[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }, enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const f of files) { const nm = enc.encode(f.name), data = enc.encode(f.text), c = crc(data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, c, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(h.buffer), nm, data); const cd = new DataView(new ArrayBuffer(46)); cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true); cd.setUint16(12, dt, true); cd.setUint16(14, dd, true); cd.setUint32(16, c, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true); cd.setUint16(28, nm.length, true); cd.setUint32(42, off, true);
    cen.push(new Uint8Array(cd.buffer), nm); off += 30 + nm.length + data.length; }
  const cl = cen.reduce((a, u) => a + u.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cl, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
async function gcSplitSave(inc, byTool) {
  const G = gcSplitGroups(inc, byTool); if (!G.length) return toast(tr('Aucun parcours calculé à enregistrer.'));
  const Z = tileZones(S.stock), files = []; /* zones (issue 58) : chaque fichier pour chaque zone, suffixe _Z1, _Z2… ; pas de fichier vide */
  const pinsDone = new Set(); /* goupilles : percées dans le premier fichier de chaque zone seulement */
  for (const z of (Z || [null])) for (const g of G) { const P = z ? gcPrep(g.tps, S.stock, S.tools, machineEff(), z.i, pinsDone.has(z.i)) : gcPrepUI(g.tps); if (z && P.some(t => t.id === '_pins')) pinsDone.add(z.i); if (!P.some(t => t.moves && t.moves.length)) continue; files.push({ name: z ? 'Z' + String(z.i + 1).padStart(String(Z.length).length, '0') + '_' + g.name : g.name, text: makeGcode(P, S.tools, S.stock, machineEff()) }); }
  if (!files.length) return toast(tr('Aucun parcours calculé à enregistrer.'));
  if (window.showDirectoryPicker && !window.claude) {
    let dir; try { dir = await window.showDirectoryPicker({ id: 'copo-gcode', mode: 'readwrite', startIn: 'documents' }); } catch (e) { return; }
    try { for (const f of files) { const h = await dir.getFileHandle(f.name, { create: true }), wr = await h.createWritable(); await wr.write(f.text); await wr.close(); } toast(trf('{n} fichier(s) G-code enregistré(s) dans « {d} ».', { n: files.length, d: dir.name })); }
    catch (e) { toast(tr('Enregistrement impossible dans ce dossier.') + ' ' + (e && e.message || '')); }
    return; }
  await saveFile(fnSafe((projBase() || 'programme-copo') + '_G-code') + '.zip', zipStore(files), 'ZIP');
}
// outils du programme, dans l'ordre d'usinage, avec leur numéro T modifiable pour ce projet (issue 43)
function gcUsedTools(tps) { const out = []; for (const tp of tps) { const t = S.tools.find(x => x.id === tp.toolId); if (t && !out.includes(t)) out.push(t); } return out; }
function gcToolsRender(tps) { const blk = $('#gcToolsBlk'), box = $('#gcTools'); if (!blk || !box) return; const L = gcUsedTools(tps); blk.hidden = !L.length; if (!L.length) { box.innerHTML = ''; return; }
  if (box.contains(document.activeElement)) return; /* saisie en cours : on ne reconstruit pas sous les doigts */
  const cnt = new Map(); for (const t of L) { const n = +t.num || 1; cnt.set(n, (cnt.get(n) || 0) + 1); } const carv = S.machine.post === 'vp_carvera_mm';
  box.innerHTML = L.map(t => { const n = +t.num || 1, w = cnt.get(n) > 1 ? tr('même numéro qu’un autre outil') : carv && n > 6 ? tr('hors du changeur de la Carvera (T1 à T6)') : '';
    return '<div class="gct' + (w ? ' bad' : '') + '"><label>T<input type="number" min="1" max="999" step="1" data-tid="' + t.id + '" value="' + n + '" aria-label="' + escHtml(trf('Numéro d’outil de {n}', { n: t.name })) + '"></label><span class="nm">' + escHtml(t.name) + '</span>' + (w ? '<span class="w">⚠ ' + escHtml(w) + '</span>' : '') + '</div>'; }).join(''); }
function gcNumSet(t, n) { n = Math.round(+n); if (!(n >= 1) || n > 999) return false; if (+t.num === n && t.numSet) return false; t.num = n; t.numSet = true; return true; }
function gcNumApply() { commit(false); gcDirty = true; const ae = document.activeElement; if (ae && $('#gcTools').contains(ae)) ae.blur(); renderGcode(); }
$('#gcTools').addEventListener('change', e => { const i = e.target.closest('input[data-tid]'); if (!i) return; const t = S.tools.find(x => x.id === i.dataset.tid); if (t && gcNumSet(t, i.value)) gcNumApply(); else i.value = +t.num || 1; });
function gcNumAuto() { let ch = false; gcUsedTools(gcTps()).forEach((t, k) => { if (gcNumSet(t, k + 1)) ch = true; }); if (ch) { gcNumApply(); toast(tr('Outils numérotés dans l’ordre d’usinage.')); } }
function gcExtRender() { const d = $('#gcExtDef'), s = $('#gcExtSel'); if (!d || !s) return; const pe = gcPostExt(); d.textContent = trf('Celle du post-processeur ({e})', { e: pe ? '.' + pe : tr('aucune') }); if (document.activeElement !== s) s.value = S.machine.extOv || ''; }
$('#gcExtSel').addEventListener('change', e => { S.machine.extOv = e.target.value; commit(false); gcExtRender(); });
function renderGcode() { if (!gcDirty) return; const tps = gcTps(); gcToolsRender(tps); gcExtRender(); tlRender(); const g = makeGcode(gcPrepUI(tps), S.tools, S.stock, machineEff()); $('#gcOut').value = g; const lines = g.split('\n').length - 1, tot = tps.reduce((a, t) => a + ((t.stats && t.stats.min) || 0), 0); $('#gcStats').textContent = lines + ' lignes · ' + fmtTime(tot) + gcNumWarn(tps) + gcTcWarn(tps) + (vpJetWarn() && S.tps.some(t => t.visible && (t.type === 'profile' || t.type === 'pocket') && (t.p.entry || 'plunge') !== 'plunge') ? ' · ⚠ ' + vpJetWarn() : ''); gcDirty = false; }



/* ---------- origines de travail et pièce plus grande que la machine (issue 58, 1.674) : interface ---------- */
const advOn = () => LS.get('copo.adv') === '1';
function advSync() { const used = orgList(S.stock).length > 0 || tileOn(S.stock), show = advOn() || used;
  for (const id of ['#orgSec', '#tileSec']) { const e = $(id); if (e) e.hidden = !show; } const r = $('#fOrgRow'); if (r) r.hidden = !(advOn() || orgList(S.stock).length); }
const WCS = ['G54', 'G55', 'G56', 'G57', 'G58', 'G59'];
function orgRender() { const box = $('#orgList'); if (!box) return; advSync(); const st = S.stock, L = orgList(st), c1 = orgCode(st, '');
  const dup = c => c && (L.filter(o => o.wcs === c).length + (c1 === c ? 1 : 0)) > 1;
  box.innerHTML = '<div class="orgrow o1"><b>O1</b><span>' + escHtml(tr('Origine du projet')) + '</span><span class="oc">' + (c1 || escHtml(tr('sans code'))) + '</span></div>'
    + L.map(o => '<div class="orgrow" data-id="' + o.id + '"><input class="onm" type="text" maxlength="12" aria-label="' + escHtml(tr('Nom de l’origine')) + '"><label>X<input type="number" data-u="len" step="0.1" data-k="dx" aria-label="' + escHtml(tr('Décalage X depuis O1')) + '"></label><label>Y<input type="number" data-u="len" step="0.1" data-k="dy" aria-label="' + escHtml(tr('Décalage Y depuis O1')) + '"></label>'
      + '<select data-k="wcs" aria-label="' + escHtml(tr('Code de l’origine')) + '"><option value="">' + escHtml(tr('Pause (à refaire à la main)')) + '</option>' + WCS.map(c => '<option' + (c === 'G54' ? ' disabled' : '') + '>' + c + '</option>').join('') + '</select><button type="button" class="iconbtn odel" aria-label="' + escHtml(tr('Supprimer cette origine')) + '" title="' + escHtml(tr('Supprimer cette origine')) + '">×</button>'
      + (dup(o.wcs) ? '<span class="ow">⚠ ' + escHtml(tr('code déjà utilisé')) + '</span>' : '') + orgToolsHtml(o) + '</div>').join('');
  for (const o of L) { const row = box.querySelector('[data-id="' + o.id + '"]'); row.querySelector('.onm').value = o.name || ''; row.querySelector('[data-k="dx"]').value = +o.dx || 0; row.querySelector('[data-k="dy"]').value = +o.dy || 0; row.querySelector('[data-k="dx"]').disabled = row.querySelector('[data-k="dy"]').disabled = !!o.link; row.querySelector('[data-k="wcs"]').value = o.wcs || ''; }
  if (typeof uAttrs === 'function') uAttrs(box); }
function orgChanged() { commit(); gcDirty = true; orgRender(); renderForm(); draw(); if (curTab === 'gcode') renderGcode(); }
$('#orgList').addEventListener('change', e => { const row = e.target.closest('.orgrow[data-id]'); if (!row) return; const o = orgOf(S.stock, row.dataset.id); if (!o) return;
  if (e.target.classList.contains('onm')) o.name = e.target.value.trim().slice(0, 12) || o.name; else { const k = e.target.dataset.k; if (k === 'wcs') o.wcs = e.target.value; else if (k) o[k] = +e.target.value || 0; } orgChanged(); });
$('#orgList').addEventListener('click', e => { const b = e.target.closest('.odel'); if (!b) return; const id = b.closest('.orgrow').dataset.id; S.stock.orgs = orgList(S.stock).filter(o => o.id !== id); for (const t of S.tps) if (t.org === id) delete t.org; if (S.form && S.form.org === id) S.form.org = ''; orgChanged(); });
function orgAdd(quiet) { const L = S.stock.orgs = orgList(S.stock).slice(); let k = L.length + 2; while (L.some(o => o.name === 'O' + k)) k++; const used = new Set(L.map(o => o.wcs)); L.push({ id: uid(), name: 'O' + k, dx: 0, dy: 0, wcs: WCS.slice(1).find(c => !used.has(c)) || '' }); orgChanged(); if (!quiet) toast(tr('Origine ajoutée : placez-la (décalage depuis O1) puis choisissez-la dans les parcours concernés.')); }
function orgFormOpts() { const s = $('#fOrg'); if (!s) return; const L = orgList(S.stock), want = 'O1|' + L.map(o => o.id + ':' + o.name + ':' + o.wcs).join('|'); if (s.dataset.k === want) return; s.dataset.k = want;
  s.innerHTML = '<option value="">O1 · ' + escHtml(tr('origine du projet')) + '</option>' + L.map(o => '<option value="' + o.id + '">' + escHtml(o.name) + ' · ' + escHtml(o.wcs || tr('pause')) + '</option>').join(''); }
{ const rf0 = renderForm; renderForm = function () { orgFormOpts(); advSync(); if (S.form && S.form.org && !orgOf(S.stock, S.form.org)) S.form.org = ''; return rf0.apply(this, arguments); }; }

/* zones */
function tlGet() { return S.stock.tile || {}; }
function tlSet(p) { S.stock.tile = { ...tlGet(), ...p }; commit(); gcDirty = true; tlRender(); draw(); if (curTab === 'gcode') renderGcode(); }
function tlToolMax() { let d = 0; for (const t of S.tps) if (t.visible && !t.err) { const tl = S.tools.find(x => x.id === t.toolId); if (tl) d = Math.max(d, +tl.dia || 0); } return d || 6; }
function tlAutoLen(mode) { const M = S.machine, T = tlGet(), ov = +T.ov >= 0 && T.ov !== '' && T.ov != null ? +T.ov : 10, ax = mode === 'x' ? +M.areaX : +M.areaY, ax2 = +M.areaY; if (!(ax > 0)) return null; const m = tlToolMax() + 10; return { len: Math.max(10, Math.floor(ax - ov - m)), len2: mode === 'xy' && ax2 > 0 ? Math.max(10, Math.floor(ax2 - ov - m)) : undefined }; }
function tlPinDefaults(T) { const st = S.stock, d = +T.pins && +T.pins.d || 8; let lo = Infinity, hi = -Infinity; const ax = T.mode === 'x' ? 1 : 0, Lt = ax ? st.h : st.w;
  for (const t of S.tps) if (t.visible && !t.err && t.moves) for (const m of t.moves) if (m.g === 1 && m.x !== undefined) { const v = ax ? m.y : m.x; if (v < lo) lo = v; if (v > hi) hi = v; }
  const a = isFinite(lo) ? lo : Lt / 2, b = isFinite(hi) ? hi : Lt / 2, ok = a >= d + 4 && Lt - b >= d + 4; return { pos: ok ? [a / 2, (Lt + b) / 2].map(v => Math.round(v)) : [Math.round(d), Math.round(Lt - d)], ok }; }
function tlRender() { const sec = $('#tileSec'); if (!sec) return; advSync(); const T = tlGet(), on = tileOn(S.stock), mode = T.on ? T.mode : '';
  $('#tlMode').value = mode || ''; $('#tlBody').hidden = !T.on; $('#tlLen2Row').hidden = mode !== 'xy'; $('#tlLenL').firstChild.textContent = tr(mode === 'xy' ? 'Largeur de tuile (mm)' : 'Longueur de zone (mm)');
  for (const [id, v] of [['#tlLen', T.len], ['#tlLen2', T.len2], ['#tlOv', T.ov]]) { const e = $(id); if (document.activeElement !== e) e.value = v ?? ''; }
  $('#tlSmall').checked = !!T.small1st; $('#tlPinsBox').hidden = mode === 'xy'; const P = T.pins || {}; $('#tlPins').checked = !!P.on; $('#tlPinsF').hidden = !P.on;
  $('#tlPinPosL').firstChild.textContent = tr(mode === 'x' ? 'Positions Y (mm)' : 'Positions X (mm)');
  for (const [id, v] of [['#tlPinD', P.d], ['#tlPinSp', P.spoil], ['#tlPinAt', P.at || '']]) { const e = $(id); if (document.activeElement !== e) e.value = v ?? ''; }
  { const e = $('#tlPinPos'); if (document.activeElement !== e) e.value = (P.pos || []).map(v => fr(+v / uK('len'), 2)).join(' ; '); }
  { const s = $('#tlPinTool'), mills = S.tools.filter(t => t.type === 'flat' || t.type === 'drill'); s.innerHTML = mills.map(t => '<option value="' + t.id + '">' + escHtml(t.name) + '</option>').join(''); s.value = mills.some(t => t.id === P.toolId) ? P.toolId : (mills[0] ? mills[0].id : ''); }
  const Z = on ? tileZones(S.stock) : null, info = $('#tlInfo'), list = $('#tlList'), zs = $('#gcZone'), zr = $('#gcZoneRow');
  zr.hidden = !Z; if (Z) { const cur = Math.min(+S.ui.gcZone || 0, Z.length - 1); S.ui.gcZone = cur; const want = Z.map(z => z.i).join(','); if (zs.dataset.k !== want) { zs.dataset.k = want; zs.innerHTML = Z.map(z => '<option value="' + z.i + '">' + escHtml(trf('Zone {i} sur {n}', { i: z.i + 1, n: z.n })) + '</option>').join(''); } zs.value = String(cur); }
  if (!Z) { info.textContent = T.on ? tr('Indiquez la longueur de zone.') : ''; list.innerHTML = ''; return; }
  const M = S.machine, ov = Math.max(0, +T.ov || 0), D = tlToolMax(), need = (mode === 'xy' ? Math.max(...Z.map(z => (Math.min(z.A.x1, S.stock.w) - z.sx))) : Math.max(...Z.map(z => mode === 'y' ? Math.min(z.A.y1, S.stock.h) - z.sy : Math.min(z.A.x1, S.stock.w) - z.sx))) + D,
    pinNeed = Math.max(0, ...Z.flatMap(z => z.pins.map(p => (mode === 'y' ? p.y - z.sy : p.x - z.sx) + (+(T.pins || {}).d || 8) / 2))), axL = mode === 'x' || mode === 'xy' ? +M.areaX : +M.areaY, tot = Math.max(need, pinNeed);
  info.innerHTML = escHtml(trf('{n} zones. Course nécessaire dans le sens du défilement : {c} mm (zone, recouvrement et fraise de {d} mm).', { n: Z.length, c: fr(tot, 0), d: fr(D, 1) }))
    + (axL > 0 && tot > axL + 1e-6 ? ' <b class="warn">⚠ ' + escHtml(trf('Plus que la course de la machine ({a} mm) : réduisez la longueur de zone.', { a: fr(axL, 0) })) + '</b>' : '')
    + (T.pins && T.pins.on && mode !== 'xy' && !(T.pins.pos || []).length ? ' <b class="warn">⚠ ' + escHtml(tr('Indiquez les positions des goupilles.')) + '</b>' : '');
  list.innerHTML = Z.map(z => '<li>' + escHtml(mode === 'xy' ? trf('Tuile colonne {c}, rangée {r} : X {x0} à {x1}, Y {y0} à {y1} mm', { c: z.ix + 1, r: z.iy + 1, x0: fr(Math.max(0, z.A.x0 - (z.ix ? ov : 0)), 0), x1: fr(z.A.x1, 0), y0: fr(Math.max(0, z.A.y0 - (z.iy ? ov : 0)), 0), y1: fr(z.A.y1, 0) })
    : z.i === 0 ? tr('Zone 1 : brut à sa place de départ') : trf('Zone {i} : faire glisser le brut de {d} mm vers {s} (total {t} mm), sans refaire l’origine XY', { i: z.i + 1, d: fr(mode === 'y' ? z.dy : z.dx, 1), s: mode === 'y' ? tr('l’avant (−Y)') : tr('la gauche (−X)'), t: fr(mode === 'y' ? z.sy : z.sx, 1) })) + (z.pins.length ? ' · ' + escHtml(trf('{n} trou(s) de goupille', { n: z.pins.length })) : '') + '</li>').join(''); }
$('#tlMode').addEventListener('change', e => { const m = e.target.value, T = tlGet(); if (!m) return tlSet({ on: false });
  const p = { on: true, mode: m, ov: T.ov ?? 10 }; if (!(+T.len > 0) || T.mode !== m) { const a = tlAutoLen(m); if (a) { p.len = a.len; if (a.len2) p.len2 = a.len2; } else { p.len = Math.round((m === 'x' ? S.stock.w : S.stock.h) / 2); if (m === 'xy') p.len2 = Math.round(S.stock.h / 2); toast(tr('Course de la machine inconnue : indiquez la longueur de zone (ou la course dans Projet › Machine).')); } }
  tlSet(p); });
for (const [id, k] of [['#tlLen', 'len'], ['#tlLen2', 'len2'], ['#tlOv', 'ov']]) $(id).addEventListener('change', e => tlSet({ [k]: e.target.value === '' ? '' : Math.max(0, +e.target.value) }));
$('#tlSmall').addEventListener('change', e => tlSet({ small1st: e.target.checked }));
$('#tlPins').addEventListener('change', e => { const T = tlGet(), P = { d: 8, spoil: 6, ...(T.pins || {}), on: e.target.checked }; if (P.on && !(P.pos || []).length) { const dft = tlPinDefaults({ ...T, pins: P }); P.pos = dft.pos; if (!dft.ok) toast(tr('Pas assez de chute autour du dessin pour les goupilles : vérifiez leurs positions (ou agrandissez le brut).')); } tlSet({ pins: P }); });
for (const [id, k] of [['#tlPinD', 'd'], ['#tlPinSp', 'spoil'], ['#tlPinAt', 'at']]) $(id).addEventListener('change', e => tlSet({ pins: { ...(tlGet().pins || {}), [k]: e.target.value === '' ? '' : Math.max(0, +e.target.value) } }));
$('#tlPinPos').addEventListener('change', e => tlSet({ pins: { ...(tlGet().pins || {}), pos: e.target.value.split(/[;\s]+/).filter(v => v !== '').map(v => +String(v).replace(',', '.')).filter(v => isFinite(v)).map(v => v * uK('len')) } }));
$('#tlPinTool').addEventListener('change', e => tlSet({ pins: { ...(tlGet().pins || {}), toolId: e.target.value } }));
$('#gcZone').addEventListener('change', e => { S.ui.gcZone = +e.target.value || 0; gcDirty = true; renderGcode(); draw(); });
{ const c = $('#cfgAdv'); if (c) { c.checked = advOn(); c.addEventListener('change', () => { LS.set('copo.adv', c.checked ? '1' : '0'); advSync(); orgRender(); tlRender(); renderForm(); }); } }
function gcPrepUI(tps) { return gcPrep(tps, S.stock, S.tools, machineEff(), S.ui.gcZone); }
/* 2D : origines O2… et zones (limites, recouvrement, goupilles) */
function drawZonesOrgs(C) { orgSync(); const st = S.stock, L = orgList(st), [Ox, Oy] = originOf(st);
  if (L.length) { ctx.save(); ctx.lineWidth = 1.5; ctx.font = '600 11px ' + C.mono; for (const o of L) { const X = sx(Ox + (+o.dx || 0)), Y = sy(Oy + (+o.dy || 0)); ctx.strokeStyle = C.pk; ctx.beginPath(); ctx.moveTo(X - 7, Y); ctx.lineTo(X + 7, Y); ctx.moveTo(X, Y - 7); ctx.lineTo(X, Y + 7); ctx.stroke(); ctx.beginPath(); ctx.arc(X, Y, 3, 0, 7); ctx.fillStyle = C.pk; ctx.fill(); ctx.fillStyle = C.draw; ctx.fillText(o.name + (o.wcs ? ' ' + o.wcs : ''), X + 6, Y - 6); } ctx.restore(); }
  const Z = tileZones(st); if (!Z) return; const T = st.tile, ov = Math.max(0, +T.ov || 0), cur = Math.min(+S.ui.gcZone || 0, Z.length - 1); ctx.save();
  const X0 = sx(0), X1 = sx(st.w), Y0 = sy(0), Y1 = sy(st.h);
  ctx.fillStyle = 'rgba(255,90,90,.16)'; const xs = [...new Set(Z.map(z => z.A.x0))].filter(v => v > 0), ys = [...new Set(Z.map(z => z.A.y0))].filter(v => v > 0);
  for (const a of xs) ctx.fillRect(sx(a - ov), Y1, ov * S.view.s, Y0 - Y1); for (const a of ys) ctx.fillRect(X0, sy(a), X1 - X0, ov * S.view.s);
  ctx.strokeStyle = '#e8b800'; ctx.lineWidth = 1.5; ctx.setLineDash([8, 5]); ctx.beginPath(); for (const a of xs) { ctx.moveTo(sx(a), Y1); ctx.lineTo(sx(a), Y0); } for (const a of ys) { ctx.moveTo(X0, sy(a)); ctx.lineTo(X1, sy(a)); } ctx.stroke(); ctx.setLineDash([]);
  const z = Z[cur]; if (curTab === 'gcode' && z) { ctx.strokeStyle = C.acc; ctx.lineWidth = 2; const a = z.R; ctx.strokeRect(sx(Math.max(0, a.x0)), sy(Math.min(st.h, a.y1)), (Math.min(st.w, a.x1) - Math.max(0, a.x0)) * S.view.s, (Math.min(st.h, a.y1) - Math.max(0, a.y0)) * S.view.s); }
  ctx.font = '600 12px ' + C.mono; ctx.fillStyle = '#c89a00'; for (const z of Z) ctx.fillText('Z' + (z.i + 1), sx(z.A.x0) + 6, sy(z.A.y0) - 6);
  ctx.strokeStyle = C.draw; ctx.lineWidth = 1.2; const d = +(T.pins || {}).d || 8; for (const z of Z) for (const p of z.pins) { ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), Math.max(3, d / 2 * S.view.s), 0, 7); ctx.stroke(); }
  ctx.restore(); }

/* 1.722 (issue 98) : fraise de forme : profil pris d'un vecteur ouvert (moitié droite, axe à gauche, pointe en bas) */
function libProfFrom(sh) { const P = sh.pts.map(q => [q[0], q[1]]); let x0 = Infinity, y0 = Infinity; for (const q of P) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); } let L = P.map(q => [+(q[0] - x0).toFixed(4), +(q[1] - y0).toFixed(4)]);
  if (L[0][1] > L[L.length - 1][1]) L.reverse(); /* de la pointe vers le haut */ if (L.length > 200) { const st = (L.length - 1) / 199; L = Array.from({ length: 200 }, (_, k) => L[Math.round(k * st)]); } return L; }
function libProfShow(t) { const svg = $('#libProfPrev'), inf = $('#libProfInfo'); if (!svg || !inf) return; const P = Array.isArray(t.prof) && t.prof.length > 1 ? t.prof : null;
  if (!P) { svg.innerHTML = ''; inf.textContent = tr('Aucun profil : la fraise est simulée comme une fraise droite.'); return; }
  let rm = 0, zm = 0; for (const [r, z] of P) { rm = Math.max(rm, r); zm = Math.max(zm, z); } const k = Math.min(45 / Math.max(rm, 1e-6), 54 / Math.max(zm, 1e-6)), X = r => 50 + r * k, Y = z => 57 - z * k;
  const half = P.map(q => X(q[0]).toFixed(1) + ',' + Y(q[1]).toFixed(1)).join(' '), mir = P.slice().reverse().map(q => (100 - X(q[0])).toFixed(1) + ',' + Y(q[1]).toFixed(1)).join(' ');
  svg.innerHTML = '<polygon points="' + half + ' ' + mir + '" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1"/><line x1="50" y1="2" x2="50" y2="59" stroke="currentColor" stroke-dasharray="2 2" stroke-opacity=".5"/>';
  inf.textContent = trf('Profil : {n} points, Ø {d} mm, hauteur {h} mm, Ø du bas {b} mm (sert au décalage du profil)', { n: P.length, d: fr(2 * rm, 2), h: fr(zm, 2), b: fr(2 * toolOffR({ type: 'form', dia: 2 * rm, prof: P }), 2) }); }
function libProfPick() { const t = libTool(libSel); if (!t || t.type !== 'form') return; const sh = selShapes().find(s => !s.closed && s.pts && s.pts.length > 1) || selShapes().find(s => s.pts && s.pts.length > 1);
  if (!sh) return toast(tr('Sélectionnez d’abord un vecteur ouvert : la moitié droite du profil, axe à gauche, pointe en bas.'));
  const P = libProfFrom(sh); let rm = 0; for (const q of P) rm = Math.max(rm, q[0]); if (!(rm > 0.05)) return toast(tr('Ce vecteur n’a pas de largeur : dessinez la moitié du profil, de l’axe vers l’extérieur.'));
  const auto = t.name === libToolName(t); t.prof = P; t.dia = +(2 * rm).toFixed(3); if (auto) t.name = libToolName(t); libChanged(t); libRender(); toast(trf('Profil enregistré : Ø {d} mm.', { d: fr(t.dia, 2) })); }

/* 1.723 (issue 99) : fraise par défaut des nouveaux parcours, gardée dans le projet (et donc dans ses modèles) */
{ const dt = document.getElementById('libDefTool'); if (dt) dt.addEventListener('change', () => { const t = libTool(libSel); if (!t) return; if (dt.checked) { S.stock.defTool = t.id; S.stock.defToolSpec = { type: t.type, dia: +t.dia }; toast(trf('« {n} » sera la fraise des nouveaux parcours de ce projet. Enregistrez-le comme modèle pour la garder dans vos nouveaux documents.', { n: t.name })); } else { delete S.stock.defTool; delete S.stock.defToolSpec; toast(tr('Fraise par défaut : de nouveau la fraise droite de 6 mm, ou la première de la liste.')); } commit(false); libRender(); }); }

/* 1.726 (issue 99) : outils effacés de la bibliothèque, retenus (type, diamètre, nom) pour ne pas les recréer à partir d'un projet ou d'un modèle */
function libForget(t) { if (!t) return; LIB.gone = (LIB.gone || []).filter(g => !(g.type === t.type && Math.abs(g.dia - t.dia) < 1e-3 && g.name === t.name)); LIB.gone.push({ type: t.type, dia: +t.dia, name: t.name }); if (LIB.gone.length > 500) LIB.gone.splice(0, LIB.gone.length - 500); }
function libGone(pt) { return (LIB.gone || []).some(g => g.type === pt.type && Math.abs(g.dia - pt.dia) < 1e-3 && (g.name === pt.name || g.name === libToolName(pt))); }

// ---------- 1.735 (issue 99) : parcours enregistrés. Clic droit sur un parcours › « Enregistrer ce parcours… » garde tous ses
// réglages (sans les formes) ; « Parcours enregistrés » (onglet Parcours) les montre en tuiles : un clic ouvre le formulaire rempli
// pour les formes sélectionnées. Gardés dans le navigateur pour tous les projets (copo.tpSaved), donc aussi dans les .copoconf.
const TPSV_DROP = ['name', 'tabPts', 'restFrom', 'rlItems', 'rlIgnore', 'rlFrom', 'clrTools', 'clrExt', 'ilId'], TPSV_TOOLS = ['toolId', 'roughTool', 'restTool', 'clrTool'];
function tpsvAll() { try { const a = JSON.parse(LS.get('copo.tpSaved') || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
function tpsvPut(a) { LS.set('copo.tpSaved', JSON.stringify(a)); tpsvBtn(); }
function tpsvSpec(id) { const t = S.tools.find(x => x.id === id); if (!t) return null; return { type: t.type, dia: +t.dia, angle: +t.angle || 0, name: t.name, libId: t.libId || '', flat: +t.flat || 0, tipR: +t.tipR || 0 }; }
function tpsvTool(sp) { if (!sp) return null; const same = t => t.type === sp.type && Math.abs(+t.dia - sp.dia) < 0.01 && Math.abs((+t.angle || 0) - sp.angle) < 0.1 && Math.abs((+t.flat || 0) - (sp.flat || 0)) < 0.01 && Math.abs((+t.tipR || 0) - (sp.tipR || 0)) < 0.01;
  let t = (sp.libId && S.tools.find(x => x.libId === sp.libId)) || S.tools.find(x => x.name === sp.name && same(x)) || S.tools.find(same); if (t) return t;
  const L = (sp.libId && libTool(sp.libId)) || LIB.tools.find(x => libToolName(x) === sp.name && same(x)) || LIB.tools.find(same); return L ? libToProject(L, projMat()) : null; }
function tpsvCan(tp) { return !tp.vclrOf && !(tp.p && tp.p.ilId) && tp.type !== 'inlay'; }
function tpsvSave(tp) { if (!tpsvCan(tp)) { toast(tr('Ce parcours fait partie d’un ensemble (incrustation, dégagement) : il ne peut pas être enregistré seul.')); return; }
  const nm = ((window.prompt && window.prompt(tr('Nom du parcours enregistré'), tp.name)) || '').trim(); if (!nm) return;
  const p = clone(tp.p); for (const k of TPSV_DROP) delete p[k]; const tools = {}; for (const k of TPSV_TOOLS) { const id = k === 'toolId' ? tp.toolId : p[k]; if (id) tools[k] = tpsvSpec(id); delete p[k]; }
  const a = tpsvAll(), old = a.findIndex(x => x.name === nm), e = { id: old >= 0 ? a[old].id : uid(), name: nm, type: tp.type, face: tp.face === 2 ? 2 : 1, p, tools, at: Date.now() };
  if (old >= 0) { if (!confirm(trf('Un parcours enregistré s’appelle déjà « {n} ». Le remplacer ?', { n: nm }))) return; a[old] = e; } else a.push(e);
  tpsvPut(a); toast(trf('Parcours « {n} » enregistré : bouton « Parcours enregistrés » de l’onglet Parcours.', { n: nm })); if (!$('#tpsvWin').hidden) tpsvRender(); }
function tpsvUse(e) { tpNew(e.type); const F = S.form, miss = [];
  Object.assign(F, allowNorm({ ...F, ...clone(e.p) }), { type: e.type, name: '', face: String(e.face === 2 ? 2 : 1) });
  for (const k of TPSV_TOOLS) { if (!e.tools || !e.tools[k]) continue; const t = tpsvTool(e.tools[k]); if (t) F[k] = t.id; else if (k === 'toolId') miss.push(e.tools[k].name); }
  fwClose('tpsvWin'); renderTools(); renderForm(); renderTpList(); draw(); fwOpen('tpWin');
  if (miss.length) toast(trf('La fraise « {n} » n’est plus dans la bibliothèque : choisissez-en une autre.', { n: miss[0] })); }
function tpsvRender() { const box = $('#tpsvList'), a = tpsvAll(); if (!box) return; box.innerHTML = '';
  $('#tpsvEmpty').hidden = a.length > 0; $('#tpsvHelp').hidden = !a.length; /* 1.738 : vide, l'aide n'est dite qu'une fois */
  for (const e of a) { const b = document.createElement('button'); b.type = 'button'; b.className = 'tpsv-t'; const sp = e.tools && e.tools.toolId;
    b.innerHTML = (ICO['type_' + e.type] || ICO.type_profile || '') + '<b></b><small></small>'; b.querySelector('b').textContent = e.name; b.querySelector('small').textContent = (sp ? sp.name : '') + (e.p && e.p.depth !== undefined && e.p.depth !== '' && e.type !== 'vcarve' ? ' · ' + fr(+e.p.depth, 1) + ' mm' : '');
    b.title = tr('Ouvrir ce parcours pour les formes sélectionnées (clic droit : renommer, supprimer)'); b.onclick = () => tpsvUse(e);
    b.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); cmOpen([
      { label: 'Ouvrir', fn: () => tpsvUse(e) },
      { label: 'Renommer', kbd: 'F2', fn: () => { const n = ((window.prompt && window.prompt(tr('Nom du parcours enregistré'), e.name)) || '').trim(); if (!n) return; const L = tpsvAll(), x = L.find(y => y.id === e.id); if (x) { x.name = n; tpsvPut(L); tpsvRender(); } } },
      '-', { label: 'Supprimer', ico: 'del', danger: true, fn: () => { tpsvPut(tpsvAll().filter(y => y.id !== e.id)); tpsvRender(); } }], ev.clientX, ev.clientY, e.name); });
    box.appendChild(b); } }
function tpsvBtn() { const b = $('#tpsvOpen'); if (b) { const n = tpsvAll().length; b.querySelector('small').textContent = n ? '(' + n + ')' : ''; } }
(function tpsvInit() { const b = $('#tpsvOpen'); if (!b) return; b.onclick = () => { tpsvRender(); fwOpen('tpsvWin'); }; /* 1.738 : à côté du panneau, plus par-dessus le bouton */ $('#tpsvX').onclick = () => fwClose('tpsvWin'); tpsvBtn(); })();

// 1.773 (issue 133) : courbe de profondeur d'une cannelure — vecteur ouvert lu de gauche à droite ; point le plus bas = profondeur demandée (1), le plus haut = surface (0) ; 201 valeurs
function flCurveF(s) { const P = s && s.pts; if (!P || P.length < 2) return null; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const q of P) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } if (x1 - x0 < 1e-6) return null;
  const N = 201, f = new Array(N).fill(null), segs = s.closed ? P.concat([P[0]]) : P; for (let k = 0; k < N; k++) { const x = x0 + (x1 - x0) * k / (N - 1); let lo = Infinity; for (let i = 1; i < segs.length; i++) { const a = segs[i - 1], b = segs[i]; if ((x - a[0]) * (x - b[0]) > 0) continue; const y = Math.abs(b[0] - a[0]) < 1e-12 ? Math.min(a[1], b[1]) : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); lo = Math.min(lo, y); } if (lo < Infinity) f[k] = y1 - y0 > 1e-9 ? (y1 - lo) / (y1 - y0) : 1; } // le plus bas des passages : sûreté
  for (let k = 0; k < N; k++) if (f[k] == null) { let a = k, b = k; while (a >= 0 && f[a] == null) a--; while (b < N && f[b] == null) b++; f[k] = a < 0 ? f[b] : b >= N ? f[a] : f[a] + (f[b] - f[a]) * (k - a) / (b - a); }
  return f.map(v => Math.round(Math.max(0, Math.min(1, v)) * 1e4) / 1e4); }
function flCurveSync(tp) { const c = tp && tp.type === 'flute' && tp.p && tp.p.flCurve; if (!c || !c.id) return; const s = shapeById(c.id); if (!s) return; const f = flCurveF(s); if (f && JSON.stringify(f) !== JSON.stringify(c.f)) { c.f = f; tp.stale = true; } } // le vecteur de la courbe a changé : la cannelure suit
function flCurveUi() { const F = S.form, row = $('#flCurveRow'); if (!row || !F || F.type !== 'flute') return; const c = F.flCurve && Array.isArray(F.flCurve.f) ? F.flCurve : null;
  $('#flCurveDel').disabled = !c; for (const k of ['flRamp', 'flShape', 'flEnds']) document.querySelectorAll('#tpForm [data-f="' + k + '"]').forEach(el => { el.disabled = !!c; });
  const fig = $('#flCurveFig'); fig.innerHTML = c ? '<line x1="4" y1="6" x2="116" y2="6" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="2 2"/><polyline fill="none" stroke="var(--accent)" stroke-width="2" points="' + c.f.map((v, i) => (4 + 112 * i / (c.f.length - 1)).toFixed(1) + ',' + (6 + 24 * v).toFixed(1)).join(' ') + '"/><line x1="4" y1="30" x2="116" y2="30" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="2 2"/>' : '<text x="60" y="22" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">' + escHtml(tr('aucune : rampes ci-dessus')) + '</text>'; }
document.getElementById('flCurveUse').addEventListener('click', () => { const L = [...S.sel].map(shapeById).filter(s => s && !s.closed); if (L.length !== 1) return toast(tr('Sélectionnez un seul vecteur ouvert : la courbe de profondeur.')); const f = flCurveF(L[0]); if (!f) return toast(tr('Cette courbe n’a pas de largeur : dessinez-la de gauche à droite.'));
  S.form.flCurve = { id: L[0].id, f }; S.sel.delete(L[0].id); renderSel(); draw(); flCurveUi(); toast(tr('Courbe de profondeur choisie. Sélectionnez les lignes à canneler (la courbe n’est pas usinée), puis appliquez.')); });
document.getElementById('flCurveDel').addEventListener('click', () => { delete S.form.flCurve; flCurveUi(); });
