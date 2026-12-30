// COPO — application : état, calques, vue, historique, calcul des parcours, tâche de fond
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ======================================================================
// Application
// ======================================================================
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9);
const fr = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',');
const clone = o => JSON.parse(JSON.stringify(o));
// nom automatique d'un parcours : calque_fonction_fraise (ex. femelle_degagement_6mm, femelle_vcarve_90deg)
const TPN_FN = { fr: { 'profile:out': 'profil-ext', 'profile:in': 'profil-int', 'profile:on': 'profil-ligne', pocket: 'poche', vcarve: 'vcarve', drill: 'percage', thread: 'filetage', chamfer: 'chanfrein', moulding: 'moulure', flute: 'cannelure', clr: 'degagement', rough: 'ebauche', rest: 'reprise', 'relief:rough': 'ebauche-relief', 'relief:finish': 'finition-relief', 'relief:cut': 'detourage-relief' },
  en: { 'profile:out': 'profile-out', 'profile:in': 'profile-in', 'profile:on': 'profile-on', pocket: 'pocket', vcarve: 'vcarve', drill: 'drill', thread: 'thread', chamfer: 'chamfer', moulding: 'moulding', flute: 'flute', clr: 'clearance', rough: 'roughing', rest: 'rest', 'relief:rough': 'relief-rough', 'relief:finish': 'relief-finish', 'relief:cut': 'relief-cutout' } };
function tpnTool(t) { if (!t) return '?'; const n = v => String(+(+v).toFixed(3)).replace('.', LANG === 'fr' ? ',' : '.'); return t.type === 'v' ? n(t.angle) + 'deg' : n(t.dia) + 'mm'; }
function tpnLayer(ids, rids) { const sh = (ids || []).map(id => S.shapes.find(x => x.id === id)).find(Boolean); if (sh) { const l = S.layers.find(x => x.id === sh.layer); if (l) return l.name.trim().replace(/\s+/g, '-'); } const r = (rids || []).map(id => S.relief.items.find(x => x.id === id)).find(Boolean); return r ? String(r.name || 'relief').trim().replace(/\s+/g, '-') : (LANG === 'fr' ? 'calque' : 'layer'); }
/* copie d'un parcours (et de ses parcours liés : dégagement, reprise), placée juste après, ouverte pour changer quelques réglages */
function tpDuplicate(tp) {
  const src = tp.vclrOf ? S.tps.find(x => x.id === tp.vclrOf) || tp : tp, kids = S.tps.filter(x => x.vclrOf === src.id), names = new Set(S.tps.map(x => x.name));
  const nm = n => { let k = 2, b = String(n).replace(/ \(\d+\)$/, ''), o = b + ' (' + k + ')'; while (names.has(o)) o = b + ' (' + ++k + ')'; names.add(o); return o; };
  const cp = x => { const c = JSON.parse(JSON.stringify({ ...x, moves: undefined })); c.moves = x.moves ? x.moves.map(m => ({ ...m })) : x.moves; if (tpRepOf(x)) { c.moves = null; c._sig = null; c.stale = true; } /* 1.750 : copie d'un parcours répété : recalculée */ c.id = uid(); c.name = nm(x.name); c.nameAuto = false; delete c.ownShapes; return c; };
  const c = cp(src), cs = kids.map(k => { const q = cp(k); q.vclrOf = c.id; return q; }), last = Math.max(...[src, ...kids].map(x => S.tps.indexOf(x)));
  S.tps.splice(last + 1, 0, c, ...cs); S.activeTp = c.id; commit(false); gcDirty = true; renderTpList();
  S.editTp = c.id; S.form = allowNorm({ ...newForm(), ...clone(c.p), surc: c.p.surc }); Object.assign(S.form, { type: c.type, toolId: c.toolId, name: c.name, face: String(c.face === 2 ? 2 : 1), org: c.org || '' }); ilFormIn(c, S.form); S.sel = new Set(c.shapeIds.filter(id => shapeById(id))); S.tpRels = new Set(c.relIds || []);
  renderSel(); renderForm(); renderTpList(); draw(); fwOpen('tpWin'); toast(trf('Parcours dupliqué : « {n} ». Changez l’outil ou les réglages, puis appliquez.', { n: c.name }));
}
function tpAutoName(fn, layer, tool, face, except) { const F = TPN_FN[LANG === 'fr' ? 'fr' : 'en']; let b = (face === 2 ? 'F2_' : '') + layer + '_' + (F[fn] || fn) + '_' + tpnTool(tool), nm = b, k = 2; while (S.tps.some(x => x !== except && x.name === nm)) nm = b + '_' + k++; return nm; }
function tpFn(type, p) { return type === 'profile' ? 'profile:' + (p.side || 'out') : type === 'relief' ? 'relief:' + (p.rlOp === 'finish' ? 'finish' : p.rlOp === 'cut' ? 'cut' : 'rough') : type === 'pocket' && p.rest ? 'rest' : type; }
const TYPE_LBL = { profile: 'Profil', pocket: 'Poche', vcarve: 'V-carving', drill: 'Perçage', thread: 'Filetage', chamfer: 'Chanfrein', moulding: 'Moulure', flute: 'Cannelure', relief: 'Relief' };
const SIDE_LBL = { out: 'extérieur', in: 'intérieur', on: 'sur la ligne' };
const LS_P = window.COPO_TEST ? 'copotest:' : ''; // version test (test.html) : machines, projet et réglages gardés à part de la version normale
/* 1.739 (audit du code) : une écriture refusée (stockage plein ou privé) n'est plus avalée en silence : trySet dit si elle a réussi, set prévient une fois */
const LS = { get(k) { try { return localStorage.getItem(LS_P + k); } catch { return null; } }, trySet(k, v) { try { localStorage.setItem(LS_P + k, v); return true; } catch { return false; } },
  set(k, v) { const ok = LS.trySet(k, v); if (!ok && !LS.warned) { LS.warned = true; setTimeout(() => { try { toast(tr('Le navigateur refuse d’enregistrer les réglages (stockage plein ou navigation privée) : ils seront perdus en fermant COPO. Exportez la configuration (Paramètres › Sauvegarde et réinitialisation).')); } catch { } }, 0); } return ok; }, del(k) { try { localStorage.removeItem(LS_P + k); } catch { } }, keys() { try { return Object.keys(localStorage).filter(k => k.startsWith(LS_P)).map(k => k.slice(LS_P.length)); } catch { return []; } } };
/* chaque fenêtre (onglet) de COPO a sa propre sauvegarde automatique, son fichier en cours et son état « non enregistré » : deux fenêtres ne s'écrasent plus (issue 45).
   L'identifiant vit dans sessionStorage : il survit au rechargement de la page et à la restauration d'un onglet fermé, une nouvelle fenêtre en reçoit un neuf */
var WIN_LEGACY = false;
let WID = (() => { let w = ''; try { w = /[?&]clone=/.test(location.search) ? '' : sessionStorage.getItem('copo.wid') || ''; /* copie ouverte depuis une autre fenêtre : le navigateur lui a recopié le sessionStorage de l'autre, elle prend un identifiant neuf */ if (!w) { w = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); sessionStorage.setItem('copo.wid', w); } } catch { w = 'w'; } return w; })();
const WKY = k => k + '@' + WID;
(() => { /* mise à jour depuis une version à sauvegarde commune : la première fenêtre reprend l'ancienne sauvegarde à son nom */
  if (LS.get('copeau.project') == null || LS.get(WKY('copeau.project')) != null) return; for (const k of ['copeau.project', 'copo.curFile', 'copo.dirty']) { const v = LS.get(k); if (v != null) LS.set(WKY(k), v); LS.del(k); } WIN_LEGACY = true; })();
const RB = 18; // largeur des règles en px

const DEFAULT_TOOLS = () => [
  { id: 't1', num: 1, name: tr('Fraise droite 3,175 mm'), type: 'flat', dia: 3.175, flutes: 2, angle: 90, rpm: 18000, feed: 1200, plunge: 300, pass: 1.5, over: 40 },
  { id: 't2', num: 2, name: tr('Fraise droite 6 mm'), type: 'flat', dia: 6, flutes: 2, angle: 90, rpm: 18000, feed: 2000, plunge: 500, pass: 3, over: 40 },
  { id: 't3', num: 3, name: tr('Fraise V 90° Ø12'), type: 'v', dia: 12, flutes: 2, angle: 90, rpm: 18000, feed: 1500, plunge: 500, pass: 3, over: 20 },
  { id: 't4', num: 4, name: tr('Fraise V 60° Ø6,35'), type: 'v', dia: 6.35, flutes: 2, angle: 60, rpm: 18000, feed: 1200, plunge: 400, pass: 2, over: 20 },
  { id: 't6', num: 6, name: tr('Foret 6 mm'), type: 'drill', dia: 6, flutes: 2, angle: 118, rpm: 8000, feed: 1000, plunge: 400, pass: 3, over: 0 },
  { id: 't5', num: 5, name: tr('Fraise hémisphérique 3 mm'), type: 'ball', dia: 3, flutes: 2, angle: 90, rpm: 18000, feed: 1000, plunge: 300, pass: 1, over: 50 },
];
const DEFAULT_LAYERS = () => [{ id: 'l1', name: tr('Calque 1'), visible: true, locked: false }];
/* réglages par défaut d'une machine (une seule définition : état de départ et bibliothèque de machines) */
const POS_DEF = () => ({ posS: { m: 'work', z: 10 }, posE: { m: 'work', z: 10 }, posF: { m: 'work', x: 0, y: 0, z: 10 }, endHome: true });
var MACH_DEF = { tcZ: -10, post: 'grbl', safeZ: 10, clearZ: 2, rapid: 3000, maxFeed: 2000, comments: true, arcs: true };
const S = {
  stock: { w: 300, h: 200, t: 18, originXY: 'bl', originZ: 'top', offX: 0, offY: 0, mat: 'softwood' },
  shapes: [], sel: new Set(), tools: DEFAULT_TOOLS(), tps: [],
  images: [], imgSel: null, relief: { items: [], show: true, res: 0.3 }, relSel: null, layers: DEFAULT_LAYERS(), layerActive: 'l1', guides: { x: [], y: [] }, dims: [], selDim: null,
  machine: { ...MACH_DEF },
  ui: {
    tool: 'select', chamfer: 3, fillet: 5, offDist: 3, offSide: 'out', offSharp: true, offDel: false, text: 'COPO', textH: 30, textOff: 0, showTP: true, showCut: true, showOver: true, showEnds: true, snapGrid: true, gridStep: 1, snapVert: true, snapEnd: true, snapMid: true, snapInt: true, snapCen: true, snapTan: true, snapOn: true, textMode: 'line', textSide: 'up', textSpace: 0,
    rectCorner: 'none', rectR: 5, polyN: 6, slotMode: 'cc', polyStar: false, polyInner: 50, joinTol: 0.5, joinMode: 'line', trimJoin: false, fitType: 'arc', fitTol: 0.1, fitCorner: true, fitAng: 60, fitRepl: true, dsec: null, alignRef: 'sel', distGap: 10, dogKind: 'dogbone', dogDia: 6,
    selAnchor: 'bl', arrMode: 'grid', arrNx: 3, arrNy: 2, arrGx: 10, arrGy: 10, arrSp: 'gap', arrOffX: 0, arrOffY: 0, arrFlip: false, arrN: 6, arrAng: 360, arrCx: 150, arrCy: 100, arrRot: true, arrPN: 5, arrPOff: 0, arrPFit: true, arrPGap: 20, arrPRot: true, arrPKeep: false, nestN: 1, nestGap: 8, nestMargin: 10, nestRot: '90', nestQ: 'normal', nestTp: true,
  },
  view: { s: 2, ox: 0, oy: 0 },
  form: null, editTp: null, activeTp: null, toolSel: 't2', font: null, ne: null, measure: null,
};
// outil par défaut : la fraise droite de 6 mm du projet si elle convient, sinon le premier outil qui convient
const toolDef = ok => { const d = S.stock && S.stock.defTool; /* 1.723 (issue 99) : fraise par défaut choisie dans la bibliothèque (réglage du projet, donc des modèles) */
  if (d) { try { let t = S.tools.find(x => x.libId === d && ok(x)); if (!t && typeof libTool === 'function') { const L = libTool(d); if (L && ok(libProjVals(L, projMat()))) t = libToProject(L, projMat()); } if (t) return t; } catch { } }
  { const sp = S.stock && S.stock.defToolSpec; if (sp) { try { const same = x => x.type === sp.type && Math.abs(+x.dia - sp.dia) < 0.01; let t = S.tools.find(x => same(x) && ok(x)); if (!t && typeof LIB !== 'undefined') { const L = LIB.tools.find(same); if (L && ok(libProjVals(L, projMat()))) t = libToProject(L, projMat()); } if (t) return t; } catch { } } } /* 1.726 (issue 99) : lien perdu (fraise recréée) : même type et même diamètre */
  return S.tools.find(t => ok(t) && t.type === 'flat' && Math.abs(t.dia - 6) < 0.01) || S.tools.find(ok); };
const profDepth = () => S.stock && +S.stock.t > 0 && !(S.stock.rotary && S.stock.rotary.on) ? +(+S.stock.t).toFixed(3) : 6; // profil : par défaut toute l'épaisseur du brut
// relief : fraise proposée = la plus proche de 6 mm (droite en ébauche, hémisphérique en finition, sinon conique à bout rond)
const relToolDef = fin => { const near = L => L.sort((a, c) => Math.abs(a.dia - 6) - Math.abs(c.dia - 6) || a.dia - c.dia)[0]; return fin ? near(S.tools.filter(t => t.type === 'ball')) || near(S.tools.filter(t => t.type === 'v' && +t.tipR > 0)) : near(S.tools.filter(t => t.type === 'flat')); };
const newForm = () => ({ type: 'profile', flRamp: 25, flShape: 'round', flEnds: 'both', mlOp: 'finish', mlStep: '', mlSide: 'right', mlSharp: false, mlVary: true, mlAllow: 0.5, mlZ: 0, mlOff: '', rlFlat: true, rlIdxRest: false, rlSpiral: false, rlPastEnd: true, rlIdxN: 4, name: '', vstart: 0, chW: 1, chClr: 0.5, chSide: 'out', roughTool: '', restFrom: '', toolId: (toolDef(t => t.type === 'flat' || t.type === 'ball') || S.tools[0] || {}).id, side: 'out', depth: profDepth(), pass: '', stepPct: '', surc: 0, allow: 0, finish: 'none', dir: 'climb', entry: 'rampzz', rlEntry: 'rampzz', rampLen: '', arcR: 5, vstep: 0.1, clrTool: '', peck: 0, dwell: 0, openSide: 'on', face: 'auto', tabs: false, proj: false, coneW: false, npass: 1, over: 40, tabN: 4, tabL: 8, tabH: 2, tabShape: 'rect', tabMode: 'auto', tabPts: null, strategy: 'rings', rasterAng: 0, rest: false, restTool: '', helixPitch: '', helixD: '', helixHoles: false, thSide: 'in', thPitch: 1.25, thD: 0, thHand: 'R', thPasses: 2, thStarts: 1, thClear: 0, rlOp: 'rough', rlCutD: 'joint', rlMart: 0.3, rlStep: 40, rlAng: 0, rlAllow: 0.5, rlCross: false, rlBound: 'model', rlOff: 0, rlRStrat: 'z', rlFStrat: 'raster', rlDir: 'climb', rlFrom: 'out', rlItems: null, rlIgnore: null, rlAvoidM: 0, rlEdge: 'inside' });

// ---------- calques et formes ----------
const layerOf = s => S.layers.find(l => l.id === s.layer) || S.layers[0];
const faceOf = s => (layerOf(s).face === 2 ? 2 : 1);
const faceShown = f => (S.ui.faceView || 'all') === 'all' || +S.ui.faceView === f;
const shown = s => layerOf(s).visible && faceShown(faceOf(s));
const editable = s => { const l = layerOf(s); return l.visible && !l.locked && !s.locked; }; /* s.locked : vecteur verrouillé seul (issue 101) */
function hitLocked(p, px = 6) { const tol = px / S.view.s; let best = null, bd = tol; for (const s of S.shapes) { if (!s.locked || !shown(s)) continue; const l = layerOf(s); if (!l.visible || l.locked) continue; const d = edgeDist(s, p); if (d <= bd) { bd = d; best = s; } } return best; }
function vecLock(ss, on) { ss = ss.filter(Boolean); if (!ss.length) return; for (const s of ss) { if (on) { s.locked = true; S.sel.delete(s.id); } else delete s.locked; } commit(); renderSel(); dRefresh(); draw(); toast(trf(on ? '{n} vecteur(s) verrouillé(s) : clic droit dessus pour les déverrouiller.' : '{n} vecteur(s) déverrouillé(s).', { n: ss.length })); }
const shapeById = id => S.shapes.find(s => s.id === id);
function ensureActiveLayer() { const l = S.layers.find(x => x.id === S.layerActive) || S.layers[0]; S.layerActive = l.id; if (!l.visible || l.locked) { l.visible = true; l.locked = false; renderLayers(); toast('Le calque « ' + l.name + ' » a été affiché et déverrouillé pour dessiner.'); } }
function mkShape(nodes, closed, opt = {}) {
  if (!opt.layer) ensureActiveLayer();
  const s = refresh({ id: uid(), nodes, closed, layer: opt.layer || S.layerActive, g: opt.g || null });
  if (s.pts.length < 2) return null; S.shapes.push(s); return s;
}
function bbox(shapes) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const s of shapes) for (const p of s.pts) { if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1]; } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; }
const selShapes = () => S.shapes.filter(s => S.sel.has(s.id));
const selOrdered = () => [...S.sel].map(shapeById).filter(Boolean);
function units(ss) { const m = new Map(), out = []; for (const s of ss) { if (!s.g) { out.push([s]); continue; } if (!m.has(s.g)) { m.set(s.g, []); out.push(m.get(s.g)); } m.get(s.g).push(s); } return out; }
function groupIds(s) { return s.g ? S.shapes.filter(o => o.g === s.g && editable(o)).map(o => o.id) : [s.id]; }
function replaceShape(s, pieces) { // pieces : [{nodes, closed}]
  const i = S.shapes.indexOf(s); if (i < 0) return [];
  const made = pieces.filter(p => p.nodes.length > 1).map(p => refresh({ id: uid(), nodes: p.nodes, closed: !!p.closed, layer: s.layer, g: s.g }));
  S.shapes.splice(i, 1, ...made); S.sel.delete(s.id); made.forEach(m => S.sel.add(m.id));
  for (const tp of S.tps) if (tp.shapeIds.includes(s.id)) tp.shapeIds = tp.shapeIds.flatMap(id => id === s.id ? made.map(m => m.id) : [id]);
  if (S.ne && S.ne.sid === s.id) S.ne = made.length ? { sid: made[0].id, ni: null, seg: null } : null;
  return made;
}
function migrateShape(s) { if (!s.nodes) s.nodes = nodesFromPts(s.pts || []); if (!s.layer) s.layer = S.layers[0].id; if (s.g === undefined) s.g = null; return refresh(s); }

// ---------- vue ----------
const cv = $('#cv'), ctx = cv.getContext('2d'), cw = $('#cw');
/* identifiant stable d'un objet (pour savoir si un parcours a été recalculé) */
const OBJID = new WeakMap(); let objIdN = 0; const objId = o => { if (!o || typeof o !== 'object') return 0; let v = OBJID.get(o); if (!v) OBJID.set(o, v = ++objIdN); return v; };
let W = 0, H = 0, DPR = 1;
const sx = x => S.view.ox + x * S.view.s, sy = y => S.view.oy - y * S.view.s;
const wx = X => (X - S.view.ox) / S.view.s, wy = Y => (S.view.oy - Y) / S.view.s;
function resize() { const r = cw.getBoundingClientRect(); DPR = window.devicePixelRatio || 1; W = r.width; H = r.height; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); draw(); }
function fit() {
  const m = 40, st = S.stock; let x0 = 0, y0 = 0, x1 = st.w, y1 = st.h;
  for (const s of S.shapes) if (shown(s)) for (const p of s.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const aw = W - RB, ah = H - RB, s = Math.max(0.05, Math.min((aw - 2 * m) / (x1 - x0), (ah - 2 * m) / (y1 - y0)));
  S.view.s = s; S.view.ox = RB + (aw - (x1 - x0) * s) / 2 - x0 * s; S.view.oy = H - (ah - (y1 - y0) * s) / 2 + y0 * s; draw();
}
const tok = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
// thème : sombre par défaut, clair au choix (Paramètres › Affichage) ; la vue 2D se redessine d'elle-même (observateur de data-theme)
/* 1.779 : planche de la vue 2D en bleu de Prusse (réglage Affichage) : fond, grille, traits, poches et sélection éclaircis ; les couleurs de calque trop sombres sont dessinées en clair (la couleur enregistrée ne change pas). La vue 3D et la simulation gardent le bois */
const SHEET_BLUE = { '--stock': '#003153', '--stock-edge': '#6f93b3', '--draw': '#e9eef4', '--draw-muted': '#8fa6bd', '--pk': '#6fb2ff', '--accent': '#9cc8ff', '--v-grid-minor': 'rgba(255,255,255,.07)', '--v-grid-major': 'rgba(255,255,255,.16)', '--v-stock-shadow-soft': 'rgba(0,0,0,.25)' };
const sheetBlue = () => document.documentElement.dataset.sheet === 'blue';
const vtok = n => sheetBlue() && SHEET_BLUE[n] ? SHEET_BLUE[n] : tok(n);
const _shc = new Map(); function sheetCol(c) { if (!c || !sheetBlue()) return c; if (_shc.has(c)) return _shc.get(c); let o = c; const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c).trim());
  if (m) { let h = m[1]; if (h.length === 3) h = h.replace(/./g, x => x + x); const v = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), lin = x => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }, L = 0.2126 * lin(v[0]) + 0.7152 * lin(v[1]) + 0.0722 * lin(v[2]);
    if (L < 0.2) { const k = L < 0.02 ? 0.88 : 0.6; o = '#' + v.map(x => Math.round(x + (255 - x) * k).toString(16).padStart(2, '0')).join(''); } } _shc.set(c, o); return o; }
function sheetSet(v) { if (v === 'blue') document.documentElement.dataset.sheet = 'blue'; else delete document.documentElement.dataset.sheet; LS.set('copo.sheet', v === 'blue' ? 'blue' : ''); if (typeof SHC !== 'undefined') SHC = null; draw(); }
if (LS.get('copo.sheet') === 'blue') document.documentElement.dataset.sheet = 'blue';
function themeSet(v) { const L = v === 'light'; if (L) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme; try { localStorage.setItem('copo.theme', L ? 'light' : 'dark'); } catch { }
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = tok('--bg'); setTimeout(() => { try { if (typeof rvReq === 'function') rvReq(); } catch { } window.dispatchEvent(new Event('resize')); }, 0); }
let drawQueued = false;
function draw() { if (drawQueued) return; drawQueued = true; requestAnimationFrame(() => { drawQueued = false; render(); }); }
function pathOf(pts, closed) { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(sx(p[0]), sy(p[1])) : ctx.moveTo(sx(p[0]), sy(p[1]))); if (closed) ctx.closePath(); }
function gridSteps() { if (UNIT.len === 'in') { const st = [1 / 64, 1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 6, 12, 24, 48, 120].map(x => x * 25.4), g = st.find(v => v * S.view.s >= 9) || st[st.length - 1]; return [g, g < 25.4 ? (25.4 / g <= 16 ? 25.4 : g * 4) : g < 304.8 ? 304.8 : g * 4]; } const steps = [0.5, 1, 5, 10, 50, 100, 500]; const g = steps.find(s => s * S.view.s >= 9) || 500; return [g, g === 0.5 ? 1 : String(g)[0] === '5' ? g * 2 : g * 5]; }
/* ---------- formes d'un gros dessin (30 000 points et plus) : image en mémoire ----------
   Les formes non sélectionnées (et pas en cours d'édition) sont dessinées une fois dans une image, réaffichée telle quelle quand la vue se déplace ou qu'on édite une autre forme.
   Pendant un zoom, elles sont dessinées directement (points à moins d'un demi-pixel du précédent sautés) ; l'image est refaite dès que le zoom s'arrête. */
