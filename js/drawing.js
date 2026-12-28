// COPO — onglets, outils de dessin, accrochage, texte, import SVG et DXF
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ---------- onglets ----------
let curTab = 'dessin';
function pjSummary() {
  const el = document.getElementById('pjSum'); if (!el) return; const st = S.stock, M = S.machine, has2 = S.layers.some(l => l.face === 2);
  const post = tr(postOf(M).short);
  const f1 = v => LANG === 'fr' ? fr(v, 1) : v.toFixed(1), RT = st.rotary || {}; el.textContent = (RT.on ? tr('Cylindre') + ' L ' + f1(RT.axis === 'y' ? st.h : st.w) + ' × Ø ' + f1(st.t) + ' mm' : f1(st.w) + ' × ' + f1(st.h) + ' × ' + f1(st.t) + ' mm') + (S.meta && S.meta.material ? ' · ' + S.meta.material : '') + '\n' + tr('Origine') + ' : ' + tr(originLabel(st)) + ' · Z0 : ' + (RT.on ? tr(RT.z0 === 'axis' ? 'axe du cylindre' : 'surface du cylindre') + ' · ' + tr('rotatif') + ', ' + (S.machine.rotL === 'B' ? 'B' : 'A') : tr(st.originZ === 'bottom' ? 'table' : 'dessus du brut') + (has2 && stMode() === 'double' ? ' · ' + tr('double face') : '')) + '\n' + post + ' · ' + UNIT.len + ' · ' + UNIT.feed;
  illRefresh(); el.style.whiteSpace = 'pre-line'; if (typeof libMatSync === 'function') libMatSync(); const m = document.getElementById('pjMat'); if (m && document.activeElement !== m) m.value = (S.meta && S.meta.material) || '';
}
function setTab(t) { if (t === 'gcode' && !tpManual() && tpLaterT) tpRecalcThen(() => { });  if (t !== 'parcours' && S.ui.tool !== 'tabedit') fwClose('tpWin'); if (t !== 'outils') fwClose('toolWin'); curTab = t; if (t === 'projet') { try { syncStock(); } catch (e) { console.warn(e); } pjSummary(); } /* 1.712 : champs du brut et de l'origine remplis à chaque ouverture de l'onglet (Lionel : vides au premier accès) */ $$('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t)); $$('.pane').forEach(p => p.hidden = p.dataset.pane !== t); if (t === 'gcode') renderGcode(); if (t === 'parcours') { renderForm(); if (typeof VIEWS !== 'undefined' && !VIEWS.d3 && !VIEWS.userHid3) { VIEWS.d3 = true; viewsApply(); } } if (t === 'relief') { relPanel(); if (!VIEWS.d3 && !VIEWS.userHid3) { VIEWS.d3 = true; viewsApply(); } } draw(); coTabSoon(t); if (typeof cncOnTab === 'function') cncOnTab(t); }
$$('.tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
document.querySelector('[data-pane="projet"]').addEventListener('change', () => setTimeout(pjSummary, 0)); document.getElementById('cfg').addEventListener('change', () => setTimeout(pjSummary, 0));
document.getElementById('pjMat').addEventListener('change', e => { S.meta = { ...(S.meta || {}), material: e.target.value.trim() }; commit(false); pjSummary(); });

// ---------- outils de dessin ----------
// ligne d'aide visible + bulle ⓘ facultative (charte : 120 caractères au plus pour la ligne visible)
function hintSet(id, v, b) { const t = document.getElementById(id + 'T'), w = document.getElementById(id + 'W'), bb = document.getElementById(id + 'B'); if (!t) return; t.textContent = v || ''; w.hidden = !b; bb.textContent = b || ''; }
const HINTS = {
  select: ['Clic : sélectionner (le groupe entier) · Maj+clic : ajouter · glisser : déplacer · cadre : plusieurs (vers la gauche : tout ce qu’il touche)', 'Flèches : déplacer de 1 mm (Maj : 10 mm).'],
  nodes: ['Cliquez un vecteur, puis un nœud ou un segment · Maj+clic ou cadre : plusieurs nœuds', 'Rond : lisse, losange : brisé, carré : coin vif ; Symétrique : poignées alignées et de même longueur. Supprimer retire le nœud ou le segment sélectionné ; double-clic sur un segment : ajouter un nœud. Flèches : déplacer (Maj ×10, Alt : pas des flèches) ; Ctrl+A : tous. Poignée : un clic la sélectionne (X/Y ci-dessus), Alt en la tirant la casse, Maj la garde horizontale ou verticale ; nœuds et poignées s’accrochent aux lignes et à leur prolongement.'],
  pan: 'Glissez pour déplacer la vue · molette ou pincement : zoom',
  rect: 'Glissez pour tracer', ellipse: 'Glissez le cadre de l’ellipse · Maj : cercle', circle: 'Cliquez au centre puis glissez jusqu’au rayon',
  polygon: 'Cliquez au centre puis glissez : rayon et orientation', slot: 'Glissez selon « Tracer par » : d’un centre d’arrondi à l’autre, du centre vers un bout, d’un bout à l’autre, ou d’un coin à l’autre',
  poly: ['Clic : point anguleux · cliquer-glisser : point courbe · clic droit : terminer', 'Le trait s’aligne sur l’horizontale ou la verticale du point précédent (Ctrl : angle par pas de 15°). Barre d’espace : termine la ligne et en commence une nouvelle ; clic sur le 1er point : fermer ; Échap : annuler. Commencer sur l’extrémité d’une ligne ouverte la prolonge, la courbe partant dans son axe. Vous pouvez aussi taper le point suivant ci-dessus (X/Y, angle et longueur, ou dx/dy), puis Entrée.'],
  arc: ['Clic : départ · clic : arrivée · déplacez la souris pour le bombé, puis cliquez', 'Mode « Centre » : cliquez au centre, puis au départ et à l’arrivée.'],
  text: 'Réglez le texte, la police et le placement ci-dessous ; le pointillé montre où le texte sera placé.',
  dogbone: 'Cliquez près d’un coin vif entre deux segments droits : dogbone en diagonale, T-bone le long du côté le plus long',
  chamfer: 'Cliquez près d’un coin vif (entre droites, arcs ou courbes)', fillet: 'Cliquez près d’un coin vif (entre droites, arcs ou courbes)',
  trim: 'Cliquez sur la portion à supprimer entre deux intersections (traits superposés : l’un puis l’autre) ; glissez pour en supprimer plusieurs ; Maj+clic : supprimer un contour fermé qui ne croise rien',
  cut: 'Cliquez sur un vecteur pour le couper à cet endroit',
  extend: ['Cliquez le trait ouvert à prolonger, puis un croisement (rond) sur son prolongement en pointillés', 'Approchez la souris d’une extrémité pour voir son prolongement et ses croisements ; le trait est prolongé jusqu’au croisement cliqué. Échap : choisir un autre trait.'],
  tabedit: ['Clic sur le parcours : ajouter un pont · clic sur un pont : le retirer · glisser un pont : le déplacer · glisser ailleurs : ligne de ponts', 'La ligne pose un pont partout où elle croise le parcours (aperçu pendant le tracé, Maj : angle par 15°, Échap : annuler). Un pont glissé reste sur le parcours. Échap ou « Terminer » pour finir.'],
  measure: ['Survolez un vecteur pour l’inspecter · clic : le garder · glisser : mesurer entre deux points', 'Le point vert marque le début du segment, le rouge sa fin. Les points s’accrochent aux nœuds, milieux et centres. « Transformer en cote » garde la mesure dans le dessin.'], dim: ['Choisissez le type de cote, puis cliquez dans la vue 2D', 'Un point accroché à un nœud, un milieu ou un centre (point plein) suit le vecteur quand il bouge ; une cote de rayon suit son arc. Avec l’outil Sélection, glissez une cote pour la déplacer ; Suppr l’efface.'],
};
const TNAME = { extend: 'Étendre les vecteurs', dogbone: 'Dégagement', select: 'Sélection', nodes: 'Nœuds', pan: 'Vue', rect: 'Rectangle', ellipse: 'Ellipse', circle: 'Cercle', polygon: 'Polygone', slot: 'Trou oblong', poly: 'Plume', arc: 'Arc', text: 'Texte', chamfer: 'Chanfrein', fillet: 'Congé', trim: 'Ajuster', cut: 'Couper', tabedit: 'Ponts', measure: 'Mesure', dim: 'Cote' };
const DBL_TOOLS = ['select', 'pan', 'rect', 'ellipse', 'circle', 'polygon', 'slot', 'arc', 'dim', 'measure'];
// clic droit : termine la ligne en cours, annule le tracé, revient à la sélection, puis désélectionne
function rightClick() {
  if (drag && drag.mode !== 'pan') { drag = null; draw(); }
  // un seul clic droit : termine le tracé en cours, revient à la sélection et désélectionne
  if (pen.length) finishPen(false);
  arcSt = []; dimSt = [];
  if (S.ui.tool !== 'select') { setTool('select'); S.xf = false; S.sel.clear(); S.selDim = null; if (S.imgSel) { S.imgSel = null; renderImgPanel(); } renderSel(); dRefresh(); draw(); return; }
  if (xfOn()) { S.xf = false; draw(); return; }
  if (S.ui.dsec) { S.ui.dsec = null; }
  S.sel.clear(); S.selDim = null; if (S.imgSel) { S.imgSel = null; renderImgPanel(); } renderSel(); dRefresh(); draw();
}
function setTool(t) {
  if (S.ui.tool === 'trim' && t !== 'trim' && typeof trimJoinNow === 'function') trimJoinNow(); /* 1.606 : option « rejoindre les morceaux » de l'outil Ajuster */
  if (pen.length && t !== 'poly') finishPen(false);
  if (t === 'text' && typeof copoFonts === 'function') copoFonts();
  if (t !== 'text') { textPick = null; S.ui.liveTxt = null; txGhost = null; }
  arcSt = []; dimSt = []; dimArc = null; dimLn = null; measHov = null; measPick = null; extSt = null; extHov = null; if (t !== 'measure') S.measure = null;
  if (t === 'nodes') { const s = selShapes(); S.ne = s.length === 1 ? { sid: s[0].id, ni: null, seg: null } : null; } else S.ne = null;
  S.ui.tool = t; $$('.palette button, #dgrid [data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t));
  const ob = $('#optbar'); let extra = '';
  if (t === 'rect') extra = '<label>Coins<select data-k="rectCorner"><option value="none">Carrés</option><option value="fillet">Rayon externe</option><option value="inner">Rayon interne</option><option value="chamfer">Chanfreinés</option></select></label><label>Rayon / distance (mm)<input data-u="len" type="number" data-k="rectR" step="0.5" min="0"></label>';
  if (t === 'polygon') extra = '<label>Côtés ou branches<input type="number" data-k="polyN" step="1" min="3" max="100"></label><label class="chk"><input type="checkbox" data-k="polyStar"> Étoile</label><label>Rayon intérieur (%)<input type="number" data-k="polyInner" step="5" min="5" max="95"></label>';
  if (t === 'chamfer') extra = '<label>Distance (mm)<input data-u="len" type="number" data-k="chamfer" step="0.5" min="0"></label><button data-act="chamferAll">Tous les coins de la sélection</button>';
  if (t === 'fillet') extra = '<label>Rayon (mm)<input data-u="len" type="number" data-k="fillet" step="0.5" min="0"></label><button data-act="filletAll">Tous les coins de la sélection</button>';
  if (t === 'trim') extra = '<label class="chk" title="En quittant l’outil, les morceaux laissés par l’ajustement dont les bouts se touchent sont réunis en un seul vecteur (fermé s’il fait le tour)"><input type="checkbox" data-k="trimJoin"> Rejoindre les morceaux en quittant l’outil</label>';
  if (t === 'dogbone') extra = '<label>Type<select data-k="dogKind"><option value="dogbone">Dogbone</option><option value="tbone">T-bone</option></select></label><label>Diamètre de la fraise (mm)<input data-u="len" type="number" data-k="dogDia" step="0.1" min="0.1"></label>';
  if (t === 'text') extra = '';
  if (t === 'poly') extra = '<div class="ptnext"><b>Point suivant</b><div class="ptg"><label>X<input data-u="len" type="number" id="ciX" step="0.1"></label><label>Y<input data-u="len" type="number" id="ciY" step="0.1"></label><label>Angle<input type="number" id="ciAng" step="1" title="Angle en degrés depuis le dernier point (0° = vers la droite, 90° = vers le haut)"></label><label>L<input data-u="len" type="number" id="ciLen" step="0.1" min="0" title="Longueur depuis le dernier point"></label><label>dx<input data-u="len" type="number" id="ciDx" step="0.1"></label><label>dy<input data-u="len" type="number" id="ciDy" step="0.1"></label></div><div class="ptb"><button data-act="ciAdd" class="primary" id="ciAddB" disabled>Ajouter</button><button data-act="ciUndo" data-en="Undo">Annuler</button><button data-act="ciClose">Fermer</button><button data-act="ciEnd">Terminer</button></div></div>';
  if (t === 'nodes') extra = '<div class="nebar"><div class="newhat" id="neWhat"></div><div class="nexy"><label class="inl">X<input data-u="len" type="number" id="neX" step="0.1"></label><label class="inl">Y<input data-u="len" type="number" id="neY" step="0.1"></label></div><div class="nexy" id="neHRow" hidden><label class="inl" title="Longueur de la poignée (distance au nœud)">L<input data-u="len" type="number" id="neHL" step="0.1" min="0"></label><label class="inl" title="Angle de la poignée en degrés (0° = vers la droite, 90° = vers le haut)">Angle<input type="number" id="neHA" step="1"></label></div><div class="seg nemode" id="neMode" role="group" aria-label="Coordonnées"><button type="button" value="abs">Absolu</button><button type="button" value="rel">Relatif</button></div><div class="nerow"><button data-act="neCusp" class="nebtn"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18c3-6 6-9 9-9M12 9c3 0 6 3 9 9"/><path d="M12 9L6 4M12 9l6-5" class="nh"/><rect x="10" y="7" width="4" height="4" class="nf"/></svg>Brisé</button><button data-act="neCorner" class="nebtn"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19l9-11 9 11"/><rect x="10" y="6" width="4" height="4" class="nf"/></svg>Coin vif</button><button data-act="neSmooth" class="nebtn"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17c4-10 14-10 18 0"/><path d="M5 9h14" class="nh"/><circle cx="5" cy="9" r="1.4" class="nf"/><circle cx="19" cy="9" r="1.4" class="nf"/><rect x="10" y="7" width="4" height="4" class="nf"/></svg>Lisse</button><button data-act="neSym" class="nebtn" title="Nœud symétrique : poignées alignées et de même longueur"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17c4-10 14-10 18 0"/><path d="M5 9h14" class="nh"/><path d="M8.5 7.5v3M15.5 7.5v3" class="nh"/><circle cx="5" cy="9" r="1.4" class="nf"/><circle cx="19" cy="9" r="1.4" class="nf"/><circle cx="12" cy="9" r="2.2" class="nf"/></svg>Symétrique</button></div><div class="nerow"><button data-act="neCurve" class="nebtn"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18C6 6 14 18 20 6"/><rect x="2" y="16" width="4" height="4" class="nf"/><rect x="18" y="4" width="4" height="4" class="nf"/></svg>Segment courbe</button><button data-act="neArc" class="nebtn" title="Le segment devient un vrai arc de cercle ; tirez ensuite son point de contrôle (losange) pour changer le rayon"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18A10 10 0 0 1 20 18"/><rect x="2" y="16" width="4" height="4" class="nf"/><rect x="18" y="16" width="4" height="4" class="nf"/><path d="M10.5 8l1.5-1.5 1.5 1.5-1.5 1.5z" class="nf"/></svg>Segment en arc</button><button data-act="neLine" class="nebtn"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18L20 6"/><rect x="2" y="16" width="4" height="4" class="nf"/><rect x="18" y="4" width="4" height="4" class="nf"/></svg>Segment droit</button></div><div class="nerow"><button data-act="neAdd" class="nebtn"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17c4-8 14-8 18 0"/><path d="M12 3v8M8 7h8" class="nh"/></svg>Ajouter</button><button data-act="neDel" class="nebtn"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17c4-8 14-8 18 0"/><path d="M8 7h8" class="nh"/></svg>Supprimer</button><button data-act="neSplit" class="nebtn"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 16c3-5 5-6 7-6M14 10c2 0 4 1 7 6"/><path d="M10 6l4 8M14 6l-4 8" class="nh"/></svg>Couper</button></div><div class="nerow"><button data-act="neExplode" class="nebtn" title="Coupe le profil à chaque nœud : chaque segment devient un vecteur séparé"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 19.5l3.5-7M9.5 9h5M18 12.5l3.5 7"/><path d="M5 11.5l2 2M17 11.5l2 2" class="nh"/><circle cx="7.6" cy="9.6" r="1" class="nf"/><circle cx="16.4" cy="9.6" r="1" class="nf"/></svg>Scinder</button><button data-act="neClose" class="nebtn"><svg class="neico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h12v12H6z" stroke-dasharray="3 2.4"/></svg>Ouvrir / fermer</button><button type="button" data-act="neStart" title="Point de départ : le nœud choisi devient le départ du vecteur (point vert). Touche P">Départ</button><button type="button" data-act="neRev" title="Inverser le sens du vecteur (flèche verte)">Inverser</button><button type="button" data-act="neAlX" title="Aligner les nœuds choisis sur une même verticale (X moyen)">Aligner X</button><button type="button" data-act="neAlY" title="Aligner les nœuds choisis sur une même horizontale (Y moyen)">Aligner Y</button></div></div>';
  if (CF_T.includes(t)) extra = cfHTML(t, extra);
  if (t === 'measure') extra = '<div class="msr" id="measOut"></div>';
  if (t === 'dim') extra = '<div class="seg ico dimtb" id="dimTB"><button type="button" data-act="dimType" data-v="al" title="' + tr(DIM_T.al) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 14l6 6M14 4l6 6M7 17L17 7M7 17l1-3.5M7 17l3.5-1M17 7l-3.5 1M17 7l-1 3.5"/></svg><span>' + tr(DIM_T.al) + '</span></button><button type="button" data-act="dimType" data-v="h" title="' + tr(DIM_T.h) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 6v12M20 6v12M4 12h16M4 12l3-2.5M4 12l3 2.5M20 12l-3-2.5M20 12l-3 2.5"/></svg><span>' + tr(DIM_T.h) + '</span></button><button type="button" data-act="dimType" data-v="v" title="' + tr(DIM_T.v) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 4h12M6 20h12M12 4v16M12 4l-2.5 3M12 4l2.5 3M12 20l-2.5-3M12 20l2.5-3"/></svg><span>' + tr(DIM_T.v) + '</span></button><button type="button" data-act="dimType" data-v="ang" title="' + tr(DIM_T.ang) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 19h16M4 19L15 6M12.5 19a8.5 8.5 0 0 0-2.7-6.2"/></svg><span>' + tr(DIM_T.ang) + '</span></button><button type="button" data-act="dimType" data-v="rad" title="' + tr(DIM_T.rad) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 12l5.6-5.6M17.6 6.4l-3.4.7M17.6 6.4l-.7 3.4"/></svg><span>' + tr(DIM_T.rad) + '</span></button><button type="button" data-act="dimType" data-v="dia" title="' + tr(DIM_T.dia) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M6.4 17.6L17.6 6.4M17.6 6.4l-3.4.7M17.6 6.4l-.7 3.4M6.4 17.6l3.4-.7M6.4 17.6l.7-3.4"/></svg><span>' + tr(DIM_T.dia) + '</span></button></div><div class="row"><button data-act="dimClear">Effacer les cotes</button></div>';
  if (t === 'tabedit') extra = '<span class="mono meas" id="tabCount"></span><button data-act="tabDone" class="primary">Terminer</button>';
  // réglages de l'outil : en tête du panneau Dessin ; la barre au-dessus du plan ne sert plus qu'au placement des ponts
  const inBar = t === 'tabedit', wasHidden = ob.hidden;
  if (inBar) { ob.innerHTML = '<span class="tname">' + TNAME[t] + '</span>' + extra + '<span class="hint">' + HINTS[t] + '</span>'; ob.hidden = false; bindK(ob); tabCountUi(); }
  else {
    ob.hidden = true; ob.innerHTML = '';
    const pb = document.querySelector('.palette button[data-tool="' + t + '"]'); $('#tbIco').innerHTML = pb ? (pb.querySelector('svg') || {}).outerHTML || '' : '';
    $('#tbName').textContent = TNAME[t] || t; $('#tbBody').innerHTML = extra; if (typeof kbTips === 'function') kbTips(); { const h = HINTS[t]; Array.isArray(h) ? hintSet('tbHint', h[0], h[1]) : hintSet('tbHint', h || ''); } bindK($('#tbBody'));
    if (!['select', 'pan'].includes(t)) { S.ui.dsec = null; setTab('dessin'); }
    illRefresh();
  }
  const stg = ob.closest('.stage'); if (stg) stg.classList.toggle('nobar', ob.hidden);
  if (wasHidden !== ob.hidden) requestAnimationFrame(resize);
  if (typeof dRefresh === 'function') dRefresh();
  if (t === 'poly') ciBind();
  if (CF_T.includes(t)) cfBind(t);
  if (t === 'dim') dimUi(); if (t === 'measure') measUi();
  if (t === 'nodes') { ['#neX', '#neY'].forEach(id => $(id).addEventListener('change', neFromInputs)); ['#neHL', '#neHA'].forEach(id => $(id).addEventListener('change', neHandleLA)); $$('#neMode button').forEach(b => b.onclick = () => { S.ui.neRel = b.value === 'rel'; syncNe(); }); syncNe(); }
  hoverCorner = null; hoverEdge = null; cv.style.cursor = t === 'pan' ? 'grab' : (t === 'select' || t === 'nodes') ? 'default' : 'crosshair'; draw();
}
$$('.palette button').forEach(b => b.onclick = () => setTool(b.dataset.tool));
function bindK(root = document) { root.querySelectorAll('[data-k]').forEach(el => { if (el.type === 'checkbox') el.checked = !!S.ui[el.dataset.k]; else el.value = S.ui[el.dataset.k]; }); arrVis(); }
function readK(el) { return el.type === 'checkbox' ? el.checked : el.type === 'number' ? +el.value : el.value; }
document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.k; if (!k) return; S.ui[k] = readK(e.target); if (TX_KEYS.includes(k)) { txLive(); txGhost = null; if (txGhP) txGhostReq(txGhP); } $$('[data-k="' + k + '"]').forEach(o => { if (o !== e.target) { if (o.type === 'checkbox') o.checked = e.target.checked; else o.value = e.target.value; } }); if (k === 'arrMode') arrVis(); });
document.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.k; if (k) { S.ui[k] = readK(e.target); if (typeof illRefresh === 'function') illRefresh(); if (TX_KEYS.includes(k)) { txLive(); txUi(); } if (k === 'arrMode') arrVis(); if (/^arr(Mode|Cx|Cy)$/.test(k)) draw(); } });
function arrVis() { $$('[data-arr]').forEach(el => el.hidden = el.dataset.arr !== S.ui.arrMode); $$('[data-arrfit]').forEach(el => el.hidden = !!S.ui.arrPFit); const pt = S.ui.arrSp === 'pitch', a = $('#arrGxL'), b = $('#arrGyL'); if (a) a.textContent = tr(pt ? 'Pas X (mm)' : 'Écart X (mm)'); if (b) b.textContent = tr(pt ? 'Pas Y (mm)' : 'Écart Y (mm)'); }

