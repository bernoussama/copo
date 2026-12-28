// ---------- 1.756 : placer les origines de travail — sur un point de la sélection (grille 3 × 3), d'un clic dans la vue (avec accroche), par clic droit, et attachées à une forme ----------
var ORGPICK = null; // { id } : le prochain clic dans la vue 2D place cette origine ({ id: null } : en crée une)
const ORG_ANC = [['tl', 'Coin haut gauche'], ['tc', 'Milieu haut'], ['tr', 'Coin haut droit'], ['ml', 'Milieu gauche'], ['mc', 'Centre'], ['mr', 'Milieu droit'], ['bl', 'Coin bas gauche'], ['bc', 'Milieu bas'], ['br', 'Coin bas droit']];
const orgLc = t => LANG === 'de' ? t : t.toLowerCase();
function orgAncPt(b, a) { return [a[1] === 'l' ? b.x0 : a[1] === 'r' ? b.x1 : (b.x0 + b.x1) / 2, a[0] === 'b' ? b.y0 : a[0] === 't' ? b.y1 : (b.y0 + b.y1) / 2]; }
const orgSelBox = () => { const ss = selShapes(); if (ss.length) { const b = bbox(ss); return { x0: b.x0, y0: b.y0, x1: b.x0 + b.w, y1: b.y0 + b.h, sel: ss }; } const st = S.stock; return { x0: 0, y0: 0, x1: st.w, y1: st.h, sel: null }; };
function orgSetAt(o, p) { const [Ox, Oy] = originOf(S.stock); o.dx = +(p[0] - Ox).toFixed(4); o.dy = +(p[1] - Oy).toFixed(4); }
function orgNew(p, quiet) { orgAdd(true); const L = orgList(S.stock), o = L[L.length - 1]; if (p) orgSetAt(o, p); orgChanged(); if (!quiet) toast(trf('Origine {n} placée en X {x}, Y {y} (depuis O1).', { n: o.name, x: fr(o.dx, 2), y: fr(o.dy, 2) })); return o; }
// origine attachée : elle suit le point choisi de ses vecteurs quand ils bougent
function orgSync() { let ch = false; for (const o of orgList(S.stock)) { if (!o.link) continue; const ss = (o.link.ids || []).map(shapeById).filter(Boolean); if (!ss.length) { delete o.link; ch = true; continue; } const b = bbox(ss), p = orgAncPt({ x0: b.x0, y0: b.y0, x1: b.x0 + b.w, y1: b.y0 + b.h }, o.link.a || 'bl'), [Ox, Oy] = originOf(S.stock), dx = +(p[0] - Ox).toFixed(4), dy = +(p[1] - Oy).toFixed(4); if (dx !== +o.dx || dy !== +o.dy) { o.dx = dx; o.dy = dy; ch = true; } }
  if (ch) { gcDirty = true; const box = $('#orgList'); if (box && !box.contains(document.activeElement)) orgRender(); } return ch; }