let SHC = null, shcTimer = 0, shcView = '';
let CLP = null; function clampPat(g) { if (!CLP) { const c = document.createElement('canvas'); c.width = c.height = 10; const x = c.getContext('2d'); x.fillStyle = 'rgba(232,145,45,.12)'; x.fillRect(0, 0, 10, 10); x.strokeStyle = 'rgba(232,145,45,.75)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(-2, 12); x.lineTo(12, -2); x.moveTo(-2, 2); x.lineTo(2, -2); x.moveTo(8, 12); x.lineTo(12, 8); x.stroke(); CLP = c; } return g.createPattern(CLP, 'repeat'); }
function shpStroke(g, s, C, tpMode, deci) {
  const lk = layerOf(s).locked || !!s.locked; g.strokeStyle = sheetCol(layerOf(s).color) || (lk ? C.drawMuted : C.draw); if (lk) g.globalAlpha = 0.45; if (tpMode) g.globalAlpha = 0.4; g.lineWidth = 1.4; g.setLineDash(faceOf(s) === 2 ? (s.closed ? [9, 3, 2, 3] : [3, 3]) : []);
  const P = s.pts; g.beginPath();
  if (!deci) P.forEach((p, i) => i ? g.lineTo(sx(p[0]), sy(p[1])) : g.moveTo(sx(p[0]), sy(p[1])));
  else { let lx = sx(P[0][0]), ly = sy(P[0][1]); g.moveTo(lx, ly); for (let i = 1; i < P.length; i++) { const x = sx(P[i][0]), y = sy(P[i][1]); if (i === P.length - 1 || Math.abs(x - lx) + Math.abs(y - ly) >= 0.5) { g.lineTo(x, y); lx = x; ly = y; } } }
  if (s.closed && layerOf(s).clamp) { g.save(); g.fillStyle = clampPat(g) || 'rgba(232,145,45,.25)'; g.globalAlpha = 0.9; g.fill(); g.restore(); g.strokeStyle = '#e8912d'; g.lineWidth = 2; } /* 1.644 : bride : zone hachurée orange */
  if (s.closed) g.closePath(); g.stroke(); g.setLineDash([]);
  if (!s.closed && S.ui.showEnds !== false && P.length > 1) { g.fillStyle = g.strokeStyle; for (const q of [P[0], P[P.length - 1]]) { g.beginPath(); g.arc(sx(q[0]), sy(q[1]), 1.7, 0, 7); g.fill(); } }
  g.globalAlpha = 1;
}
/* renvoie l'ensemble des formes déjà affichées par l'image (ou null : dessin habituel, forme par forme) */
function shpLayer(C, tpMode) {
  let n = 0; for (const s of S.shapes) n += s.pts ? s.pts.length : 0; if (n < 30000) { SHC = null; return null; }
  const neId = S.ui.tool === 'nodes' && S.ne ? S.ne.sid : null, list = S.shapes.filter(s => s.pts && s.pts.length && shown(s) && !S.sel.has(s.id) && s.id !== neId); if (!list.length) return null;
  const sig = [W, H, DPR, C.draw, C.drawMuted, tpMode ? 1 : 0, S.ui.showEnds !== false ? 1 : 0, list.map(s => { const l = layerOf(s); return objId(s.pts) + (s.closed ? 'c' : 'o') + (l.color || '') + (l.locked || s.locked ? 'L' : '') + (l.clamp ? 'B' : '') + faceOf(s); }).join(',')].join('|'), set = new Set(list);
  const v = S.view, vk = v.s + ',' + v.ox + ',' + v.oy; if (vk !== shcView) { shcView = vk; clearTimeout(shcTimer); shcTimer = setTimeout(() => { shcTimer = 0; draw(); }, 150); }
  const blit = c => { const X = Math.round(sx(c.wx) * DPR) / DPR, Y = Math.round(sy(c.wy) * DPR) / DPR; ctx.drawImage(c.cv, X, Y, c.w / DPR, c.h / DPR); };
  if (SHC && SHC.sig === sig && SHC.s === v.s) { const X = sx(SHC.wx), Y = sy(SHC.wy), exact = Math.abs(X * DPR - Math.round(X * DPR)) < 1e-6 && Math.abs(Y * DPR - Math.round(Y * DPR)) < 1e-6; /* décalage d'une fraction de pixel : image refaite exacte quand la vue s'arrête */
    if ((exact || shcTimer) && (SHC.full || (X <= 0.5 && Y <= 0.5 && X + SHC.w / DPR >= W - 0.5 && Y + SHC.h / DPR >= H - 0.5))) { blit(SHC); return set; } }
  if (SHC && SHC.sig === sig && SHC.s !== v.s && shcTimer) { for (const s of list) shpStroke(ctx, s, C, tpMode, true); return set; } /* zoom en cours */
  /* (re)dessin de l'image : tout le dessin s'il tient dans 2,5 fois la vue, sinon la vue élargie d'un quart de chaque côté */
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity; for (const s of list) { const b = bbOf(s.pts); if (b.x0 < bx0) bx0 = b.x0; if (b.y0 < by0) by0 = b.y0; if (b.x1 > bx1) bx1 = b.x1; if (b.y1 > by1) by1 = b.y1; }
  const m = 4 / v.s, BX0 = sx(bx0 - m), BX1 = sx(bx1 + m), BY0 = sy(by1 + m), BY1 = sy(by0 - m), big = (BX1 - BX0) * (BY1 - BY0) > 2.5 * W * H;
  const RX0 = big ? Math.max(BX0, -W / 4) : BX0, RX1 = big ? Math.min(BX1, W * 1.25) : BX1, RY0 = big ? Math.max(BY0, -H / 4) : BY0, RY1 = big ? Math.min(BY1, H * 1.25) : BY1;
  const X0 = Math.floor(RX0 * DPR) / DPR, Y0 = Math.floor(RY0 * DPR) / DPR, w = Math.ceil((RX1 - X0) * DPR), h = Math.ceil((RY1 - Y0) * DPR);
  if (!(RX1 > RX0 && RY1 > RY0) || w * h > 40e6) { SHC = null; return null; }
  const cv = (SHC && SHC.cv) || document.createElement('canvas'); cv.width = Math.max(1, Math.min(8192, w)); cv.height = Math.max(1, Math.min(8192, h)); const g = cv.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, -X0 * DPR, -Y0 * DPR); g.lineJoin = ctx.lineJoin; g.lineCap = ctx.lineCap;
  for (const s of list) shpStroke(g, s, C, tpMode, false);
  SHC = { sig, s: v.s, cv, w: cv.width, h: cv.height, wx: (X0 - v.ox) / v.s, wy: (v.oy - Y0) / v.s, full: !big }; blit(SHC); return set;
}
function render() {
  if (typeof rvSync === 'function') rvSync();
  const C = { dr: tok('--dr'), draw: vtok('--draw'), drawMuted: vtok('--draw-muted'), canvas: tok('--canvas'), grid: tok('--grid'), grid2: tok('--grid2'), stock: vtok('--stock'), edge: vtok('--stock-edge'), ink: tok('--ink'), muted: tok('--muted'), acc: vtok('--accent'), pf: tok('--pf'), pk: vtok('--pk'), vc: tok('--vc'), th: tok('--th'), ch: tok('--ch'), rl: tok('--rl'), danger: tok('--danger'), panel: tok('--panel'), line: tok('--line'), guide: tok('--guide'), mono: tok('--f-mono'), white: tok('--v-white'), hi: tok('--v-hi') };
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = C.canvas; ctx.fillRect(0, 0, W, H);
  const [g, G] = gridSteps(), x0 = wx(0), x1 = wx(W), y0 = wy(H), y1 = wy(0);
  const st = S.stock, LT = document.documentElement.dataset.theme === 'light'; for (const [c, b, y] of LT ? [[tok('--shadow'), 3, 2], [vtok('--v-stock-shadow-soft'), 14, 6]] : [[tok('--shadow'), 14, 3]]) { ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = b; ctx.shadowOffsetY = y; ctx.fillStyle = C.stock; ctx.fillRect(sx(0), sy(st.h), st.w * S.view.s, st.h * S.view.s); ctx.restore(); }
  ctx.lineWidth = 1;
  if (S.ui.showGrid !== false) for (const [step, col] of [[g, vtok('--v-grid-minor')], [G, vtok('--v-grid-major')]]) { ctx.strokeStyle = col; ctx.beginPath(); for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) { const X = Math.round(sx(x)) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, H); } for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) { const Y = Math.round(sy(y)) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(W, Y); } ctx.stroke(); }
  ctx.strokeStyle = C.edge; ctx.lineWidth = 1.2; ctx.strokeRect(sx(0), sy(st.h), st.w * S.view.s, st.h * S.view.s);
  const [Ox, Oy] = originOf(st);
  ctx.lineWidth = 2; ctx.strokeStyle = C.pf; ctx.beginPath(); ctx.moveTo(sx(Ox), sy(Oy)); ctx.lineTo(sx(Ox) + 28, sy(Oy)); ctx.stroke();
  ctx.strokeStyle = C.pk; ctx.beginPath(); ctx.moveTo(sx(Ox), sy(Oy)); ctx.lineTo(sx(Ox), sy(Oy) - 28); ctx.stroke();
  ctx.fillStyle = C.draw; ctx.font = '600 11px ' + C.mono; ctx.fillText('X', sx(Ox) + 31, sy(Oy) + 4); ctx.fillText('Y', sx(Ox) - 3, sy(Oy) - 32); ctx.beginPath(); ctx.arc(sx(Ox), sy(Oy), 4, 0, 7); ctx.fillStyle = C.acc; ctx.fill();
  drawRelief(C);
  drawImages(C);
  drawRotGuides(C);
  if (typeof drawZonesOrgs === 'function') drawZonesOrgs(C); /* origines O2… et zones (issue 58) */
  // repères
  ctx.strokeStyle = C.guide; ctx.lineWidth = 1; ctx.setLineDash([6, 4]); ctx.beginPath();
  for (const gx of S.guides.x) { const X = Math.round(sx(gx)) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, H); } /* bloqués : voir drawGuideLocks */
  for (const gy of S.guides.y) { const Y = Math.round(sy(gy)) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(W, Y); }
  ctx.stroke(); ctx.setLineDash([]);
  // parcours
  const tpMode = !$('#tpWin').hidden;
  if (S.ui.showTP) for (const tp of S.tps) { if (!tp.visible || !tp.moves) continue; TPA = tpMode && tp.id !== S.editTp ? 0.15 : 1; ctx.globalAlpha = TPA; drawTP(tp, { profile: C.pf, pocket: C.pk, vcarve: C.vc, drill: C.dr, thread: C.th, chamfer: C.ch, moulding: tok('--ml'), relief: C.rl }[tp.type], tp.id === S.activeTp); tpEntries(tp, tp.id === S.activeTp); if (S.ui.showDir) tpDirDraw(tp); ctx.globalAlpha = 1; TPA = 1; }
  { const ht = typeof RV !== 'undefined' && RV.hoverTp && S.ui.showTP ? S.tps.find(t => t.id === RV.hoverTp && t.visible && t.moves && !t.err) : null; if (ht) tpHoverDraw(ht, { profile: C.pf, pocket: C.pk, vcarve: C.vc, drill: C.dr, thread: C.th, chamfer: C.ch, moulding: tok('--ml'), relief: C.rl }[ht.type] || C.acc); }
  if (tpMode && S.tpRels && S.tpRels.size && (S.form || {}).type === 'profile') { ctx.save(); ctx.strokeStyle = C.acc || tok('--accent'); ctx.lineWidth = 2; ctx.setLineDash([6, 4]); for (const id of S.tpRels) { const it = S.relief.items.find(x => x.id === id); for (const lp of relOutLoops(it)) { ctx.beginPath(); lp.forEach((q, i) => i ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1]))); ctx.closePath(); ctx.stroke(); } } ctx.restore(); }
  drawExt();
  drawOverlaps(); // halo sous les traits superposés
  // formes
  /* carrés des nœuds des formes sélectionnées : seulement s'il y en a au plus 20 000 en tout (au-delà ils sont illisibles et ralentissent tout) */
  let selNodes = 0; if (S.ui.tool !== 'nodes') for (const s of S.shapes) if (S.sel.has(s.id) && s.nodes && s.nodes.length < 300) { selNodes += s.nodes.length; if (selNodes > 20000) break; }
  const shpDone = shpLayer(C, tpMode);
  for (const s of S.shapes) {
    if (!shown(s) || (shpDone && shpDone.has(s))) continue; const sel = S.sel.has(s.id), lk = layerOf(s).locked || !!s.locked;
    ctx.strokeStyle = sel ? C.acc : (sheetCol(layerOf(s).color) || (lk ? C.drawMuted : C.draw)); if (lk && !sel) ctx.globalAlpha = 0.45; if (tpMode && !sel) ctx.globalAlpha = 0.4; ctx.lineWidth = sel ? (tpMode ? 2.8 : 2.2) : 1.4; ctx.setLineDash(faceOf(s) === 2 ? (s.closed ? [9, 3, 2, 3] : [3, 3]) : []);
    pathOf(s.pts, s.closed); if (s.closed && layerOf(s).clamp) { ctx.save(); ctx.fillStyle = clampPat(ctx) || 'rgba(232,145,45,.25)'; ctx.fill(); ctx.restore(); if (!sel) { ctx.strokeStyle = '#e8912d'; ctx.lineWidth = 2; } } /* 1.644 : bride hachurée orange */ ctx.stroke(); ctx.setLineDash([]);
    if (!s.closed && S.ui.showEnds !== false && s.pts.length > 1) { ctx.fillStyle = ctx.strokeStyle; const r = sel ? 2.2 : 1.7; for (const q of [s.pts[0], s.pts[s.pts.length - 1]]) { ctx.beginPath(); ctx.arc(sx(q[0]), sy(q[1]), r, 0, 7); ctx.fill(); } }
    ctx.globalAlpha = 1;
    if (sel && !s.closed && s.pts.length > 1) drawDirArrow(s, C.acc);
    if (sel && S.ui.tool !== 'nodes' && s.nodes.length < 300 && selNodes <= 20000) { ctx.fillStyle = C.acc; ctx.beginPath(); for (const n of s.nodes) ctx.rect(sx(n.x) - 2, sy(n.y) - 2, 4, 4); ctx.fill(); }
  }
  // cadre de sélection
  const ss = selShapes();
  if (ss.length && S.ui.tool !== 'nodes' && !tpMode && !xfOn()) { const b = bbox(ss); ctx.strokeStyle = C.acc; ctx.globalAlpha = 0.6; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.strokeRect(sx(b.x0) - 4, sy(b.y1) - 4, b.w * S.view.s + 8, b.h * S.view.s + 8); ctx.setLineDash([]); ctx.globalAlpha = 1; const pa = anchorPt(b, S.ui.selAnchor), AX = sx(pa[0]), AY = sy(pa[1]); ctx.fillStyle = C.acc; ctx.beginPath(); ctx.moveTo(AX, AY - 6); ctx.lineTo(AX + 6, AY); ctx.lineTo(AX, AY + 6); ctx.lineTo(AX - 6, AY); ctx.closePath(); ctx.fill(); ctx.strokeStyle = C.white; ctx.lineWidth = 1.5; ctx.stroke(); }
  drawImgHandles(C); drawRelHandles(C); if (SCULPT) scDraw(C); if (ENV) envDraw(C);
  drawXf(C); drawTxGhost(C);
  drawFitPrev(C);
  // cotes
  if (typeof stDot === 'function') stDot(); dimsSync(); if (!S.dimsOff) for (const d of S.dims) drawDim(d, d.id === S.selDim ? C.acc : C.drawMuted, C.mono);
  if (PCB_GAP.n && $('#pcbWin') && !$('#pcbWin').hidden) { ctx.save(); ctx.strokeStyle = tok('--v-gap'); ctx.lineWidth = 2; for (const [x, y] of PCB_GAP.pts) { ctx.beginPath(); ctx.arc(sx(x), sy(y), 9, 0, 7); ctx.stroke(); } ctx.restore(); } // circuit imprimé : écarts trop étroits pour la fraise d'isolation
  // édition des nœuds
  if (S.ui.tool === 'nodes' && S.ne) drawNodeEdit(C);
  if (S.ui.tool === 'nodes') syncNe();
  // aperçus en cours
  const D = drag;
  ctx.strokeStyle = C.acc; ctx.lineWidth = 1.6;
  if (D && (D.mode === 'band' || D.mode === 'nband')) { if (typeof bandSync === 'function') bandSync(D); ctx.setLineDash(D.sx1 < D.sx0 ? [] : [4, 3]); ctx.lineWidth = 1; ctx.strokeRect(Math.min(D.sx0, D.sx1) + 0.5, Math.min(D.sy0, D.sy1) + 0.5, Math.abs(D.sx1 - D.sx0), Math.abs(D.sy1 - D.sy0)); ctx.setLineDash([]); }
  if (D && ['rect', 'ellipse', 'circle', 'polygon', 'slot'].includes(D.mode)) { const tmp = previewShape(D); if (tmp) { pathOf(tmp.pts, true); ctx.stroke(); } }
  if (pen.length) { const tmp = refresh({ nodes: penTan(pen.map(cloneNode).concat(hover && !(D && D.mode === 'pen') ? [NODE(hover[0], hover[1])] : [])), closed: false }); pathOf(tmp.pts, false); ctx.stroke(); ctx.fillStyle = C.acc; for (const n of pen) ctx.fillRect(sx(n.x) - 3, sy(n.y) - 3, 6, 6); }
  if (S.ui.tool === 'text' && textPick) { const ts = shapeById(textPick); if (ts) { ctx.save(); ctx.strokeStyle = C.acc; ctx.lineWidth = 3; pathOf(ts.pts, ts.closed); ctx.stroke(); ctx.restore(); } } // courbe du bas choisie
  if (S.ui.tool === 'poly' && ciPrev) { ctx.save(); ctx.strokeStyle = C.acc; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.3; if (pen.length) { const l = pen[pen.length - 1]; ctx.beginPath(); ctx.moveTo(sx(l.x), sy(l.y)); ctx.lineTo(sx(ciPrev[0]), sy(ciPrev[1])); ctx.stroke(); } ctx.setLineDash([]); ctx.beginPath(); ctx.arc(sx(ciPrev[0]), sy(ciPrev[1]), 4.5, 0, 7); ctx.stroke(); ctx.restore(); } // aperçu du point saisi au clavier
  if (arcSt.length && hover) { const a = arcSt[0]; if (arcSt.length === 1) { pathOf([a, hover], false); ctx.stroke(); } else { const tmp = refresh({ nodes: arcByMode(a, arcSt[1], hover).nodes, closed: false }); pathOf(tmp.pts, false); ctx.stroke(); } ctx.fillStyle = C.acc; for (const p of arcSt) ctx.fillRect(sx(p[0]) - 3, sy(p[1]) - 3, 6, 6); }
  if (S.ui.tool === 'dim') dimPreviewDraw(C);
  measDraw(C);
  if (hoverCorner) { ctx.strokeStyle = C.danger; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx(hoverCorner.p[0]), sy(hoverCorner.p[1]), 8, 0, 7); ctx.stroke(); }
  if (hoverEdge) { ctx.strokeStyle = C.danger; ctx.lineWidth = 3; ctx.globalAlpha = 0.6; pathOf(hoverEdge, false); ctx.stroke(); ctx.globalAlpha = 1; }
  if (typeof jtPreview === 'function' && document.getElementById('joint') && !document.getElementById('joint').hidden) { ctx.save(); /* 1.718 : bords choisis, survol et aperçu de l'enture */
    const edge = (E, col, w) => { const s = E && shapeById(E.sid); if (!s) return; const N = s.nodes, a = N[E.k], b = N[(E.k + 1) % N.length]; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(sx(a.x), sy(a.y)); ctx.lineTo(sx(b.x), sy(b.y)); ctx.stroke(); };
    if (jtPick && JT.hov) edge(JT.hov, C.hi, 5); edge(JT.a, '#2fa84f', 4); edge(JT.b, '#d9822b', 4);
    const pv = jtPreview(); if (pv) { ctx.setLineDash([5, 3]); ctx.lineWidth = 1.6; for (const [sh, col] of [[pv.a, '#2fa84f'], [pv.b, '#d9822b']]) { ctx.strokeStyle = col; ctx.beginPath(); sh.pts.forEach((q, i) => i ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1]))); ctx.closePath(); ctx.stroke(); } }
    ctx.restore(); }
  if (typeof ilPrepMark !== 'undefined' && ilPrepMark && ilPrepMark.length) { const sec = document.querySelector('.dsec[data-sec="il"]'); if (sec && !sec.hidden) { ctx.save(); ctx.fillStyle = 'rgba(214,42,42,0.45)'; ctx.strokeStyle = '#d42a2a'; ctx.lineWidth = 1; ctx.beginPath(); for (const l of ilPrepMark) l.forEach((q, i) => i ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1]))), ctx.closePath(); ctx.fill('nonzero'); ctx.restore(); } } /* 1.721 (issue 116) : zones retouchées par « Préparer le dessin » */
  drawSnapMark(C);
  if (S.ui.tool === 'tabedit') { const tp = tabTpCur(); if (tp && tp.loops) { ctx.save(); ctx.strokeStyle = C.acc; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); for (const l of tp.loops) { pathOf(l, true); ctx.stroke(); } ctx.setLineDash([]); for (const t of tp.tabs || []) { ctx.beginPath(); ctx.arc(sx(t.x), sy(t.y), 7, 0, 7); ctx.fillStyle = C.white; ctx.fill(); ctx.lineWidth = 2; ctx.stroke(); }
    if (drag && drag.mode === 'tabline' && drag.tp === tp && hyp(drag.start, drag.cur) * S.view.s >= 5) { ctx.strokeStyle = C.hi; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(sx(drag.start[0]), sy(drag.start[1])); ctx.lineTo(sx(drag.cur[0]), sy(drag.cur[1])); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = C.hi; for (const q of drag.pts) { ctx.beginPath(); ctx.arc(sx(q[0]), sy(q[1]), 6, 0, 7); ctx.fill(); } ctx.font = '600 11px ' + tok('--f-ui'); ctx.fillText(trf('{n} pont(s)', { n: drag.pts.length }), sx(drag.cur[0]) + 10, sy(drag.cur[1]) - 8); } /* 1.718 : aperçu de la ligne de ponts */
    ctx.restore(); } }
  drawRulers(C);
  placeCtx(); placeRelBar();
}
function drawDirArrow(s, col) {
  const P = s.pts; let L = 0, k = 1; const want = Math.min(28 / S.view.s, cumLen(P)[P.length - 1] * 0.4);
  while (k < P.length - 1 && L + hyp(P[k - 1], P[k]) < want) { L += hyp(P[k - 1], P[k]); k++; }
  const a = P[k - 1], b = P[k], sl = hyp(a, b) || 1, t = Math.min(1, (want - L) / sl), m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const X = sx(m[0]), Y = sy(m[1]), ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  ctx.save(); ctx.fillStyle = col; ctx.translate(X, Y); ctx.rotate(ang); ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -6); ctx.lineTo(-2, 0); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.save(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(sx(P[0][0]), sy(P[0][1]), 3.5, 0, 7); ctx.fill(); ctx.restore();
}
const rulTxt = v => UNIT.len === 'in' ? uNum(v, 'len', 3) : String(Math.round(v * 10) / 10);
function drawRulers(C) {
  const st = S.stock, [ox, oy] = originOf(st), [g, G] = gridSteps();
  const lab = G * S.view.s < 45 ? G * 2 : G;
  ctx.fillStyle = C.panel; ctx.fillRect(0, 0, W, RB); ctx.fillRect(0, 0, RB, H);
  ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(0, RB + 0.5); ctx.lineTo(W, RB + 0.5); ctx.moveTo(RB + 0.5, 0); ctx.lineTo(RB + 0.5, H); ctx.stroke();
  ctx.strokeStyle = C.muted; ctx.fillStyle = C.muted; ctx.font = '9px ' + C.mono; ctx.lineWidth = 1; ctx.beginPath();
  for (let v = Math.ceil((wx(RB) - ox) / g) * g; v <= wx(W) - ox; v += g) { const X = Math.round(sx(v + ox)) + 0.5, maj = Math.abs(v / G - Math.round(v / G)) < 1e-6; ctx.moveTo(X, RB); ctx.lineTo(X, RB - (maj ? 8 : 4)); if (Math.abs(v / lab - Math.round(v / lab)) < 1e-6) ctx.fillText(rulTxt(v), X + 2, 9); }
  for (let v = Math.ceil((wy(H) - oy) / g) * g; v <= wy(RB) - oy; v += g) { const Y = Math.round(sy(v + oy)) + 0.5, maj = Math.abs(v / G - Math.round(v / G)) < 1e-6; ctx.moveTo(RB, Y); ctx.lineTo(RB - (maj ? 8 : 4), Y); if (Math.abs(v / lab - Math.round(v / lab)) < 1e-6) { ctx.save(); ctx.translate(9, Y - 2); ctx.rotate(-Math.PI / 2); ctx.fillText(rulTxt(v), 0, 0); ctx.restore(); } }
  ctx.stroke(); ctx.fillStyle = C.panel; ctx.fillRect(0, 0, RB, RB);
}
let TPA = 1;
/* nouvelle passe de largeur de coupe quand la largeur change de plus de 0,05 mm (ou 4 %) : le découpage, donc l'intensité des chevauchements, est le même à tous les zooms */
const tpCutSplit = (wm, cw) => Math.abs(wm - cw) > Math.max(0.05, 0.04 * cw);
function drawTPCut(c, mv, col, alpha, wOf) {
  c.save(); c.globalAlpha = alpha; c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round';
  let pen_ = false, cw_ = -1; c.beginPath();
  for (let i = 1; i < mv.length; i++) {
    const a = mv[i - 1], b = mv[i];
    if (b.g === 1 && !b.lk && (b.z < -1e-6 || a.z < -1e-6)) { const wm = wOf(Math.min(a.z, b.z)); if (!pen_ || tpCutSplit(wm, cw_)) { c.stroke(); c.beginPath(); c.lineWidth = Math.max(1, wm * S.view.s); cw_ = wm; c.moveTo(sx(a.x), sy(a.y)); pen_ = true; } c.lineTo(sx(b.x), sy(b.y)); }
    else pen_ = false;
  }
  c.stroke(); c.restore();
}
/* gros parcours (plus de 2000 mouvements) : dessiné une fois par niveau de zoom dans deux images à part (largeur de coupe, trait + rapides), recollées tant que le parcours et le zoom ne changent pas :
   déplacer la vue, éditer des nœuds ou survoler ne redessinent plus le parcours. Pendant un zoom, l'ancienne image est mise à l'échelle ; à la pause, l'image nette est refaite par petites tranches entre deux images (l'interface ne bloque pas) */