// ---------- accrochage ----------
let snapMark = null; let arrCPick = false, jtPick = 0; /* 1.718 (issue 72) : choix d'un bord pour les entures */ /* 1.717 (issue 119) : clic attendu dans la vue 2D pour le centre de la copie circulaire */
// traits superposés : portions de segments colinéaires qui se recouvrent entre deux vecteurs différents (doublons, copies sur place, imports DXF)
let ovV = -1, ovC = null, ovG = null;
function overlaps() {
  if (ovV === snapVer && ovC) return ovC; ovV = snapVer;
  /* même géométrie qu'au dernier calcul (ordre des formes, tracés, visibilité) : on garde le résultat */
  const geo = S.shapes.map(sh => shown(sh) && sh.pts && sh.pts.length >= 2 ? sh.pts : null).concat(S.shapes.map(sh => !!sh.closed)); if (ovC && ovG && geo.length === ovG.length && geo.every((x, i) => x === ovG[i])) return ovC; ovG = geo;
  const segs = [], cell = 10, G = new Map(), out = [], pairs = new Map();
  S.shapes.forEach((sh, si) => { if (!shown(sh) || !sh.pts || sh.pts.length < 2) return; const P = sh.pts, n = sh.closed ? P.length : P.length - 1; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % P.length]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue; segs.push({ a, b, si }); } });
  if (segs.length > 80000) { ovC = { segs: [], pairs: [] }; return ovC; }
  segs.forEach((g, k) => { const i0 = Math.floor(Math.min(g.a[0], g.b[0]) / cell), i1 = Math.floor(Math.max(g.a[0], g.b[0]) / cell), j0 = Math.floor(Math.min(g.a[1], g.b[1]) / cell), j1 = Math.floor(Math.max(g.a[1], g.b[1]) / cell); if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) return; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = i + ',' + j; let L = G.get(key); if (!L) G.set(key, L = []); L.push(k); } });
  /* longueur et direction de chaque segment calculées une fois ; le test « déjà vu » n'est fait que pour les paires qui se recouvrent (même résultat, une paire rejetée l'est partout) */
  const seen = new Set(), tol = 0.02, nS = segs.length, UX = new Float64Array(nS), UY = new Float64Array(nS), LA = new Float64Array(nS), SI = new Int32Array(nS);
  for (let k = 0; k < nS; k++) { const g = segs[k]; UX[k] = g.b[0] - g.a[0]; UY[k] = g.b[1] - g.a[1]; LA[k] = Math.hypot(UX[k], UY[k]); SI[k] = g.si; }
  for (const L of G.values()) for (let x = 0; x < L.length; x++) { const ka = L[x], sa = SI[ka], la = LA[ka], dx = UX[ka] / la, dy = UY[ka] / la; for (let y = x + 1; y < L.length; y++) {
    const kb = L[y]; if (sa === SI[kb]) continue; const vx = UX[kb], vy = UY[kb], lb = LA[kb];
    if (Math.abs(dx * vy - dy * vx) / lb > 2e-3) continue; const A = segs[ka], B = segs[kb]; const d1 = Math.abs((B.a[0] - A.a[0]) * dy - (B.a[1] - A.a[1]) * dx), d2 = Math.abs((B.b[0] - A.a[0]) * dy - (B.b[1] - A.a[1]) * dx); if (d1 > tol || d2 > tol) continue;
    const t1 = (B.a[0] - A.a[0]) * dx + (B.a[1] - A.a[1]) * dy, t2 = (B.b[0] - A.a[0]) * dx + (B.b[1] - A.a[1]) * dy, lo = Math.max(0, Math.min(t1, t2)), hi = Math.min(la, Math.max(t1, t2)); if (hi - lo < 0.2) continue;
    const key = ka < kb ? ka * 1e6 + kb : kb * 1e6 + ka; if (seen.has(key)) continue; seen.add(key);
    out.push([[A.a[0] + dx * lo, A.a[1] + dy * lo], [A.a[0] + dx * hi, A.a[1] + dy * hi]]); const pk = Math.min(A.si, B.si) + '-' + Math.max(A.si, B.si); pairs.set(pk, (pairs.get(pk) || 0) + (hi - lo));
  } }
  const per = si => { const P = S.shapes[si].pts; let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (S.shapes[si].closed) L += Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]); return L || 1; };
  const pl = [...pairs.entries()].filter(([, l]) => l >= 1).map(([k, l]) => { const [a, b] = k.split('-').map(Number); return { a, b, dup: l >= 0.95 * Math.min(per(a), per(b)) }; });
  ovC = { segs: out, pairs: pl }; return ovC;
}
function drawOverlaps() {
  if (S.ui.showOver === undefined) { S.ui.showOver = true; if (typeof refreshToggles === 'function') setTimeout(refreshToggles, 0); }
  const O = overlaps();
  if (!O.segs.length || S.ui.showOver === false) return; ctx.save(); ctx.strokeStyle = tok('--v-overlap'); ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); for (const [a, c] of O.segs) { ctx.moveTo(sx(a[0]), sy(a[1])); ctx.lineTo(sx(c[0]), sy(c[1])); } ctx.stroke(); ctx.restore();
}
// accrochage aux objets : extrémités, milieux, intersections, centres d'arcs, tangentes
let snapVer = 0, snapCacheV = -1, snapCache = null, cenHint = [];
const SNAP_KEY = { end: 'snapEnd', mid: 'snapMid', int: 'snapInt', cen: 'snapCen', tan: 'snapTan', on: 'snapOn' }, SNAP_LBL = { ext: 'Prolongement', end: 'Extrémité', mid: 'Milieu', int: 'Intersection', cen: 'Centre', tan: 'Tangente', on: 'Sur le tracé', org: 'Origine', hor: 'Horizontale', ver: 'Verticale', ang: 'Angle', stk: 'Brut', stkL: 'Bord du brut', gd: 'Repère', obj: 'Aligné', free: 'Libre — pas accroché' }; const SNAP_EN = { ext: 'Extension', end: 'Endpoint', mid: 'Midpoint', int: 'Intersection', cen: 'Center', tan: 'Tangent', on: 'On the path', org: 'Origin', hor: 'Horizontal', ver: 'Vertical', ang: 'Angle', stk: 'Stock', stkL: 'Stock edge', gd: 'Guide', obj: 'Aligned', free: 'Free — not snapped' }; // libellés dessinés dans la vue 2D : « Milieu » et « Centre » ont un sens propre ici
const snapIsOff = () => S.ui.snapAll === false; // aimant général de la barre du bas : coupe toute l'accroche, les réglages détaillés restent (1.559)
/* points d'accroche gardés par forme (tracé, nœuds, fermeture) et intersections gardées par paire de formes : après une modification, seul ce qui touche la forme modifiée est recalculé. Même contenu et même ordre que le calcul complet */
const SNAPSH = new WeakMap(), SNAPINT = new WeakMap();
function snapShape(s) {
  let c = s.pts && SNAPSH.get(s.pts); if (c && c.nodes === s.nodes && c.closed === !!s.closed && c.id === s.id) return c;
  const pts = [], arcs = [], lines = [], seenC = new Set(); let hasCen = false;
  if (s.nodes.length < 3000) s.nodes.forEach((n, ni) => pts.push({ p: [n.x, n.y], k: 'end', ids: [s.id], ni }));
  const ns = nseg(s);
  if (ns < 3000) for (let k = 0; k < ns; k++) {
    const g = segOf(s, k); pts.push({ p: bez(g, 0.5), k: 'mid', ids: [s.id], seg: k }); if (g.line) lines.push({ a: g.p0, b: g.p3, id: s.id });
    if (!g.line) { const m = bez(g, 0.5), cc = circle3(g.p0, m, g.p3); if (cc && cc.r < 5000) { const q1 = bez(g, 0.25), q3 = bez(g, 0.75), tol = 0.01 + cc.r * 0.003; if (Math.abs(hyp(q1, cc.C) - cc.r) < tol && Math.abs(hyp(q3, cc.C) - cc.r) < tol) { arcs.push({ C: cc.C, r: cc.r, g, id: s.id }); const key = Math.round(cc.C[0] * 50) + ',' + Math.round(cc.C[1] * 50) + ',' + s.id; if (!seenC.has(key)) { seenC.add(key); pts.push({ p: cc.C, k: 'cen', ids: [s.id], seg: k, r: cc.r }); hasCen = true; } } } }
  }
  // cercle fait de segments droits (importé, vectorisé) : centre si tous les points sont à la même distance
  if (s.closed && s.pts && s.pts.length >= 12 && s.pts.length < 5000 && !hasCen) { const b = bbOf(s.pts), w = b.x1 - b.x0, h = b.y1 - b.y0, r = (w + h) / 4; if (r > 0 && Math.abs(w - h) < Math.max(0.05, r * 0.04)) { const Cc = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], tl = Math.max(0.03, r * 0.025); if (s.pts.every(q => Math.abs(hyp(q, Cc) - r) < tl)) pts.push({ p: Cc, k: 'cen', ids: [s.id], r }); } }
  c = { nodes: s.nodes, closed: !!s.closed, id: s.id, pts, arcs, lines, bb: bbOf(s.pts) }; if (s.pts) SNAPSH.set(s.pts, c); return c;
}
function snapPair(A, B, sa, sb) {
  const P = sa.pts, Q = sb.pts; let m = SNAPINT.get(P); if (!m) SNAPINT.set(P, m = new WeakMap()); let c = m.get(Q);
  if (c && c.ca === !!sa.closed && c.cb === !!sb.closed && c.ia === sa.id && c.ib === sb.id) return c.r;
  const r = [], mp = sa.closed ? P.length : P.length - 1, mq = sb.closed ? Q.length : Q.length - 1;
  for (let i = 0; i < mp; i++) {
    const p0 = P[i], p1 = P[(i + 1) % P.length], x0 = Math.min(p0[0], p1[0]), x1 = Math.max(p0[0], p1[0]), y0 = Math.min(p0[1], p1[1]), y1 = Math.max(p0[1], p1[1]);
    if (x0 > B.x1 || x1 < B.x0 || y0 > B.y1 || y1 < B.y0) continue;
    for (let j = 0; j < mq; j++) { const q0 = Q[j], q1 = Q[(j + 1) % Q.length]; if (Math.max(q0[0], q1[0]) < x0 || Math.min(q0[0], q1[0]) > x1 || Math.max(q0[1], q1[1]) < y0 || Math.min(q0[1], q1[1]) > y1) continue; const t = segInt(p0, p1, q0, q1); if (t !== null) r.push({ p: [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t], k: 'int', ids: [sa.id, sb.id] }); }
  }
  m.set(Q, { ca: !!sa.closed, cb: !!sb.closed, ia: sa.id, ib: sb.id, r }); return r;
}
function buildSnapCache() {
  const vis = S.shapes.filter(shown), pts = [], arcs = [], lines = [];
  const per = vis.map(snapShape); for (const c of per) { for (const x of c.pts) pts.push(x); for (const x of c.arcs) arcs.push(x); for (const x of c.lines) lines.push(x); }
  const bb = per.map(c => c.bb);
  for (let a = 0; a < vis.length; a++) for (let b = a + 1; b < vis.length; b++) {
    const A = bb[a], B = bb[b]; if (A.x0 > B.x1 || B.x0 > A.x1 || A.y0 > B.y1 || B.y0 > A.y1) continue;
    if (vis[a].pts.length * vis[b].pts.length > 3e6) continue;
    for (const x of snapPair(A, B, vis[a], vis[b])) pts.push(x);
  }
  return { pts, arcs, lines, shp: vis.filter(s => s.pts && s.pts.length > 1 && s.pts.length < 20000).map(s => ({ id: s.id, P: s.pts, closed: s.closed, bb: bbOf(s.pts) })) };
}
function getSnapCache() { if (snapCacheV !== snapVer) { snapCache = buildSnapCache(); snapCacheV = snapVer; } return snapCache; }
function snapFrom() { if (pen.length) { const n = pen[pen.length - 1]; return [n.x, n.y]; } if (arcSt.length) return arcSt[arcSt.length - 1]; if (dimSt.length) return dimSt[dimSt.length - 1]; if (drag && (drag.mode === 'rect' || drag.mode === 'circle' || drag.mode === 'polygon' || (drag.mode === 'slot' && S.ui.slotMode !== 'corners') || drag.mode === 'measure') && drag.p0) return drag.p0; return null; }
const stockPts = () => { const w = S.stock.w, h = S.stock.h; return [[0, 0], [w, 0], [w, h], [0, h], [w / 2, h / 2], [w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]; };
const snapTol = () => (+S.ui.snapR || 9) / S.view.s;
// point de la sélection saisi au clic (nœud, extrémité, milieu ou centre proche du curseur) : il servira de point d'accroche pendant le déplacement
function moveAnchor(p) { const tol = snapTol(); let best = null, bd = tol; for (const sh of selShapes()) { for (const n of sh.nodes) { const d = Math.hypot(n.x - p[0], n.y - p[1]); if (d < bd) { bd = d; best = [n.x, n.y]; } } } if (best) return best; const C = getSnapCache(); for (const c of C.pts) { if (!c.ids.some(id => S.sel.has(id)) || c.k === 'int') continue; const d = hyp(c.p, p); if (d < bd) { bd = d; best = c.p.slice(); } } return best; }
function snap(p, excl, opt) {
  snapMark = null; const dimM = !!(opt && opt.dim); /* 1.636 : cotes et mesures : accroche au dessin seulement (pas de grille), rayon plus grand ; Alt ou aimant coupé : point libre */
  if (dimM && (altHeld || snapIsOff())) { snapMark = { p: p.slice(), k: 'free' }; return p.slice(); }
  const tol = snapTol() * (dimM ? 1.7 : 1); if (snapIsOff()) { const q = p.slice(); return q; }
  const pen0 = { end: 0, int: 0.5, stk: 0.5, stkL: 3, org: 0, cen: 1, mid: 1.5, tan: 2, on: 3.5, ext: 4 }; let best = null, bd = tol;
  const consider = (q, k, ref) => { if (!dimM && SNAP_KEY[k] && S.ui[SNAP_KEY[k]] === false) return; const d = hyp(q, p) + pen0[k] / S.view.s; if (d < bd) { bd = d; best = { p: q, k, ref: ref || null }; } };
  if (S.ui.snapStock) for (const q of stockPts()) consider(q, 'stk');
  if (S.ui.snapStock) { const w = S.stock.w, h = S.stock.h, gs = S.ui.snapGrid ? S.ui.gridStep : 0, gr = v => gs ? Math.round(v / gs) * gs : v, cx = Math.max(0, Math.min(w, gr(p[0]))), cy = Math.max(0, Math.min(h, gr(p[1]))); for (const q of [[cx, 0], [cx, h], [0, cy], [w, cy]]) consider(q, 'stkL'); } // n'importe quel point des bords du brut (1.559)
  if (S.ui.snapVert || S.ui.snapStock || S.ui.snapGuide !== false) { const O = originOf(S.stock); consider(O, 'org'); for (const o of orgList(S.stock)) consider([O[0] + (+o.dx || 0), O[1] + (+o.dy || 0)], 'org'); } // l'origine (X0 Y0) et les origines O2… sont toujours des points d'accroche
  cenHint = [];
  if (S.ui.snapVert || dimM) {
    const C = getSnapCache();
    if (S.ui.snapCen !== false) for (const c of C.pts) { if (c.k !== 'cen' || !c.r || (excl && c.ids.some(id => excl.has(id)))) continue; const d = hyp(c.p, p); if (Math.abs(d - c.r) < tol * 2.5 || d < tol * 3) { cenHint.push(c.p); if (cenHint.length > 8) break; } }
    for (const c of C.pts) { if (excl && c.ids.some(id => excl.has(id))) continue; if (Math.abs(c.p[0] - p[0]) > tol || Math.abs(c.p[1] - p[1]) > tol) continue; consider(c.p, c.k, c); }
    for (let i = 0; i < pen.length - 1; i++) consider([pen[i].x, pen[i].y], 'end');
    if (opt && opt.ext && S.ui.snapOn !== false) { // prolongement des segments droits (édition des nœuds et des poignées)
      const lines = []; for (const c of C.lines) if (!excl || !excl.has(c.id)) lines.push(c);
      if (opt.own) { const o = opt.own, mv = new Set(opt.moving || []), n = o.nodes.length; for (let k = 0; k < nseg(o); k++) { const g = segOf(o, k); if (g.line && !mv.has(k) && !mv.has((k + 1) % n)) lines.push({ a: g.p0, b: g.p3, id: o.id }); } }
      for (const L of lines) { const dx = L.b[0] - L.a[0], dy = L.b[1] - L.a[1], l2 = dx * dx + dy * dy; if (l2 < 1e-12) continue; const t = ((p[0] - L.a[0]) * dx + (p[1] - L.a[1]) * dy) / l2; if (t >= 0 && t <= 1) continue; const q = [L.a[0] + dx * t, L.a[1] + dy * t]; if (Math.abs(q[0] - p[0]) > tol || Math.abs(q[1] - p[1]) > tol) continue; consider(q, 'ext', { from: t > 1 ? L.b : L.a }); }
    }
    if (S.ui.snapOn !== false || dimM) for (const c of C.shp) { // n'importe quel point du tracé (le plus proche du curseur)
      if (excl && excl.has(c.id)) continue; const b = c.bb; if (p[0] < b.x0 - tol || p[0] > b.x1 + tol || p[1] < b.y0 - tol || p[1] > b.y1 + tol) continue;
      const P = c.P, n = c.closed ? P.length : P.length - 1; let bq = null, bdd = tol, bi = 0, bt = 0;
      for (let i = 0; i < n; i++) { const a = P[i], e = P[(i + 1) % P.length], dx = e[0] - a[0], dy = e[1] - a[1], L2 = dx * dx + dy * dy; if (!L2) continue; if (Math.max(a[0], e[0]) < p[0] - tol || Math.min(a[0], e[0]) > p[0] + tol || Math.max(a[1], e[1]) < p[1] - tol || Math.min(a[1], e[1]) > p[1] + tol) continue; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)), q = [a[0] + dx * t, a[1] + dy * t], d = hyp(q, p); if (d < bdd) { bdd = d; bq = q; bi = i; bt = t; } }
      if (bq) { const sh = shapeById(c.id), M = sh && sh.map, u = M && M[bi] !== undefined ? M[bi] + ((bi + 1 < M.length ? M[bi + 1] : nseg(sh)) - M[bi]) * bt : null; consider(bq, 'on', u !== null ? { ids: [c.id], u } : null); }
    }
    const F = snapFrom();
    if (F && S.ui.snapTan !== false) for (const a of C.arcs) {
      if (excl && excl.has(a.id)) continue; const d = hyp(F, a.C); if (d <= a.r + 1e-6 || Math.abs(hyp(p, a.C) - a.r) > tol * 2) continue;
      const base = Math.atan2(F[1] - a.C[1], F[0] - a.C[0]), dl = Math.acos(a.r / d);
      for (const sg of [-1, 1]) { const T = [a.C[0] + a.r * Math.cos(base + sg * dl), a.C[1] + a.r * Math.sin(base + sg * dl)]; let md = Infinity; for (let k = 0; k <= 16; k++) md = Math.min(md, hyp(bez(a.g, k / 16), T)); if (md < Math.max(0.1, a.r * 0.15)) consider(T, 'tan'); }
    }
  }
  const F0 = pen.length || arcSt.length || dimSt.length || (drag && (drag.mode === 'measure' || drag.mode === 'polygon' || (drag.mode === 'slot' && S.ui.slotMode !== 'corners'))) ? snapFrom() : null; // tracés de lignes et 2e point du polygone (pas les rectangles ni les cercles)
  if (F0 && ctrlHeld) { // Ctrl : angle par pas de 15° depuis le point précédent
    const dx = p[0] - F0[0], dy = p[1] - F0[1], L = Math.hypot(dx, dy); if (L > 1e-9) { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12); let l = L; if (S.ui.snapGrid) l = Math.max(S.ui.gridStep, Math.round(l / S.ui.gridStep) * S.ui.gridStep); const u = [Math.cos(a), Math.sin(a)]; let q = [F0[0] + l * u[0], F0[1] + l * u[1]], sk = null; if (best && best.k !== 'stkL') { const v = sub(best.p, F0), t = v[0] * u[0] + v[1] * u[1], dl = Math.abs(v[0] * u[1] - v[1] * u[0]); if (t > 1e-6 && dl < tol * 1.5) { q = [F0[0] + u[0] * t, F0[1] + u[1] * t]; sk = best.k; } } /* 1.717 (issue 120) : avec Ctrl, l'accroche reste active : le point trouvé est projeté sur la direction à 15° près */ snapMark = { p: q.slice(), k: 'ang', from: F0, a: Math.round(a * 180 / Math.PI), sub: sk }; return q; } }
  if (best) { if (best.k === 'ext' && best.ref) best.from = best.ref.from; snapMark = best; return best.p.slice(); }
  if (dimM) { if (S.ui.snapGuide !== false) { const q = p.slice(); let hit = false; for (const gx of S.guides.x) if (Math.abs(p[0] - gx) < tol) { q[0] = gx; hit = true; } for (const gy of S.guides.y) if (Math.abs(p[1] - gy) < tol) { q[1] = gy; hit = true; } if (hit) { snapMark = { p: q.slice(), k: 'gd' }; return q; } } snapMark = { p: p.slice(), k: 'free' }; return p.slice(); }
  const q = S.ui.snapGrid ? [Math.round(p[0] / S.ui.gridStep) * S.ui.gridStep, Math.round(p[1] / S.ui.gridStep) * S.ui.gridStep] : p.slice();
  if (F0 && S.ui.snapVert !== false) { const hz = Math.abs(p[1] - F0[1]) < tol, vt = Math.abs(p[0] - F0[0]) < tol; // horizontale / verticale depuis le point précédent
    if (hz && !vt) { q[1] = F0[1]; snapMark = { p: q.slice(), k: 'hor', from: F0 }; return q; } if (vt && !hz) { q[0] = F0[0]; snapMark = { p: q.slice(), k: 'ver', from: F0 }; return q; } }
  if (S.ui.snapGuide !== false) { let hit = false; for (const gx of S.guides.x) if (Math.abs(p[0] - gx) < tol) { q[0] = gx; hit = true; } for (const gy of S.guides.y) if (Math.abs(p[1] - gy) < tol) { q[1] = gy; hit = true; } if (hit) snapMark = { p: q.slice(), k: 'gd' }; }
  return q;
}
// alignement des bords et du centre d'une sélection déplacée sur les repères et le brut
/* 1.736 (issue 101) : bords du cadre des autres vecteurs (gauche, centre, droite / bas, milieu, haut) comme lignes d'alignement, en plus du brut et des repères :
   un rectangle approché d'un autre se colle bord à bord ou s'aligne sur son haut, son bas, son centre. objs : cadres des vecteurs non sélectionnés (alignObjs). */