function orgPickStart(id) { ORGPICK = { id: id || null }; if (S.ui.tool !== 'select') setTool('select'); toast(tr('Cliquez dans la vue 2D le point de l’origine : nœud, centre, milieu, coin du brut… (Échap : annuler).')); }
function orgPickAt(p) { const k = ORGPICK; ORGPICK = null; snapMark = null; const q = snap(p); if (!k) return; if (!k.id) { orgNew(q); return; } const o = orgOf(S.stock, k.id); if (!o) return; delete o.link; orgSetAt(o, q); orgChanged(); toast(trf('Origine {n} placée en X {x}, Y {y} (depuis O1).', { n: o.name, x: fr(o.dx, 2), y: fr(o.dy, 2) })); }
// outils de chaque ligne d'origine (ajoutés par orgRender)
function orgToolsHtml(o) { const lk = !!o.link, a = lk ? o.link.a : '';
  return '<div class="orgtools"><div class="ogrid ogsm" role="group" aria-label="' + escHtml(tr('Placer sur un point de la sélection (ou du brut)')) + '">' + ORG_ANC.map(([k, l]) => '<button type="button" data-oa="' + k + '" title="' + escHtml(tr(l)) + '" aria-label="' + escHtml(tr(l)) + '"' + (k === a ? ' aria-pressed="true"' : '') + '></button>').join('') + '</div>'
    + '<button type="button" class="iconbtn opick" title="' + escHtml(tr('Cliquer le point dans la vue 2D')) + '" aria-label="' + escHtml(tr('Cliquer le point dans la vue 2D')) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg></button>'
    + '<label class="chk olink" title="' + escHtml(tr('L’origine reste sur ce point des vecteurs sélectionnés quand on les déplace')) + '"><input type="checkbox" data-k="link"' + (lk ? ' checked' : '') + '> ' + escHtml(tr('Suivre la sélection')) + '</label>'
    + (lk ? '<span class="hint olkinfo">' + escHtml(trf('attachée à {n} vecteur(s)', { n: (o.link.ids || []).length })) + '</span>' : '') + '</div>'; }
$('#orgList').addEventListener('click', e => { const row = e.target.closest('.orgrow[data-id]'); if (!row) return; const o = orgOf(S.stock, row.dataset.id); if (!o) return;
  const ab = e.target.closest('[data-oa]'); if (ab) { const B = orgSelBox(), a = ab.dataset.oa; if (o.link && B.sel) o.link = { ids: B.sel.map(s => s.id), a }; else if (o.link) o.link.a = a; else orgSetAt(o, orgAncPt(B, a)); if (o.link) orgSync(); orgChanged(); toast(trf('Origine {n} : {p} {w}.', { n: o.name, p: orgLc(tr(ORG_ANC.find(x => x[0] === a)[1])), w: B.sel ? tr('de la sélection') : tr('du brut') })); return; }
  if (e.target.closest('.opick')) orgPickStart(o.id); });
$('#orgList').addEventListener('change', e => { if (e.target.dataset.k !== 'link') return; e.stopPropagation(); const row = e.target.closest('.orgrow[data-id]'), o = row && orgOf(S.stock, row.dataset.id); if (!o) return;
  if (e.target.checked) { const ss = selShapes(); if (!ss.length) { e.target.checked = false; return toast(tr('Sélectionnez d’abord les vecteurs que l’origine doit suivre.')); } const [Ox, Oy] = originOf(S.stock), b = bbox(ss), p = [Ox + (+o.dx || 0), Oy + (+o.dy || 0)];
    let a = 'bl', bd = Infinity; for (const [k] of ORG_ANC) { const q = orgAncPt({ x0: b.x0, y0: b.y0, x1: b.x0 + b.w, y1: b.y0 + b.h }, k), d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; a = k; } } /* le point de la sélection le plus proche de l'origine actuelle */
    o.link = { ids: ss.map(s => s.id), a }; orgSync(); toast(trf('Origine {n} attachée : {p} de la sélection.', { n: o.name, p: orgLc(tr(ORG_ANC.find(x => x[0] === a)[1])) })); }
  else delete o.link; orgChanged(); }, true);
// clic droit dans la vue 2D, sur un vecteur
function orgCmItems(p) { const q = snap(p); snapMark = null; const L = orgList(S.stock), B = orgSelBox(), it = [];
  it.push({ label: 'Nouvelle origine ici', fn: () => orgNew(q) });
  if (B.sel) it.push({ label: 'Nouvelle origine au centre de la sélection', fn: () => orgNew(orgAncPt(B, 'mc')) }, { label: 'Nouvelle origine au coin bas gauche de la sélection', fn: () => orgNew(orgAncPt(B, 'bl')) });
  for (const o of L.slice(0, 4)) it.push({ label: trf('Placer {n} ici', { n: o.name }), fn: () => { delete o.link; orgSetAt(o, q); orgChanged(); } });
  return it; }