const TPCUT = new Map(), TPCUTBOX = new WeakMap(), TPJOB = new Map(), TPOV = new Map(); /* TPOV : vue d'ensemble de la largeur de coupe (parcours entier, résolution réduite) */ let tpcTimer = 0, tpjRaf = 0;
function tpcSoon() { clearTimeout(tpcTimer); tpcTimer = setTimeout(() => { tpcTimer = 0; for (const id of TPCUT.keys()) if (!S.tps.some(t => t.id === id)) TPCUT.delete(id); for (const [id, j] of TPJOB) if (!S.tps.some(t => t.id === String(id).replace(/^ov:/, ''))) TPJOB.delete(id); for (const id of TPOV.keys()) if (!S.tps.some(t => t.id === id)) TPOV.delete(id); tpJobWant = true; draw(); }, 150); }
let tpJobWant = false, tpLastV = '';
function tpMovBox(mv) { let b = TPCUTBOX.get(mv); if (!b) { b = [Infinity, Infinity, -Infinity, -Infinity]; for (const m of mv) { if (typeof m.x !== 'number') continue; if (m.x < b[0]) b[0] = m.x; if (m.y < b[1]) b[1] = m.y; if (m.x > b[2]) b[2] = m.x; if (m.y > b[3]) b[3] = m.y; } TPCUTBOX.set(mv, b); } return b; }
/* traits du parcours dessinés directement pendant un zoom : lignes continues, points à moins d'un demi-pixel du précédent sautés (même aspect, beaucoup moins de segments) */
function tpLinesLive(mv, col, active) {
  const poly = (g, dash) => { ctx.beginPath(); let lx = NaN, ly = NaN, open = false;
    for (let i = 1; i < mv.length; i++) { const a = mv[i - 1], b = mv[i]; const on = g === 1 ? b.g === 1 && !b.lk : ((b.g === 0 || b.lk) && (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) > 1e-6); if (!on) { if (open && (lx !== ex || ly !== ey)) ctx.lineTo(ex, ey); open = false; continue; }
      const ax = sx(a.x), ay = sy(a.y), bx = sx(b.x), by = sy(b.y);
      if (!open || Math.abs(ax - ex) > 1e-6 || Math.abs(ay - ey) > 1e-6) { if (open && (lx !== ex || ly !== ey)) ctx.lineTo(ex, ey); ctx.moveTo(ax, ay); lx = ax; ly = ay; open = true; }
      ex = bx; ey = by; if (Math.abs(bx - lx) + Math.abs(by - ly) >= 0.5) { ctx.lineTo(bx, by); lx = bx; ly = by; } }
    if (open && (lx !== ex || ly !== ey)) ctx.lineTo(ex, ey); ctx.stroke(); };
  let ex = NaN, ey = NaN; ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = active ? 1.4 : 1; ctx.globalAlpha = TPA * (0.9); poly(1); ctx.globalAlpha = TPA * (0.45); ctx.setLineDash([3, 4]); poly(0); ctx.restore();
}
function tpTabs(tp, tool, col) { if (!tp.tabs) return; const L = Math.max(1.5, (+tp.p.tabL || 0)) * S.view.s, Wd = Math.max(3, tool.dia * S.view.s), white = tok('--v-white'); ctx.save(); for (const t of tp.tabs) { ctx.save(); ctx.translate(sx(t.x), sy(t.y)); ctx.rotate(-t.a); ctx.fillStyle = col; ctx.globalAlpha = TPA * (0.85); ctx.fillRect(-L / 2, -Wd / 2, L, Wd); ctx.globalAlpha = TPA * (1); ctx.strokeStyle = white; ctx.lineWidth = 1.2; ctx.strokeRect(-L / 2, -Wd / 2, L, Wd); ctx.restore(); } ctx.restore(); }
/* préparation d'une image nette pour la vue actuelle : zone du parcours entière si elle tient dans 2,5 fois la vue, sinon la vue élargie d'un quart de chaque côté */
function tpJobNew(tp, mv, tool, col, active, key) {
  const s = S.view.s, r = Math.max(+tool.dia || 0, 2) + 4 / s, bx = tpMovBox(mv), BX0 = sx(bx[0] - r), BX1 = sx(bx[2] + r), BY0 = sy(bx[3] + r), BY1 = sy(bx[1] - r), big = (BX1 - BX0) * (BY1 - BY0) > 2.5 * W * H;
  const RX0 = big ? Math.max(BX0, -W / 4) : BX0, RX1 = big ? Math.min(BX1, W * 1.25) : BX1, RY0 = big ? Math.max(BY0, -H / 4) : BY0, RY1 = big ? Math.min(BY1, H * 1.25) : BY1;
  const X0 = Math.floor(RX0 * DPR) / DPR, Y0 = Math.floor(RY0 * DPR) / DPR, w = Math.max(1, Math.min(8192, Math.ceil((RX1 - X0) * DPR))), h = Math.max(1, Math.min(8192, Math.ceil((RY1 - Y0) * DPR)));
  if (RX1 <= RX0 || RY1 <= RY0 || w * h > 40e6) return null;
  const mk = () => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, -X0 * DPR, -Y0 * DPR); return [cv, g]; };
  const cg = tool.type === 'v' ? coneGeom(tool) : null, wOf = z => cg ? Math.min(tool.dia, 2 * cg.r(Math.max(0, -z))) : tool.dia;
  const [cut, gc] = S.ui.showCut ? mk() : [null, null], [ln, gl] = mk();
  /* passes de la largeur de coupe, découpées exactement comme le dessin direct (nouvelle passe à chaque levée ou changement de largeur) */
  const rs = [], re = [], rw = []; if (S.ui.showCut) { let pen = false, cw = -1; for (let i = 1; i < mv.length; i++) { const a = mv[i - 1], b = mv[i]; if (b.g === 1 && !b.lk && (b.z < -1e-6 || a.z < -1e-6)) { const wm = wOf(Math.min(a.z, b.z)); if (!pen || tpCutSplit(wm, cw)) { rs.push(i); re.push(i); rw.push(Math.max(1, wm * s)); cw = wm; pen = true; } else re[re.length - 1] = i; } else pen = false; } }
  if (gc) { gc.globalAlpha = TPA * (active ? 0.3 : 0.17); gc.strokeStyle = col; gc.lineCap = 'round'; gc.lineJoin = 'round'; }
  gl.strokeStyle = col; gl.lineWidth = active ? 1.4 : 1;
  /* vue (pour placer l'image) figée au début : les tranches suivantes dessinent avec les mêmes coordonnées */
  return { tp, mv, key, tool, active, s, ox: S.view.ox, oy: S.view.oy, w, h, X0, Y0, cut, gc, ln, gl, wOf, col, rs, re, rw, r: 0, ri: 0, sc: null, ph: gc ? 0 : 1, i: 1, full: !big, wx: (X0 - S.view.ox) / s, wy: (S.view.oy - Y0) / s };
}
/* une tranche : dessine jusqu'à environ 10 ms ; le dessin est rendu effectif (getImageData) tous les 25 traits pour mesurer le vrai temps. all = tout d'un coup */
function tpJobStep(j, all) {
  const v = S.view, sv = [v.s, v.ox, v.oy]; v.s = j.s; v.ox = j.ox; v.oy = j.oy; const mv = j.mv, t0 = performance.now(), late = q => { if (all) return false; q.getImageData(0, 0, 1, 1); return performance.now() - t0 > 10; };
  try {
    if (j.ph === 0) { const g = j.gc, { rs, re, rw } = j; let r = j.r, k = 0;
      while (r < rs.length) { const n = re[r] - rs[r] + 1;
        if (n <= 1200) { g.beginPath(); g.lineWidth = rw[r]; let i = rs[r]; g.moveTo(sx(mv[i - 1].x), sy(mv[i - 1].y)); for (; i <= re[r]; i++) g.lineTo(sx(mv[i].x), sy(mv[i].y)); g.stroke(); r++; if (++k % 25 === 0 && late(g)) break; continue; }
        /* passe très longue : morceaux opaques sur une image auxiliaire, recollée ensuite avec la transparence (même rendu qu'un seul trait) */
        if (!j.sc) { const cv = document.createElement('canvas'); cv.width = j.w; cv.height = j.h; const q = cv.getContext('2d'); q.setTransform(DPR, 0, 0, DPR, -j.X0 * DPR, -j.Y0 * DPR); q.strokeStyle = j.col; q.lineCap = 'round'; q.lineJoin = 'round'; j.sc = q; }
        const q = j.sc; if (!j.ri) j.ri = rs[r]; let stop = false;
        while (j.ri <= re[r]) { const lim = Math.min(re[r], j.ri + 1199); q.beginPath(); q.lineWidth = rw[r]; q.moveTo(sx(mv[j.ri - 1].x), sy(mv[j.ri - 1].y)); for (let i = j.ri; i <= lim; i++) q.lineTo(sx(mv[i].x), sy(mv[i].y)); q.stroke(); j.ri = lim + 1; if (late(q)) { stop = true; break; } }
        if (j.ri > re[r]) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(q.canvas, 0, 0); g.restore(); q.save(); q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, j.w, j.h); q.restore(); j.ri = 0; r++; }
        if (stop || late(g)) break; }
      j.r = r; if (r >= rs.length) { j.ph = j.ov ? 3 : 1; j.i = 1; j.sc = null; } /* vue d'ensemble : la largeur de coupe seulement */
    } else if (j.ph === 1) { const g = j.gl; let i = j.i;
      while (i < mv.length) { const lim = all ? mv.length : Math.min(mv.length, i + 1500); g.beginPath(); for (; i < lim; i++) { const a = mv[i - 1], b = mv[i]; if (b.g === 1 && !b.lk && !b.lk) { g.moveTo(sx(a.x), sy(a.y)); g.lineTo(sx(b.x), sy(b.y)); } } g.stroke(); if (late(g)) break; }
      j.i = i; if (i >= mv.length) j.ph = 2;
    } else if (!j.gl) j.ph = 3; else { const g = j.gl; g.save(); g.globalAlpha = 0.5; g.setLineDash([3, 4]); g.lineWidth = 1; g.beginPath(); for (let i = 1; i < mv.length; i++) { const a = mv[i - 1], b = mv[i]; if ((b.g === 0 || b.lk) && !b.sm && (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) > 1e-6) { g.moveTo(sx(a.x), sy(a.y)); g.lineTo(sx(b.x), sy(b.y)); } } g.stroke(); g.restore(); j.ph = 3; }
  } finally { v.s = sv[0]; v.ox = sv[1]; v.oy = sv[2]; }
  return j.ph === 3;
}
/* vue d'ensemble d'un parcours : tout le parcours tient dans 1,5 fois la vue (préparée en tâche de fond après une image partielle) */
function tpOvNew(j0) {
  if (!S.ui.showCut) return null; const v = S.view, sv = [v.s, v.ox, v.oy], r = Math.max(+j0.tool.dia || 0, 2), bx = tpMovBox(j0.mv), bw = bx[2] - bx[0] + 2 * r, bh = bx[3] - bx[1] + 2 * r;
  const so = Math.min(v.s, 1.5 * W / bw, 1.5 * H / bh); if (!(so > 0)) return null; v.s = so; v.ox = -(bx[0] - r) * so + 8; v.oy = (bx[3] + r) * so + 8;
  try { const j = tpJobNew(j0.tp, j0.mv, j0.tool, j0.col, j0.active, j0.key); if (j) { j.ov = true; j.ln = null; j.gl = null; } return j; } finally { v.s = sv[0]; v.ox = sv[1]; v.oy = sv[2]; }
}
function tpJobsRun() { if (tpjRaf) return; tpjRaf = requestAnimationFrame(() => { tpjRaf = 0; const t0 = performance.now(); let more = false;
  for (const [id, j] of TPJOB) { while (performance.now() - t0 < 10) { if (tpJobStep(j, false)) { TPJOB.delete(id); const c = { mv: j.mv, key: j.key, s: j.s, cut: j.cut, ln: j.ln, w: j.w, h: j.h, wx: j.wx, wy: j.wy, full: j.full };
        if (j.ov) TPOV.set(j.tp.id, c); else { TPCUT.set(id, c); if (c.full) TPOV.set(id, c); else tpOvWant(j); } draw(); break; } } if (TPJOB.has(id)) more = true; }
  if (more) tpJobsRun(); }); }
function tpOvWant(j) { const o = TPOV.get(j.tp.id), id = 'ov:' + j.tp.id; if ((o && o.mv === j.mv && o.key === j.key) || TPJOB.has(id)) return; const oj = tpOvNew(j); if (oj) { TPJOB.set(id, oj); tpJobsRun(); } }
/* 1.784 : parcours survolé dans la liste : redessiné par-dessus les autres, teinte éclaircie, trait épais, rapides en pointillés */
function tpLight(c, k = 0.45) { const m = /^#([0-9a-f]{6})$/i.exec(String(c || '').trim()); if (!m) return c; const v = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)); return '#' + v.map(x => Math.round(x + (255 - x) * k).toString(16).padStart(2, '0')).join(''); }
function tpHoverDraw(tp, col) { if (!faceShown(tp.face === 2 ? 2 : 1)) return; const mv = tp.dmoves || tp.moves; if (!mv || !mv.length) return; ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const run = (g, w, dash, c) => { ctx.beginPath(); let pr = null; for (const m of mv) { if (typeof m.x !== 'number') continue; if (pr && m.g === g && !m.sm) { ctx.moveTo(sx(pr.x), sy(pr.y)); ctx.lineTo(sx(m.x), sy(m.y)); } pr = m; } ctx.setLineDash(dash); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); };
  run(1, 4.5, [], 'rgba(0,0,0,.35)'); run(1, 2.6, [], tpLight(col)); run(0, 1.6, [6, 4], tpLight(col, 0.6)); ctx.restore(); }
function tpBox(tp) { const mv = tp.dmoves || tp.moves; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z0 = Infinity; for (const m of mv || []) { if (typeof m.x !== 'number' || m.g !== 1) continue; if (m.x < x0) x0 = m.x; if (m.x > x1) x1 = m.x; if (m.y < y0) y0 = m.y; if (m.y > y1) y1 = m.y; if (m.z < z0) z0 = m.z; } return x1 >= x0 ? { x0, y0, x1, y1, z0 } : null; }
function tpZoom(tp) { const b = tpBox(tp); if (!b) return; const m = 60, aw = W - RB, ah = H - RB, dx = Math.max(b.x1 - b.x0, 2), dy = Math.max(b.y1 - b.y0, 2), s = Math.max(0.05, Math.min((aw - 2 * m) / dx, (ah - 2 * m) / dy, 400));
  S.view.s = s; S.view.ox = RB + (aw - dx * s) / 2 - b.x0 * s; S.view.oy = H - (ah - dy * s) / 2 + b.y0 * s; draw();
  if (typeof RV !== 'undefined' && typeof rvReq === 'function') { const W3 = typeof wrapInfo === 'function' && wrapInfo(), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, P = W3 ? wrapPt([cx, cy, 0]) : [cx, cy, Math.max(b.z0, -S.stock.t) / 2]; RV.tgt = P; RV.dist = Math.max(20, Math.max(dx, dy) * 1.25 / Math.tan(0.35) / 2); RV.touched = true; rvReq(); } }
/* 1.784 : survol d'un trait de parcours dans la vue 2D ou 3D : sa ligne est surlignée dans la liste (et la liste défile jusqu'à elle) */
const TPBOX = new Map(); function tpBoxC(tp) { const mv = tp.dmoves || tp.moves, c = TPBOX.get(tp.id); if (c && c.mv === mv) return c.b; const b = tpBox(tp); TPBOX.set(tp.id, { mv, b }); return b; }
function tpListMark(id) { if (tpListMark.cur === id) return; tpListMark.cur = id; for (const li of $$('#tpList li.tphov')) li.classList.remove('tphov'); if (!id) return; const li = document.querySelector('#tpList li[data-tp="' + id + '"]'); if (li) { li.classList.add('tphov'); li.scrollIntoView({ block: 'nearest' }); } }
function tpPick2D(mx, my) { if (!S.ui.showTP) return null; const tol = 6, wx0 = (mx - tol - S.view.ox) / S.view.s, wx1 = (mx + tol - S.view.ox) / S.view.s, wy0 = (S.view.oy - my - tol) / S.view.s, wy1 = (S.view.oy - my + tol) / S.view.s; let best = null, bd = tol;
  S.tps.forEach((tp, ti) => { if (!tp.visible || tp.err || !tp.moves || !faceShown(tp.face === 2 ? 2 : 1)) return; const b = tpBoxC(tp); if (!b || wx1 < b.x0 || wx0 > b.x1 || wy1 < b.y0 || wy0 > b.y1) return; const mv = tp.dmoves || tp.moves; let pr = null;
    for (const m of mv) { if (typeof m.x !== 'number') continue; if (pr && m.g === 1) { const ax = sx(pr.x), ay = sy(pr.y), bx = sx(m.x), by = sy(m.y); if (!(Math.max(ax, bx) < mx - tol || Math.min(ax, bx) > mx + tol || Math.max(ay, by) < my - tol || Math.min(ay, by) > my + tol)) { const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy, t = L2 ? Math.max(0, Math.min(1, ((mx - ax) * vx + (my - ay) * vy) / L2)) : 0, d = Math.hypot(ax + vx * t - mx, ay + vy * t - my); if (d < bd || (d <= bd + 1e-9 && best && ti > best.ti)) { bd = d; best = { tp, ti }; } } } pr = m; } });
  return best ? best.tp : null; }
function drawTP(tp, col, active) {
  const tool = S.tools.find(t => t.id === tp.toolId), mv = tp.dmoves || tp.moves;
  if (!tool || !mv || mv.length <= 2000 || tp.holes || !faceShown(tp.face === 2 ? 2 : 1)) return drawTPDirect(tp, col, active);
  const s = S.view.s, key = [col, active, TPA, S.ui.showCut, tool.dia, tool.type, tool.angle, tool.tipR, tool.flat, DPR, W, H].join('|'); let c = TPCUT.get(tp.id);
  const blit = (c, k, live) => { const X = sx(c.wx), Y = sy(c.wy), w = c.w / DPR * k, h = c.h / DPR * k, px = k === 1 ? Math.round(X * DPR) / DPR : X, py = k === 1 ? Math.round(Y * DPR) / DPR : Y;
    if (live) tpOvDraw(c, X, Y, w, h); /* hors de l'image détaillée : vue d'ensemble */
    if (c.cut) ctx.drawImage(c.cut, px, py, w, h); tpTabs(tp, tool, col); if (live) { tpLinesLive(mv, col, active); return; } /* zoom en cours ou image incomplète : traits à leur vraie épaisseur */ ctx.save(); ctx.globalAlpha = TPA * 0.9; ctx.drawImage(c.ln, px, py, w, h); ctx.restore(); };
  const tpOvDraw = (c, X, Y, w, h) => { const o = TPOV.get(tp.id); if (!o || o === c || o.mv !== mv || o.key !== key || !o.cut) return; const k2 = s / o.s; ctx.save(); ctx.beginPath(); ctx.rect(-2, -2, W + 4, H + 4); ctx.rect(X, Y, w, h); ctx.clip('evenodd'); ctx.drawImage(o.cut, sx(o.wx), sy(o.wy), o.w / DPR * k2, o.h / DPR * k2); ctx.restore(); };
  const ok = c && c.mv === mv && c.key === key, k = ok ? s / c.s : 0, covers = ok && k === 1 && (c.full || (() => { const X = sx(c.wx), Y = sy(c.wy); return X <= 0.5 && Y <= 0.5 && X + c.w / DPR >= W - 0.5 && Y + c.h / DPR >= H - 0.5; })());
  if (covers) { TPJOB.delete(tp.id); blit(c, 1, false); return; }
  if (!ok || k <= 0.2 || k >= 5) { /* rien d'utilisable (premier affichage, parcours recalculé) : image faite tout de suite */ TPJOB.delete(tp.id); const j = tpJobNew(tp, mv, tool, col, active, key); if (!j) return drawTPDirect(tp, col, active); tpJobStep(j, true); tpJobStep(j, true); tpJobStep(j, true); c = { mv, key, s, cut: j.cut, ln: j.ln, w: j.w, h: j.h, wx: j.wx, wy: j.wy, full: j.full }; TPCUT.set(tp.id, c); if (c.full) TPOV.set(tp.id, c); else tpOvWant(j); blit(c, 1, !c.full && !(() => { const X = sx(c.wx), Y = sy(c.wy); return X <= 0.5 && Y <= 0.5 && X + c.w / DPR >= W - 0.5 && Y + c.h / DPR >= H - 0.5; })()); return; }
  /* zoom en cours ou vue sortie de l'image : ancienne image (mise à l'échelle) ; image nette préparée en tâche de fond quand la vue est stable */
  blit(c, k, true); let j = TPJOB.get(tp.id); const vk = s + ',' + S.view.ox + ',' + S.view.oy; if (vk !== tpLastV) { tpLastV = vk; tpJobWant = false; tpcSoon(); } /* la vue bouge : on attend qu'elle soit stable (un simple survol ne repousse pas l'attente) */
  if (j && (j.mv !== mv || j.key !== key || j.s !== s || j.ox !== S.view.ox || j.oy !== S.view.oy)) { TPJOB.delete(tp.id); j = null; }
  if (!j && tpJobWant) { j = tpJobNew(tp, mv, tool, col, active, key); if (j) { TPJOB.set(tp.id, j); tpJobsRun(); } }
  if (!j && !tpcTimer && !tpJobWant) tpcSoon();
}
// entrées en rampe ou en hélice : tracées par-dessus le parcours, dans la couleur d'avertissement
/* 1.641 : suivre le fil du bois : une flèche par portion, verte en avalant, sombre en opposition */
/* 1.643 : parcours choisi : numéro d'ordre à l'entrée de chaque contour, avec le sens de départ */
/* 1.644 (issue 82) : calques de bridage. Leurs formes fermées sont des zones interdites (élargies du rayon de la fraise + 2 mm) jusqu'à leur hauteur au-dessus du brut :
   la fraise remonte à la verticale, passe au-dessus (hauteur de la bride + 2 mm) et redescend. Face 1, face 2 ou les deux ; calque masqué : brides retirées (bridage en deux temps) */
function clampZones(fc) { const Z = []; for (const l of S.layers) { if (!l.clamp || !l.visible) continue; const f = l.face === 'both' ? 0 : l.face === 2 ? 2 : 1; if (f && f !== fc) continue; const L = S.shapes.filter(x => x.layer === l.id && x.closed && x.pts && x.pts.length > 2).map(x => x.pts); if (L.length) Z.push({ L, h: Math.max(0, +l.clampH || 0) }); } return Z; }
function clampApply(mv, fc, tool, M) {
  const Z = clampZones(fc); if (!Z.length) return null; let out = mv, n = 0, hmax = 0;
  for (const z of Z) { const G = offLoops(z.L, tool.dia / 2 + 2); if (!G.length) continue; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const l of G) for (const q of l) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    const zc = z.h + 2, inZ = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && pipSet([x, y], G), before = out.length;
    const r = relKeepOut(out, inZ, zc, tool.plunge, 0.5); let k = 0; for (let i = 1; i < r.length; i++) if (r[i].g === 0 && Math.abs(r[i].z - zc) < 1e-9 && r[i - 1].z < zc - 1e-9 && Math.abs(r[i].x - r[i - 1].x) < 1e-9 && Math.abs(r[i].y - r[i - 1].y) < 1e-9) k++;
    if (r.length !== before || k) { n += k; hmax = Math.max(hmax, z.h); } out = r; }
  return { moves: out, n, h: hmax };
}
function tpSeqOf(M) { const out = []; let air = true; for (let i = 0; i < M.length; i++) { const m = M[i]; if (m.x === undefined) continue; if (m.g === 0) { air = true; continue; }
    if (air && m.z < -1e-6) { air = false; let j = i + 1, a = null; while (j < M.length && (M[j].x === undefined || Math.hypot(M[j].x - m.x, M[j].y - m.y) < 0.3)) j++; if (j < M.length) a = Math.atan2(M[j].y - m.y, M[j].x - m.x); if (!out.some(q => Math.hypot(q.x - m.x, q.y - m.y) < 1)) out.push({ n: out.length + 1, x: m.x, y: m.y, a }); } }
  return out.length > 1 ? out : null; }
/* 1.717 (issue 118) : sens et départ des parcours (œil › « Sens et départ ») : point vert à chaque entrée dans la matière, chevrons le long des coupes tous les ~70 px */
const TP_DIR = new WeakMap();
function tpDirDraw(tp) { const mv = tp.dmoves || tp.moves; if (!mv || !mv.length || !faceShown(tp.face === 2 ? 2 : 1)) return;
  let o = TP_DIR.get(mv); if (!o) { o = []; let air = true; for (const m of mv) { if (m.x === undefined) continue; if (m.g === 0) { air = true; continue; } if (air && m.z < -1e-6) { air = false; if (!o.some(q => Math.hypot(q.x - m.x, q.y - m.y) < 1)) o.push({ x: m.x, y: m.y }); if (o.length > 3000) break; } } TP_DIR.set(mv, o); }
  ctx.save(); ctx.strokeStyle = ctx.fillStyle = '#2fa84f'; ctx.lineWidth = 1.6;
  /* 1.730 (issue 127) : espacement fixé sur le dessin (puissance de 2 selon le zoom : les flèches ne sautent plus à chaque cran), et une seule flèche par endroit (la 1re passe qui y passe : plus de « X » quand une ligne est faite en aller-retour) */
  const gw = Math.pow(2, Math.round(Math.log2(70 / S.view.s))), cell = gw, G = new Map(), W = cv.width / (window.devicePixelRatio || 1) + 20, H = cv.height / (window.devicePixelRatio || 1) + 20, near = (x, y) => { const i = Math.floor(x / cell), j = Math.floor(y / cell); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = G.get((i + a) + ',' + (j + b)); if (l) for (const q of l) if (Math.hypot(q[0] - x, q[1] - y) < gw * 0.6) return true; } return false; }, put = (x, y) => { const k = Math.floor(x / cell) + ',' + Math.floor(y / cell); const l = G.get(k); if (l) l.push([x, y]); else G.set(k, [[x, y]]); };
  let acc = 0, n = 0, pm = null;
  for (const m of mv) { if (m.x === undefined) continue; if (m.g === 1 && pm && m.z < 0) { const dx = m.x - pm.x, dy = m.y - pm.y, L = Math.hypot(dx, dy); if (L > 1e-9) { let t = (gw - (acc % gw)) % gw; while (t <= L && n < 6000) { const ux = dx / L, uy = dy / L, wx = pm.x + ux * t, wy = pm.y + uy * t; if (!near(wx, wy)) { put(wx, wy); const cx = sx(wx), cy = sy(wy); if (cx > -20 && cy > -20 && cx < W && cy < H) { const vx = ux, vy = -uy; /* l'axe Y de l'écran est inversé */ ctx.beginPath(); ctx.moveTo(cx - 6 * vx - 4 * vy, cy - 6 * vy + 4 * vx); ctx.lineTo(cx, cy); ctx.lineTo(cx - 6 * vx + 4 * vy, cy - 6 * vy - 4 * vx); ctx.stroke(); n++; } } t += gw; } acc += L; } } pm = m; }
  for (const q of o) { ctx.beginPath(); ctx.arc(sx(q.x), sy(q.y), 3.5, 0, 7); ctx.fill(); }
  ctx.restore(); }
function tpSeq(tp, active) { if (!active || !tp.seq || !tp.seq.length || !faceShown(tp.face === 2 ? 2 : 1)) return; ctx.save(); ctx.font = '700 11px ' + tok('--f-mono'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const q of tp.seq) { const X = sx(q.x), Y = sy(q.y); if (q.a != null) { const an = -q.a, B = [X + 24 * Math.cos(an), Y + 24 * Math.sin(an)]; ctx.strokeStyle = ctx.fillStyle = '#2f6fdb'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(B[0], B[1]); ctx.stroke(); ctx.beginPath(); ctx.moveTo(B[0] + 3 * Math.cos(an), B[1] + 3 * Math.sin(an)); ctx.lineTo(B[0] - 8 * Math.cos(an - 0.5), B[1] - 8 * Math.sin(an - 0.5)); ctx.lineTo(B[0] - 8 * Math.cos(an + 0.5), B[1] - 8 * Math.sin(an + 0.5)); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = '#2f6fdb'; ctx.beginPath(); ctx.arc(X, Y, 9, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(String(q.n), X, Y + 0.5); }
  ctx.restore(); }
function tpGrain(tp, active) { if (!tp.grain || !faceShown(tp.face === 2 ? 2 : 1)) return; ctx.save(); ctx.globalAlpha = TPA * (active ? 1 : 0.7); ctx.lineWidth = active ? 2.4 : 1.6; ctx.lineCap = ctx.lineJoin = 'round';
  for (const g of tp.grain) { const P = g.pts; if (P.length < 2) continue; const c = cumLen(P), L = c[c.length - 1]; const col = g.climb ? '#2fa84f' : '#1c1c1c'; ctx.strokeStyle = ctx.fillStyle = col;
    const at = s => { let i = 1; while (i < c.length - 1 && c[i] < s) i++; const t = (s - c[i - 1]) / ((c[i] - c[i - 1]) || 1); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; };
    const a = at(Math.max(0, L / 2 - Math.min(L / 2, 13 / S.view.s))), b = at(Math.min(L, L / 2 + Math.min(L / 2, 13 / S.view.s))); if (hyp(a, b) < 1e-9) continue; const A = [sx(a[0]), sy(a[1])], B = [sx(b[0]), sy(b[1])], an = Math.atan2(B[1] - A[1], B[0] - A[0]);
    const hd = () => { ctx.beginPath(); ctx.moveTo(B[0] + 4 * Math.cos(an), B[1] + 4 * Math.sin(an)); ctx.lineTo(B[0] - 12 * Math.cos(an - 0.45), B[1] - 12 * Math.sin(an - 0.45)); ctx.lineTo(B[0] - 12 * Math.cos(an + 0.45), B[1] - 12 * Math.sin(an + 0.45)); ctx.closePath(); };
    ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = ctx.lineWidth + 3; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke(); hd(); ctx.stroke(); ctx.restore(); /* liseré blanc : lisible sur la bande orange de la matière enlevée */
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke(); hd(); ctx.fill(); }
  ctx.restore(); }
function tpNarrow(tp) { if (!tp.narrow || !faceShown(tp.face === 2 ? 2 : 1)) return; ctx.save(); ctx.globalAlpha = TPA * 0.55; ctx.fillStyle = tok('--danger'); ctx.beginPath(); for (const l of tp.narrow) { l.forEach((q, i) => i ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1]))); ctx.closePath(); } ctx.fill('evenodd'); ctx.restore(); }
function tpEntries(tp, active) { tpNarrow(tp); tpGrain(tp, active); tpSeq(tp, active); const mv = tp.dmoves || tp.moves; if (!mv || !faceShown(tp.face === 2 ? 2 : 1) || !mv.some(m => m.e)) return; ctx.save(); ctx.globalAlpha = TPA; ctx.strokeStyle = tok('--warn'); ctx.lineWidth = active ? 2.6 : 2; ctx.lineCap = 'round'; ctx.setLineDash([]); ctx.beginPath(); for (let i = 1; i < mv.length; i++) { const b = mv[i]; if (b.e) { const a = mv[i - 1]; ctx.moveTo(sx(a.x), sy(a.y)); ctx.lineTo(sx(b.x), sy(b.y)); } } ctx.stroke(); ctx.restore(); }
function drawTPDirect(tp, col, active) {
  const tool = S.tools.find(t => t.id === tp.toolId); if (!tool) return;
  const th = tool.type === 'v' ? Math.tan((+tool.angle || 90) * Math.PI / 360) : 0;
  const cg = tool.type === 'v' ? coneGeom(tool) : null, wOf = z => cg ? Math.min(tool.dia, 2 * cg.r(Math.max(0, -z))) : tool.dia;
  const mv = tp.dmoves || tp.moves; if (!mv.length) return; if (!faceShown(tp.face === 2 ? 2 : 1)) return;
  if (tp.holes) { const r = Math.max(2, tool.dia / 2 * S.view.s); ctx.save(); for (const h of tp.holes) { const X = sx(h[0]), Y = sy(h[1]); if (S.ui.showCut) { ctx.globalAlpha = TPA * (active ? 0.45 : 0.3); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X, Y, r, 0, 7); ctx.fill(); } ctx.globalAlpha = TPA * (1); ctx.strokeStyle = col; ctx.lineWidth = active ? 1.6 : 1.1; ctx.beginPath(); ctx.arc(X, Y, r, 0, 7); ctx.moveTo(X - r - 3, Y); ctx.lineTo(X + r + 3, Y); ctx.moveTo(X, Y - r - 3); ctx.lineTo(X, Y + r + 3); ctx.stroke(); } ctx.globalAlpha = TPA * (0.45); ctx.setLineDash([3, 4]); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 1; i < mv.length; i++) { const a = mv[i - 1], b = mv[i]; if (b.g === 0 && (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) > 1e-6) { ctx.moveTo(sx(a.x), sy(a.y)); ctx.lineTo(sx(b.x), sy(b.y)); } } ctx.stroke(); ctx.restore(); return; }
  if (S.ui.showCut) drawTPCut(ctx, mv, col, TPA * (active ? 0.3 : 0.17), wOf);
  if (tp.tabs) { const L = Math.max(1.5, (+tp.p.tabL || 0)) * S.view.s, Wd = Math.max(3, tool.dia * S.view.s), white = tok('--v-white'); ctx.save(); for (const t of tp.tabs) { ctx.save(); ctx.translate(sx(t.x), sy(t.y)); ctx.rotate(-t.a); ctx.fillStyle = col; ctx.globalAlpha = TPA * (0.85); ctx.fillRect(-L / 2, -Wd / 2, L, Wd); ctx.globalAlpha = TPA * (1); ctx.strokeStyle = white; ctx.lineWidth = 1.2; ctx.strokeRect(-L / 2, -Wd / 2, L, Wd); ctx.restore(); } ctx.restore(); }
  ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = active ? 1.4 : 1; ctx.globalAlpha = TPA * (0.9); ctx.beginPath();
  for (let i = 1; i < mv.length; i++) { const a = mv[i - 1], b = mv[i]; if (b.g === 1 && !b.lk && !b.lk) { ctx.moveTo(sx(a.x), sy(a.y)); ctx.lineTo(sx(b.x), sy(b.y)); } }
  ctx.stroke(); ctx.globalAlpha = TPA * (0.45); ctx.setLineDash([3, 4]); ctx.beginPath();
  for (let i = 1; i < mv.length; i++) { const a = mv[i - 1], b = mv[i]; if ((b.g === 0 || b.lk) && !b.sm && (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) > 1e-6) { ctx.moveTo(sx(a.x), sy(a.y)); ctx.lineTo(sx(b.x), sy(b.y)); } }
  ctx.stroke(); ctx.restore();
}
// cotes
// cotes associatives : une extrémité accrochée à un nœud, au milieu d'un segment ou au centre d'un arc suit l'objet
let dimRefs = [];
function snapRefOf(m) { if (!m || !m.ref || !m.ref.ids) return null; const r = m.ref; if (m.k === 'end' && r.ni !== undefined) return { sid: r.ids[0], k: 'end', i: r.ni }; if ((m.k === 'mid' || m.k === 'cen') && r.seg !== undefined) return { sid: r.ids[0], k: m.k, g: r.seg }; if (m.k === 'on' && r.u !== undefined) return { sid: r.ids[0], k: 'on', u: r.u }; return null; } // 1.636 : point sur le tracé : position u (segment + fraction) gardée
function refPt(r) {
  if (r && r.k === 'x') return lineX(r.l1, r.l2); // 1.636 : sommet d'une cote d'angle = croisement des deux traits
  const s = r && shapeById(r.sid); if (!s) return null;
  if (r.k === 'on') { const M = s.map, P = s.pts; if (!M || !P || !P.length) return null; const u = Math.max(0, Math.min(nseg(s), r.u)); for (let i = 0; i < P.length; i++) { const u0 = M[i], u1 = i + 1 < P.length ? M[i + 1] : nseg(s), q1 = i + 1 < P.length ? P[i + 1] : P[0]; if (u >= u0 - 1e-9 && u <= u1 + 1e-9) { const t = u1 - u0 > 1e-12 ? (u - u0) / (u1 - u0) : 0; return [P[i][0] + (q1[0] - P[i][0]) * t, P[i][1] + (q1[1] - P[i][1]) * t]; } } return P[P.length - 1].slice(); }
  if (r.k === 'end') { const n = s.nodes[r.i]; return n ? [n.x, n.y] : null; }
  if (r.g >= nseg(s)) return null; const g = segOf(s, r.g);
  if (r.k === 'mid') return bez(g, 0.5);
  if (r.k === 'cen' && !g.line) { const c = circle3(g.p0, bez(g, 0.5), g.p3); return c ? c.C : null; }
  return null;
}
/* 1.631 : cotes (issue 81) : alignée, horizontale, verticale, d'angle, de rayon, de diamètre ; associatives (points accrochés aux nœuds, milieux, centres ; rayon accroché à l'arc) */
function lineOf(r) { const s = r && shapeById(r.sid); if (!s || r.g >= nseg(s)) return null; const g = segOf(s, r.g); return g.line ? [g.p0, g.p3] : null; }
function lineX(r1, r2) { const A = lineOf(r1), B = lineOf(r2); if (!A || !B) return null; const d1 = sub(A[1], A[0]), d2 = sub(B[1], B[0]), den = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(den) < 1e-9 * Math.hypot(...d1) * Math.hypot(...d2)) return null; const t = ((B[0][0] - A[0][0]) * d2[1] - (B[0][1] - A[0][1]) * d2[0]) / den; return [A[0][0] + d1[0] * t, A[0][1] + d1[1] * t]; }
let dimLn = null; // cote d'angle par deux traits : 1er trait choisi { r: { sid, g }, p, rp }
const DIM_T = { al: 'Alignée', h: 'Horizontale', v: 'Verticale', ang: 'Angle', rad: 'Rayon', dia: 'Diamètre' };
let dimArc = null; // cote de rayon ou de diamètre : arc choisi au 1er clic
function segArcOf(g) { return g.arc || (!g.line && bezArc(g)) || null; }
function segAt(p, px = 7) { const s = hitEdge(p, px); if (!s || !s.pts || s.pts.length < 2) return null; const P = s.pts, n = P.length, m = s.closed ? n : n - 1; let bi = 0, bd = Infinity;
  for (let i = 0; i < m; i++) { const d = segDist(p, P[i], P[(i + 1) % n]); if (d < bd) { bd = d; bi = i; } }
  return { s, g: Math.max(0, Math.min(nseg(s) - 1, Math.floor((s.map[bi] || 0) + 1e-9))) }; }