function alignObjs() { if (snapIsOff() || S.ui.snapObjAlign === false) return []; const R = []; for (const s of S.shapes) { if (S.sel.has(s.id) || !shown(s)) continue; const l = layerOf(s); if (!l || !l.visible) continue; R.push(bbox([s])); if (R.length > 6000) break; } return R; }
function alignLines(b, objs) { const Lx = [], Ly = [];
  if (S.ui.snapGuide !== false) { Lx.push(...S.guides.x.map(v => [v, 'gd'])); Ly.push(...S.guides.y.map(v => [v, 'gd'])); }
  if (S.ui.snapStock) { const w = S.stock.w, h = S.stock.h; Lx.push([0, 'stk'], [w / 2, 'stk'], [w, 'stk']); Ly.push([0, 'stk'], [h / 2, 'stk'], [h, 'stk']); }
  if (objs && objs.length && b) { const W = Math.max(b.x1 - b.x0, b.y1 - b.y0), near = W * 1.5 + 40 / S.view.s; /* seulement les vecteurs proches : sinon, avec beaucoup de vecteurs, tout s'aimante partout */
    for (const o of objs) { if (o.x0 > b.x1 + near || o.x1 < b.x0 - near || o.y0 > b.y1 + near || o.y1 < b.y0 - near) continue; Lx.push([o.x0, 'obj', o], [(o.x0 + o.x1) / 2, 'obj', o], [o.x1, 'obj', o]); Ly.push([o.y0, 'obj', o], [(o.y0 + o.y1) / 2, 'obj', o], [o.y1, 'obj', o]); } }
  return [Lx, Ly]; }