function arcRefOf(r) { const s = r && shapeById(r.sid); if (!s || r.g >= nseg(s)) return null; const A = segArcOf(segOf(s, r.g)); return A ? { c: [A.x, A.y], r: A.r } : null; }
function dimsSync() { for (const d of S.dims) { for (const [k, rk] of [['a', 'ra'], ['b', 'rb'], ['c', 'rc']]) if (d[rk]) { const q = refPt(d[rk]); if (q) d[k] = q; } if (d.rs) { const A = arcRefOf(d.rs); if (A) { d.c = A.c; d.r = A.r; } } } }
function dimGeom(d) { const t = d.t || 'al';
  if (t === 'h' || t === 'v') { const hz = t === 'h', y = hz ? d.a[1] + d.off : d.a[0] + d.off, A = hz ? [d.a[0], y] : [y, d.a[1]], B = hz ? [d.b[0], y] : [y, d.b[1]], L = hyp(A, B), v = L > 1e-9 ? [(B[0] - A[0]) / L, (B[1] - A[1]) / L] : hz ? [1, 0] : [0, 1]; return { v, nv: hz ? [0, 1] : [1, 0], A, B }; }
  const v = nrm(sub(d.b, d.a)), nv = [-v[1], v[0]]; return { v, nv, A: [d.a[0] + nv[0] * d.off, d.a[1] + nv[1] * d.off], B: [d.b[0] + nv[0] * d.off, d.b[1] + nv[1] * d.off] }; }
function angOf(d) { const a0 = Math.atan2(d.a[1] - d.c[1], d.a[0] - d.c[0]), a1 = Math.atan2(d.b[1] - d.c[1], d.b[0] - d.c[0]); let sw = a1 - a0; while (sw > Math.PI) sw -= 2 * Math.PI; while (sw <= -Math.PI) sw += 2 * Math.PI; return { a0, sw, r: Math.max(1e-6, Math.abs(d.off)) }; }
function dimLenTxt(v) { return UNIT.len === 'in' ? uTxt(v) : fr(v) + ' mm'; }
function dimValTxt(d) { const t = d.t || 'al'; if (t === 'ang') return fr(Math.abs(angOf(d).sw) * 180 / Math.PI) + '°'; if (t === 'rad') return 'R ' + dimLenTxt(d.r); if (t === 'dia') return 'Ø ' + dimLenTxt(2 * d.r); const { A, B } = dimGeom(d); return dimLenTxt(hyp(A, B)); }
function dimSetPos(d, p) { const t = d.t || 'al';
  if (t === 'h') d.off = p[1] - d.a[1]; else if (t === 'v') d.off = p[0] - d.a[0];
  else if (t === 'ang') d.off = hyp(p, d.c);
  else if (t === 'rad' || t === 'dia') d.dp = [p[0] - d.c[0], p[1] - d.c[1]];
  else { const v = nrm(sub(d.b, d.a)), nv = [-v[1], v[0]]; d.off = (p[0] - d.a[0]) * nv[0] + (p[1] - d.a[1]) * nv[1]; } }
function dimPtAt(p) { if (S.dimsOff) return null; const tol = 7 / S.view.s; let best = null, bd = tol; for (const d of S.dims) { const t = d.t || 'al'; if (t === 'rad' || t === 'dia') continue; for (const k of t === 'ang' ? ['c', 'a', 'b'] : ['a', 'b']) { if (k === 'c' && d.rc && d.rc.k === 'x') continue; const q = d[k], e = q && hyp(q, p); if (q && e < bd) { bd = e; best = { d, key: k }; } } } return best; } // extrémité de cote sous le curseur (Sélection) : glisser pour la raccrocher
function hitDim(p) { if (S.dimsOff) return null; const tol = 6 / S.view.s; for (const d of S.dims) { const t = d.t || 'al';
  if (t === 'ang') { const { a0, sw, r } = angOf(d), da = Math.atan2(p[1] - d.c[1], p[0] - d.c[0]); let u = (da - a0) / sw; if (sw < 0) u = (a0 - da) / -sw; let x = (da - a0) * Math.sign(sw); while (x < 0) x += 2 * Math.PI; if (Math.abs(hyp(p, d.c) - r) < tol && x <= Math.abs(sw) + 0.05) return d; continue; }
  if (t === 'rad' || t === 'dia') { const L = Math.hypot(d.dp[0], d.dp[1]) || 1, u = [d.dp[0] / L, d.dp[1] / L], e = Math.max(L, d.r), P1 = [d.c[0] + u[0] * e, d.c[1] + u[1] * e], P0 = t === 'dia' ? [d.c[0] - u[0] * d.r, d.c[1] - u[1] * d.r] : d.c; if (segDist(p, P0, P1) < tol) return d; continue; }
  const { A, B } = dimGeom(d); if (segDist(p, A, B) < tol) return d; } return null; }
function dimArrow(P, dir) { const X = sx(P[0]), Y = sy(P[1]), ang = Math.atan2(-dir[1], dir[0]); ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X - 9 * Math.cos(ang - 0.3), Y - 9 * Math.sin(ang - 0.3)); ctx.lineTo(X - 9 * Math.cos(ang + 0.3), Y - 9 * Math.sin(ang + 0.3)); ctx.closePath(); ctx.fill(); }
/* 1.778 : texte lisible du bas ou de la droite : une cote verticale se lit de bas en haut, à gauche de sa ligne */
function dimUpAng(a) { while (a >= Math.PI / 2 - 1e-6) a -= Math.PI; while (a < -Math.PI / 2 - 1e-6) a += Math.PI; return a; }
function dimLabel(X, Y, ang, t, col, mono, dy = -6) { ctx.save(); ctx.translate(X, Y); ctx.rotate(ang); ctx.font = '500 12px ' + mono; ctx.textAlign = 'center'; const w = ctx.measureText(t).width; ctx.fillStyle = vtok('--stock'); ctx.fillRect(-w / 2 - 3, dy - 11, w + 6, 14); ctx.fillStyle = col; ctx.fillText(t, 0, dy); ctx.restore(); }
function drawDim(d, col, mono) {
  const t = d.t || 'al'; ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1; ctx.setLineDash([]);
  const dot = (P, on) => { if (on) { ctx.beginPath(); ctx.arc(sx(P[0]), sy(P[1]), 2.6, 0, 7); ctx.fill(); return; } if (!d.id) return; ctx.save(); ctx.strokeStyle = '#ff9f1c'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(sx(P[0]), sy(P[1]), 3.5, 0, 7); ctx.stroke(); ctx.restore(); }; // 1.636 : point libre (pas accroché) : rond creux orange
  if (t === 'ang') { const { a0, sw, r } = angOf(d), n = Math.max(8, Math.ceil(Math.abs(sw) * 24)), pt = k => [d.c[0] + r * Math.cos(a0 + sw * k), d.c[1] + r * Math.sin(a0 + sw * k)];
    ctx.beginPath(); for (let k = 0; k <= n; k++) { const q = pt(k / n); k ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1])); }
    const e = 6 / S.view.s; for (const [P, k] of [[d.a, 0], [d.b, 1]]) { const L = hyp(P, d.c), q = pt(k), u = nrm(sub(q, d.c)); if (r > L) { ctx.moveTo(sx(P[0]), sy(P[1])); ctx.lineTo(sx(q[0] + u[0] * e), sy(q[1] + u[1] * e)); } }
    ctx.stroke(); const tg = k => { const a = a0 + sw * k, s1 = Math.sign(sw) || 1; return [-Math.sin(a) * s1, Math.cos(a) * s1]; }, t0 = tg(0), t1 = tg(1); dimArrow(pt(0), [-t0[0], -t0[1]]); dimArrow(pt(1), t1);
    dot(d.c, d.rc); dot(d.a, d.ra); dot(d.b, d.rb); const m = a0 + sw / 2, rr = r + 12 / S.view.s, L = [d.c[0] + rr * Math.cos(m), d.c[1] + rr * Math.sin(m)]; dimLabel(sx(L[0]), sy(L[1]), 0, dimValTxt(d), col, mono, 4); ctx.restore(); return; }
  if (t === 'rad' || t === 'dia') { const L = Math.hypot(d.dp[0], d.dp[1]) || 1, u = [d.dp[0] / L, d.dp[1] / L], P1 = [d.c[0] + u[0] * d.r, d.c[1] + u[1] * d.r], P0 = t === 'dia' ? [d.c[0] - u[0] * d.r, d.c[1] - u[1] * d.r] : d.c, Lp = [d.c[0] + d.dp[0], d.c[1] + d.dp[1]];
    ctx.beginPath(); ctx.moveTo(sx(P0[0]), sy(P0[1])); ctx.lineTo(sx(P1[0]), sy(P1[1])); if (L > d.r) ctx.lineTo(sx(Lp[0]), sy(Lp[1])); const k = 4; ctx.moveTo(sx(d.c[0]) - k, sy(d.c[1])); ctx.lineTo(sx(d.c[0]) + k, sy(d.c[1])); ctx.moveTo(sx(d.c[0]), sy(d.c[1]) - k); ctx.lineTo(sx(d.c[0]), sy(d.c[1]) + k); ctx.stroke();
    const out = L > d.r; dimArrow(P1, out ? [-u[0], -u[1]] : u); if (t === 'dia') dimArrow(P0, out ? u : [-u[0], -u[1]]);
    const Q = out ? Lp : [d.c[0] + u[0] * d.r * 0.5, d.c[1] + u[1] * d.r * 0.5]; let ang = Math.atan2(-u[1], u[0]); ang = dimUpAng(ang); dimLabel(sx(Q[0]), sy(Q[1]), ang, dimValTxt(d), col, mono); ctx.restore(); return; }
  const { v, nv, A, B } = dimGeom(d), e = 6 / S.view.s, sg = (P, Q) => Math.sign((Q[0] - P[0]) * nv[0] + (Q[1] - P[1]) * nv[1]) || 1;
  ctx.beginPath(); for (const [P, Q] of [[d.a, A], [d.b, B]]) { const k = sg(P, Q) * e; ctx.moveTo(sx(P[0]), sy(P[1])); ctx.lineTo(sx(Q[0] + nv[0] * k), sy(Q[1] + nv[1] * k)); } ctx.moveTo(sx(A[0]), sy(A[1])); ctx.lineTo(sx(B[0]), sy(B[1])); ctx.stroke();
  dimArrow(A, [-v[0], -v[1]]); dimArrow(B, v); dot(d.a, d.ra); dot(d.b, d.rb);
  let ang = Math.atan2(-(B[1] - A[1]), B[0] - A[0]); ang = dimUpAng(ang);
  ctx.restore(); dimLabel((sx(A[0]) + sx(B[0])) / 2, (sy(A[1]) + sy(B[1])) / 2, ang, dimValTxt(d), col, mono);
}
function dimPreview(p) { const t = S.ui.dimT || 'al';
  if (t === 'ang' && dimLn && dimLn.c) { const d = { t, c: dimLn.c, a: dimLn.p, b: dimLn.p2, off: 0 }; dimSetPos(d, p); return d; }
  if (t === 'rad' || t === 'dia') { if (!dimArc) return null; const d = { t, c: dimArc.c, r: dimArc.r, dp: [0, 0] }; dimSetPos(d, p); return d; }
  if (t === 'ang') { if (dimSt.length < 3) return null; const d = { t, c: dimSt[0], a: dimSt[1], b: dimSt[2], off: 0 }; dimSetPos(d, p); return d; }
  if (dimSt.length < 2) return null; const d = { t, a: dimSt[0], b: dimSt[1], off: 0 }; dimSetPos(d, p); return d; }
const DIM_HINT = { al: 'Clic : 1er point · clic : 2e point · clic : position de la cote', h: 'Clic : 1er point · clic : 2e point · clic : position de la cote (écart en X)', v: 'Clic : 1er point · clic : 2e point · clic : position de la cote (écart en Y)', ang: 'Clic sur un trait · clic sur l’autre trait · clic : position de l’arc (ou : sommet, un point de chaque côté, position)', rad: 'Clic sur un arc ou un cercle · clic : position de la cote', dia: 'Clic sur un arc ou un cercle · clic : position de la cote' };
// clic de l'outil Cote
function dimLineAt(p) { const m = snapMark; if (m && m.k !== 'on' && m.k !== 'mid' && m.k !== 'free') return null; const h = segAt(p, 10); if (!h) return null; const g = segOf(h.s, h.g); if (!g.line) return null; return { sid: h.s.id, g: h.g }; }
function dimPlacing() { const t = S.ui.dimT || 'al'; return !!(dimArc || (t === 'ang' ? (dimLn && dimLn.c) || dimSt.length >= 3 : t !== 'rad' && t !== 'dia' && dimSt.length >= 2)); } // dernier clic : position de la cote, sans accroche
function dimClick(p) { const t = S.ui.dimT || 'al', q = dimPlacing() ? (snapMark = null, p.slice()) : snap(p, null, { dim: true });
  if (t === 'ang' && dimLn && dimLn.c) { const d = { id: uid(), t: 'ang', c: dimLn.c, a: dimLn.p, b: dimLn.p2, off: 0 }; dimSetPos(d, q); d.rc = { k: 'x', l1: dimLn.r, l2: dimLn.r2 }; if (dimLn.rp) d.ra = dimLn.rp; if (dimLn.rp2) d.rb = dimLn.rp2; S.dims.push(d); dimLn = null; S.dimsOff = false; refreshToggles(); commit(false); draw(); return; }
  if (t === 'ang' && !dimSt.length) { // 1.636 : angle par deux traits : clic sur un trait (pas sur un nœud), clic sur l'autre, puis la position
    const L = dimLineAt(p); if (dimLn) { if (!L || (L.sid === dimLn.r.sid && L.g === dimLn.r.g)) { if (!L) toast(tr('Cliquez sur le 2e trait (une ligne droite).')); return; } const c = lineX(dimLn.r, L); if (!c) { toast(tr('Ces deux traits sont parallèles : pas d’angle.')); return; } dimLn.r2 = L; dimLn.p2 = q; dimLn.rp2 = snapRefOf(snapMark); dimLn.c = c; draw(); return; }
    if (L) { dimLn = { r: L, p: q, rp: snapRefOf(snapMark) }; draw(); return; } }
  if (t === 'rad' || t === 'dia') { if (!dimArc) { const h = segAt(p), A = h && segArcOf(segOf(h.s, h.g)); if (!A) { toast(tr('Cliquez sur un arc ou un cercle.')); return; } dimArc = { c: [A.x, A.y], r: A.r, rs: { sid: h.s.id, g: h.g } }; draw(); return; }
    const d = dimPreview(p), nd = { id: uid(), t, c: d.c, r: d.r, dp: d.dp, rs: dimArc.rs }; S.dims.push(nd); S.dimsOff = false; refreshToggles(); dimArc = null; commit(false); draw(); return; }
  const need = t === 'ang' ? 3 : 2;
  if (dimSt.length < need) { if (dimSt.length && hyp(q, dimSt[dimSt.length - 1]) < 1e-6) return; if (!dimSt.length) dimRefs = []; dimRefs[dimSt.length] = snapRefOf(snapMark); dimSt.push(q); draw(); return; }
  const d = dimPreview(q), nd = { id: uid(), ...d }; if (t === 'ang') { if (dimRefs[0]) nd.rc = dimRefs[0]; if (dimRefs[1]) nd.ra = dimRefs[1]; if (dimRefs[2]) nd.rb = dimRefs[2]; } else { if (dimRefs[0]) nd.ra = dimRefs[0]; if (dimRefs[1]) nd.rb = dimRefs[1]; }
  S.dims.push(nd); S.dimsOff = false; refreshToggles(); dimSt = []; dimRefs = []; commit(false); draw(); }
function dimPreviewDraw(C) { const t = S.ui.dimT || 'al';
  if (dimLn) { ctx.save(); ctx.strokeStyle = C.acc; ctx.lineWidth = 3; ctx.globalAlpha = 0.6; for (const r of [dimLn.r, dimLn.r2]) { const L = r && lineOf(r); if (L) { ctx.beginPath(); ctx.moveTo(sx(L[0][0]), sy(L[0][1])); ctx.lineTo(sx(L[1][0]), sy(L[1][1])); ctx.stroke(); } } ctx.restore(); if (!dimLn.c && hover) { const L = dimLineAt(hover); if (L) { const S2 = lineOf(L); ctx.save(); ctx.strokeStyle = C.acc; ctx.globalAlpha = 0.35; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx(S2[0][0]), sy(S2[0][1])); ctx.lineTo(sx(S2[1][0]), sy(S2[1][1])); ctx.stroke(); ctx.restore(); } } }
  if (dimArc) { ctx.strokeStyle = C.acc; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(sx(dimArc.c[0]), sy(dimArc.c[1]), dimArc.r * S.view.s, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; ctx.lineWidth = 1; }
  if (!hover) return; const d = dimPreview(hover); if (d) { drawDim(d, C.acc, C.mono); return; }
  if (!dimSt.length) { if ((t === 'rad' || t === 'dia') && !dimArc) { const h = segAt(hover), A = h && segArcOf(segOf(h.s, h.g)); if (A) { ctx.strokeStyle = C.acc; ctx.globalAlpha = 0.5; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(sx(A.x), sy(A.y), A.r * S.view.s, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; ctx.lineWidth = 1; } } return; }
  ctx.strokeStyle = C.acc; ctx.setLineDash([4, 3]); ctx.beginPath(); if (t === 'ang') { ctx.moveTo(sx(dimSt[0][0]), sy(dimSt[0][1])); for (const P of dimSt.slice(1)) { ctx.lineTo(sx(P[0]), sy(P[1])); ctx.moveTo(sx(dimSt[0][0]), sy(dimSt[0][1])); } ctx.lineTo(sx(hover[0]), sy(hover[1])); } else { ctx.moveTo(sx(dimSt[0][0]), sy(dimSt[0][1])); ctx.lineTo(sx(hover[0]), sy(hover[1])); } ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = C.acc; for (const P of dimSt) { ctx.beginPath(); ctx.arc(sx(P[0]), sy(P[1]), 3, 0, 7); ctx.fill(); } }
function dimUi() { const b = $('#dimTB'); if (!b) return; const t = S.ui.dimT || 'al'; b.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === t)); hintSet('tbHint', DIM_HINT[t], HINTS.dim[1]); }

/* 1.631 : outil Mesurer : survol d'un vecteur = son segment et le vecteur entier ; clic = le garder ; glisser = mesure entre deux points */
let measHov = null, measPick = null;
function measSeg(r) { const s = r && shapeById(r.sid); if (!s || r.g >= nseg(s)) return null; return { s, g: r.g, seg: segOf(s, r.g) }; }
function segLen(g) { if (g.line) return hyp(g.p0, g.p3); const A = segArcOf(g); if (A) return Math.abs(A.sw) * A.r; let L = 0, q = g.p0; for (let k = 1; k <= 64; k++) { const r = bez(g, k / 64); L += hyp(q, r); q = r; } return L; }
function shapeLen(s) { const P = s.pts; let L = 0; for (let i = 1; i < P.length; i++) L += hyp(P[i - 1], P[i]); if (s.closed && P.length > 2) L += hyp(P[P.length - 1], P[0]); return L; }
function measDraw(C) {
  const m = S.measure; if (m && hyp(m.a, m.b) > 1e-9) { ctx.save(); ctx.strokeStyle = C.muted; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(sx(m.a[0]), sy(m.a[1])); ctx.lineTo(sx(m.b[0]), sy(m.a[1])); ctx.lineTo(sx(m.b[0]), sy(m.b[1])); ctx.stroke();
    ctx.strokeStyle = C.danger; ctx.setLineDash([5, 3]); pathOf([m.a, m.b], false); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = C.danger; for (const p of [m.a, m.b]) { ctx.beginPath(); ctx.arc(sx(p[0]), sy(p[1]), 3, 0, 7); ctx.fill(); }
    const dx = m.b[0] - m.a[0], dy = m.b[1] - m.a[1]; let ang = Math.atan2(-dy, dx); ang = dimUpAng(ang); ctx.restore();
    dimLabel((sx(m.a[0]) + sx(m.b[0])) / 2, (sy(m.a[1]) + sy(m.b[1])) / 2, ang, dimLenTxt(Math.hypot(dx, dy)) + ' · ' + fr(Math.atan2(dy, dx) * 180 / Math.PI) + '°', C.danger, C.mono); }
  const r = S.ui.tool === 'measure' ? measSeg(measHov) || measSeg(measPick) : null; if (!r) return; const { s, seg } = r, pin = !measHov || (measPick && measHov.sid === measPick.sid && measHov.g === measPick.g);
  ctx.save(); ctx.strokeStyle = C.acc; ctx.globalAlpha = 0.45; ctx.lineWidth = 2; pathOf(s.pts, s.closed); ctx.stroke(); ctx.globalAlpha = 1; ctx.lineWidth = pin ? 4 : 3;
  const sp = []; for (let i = 0; i < s.pts.length; i++) if (Math.floor(s.map[i] + 1e-9) === r.g) sp.push(s.pts[i]); sp.push(seg.p3); pathOf(sp, false); ctx.stroke();
  const A = segArcOf(seg); if (A) { ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(sx(A.x), sy(A.y)); ctx.lineTo(sx(seg.p0[0]), sy(seg.p0[1])); ctx.stroke(); ctx.setLineDash([]); const k = 5; ctx.beginPath(); ctx.moveTo(sx(A.x) - k, sy(A.y)); ctx.lineTo(sx(A.x) + k, sy(A.y)); ctx.moveTo(sx(A.x), sy(A.y) - k); ctx.lineTo(sx(A.x), sy(A.y) + k); ctx.stroke(); }
  ctx.fillStyle = '#2fa84f'; ctx.beginPath(); ctx.arc(sx(seg.p0[0]), sy(seg.p0[1]), 4.5, 0, 7); ctx.fill(); ctx.fillStyle = C.danger; ctx.beginPath(); ctx.arc(sx(seg.p3[0]), sy(seg.p3[1]), 4.5, 0, 7); ctx.fill(); ctx.restore(); }

// édition des nœuds
function visibleHandles(s) {
  const n = s.nodes.length, ni = S.ne.ni, all = n <= 80, out = [];
  s.nodes.forEach((nd, i) => {
    const near = neSel().some(k => i === k || i === (k + 1) % n || i === (k - 1 + n) % n);
    if (!all && !near) return;
    const prev = s.nodes[(i - 1 + n) % n], inArc = (s.closed || i > 0) && isArcB(prev.b), outArc = isArcB(nd.b) && (s.closed || i < n - 1);
    if (nd.i && !inArc) out.push({ i, w: 'i', p: [nd.x + nd.i[0], nd.y + nd.i[1]] });
    if (nd.o && !outArc) out.push({ i, w: 'o', p: [nd.x + nd.o[0], nd.y + nd.o[1]] });
    if (outArc) { const g = segOf(s, i); if (g.arc) out.push({ i, w: 'arc', p: bez(g, 0.5) }); } // vrai arc : un point de contrôle au milieu, pas de poignées
  });
  return out;
}
function drawNodeEdit(C) {
  const s = shapeById(S.ne.sid); if (!s) { S.ne = null; return; }
  { /* 1.643 : départ (vert, avec la flèche du sens) et fin (rouge, vecteur ouvert) */ const n0 = s.nodes[0], P = s.pts; if (n0 && P && P.length > 1) { ctx.save(); const X = sx(n0.x), Y = sy(n0.y); /* 1.698 : direction vers le point situé à 14 px le long du tracé (interpolé dans son segment). Avant : le point suivant le segment qui dépassait 14 px, donc la fin du 2e segment quand le 1er est droit (issue 117) */ const w14 = 14 / S.view.s; let k = 1, d = 0; while (k < P.length - 1 && d + hyp(P[k], P[k - 1]) < w14) { d += hyp(P[k], P[k - 1]); k++; } const sl = hyp(P[k], P[k - 1]) || 1, tq = Math.min(1, Math.max(0, (w14 - d) / sl)), q = [P[k - 1][0] + (P[k][0] - P[k - 1][0]) * tq, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * tq], an = Math.atan2(sy(q[1]) - Y, sx(q[0]) - X);
    ctx.strokeStyle = ctx.fillStyle = '#2fa84f'; ctx.lineWidth = 1.8; const B = [X + 20 * Math.cos(an), Y + 20 * Math.sin(an)]; ctx.beginPath(); ctx.moveTo(X + 7 * Math.cos(an), Y + 7 * Math.sin(an)); ctx.lineTo(B[0], B[1]); ctx.stroke(); ctx.beginPath(); ctx.moveTo(B[0] + 3 * Math.cos(an), B[1] + 3 * Math.sin(an)); ctx.lineTo(B[0] - 7 * Math.cos(an - 0.5), B[1] - 7 * Math.sin(an - 0.5)); ctx.lineTo(B[0] - 7 * Math.cos(an + 0.5), B[1] - 7 * Math.sin(an + 0.5)); ctx.closePath(); ctx.fill();
    ctx.restore(); } }
  if (S.ne.seg !== null) { const k = S.ne.seg, pts = s.pts.filter((_, j) => s.map[j] >= k - 1e-9 && s.map[j] <= k + 1 + 1e-9); const g = segOf(s, k); pts.push(g.p3); ctx.strokeStyle = C.danger; ctx.lineWidth = 3; pathOf(pts, false); ctx.stroke(); }
  ctx.lineWidth = 1; ctx.strokeStyle = C.drawMuted;
  for (const h of visibleHandles(s)) { if (h.w === 'arc') { const X = sx(h.p[0]), Y = sy(h.p[1]); ctx.save(); ctx.fillStyle = S.ne.seg === h.i ? C.acc : C.white; ctx.strokeStyle = C.acc; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X, Y - 5.5); ctx.lineTo(X + 5.5, Y); ctx.lineTo(X, Y + 5.5); ctx.lineTo(X - 5.5, Y); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); continue; } // point de contrôle d'un arc : losange
    const nd = s.nodes[h.i], on = S.ne.h && S.ne.h.i === h.i && S.ne.h.w === h.w; ctx.beginPath(); ctx.moveTo(sx(nd.x), sy(nd.y)); ctx.lineTo(sx(h.p[0]), sy(h.p[1])); ctx.stroke(); ctx.beginPath(); ctx.arc(sx(h.p[0]), sy(h.p[1]), on ? 5 : 3.5, 0, 7); ctx.fillStyle = on ? C.hi : C.white; ctx.fill(); ctx.stroke(); }
  const neS = new Set(neSel());
  s.nodes.forEach((nd, i) => { const X = sx(nd.x), Y = sy(nd.y), selN = neS.has(i), st0 = i === 0 || (!s.closed && i === s.nodes.length - 1); ctx.fillStyle = selN ? C.acc : st0 ? (i === 0 ? '#2fa84f' : C.danger) : C.white; ctx.strokeStyle = st0 && !selN ? (i === 0 ? '#2fa84f' : C.danger) : C.acc; /* 1.717 (issue 118) : le départ est le nœud lui-même en vert (la fin d'un vecteur ouvert en rouge), plus de grand cercle */ ctx.lineWidth = 1.5; ctx.beginPath(); if (nd.sm) { ctx.arc(X, Y, 4.5, 0, 7); if (nd.sym) { ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.fillStyle = selN ? C.white : C.acc; ctx.arc(X, Y, 1.8, 0, 7); } } else if (nd.i || nd.o) { ctx.moveTo(X, Y - 5.5); ctx.lineTo(X + 5.5, Y); ctx.lineTo(X, Y + 5.5); ctx.lineTo(X - 5.5, Y); ctx.closePath(); } else ctx.rect(X - 4, Y - 4, 8, 8); ctx.fill(); ctx.stroke(); });
}

// ===== réglages chiffrés des outils de dessin (comme dans Aspire) =====
const CF_T = ['circle', 'ellipse', 'rect', 'polygon', 'slot', 'arc'];
const CF_DEF = { circle: { x: 0, y: 0, dm: 'r', v: 25 }, ellipse: { anc: 'mc', x: 0, y: 0, w: 60, h: 40 }, rect: { anc: 'bl', x: 0, y: 0, w: 80, h: 50 }, polygon: { x: 0, y: 0, r: 30, rot: 90 }, slot: { x: 0, y: 0, w: 60, h: 20, rot: 0 }, arc: { x0: -30, y0: 0, x1: 30, y1: 0, r: 30, h: 30 } };
let cfLast = null, cfT = 0;
// chaque forme tracée avec ces outils garde ses réglages (s.cf) pour pouvoir les modifier plus tard
const CF_UI = { circle: [], ellipse: [], rect: ['rectCorner', 'rectR'], polygon: ['polyN', 'polyStar', 'polyInner'], slot: ['slotMode'], arc: ['arcMode'] };
function cfStore(sh, t) { if (!sh) return; sh.cf = { t, P: JSON.parse(JSON.stringify(cfP(t))), u: Object.fromEntries(CF_UI[t].map(k => [k, S.ui[k]])) }; }
const cfLinked = t => !!(cfLast && cfLast.t === t && S.sel.size === 1 && S.sel.has(cfLast.id) && shapeById(cfLast.id));
function cfGen(t, P, u) { const keep = Object.fromEntries(CF_UI[t].map(k => [k, S.ui[k]])); Object.assign(S.ui, u || {}); try { return cfNodes(t, P); } finally { Object.assign(S.ui, keep); } }
function cfSame(a, b) { if (!a || a.length !== b.length) return false; let m = 0; for (const n of b) m = Math.max(m, Math.abs(n.x), Math.abs(n.y)); const tol = 0.01 + m * 1e-5; return a.every((n, i) => Math.abs(n.x - b[i].x) < tol && Math.abs(n.y - b[i].y) < tol); }
// réglages valables pour la forme telle qu'elle est maintenant (déplacée ou redimensionnée depuis : on les recalcule)
function cfFor(sh) {
  const c = sh && sh.cf; if (!c || !CF_T.includes(c.t)) return null; const t = c.t, cands = [c.P];
  const g = cfGen(t, c.P, c.u); if (g && g.nodes.length === sh.nodes.length) { const dx = sh.nodes[0].x - g.nodes[0].x, dy = sh.nodes[0].y - g.nodes[0].y, P = { ...c.P }; for (const k of ['x', 'x0', 'x1']) if (k in P) P[k] = +(+P[k] + dx).toFixed(3); for (const k of ['y', 'y0', 'y1']) if (k in P) P[k] = +(+P[k] + dy).toFixed(3); cands.push(P); }
  if (t === 'rect' || t === 'ellipse' || t === 'circle') { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const n of sh.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); } const b = { x0, y0, x1, y1 }, P = { ...c.P };
    if (t === 'circle') { const o = cfOut([(x0 + x1) / 2, (y0 + y1) / 2]), r = (x1 - x0) / 2; P.x = o[0]; P.y = o[1]; P.v = +(P.dm === 'd' ? 2 * r : r).toFixed(3); }
    else { const o = cfOut(anchorPt(b, P.anc || 'bl')); P.x = o[0]; P.y = o[1]; P.w = +(x1 - x0).toFixed(3); P.h = +(y1 - y0).toFixed(3); }
    cands.push(P); }
  for (const P of cands) { const r = cfGen(t, P, c.u); if (r && cfSame(r.nodes, sh.nodes)) return { t, P, u: c.u }; }
  return null;
}
function cfEdit() { const ss = selShapes(); const c = ss.length === 1 ? cfFor(ss[0]) : null; if (!c) return toast(tr('Ce vecteur a été modifié autrement (nœuds, rotation…) : ses cotes d’origine ne s’appliquent plus.'));
  const id = ss[0].id; S.ui.cf = S.ui.cf || {}; S.ui.cf[c.t] = { ...c.P }; Object.assign(S.ui, c.u); setTool(c.t); S.sel.clear(); S.sel.add(id); cfLast = { t: c.t, id }; cfFill(c.t); renderSel(); }
function cfOk() { const t = S.ui.tool; clearTimeout(cfT); if (cfLinked(t)) commit(); cfLast = null; S.sel.clear(); renderSel(); cfBtns(t); draw(); }
function cfBtns(t) { const f = document.querySelector('.cfform[data-cft="' + t + '"]'); if (!f) return; const on = cfLinked(t); f.querySelector('[data-act="cfCreate"]').hidden = on; f.querySelector('[data-act="cfOk"]').hidden = !on; f.classList.toggle('linked', on);
  f.querySelector('.cfhint').textContent = tr(on ? 'Les valeurs modifient le vecteur sélectionné. « Valider » le termine : tracez ensuite le suivant.' : 'Tracez à la souris, ou saisissez les valeurs puis « Créer ».'); }
function cfP(t) { S.ui.cf = S.ui.cf || {}; return S.ui.cf[t] = { ...CF_DEF[t], ...(S.ui.cf[t] || {}) }; }
function cfRectNodes(x0, y0, x1, y1) { const k = S.ui.rectCorner, r = +S.ui.rectR || 0; if (k === 'inner' && r > 0) return rectInnerNodes(x0, y0, x1, y1, r); const s = refresh({ nodes: rectNodes(x0, y0, x1, y1), closed: true }); if (k && k !== 'none' && r > 0) cornerAllNodes(s, k, r); return s.nodes; }
const CF_FX = { l: 0, c: 0.5, r: 1 }, CF_FY = { b: 0, m: 0.5, t: 1 };
function cfBox(P) { const fx = CF_FX[P.anc[1]], fy = CF_FY[P.anc[0]], w = Math.max(0.01, +P.w || 0), h = Math.max(0.01, +P.h || 0), q = inXY(+P.x || 0, +P.y || 0); return { x0: q[0] - fx * w, y0: q[1] - fy * h, w, h }; }
function arcFromChord(S0, E, h) { const d = [E[0] - S0[0], E[1] - S0[1]], c = Math.hypot(d[0], d[1]); if (c < 1e-9 || Math.abs(h) < 1e-9) return [NODE(S0[0], S0[1]), NODE(E[0], E[1])]; const nl = [-d[1] / c, d[0] / c], M = [(S0[0] + E[0]) / 2 + nl[0] * h, (S0[1] + E[1]) / 2 + nl[1] * h]; return arc3Nodes(S0, E, M); }
function cfNodes(t, P) {
  if (t === 'circle') { const r = P.dm === 'd' ? (+P.v || 0) / 2 : +P.v || 0; if (!(r > 0)) return null; return { nodes: ellipseNodes(inXY(+P.x || 0, +P.y || 0), r, r), closed: true }; }
  if (t === 'ellipse') { const b = cfBox(P); return { nodes: ellipseNodes([b.x0 + b.w / 2, b.y0 + b.h / 2], b.w / 2, b.h / 2), closed: true }; }
  if (t === 'rect') { const b = cfBox(P); return { nodes: cfRectNodes(b.x0, b.y0, b.x0 + b.w, b.y0 + b.h), closed: true }; }
  if (t === 'polygon') { const r = +P.r || 0; if (!(r > 0)) return null; const c = inXY(+P.x || 0, +P.y || 0), n = Math.max(3, Math.min(100, Math.round(+S.ui.polyN) || 6)), rot = (+P.rot || 0) * Math.PI / 180; return { nodes: S.ui.polyStar ? starNodes(c, r, r * Math.max(0.05, Math.min(0.95, (+S.ui.polyInner || 50) / 100)), n, rot) : polyNodes(c, r, n, rot), closed: true }; }
  if (t === 'slot') { const w = +P.w || 0, h = +P.h || 0; if (!(w > 0 && h > 0)) return null; return { nodes: slotNodes(inXY(+P.x || 0, +P.y || 0), w, h, (+P.rot || 0) * Math.PI / 180), closed: true }; }
  if (t === 'arc') return { nodes: arcFromChord(inXY(+P.x0 || 0, +P.y0 || 0), inXY(+P.x1 || 0, +P.y1 || 0), +P.h || 0), closed: false };
  return null;
}
function arcByMode(a, b, c) { // 3 points (départ, arrivée, bombé) ou centre, départ, arrivée
  if (S.ui.arcMode !== 'center') { if (c && typeof ctrlHeld !== 'undefined' && ctrlHeld && hyp(a, b) > 1e-9) { /* 1.645 (issue 92) : Ctrl : ouverture de l'arc par pas de 15° (Ctrl+Maj : 5°) */ const bb = bOf3(a, c, b); if (bb != null) { const stp = (shiftHeld ? 5 : 15) * Math.PI / 180; let sw = 4 * Math.atan(bb); sw = Math.sign(sw || 1) * Math.min(2 * Math.PI - stp, Math.max(stp, Math.round(Math.abs(sw) / stp) * stp)); const A = arcOfB(a, b, Math.tan(sw / 4)); if (A) { c = arcPt(A, 0.5); arcByMode.deg = Math.round(Math.abs(sw) * 180 / Math.PI); } } } else arcByMode.deg = null;
    return { nodes: arc3Nodes(a, b, c), S: a, E: b, M: c }; }
  const r = hyp(a, b), a0 = Math.atan2(b[1] - a[1], b[0] - a[0]), a1 = Math.atan2(c[1] - a[1], c[0] - a[0]), tw = 2 * Math.PI;
  // sens de l'arc : celui dans lequel la souris tourne autour du centre depuis le point de départ (angle cumulé)
  const T = arcByMode.T, key = a[0] + ',' + a[1] + ',' + b[0] + ',' + b[1]; if (!T || T.key !== key) arcByMode.T = { key, last: a0, tot: 0 };
  const K = arcByMode.T; let dl = a1 - K.last; dl -= tw * Math.round(dl / tw); K.tot = Math.max(-tw, Math.min(tw, K.tot + dl)); K.last = a1;
  let sw = K.tot; if (Math.abs(sw) < 1e-6) sw = 1e-6; if (Math.abs(sw) > tw - 1e-6) sw = Math.sign(sw) * (tw - 1e-6);
  const E = [a[0] + r * Math.cos(a1), a[1] + r * Math.sin(a1)], am = a0 + sw / 2; return { nodes: r > 1e-9 ? arcNodes(a, r, a0, sw) : [NODE(b[0], b[1])], S: b, E, M: [a[0] + r * Math.cos(am), a[1] + r * Math.sin(am)] };
}
// hauteur (flèche) signée de l'arc S→E passant par M, et rayon
function arcHR(S0, E, M) { const d = [E[0] - S0[0], E[1] - S0[1]], c = Math.hypot(d[0], d[1]); if (c < 1e-9) return { h: 0, r: 0 }; const k = circle3(S0, E, M); if (!k) return { h: 0, r: 0 }; const nl = [-d[1] / c, d[0] / c], side = Math.sign((M[0] - S0[0]) * nl[0] + (M[1] - S0[1]) * nl[1]) || 1, mid = [(S0[0] + E[0]) / 2, (S0[1] + E[1]) / 2], cs = (k.C[0] - mid[0]) * nl[0] + (k.C[1] - mid[1]) * nl[1];
  const h = Math.abs(k.r + cs * side); return { h: side * h, r: k.r }; }
function cfOut(q) { const o = outXY(q[0], q[1]); return [+o[0].toFixed(3), +o[1].toFixed(3)]; }
function cfFromDrag(D, s) {
  const t = D.mode; if (!CF_T.includes(t)) return; const P = cfP(t);
  if (t === 'rect' || t === 'ellipse') { const b = bbox([s]), q = anchorPt(b, P.anc), o = cfOut(q); P.x = o[0]; P.y = o[1]; P.w = +b.w.toFixed(3); P.h = +b.h.toFixed(3); }
  if (t === 'circle') { const o = cfOut(D.p0), r = hyp(D.p0, D.p1); P.x = o[0]; P.y = o[1]; P.v = +(P.dm === 'd' ? 2 * r : r).toFixed(3); }
  if (t === 'slot') { const g = slotFromDrag(D); if (g) { const o = cfOut(g.c); P.x = o[0]; P.y = o[1]; P.w = +g.w.toFixed(3); P.h = +g.h.toFixed(3); P.rot = +g.rot.toFixed(2); } }
  if (t === 'polygon') { const o = cfOut(D.p0); P.x = o[0]; P.y = o[1]; P.r = +hyp(D.p0, D.p1).toFixed(3); P.rot = +(Math.atan2(D.p1[1] - D.p0[1], D.p1[0] - D.p0[0]) * 180 / Math.PI).toFixed(2); }
  cfLast = { t, id: s.id }; cfStore(s, t); cfFill(t);
}
function cfFromArc(A, s) { const P = cfP('arc'), a = cfOut(A.S), b = cfOut(A.E), k = arcHR(A.S, A.E, A.M); P.x0 = a[0]; P.y0 = a[1]; P.x1 = b[0]; P.y1 = b[1]; P.h = +k.h.toFixed(3); P.r = +k.r.toFixed(3); cfLast = { t: 'arc', id: s.id }; { const g = cfNodes('arc', P); if (g && g.nodes.length > 1) { s.nodes = g.nodes.map(cloneNode); refresh(s); } } cfStore(s, 'arc'); cfFill('arc'); }
function cfHTML(t, extra) {
  const L = (lbl, k, more = '') => '<label>' + lbl + '<input data-u="len" type="number" data-cf="' + k + '" step="0.1"' + more + '></label>';
  const anc = '<div class="ogrid sm cfanc" role="group" aria-label="Point de référence">' + ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'].map(a => '<button type="button" data-cfa="' + a + '"></button>').join('') + '</div>';
  let h = '';
  if (t === 'circle') h = '<div class="cfh">Point central</div><div class="g2">' + L('X', 'x') + L('Y', 'y') + '</div><div class="seg cfseg" data-cfseg="dm"><button type="button" value="r">Rayon</button><button type="button" value="d">Diamètre</button></div><div class="g2">' + L('<span><span id="cfRL">Rayon</span> (mm)</span>', 'v', ' min="0"') + '</div>';
  if (t === 'ellipse' || t === 'rect') h = '<div class="cfh">Point</div><div class="orow">' + anc + '<div class="g2">' + L('X', 'x') + L('Y', 'y') + '</div></div><div class="cfh">Taille</div><div class="g2">' + L('Largeur (X)', 'w', ' min="0.01"') + L('Hauteur (Y)', 'h', ' min="0.01"') + '</div>' + (t === 'rect' ? '<div class="cfh">Type de coin</div>' + extra : '');
  if (t === 'polygon') h = extra + '<div class="cfh">Centre</div><div class="g2">' + L('X', 'x') + L('Y', 'y') + L('Rayon (mm)', 'r', ' min="0"') + '<label>Angle (°)<input type="number" data-cf="rot" step="1"></label></div>';
  if (t === 'slot') h = '<label class="cfsel">Tracer par<select data-k="slotMode"><option value="cc">Centre à centre</option><option value="center">Point central</option><option value="ends">Bout à bout</option><option value="corners">Coins (rectangle)</option></select></label><div class="cfh">Centre</div><div class="g2">' + L('X', 'x') + L('Y', 'y') + '</div><div class="cfh">Taille</div><div class="g2">' + L('Largeur (mm)', 'w', ' min="0.01" title="Longueur hors tout, d’un bout à l’autre"') + L('Hauteur (mm)', 'h', ' min="0.01" title="Largeur de la rainure (diamètre des arrondis)"') + '<label>Angle (°)<input type="number" data-cf="rot" step="1"></label></div>';
  if (t === 'arc') h = '<div class="seg cfseg" data-cfseg="arcMode"><button type="button" value="3p">À travers 3 points</button><button type="button" value="center">Centre, départ, arrivée</button></div><div class="cfh">Point de départ</div><div class="g2">' + L('X', 'x0') + L('Y', 'y0') + '</div><div class="cfh">Point d’arrivée</div><div class="g2">' + L('X', 'x1') + L('Y', 'y1') + '</div><div class="g2">' + L('Rayon (mm)', 'r', ' min="0"') + L('Hauteur (mm)', 'h') + '</div>';
  return '<div class="cfform" data-cft="' + t + '">' + h + '<div class="row cfrow"><button type="button" class="primary" data-act="cfCreate">Créer</button><button type="button" class="primary" data-act="cfOk" hidden>Valider</button></div><p class="hint cfhint"></p></div>';
}
function cfFill(t) {
  const f = document.querySelector('.cfform[data-cft="' + t + '"]'); if (!f) return; const P = cfP(t);
  f.querySelectorAll('[data-cf]').forEach(el => { if (document.activeElement !== el) el.value = P[el.dataset.cf] ?? ''; });
  f.querySelectorAll('[data-cfa]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cfa === P.anc));
  const dm = f.querySelector('[data-cfseg="dm"]'); if (dm) { dm.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.value === (P.dm || 'r'))); const rl = $('#cfRL'); if (rl) rl.textContent = tr(P.dm === 'd' ? 'Diamètre' : 'Rayon'); }
  const am = f.querySelector('[data-cfseg="arcMode"]'); if (am) am.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.value === (S.ui.arcMode === 'center' ? 'center' : '3p')));
  cfBtns(t);
}
function cfLive(t, final) {
  const sh = cfLast && cfLast.t === t && S.sel.size === 1 && S.sel.has(cfLast.id) ? shapeById(cfLast.id) : null; if (!sh) return; const r = cfNodes(t, cfP(t)); if (!r || r.nodes.length < 2) return;
  sh.nodes = r.nodes.map(cloneNode); refresh(sh); cfStore(sh, t); if (typeof snapVer !== 'undefined') snapVer++; renderSel(); draw();
  clearTimeout(cfT); if (final) commit(); else cfT = setTimeout(() => commit(), 700);
}
function cfCreate() { const t = S.ui.tool; if (!CF_T.includes(t)) return; const r = cfNodes(t, cfP(t)); if (!r || r.nodes.length < 2) return toast(tr('Valeurs incomplètes : indiquez une taille.')); const s = mkShape(r.nodes.map(cloneNode), r.closed); if (!s) return; cfStore(s, t); S.sel.clear(); S.sel.add(s.id); cfLast = { t, id: s.id }; renderSel(); commit(); draw(); toast(tr('Forme créée.')); }
function cfBind(t) {
  const f = document.querySelector('.cfform[data-cft="' + t + '"]'); if (!f) return; uAttrs(f); cfFill(t);
  f.addEventListener('input', e => { const k = e.target.dataset.cf; if (!k) return; const P = cfP(t), v = parseFloat(String(e.target.value).replace(',', '.')); if (!isFinite(v)) return; P[k] = v;
    if (t === 'arc') { const c = Math.hypot((P.x1 - P.x0), (P.y1 - P.y0)); if (k === 'h') { P.r = Math.abs(P.h) > 1e-9 ? +((c * c / 4 + P.h * P.h) / (2 * Math.abs(P.h))).toFixed(3) : 0; } else if (k === 'r') { const r = Math.max(P.r, c / 2), big = Math.abs(P.h) > c / 2, sg = Math.sign(P.h) || 1; P.h = +(sg * (r + (big ? 1 : -1) * Math.sqrt(Math.max(0, r * r - c * c / 4)))).toFixed(3); } else { P.r = Math.abs(P.h) > 1e-9 ? +((c * c / 4 + P.h * P.h) / (2 * Math.abs(P.h))).toFixed(3) : 0; } cfFill(t); }
    cfLive(t); });
  f.addEventListener('change', e => { if (e.target.dataset.cf) cfLive(t, true); else if (e.target.dataset.k) setTimeout(() => cfLive(t, true), 0); });
  f.addEventListener('input', e => { if (e.target.dataset.k) setTimeout(() => cfLive(t), 0); });
  f.addEventListener('click', e => {
    const a = e.target.closest('[data-cfa]'); if (a) { const P = cfP(t), old = cfBox(P); P.anc = a.dataset.cfa; const q = anchorPt({ x0: old.x0, y0: old.y0, x1: old.x0 + old.w, y1: old.y0 + old.h }, P.anc), o = cfOut(q); P.x = o[0]; P.y = o[1]; cfFill(t); return; }
    const sb = e.target.closest('.cfseg button'); if (sb) { const g = sb.parentElement.dataset.cfseg, P = cfP(t); if (g === 'dm' && P.dm !== sb.value) { P.v = +(sb.value === 'd' ? (+P.v || 0) * 2 : (+P.v || 0) / 2).toFixed(3); P.dm = sb.value; } if (g === 'arcMode') { S.ui.arcMode = sb.value; arcSt = []; } cfFill(t); return; }
  });
}
// ===== miroir =====
function mirrorSel(a) {
  let ss = selShapes(); if (!ss.length) return toast('Sélectionnez un vecteur.');
  let f = null;
  if (a === 'mirLine') { const isLine = x => !x.closed && x.nodes.length === 2 && !x.nodes[0].o && !x.nodes[1].i; const ax = ss.filter(isLine); if (ax.length !== 1 || ss.length < 2) return toast(tr('Sélectionnez les vecteurs à retourner et une seule ligne droite (2 points) qui sert d’axe.')); const L = ax[0], A = [L.nodes[0].x, L.nodes[0].y], B = [L.nodes[1].x, L.nodes[1].y], u = nrm([B[0] - A[0], B[1] - A[1]]); ss = ss.filter(x => x !== L); f = q => { const d = [q[0] - A[0], q[1] - A[1]], k = d[0] * u[0] + d[1] * u[1], P = [A[0] + u[0] * k, A[1] + u[1] * k]; return [2 * P[0] - q[0], 2 * P[1] - q[1]]; }; }
  else { const b = bbox(ss), st = S.stock, cx = S.ui.mirStock ? st.w / 2 : b.x0 + b.w / 2, cy = S.ui.mirStock ? st.h / 2 : b.y0 + b.h / 2;
    f = { mirH: q => [2 * cx - q[0], q[1]], mirV: q => [q[0], 2 * cy - q[1]], mirL: q => [2 * b.x0 - q[0], q[1]], mirR: q => [2 * (b.x0 + b.w) - q[0], q[1]], mirT: q => [q[0], 2 * (b.y0 + b.h) - q[1]], mirB: q => [q[0], 2 * b.y0 - q[1]] }[a]; }
  const out = [];
  if (S.ui.mirCopy) { const gm = new Map(); for (const o of ss) { const g = o.g ? (gm.get(o.g) || (gm.set(o.g, uid()), gm.get(o.g))) : undefined; const n = mkShape(o.nodes.map(cloneNode), o.closed, { layer: o.layer, ...(g ? { g } : {}) }); if (n) { transformShape(n, f); out.push(n); } } }
  else ss.forEach(o => { transformShape(o, f); if (o.rot) o.rot = normDeg(-o.rot); out.push(o); });
  S.sel = new Set(out.map(o => o.id)); commit(); renderSel(); draw(); toast(S.ui.mirCopy ? trf('{n} copie(s) en miroir créée(s).', { n: out.length }) : tr('Sélection retournée.'));
}