function alignBest(L, E, d, tol) { let r = null, bd = tol; for (const [v, k, o] of L) for (const e of E) { const g = Math.abs(e + d - v); if (g < bd - 1e-9 || (r && Math.abs(g - bd) < 1e-9 && k === 'obj' && r.k !== 'obj')) { bd = g; r = { d: v - e, v, k, o }; } } return r; }
function alignMark(ax, ay, b, dx, dy) { const k = (ax && ax.k === 'obj') || (ay && ay.k === 'obj') ? 'obj' : (ax || ay).k, m = { p: [ax ? ax.v : (b.x0 + b.x1) / 2 + dx, ay ? ay.v : (b.y0 + b.y1) / 2 + dy], k };
  if (k === 'obj') { m.lines = []; if (ax && ax.o) m.lines.push({ x: ax.v, a: Math.min(ax.o.y0, b.y0 + dy), b: Math.max(ax.o.y1, b.y1 + dy) }); if (ay && ay.o) m.lines.push({ y: ay.v, a: Math.min(ay.o.x0, b.x0 + dx), b: Math.max(ay.o.x1, b.x1 + dx) }); }
  return m; }
function moveAlign(b, dx, dy, objs) {
  if (!b || snapIsOff()) return [dx, dy, false]; const tol = snapTol(), [Lx, Ly] = alignLines(b, objs);
  if (!Lx.length && !Ly.length) return [dx, dy, false];
  const ax = alignBest(Lx, [b.x0, (b.x0 + b.x1) / 2, b.x1], dx, tol), ay = alignBest(Ly, [b.y0, (b.y0 + b.y1) / 2, b.y1], dy, tol);
  if (ax) dx = ax.d; if (ay) dy = ay.d;
  if (ax || ay) snapMark = alignMark(ax, ay, b, dx, dy);
  return [dx, dy, !!(ax || ay), !!ax, !!ay];
}
/* 1.736 : bord tiré par une poignée d'agrandissement, aimanté aux mêmes lignes (valeur v sur l'axe 0 = X, 1 = Y) */
function edgeAlign(v, axis, b, objs) { if (snapIsOff()) return null; const [Lx, Ly] = alignLines(b, objs), r = alignBest(axis ? Ly : Lx, [v], 0, snapTol()); return r; }
// ---------- fenêtre Règles d'accroche ----------
const SNAP_PREF = ['snapGrid', 'gridStep', 'snapGuide', 'snapStock', 'snapAll', 'snapR', 'snapVert', 'snapEnd', 'snapMid', 'snapInt', 'snapCen', 'snapTan', 'snapOn', 'showGrid', 'showTP', 'tpLabels', 'showCut', 'showOver', 'showEnds'];
const SNAP_DEF = { snapGrid: true, gridStep: 1, snapGuide: true, snapStock: true, snapAll: true, snapR: 9, snapVert: true, snapEnd: true, snapMid: true, snapInt: true, snapCen: true, snapTan: true, snapOn: true, showGrid: true, showTP: true, tpLabels: false, showCut: true, showOver: true, showEnds: true };
function snapSave() { const o = {}; for (const k of SNAP_PREF) o[k] = S.ui[k]; try { LS.set('copo.snap', JSON.stringify(o)); } catch { } }
function snapLoad() { let o = {}; try { o = JSON.parse(LS.get('copo.snap') || '{}') || {}; } catch { } if (Object.keys(o).length && !('snapAll' in o)) o.snapStock = true; /* 1.559 : l'accroche au brut est activée par défaut, aussi pour les réglages enregistrés avant */ for (const k of SNAP_PREF) S.ui[k] = k in o ? o[k] : (k in S.ui ? S.ui[k] : SNAP_DEF[k]); }
function snapBarSync() { const gs = $('#gridStep'); if ([...gs.options].some(o => Math.abs(+o.value - S.ui.gridStep) < 1e-9)) gs.value = String([...gs.options].find(o => Math.abs(+o.value - S.ui.gridStep) < 1e-9).value); refreshToggles(); }
function snapFill() {
  $$('#cfg [data-sw]').forEach(c => { c.checked = S.ui[c.dataset.sw] !== false && !!S.ui[c.dataset.sw]; });
  const sel = $('#swGridStep'); sel.innerHTML = $('#gridStep').innerHTML; sel.value = $('#gridStep').value; $('#swR').value = +S.ui.snapR || 9;
  const on = !!S.ui.snapVert; $$('#cfg .sw-sub input[type=checkbox]').forEach(c => { c.disabled = !on; c.closest('label').style.opacity = on ? '' : '.5'; });
}
function snapOpen() { cfgOpen('snap'); }
$$('#cfg [data-sw]').forEach(c => c.addEventListener('change', () => { S.ui[c.dataset.sw] = c.checked; snapVer++; snapSave(); snapBarSync(); snapFill(); draw(); }));
$('#swGridStep').addEventListener('change', e => { S.ui.gridStep = +e.target.value; snapSave(); snapBarSync(); });
$('#swR').addEventListener('input', e => { S.ui.snapR = +e.target.value; snapSave(); });
function drawSnapMark(C) {
  if (S.ui.dsec === 'array' && S.ui.arrMode === 'circ' && S.ui.tool === 'select' && curTab === 'dessin') { const c = inXY(+S.ui.arrCx || 0, +S.ui.arrCy || 0), X = sx(c[0]), Y = sy(c[1]); ctx.save(); ctx.strokeStyle = C.hi; ctx.lineWidth = 1.5; ctx.setLineDash(arrCPick ? [3, 3] : []); ctx.beginPath(); ctx.arc(X, Y, 7, 0, 2 * Math.PI); ctx.moveTo(X - 12, Y); ctx.lineTo(X + 12, Y); ctx.moveTo(X, Y - 12); ctx.lineTo(X, Y + 12); ctx.stroke(); ctx.restore(); } /* 1.717 (issue 119) : centre de la copie circulaire */
  if (cenHint.length && S.ui.tool !== 'select') { ctx.save(); ctx.strokeStyle = C.hi; ctx.globalAlpha = .75; ctx.lineWidth = 1.4; ctx.beginPath(); for (const q of cenHint) { if (snapMark && snapMark.p && hyp(snapMark.p, q) < 1e-6) continue; const X = sx(q[0]), Y = sy(q[1]); ctx.moveTo(X - 6, Y); ctx.lineTo(X + 6, Y); ctx.moveTo(X, Y - 6); ctx.lineTo(X, Y + 6); } ctx.stroke(); ctx.restore(); }
  const m = snapMark; if (!m || !m.p) return; const X = sx(m.p[0]), Y = sy(m.p[1]);
  ctx.save(); ctx.strokeStyle = C.hi; ctx.fillStyle = C.hi; ctx.lineWidth = 2; ctx.beginPath();
  if (m.k === 'end') ctx.rect(X - 5, Y - 5, 10, 10);
  else if (m.k === 'mid') { ctx.moveTo(X, Y - 6); ctx.lineTo(X + 6, Y + 5); ctx.lineTo(X - 6, Y + 5); ctx.closePath(); }
  else if (m.k === 'int') { ctx.moveTo(X - 6, Y - 6); ctx.lineTo(X + 6, Y + 6); ctx.moveTo(X + 6, Y - 6); ctx.lineTo(X - 6, Y + 6); }
  else if (m.k === 'gd') { ctx.moveTo(X, Y - 7); ctx.lineTo(X + 7, Y); ctx.lineTo(X, Y + 7); ctx.lineTo(X - 7, Y); ctx.closePath(); }
  else if (m.k === 'stkL') { ctx.moveTo(X - 9, Y - 9); ctx.lineTo(X + 9, Y + 9); ctx.rect(X - 4, Y - 4, 8, 8); }
  else if (m.k === 'stk') { ctx.rect(X - 5, Y - 5, 10, 10); ctx.moveTo(X - 5, Y - 5); ctx.lineTo(X + 5, Y + 5); }
  else if (m.k === 'obj') { ctx.stroke(); ctx.save(); ctx.setLineDash([5, 4]); ctx.lineWidth = 1.2; ctx.beginPath(); for (const L of m.lines || []) { if (L.x !== undefined) { ctx.moveTo(sx(L.x), sy(L.a) + 12); ctx.lineTo(sx(L.x), sy(L.b) - 12); } else { ctx.moveTo(sx(L.a) - 12, sy(L.y)); ctx.lineTo(sx(L.b) + 12, sy(L.y)); } } ctx.stroke(); ctx.restore(); ctx.beginPath(); ctx.arc(X, Y, 4, 0, 7); } /* 1.736 : alignement sur un autre vecteur : traits pointillés */
  else if (m.k === 'hor' || m.k === 'ver' || m.k === 'ang' || m.k === 'ext') { ctx.stroke(); ctx.save(); ctx.setLineDash([5, 4]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(sx(m.from[0]), sy(m.from[1])); ctx.lineTo(X, Y); ctx.stroke(); ctx.restore(); ctx.beginPath(); ctx.arc(X, Y, 4, 0, 7); }
  else if (m.k === 'org') { ctx.arc(X, Y, 7, 0, 7); ctx.moveTo(X - 11, Y); ctx.lineTo(X + 11, Y); ctx.moveTo(X, Y - 11); ctx.lineTo(X, Y + 11); }
  else if (m.k === 'on') { ctx.moveTo(X - 5, Y - 6); ctx.lineTo(X + 5, Y - 6); ctx.lineTo(X - 5, Y + 6); ctx.lineTo(X + 5, Y + 6); ctx.closePath(); }
  else if (m.k === 'free') { ctx.lineWidth = 1.6; ctx.arc(X, Y, 5, 0, 7); }
  else if (m.k === 'cen') { ctx.arc(X, Y, 6, 0, 7); ctx.moveTo(X - 9, Y); ctx.lineTo(X + 9, Y); ctx.moveTo(X, Y - 9); ctx.lineTo(X, Y + 9); }
  else { ctx.arc(X, Y, 6, 0, 7); ctx.moveTo(X - 10, Y - 6); ctx.lineTo(X + 10, Y - 6); }
  ctx.stroke(); ctx.font = '600 11px ' + C.mono; ctx.fillText(((LANG === 'fr' ? SNAP_LBL[m.k] : (LD() && LD().SNAP && LD().SNAP[m.k]) || SNAP_EN[m.k]) || '' + (m.k === 'ang' ? ' ' + m.a + '°' : '')) + (m.sub ? ' · ' + ((LANG === 'fr' ? SNAP_LBL[m.sub] : (LD() && LD().SNAP && LD().SNAP[m.sub]) || SNAP_EN[m.sub]) || '') : '') + (S.ui.tool === 'poly' && !pen.length && m.k === 'end' && typeof penContAt === 'function' && penContAt(m) ? ' · ' + tr('prolonger') : ''), X + 10, Y - 9); ctx.restore();
}
function outXY(x, y) { const o = originOf(S.stock); return [x - o[0], y - o[1]]; }
function inXY(x, y) { const o = originOf(S.stock); return [x + o[0], y + o[1]]; }

// ---------- tests de clic ----------
function edgeDist(s, p) { const n = s.pts.length; let b = Infinity; for (let i = 0; i < n - (s.closed ? 0 : 1); i++) b = Math.min(b, segDist(p, s.pts[i], s.pts[(i + 1) % n])); return b; }
function hitEdge(p, px = 7) { const tol = px / S.view.s; let best = null, bd = tol; for (const s of S.shapes) { if (!editable(s)) continue; const d = edgeDist(s, p) - (S.sel.has(s.id) ? 0.25 * tol : 0); if (d <= bd) { bd = d; best = s; } } return best; } // 1.645 (issue 91) : traits superposés : celui du dessus (le plus récent), et de préférence un vecteur déjà sélectionné
function hitShape(p) { return hitEdge(p, 6) || null; } // sélection sur le trait uniquement (les formes empilées restent accessibles)
function hitSelInside(p) { let best = null, ba = Infinity; for (const s of selShapes()) if (editable(s) && s.closed && pip(p, s.pts)) { const a = Math.abs(area(s.pts)); if (a < ba) { ba = a; best = s; } } return best; } // glisser une sélection depuis l'intérieur
function guideLk(axis) { const g = S.guides, k = axis === 'x' ? 'lx' : 'ly'; if (!Array.isArray(g[k])) g[k] = []; while (g[k].length < g[axis].length) g[k].push(false); g[k].length = g[axis].length; return g[k]; }
function guideDel(axis, i) { guideLk(axis).splice(i, 1); S.guides[axis].splice(i, 1); }
function hitGuide(X, Y, all) { for (const axis of ['x', 'y']) { const L = guideLk(axis); for (let i = 0; i < S.guides[axis].length; i++) if (Math.abs((axis === 'x' ? sx(S.guides.x[i]) - X : sy(S.guides.y[i]) - Y)) < 4 && (all || !L[i])) return { axis, i }; } return null; }
function guideOpen(gd) { if (curTab !== 'dessin') setTab('dessin'); if (S.ui.tool !== 'select') setTool('select'); S.ui.dsec = 'guides'; dRefresh(); renderGuides(); const li = $('#guideList').querySelector('[data-g="' + gd.axis + gd.i + '"]'); if (li) { li.classList.add('hl'); li.scrollIntoView({ block: 'nearest' }); const inp = li.querySelector('input'); if (inp) { inp.focus(); inp.select(); } setTimeout(() => li.classList.remove('hl'), 1500); } }
// extrémités de deux vecteurs ouverts (ou d'un même vecteur) qui se touchent près du point : un coin à joindre avant le congé
function findJunction(p) { const tol = Math.max(0.05, +S.ui.joinTol || 0.5), pr = 12 / S.view.s, E = [];
  for (const s of S.shapes) { if (!editable(s) || s.closed || s.nodes.length < 2) continue; const N = s.nodes; for (const k of [0, N.length - 1]) if (Math.hypot(N[k].x - p[0], N[k].y - p[1]) < pr) E.push({ s, k, n: N[k] }); }
  for (let a = 0; a < E.length; a++) for (let b = a + 1; b < E.length; b++) { const A = E[a], B = E[b]; if (A.s === B.s && (A.k === B.k || A.s.nodes.length < 3)) continue; if (Math.hypot(A.n.x - B.n.x, A.n.y - B.n.y) <= tol) return { A, B, p: [A.n.x, A.n.y], join: true }; }
  return null; }
function cornerByJoin(J, kind, val) { const keep = S.shapes.slice(), tps = S.tps.map(t => t.shapeIds.slice()), tol = Math.max(0.05, +S.ui.joinTol || 0.5); let s, i;
  if (J.A.s === J.B.s) { s = J.A.s; const N = s.nodes, f = N[0], l = N[N.length - 1]; f.i = l.i; N.pop(); s.closed = true; refresh(s); i = 0; }
  else { const r = joinNodes([J.A.s.nodes, J.B.s.nodes], tol, 'line'), ids = new Set([J.A.s.id, J.B.s.id]); S.shapes = S.shapes.filter(x => !ids.has(x.id)); s = mkShape(r.nodes, r.closed, { layer: J.A.s.layer, g: J.A.s.g });
    if (!s) { S.shapes = keep; return false; } for (const tp of S.tps) if (tp.shapeIds.some(id => ids.has(id))) tp.shapeIds = [...tp.shapeIds.filter(id => !ids.has(id)), s.id]; let bd = Infinity; s.nodes.forEach((n, k) => { const d = Math.hypot(n.x - J.p[0], n.y - J.p[1]); if (d < bd) { bd = d; i = k; } }); }
  if (canCorner(s, i) && applyCorner(s, i, kind, val, 0.999)) return true;
  S.shapes = keep; S.tps.forEach((t, k) => t.shapeIds = tps[k]); if (J.A.s === J.B.s) { const N = J.A.s.nodes; J.A.s.closed = false; N.push(NODE(J.B.n.x, J.B.n.y, J.B.n.i)); N[0].i = null; refresh(J.A.s); } return false; }
function findCorner(p) { let best = null, bd = 12 / S.view.s; for (const s of S.shapes) { if (!editable(s)) continue; s.nodes.forEach((n, i) => { const d = Math.hypot(n.x - p[0], n.y - p[1]); if (d < bd && canCorner(s, i)) { bd = d; best = { s, i, p: [n.x, n.y] }; } }); } return best; }
function edgePortion(s, p) { // portion qui serait supprimée par Ajuster (pour l'aperçu)
  const others = S.shapes.filter(o => o !== s && shown(o)), xs = intersParams(s, others), { u } = paramAt(s, p), ns = nseg(s);
  if (!xs.length) return s.pts.concat(s.closed ? [s.pts[0]] : []);
  let a = xs.filter(x => x < u).pop(), b = xs.find(x => x > u);
  if (s.closed) { if (xs.length < 2) return null; if (a === undefined) a = xs[xs.length - 1] - ns; if (b === undefined) b = xs[0] + ns; } else { if (a === undefined) a = 0; if (b === undefined) b = ns; }
  return refresh({ nodes: extractNodes(s, a < 0 ? a + ns : a, (a < 0 ? a + ns : a) + (b - a)), closed: false }).pts;
}

// ---------- texte ----------
function textNodes(str, h, at, cmdsOver) {
  const f = S.font, upm = f.unitsPerEm || 1000, cap = (f.tables.os2 && f.tables.os2.sCapHeight) || upm * 0.7, size = h * upm / cap;
  const cmds = cmdsOver || f.getPath(str, 0, 0, size).commands, out = []; let cur = null;
  const P = (x, y) => [at[0] + x, at[1] - y];
  const flush = z => { if (cur) { if (z || !f.singleLine) { if (cur.length > 2) { const a = cur[0], b = cur[cur.length - 1]; if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) { a.i = b.i; cur.pop(); } out.push(cur); } } else if (cur.length >= 2) { cur.open = true; out.push(cur); } } cur = null; };
  for (const c of cmds) {
    if (c.type === 'M') { flush(false); const p = P(c.x, c.y); cur = [NODE(p[0], p[1])]; continue; }
    if (!cur) continue; const last = cur[cur.length - 1], p0 = [last.x, last.y];
    if (c.type === 'L') { const p = P(c.x, c.y); cur.push(NODE(p[0], p[1])); }
    else if (c.type === 'Q') { const q = P(c.x1, c.y1), p3 = P(c.x, c.y); last.o = [(q[0] - p0[0]) * 2 / 3, (q[1] - p0[1]) * 2 / 3]; cur.push(NODE(p3[0], p3[1], [(q[0] - p3[0]) * 2 / 3, (q[1] - p3[1]) * 2 / 3])); }
    else if (c.type === 'C') { const c1 = P(c.x1, c.y1), c2 = P(c.x2, c.y2), p3 = P(c.x, c.y); last.o = [c1[0] - p0[0], c1[1] - p0[1]]; cur.push(NODE(p3[0], p3[1], [c2[0] - p3[0], c2[1] - p3[1]])); }
    else if (c.type === 'Z') flush(true);
  }
  flush(false); return out;
}