// ===== étendre les tracés : prolonger deux vecteurs ouverts jusqu'au croisement de leurs tangentes d'extrémité =====
let extSt = null;
function extEnd(s, p) { // extrémité la plus proche du clic, point et direction sortante
  const n = s.nodes.length, A = s.nodes[0], Z = s.nodes[n - 1], dA = Math.hypot(p[0] - A.x, p[1] - A.y), dZ = Math.hypot(p[0] - Z.x, p[1] - Z.y), last = dZ <= dA;
  const N = last ? Z : A, M = last ? s.nodes[n - 2] : s.nodes[1]; let d;
  // une poignée minuscule (petit glissement de la plume) ne doit pas fausser la direction : on l'ignore
  const seg = Math.hypot(N.x - M.x, N.y - M.y), big = h => h && Math.hypot(h[0], h[1]) > Math.max(0.3, seg * 0.08);
  const hN = last ? N.i : N.o, hM = last ? M.o : M.i;
  d = big(hN) ? [-hN[0], -hN[1]] : big(hM) ? [N.x - (M.x + hM[0]), N.y - (M.y + hM[1])] : [N.x - M.x, N.y - M.y];
  return { sid: s.id, last, P: [N.x, N.y], d: nrm(d) };
}
let extHov = null; // côté visé : extrémité, direction, croisements du prolongement avec les autres vecteurs
function extRay(sh, p) {
  const e = extEnd(sh, p), L = Math.max(S.stock.w, S.stock.h) * 3 + 1000, hits = [];
  for (const o of S.shapes) { if (o.id === sh.id || !shown(o) || !o.pts || o.pts.length < 2) continue; const A = o.pts, n = o.closed ? A.length : A.length - 1;
    for (let k = 0; k < n; k++) { const a = A[k], b = A[(k + 1) % A.length], v = [b[0] - a[0], b[1] - a[1]], den = e.d[0] * v[1] - e.d[1] * v[0]; if (Math.abs(den) < 1e-12) continue;
      const w = [a[0] - e.P[0], a[1] - e.P[1]], t = (w[0] * v[1] - w[1] * v[0]) / den, u = (w[0] * e.d[1] - w[1] * e.d[0]) / den; if (t > 1e-6 && t < L && u >= -1e-9 && u <= 1 + 1e-9) hits.push({ t, X: [e.P[0] + e.d[0] * t, e.P[1] + e.d[1] * t] }); } }
  hits.sort((x, y) => x.t - y.t); const H = hits.filter((h, i) => !i || h.t - hits[i - 1].t > 1e-6); return { ...e, hits: H, L };
}
function extHover(p) {
  if (!extSt) { const s = hitEdge(p, 8); hoverEdge = null; extHov = null; draw(); return; }
  const sh = shapeById(extSt.sid); if (!sh) { extSt = null; extHov = null; return; }
  const r = extRay(sh, p); let near = -1, bd = 12; r.hits.forEach((h, i) => { const d = Math.hypot(sx(h.X[0]) - sx(p[0]), sy(h.X[1]) - sy(p[1])); if (d < bd) { bd = d; near = i; } }); r.near = near; extHov = r; draw();
}
function extClick(p) {
  if (extSt && extHov && extHov.near >= 0) { const sh = shapeById(extSt.sid), X = extHov.hits[extHov.near].X; if (sh) { const n = sh.nodes.length; if (extHov.last) { const N = sh.nodes[n - 1], M = sh.nodes[n - 2]; if (!N.i && !M.o) { N.x = X[0]; N.y = X[1]; } else { N.o = null; sh.nodes.push(NODE(X[0], X[1])); } } else { const N = sh.nodes[0], M = sh.nodes[1]; if (!N.o && !M.i) { N.x = X[0]; N.y = X[1]; } else { N.i = null; sh.nodes.unshift(NODE(X[0], X[1])); } } refresh(sh); if (typeof snapVer !== 'undefined') snapVer++; renderSel(); commit(); toast(tr('Tracé prolongé jusqu’au croisement.')); } extHover(p); return; }
  const s = hitEdge(p, 8);
  if (s && !s.closed && s.nodes.length >= 2) { extSt = { sid: s.id }; S.sel = new Set([s.id]); renderSel(); extHover(p); toast(tr('Approchez la souris d’une extrémité : le prolongement s’affiche en pointillés. Cliquez son croisement avec un autre vecteur.')); return; }
  if (s && s.closed) { toast(tr('Ce vecteur est fermé : il n’a pas d’extrémité à prolonger.')); return; }
  if (extSt) { toast(extHov && extHov.hits.length ? tr('Cliquez sur un point de croisement (rond) du prolongement en pointillés.') : tr('Le prolongement de ce côté ne croise aucun vecteur.')); return; }
  toast(tr('Cliquez d’abord le trait ouvert à prolonger.'));
}
function drawExt() {
  if (S.ui.tool !== 'extend' || !extSt) return; const sh = shapeById(extSt.sid); if (!sh) return; const ac = vtok('--accent'), white = tok('--v-white');
  ctx.save(); ctx.strokeStyle = ac; ctx.lineWidth = 3; pathOf(sh.pts, sh.closed); ctx.stroke();
  const r = extHov; if (r) { const end = r.hits.length ? r.hits[r.hits.length - 1].t : 0, Lv = Math.max(end + 20, 80 / S.view.s), P = r.P;
    ctx.setLineDash([6, 5]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sx(P[0]), sy(P[1])); ctx.lineTo(sx(P[0] + r.d[0] * Lv), sy(P[1] + r.d[1] * Lv)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = ac; ctx.beginPath(); ctx.arc(sx(P[0]), sy(P[1]), 4, 0, 7); ctx.fill();
    r.hits.forEach((h, i) => { ctx.beginPath(); ctx.arc(sx(h.X[0]), sy(h.X[1]), i === r.near ? 7 : 4.5, 0, 7); ctx.fillStyle = i === r.near ? ac : white; ctx.strokeStyle = ac; ctx.lineWidth = 2; ctx.fill(); ctx.stroke(); });
    if (r.near >= 0) { const X = r.hits[r.near].X; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx(P[0]), sy(P[1])); ctx.lineTo(sx(X[0]), sy(X[1])); ctx.stroke(); } }
  ctx.restore();
}
// ===== petite barre près du pointeur quand on clique un relief (2D ou 3D) =====
let RELBAR = null;
function relBarShow(host, x, y) { const it = relCur(); RELBAR = it ? { host, x, y, id: it.id } : null; placeRelBar(); }
function placeRelBar() {
  { const b = $('#relbar'); if (b) b.hidden = true; return; }
  const bar = $('#relbar'); if (!bar) return;
  if (!RELBAR || S.relSel !== RELBAR.id || !$('#tpWin').hidden || (RELBAR.host === 'rv3' && !VIEWS.d3) || (RELBAR.host === 'cw' && !VIEWS.d2)) { bar.hidden = true; return; }
  const host = $('#' + RELBAR.host); if (bar.parentElement !== host) host.appendChild(bar);
  bar.hidden = false; const hw = host.clientWidth, hh = host.clientHeight, bw = bar.offsetWidth || 320, bh = bar.offsetHeight || 40;
  bar.style.left = Math.max(bw / 2 + 6, Math.min(hw - bw / 2 - 6, RELBAR.x)) + 'px'; bar.style.top = Math.max(6, Math.min(hh - bh - 6, RELBAR.y + 18)) + 'px';
}
function relDup() { const it = relCur(); if (!it) return; const g = relGrid[it.id]; if (!g) return toast(tr('Relief encore en chargement.')); const c = JSON.parse(JSON.stringify(it)); delete c.id; c.name = it.name + ' ' + tr('(copie)'); c.x = it.x + 10; c.y = it.y - 10; if (c.kind === 'image') c.linked = false; const oldMesh = relMesh[it.id]; relAdd(c, typeof structuredClone === 'function' ? structuredClone(g) : g); if (oldMesh) { relMesh[c.id] = oldMesh; idbPutImg('relm_' + c.id, oldMesh).catch(() => { }); if (relTwo(c)) relTwinRaster(c, true); } toast(tr('Relief dupliqué (décalé de 10 mm).')); }


// ===== menu du clic droit (2D et 3D) =====
const CMI = { lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>', copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="1.5"/><path d="M15 9V5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15H9"/></svg>', paste: '<svg viewBox="0 0 24 24"><path d="M9 4h6v3H9z"/><path d="M15 5.5h2.5A1.5 1.5 0 0 1 19 7v12.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5V7a1.5 1.5 0 0 1 1.5-1.5H9"/></svg>', cut: '<svg viewBox="0 0 24 24"><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M8.3 15.7 18 4M15.7 15.7 6 4"/></svg>', dup: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>', del: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>', mach: '<svg viewBox="0 0 24 24"><path d="M12 3v10M8 9l4 4 4-4M5 20h14"/></svg>', fit: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>', ctr: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/></svg>', eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>' };
Object.assign(CMI, { recalc: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>', top: '<svg viewBox="0 0 24 24"><path d="M5 4h14M7 13l5-5 5 5M12 8v12"/></svg>', bottom: '<svg viewBox="0 0 24 24"><path d="M5 20h14M7 11l5 5 5-5M12 16V4"/></svg>' });
function cmIco(k) { return CMI[k] || (DI[k] || BICO[k] || '').replace('<svg', '<svg class="bico"'); }
function cmClose() { document.querySelectorAll('.cmenu').forEach(m => m.remove()); }
function cmBuild(items, title) {
  const m = document.createElement('div'); m.className = 'cmenu'; m.setAttribute('role', 'menu');
  if (title) { const h = document.createElement('div'); h.className = 'cmh'; h.textContent = title; m.appendChild(h); }
  for (const it of items) {
    if (it === '-') { const hr = document.createElement('div'); hr.className = 'cmsep'; m.appendChild(hr); continue; }
    const b = document.createElement('button'); b.type = 'button'; b.className = 'cmi' + (it.sub ? ' sub' : '') + (it.danger ? ' danger' : ''); b.setAttribute('role', 'menuitem'); b.disabled = !!it.off;
    b.innerHTML = '<span class="cmic">' + (it.ico ? cmIco(it.ico) : '') + '</span><span class="cml"></span>' + (it.kbd ? '<kbd></kbd>' : '') + (it.sub ? '<span class="cmar">›</span>' : '');
    b.querySelector('.cml').textContent = tr(it.label); if (it.kbd) b.querySelector('kbd').textContent = it.kbd;
    if (it.sub) { const sm = cmBuild(it.sub); sm.classList.add('cmsub'); b.appendChild(sm); b.addEventListener('mouseenter', () => { m.querySelectorAll(':scope > .cmi > .cmsub').forEach(x => x.classList.toggle('on', x === sm)); cmFit(sm, true); }); b.addEventListener('click', e => { e.stopPropagation(); sm.classList.add('on'); cmFit(sm, true); }); }
    else { b.addEventListener('mouseenter', () => m.querySelectorAll(':scope > .cmi > .cmsub').forEach(x => x.classList.remove('on'))); b.addEventListener('click', e => { e.stopPropagation(); if (cmGuard) { e.preventDefault(); return; } cmClose(); try { it.fn(); } catch (er) { toast(er.message || String(er)); } }); }
    m.appendChild(b);
  }
  return m;
}
function cmFit(sm) { sm.style.left = ''; sm.style.right = ''; sm.style.top = ''; const r = sm.getBoundingClientRect(); if (r.right > innerWidth - 4) { sm.style.left = 'auto'; sm.style.right = '100%'; } if (r.bottom > innerHeight - 4) sm.style.top = Math.min(0, innerHeight - 4 - r.bottom) + 'px'; }
let cmT = 0, cmTouch = false, cmGuard = false;
/* menu ouvert par un appui long : le doigt est encore posé ; son relâchement ne doit pas « cliquer » l'option qui se trouve dessous. Le prochain appui la débloque. */
document.addEventListener('pointerdown', e => { cmGuard = false; cmTouch = e.pointerType !== 'mouse'; }, true);
for (const ev of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) document.addEventListener(ev, () => { cmTouch = false; }, { capture: true, passive: true });
function cmOpen(items, x, y, title) {
  items = items.filter(Boolean); cmClose(); cmT = Date.now(); cmGuard = cmTouch; if (!items.length) return; const m = cmBuild(items, title); document.body.appendChild(m);
  const r = m.getBoundingClientRect(); m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
  const f = m.querySelector('.cmi:not(:disabled)'); if (f) f.focus({ preventScroll: true });
}
document.addEventListener('pointerdown', e => { if (!e.target.closest || !e.target.closest('.cmenu')) cmClose(); }, true);
// sous Windows, le menu du navigateur arrive après le relâchement du bouton : on le bloque sur notre menu et juste après son ouverture
document.addEventListener('contextmenu', e => { if ((e.target.closest && e.target.closest('.cmenu')) || Date.now() - cmT < 600) e.preventDefault(); }, true);
// hors des vues 2D/3D (qui ont leur propre menu) et des champs de texte, pas de menu du navigateur (« Retour, Recharger… »)
document.addEventListener('contextmenu', e => { if (e.defaultPrevented) return; const el = e.target.closest ? e.target : e.target.parentElement; if (el && el.closest('input, textarea, select, [contenteditable], a[href], .gc-out, pre, code')) return; e.preventDefault(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.querySelector('.cmenu')) { cmClose(); e.stopPropagation(); } }, true);
window.addEventListener('blur', cmClose); window.addEventListener('resize', cmClose);
document.addEventListener('wheel', e => { if (!e.target.closest || !e.target.closest('.cmenu')) cmClose(); }, { capture: true, passive: true });
// listes d'actions selon l'objet visé
function cmVector(in3d) {
  const ss = selShapes(), us = units(ss), oneGroup = us.length === 1 && !!(ss[0] && ss[0].g), nc = ss.filter(x => x.closed).length;
  const title = trf(ss.length > 1 ? '{n} vecteurs' : '{n} vecteur', { n: ss.length });
  return [title, [
    { label: 'Usiner', ico: 'mach', sub: [{ label: 'Profil', fn: () => tpNew('profile') }, { label: 'Poche', fn: () => tpNew('pocket'), off: !nc }, { label: 'V-carve', fn: () => tpNew('vcarve'), off: !nc }, { label: 'Perçage', fn: () => tpNew('drill') }] },
    '-',
    { label: 'Couper', ico: 'cut', kbd: kbL('cut', 'Ctrl+X'), fn: () => act('clipCut') },
    { label: 'Copier', ico: 'copy', kbd: kbL('copy', 'Ctrl+C'), fn: () => act('clipCopy') },
    { label: 'Coller', ico: 'paste', kbd: kbL('paste', 'Ctrl+V'), fn: () => act('clipPaste') },
    { label: 'Dupliquer', ico: 'dup', kbd: kbL('dup', 'Ctrl+D'), fn: () => act('dup') },
    oneGroup ? { label: 'Dégrouper', ico: 'ungroup', kbd: kbL('ungroup', 'Ctrl+Maj+G'), fn: () => act('ungroup') } : { label: 'Grouper', ico: 'group', kbd: kbL('group', 'Ctrl+G'), fn: () => act('group'), off: us.length < 2 },
    { label: 'Souder', ico: 'boolU', fn: () => act('boolU'), off: nc < 2 },
    { label: 'Contour décalé…', ico: 'offset', fn: () => { setTab('dessin'); dSec('offset'); } },
    { label: 'Convertir en arcs', fn: () => act('toArcs') },
    { label: 'Miroir…', ico: 'mirror', fn: () => { setTab('dessin'); dSec('mirror'); } },
    { label: 'Rotation…', ico: 'rotate', fn: () => { setTab('dessin'); dSec('rotate'); } },
    { label: 'Centrer sur le brut', ico: 'ctr', fn: () => act('center') },
    { label: 'Verrouiller', ico: 'lock', fn: () => vecLock(selShapes(), true) },
    '-',
    { label: 'Incrustation', sub: [{ label: 'En V…', fn: () => ilOpen(), off: !nc }, { label: 'En poche (fraise droite)…', fn: () => ipOpen(), off: !nc }] },
    { label: 'Créer un relief', sub: [{ label: 'Dôme', fn: () => relFromDrawing('dome'), off: !nc }, { label: 'Extrusion', fn: () => relFromDrawing('extrude') }] },
    { label: 'Mettre sur le calque', sub: S.layers.map(l => ({ label: l.name, fn: () => moveToLayer(ss, l) })).concat(['-', { label: 'Nouveau calque', fn: () => moveToLayer(ss, newLayer()) }]) },
    { label: 'Copier sur le calque', sub: S.layers.map(l => ({ label: l.name, fn: () => copyToLayer(ss, l) })).concat(['-', { label: 'Nouveau calque', fn: () => copyToLayer(ss, newLayer()) }]) },
    '-',
    { label: 'Supprimer', ico: 'del', kbd: 'Suppr', danger: true, fn: () => act('del') }]];
}
const kbL = (id, d) => typeof kbLabel === 'function' ? kbLabel(id) : d; // raccourci (personnalisable) affiché dans le menu du clic droit
function cmImage() {
  const im = S.imgSel && imgById(S.imgSel); if (!im) return null;
  return [tr('Image') + ' · ' + im.name, [
    { label: 'Vectoriser…', ico: 'traceOutline', fn: () => { setTab('dessin'); act('traceOutline'); } },
    { label: 'Transformer en relief (niveaux de gris)', fn: () => imgAct('relGray') },
    '-',
    { label: 'Ajuster au brut', ico: 'fit', fn: () => imgAct('imgFit') },
    { label: 'Centrer', ico: 'ctr', fn: () => imgAct('imgCenter') },
    { label: 'Miroir horizontal (gauche ↔ droite)', fn: () => imgAct('imgFlipH') }, { label: 'Miroir vertical (haut ↕ bas)', fn: () => imgAct('imgFlipV') },
    { label: 'Premier plan', fn: () => act('zFront') }, { label: 'Arrière-plan', fn: () => act('zBack') },
    { label: im.locked ? 'Déverrouiller' : 'Verrouiller', fn: () => imgAct('imgLock') },
    '-',
    { label: 'Supprimer', ico: 'del', danger: true, fn: () => imgAct('imgDel') }]];
}
/* clic droit sur un relief (2D ou 3D) : un relief déjà dans la sélection la garde (pour « Grouper ») ; un relief d'un groupe ouvre le menu du groupe, sauf s'il est choisi seul */
function relCmPick(id, e) { const it = S.relief.items.find(i => i.id === id), G = it && relGrpOf(it);
  if (G && S.relSel !== id) { relGrpMenu(G, e.clientX, e.clientY); return true; }
  if (!relSelIds().includes(id)) selectRel(id); else if (S.relSel !== id) { if (S.relSel) relMulti.add(S.relSel); relMulti.delete(id); S.relSel = id; relPanel(); draw(); }
  return false; }
function cmRelief(in3d) {
  const it = relCur(); if (!it) return null;
  const finish = () => { tpNew('relief'); const b = document.querySelector('#tpForm [data-f="rlOp"] button[value="finish"]'); if (b) b.click(); };
  const tw = relTwo(it) && relTwinOf(it), face = (id, fin) => { tpNew('relief'); Object.assign(S.form, { rlItems: [id], rlIgnore: null, rlBound: 'model', rlEdge: 'outside' }); renderForm(); if (fin) { const b = document.querySelector('#tpForm [data-f="rlOp"] button[value="' + (fin === 'cut' ? 'cut' : 'finish') + '"]'); if (b) b.click(); } }; // pièce en deux faces : un parcours par face, limité à la pièce, bord de l'outil à l'extérieur (les ponts et le cadre restent)
  const L = tw ? [
    { label: 'Ébauche face 1 (dessus)', ico: 'mach', fn: () => face(it.id, false) },
    { label: 'Ébauche face 2 (dessous)', fn: () => face(tw.id, false) },
    { label: 'Finition face 1 (dessus)', fn: () => face(it.id, true) },
    { label: 'Finition face 2 (dessous)', fn: () => face(tw.id, true) },
    { label: 'Détourage face 1 (dessus)', fn: () => face(it.id, 'cut') },
    { label: 'Détourage face 2 (dessous)', fn: () => face(tw.id, 'cut') }] : [
    { label: 'Parcours d’ébauche', ico: 'mach', fn: () => tpNew('relief') },
    { label: 'Parcours de finition', fn: finish },
    { label: 'Détourage', fn: () => face(it.id, 'cut') }];
  L.push(
    { label: 'Parcours de profil (détourer)', fn: () => tpNew('profile') },
    { label: 'Créer le contour', ico: 'traceOutline', fn: () => relOutline(it) },
    ...(it.kind === 'stl' && relMesh[it.id] ? [{ label: 'Contours par niveau (pièce plate)', ico: 'traceOutline', fn: () => relLevels(it) }, { label: 'Trancher le modèle…', fn: () => { S.relSel = it.id; slOpen(); } }] : []),
    '-');
  if (relSelIds().length > 1) L.push({ label: 'Grouper la sélection', ico: 'group', kbd: kbL('group', 'Ctrl+G'), fn: () => relGroup() }, '-'); else if (it.grp) L.push({ label: 'Dégrouper', ico: 'ungroup', kbd: kbL('ungroup', 'Ctrl+Maj+G'), fn: () => relUngroup(it.grp) }, '-');
  if (in3d) L.push({ label: 'Déplacer', fn: () => { RV.tool = 'move'; rvToolsSync(); rvReq(); } }, { label: 'Tourner', fn: () => { RV.tool = 'rotate'; rvToolsSync(); rvReq(); } }, { label: 'Redimensionner', fn: () => { RV.tool = 'scale'; rvToolsSync(); rvReq(); } }, { label: 'Poser au fond du brut', fn: () => act('rvDropB') }, { label: 'Aligner sur le dessus du brut', fn: () => act('rvDropT') }, '-');
  L.push({ label: 'Copier', ico: 'copy', kbd: kbL('copy', 'Ctrl+C'), fn: () => clipCopyRel(it.id) }, { label: 'Coller', ico: 'paste', kbd: kbL('paste', 'Ctrl+V'), fn: () => act('clipPaste') }, { label: 'Dupliquer', ico: 'dup', fn: () => relDup() }, { label: 'Ajuster au brut', ico: 'fit', fn: () => imgAct('relFit') }, { label: 'Centrer', ico: 'ctr', fn: () => imgAct('relCenter') }, { label: 'Masquer', ico: 'eye', fn: () => { it.visible = false; relBump(); relDirty = true; commit(false); relPanel(); draw(); } }, '-', { label: 'Supprimer', ico: 'del', danger: true, fn: () => imgAct('relDel') });
  return [relSelIds().length > 1 ? trf('{n} reliefs', { n: relSelIds().length }) : tr('Relief') + ' · ' + it.name, L];
}
function cm2D(e) {
  const r = cv.getBoundingClientRect(), X = e.clientX - r.left, Y = e.clientY - r.top, p = [wx(X), wy(Y)];
  const h = hitShape(p) || hitSelInside(p);
  if (h) { if (!S.sel.has(h.id)) { S.selDim = null; if (S.imgSel) { S.imgSel = null; renderImgPanel(); } if (S.relSel) { S.relSel = null; relPanel(); } S.sel.clear(); groupIds(h).forEach(id => S.sel.add(id)); renderSel(); dRefresh(); draw(); } const [t, L] = cmVector(false); cmOpen(L.concat(['-'], orgCmItems(p)), e.clientX, e.clientY, t); return; }
  const hi = imgHit(p); if (hi) { if (S.imgSel !== hi.id) selectImg(hi.id); const c = cmImage(); if (c) cmOpen(c[1], e.clientX, e.clientY, c[0]); return; }
  const hr = relHit(p); if (hr) { if (relCmPick(hr.id, e)) return; const c = cmRelief(false); if (c) cmOpen(c[1], e.clientX, e.clientY, c[0]); return; }
  const hl = hitLocked(p); if (hl) { const nL = S.shapes.filter(x => x.locked).length; cmOpen([{ label: 'Déverrouiller', ico: 'lock', fn: () => vecLock([hl], false) }, { label: trf('Déverrouiller tous les vecteurs ({n})', { n: nL }), fn: () => vecLock(S.shapes.filter(x => x.locked), false), off: nL < 2 }], e.clientX, e.clientY, tr('Vecteur verrouillé')); return; }
  rightClick(); // dans le vide : ferme l'outil ou les réglages en cours et désélectionne, sans menu
}
function cm3D(e, mx, my) {
  const sh = rvPickShape(mx, my); if (sh) { if (!S.sel.has(sh.id)) rvSelectShape(sh, false); const [t, L] = cmVector(true); cmOpen(L, e.clientX, e.clientY, t); return; }
  const id = rvPick(mx, my); if (id) { if (relCmPick(id, e)) return; const c = cmRelief(true); if (c) cmOpen(c[1], e.clientX, e.clientY, c[0]); return; }
  cmOpen([{ label: 'Tout voir', ico: 'fit', fn: () => rvFit(true) }, { label: 'Vue de dessus', fn: () => v3AnimTo(-Math.PI / 2, 1.5703, RV, rvReq) }, { label: 'Vue de face', fn: () => v3AnimTo(-Math.PI / 2, 0, RV, rvReq) }], e.clientX, e.clientY);
}

/* 1.592 : trou oblong tracé à la souris, selon « Tracer par » : centre à centre (la hauteur vient du champ), point central → un bout, bout à bout, ou coins d'un rectangle */
function slotFromDrag(D) { const a = D.p0, b = D.p1; if (!a || !b) return null; const m = S.ui.slotMode || 'cc', P = (S.ui.cf && S.ui.cf.slot) || CF_DEF.slot, H = Math.max(0.01, +P.h || 20), d = hyp(a, b), ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
  if (m === 'corners') { const w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]); if (w < 1e-6 || h < 1e-6) return null; const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return w >= h ? { c, w, h, rot: 0 } : { c, w: h, h: w, rot: 90 }; }
  if (d < 1e-6) return null;
  if (m === 'center') return { c: a, w: Math.max(2 * d, H), h: H, rot: ang };
  if (m === 'ends') return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], w: Math.max(d, H), h: Math.min(H, d), rot: ang };
  return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], w: d + H, h: H, rot: ang }; }
function previewShape(D) {
  const a = D.p0, b = D.p1; if (!a || !b) return null; let nodes = null;
  if (D.mode === 'rect') { /* 1.645 (issue 92) : Maj : carré ; Ctrl : depuis le centre */ let dx = b[0] - a[0], dy = b[1] - a[1]; if (D.shift) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; }
    const x0 = D.ctr ? a[0] - Math.abs(dx) : Math.min(a[0], a[0] + dx), x1 = D.ctr ? a[0] + Math.abs(dx) : Math.max(a[0], a[0] + dx), y0 = D.ctr ? a[1] - Math.abs(dy) : Math.min(a[1], a[1] + dy), y1 = D.ctr ? a[1] + Math.abs(dy) : Math.max(a[1], a[1] + dy);
    if (x1 - x0 < 1e-6 || y1 - y0 < 1e-6) return null; return refresh({ nodes: cfRectNodes(x0, y0, x1, y1), closed: true }); }
  if (D.mode === 'ellipse') { let rx = Math.abs(b[0] - a[0]) / (D.ctr ? 1 : 2), ry = Math.abs(b[1] - a[1]) / (D.ctr ? 1 : 2); if (D.shift) rx = ry = Math.max(rx, ry); if (rx < 1e-6 || ry < 1e-6) return null; const c = D.ctr ? a : D.shift ? [a[0] + Math.sign(b[0] - a[0]) * rx, a[1] + Math.sign(b[1] - a[1]) * ry] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; nodes = ellipseNodes(c, rx, ry); }
  if (D.mode === 'circle') { const r = hyp(a, b); if (r < 1e-6) return null; nodes = ellipseNodes(a, r, r); }
  if (D.mode === 'slot') { const g = slotFromDrag(D); if (!g) return null; nodes = slotNodes(g.c, g.w, g.h, g.rot * Math.PI / 180); }
  if (D.mode === 'polygon') { const r = hyp(a, b); if (r < 1e-6) return null; const rot = Math.atan2(b[1] - a[1], b[0] - a[0]), n = Math.max(3, Math.min(100, Math.round(+S.ui.polyN) || 6)); nodes = S.ui.polyStar ? starNodes(a, r, r * Math.max(0.05, Math.min(0.95, (+S.ui.polyInner || 50) / 100)), n, rot) : polyNodes(a, r, n, rot); }
  return nodes ? refresh({ nodes, closed: true }) : null;
}