// ---------- import SVG (courbes conservées) ----------
function parsePathNodes(d) {
  const s = d || '', subs = []; let i = 0, cur = null, x = 0, y = 0, sx0 = 0, sy0 = 0, cmd = null, lastC = '', lcx = 0, lcy = 0, lqx = 0, lqy = 0;
  const ws = () => { while (i < s.length && /[\s,]/.test(s[i])) i++; };
  const num = () => { ws(); const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i, i + 40)); if (!m) throw 0; i += m[0].length; return parseFloat(m[0]); };
  const flag = () => { ws(); const ch = s[i]; if (ch !== '0' && ch !== '1') throw 0; i++; return ch === '1'; };
  const ensure = () => { if (!cur) cur = { nodes: [NODE(x, y)], closed: false }; };
  const last = () => cur.nodes[cur.nodes.length - 1];
  const line = (px, py) => { ensure(); cur.nodes.push(NODE(px, py)); };
  const cubic = (c1x, c1y, c2x, c2y, px, py) => { ensure(); const l = last(); l.o = [c1x - l.x, c1y - l.y]; cur.nodes.push(NODE(px, py, [c2x - px, c2y - py])); };
  const arc = (rx, ry, phi, fa, fs, x2, y2) => {
    if (!rx || !ry) { line(x2, y2); return; } rx = Math.abs(rx); ry = Math.abs(ry);
    const p = phi * Math.PI / 180, cp = Math.cos(p), sp = Math.sin(p), dx = (x - x2) / 2, dy = (y - y2) / 2;
    const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy; const lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry); if (lam > 1) { const q = Math.sqrt(lam); rx *= q; ry *= q; }
    const nu = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, de = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    let co = de ? Math.sqrt(Math.max(0, nu / de)) : 0; if (fa === fs) co = -co;
    const cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx, cx = cp * cxp - sp * cyp + (x + x2) / 2, cy = sp * cxp + cp * cyp + (y + y2) / 2;
    const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry); let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
    const m = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9)), ph = dt / m, al = 4 / 3 * Math.tan(ph / 4);
    const E = t => [cx + cp * rx * Math.cos(t) - sp * ry * Math.sin(t), cy + sp * rx * Math.cos(t) + cp * ry * Math.sin(t)];
    const Ed = t => [-cp * rx * Math.sin(t) - sp * ry * Math.cos(t), -sp * rx * Math.sin(t) + cp * ry * Math.cos(t)];
    const circ = Math.abs(rx - ry) <= 1e-9 * Math.max(rx, ry); // arc de cercle : vrais arcs
    for (let k = 0; k < m; k++) { const ta = t1 + ph * k, tb = ta + ph, A = E(ta), B = E(tb), da = Ed(ta), db = Ed(tb); ensure(); const l = last(); cubic(A[0] + al * da[0], A[1] + al * da[1], B[0] - al * db[0], B[1] - al * db[1], k === m - 1 ? x2 : B[0], k === m - 1 ? y2 : B[1]); if (circ) l.b = Math.tan(ph / 4); }
  };
  try {
    while (true) {
      ws(); if (i >= s.length) break;
      if (/[a-zA-Z]/.test(s[i])) { cmd = s[i]; i++; } else if (!cmd) break;
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
      if (C === 'M') { let nx = num(), ny = num(); if (rel) { nx += x; ny += y; } if (cur && cur.nodes.length > 1) subs.push(cur); x = nx; y = ny; sx0 = x; sy0 = y; cur = { nodes: [NODE(x, y)], closed: false }; cmd = rel ? 'l' : 'L'; lastC = 'M'; continue; }
      if (C === 'Z') { if (cur) { const a = cur.nodes[0], b = last(); if (cur.nodes.length > 1 && Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) { a.i = b.i; cur.nodes.pop(); } cur.closed = true; if (cur.nodes.length > 1) subs.push(cur); cur = null; } x = sx0; y = sy0; cmd = null; lastC = 'Z'; continue; }
      if (C === 'L') { let nx = num(), ny = num(); if (rel) { nx += x; ny += y; } line(nx, ny); x = nx; y = ny; }
      else if (C === 'H') { let nx = num(); if (rel) nx += x; line(nx, y); x = nx; }
      else if (C === 'V') { let ny = num(); if (rel) ny += y; line(x, ny); y = ny; }
      else if (C === 'C') { let a = num(), b = num(), c = num(), e = num(), f = num(), g = num(); if (rel) { a += x; b += y; c += x; e += y; f += x; g += y; } cubic(a, b, c, e, f, g); lcx = c; lcy = e; x = f; y = g; }
      else if (C === 'S') { let c = num(), e = num(), f = num(), g = num(); if (rel) { c += x; e += y; f += x; g += y; } const r = lastC === 'C' || lastC === 'S'; cubic(r ? 2 * x - lcx : x, r ? 2 * y - lcy : y, c, e, f, g); lcx = c; lcy = e; x = f; y = g; }
      else if (C === 'Q') { let a = num(), b = num(), f = num(), g = num(); if (rel) { a += x; b += y; f += x; g += y; } cubic(x + (a - x) * 2 / 3, y + (b - y) * 2 / 3, f + (a - f) * 2 / 3, g + (b - g) * 2 / 3, f, g); lqx = a; lqy = b; x = f; y = g; }
      else if (C === 'T') { let f = num(), g = num(); if (rel) { f += x; g += y; } const r = lastC === 'Q' || lastC === 'T', a = r ? 2 * x - lqx : x, b = r ? 2 * y - lqy : y; cubic(x + (a - x) * 2 / 3, y + (b - y) * 2 / 3, f + (a - f) * 2 / 3, g + (b - g) * 2 / 3, f, g); lqx = a; lqy = b; x = f; y = g; }
      else if (C === 'A') { const rx = num(), ry = num(), ph = num(), fa = flag(), fs = flag(); let f = num(), g = num(); if (rel) { f += x; g += y; } ensure(); arc(rx, ry, ph, fa, fs, f, g); x = f; y = g; }
      else break;
      lastC = C;
    }
  } catch (e) { }
  if (cur && cur.nodes.length > 1) subs.push(cur);
  return subs;
}
function elementNodes(el) {
  const tag = el.tagName.toLowerCase(), A = n => parseFloat(el.getAttribute(n)) || 0;
  if (tag === 'path') return parsePathNodes(el.getAttribute('d'));
  if (tag === 'rect') { const x = A('x'), y = A('y'), w = A('width'), h = A('height'); if (w <= 0 || h <= 0) return []; const s = refresh({ nodes: rectNodes(x, y, x + w, y + h), closed: true }); const rx = Math.min(A('rx') || A('ry'), w / 2, h / 2); if (rx > 0) cornerAllNodes(s, 'fillet', rx); return [{ nodes: s.nodes, closed: true }]; }
  if (tag === 'circle') { const r = A('r'); return r > 0 ? [{ nodes: ellipseNodes([A('cx'), A('cy')], r, r), closed: true }] : []; }
  if (tag === 'ellipse') { const rx = A('rx'), ry = A('ry'); return rx > 0 && ry > 0 ? [{ nodes: ellipseNodes([A('cx'), A('cy')], rx, ry), closed: true }] : []; }
  if (tag === 'line') return [{ nodes: [NODE(A('x1'), A('y1')), NODE(A('x2'), A('y2'))], closed: false }];
  if (tag === 'polyline' || tag === 'polygon') { const v = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(parseFloat), nodes = []; for (let i = 0; i + 1 < v.length; i += 2) nodes.push(NODE(v[i], v[i + 1])); return nodes.length > 1 ? [{ nodes, closed: tag === 'polygon' }] : []; }
  return [];
}
const INK_NS = 'http://www.inkscape.org/namespaces/inkscape';
const svgIsLayer = (g, root) => g.getAttributeNS(INK_NS, 'groupmode') === 'layer' || g.getAttribute('inkscape:groupmode') === 'layer' || (g.parentNode === root && g.hasAttribute('data-name'));
function svgLayerOf(el, root) { for (let g = el.parentNode; g && g !== root; g = g.parentNode) if (g.nodeName.toLowerCase() === 'g' && svgIsLayer(g, root)) return g; return null; }
const svgLayerName = g => (g.getAttributeNS(INK_NS, 'label') || g.getAttribute('inkscape:label') || g.getAttribute('data-name') || g.id || 'Calque').trim();
const svgLayerCol = g => { const c = g.getAttribute('stroke'); return c && /^#[0-9a-f]{6}$/i.test(c) ? c : null; };
function importSVG(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'); const svg = doc.querySelector('svg'); if (!svg) throw new Error('Fichier SVG illisible.');
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-20000px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden';
  const node = document.importNode(svg, true);
  const vbA = (node.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(parseFloat), wA = node.getAttribute('width');
  if ((!wA || /%$/.test(wA)) && vbA.length === 4 && vbA[2] > 0) { node.setAttribute('width', vbA[2]); node.setAttribute('height', vbA[3]); }
  host.appendChild(node); document.body.appendChild(host);
  const k = 25.4 / 96, out = [];
  try {
    node.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon').forEach(el => {
      if (el.closest('defs,clipPath,mask,symbol,pattern,marker')) return;
      const m = el.getCTM(); if (!m) return; const lg = svgLayerOf(el, node);
      for (const sp of elementNodes(el)) { const s = { nodes: sp.nodes, closed: sp.closed, lg }; transformShape(s, ([x, y]) => [(m.a * x + m.c * y + m.e) * k, -(m.b * x + m.d * y + m.f) * k]); if (s.pts.length > 1) out.push(s); }
    });
  } finally { host.remove(); }
  if (!out.length) throw new Error('Aucun vecteur trouvé dans ce SVG.');
  /* calques Inkscape (groupes « layer ») ou Illustrator / COPO (groupes de premier niveau avec data-name) → calques COPO */
  const gs = [...new Set(out.map(s => s.lg))];
  if (gs.length > 1) { const nm = g => g ? svgLayerName(g) : tr('Sans calque'), map = impLayers(gs.map(g => ({ name: nm(g), color: g && svgLayerCol(g), hidden: !!g && /display\s*:\s*none/.test(g.getAttribute('style') || '') })));
    for (const s of out) s.layer = map[nm(s.lg)]; }
  return placeImported(out);
}
const IMP_PAL = ['#161616', '#c0392b', '#1f6fe0', '#12935a', '#9b3ad1', '#d35400', '#00838f', '#7f8c8d'];
/* calques d'un fichier importé → calques COPO (seulement s'il y en a plusieurs) ; un calque COPO de même nom est réutilisé. L : [{ name, color, hidden }] */
function impLayers(L, pre) { const map = {}; if (L.length < 2) return map;
  for (const q of L) { const nm = (pre || '') + q.name; let l = S.layers.find(x => x.name === nm); if (!l) { l = { id: uid(), name: nm, visible: !q.hidden, locked: false, color: q.color || IMP_PAL[S.layers.length % IMP_PAL.length] }; S.layers.push(l); } map[q.name] = l.id; }
  return map; }
function placeImported(out) {
  const bb = bbox(out), st = S.stock, fits = bb.w <= st.w && bb.h <= st.h;
  const dx = fits ? (st.w - bb.w) / 2 - bb.x0 : -bb.x0, dy = fits ? (st.h - bb.h) / 2 - bb.y0 : -bb.y0, g = out.length > 1 ? uid() : null;
  S.sel.clear(); for (const s of out) { transformShape(s, q => [q[0] + dx, q[1] + dy]); const n = mkShape(s.nodes, s.closed, { g, layer: s.layer }); if (n && layerOf(n).visible) S.sel.add(n.id); }
  if (out.some(s => s.layer)) renderLayers();
  return out.length;
}

// ---------- import DXF ----------
function dxfPairs(text) {
  const L = text.split(/\r?\n/), out = [];
  for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i].trim(), 10); if (isNaN(c)) { i--; continue; } out.push([c, L[i + 1].replace(/\s+$/, '')]); }
  return out;
}
function dxfParse(text) {
  if (/^AutoCAD Binary DXF/.test(text)) throw new Error('DXF binaire non pris en charge : réenregistrez-le en DXF ASCII (texte).');
  const P = dxfPairs(text), hdr = {}, blocks = {}, ents = [];
  let sec = null, i = 0, cur = null, blk = null, var_ = null, list = ents, lay = null; const lays = {};
  const flush = () => { if (cur) { (blk ? blk.ents : list).push(cur); cur = null; } };
  for (; i < P.length; i++) {
    const [c, v] = P[i];
    if (c === 0 && v === 'SECTION') { flush(); const n = P[i + 1]; sec = n && n[0] === 2 ? n[1] : null; i++; continue; }
    if (c === 0 && v === 'ENDSEC') { flush(); sec = null; continue; }
    if (sec === 'HEADER') { if (c === 9) var_ = v; else if (var_ && hdr[var_] === undefined) hdr[var_] = v; continue; }
    if (sec === 'TABLES') { /* table LAYER : couleur (62 = index AutoCAD, 420 = RVB) et calque éteint (62 < 0) */
      if (c === 0) lay = v === 'LAYER' ? { n: null } : null; else if (lay) { if (c === 2) lay.n = v; else if (c === 62) { const a = +v; lay.off = a < 0; lay.aci = Math.abs(a); } else if (c === 420) lay.rgb = '#' + ((+v) & 0xffffff).toString(16).padStart(6, '0');
        if (lay.n != null) lays[lay.n] = lay; }
      continue; }
    if (sec === 'BLOCKS') {
      if (c === 0 && v === 'BLOCK') { flush(); blk = { name: '', bx: 0, by: 0, ents: [], head: true }; continue; }
      if (c === 0 && v === 'ENDBLK') { flush(); if (blk) blocks[blk.name] = blk; blk = null; continue; }
      if (blk && blk.head) { if (c === 0) blk.head = false; else { if (c === 2) blk.name = v; if (c === 10) blk.bx = +v; if (c === 20) blk.by = +v; continue; } }
    }
    if (sec !== 'ENTITIES' && !(sec === 'BLOCKS' && blk)) continue;
    if (c === 0) { flush(); cur = { type: v, g: [] }; continue; }
    if (cur) cur.g.push([c, v]);
  }
  flush();
  const ACI = { 1: '#d62728', 2: '#b59a00', 3: '#2ca02c', 4: '#00838f', 5: '#1f6fe0', 6: '#c2185b', 7: '#161616', 8: '#7f8c8d', 9: '#a0a0a0' }, lcol = {}, lhid = {};
  for (const [n, q] of Object.entries(lays)) { const c = q.rgb || ACI[q.aci]; if (c) lcol[n] = c; if (q.off) lhid[n] = true; }
  return { hdr, blocks, ents, lcol, lhid };
}
const dxfGet = (e, c, d) => { const p = e.g.find(x => x[0] === c); return p ? (isNaN(+p[1]) ? p[1] : +p[1]) : d; };
const dxfAll = (e, c) => e.g.filter(x => x[0] === c).map(x => +x[1]);
// arc de cercle unité transformé par une matrice affine (a,b,c,d,e,f) : x' = a x + c y + e ; y' = b x + d y + f
function dxfArcNodes(cx, cy, r, a0, sweep, M) { return arcNodes([cx, cy], r, a0, sweep).map(n => dxfTN(n, M)); }
function dxfTN(n, M) { const x = M[0] * n.x + M[2] * n.y + M[4], y = M[1] * n.x + M[3] * n.y + M[5], tv = h => h ? [M[0] * h[0] + M[2] * h[1], M[1] * h[0] + M[3] * h[1]] : null, o = NODE(x, y, tv(n.i), tv(n.o), n.sm);
  if (isArcB(n.b)) { const l1 = Math.hypot(M[0], M[1]), l2 = Math.hypot(M[2], M[3]), det = M[0] * M[3] - M[1] * M[2]; if (Math.abs(l1 - l2) <= 1e-9 * Math.max(l1, l2) && Math.abs(M[0] * M[2] + M[1] * M[3]) <= 1e-9 * l1 * l2) o.b = det < 0 ? -n.b : n.b; } // arc : gardé si la transformation garde les cercles (miroir = sens inversé)
  return o; }