// ---------- historique ----------
let hist = [], hi = -1;
const snapObj = () => ({ meta: S.meta || {}, stock: S.stock, shapes: S.shapes.map(({ pts, map, ...r }) => r), tps: S.tps.map(tpDef), tools: S.tools, layers: S.layers, layerActive: S.layerActive, guides: S.guides, dims: S.dims, dimsOff: !!S.dimsOff, images: S.images, relief: S.relief, probe: S.probe && S.probe.grids && S.probe.grids.length ? S.probe : undefined, joints: S.joints && S.joints.length ? S.joints : undefined });
const snapState = () => JSON.stringify(snapObj());
/* historique compact : un état est rangé en morceaux de texte (une forme, un parcours, un bloc...) dont la mise bout à bout redonne exactement le texte complet. Les morceaux inchangés sont partagés avec l'état précédent au lieu d'être recopiés. Si la mise bout à bout ne redonne pas le texte exact, on garde le texte complet (comme avant) */
function snapParts(v, d, out, pool) {
  if (v && typeof v === 'object' && d > 0 && typeof v.toJSON !== 'function' && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype)) {
    if (Array.isArray(v)) { out.push('['); for (let i = 0; i < v.length; i++) { if (i) out.push(','); snapParts(v[i], d - 1, out, pool); } out.push(']'); return true; }
    let f = true; for (const k of Object.keys(v)) { const x = v[k]; if (x === undefined || typeof x === 'function' || typeof x === 'symbol') continue; out.push((f ? '{' : ',') + JSON.stringify(k) + ':'); f = false; snapParts(x, d - 1, out, pool); } out.push(f ? '{}' : '}'); return true;
  }
  let j = JSON.stringify(v); if (j === undefined) j = 'null'; const q = pool.get(j); out.push(q === undefined ? j : q); return true;
}
/* le découpage reproduit exactement JSON.stringify ; on le vérifie sur les 3 premiers états de la session (texte complet comparé), et en cas d'écart on revient pour de bon au texte complet */
let histChk = 0, histOff = false;
function histEntry(prev) {
  const o = snapObj();
  if (histOff) { const full = JSON.stringify(o); return { p: [full], full }; }
  const pool = new Map(); if (prev && prev.p) for (const x of prev.p) if (x.length > 64) pool.set(x, x);
  const p = []; snapParts(o, 2, p, pool);
  if (histChk < 3) { histChk++; const full = JSON.stringify(o); if (p.join('') !== full) { histOff = true; return { p: [full], full }; } }
  return { p };
}
const histText = e => e.p.length === 1 ? e.p[0] : e.p.join('');
function histSame(a, b) { if (!a || !b) return false; if (a.p.length === b.p.length && a.p.every((x, i) => x === b.p[i])) return true; if (a.p.length > 1 && b.p.length > 1) return false; /* deux états découpés de la même façon : morceaux différents = états différents */ return (b.full || histText(b)) === (a.full || histText(a)); }
function tpDef(t) { return { id: t.id, name: t.name, type: t.type, toolId: t.toolId, shapeIds: t.shapeIds, ...(t.org ? { org: t.org } : {}), ...(t.relIds && t.relIds.length ? { relIds: t.relIds } : {}), p: t.p, visible: t.visible, face: t.face === 2 ? 2 : 1,
  /* liens à garder (avant 1.467 ils étaient perdus à l'enregistrement et à l'annulation) : dégagement rattaché à sa gravure ou à sa poche, vecteurs créés par le parcours, nom figé */
  ...(t.vclrOf ? { vclrOf: t.vclrOf, clrIdx: t.clrIdx || 0 } : {}), ...(t.ownShapes ? { ownShapes: true } : {}), ...(t.nameAuto === false ? { nameAuto: false } : {}), ...(t.rep ? { rep: t.rep } : {}) }; }
/* fichiers enregistrés avant 1.467 : les dégagements avaient perdu leur lien ; on les rattache au parcours qui les suit (même ordre que vclrSync) */
function vclrRelink() { let n = 0;
  for (const par of S.tps) {
    const T = par.type === 'vcarve' ? (par.p.clrExt ? [] : vcClrTools(par.p)) : par.type === 'pocket' && par.p.roughTool ? [S.tools.find(t => t.id === par.p.roughTool)].filter(Boolean) : [];
    if (!T.length || S.tps.some(x => x.vclrOf === par.id)) continue;
    const i = S.tps.indexOf(par), same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
    for (let k = T.length - 1, j = i - 1; k >= 0 && j >= 0; k--, j--) { const c = S.tps[j];
      if (c.type !== 'pocket' || c.vclrOf || c.ownShapes || c.toolId !== T[k].id || (par.type === 'vcarve' ? c.shapeIds.length : !same(c.shapeIds, par.shapeIds))) break;
      c.vclrOf = par.id; c.clrIdx = k; n++; } }
  return n; }
function rpmClamp(v) { const M = S.machine, lo = +M.rpmMin || 0, hi = +M.rpmMax || 0; v = +v || 0; if (hi > 0 && v > hi) v = hi; if (lo > 0 && v > 0 && v < lo) v = lo; return Math.round(v); } // vitesse de broche ramenée dans la plage de la machine
function commit(recompute = true) { if (typeof projDirty === 'function' && hist.length) projDirty(true); snapVer++; if (S.relief && S.relief.items.some(i => i.clip)) relDirty = true; const e = histEntry(hist[hi]); if (histSame(e, hist[hi])) return; delete e.full; hist = hist.slice(0, hi + 1); hist.push(e); if (hist.length > 120) hist.shift(); hi = hist.length - 1; if (recompute) recomputeAll(); autosave(); }
function restore(s) {
  const o = JSON.parse(s); S.meta = o.meta || {}; S.stock = { offX: 0, offY: 0, ...o.stock }; S.stock.originXY = originKey(S.stock); S.layers = o.layers && o.layers.length ? o.layers : DEFAULT_LAYERS(); S.layerActive = S.layers.find(l => l.id === o.layerActive) ? o.layerActive : S.layers[0].id;
  S.shapes = (o.shapes || []).map(migrateShape); if (o.tools && o.tools.length) S.tools = o.tools; S.tps = (o.tps || []).map(t => ({ ...t })); vclrRelink();
  S.relief = o.relief && Array.isArray(o.relief.items) ? { show: true, res: 0.3, ...o.relief, items: o.relief.items.map(i => ({ ...i })) } : { items: [], show: true, res: 0.3 };
  for (const it of S.relief.items) { if (it.top === undefined) it.top = 0; if (it.kind === 'image' && it.src && it.linked !== false) { const im = S.images.find(x => x.id === it.src); if (im) { it.x = im.x; it.y = im.y; it.w = im.w; it.h = im.h; it.rot = im.rot || 0; it.fx = !!im.fx; it.fy = !!im.fy; S.images = S.images.filter(x => x !== im); } it.linked = false; delete it.src; } } if (S.relSel && !S.relief.items.some(i => i.id === S.relSel)) S.relSel = null; relDirty = true; if (typeof relPanel === 'function') relPanel();
  S.probe = o.probe && Array.isArray(o.probe.grids) ? { grids: o.probe.grids.map(g => ({ ...g })) } : { grids: [] }; /* palpages d'une surface */
  S.joints = Array.isArray(o.joints) ? o.joints.map(j => ({ ...j })) : []; /* 1.718 : entures entre deux bords */
  S.guides = o.guides || { x: [], y: [] }; S.dims = o.dims || []; S.dimsOff = !!o.dimsOff; S.images = (o.images || []).map(i => ({ ...i })); if (S.imgSel && !imgById(S.imgSel)) S.imgSel = null; if (typeof renderImgPanel === 'function') renderImgPanel();
  for (const id of [...S.sel]) if (!shapeById(id)) S.sel.delete(id); if (S.ne && !shapeById(S.ne.sid)) S.ne = null;
  if (typeof libLinkProject === 'function') libLinkProject(); syncStock(); recomputeAll(); renderTools(); renderSel(); renderLayers(); renderGuides(); autosave();
}
function undo() { if (hi > 0) { hi--; restore(histText(hist[hi])); } }
function redo() { if (hi < hist.length - 1) { hi++; restore(histText(hist[hi])); } }
/* 1.739 (audit du code) : projet trop gros pour le stockage local (~5 millions de caractères, environ 70 000 nœuds) : sauvegarde automatique dans IndexedDB ; avant, l'écriture échouait en silence et le rechargement rouvrait l'ancien état */
let projBig = false;
async function projBigGet(id) { try { const db = await idb(); return await new Promise(res => { const q = db.transaction('images').objectStore('images').get(id); q.onsuccess = () => res(q.result ? q.result.src : null); q.onerror = () => res(null); }); } catch { return null; } }
async function projBigPut(t) { try { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction('images', 'readwrite'); tx.objectStore('images').put({ id: WKY('proj_big'), src: t }); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); return true; } catch { return false; } }
function projAutoSave() { const t = snapState(); if (LS.trySet(WKY('copeau.project'), t)) { if (projBig) { projBig = false; try { winIdbDel([WKY('proj_big')]); } catch { } } return; }
  LS.trySet(WKY('copeau.project'), '{"__idb":1}'); projBig = true; projBigPut(t).then(ok => { if (!ok && !projAutoSave.warned) { projAutoSave.warned = true; toast(tr('Sauvegarde automatique impossible (stockage du navigateur plein) : enregistrez le projet (Ctrl+S) pour ne rien perdre.')); } }); }
let asT = 0; function autosave() { clearTimeout(asT); asT = setTimeout(() => { projAutoSave(); tpIdbSave(); LS.set('copeau.machine', JSON.stringify(S.machine)); if (typeof machStore === 'function') machStore(); }, 400); }

// ---------- calcul des parcours ----------
function flipPt(q, st) { st = st || S.stock; return st.flip === 'y' ? [st.w - q[0], q[1]] : [q[0], st.h - q[1]]; }
/* allège un parcours : retire les points G1 alignés (écart < 2 µm à la droite qui les remplace, même avance) ; le trajet ne change pas */
function mvSimplify(mv, tol = 0.002) { if (!mv || mv.length < 3) return mv; const plain = m => m && m.g === 1 && Object.keys(m).every(k => k === 'g' || k === 'x' || k === 'y' || k === 'z' || k === 'f');
  const out = [mv[0]]; let a = mv[0], held = [];
  const near = (p, a, c) => { const dx = c.x - a.x, dy = c.y - a.y, dz = c.z - a.z, l2 = dx * dx + dy * dy + dz * dz; if (l2 < 1e-12) return false; const t = ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / l2; if (t <= 0 || t >= 1) return false; const ex = a.x + dx * t - p.x, ey = a.y + dy * t - p.y, ez = a.z + dz * t - p.z; return ex * ex + ey * ey + ez * ez < tol * tol; };
  for (let i = 1; i < mv.length; i++) { const c = mv[i];
    if (held.length && plain(c) && held.length < 400 && c.f === held[0].f && (a.g === 1 || held.length > 0) && held.every(p => near(p, a, c))) { held.push(c); continue; }
    if (held.length) { /* le dernier point retenu devient l'ancre, ceux d'avant sont remplacés par la droite */ const last = held[held.length - 1]; out.push(last); a = last; held = []; if (plain(c) && plain(a) && c.f === a.f) { held.push(c); continue; } }
    else if (plain(c) && plain(a) && c.f === a.f) { held.push(c); continue; }
    out.push(c); a = c; }
  if (held.length) out.push(held[held.length - 1]);
  return out; }
function computeTP(tp) {
  let vc = null;
  if (tp.vclrOf) { const par = S.tps.find(x => x.id === tp.vclrOf); if (par && par.type === 'pocket') { tp.type = 'pocket'; tp.toolId = par.p.roughTool || tp.toolId; tp.face = par.face; tp.shapeIds = (par.shapeIds || []).slice(); tp.p = { ...par.p, rest: false, restTool: '', restDia: 0, roughTool: '', pass: '', finish: +par.p.allow > 0 ? 'none' : par.p.finish }; } // ébauche de poche : la grosse fraise garde toujours la surépaisseur, la petite finit
    else if (par) { vc = vclrShapes(par); const T = vcClrTools(par.p), k = tp.clrIdx || 0, prev = k ? S.tps.find(x => x.vclrOf === par.id && (x.clrIdx || 0) === k - 1) : null; tp.toolId = (T[k] || T[0] || {}).id || tp.toolId; tp.face = par.face; tp.p = { ...tp.p, depth: Math.max(0.01, vc.maxD), vstart: +par.p.vstart || 0, dir: par.p.dir, zrel: 1, rest: !!prev, restFrom: prev ? prev.id : '' }; } }
  const tool = S.tools.find(t => t.id === tp.toolId); const shp0 = vc ? vc.shapes : tp.shapeIds.map(shapeById).filter(Boolean), shapes = shp0.filter(x => !layerOf(x).clamp).concat(!vc && tp.type === 'profile' ? tpRelShapes(tp) : []); /* 1.644 : les vecteurs d'un calque de bridage ne s'usinent jamais */
  tp.err = null; tp.warns = []; tp.moves = []; tp.info = '';
  if (vc && !shapes.length) { tp.info = tr('Pas de fond plat assez large : rien à dégager.'); tp.stats = { min: 0, cut: 0 }; tp.dmoves = null; tp.loops = null; return; }
  try {
    if (!window.ClipperLib) throw new Error('Bibliothèque de calcul absente.');
    if (!tool) throw new Error("L'outil de ce parcours n'existe plus.");
    if (tp.p.ilRel && (tp.p.ilRole === 'male' || tp.p.ilRole === 'maleRough')) { // incrustation sur relief : mâle d'après la cavité de la femelle (balayage 3D)
      const r = ilRelMale(tp, tool, S.machine); tp.moves = rapSafe(mvSimplify(r.moves, 0.01), S.machine, tool); /* 1.602 : grille de 0,1 mm : un point seulement là où la forme s'écarte de plus de 0,01 mm */ tp.warns = r.warns; tp.info = r.info; tp.dmoves = null; tp.loops = null; tp.holes = null; tp.narrow = null; tp.threads = null; tp.tabs = null; tp.relVer = S.relief.ver || 0; tp.stats = tpStatsOf(tp); return; }
    if (!shapes.length && shp0.length) throw new Error(tr('Ces vecteurs sont sur un calque de bridage : ils ne s’usinent pas (ils marquent les brides à éviter).'));
    if (!shapes.length && (tp.type !== 'relief' || tp.shapeIds.length)) throw new Error(tp.relIds && tp.relIds.length ? tr('Le relief de ce parcours a été supprimé ou n’a pas d’emprise sur le brut.') : 'Les vecteurs de ce parcours ont été supprimés.');
    const fn = { profile: buildProfile, pocket: buildPocket, vcarve: buildVcarve, drill: buildDrill, thread: buildThread, chamfer: buildChamfer, moulding: buildMoulding, flute: buildFlute, relief: buildRelief }[tp.type];
    const f2 = tp.face === 2, sh = f2 ? shapes.map(sp => ({ ...sp, pts: sp.pts.map(q => flipPt(q)) })) : shapes;
    let pp = f2 && tp.p.openSide && tp.p.openSide !== 'on' ? { ...tp.p, openSide: tp.p.openSide === 'left' ? 'right' : 'left' } : tp.p; if (f2) pp = { ...pp, f2: true };
    if (f2 && Array.isArray(pp.tabPts)) pp = { ...pp, tabPts: pp.tabPts.map(q => flipPt(q)) };
    if (tp.type === 'vcarve') { const ok = vcAirOK(tp); if (ok || pp.airFloor) pp = { ...pp, airFloor: ok }; }
    if (!tp.p.zrel) { if (tp.type === 'vcarve' && +tp.p.vstart > 0 && +tp.p.depth > 0) tp.p.depth = Math.max(0.01, +tp.p.depth - tp.p.vstart); tp.p.zrel = 1; }
    if (tp.type === 'vcarve' && tp.p.ilRole === 'male' && tp.p.vOff == null && +tp.p.vstart > 0) { tp.p.vOff = +tp.p.vstart; tp.p.depth = +tp.p.vstart + (+tp.p.depth || 0); tp.p.vstart = 0; } // ancien mâle : la paroi passe dans un réglage de l'extension, le formulaire garde départ 0 et profondeur totale
    const vOff = tp.type === 'vcarve' ? Math.max(0, +tp.p.vOff || 0) : 0; /* mâle d'incrustation : paroi calée par l'extension (le mâle s'enfonce de vOff), usinage du dessus du brut jusqu'à la profondeur */
    if (vOff && +pp.depth > 0) pp = { ...pp, depth: Math.max(0.01, +pp.depth - vOff) };
    const z0 = (+tp.p.vstart || 0) + vOff; if (z0) pp = { ...pp, vstart: 0, vS0: z0 }; // D > 0 : sous la surface ; D < 0 : au-dessus (passes à vide, surface irrégulière)
    if (tp.type === 'pocket' && (tp.p.rest || tp.p.roughTool)) { // reprise : d'après le parcours de départ (fraise, et surépaisseur s'il l'a laissée)
      const src = S.tps.find(t => t.id === tp.p.restFrom), rt = tp.p.roughTool && S.tools.find(t => t.id === tp.p.roughTool), st = src && S.tools.find(t => t.id === src.toolId), legacy = !src && !rt && tp.p.restTool && S.tools.find(t => t.id === tp.p.restTool);
      if (rt && (!src || src.vclrOf === tp.id)) pp = { ...pp, rest: true, restDia: rt.dia, restAllow: Math.max(0, allowOf(tp.p).surc + allowOf(tp.p).fin) };
      else if (st) pp = { ...pp, rest: true, restDia: st.dia, restAllow: Math.max(0, allowOf(src.p).surc) };
      else if (legacy) pp = { ...pp, rest: true, restDia: legacy.dia, restAllow: 0 };
      else throw new Error(tr('Reprise : le parcours de départ n’existe plus. Choisissez-en un autre.'));
      if (src && S.tps.indexOf(src) > S.tps.indexOf(tp) && S.tps.includes(tp)) tp._restLate = 1; else tp._restLate = 0; }
    if (tp.type === 'profile' && pp.dir === 'grain') { /* 1.641 : fil du bois : lignes du calque choisi ; face 2 : vue retournée */ if (pp.grain === 'layer') pp = { ...pp, grainLines: S.shapes.filter(x => x.layer === pp.grainLayer && x.pts && x.pts.length > 1).map(x => f2 ? x.pts.map(q => flipPt(q)) : x.pts) }; if (f2 && pp.grain === 'a') pp = { ...pp, grainA: -(+pp.grainA || 0) }; }
    const r = fn(pp, tool, sh, S.machine);
    if (tp.type === 'relief' && S.stock.rotary && S.stock.rotary.on && pp.rlAround && pp.rlIdx && pp.rlIdxRest === true && !S.tps.slice(0, Math.max(0, S.tps.indexOf(tp))).some(t => t.type === 'relief' && t.p && t.p.rlAround && !t.p.rlIdx)) r.warns = (r.warns || []).concat([tr('Reprise après un tour complet : aucun parcours « tour complet » n’est placé avant celui-ci dans la liste, seuls les creux seront usinés. Décochez « Reprise après un tour complet » pour usiner toute la pièce en faces indexées.')]); /* 1.775 */
    if (tp._restLate) r.warns = (r.warns || []).concat([tr('Reprise : le parcours de départ est placé après celui-ci dans la liste. Remontez la reprise sous lui.')]);
    if (pp.proj && ['profile', 'pocket', 'vcarve'].includes(tp.type)) { // projection sur le relief : la fraise suit la surface (contact calculé avec sa forme)
      if (!S.relief.items.some(i => i.visible && relGrid[i.id] && relFace(i) === (f2 ? 2 : 1))) r.warns = (r.warns || []).concat([f2 ? tr('Projection sur le relief : aucun relief visible sur la face 2.') : tr('Projection sur le relief : aucun relief visible.')]);
      else { r.moves = projectMoves(r.moves, relProjector(tool, f2 ? 2 : 1)); r.info = (r.info ? r.info + ' · ' : '') + tr('projeté sur le relief'); tp.relVer = S.relief.ver || 0; }
    }
    if (z0 && !r.noShift) { const cz = S.machine.clearZ - 1e-9; r.moves = r.moves.map(m => typeof m.z === 'number' && m.z < cz && !(vOff > 0 && m.z > -1e-9) ? { ...m, z: m.z - z0 } : m); /* mâle : les mouvements au-dessus de la surface (rapides de liaison, approches) restent au-dessus du vrai dessus du brut ; décalés, ils traversaient le motif */ if (vOff > 0) { const ps = +pp.pass > 0 ? +pp.pass : (+tool.pass || 0), d0 = +tp.p.vstart || 0; if (ps > 0 && vOff > ps * 0.25) { /* mâle : le flanc du V enlève aussi la matière au-dessus de la paroi ; paliers depuis la profondeur de départ, même tracé, la pointe limitée à chaque palier */
      const zs = depthLevels(vOff, ps).map(z => z - d0); r.moves = mvSimplify(r.moves); if (r.moves.length * (zs.length + 1) > 8e6) throw new Error(trf('Parcours trop lourd (environ {n} millions de points) : ajoutez une fraise de dégagement ou augmentez la profondeur de passe.', { n: Math.round(r.moves.length * (zs.length + 1) / 1e6) })); const pre = []; for (const zl of zs) for (const m of mvSimplify(r.moves.map(m => typeof m.z === 'number' && m.z < cz && m.z < zl ? { ...m, z: zl } : m))) pre.push(m); r.moves = pre.concat(r.moves); } } if (z0 - vOff) r.info = (r.info ? r.info + ' · ' : '') + trf('départ à {d} mm', { d: LANG === 'fr' ? fr(z0 - vOff, 2) : (z0 - vOff).toFixed(2) }); }
    if (z0 > 0 && !r.noShift && r.info) { let mz = 0; for (const m of r.moves) if (typeof m.z === 'number' && m.z < mz) mz = m.z; r.info = r.info.replace(/prof\. max [\d,.]+ mm/, 'prof. max ' + (LANG === 'fr' ? fr(-mz, 2) : (-mz).toFixed(2)) + ' mm'); } // profondeur réelle, après le départ
    if (vOff) r.info = (r.info ? r.info + ' · ' : '') + trf('mâle : paroi calée pour s’enfoncer de {d} mm', { d: LANG === 'fr' ? fr(vOff, 2) : vOff.toFixed(2) });
    if (!tp.p.noClamp) { const k = clampApply(r.moves, f2 ? 2 : 1, tool, S.machine); if (k) { r.moves = k.moves; r.warns = (r.warns || []).concat([k.n ? trf('Brides : la fraise passe {n} fois au-dessus d’une bride (à {h} mm au-dessus du brut).', { n: k.n, h: fr(k.h, 1) }) : tr('Brides : aucune n’est sur le chemin de ce parcours.')]); } }
    r.moves = rapSafe(r.moves, S.machine, tool); /* 1.684 */
    tp.moves = tp.type === 'vcarve' || tp.type === 'pocket' ? mvSimplify(r.moves) : r.moves; tp.warns = r.warns; tp.info = r.info; if (tp.type === 'relief' || (tp.relIds && tp.relIds.length)) tp.relVer = S.relief.ver || 0;
    tp.dmoves = f2 ? r.moves.map(m => { const q = flipPt([m.x, m.y]); return { ...m, x: q[0], y: q[1] }; }) : (r.dmoves || null); /* 1.714 : faces indexées : position du bout dans le cylindre déroulé (vue, simulation) ; moves = mouvements machine (A bloqué) */
    tp.loops = r.loops ? (f2 ? r.loops.map(l => l.map(q => flipPt(q))) : r.loops) : null;
    tp.holes = r.holes ? (f2 ? r.holes.map(q => flipPt(q)) : r.holes) : null;
    tp.seq = tp.type === 'profile' ? tpSeqOf(tp.dmoves || r.moves) : null;
    tp.grain = r.grain && r.grain.length ? (f2 ? r.grain.map(g => ({ ...g, pts: g.pts.map(q => flipPt(q)) })) : r.grain) : null;
    tp.narrow = r.narrow && r.narrow.length ? (f2 ? r.narrow.map(l => l.map(q => flipPt(q))) : r.narrow) : null;
    tp.threads = r.threads ? r.threads.map(t => ({ ...t, c: f2 ? flipPt(t.c) : t.c, sg: f2 ? -t.sg : t.sg, zS: t.zS - z0, zE: t.zE - z0, zLo: t.zLo - z0 })) : null;
    tp.tabs = r.tabs && r.tabs.length ? (f2 ? r.tabs.map(t => { const q = flipPt([t.x, t.y]); return { x: q[0], y: q[1], a: S.stock.flip === 'y' ? Math.PI - t.a : -t.a }; }) : r.tabs) : null;
    tp.stats = tpStatsOf(tp);
    if (!(S.stock.rotary || {}).on) { const st = S.stock, e = 1e-3; if ((tp.dmoves || tp.moves).some(m => m.g === 1 && m.z < -1e-6 && (m.x < -e || m.y < -e || m.x > st.w + e || m.y > st.h + e))) tp.warns = (tp.warns || []).concat([tr('Ce parcours sort du brut : la fraise y usinerait dans le vide (la simulation ne le montre pas). Déplacez les vecteurs ou agrandissez le brut.')]); }
    { const w = tpReachWarns(tp, tool); if (w.length) tp.warns = (tp.warns || []).concat(w); }
    if (tp.p.ilId && tp.type === 'vcarve') { const o = S.tps.find(x => x !== tp && x.type === 'vcarve' && x.p && x.p.ilId === tp.p.ilId), t2 = o && S.tools.find(x => x.id === o.toolId), sig = t => [+t.angle || 0, +t.flat || 0, +t.tipR || 0, +t.dia || 0].map(v => v.toFixed(3)).join('|');
      if (t2 && sig(t2) !== sig(tool)) tp.warns = (tp.warns || []).concat([trf('Incrustation : la femelle et le mâle doivent utiliser la même fraise conique (même angle, même bout) ; « {n} » utilise une autre fraise.', { n: o.name })]); }
  } catch (e) { tp.err = e.message || String(e); tp.stats = { min: 0, cut: 0 }; }
  if (!tp.err && tp.p && tp.p.ilRole === 'fem') { TP_MEMO.delete(tp.id); TP_MEMO.set(tp.id, { sig: tpSig(tp), r: { moves: tp.moves, dmoves: tp.dmoves, err: null } }); if (TP_MEMO.size > 4) TP_MEMO.delete(TP_MEMO.keys().next().value); } /* 1.623 : la femelle d'une incrustation, reprise par les parcours du mâle (aussi dans la tâche de fond) */
}
// queue et mandrin (issue 13) : profondeur maximale du parcours comparée à la longueur utile et à la sortie de la pince de la fraise (champs facultatifs).
// Contrôle simple : au fond d'une poche large, l'écrou peut descendre sans rien toucher ; d'où « risque ». La simulation 3D fera le contrôle exact.
function tpReachWarns(tp, tool) { const out = []; if (!tool || (S.stock.rotary || {}).on) return out; let zmin = 0; for (const m of tp.moves || []) if (m.g === 1 && m.z < zmin) zmin = m.z; const d = -zmin; if (!(d > 0.01)) return out;
  const F = v => LANG === 'fr' ? fr(v, 1) : (+v).toFixed(1), fl = +tool.flen || 0, so = +tool.stick || 0, M = S.machine || {};
  if (so > 0 && d > so - 0.5) out.push(trf('Collision : le parcours descend à {d} mm, mais la fraise ne sort que de {s} mm de la pince : l’écrou de pince entrera dans la matière. Sortez la fraise d’au moins {n} mm (si sa longueur le permet).', { d: F(d), s: F(so), n: F(d + 2) }));
  else if (fl > 0 && d > fl + 0.05 && tool.type !== 'thread') out.push(trf('Risque : le parcours descend à {d} mm, plus que la longueur utile de la fraise ({f} mm). La queue lisse frottera contre les parois.', { d: F(d), f: F(fl) }));
  if (so > 0 && +M.nutH > 0 && d > so + +M.nutH - 0.5) out.push(trf('Collision : à {d} mm de profondeur, la broche elle-même entre dans la matière.', { d: F(d) }));
  return out; }
let gcDirty = true;
// ---------- recalcul des parcours : seulement ceux dont les données ont changé ; manuel ou automatique ; barre de progression ----------
const shapeHash = (() => { const W = new WeakMap(); return s => { const P = s.pts || []; let h = W.get(P); if (h === undefined) { h = P.length * 0.913 + (s.closed ? 0.5 : 0); for (let i = 0; i < P.length; i++) h += P[i][0] * (1.37 + (i % 7) * 0.011) + P[i][1] * (2.11 + (i % 5) * 0.017); W.set(P, h); } return h; }; })();
/* 1.692 : la fraise en V peut descendre vite dans les fonds déjà vidés seulement si le dégagement passe AVANT elle : parcours de dégagement lié (ou indépendant, même fraise, même face, aussi profond) placé plus haut dans la liste (masqué ou non : on exporte souvent un parcours à la fois) */
function vcAirOK(tp) { if (tp.type !== 'vcarve' || tp.p.ilRole === 'male' || tp.p.ilRole === 'maleRough' || +tp.p.vOff > 0) return false; const cts = vcClrTools(tp.p); if (!cts.length) return false;
  const i = S.tps.indexOf(tp), ids = new Set(cts.map(t => t.id)), fc = tp.face || 1, need = vcMaxD(tp.p, S.tools.find(t => t.id === tp.toolId) || {}).maxD;
  return S.tps.slice(0, Math.max(0, i)).some(c => c.type === 'pocket' && (c.face || 1) === fc && ids.has(c.toolId) && (c.vclrOf === tp.id || (tp.p.clrExt && +c.p.depth >= need - 0.05))); }
function tpSig(tp) {
  const par = tp.vclrOf ? S.tps.find(x => x.id === tp.vclrOf) : null, src = par || tp, ids = src.shapeIds || []; let h = 0; for (const id of ids) { const sh = shapeById(id); h += sh ? shapeHash(sh) : 7.7; }
  const rel = tp.type === 'relief' || src.p.proj || src.p.ilRel || (src.relIds && src.relIds.length) ? JSON.stringify([S.relief.ver || 0, S.relief.prec || 1, S.relief.items.map(i => [i.id, i.x, i.y, i.w, i.h, i.rot, i.fx, i.fy, i.rx, i.ry, i.zH, i.top, relFace(i), i.visible, i.mode, i.invert, i.smooth, i.cut, ...(i.im ? [i.im] : []), i.base, [relTwo(i) ? i.two.jz : 0, i.tabs && i.tabs.on ? i.tabs : 0]])]) : '';
  const lh = lid => { let k = 0; for (const x of S.shapes) if (x.layer === lid) k += shapeHash(x); return k.toFixed(5); }; /* 1.644 : brides (calques de bridage) et lignes du fil du bois : le parcours se recalcule quand elles changent */
  const clp = S.layers.filter(l => l.clamp).map(l => [l.id, l.visible, l.face, l.clampH, lh(l.id)]), grn = src.p && src.p.dir === 'grain' && src.p.grain === 'layer' ? lh(src.p.grainLayer) : '';
  return JSON.stringify([tp.type === 'vcarve' ? vcAirOK(tp) : 0, clp.length ? clp : 0, grn, tp.type, tp.toolId, tp.face, tp.p, tp.relIds && tp.relIds.length ? tp.relIds : null, /* 1.623 : [] et absent, même signature (le résultat enregistré des parcours mâles n'était jamais repris) */ S.tools.find(t => t.id === tp.toolId), S.stock, S.machine, h.toFixed(5), ids.length, rel, par ? [par.p, par.toolId, par.face, S.tools.find(t => t.id === ((par.p || {}).clrTool || (par.p || {}).roughTool)), vcClrIds(par.p || {}).map(i => S.tools.find(t => t.id === i)), tp.clrIdx || 0] : 0, S.tools.find(t => t.id === (tp.p || {}).roughTool) || 0, (q => q ? [q.toolId, q.p.allow, q.p.finish, S.tools.find(t => t.id === q.toolId), S.tps.indexOf(q) > S.tps.indexOf(tp)] : 0)(tp.p && tp.p.restFrom && S.tps.find(x => x.id === tp.p.restFrom)), tp.p && tp.p.ilRel ? (f => f ? [tpSig(f), S.tps.filter(x => x.type === 'pocket' && x.p && x.p.proj && !x.p.ilRel && x.visible !== false).map(tpSig)] : 0)(S.tps.find(x => x !== tp && x.p && x.p.ilId === tp.p.ilId && x.p.ilRole === 'fem')) : 0, tp.p && tp.p.ilRel && tp.p.ilRole === 'male' ? S.tps.filter(x => x.p && x.p.ilId === tp.p.ilId && x.p.ilRole === 'maleRough' && x.visible !== false && S.tps.indexOf(x) < S.tps.indexOf(tp)).map(x => [x.toolId, x.p.ilAllow, (S.tools.find(t => t.id === x.toolId) || {}).dia]) : 0]);
}
/* 1.623 : 6 anciens résultats gardés par parcours, 2 seulement au-delà de 50 000 mouvements (mémoire) */
const tpKeepN = r => ((r.moves || []).length + (r.dmoves || []).length > 50000 ? 2 : 6);
const TPC = new Map(), TPC_K = ['moves', 'dmoves', 'loops', 'holes', 'threads', 'tabs', 'stats', 'err', 'warns', 'info', 'relVer', 'grain', 'narrow', 'seq']; // 1.642 : flèches du fil du bois et zones étroites gardées avec le parcours (avant : perdues en reprenant un parcours déjà calculé)
/* cache par parcours : les 6 derniers résultats (annuler / rétablir les retrouvent sans recalcul) */
const tpHit = (tp, sig) => { const c = TPC.get(tp.id); return c ? c.list.find(x => x.sig === sig) : null; };
function tpRun(tp) { if (typeof flCurveSync === 'function') flCurveSync(tp); const had = !!tp.moves, sig = tpSig(tp), h = tpHit(tp, sig); if (h) { for (const k of TPC_K) tp[k] = h.r[k]; tp.stale = false; tp._sig = sig; tpRepApply(tp); return; } const t0 = performance.now(); computeTP(tp); const sg = tpSig(tp), r = {}; for (const k of TPC_K) r[k] = tp[k]; const c = TPC.get(tp.id) || { list: [], ms: 0 }; c.ms = performance.now() - t0; c.list = [{ sig: sg, r }, ...c.list.filter(x => x.sig !== sg)].slice(0, tpKeepN(r)); TPC.set(tp.id, c); tp.stale = false; tp._sig = sg; tpRepApply(tp); if (had) tpSlowNote(tp, c.ms); }
const tpTodo = force => S.tps.filter(tp => force || !tp.moves || tp._sig !== tpSig(tp));
const tpManual = () => LS.get('copo.tpAuto') === 'manual';
let TP_BUSY = 0;
function recomputeDone() { gcDirty = true; renderTpList(); draw(); if (curTab === 'gcode') renderGcode(); tpStaleUi(); if (!TP_BUSY) tpIdbSave(); }
let tpBoot = false, tpIdbKey = '';
function recomputeAll(force) {
  if (tpBoot && !force) { recomputeDone(); return; } /* démarrage : attendre les reliefs et les parcours gardés par le navigateur */
  let todo = tpTodo(force); if (!todo.length) { if (S.tps.some(t => t.stale)) S.tps.forEach(t => t.stale = false); recomputeDone(); return; }
  if (tpManual() && !force && !recomputeAll.now) { for (const tp of todo) { const c = TPC.get(tp.id), h = tpHit(tp, tpSig(tp)); if (h || !(recomputeAll.boot || (tp.moves && c))) tpRun(tp); else tp.stale = true; } recomputeDone(); return; } /* au démarrage en manuel : rien n'est calculé, les parcours sont marqués ⟳ */
  /* automatique : un parcours long (plus de 0,5 s au dernier calcul) attend une pause de 1,5 s sans modification ; en attendant il est marqué ⟳ */
  if (!force && !recomputeAll.now && !recomputeAll.idle) { const slow = todo.filter(tp => { const c = TPC.get(tp.id); return tp.moves && c && c.ms > 500 && !tpHit(tp, tpSig(tp)); }); if (slow.length) { for (const tp of slow) tp.stale = true; tpLater(); todo = todo.filter(tp => !slow.includes(tp)); if (!todo.length) { recomputeDone(); return; } } }
  const est = todo.reduce((a, tp) => { if (tpHit(tp, tpSig(tp))) return a; const c = TPC.get(tp.id); return a + (c && c.ms ? c.ms : (tp.type === 'relief' || tp.type === 'vcarve' || (tp.p && tp.p.proj)) ? 400 : 0); }, 0); /* parcours jamais calculé ici (fichier qui vient d'être ouvert) : un relief ou un V-carve est supposé long, donc calculé en tâche de fond */
  if (recomputeAll.boot) { const hit = todo.filter(tp => tpHit(tp, tpSig(tp))); for (const tp of hit) tpRun(tp); todo = todo.filter(tp => !hit.includes(tp)); if (!todo.length) { recomputeDone(); return; } tpRunAsync(todo); return; } /* démarrage : tout en tâche de fond */
  if (est < 350 || typeof requestAnimationFrame !== 'function') { for (const tp of todo) tpRun(tp); recomputeDone(); return; }
  tpRunAsync(todo);
}
let tpLaterT = 0;
function tpLater() { clearTimeout(tpLaterT); tpLaterT = setTimeout(() => { tpLaterT = 0; if (tpManual() || !S.tps.some(t => t.stale)) return; if (drag || TP_BUSY) { tpLater(); return; } recomputeAll.idle = 1; try { recomputeAll(); } finally { recomputeAll.idle = 0; } }, 1500); }
/* parcours pas à jour (⟳, calcul en cours ou données changées) */
const tpPending = () => !!TP_BUSY || S.tps.some(tp => tp.stale || (tp.moves && tp._sig !== tpSig(tp)));
/* recalcule ce qui n'est pas à jour, puis continue (export, fiche de gamme, simulation) */
function tpRecalcThen(then) { clearTimeout(tpLaterT); tpLaterT = 0; recomputeAll.now = 1; try { recomputeAll(); } finally { recomputeAll.now = 0; } const t0 = Date.now(), wait = () => { if (!TP_BUSY) return then(); if (Date.now() - t0 < 300000) setTimeout(wait, 80); }; wait(); }
function tpEnsure(then, what) {
  if (!tpPending()) return then();
  if (!tpManual()) return tpRecalcThen(then);
  notice(trf('Des parcours ne sont pas à jour (⟳) : {w} correspondrait à l’ancien dessin.', { w: what }), [{ t: tr('Recalculer et continuer'), primary: 1, fn: () => tpRecalcThen(then) }, { t: tr('Pas maintenant') }]);
}
/* 2. calculs longs à répétition en mode automatique : proposer (une fois) le recalcul manuel */
const TP_SLOW = [];
function tpSlowNote(tp, ms) {
  if (ms < 1000 || tpManual() || recomputeAll.now || LS.get('copo.tpAsk') === 'no' || tpSlowNote.done) return; const now = Date.now(); TP_SLOW.push(now); while (TP_SLOW.length && now - TP_SLOW[0] > 300000) TP_SLOW.shift(); if (TP_SLOW.length < 3) return; tpSlowNote.done = 1;
  const sec = (ms / 1000).toFixed(1); setTimeout(() => notice(trf('Ce projet est long à recalculer (« {n} » : {s} s après chaque modification). Passer en recalcul manuel ? Les parcours seront alors recalculés quand vous cliquerez sur « Recalculer », et avant l’export du G-code.', { n: tp.name || '', s: LANG === 'fr' ? sec.replace('.', ',') : sec }),
    [{ t: tr('Passer en manuel'), primary: 1, fn: () => { LS.set('copo.tpAuto', 'manual'); const sel = $('#cfgTpAuto'); if (sel) sel.value = 'manual'; tpStaleUi(); toast(tr('Recalcul manuel activé. Vous pouvez revenir en automatique dans Paramètres › Général.')); } }, { t: tr('Non, ne plus proposer'), fn: () => LS.set('copo.tpAsk', 'no') }]), 0);
}
// calcul long : un parcours à la fois, avec une barre de progression ; l'interface reste visible entre deux parcours
/* ---------- calculs en tâche de fond (Web Worker) ----------
   Le travailleur reprend au démarrage, dans ce même script, les fonctions de calcul dont il a besoin (analyse avec lib/acorn.min.js) : un seul code, donc des résultats identiques.
   Si le travailleur ne peut pas démarrer (navigateur, fichier ouvert en local…), tout se calcule comme avant sur le fil principal. */
const WK = { w: null, ready: null, off: false, n: 0, cb: new Map(), sent: new WeakSet() };
const WK_ROOTS = ['computeTP', 'tpSig', 'moveStats', 'simSeg', 'texRun'];
function wkBoot() {
  self.window = self;
  const build = (src, roots) => { /* déclarations de premier niveau utiles aux fonctions de départ, de proche en proche ; const/let deviennent var (initialisation protégée) */
    const ast = acorn.parse(src, { ecmaVersion: 'latest' }), decl = new Map(), order = [];
    const pat = (n, out) => { if (!n) return; if (n.type === 'Identifier') out.push(n.name); else if (n.type === 'ObjectPattern') n.properties.forEach(q => pat(q.value || q.argument, out)); else if (n.type === 'ArrayPattern') n.elements.forEach(q => pat(q, out)); else if (n.type === 'AssignmentPattern') pat(n.left, out); else if (n.type === 'RestElement') pat(n.argument, out); };
    for (const st of ast.body) { const names = []; if ((st.type === 'FunctionDeclaration' || st.type === 'ClassDeclaration') && st.id) names.push(st.id.name); else if (st.type === 'VariableDeclaration') for (const d of st.declarations) pat(d.id, names); const r = { st, names }; order.push(r); for (const n of names) decl.set(n, r); }
    const refs = r => { const o = new Set(); let pv = null; for (const tk of acorn.tokenizer(src.slice(r.st.start, r.st.end), { ecmaVersion: 'latest' })) { if (tk.type.label === 'name' && !(pv && (pv.type.label === '.' || pv.type.label === '?.'))) o.add(tk.value); pv = tk; } return o; };
    /* instructions qui complètent un objet retenu : Object.assign(X, …), Object.defineProperty(X, …), X.p = … (le reste — interface, événements — est ignoré) */
    const tgt = st => { if (st.type !== 'ExpressionStatement') return null; const e = st.expression; if (e.type === 'CallExpression' && e.callee.type === 'MemberExpression' && e.callee.object.name === 'Object' && /^(assign|defineProperty)$/.test(e.callee.property.name) && e.arguments[0] && e.arguments[0].type === 'Identifier') return e.arguments[0].name; if (e.type === 'AssignmentExpression' && e.left.type === 'MemberExpression' && e.left.object.type === 'Identifier') return e.left.object.name; return null; };
    const extra = order.filter(r => !r.names.length && tgt(r.st)), need = new Set(), q = roots.slice();
    for (let more = true; more;) { while (q.length) { const r = decl.get(q.pop()); if (!r || need.has(r)) continue; need.add(r); for (const x of refs(r)) if (decl.has(x)) q.push(x); }
      more = false; for (const r of extra) if (!need.has(r) && need.has(decl.get(tgt(r.st)))) { need.add(r); more = true; for (const x of refs(r)) if (decl.has(x)) q.push(x); } }
    let out = ''; for (const r of order) { if (!need.has(r)) continue; const st = r.st, t = src.slice(st.start, st.end);
      if (!r.names.length) out += 'try { ' + t + ' } catch (e) { }\n';
      else if (st.type === 'FunctionDeclaration') out += t + '\n';
      else if (st.type === 'ClassDeclaration') out += 'var ' + st.id.name + ' = ' + t + ';\n';
      else if (st.type === 'VariableDeclaration') { out += 'var ' + r.names.join(', ') + ';\n'; for (const d of st.declarations) if (d.init) out += 'try { (' + src.slice(d.id.start, d.id.end) + ' = ' + src.slice(d.init.start, d.init.end) + '); } catch (e) { }\n'; } }
    return out; };
  const ops = {
    init(m) { importScripts(...m.libs, m.acorn); self.LDICT = {}; (0, eval)(build(m.src, m.roots)); return true; }, // dictionnaires des langues (hors FR/EN) : reçus avec les tâches (issue #36)
    tp(m) { /* état du projet, langue, grilles de relief (seulement celles qui ont changé) ; le parcours est calculé dans la copie du projet */
      if (m.ld) self.LDICT[m.lang] = m.ld;
      S = m.S; LANG = m.lang; for (const id of Object.keys(relGrid)) if (!m.gridIds.includes(id)) delete relGrid[id];
      for (const id in m.grids) { relGrid[id] = m.grids[id]; relSm.delete(id); } relDirty = true; relCache = null; if (m.meshes) for (const id in m.meshes) relMesh[id] = m.meshes[id]; /* 1.707 : modèles 3D (usinage autour de l'axe) */
      const tp = S.tps.find(t => t.id === m.tid), t0 = performance.now(); computeTP(tp); const r = {}; for (const k of m.keys) r[k] = tp[k]; return { r, ms: performance.now() - t0 }; },
    tex(m) { /* 1.747 (issue 84) : carte d'une texture de relief (images citées par image("…") reçues avec la tâche) */ if (m.imgs) for (const k in m.imgs) TEXIMG.map.set(k, m.imgs[k]); if (typeof S === 'undefined' || !S) S = {}; if (m.images) S.images = m.images;
      const R = texRun(m.src, m.opt); return { f: R.f, nx: R.nx, ny: R.ny, W: R.W, H: R.H, haut: R.haut }; },
    sim(m) { /* segments reçus sous forme compacte (extrémités, outil, face) ; même passage complet que simTo jusqu'à la fin */
      const S3 = { w: m.w, h: m.h, t: m.t, nx: m.nx, ny: m.ny, cx: m.cx, cy: m.cy, ox: m.ox, oy: m.oy, floor: m.floor, H: new Float32Array(m.nx * m.ny), B: new Float32Array(m.nx * m.ny).fill(-m.t), last: null, idx: 0, frac: 0 }, A = m.A, n = m.F.length;
      for (let i = 0; i < n; i++) { const o = i * 6; simSeg(S3, { a: [A[o], A[o + 1], A[o + 2]], b: [A[o + 3], A[o + 4], A[o + 5]], K: m.Ks[m.KI[i]], face: m.F[i] }, 0, 1); }
      return { H: S3.H, B: S3.B }; }
  };
  onmessage = e => { const m = e.data; let r = null, err = null; try { r = ops[m.op](m); } catch (x) { err = (x && (x.stack || x.message)) || String(x); } const tr = r && r.H && r.B ? [r.H.buffer, r.B.buffer] : []; postMessage({ id: m.id, r, err }, tr); };
}
/* bouton « Abandonner » : arrête le travailleur (calcul en tâche de fond), il redémarre au prochain calcul ; la page n'est jamais bloquée */
function wkAbort() { if (!WK.w) return; const cbs = [...WK.cb.values()]; WK.cb.clear(); try { WK.w.terminate(); } catch { } WK.w = null; WK.ready = null; WK.sent = new WeakSet(); TP_BUSY = 0; const bar = document.getElementById('tpProg'); if (bar) bar.hidden = true;
  for (const c of cbs) c.rej(new Error('abort')); BUSY_N = 1; busyOff(); toast(tr('Calcul abandonné : les parcours concernés restent à mettre à jour.')); if (typeof tpStaleUi === 'function') tpStaleUi(); renderTpList(); }
document.getElementById('busyStop').addEventListener('click', wkAbort);
document.getElementById('tpProgStop').addEventListener('click', () => { if (!TP_BUSY) return; TP_BUSY = 0; $('#tpProg').hidden = true; wkAbort(); renderTpList(); tpStaleUi(); });
function wkFail(why) { WK.off = true; WK.ready = null; for (const c of WK.cb.values()) c.rej(new Error(why || 'worker')); WK.cb.clear(); try { WK.w && WK.w.terminate(); } catch { } WK.w = null; }
function wkStart() {
  if (WK.ready || WK.off) return WK.ready;
  try {
    if (typeof Worker !== 'function' || typeof Blob !== 'function' || LS.get('copo.noWorker') === '1') throw 0;
    /* code de COPO donné à la tâche de fond : les scripts de la page dans l'ordre (intégrés, ou fichiers js/ et lang/ relus), sans les bibliothèques */
    const own = [...document.scripts].filter(s => !s.src || /\/(js|lang|data)\/[^/]+\.js(\?|$)/.test(s.src)), libs = [...document.scripts].filter(s => s.src && /clipper|delaunay|vor-wasm|adaptive-wasm/i.test(s.src)).map(s => s.src);
    const srcP = Promise.all(own.map(s => s.src ? fetch(s.src).then(r => { if (!r.ok) throw new Error(s.src + ' : ' + r.status); return r.text(); }) : s.textContent)).then(L => L.join('\n;\n'));
    const url = URL.createObjectURL(new Blob(['(' + wkBoot.toString() + ')();'], { type: 'text/javascript' })), w = new Worker(url); setTimeout(() => URL.revokeObjectURL(url), 30000);
    WK.w = w; WK.ld = new Set(); w.onmessage = e => { const m = e.data, c = WK.cb.get(m.id); if (!c) return; WK.cb.delete(m.id); if (!WK.cb.size) wkIdle(); if (m.err) c.rej(new Error(m.err)); else c.res(m.r); };
    w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); wkFail(e && e.message); };
    WK.ready = new Promise((res, rej) => WK.cb.set(0, { res, rej })); srcP.then(src => w.postMessage({ id: 0, op: 'init', src, libs, acorn: new URL('lib/acorn.min.js', location.href).href, roots: WK_ROOTS }), e => { const c = WK.cb.get(0); WK.cb.delete(0); if (c) c.rej(e); });
    WK.ready.catch(e => { console.warn('COPO : calculs en tâche de fond indisponibles', e && e.message); wkFail(); });
  } catch (e) { WK.off = true; WK.ready = null; }
  return WK.ready;
}
/* envoie une tâche ; rejetée si le travailleur est indisponible (l'appelant calcule alors sur le fil principal) */
/* 1.623 : la tâche de fond s'arrête après une minute sans calcul (≈ 100 Mo rendus) ; elle repart au prochain calcul */
const WK_IDLE = 60000;
function wkIdle() { clearTimeout(WK.idleT); WK.idleT = setTimeout(() => { if (!WK.w || WK.cb.size || TP_BUSY) return wkIdle(); try { WK.w.terminate(); } catch { } WK.w = null; WK.ready = null; WK.sent = new WeakSet(); WK.ld = new Set(); }, WK_IDLE); }
function wkCall(op, data, transfer) { clearTimeout(WK.idleT); const rd = wkStart(); if (!rd) return Promise.reject(new Error('off')); return rd.then(() => new Promise((res, rej) => { if (!WK.w) return rej(new Error('off')); const id = ++WK.n; WK.cb.set(id, { res, rej }); try { WK.w.postMessage({ ...data, id, op }, transfer || []); } catch (e) { WK.cb.delete(id); rej(e); } })); }
/* copie allégée d'un parcours (sans ses résultats) */
const wkStrip = t => { const o = {}; for (const k in t) if (!TPC_K.includes(k) && k !== '_sig') o[k] = t[k]; return o; };
/* calcule un parcours en tâche de fond ; résultat appliqué seulement si ses données n'ont pas changé entre-temps */
// indicateur « calcul en cours » (roue qui tourne) : affiché avant un calcul long, la roue continue de tourner même si la page est occupée
let BUSY_N = 0, BUSY_T = 0;
function busyOn(t, stop) { BUSY_N++; const b = document.getElementById('busyPill'); if (!b) return; b.querySelector('span').textContent = t || tr('Calcul en cours…'); b.querySelector('#busyStop').hidden = !stop; clearTimeout(BUSY_T); b.hidden = false; }
function busyOff() { BUSY_N = Math.max(0, BUSY_N - 1); if (!BUSY_N) { clearTimeout(BUSY_T); BUSY_T = setTimeout(() => { const b = document.getElementById('busyPill'); if (b && !BUSY_N) b.hidden = true; }, 150); } }
function busyRun(t, fn) { busyOn(t); return new Promise(res => requestAnimationFrame(() => setTimeout(() => { try { fn(); } finally { busyOff(); res(); } }, 30))); } // laisse le temps d'afficher la roue avant le calcul
function tpRunWorker(tp) {
  const sig = tpSig(tp), h = tpHit(tp, sig); if (h) { tpRun(tp); return Promise.resolve(); }
  const had = !!tp.moves, par = tp.vclrOf, gridIds = Object.keys(relGrid), grids = {}; for (const id of gridIds) { const g = relGrid[id]; if (g && typeof g === 'object' && !WK.sent.has(g)) grids[id] = g; }
  const S2 = {}; for (const k of ['stock', 'shapes', 'tools', 'images', 'relief', 'layers', 'machine', 'ui', 'meta', 'font', 'guides']) S2[k] = S[k]; S2.tps = S.tps.map(t => t === tp || t.id !== par ? wkStrip(t) : t);
  const pill = !TP_BUSY; if (pill) busyOn(trf('Calcul du parcours « {n} »…', { n: tp.name || '' }), true); const done = () => { if (pill) busyOff(); }; /* pendant « Calcul des parcours : n / t », la barre suffit (pas de roue en plus) */
  const ld = LANG !== 'fr' && LANG !== 'en' && LDICT[LANG] && !(WK.ld || (WK.ld = new Set())).has(LANG) ? LDICT[LANG] : null; if (ld) WK.ld.add(LANG); // dictionnaire envoyé une fois par langue
  const meshes = {}; if (tp.type === 'relief' && tp.p && tp.p.rlAround) for (const it of S.relief.items) { const T = relMesh[it.id]; if (it.kind === 'stl' && T && !WK.sent.has(T)) meshes[it.id] = T; }
  return wkCall('tp', { S: S2, lang: LANG, ld, gridIds, grids, meshes, tid: tp.id, keys: TPC_K.concat(['p', 'toolId', 'face']) }).finally(done).then(res => {
    for (const id in grids) WK.sent.add(grids[id]); for (const id in meshes) WK.sent.add(meshes[id]);
    if (!S.tps.includes(tp)) return;
    if (tpSig(tp) !== sig) { tp.stale = true; if (!tpManual()) tpLater(); return; } /* modifié pendant le calcul : refait plus tard */
    const r = res.r; for (const k of TPC_K) tp[k] = r[k]; tp.toolId = r.toolId; tp.face = r.face; if (tp.vclrOf) tp.p = r.p; else Object.assign(tp.p, r.p);
    const sg = tpSig(tp), o = {}; for (const k of TPC_K) o[k] = tp[k]; const c = TPC.get(tp.id) || { list: [], ms: 0 }; c.ms = res.ms; c.list = [{ sig: sg, r: o }, ...c.list.filter(x => x.sig !== sg)].slice(0, tpKeepN(o)); TPC.set(tp.id, c); tp.stale = false; tp._sig = sg; tpRepApply(tp); if (had) tpSlowNote(tp, c.ms);
  }, e => { if (e && e.message === 'abort') { tp.stale = true; return; } if (e && e.message !== 'off') console.warn('COPO : calcul en tâche de fond impossible, calcul direct', e.message); if (S.tps.includes(tp)) tpRun(tp); });
}
function tpRunAsync(todo) { const run = ++TP_BUSY, bar = $('#tpProg'), tot = todo.reduce((a, tp) => a + Math.max(30, (TPC.get(tp.id) || {}).ms || 300), 0); let done = 0, k = 0; bar.hidden = false;
  const step = () => { if (run !== TP_BUSY) return; if (k >= todo.length) { bar.hidden = true; TP_BUSY = 0; recomputeDone(); return; } const tp = todo[k], w = Math.max(30, (TPC.get(tp.id) || {}).ms || 300);
    $('#tpProgT').textContent = trf('Calcul des parcours : {n} / {t} · {p}', { n: k + 1, t: todo.length, p: tp.name || '' }); bar.querySelector('b').style.width = Math.round(100 * done / tot) + '%'; bar.querySelector('b').style.setProperty('--w', Math.round(100 * w / tot) + '%');
    const next = () => { done += w; k++; renderTpList(); step(); };
    if (!WK.off && S.tps.includes(tp)) { tpRunWorker(tp).then(() => { if (run === TP_BUSY) next(); }); return; } /* en tâche de fond : l'interface reste utilisable */
    requestAnimationFrame(() => setTimeout(() => { if (run !== TP_BUSY) return; if (S.tps.includes(tp)) tpRun(tp); next(); }, 0)); };
  step(); }
function tpAutoUi() { const b = document.getElementById('tpAutoBtn'); if (!b) return; const man = tpManual(); b.classList.toggle('off', man); b.title = tr(man ? 'Recalcul automatique désactivé : cliquer pour le réactiver' : 'Recalcul automatique des parcours : cliquer pour le désactiver (recalcul seulement avec « Recalculer les parcours »)'); b.setAttribute('aria-label', b.title);
  b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 21v-5h-5"/>' + (man ? '<path d="M3 3l18 18" stroke-width="2"/>' : '') + '</svg>'; }
function tpStaleUi() { tpAutoUi(); const n = S.tps.filter(t => t.stale).length, b = $('#tpRecalc'); if (b) { b.classList.toggle('primary', n > 0); b.querySelector('span').textContent = n ? trf('Recalculer les parcours ({n} à mettre à jour)', { n }) : tr('Recalculer tous les parcours'); } const w = $('#gcStale'); if (w) w.hidden = !n; for (const t of ['parcours', 'gcode']) { const tb = document.querySelector('.tabs [data-tab="' + t + '"]'); if (tb) { tb.classList.toggle('stale', n > 0); if (n) tb.title = tr('Des parcours ne sont pas à jour (⟳)'); else tb.removeAttribute('title'); } } }
const fmtTime = m => { const s = Math.round(m * 60); return s >= 3600 ? Math.floor(s / 3600) + ' h ' + String(Math.floor(s % 3600 / 60)).padStart(2, '0') : Math.floor(s / 60) + ' min ' + String(s % 60).padStart(2, '0') + ' s'; };