const dxfMul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
// ajoute un tronçon (liste de nœuds) à une suite en fusionnant le point commun
function dxfAppend(path, seg) { if (!seg.length) return; if (!path.length) { path.push(...seg); return; } const t = path[path.length - 1]; t.o = seg[0].o; if ('b' in seg[0]) t.b = seg[0].b; else delete t.b; for (let k = 1; k < seg.length; k++) path.push(seg[k]); }
function dxfBulgeSeg(p1, p2, b, M) {
  if (!b || Math.abs(b) < 1e-9) return [dxfTN(NODE(p1[0], p1[1]), M), dxfTN(NODE(p2[0], p2[1]), M)];
  const vx = p2[0] - p1[0], vy = p2[1] - p1[1], L = Math.hypot(vx, vy); if (L < 1e-12) return [dxfTN(NODE(p1[0], p1[1]), M)];
  const k = (1 - b * b) / (4 * b), cx = (p1[0] + p2[0]) / 2 - vy * k, cy = (p1[1] + p2[1]) / 2 + vx * k, r = Math.hypot(p1[0] - cx, p1[1] - cy);
  const nodes = dxfArcNodes(cx, cy, r, Math.atan2(p1[1] - cy, p1[0] - cx), 4 * Math.atan(b), M);
  nodes[0].sm = false; nodes[nodes.length - 1].sm = false; return nodes;
}
function dxfPoly(verts, closed, M) {
  const path = []; const n = verts.length; if (n < 2) return null;
  for (let k = 0; k < (closed ? n : n - 1); k++) { const a = verts[k], b = verts[(k + 1) % n]; dxfAppend(path, dxfBulgeSeg([a.x, a.y], [b.x, b.y], a.b, M)); }
  if (closed && path.length > 2) { const f = path[0], l = path[path.length - 1]; if (Math.hypot(f.x - l.x, f.y - l.y) < 1e-6) { f.i = l.i; path.pop(); } }
  return { nodes: path, closed: closed && path.length > 2 };
}
function dxfSpline(e, M) {
  const deg = dxfGet(e, 71, 3), kn = dxfAll(e, 40), xs = dxfAll(e, 10), ys = dxfAll(e, 20), ws = dxfAll(e, 41), closed = !!(dxfGet(e, 70, 0) & 1);
  let pts = [];
  if (xs.length > deg && kn.length >= xs.length + deg + 1) {
    const cp = xs.map((x, k) => [x, ys[k] || 0, ws[k] || 1]), n = cp.length, lo = kn[deg], hi = kn[n], N = Math.max(24, n * 12);
    const ev = t => { let s = deg; while (s < n - 1 && t >= kn[s + 1]) s++; const d = []; for (let j = 0; j <= deg; j++) { const q = cp[s - deg + j]; d.push([q[0] * q[2], q[1] * q[2], q[2]]); }
      for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) { const ii = s - deg + j, den = kn[ii + deg - r + 1] - kn[ii], a = den ? (t - kn[ii]) / den : 0; d[j] = [0, 1, 2].map(m => (1 - a) * d[j - 1][m] + a * d[j][m]); }
      return [d[deg][0] / d[deg][2], d[deg][1] / d[deg][2]]; };
    for (let k = 0; k <= N; k++) pts.push(ev(lo + (hi - lo) * Math.min(k / N, 1 - 1e-12)));
    pts[pts.length - 1] = ev(hi - 1e-9 * (hi - lo));
  } else { const fx = dxfAll(e, 11), fy = dxfAll(e, 21); pts = (fx.length ? fx : xs).map((x, k) => [x, (fx.length ? fy : ys)[k] || 0]); }
  if (pts.length < 2) return null;
  const simp = pts.filter((p, k) => k === 0 || Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]) > 1e-6);
  let isClosed = closed || (simp.length > 2 && Math.hypot(simp[0][0] - simp[simp.length - 1][0], simp[0][1] - simp[simp.length - 1][1]) < 1e-6);
  if (isClosed && simp.length > 2 && Math.hypot(simp[0][0] - simp[simp.length - 1][0], simp[0][1] - simp[simp.length - 1][1]) < 1e-6) simp.pop();
  return { nodes: simp.map(p => dxfTN(NODE(p[0], p[1]), M)), closed: isClosed && simp.length > 2 };
}
function dxfEntity(e, M, D, out, depth) {
  const ocs = dxfGet(e, 230, 1) < 0, Mo = ocs ? dxfMul(M, [-1, 0, 0, 1, 0, 0]) : M, push = (r, kind) => { if (r && r.nodes.length > 1) out.push({ ...r, layer: String(dxfGet(e, 8, '0')) }); else if (kind) D.skip[kind] = (D.skip[kind] || 0) + 1; };
  switch (e.type) {
    case 'LINE': push({ nodes: [dxfTN(NODE(dxfGet(e, 10, 0), dxfGet(e, 20, 0)), M), dxfTN(NODE(dxfGet(e, 11, 0), dxfGet(e, 21, 0)), M)], closed: false }); break;
    case 'CIRCLE': { const ns = dxfArcNodes(dxfGet(e, 10, 0), dxfGet(e, 20, 0), dxfGet(e, 40, 0), 0, 2 * Math.PI, Mo); const l = ns.pop(); ns[0].i = l.i; ns.forEach(n => n.sm = true); push({ nodes: ns, closed: true }); break; }
    case 'ARC': { let a0 = dxfGet(e, 50, 0), a1 = dxfGet(e, 51, 360); let sw = a1 - a0; while (sw <= 0) sw += 360; push({ nodes: dxfArcNodes(dxfGet(e, 10, 0), dxfGet(e, 20, 0), dxfGet(e, 40, 0), a0 * Math.PI / 180, sw * Math.PI / 180, Mo), closed: false }); break; }
    case 'ELLIPSE': {
      const cx = dxfGet(e, 10, 0), cy = dxfGet(e, 20, 0), mx = dxfGet(e, 11, 1), my = dxfGet(e, 21, 0), ra = dxfGet(e, 40, 1), t0 = dxfGet(e, 41, 0), t1 = dxfGet(e, 42, 2 * Math.PI);
      const ext = dxfGet(e, 230, 1) < 0 ? -1 : 1, E = [mx, my, -my * ra * ext, mx * ra * ext, cx, cy];
      let sw = t1 - t0; while (sw <= 1e-9) sw += 2 * Math.PI; const full = Math.abs(sw - 2 * Math.PI) < 1e-6, ns = dxfArcNodes(0, 0, 1, t0, sw, dxfMul(M, E));
      if (full) { const l = ns.pop(); ns[0].i = l.i; ns.forEach(n => n.sm = true); } push({ nodes: ns, closed: full }); break;
    }
    case 'LWPOLYLINE': { const xs = dxfAll(e, 10), verts = []; let v = null; for (const [c, val] of e.g) { if (c === 10) { v = { x: +val, y: 0, b: 0 }; verts.push(v); } else if (v && c === 20) v.y = +val; else if (v && c === 42) v.b = +val; } if (xs.length) push(dxfPoly(verts, !!(dxfGet(e, 70, 0) & 1), Mo)); break; }
    case 'POLYLINE': { const fl = dxfGet(e, 70, 0); if (fl & (16 | 64)) { D.skip['POLYLINE 3D'] = (D.skip['POLYLINE 3D'] || 0) + 1; break; } push(dxfPoly(e.verts || [], !!(fl & 1), (fl & 8) ? M : Mo)); break; }
    case 'SPLINE': push(dxfSpline(e, M), 'SPLINE'); break;
    case 'INSERT': {
      const b = D.blocks[dxfGet(e, 2, '')]; if (!b || depth > 8) break;
      const sx = dxfGet(e, 41, 1), sy = dxfGet(e, 42, 1), r = dxfGet(e, 50, 0) * Math.PI / 180, co = Math.cos(r), si = Math.sin(r), ix = dxfGet(e, 10, 0), iy = dxfGet(e, 20, 0);
      const nc = Math.max(1, dxfGet(e, 70, 1)), nr = Math.max(1, dxfGet(e, 71, 1)), dc = dxfGet(e, 44, 0), dr = dxfGet(e, 45, 0);
      for (let ci = 0; ci < nc; ci++) for (let ri = 0; ri < nr; ri++) {
        const ox = ix + co * ci * dc - si * ri * dr, oy = iy + si * ci * dc + co * ri * dr;
        let T = [co * sx, si * sx, -si * sy, co * sy, ox, oy]; T = dxfMul(T, [1, 0, 0, 1, -b.bx, -b.by]); if (ocs) T = dxfMul([-1, 0, 0, 1, 0, 0], T);
        for (const be of b.ents) dxfEntity(be, dxfMul(M, T), D, out, depth + 1);
      }
      break;
    }
    default: if (!['VERTEX', 'SEQEND', 'ATTRIB', 'ATTDEF', 'VIEWPORT'].includes(e.type)) D.skip[e.type] = (D.skip[e.type] || 0) + 1;
  }
}
// regroupe les POLYLINE et leurs VERTEX
function dxfGroupPolylines(list) {
  const out = []; let pl = null;
  for (const e of list) {
    if (e.type === 'POLYLINE') { pl = e; pl.verts = []; out.push(e); continue; }
    if (e.type === 'VERTEX' && pl) { if (!(dxfGet(e, 70, 0) & 16)) pl.verts.push({ x: dxfGet(e, 10, 0), y: dxfGet(e, 20, 0), b: dxfGet(e, 42, 0) }); continue; }
    if (e.type === 'SEQEND') { pl = null; continue; }
    out.push(e);
  }
  return out;
}
// relie bout à bout les tracés ouverts dont les extrémités coïncident
function dxfChain(items, tol) {
  const open = items.filter(it => !it.closed), done = items.filter(it => it.closed), used = new Uint8Array(open.length), grid = new Map(), key = (x, y) => Math.round(x / tol) + ',' + Math.round(y / tol);
  const ends = it => [it.nodes[0], it.nodes[it.nodes.length - 1]];
  open.forEach((it, k) => { for (const n of ends(it)) { const kk = key(n.x, n.y); (grid.get(kk) || grid.set(kk, []).get(kk)).push(k); } });
  const find = (n, layer) => { const gx = Math.round(n.x / tol), gy = Math.round(n.y / tol); let best = -1, bd = tol;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const k of grid.get((gx + a) + ',' + (gy + b)) || []) { if (used[k] || open[k].layer !== layer) continue; for (const m of ends(open[k])) { const d = Math.hypot(m.x - n.x, m.y - n.y); if (d <= bd) { bd = d; best = k; } } }
    return best; };
  for (let k = 0; k < open.length; k++) {
    if (used[k]) continue; used[k] = 1; let ch = open[k].nodes.map(cloneNode); const layer = open[k].layer;
    for (let side = 0; side < 2; side++) {
      for (;;) {
        if (ch.length > 2 && Math.hypot(ch[0].x - ch[ch.length - 1].x, ch[0].y - ch[ch.length - 1].y) <= tol) break;
        const tip = side ? ch[0] : ch[ch.length - 1], j = find(tip, layer); if (j < 0) break; used[j] = 1;
        let add = open[j].nodes.map(cloneNode); const a0 = add[0];
        if (side === 0) { if (Math.hypot(a0.x - tip.x, a0.y - tip.y) > tol) add = reverseNodes(add); tip.o = add[0].o; if ('b' in add[0]) tip.b = add[0].b; else delete tip.b; tip.sm = false; ch = ch.concat(add.slice(1)); }
        else { if (Math.hypot(add[add.length - 1].x - tip.x, add[add.length - 1].y - tip.y) > tol) add = reverseNodes(add); tip.i = add[add.length - 1].i; ch = add.slice(0, -1).concat(ch); }
      }
    }
    const f = ch[0], l = ch[ch.length - 1]; let closed = false;
    if (ch.length > 2 && Math.hypot(f.x - l.x, f.y - l.y) <= tol) { f.i = l.i; ch.pop(); closed = true; }
    done.push({ nodes: ch, closed, layer });
  }
  return done;
}
// ---------- import Vectric (.crv3d, .crv, .v2m) : vecteurs, calques, dimensions du brut (1.569) ----------
// Format non publié, lu à partir d'exemples (Aspire 9 et 12.5) : conteneur « Compound File » de Microsoft, flux VectorData/2dDataV2
// (archive MFC : couches vcCadLayer, objets vcCadContour / vcCadPolyline…, chaque contour vdContour = liste de segments) et VectorData/MaterialSize.
// Segment : [type u8 : 0 droite, 1 arc (bombé comme en DXF), 2 Bézier][nb de points u32][drapeaux u32][points x,y,z en doubles][u32]
// puis, pour un arc, le bombé (double), pour une Bézier, les deux poignées (4 doubles). Les aperçus de parcours (calque système) sont ignorés.
function cfbRead(buf) {
  const u = new Uint8Array(buf), dv = new DataView(buf), U32 = o => dv.getUint32(o, true);
  if (u.length < 512 || U32(0) !== 0xE011CFD0 || U32(4) !== 0xE11AB1A1) throw new Error(tr('Ce fichier n’est pas un fichier Vectric (.crv3d, .crv).'));
  const ss = 1 << dv.getUint16(30, true), mss = 1 << dv.getUint16(32, true), nfat = U32(44), dir0 = U32(48), mcut = U32(56), mini0 = U32(60), dif0 = U32(68), ndif = U32(72), END = 0xFFFFFFFA;
  const so = i => (i + 1) * ss, difat = []; for (let k = 0; k < 109; k++) difat.push(U32(76 + 4 * k));
  for (let s = dif0, n = 0; n < ndif && s < END; n++) { for (let k = 0; k < ss / 4 - 1; k++) difat.push(U32(so(s) + 4 * k)); s = U32(so(s) + ss - 4); }
  const fat = []; for (const i of difat.slice(0, nfat)) for (let k = 0; k < ss / 4; k++) fat.push(U32(so(i) + 4 * k));
  const chain = s => { const o = []; let g = 0; while (s < END && g++ < 1e7) { o.push(s); s = fat[s]; } return o; };
  const rd = (s, n) => { const c = chain(s), out = new Uint8Array(c.length * ss); c.forEach((i, k) => out.set(u.subarray(so(i), so(i) + ss), k * ss)); return n === undefined ? out : out.subarray(0, n); };
  const dd = rd(dir0), ddv = new DataView(dd.buffer), ents = [];
  for (let k = 0; k < dd.length / 128; k++) { const b = k * 128, nl = ddv.getUint16(b + 64, true); let nm = ''; for (let j = 0; j + 1 < nl - 1; j += 2) nm += String.fromCharCode(ddv.getUint16(b + j, true)); ents.push({ name: nm, typ: dd[b + 66], l: ddv.getUint32(b + 68, true), r: ddv.getUint32(b + 72, true), c: ddv.getUint32(b + 76, true), st: ddv.getUint32(b + 116, true), sz: ddv.getUint32(b + 120, true) }); }
  const ms = ents[0] ? rd(ents[0].st) : new Uint8Array(0), mfat = []; for (const i of chain(mini0)) for (let k = 0; k < ss / 4; k++) mfat.push(U32(so(i) + 4 * k));
  const data = e => { if (e.sz >= mcut) return rd(e.st, e.sz); const out = new Uint8Array(e.sz); let s = e.st, o = 0, g = 0; while (s < END && o < e.sz && g++ < 1e7) { out.set(ms.subarray(s * mss, s * mss + Math.min(mss, e.sz - o)), o); o += mss; s = mfat[s]; } return out; };
  const files = {}, seen = new Set(), walk = (i, pre) => { if (i === 0xFFFFFFFF || !ents[i] || seen.has(i)) return; seen.add(i); const e = ents[i]; walk(e.l, pre); walk(e.r, pre); const p = pre + '/' + e.name; if (e.typ === 2) files[p] = data(e); else if (e.typ === 1 || e.typ === 5) walk(e.c, e.typ === 1 ? p : ''); };
  walk(0, ''); return files;
}
function vectricParse(buf) {
  const F = cfbRead(buf), d = F['/VectorData/2dDataV2']; if (!d) throw new Error(tr('Aucun dessin trouvé dans ce fichier Vectric.'));
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), n = d.length, U32 = o => dv.getUint32(o, true), F64 = o => dv.getFloat64(o, true);
  const eq = (o, b) => { for (let k = 0; k < b.length; k++) if (d[o + k] !== b[k]) return false; return true; }, asc = t => [...t].map(c => c.charCodeAt(0));
  const LAY = asc('vcCadLayer'), VDC = asc('vdContour'), hex = o => Array.from(d.subarray(o, o + 16), x => x.toString(16).padStart(2, '0')).join('');
  // couches : [balise de classe][version 4][GUID 16][nom CString Unicode : ff fe ff longueur]
  const layers = new Map(), lorder = [];
  for (let o = 2; o + 26 < n; o++) { if (U32(o) !== 4 || d[o + 20] !== 0xff || d[o + 21] !== 0xfe || d[o + 22] !== 0xff) continue; if (!(eq(o - 10, LAY) || (d[o - 1] >= 0x80 && d[o - 1] < 0xff))) continue;
    const ln = d[o + 23]; let nm = ''; for (let k = 0; k < ln; k++) nm += String.fromCharCode(dv.getUint16(o + 24 + 2 * k, true)); const g = hex(o + 4); if (!layers.has(g)) { layers.set(g, nm); lorder.push({ at: o, g }); } }
  const skipL = new Set(); if (lorder[0]) { const t = String.fromCharCode(...d.subarray(lorder[0].at, Math.min(n, lorder[0].at + 500))); if (/vcCad\w*Preview/.test(t)) skipL.add(lorder[0].g); }
  const gpos = []; // positions des GUID de couche dans le flux (propriétaire d'un contour)
  for (const g of layers.keys()) { const b = g.match(/../g).map(h => parseInt(h, 16)); for (let o = 0; o + 16 <= n; o++) if (d[o] === b[0] && eq(o, b)) gpos.push([o, g]); }
  gpos.sort((a, b) => a[0] - b[0]);
  const out = []; let curL = null, lastEnd = -1;
  for (let o = 4; o + 40 < n; o++) {
    const fl = U32(o + 4); if ((fl !== 0xFFFFFFFF && fl !== 0) || U32(o) < 5 || U32(o) > 15) continue; // 1.771 (issue 132) : drapeau 0 aussi (cercles d'Aspire 12.5) const tol = F64(o + 8); if (!(tol > 1e-9 && tol < 1)) continue;
    if (!(eq(o - 9, VDC) || (d[o - 1] >= 0x80 && d[o - 1] < 0xff))) continue;
    const cnt = U32(o + 26); if (cnt < 1 || cnt > 1e6) continue; let q = o + 30; const spans = []; let ok = true;
    for (let k = 0; k < cnt; k++) { if (q + 9 > n) { ok = false; break; } const kind = d[q], np = U32(q + 1); q += 9; if (np < 1 || np > 64 || kind > 2 || q + 24 * np + 4 > n) { ok = false; break; }
      const P = []; for (let i = 0; i < np; i++) P.push([F64(q + 24 * i), F64(q + 24 * i + 8)]); q += 24 * np + 4; let ex = null;
      if (kind === 1) { ex = F64(q); q += 8; } else if (kind === 2) { ex = [[F64(q), F64(q + 8)], [F64(q + 16), F64(q + 24)]]; q += 32; }
      if (!P.every(p => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) < 1e7 && Math.abs(p[1]) < 1e7)) { ok = false; break; } spans.push({ kind, P, ex }); }
    if (!ok || !spans.length) continue;
    // couche : GUID de couche le plus proche avant le contour (dans l'en-tête de l'objet), sinon celle du contour précédent s'il le suit de près (groupe de contours)
    let g = null; for (let k = gpos.length - 1; k >= 0; k--) { if (gpos[k][0] >= o) continue; if (o - gpos[k][0] < 700) g = gpos[k][1]; break; }
    const L = g || (o - lastEnd < 160 ? curL : null); curL = L; lastEnd = q;
    // matrice de l'objet (Aspire 12) : 9 doubles juste avant « Vectric__Version » qui précède le contour
    let M = null; const vv = asc('Vectric__Version'); for (let r = o - 60; r > o - 140 && r > 80; r--) if (eq(r, vv)) { const m = []; for (let k = 0; k < 9; k++) m.push(F64(r - 4 - 72 + 8 * k)); if (m.every(Number.isFinite) && Math.abs(m[8] - 1) < 1e-9) M = m; break; }
    if (L && !skipL.has(L)) out.push({ layer: layers.get(L), spans, M });
    o = q - 1;
  }
  let box = null; const ms = F['/VectorData/MaterialSize']; if (ms && ms.length >= 54) { const mv = new DataView(ms.buffer, ms.byteOffset, ms.byteLength), v = []; for (let k = 0; k < 6; k++) v.push(mv.getFloat64(6 + 8 * k, true)); if (v.every(Number.isFinite) && v[3] > v[0] && v[4] > v[1]) box = { x0: v[0], y0: v[1], w: v[3] - v[0], h: v[4] - v[1], t: Math.abs(v[5] - v[2]) }; }
  let app = ''; const vs = F['/VersionData/Version']; if (vs) { const t = Array.from(vs, c => c >= 32 && c < 127 ? String.fromCharCode(c) : ' ').join('').replace(/\s+/g, ' '); const m = t.match(/(Aspire|VCarve|Cut2D|Cut3D|PhotoVCarve)[^\d]*([\d.]+)/i); if (m) app = m[1] + ' ' + m[2]; else { const u = new TextDecoder('utf-16le').decode(vs.subarray(4)); const m2 = u.match(/(Aspire|VCarve[\w ]*|Cut2D[\w ]*)\W+([\d.]+)/); if (m2) app = m2[1] + ' ' + m2[2]; } }
  return { items: out, box, app };
}
function vectricShape(it, box) {
  const nodes = [], same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
  for (const sp of it.spans) { const a = sp.P[0], b = sp.P[sp.P.length - 1]; if (!nodes.length) nodes.push(NODE(a[0], a[1]));
    const pv = nodes[nodes.length - 1]; if (same(a, b) && sp.kind !== 1) continue; const nb = NODE(b[0], b[1]);
    if (sp.kind === 1 && Math.abs(sp.ex) > 1e-12) pv.b = sp.ex; else if (sp.kind === 2) { pv.o = [sp.ex[0][0] - pv.x, sp.ex[0][1] - pv.y]; nb.i = [sp.ex[1][0] - b[0], sp.ex[1][1] - b[1]]; }
    nodes.push(nb); }
  let closed = false; if (nodes.length > 2 && same([nodes[0].x, nodes[0].y], [nodes[nodes.length - 1].x, nodes[nodes.length - 1].y])) { const l = nodes.pop(); nodes[0].i = l.i; closed = true; }
  if (nodes.length < 2) return null; { const xs = nodes.map(q => q.x), ys = nodes.map(q => q.y); if (Math.max(...xs) - Math.min(...xs) < 1e-3 && Math.max(...ys) - Math.min(...ys) < 1e-3) return null; } /* point isolé */ const s = { nodes, closed };
  const m = it.M; if (m && !(m[0] === 1 && m[1] === 0 && m[3] === 0 && m[4] === 1 && !m[2] && !m[5] && !m[6] && !m[7])) { const T = (m[6] || m[7]) && !(m[2] || m[5]) ? [m[0], m[1], m[3], m[4], m[6], m[7]] : [m[0], m[3], m[1], m[4], m[2], m[5]], det = T[0] * T[3] - T[1] * T[2];
    // 1.771 (issue 132) : dans Aspire 12.5, les points sont déjà à leur place et la matrice ne donne que le point d'ancrage de l'objet (centre d'une étoile, d'un polygone) ; on ne l'applique que si le contour tombe hors du brut sans elle et dedans avec
    const tn = s.nodes.map(nd => { const r = dxfTN(nd, T); if (isArcB(nd.b)) r.b = det < 0 ? -nd.b : nd.b; return r; }), inB = N => { if (!box) return false; const c = N.reduce((a, q) => [a[0] + q.x / N.length, a[1] + q.y / N.length], [0, 0]), mx = box.w * 0.25, my = box.h * 0.25; return c[0] > box.x0 - mx && c[0] < box.x0 + box.w + mx && c[1] > box.y0 - my && c[1] < box.y0 + box.h + my; };
    if (!box || (!inB(s.nodes) && inB(tn))) s.nodes = tn; }
  return s;
}
function importVectric(buf, name) {
  const V = vectricParse(buf), raw = V.items.map(it => ({ s: vectricShape(it, V.box), layer: it.layer })).filter(x => x.s);
  if (!raw.length) throw new Error(tr('Aucun vecteur trouvé dans ce fichier Vectric.'));
  const empty = !S.shapes.length && !S.tps.length, B = V.box; let adopt = false;
  if (B && empty && B.w > 0 && B.h > 0) { S.stock.w = +B.w.toFixed(3); S.stock.h = +B.h.toFixed(3); if (B.t > 0) S.stock.t = +B.t.toFixed(3); syncStock(); adopt = true; }
  const names = [...new Set(raw.map(x => x.layer))], lmap = impLayers(names.map(nm => ({ name: nm })), 'Vectric · ');
  const shapes = raw.map(x => ({ nodes: x.s.nodes, closed: x.s.closed, layer: lmap[x.layer] })); shapes.forEach(s => refresh(s));
  // position : celle du dessin sur le brut Vectric (coin bas gauche du brut = 0, 0) ; sans brut connu, centré comme un DXF
  const bb = bbox(shapes), st = S.stock, dx = B ? -B.x0 : (st.w - bb.w) / 2 - bb.x0, dy = B ? -B.y0 : (st.h - bb.h) / 2 - bb.y0, g = shapes.length > 1 ? uid() : null;
  S.sel.clear(); let nv = 0, nc = 0;
  for (const s of shapes) { transformShape(s, q => [q[0] + dx, q[1] + dy]); const m = mkShape(s.nodes, s.closed, { g, layer: s.layer }); if (m) { if (layerOf(m).visible) S.sel.add(m.id); nv++; if (m.closed) nc++; } }
  if (names.length > 1) renderLayers();
  return { n: nv, nc, w: bb.w, h: bb.h, layers: names.length, box: B, adopt, app: V.app };
}
function importDXF(text) {
  const D = dxfParse(text); D.skip = {};
  const units = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 8: 0.0254, 9: 0.0000254, 10: 914.4 }, iu = parseInt(D.hdr.$INSUNITS, 10), k = units[iu] || 1;
  for (const b of Object.values(D.blocks)) b.ents = dxfGroupPolylines(b.ents);
  const raw = []; for (const e of dxfGroupPolylines(D.ents)) dxfEntity(e, [k, 0, 0, k, 0, 0], D, raw, 0);
  if (!raw.length) { const sk = Object.entries(D.skip).map(([k, v]) => v + ' ' + k).join(', '); throw new Error(tr('Aucun vecteur 2D trouvé dans ce DXF.') + (sk ? ' ' + tr('Éléments non pris en charge') + ' : ' + sk + '.' : '')); }
  const items = dxfChain(raw, 0.01);
  // calques DXF → calques COPO (si le fichier en a plusieurs)
  const names = [...new Set(items.map(it => it.layer))], lmap = {};
  Object.assign(lmap, impLayers(names.map(n => ({ name: n, color: D.lcol[n], hidden: D.lhid[n] })), 'DXF · '));
  const shapes = items.map(it => ({ nodes: it.nodes, closed: it.closed, layer: lmap[it.layer] })).filter(s => s.nodes.length > 1);
  shapes.forEach(s => refresh(s));
  const bb = bbox(shapes), st = S.stock, fits = bb.w <= st.w && bb.h <= st.h;
  const dx = fits ? (st.w - bb.w) / 2 - bb.x0 : -bb.x0, dy = fits ? (st.h - bb.h) / 2 - bb.y0 : -bb.y0, g = shapes.length > 1 ? uid() : null;
  S.sel.clear(); let n = 0, nc = 0;
  for (const s of shapes) { transformShape(s, q => [q[0] + dx, q[1] + dy]); const m = mkShape(s.nodes, s.closed, { g, layer: s.layer }); if (m) { if (layerOf(m).visible) S.sel.add(m.id); n++; if (m.closed) nc++; } }
  if (names.length > 1) renderLayers();
  return { n, nc, unit: { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' }[iu] || null, skip: D.skip, w: bb.w, h: bb.h, layers: names.length };
}

