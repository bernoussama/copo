// COPO — champs numériques, langue, unités
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// prêt : tout le code de l'application est chargé (les suites asynchrones qui appellent l'interface l'attendent)
let copoReadyGo; const COPO_READY = new Promise(r => { copoReadyGo = r; });
/* 1.681 : fenêtres classiques du navigateur (Paramètres › Général) : sans l'accès direct aux fichiers, que certains Linux refusent (« contient des fichiers système ») */
try { if (localStorage.getItem((window.COPO_TEST ? 'copotest:' : '') + 'copo.noFsa') === '1') for (const k of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) window[k] = undefined; } catch { }
// champs numériques : on accepte la virgule comme le point (les champs « number » refusent l’un ou l’autre selon le navigateur et la langue)
(() => {
  const D = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'), ok = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
  const isFr = () => { try { return LANG === 'fr'; } catch { return true; } };
  const dec = st => { const m = String(st).match(/\.(\d+)/); return m ? m[1].length : 0; };
  // champs marqués data-u (longueur, avance) : affichés dans l'unité choisie, lus et écrits en mm par le reste du code
  const kOf = el => { try { return el.dataset.u ? uK(el.dataset.u) : 1; } catch { return 1; } };
  const fix = el => {
    if (el.dataset.num) return; const v = D.get.call(el); el.dataset.num = '1';
    el.setAttribute('type', 'text'); el.setAttribute('inputmode', 'decimal'); el.setAttribute('autocomplete', 'off'); el.spellcheck = false;
    Object.defineProperty(el, 'type', { get: () => 'number', set: () => { }, configurable: true });
    Object.defineProperty(el, 'value', { get() { const t = D.get.call(this).replace(/\s/g, '').replace(',', '.'); if (!ok.test(t)) return ''; const k = kOf(this); if (k === 1) return t; if (this._uDisp != null && t === this._uDisp) return String(this._uMM); return String(+(+t * k).toFixed(6)); },
      set(x) { let t = x == null ? '' : String(x); if (document.activeElement === this) { const cur = this.value; if (cur === '' ? t === '' || isNaN(+t) || D.get.call(this).trim() !== '' : +cur === +t) return; }
        const k = kOf(this); if (k !== 1 && t !== '' && isFinite(+t)) { const d = String(+(+t / k).toFixed(4)); this._uMM = +t; this._uDisp = d; t = d; } else this._uDisp = null; D.set.call(this, isFr() ? t.replace('.', ',') : t); }, configurable: true });
    Object.defineProperty(el, 'valueAsNumber', { get() { const t = this.value; return t === '' ? NaN : +t; }, set(x) { this.value = x; }, configurable: true });
    el.addEventListener('beforeinput', e => { if (e.data && /[^0-9.,\-+eE*\/xX×÷() ]/.test(e.data)) e.preventDefault(); });
    el.addEventListener('keydown', e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return; e.preventDefault();
      const sa = el.getAttribute('step'), st = sa && sa !== 'any' ? +sa || 1 : 1, mn = el.getAttribute('min'), mx = el.getAttribute('max');
      const k = kOf(el), cur = D.get.call(el).replace(/\s/g, '').replace(',', '.'); // flèches : pas et limites dans l'unité affichée
      let n = (+cur || 0) + (e.key === 'ArrowUp' ? st : -st) * (e.shiftKey ? 10 : 1); if (mn !== null && mn !== '') n = Math.max(+mn, n); if (mx !== null && mx !== '') n = Math.min(+mx, n);
      el.value = +n.toFixed(Math.max(dec(sa || ''), dec(cur))) * k; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    el.addEventListener('blur', () => { const t = el.value; if (t !== '' && D.get.call(el) !== (isFr() ? t.replace('.', ',') : t)) el.value = t; });
    el.value = v;
  };
  // calcul dans les champs : 595-140, 73,694/2, (10+5)*3, 2x12 ; le résultat remplace le calcul à Entrée ou en quittant le champ
  const expr = el => { const t = D.get.call(el).replace(/\s/g, '').replace(/,/g, '.').replace(/[xX×]/g, '*').replace(/÷/g, '/'); return /\d[-+*/]|[*/()]/.test(t) && !ok.test(t) ? t : null; };
  const calc = t => { let i = 0; const num = () => { const m = t.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i); if (!m) throw 0; i += m[0].length; return +m[0]; };
    const fac = () => { const c = t[i]; if (c === '-') { i++; return -fac(); } if (c === '+') { i++; return fac(); } if (c === '(') { i++; const v = sum(); if (t[i] !== ')') throw 0; i++; return v; } return num(); };
    const prod = () => { let v = fac(); while (t[i] === '*' || t[i] === '/') { const o = t[i++], w = fac(); v = o === '*' ? v * w : v / w; } return v; };
    const sum = () => { let v = prod(); while (t[i] === '+' || t[i] === '-') { const o = t[i++], w = prod(); v = o === '+' ? v + w : v - w; } return v; };
    const v = sum(); if (i !== t.length || !isFinite(v)) throw 0; return v; };
  const solve = el => { const t = expr(el); if (t === null) return false; let v; try { v = calc(t); } catch { return false; } const r = String(+v.toFixed(6)); D.set.call(el, isFr() ? r.replace('.', ',') : r); el.dispatchEvent(new Event('input', { bubbles: true })); return true; };
  const numEl = e => e.target && e.target.dataset && e.target.dataset.num ? e.target : null;
  document.addEventListener('input', e => { const el = numEl(e); if (el && expr(el) !== null) e.stopImmediatePropagation(); }, true); // calcul en cours : rien n'est appliqué
  document.addEventListener('keydown', e => { const el = numEl(e); if (el && e.key === 'Enter' && expr(el) !== null && solve(el)) el.dispatchEvent(new Event('change', { bubbles: true })); }, true);
  document.addEventListener('change', e => { const el = numEl(e); if (el && expr(el) !== null) solve(el); }, true);
  document.addEventListener('focusout', e => { const el = numEl(e); if (el && expr(el) !== null && solve(el)) el.dispatchEvent(new Event('change', { bubbles: true })); }, true);
  const scan = r => { if (r.matches && r.matches('input[type=number]')) fix(r); if (r.querySelectorAll) r.querySelectorAll('input[type=number]').forEach(fix); };
  scan(document); new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n); }).observe(document.documentElement, { childList: true, subtree: true });
  window.numFixScan = scan;
})();

'use strict';
// ---------- langue (français d'origine, traduction anglaise par dictionnaire) ----------

const langOf = k => COPO_LANGS.find(l => l.k === k), langOk = k => { const L = langOf(k); return !!L && (!L.file || !!LDICT[k]); };
let LANG = (() => { try { const v = localStorage.getItem('copo.lang'); if (langOk(v)) return v; } catch { } const nav = (navigator.language || 'fr').toLowerCase(), L = COPO_LANGS.find(l => nav.startsWith(l.k)); return L && langOk(L.k) ? L.k : 'en'; })();
const LD = () => (LANG !== 'fr' && LANG !== 'en' && typeof LDICT !== 'undefined' && LDICT[LANG]) || null; /* dictionnaire de la langue chargée (hors français et anglais) */
let trRe = null, trReL = null;
function trBuild() { trReL = LANG; const X = LD();
  const L = '[A-Za-zÀ-ÿŒœ]', isL = c => /[A-Za-zÀ-ÿŒœ]/.test(c), esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const keys = [...new Set(Object.keys(I18N_EN).concat(X ? Object.keys(X.I18N) : []))].filter(k => k.length >= 3 && /[A-Za-zÀ-ÿ]{2}/.test(k)).sort((a, b) => b.length - a.length);
  trRe = new RegExp(keys.map(k => (isL(k[0]) ? '(?<!' + L + ')' : '') + esc(k) + (isL(k[k.length - 1]) ? '(?!' + L + ')' : '')).join('|'), 'g');
}
function tr(s) {
  if (LANG === 'fr' || s == null) return s; s = String(s); if (!/[A-Za-zÀ-ÿ]{2}|\sà\s/.test(s)) return s; // « 2 à 3 × Ø » : à traduire aussi
  const X = LD(), D = X ? X.I18N : null, n = s.replace(/\s+/g, ' ').trim(), hit = D && D[n] !== undefined ? D[n] : I18N_EN[n];
  if (hit !== undefined) return s.match(/^\s*/)[0] + hit + s.match(/\s*$/)[0];
  if (!trRe || trReL !== LANG) trBuild(); return s.replace(trRe, m => D && D[m] !== undefined ? D[m] : I18N_EN[m] !== undefined ? I18N_EN[m] : m).replace(/[«“]\s+/g, '“').replace(/\s+[»”]/g, '”').replace(/[ \u00a0\u202f]([:;!?])(?=\s|$)/g, '$1');
}
const TR_ATTR = ['title', 'aria-label', 'placeholder'], trOrig = new WeakMap(), trSet = new WeakMap(), trAOrig = new WeakMap(), trASet = new WeakMap();
// accord des « (s) » d'après le dernier nombre qui précède (FR : pluriel à partir de 2 ; EN : tout sauf 1)
const trPlur = s => s.indexOf('(') < 0 || (langOf(LANG) || {}).plur === false ? s : s.replace(/([A-Za-zÀ-ÿœ])\((s|es|x)\)/g, (m, c, x, off) => { const ns = s.slice(0, off).match(/(?:^|[\s(])\d+(?:[.,]\d+)?(?=[\s\u00a0\u202f)]|$)/g); if (!ns) return m; const v = parseFloat(ns[ns.length - 1].replace(/[\s(]/g, '').replace(',', '.')); return c + ((LANG === 'en' ? v !== 1 : v >= 2) ? x : ''); });
// typographie : apostrophe ’ et … partout ; en français, espace insécable avant : et », fine avant ; ! ?, après « ; en anglais, point décimal
const trTypo = s => { s = s.replace(/([A-Za-zÀ-ÿœŒ])'(?=[A-Za-zÀ-ÿœŒ])/g, '$1’').replace(/(^|[^.])\.\.\.(?!\.)/g, '$1…');
  return LANG === 'fr' ? s.replace(/ ([:»])/g, '\u00a0$1').replace(/ ([;!?])(?=\s|$|[)»])/g, '\u202f$1').replace(/« /g, '«\u00a0') : s.replace(/(\d),(\d)/g, '$1.$2'); };
const disp = s => trTypo(trPlur(uConv(tr(s)))), trOn = () => true;
for (const P of [CanvasRenderingContext2D.prototype, window.OffscreenCanvasRenderingContext2D && OffscreenCanvasRenderingContext2D.prototype]) if (P) for (const f of ['fillText', 'strokeText', 'measureText']) { const o = P[f]; P[f] = function (t, ...a) { return o.call(this, LANG !== 'fr' && typeof t === 'string' ? t.replace(/(\d),(\d)/g, '$1.$2') : t, ...a); }; } // textes dessinés : point décimal en anglais // le texte d'origine est gardé (trOrig) : changer de langue le retrouve
const trSkip = el => !el || /^(SCRIPT|STYLE|TEXTAREA)$/.test(el.nodeName) || !!(el.closest && el.closest('[data-notr]'));
// data-en : traduction propre à un élément quand le même mot français a deux sens (Annuler = Undo / Cancel)
function trText(n) { if (trSkip(n.parentNode)) return; if (trSet.get(n) === n.data) return; trOrig.set(n, n.data); const ds = n.parentNode.dataset, en = LANG !== 'fr' && ds && ds[LANG], t = en ? en : /^(CODE|KBD|PRE)$/.test(n.parentNode.nodeName) ? uConv(tr(n.data)) : disp(n.data); if (t !== n.data) n.data = t; trSet.set(n, n.data); }
function trAttr(el, a) { if (trSkip(el)) return; const v = el.getAttribute(a); if (v == null) return; const S2 = trASet.get(el) || {}; if (S2[a] === v) return; const O = trAOrig.get(el) || {}; O[a] = v; trAOrig.set(el, O); const t = disp(v); if (t !== v) el.setAttribute(a, t); S2[a] = t; trASet.set(el, S2); }
function trTree(root) {
  if (root.nodeType === 3) return trText(root); if (root.nodeType !== 1 || trSkip(root)) return;
  for (const a of TR_ATTR) if (root.hasAttribute(a)) trAttr(root, a);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n => n.nodeType === 1 && trSkip(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  let n; while ((n = w.nextNode())) { if (n.nodeType === 3) trText(n); else for (const a of TR_ATTR) if (n.hasAttribute(a)) trAttr(n, a); }
}
let trObs = null; const trWatch = () => trObs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: TR_ATTR });
function trStart() {
  trObs = new MutationObserver(recs => { if (!trOn()) return; trObs.disconnect(); for (const r of recs) { if (r.type === 'characterData') trText(r.target); else if (r.type === 'attributes') trAttr(r.target, r.attributeName); else r.addedNodes.forEach(n => { trTree(n); if (n.nodeType === 1) uAttrs(n); }); } trWatch(); });
  uAttrs(document); if (trOn()) trTree(document.body); trWatch(); document.documentElement.lang = (langOf(LANG) || {}).html || LANG; langMarks();
}
function trRestore(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); let n;
  while ((n = w.nextNode())) {
    if (n.nodeType === 3) { if (trOrig.has(n) && trSet.get(n) === n.data) n.data = trOrig.get(n); trSet.delete(n); }
    else { const O = trAOrig.get(n), S2 = trASet.get(n) || {}; if (O) for (const a in O) if (S2[a] === n.getAttribute(a)) n.setAttribute(a, O[a]); trASet.delete(n); }
  }
}
const langLoad = k => new Promise((ok, ko) => { const L = langOf(k); if (!L || !L.file || LDICT[k]) return ok(); const sc = document.createElement('script'); sc.src = L.file; sc.onload = () => LDICT[k] ? ok() : ko(new Error(L.file)); sc.onerror = () => ko(new Error(L.file)); document.head.appendChild(sc); });
async function setLang(l) {
  closeMenus(); if (l === LANG || !langOf(l)) return langMarks();
  try { await langLoad(l); } catch (e) { langMarks(); return toast(tr('Langue indisponible : vérifiez la connexion puis réessayez.')); }
  try { localStorage.setItem('copo.lang', l); } catch { }
  trObs.disconnect(); trRestore(document.body); LANG = l; trRe = null; if (trOn()) trTree(document.body); trWatch();
  document.documentElement.lang = langOf(LANG).html || LANG; langMarks(); gcDirty = true; renderGcode(); setTool(S.ui.tool); draw(); if (typeof kbLabels === 'function') { kbLabels(); kbRender(); }
  toast(langOf(LANG).ok);
}
/* aide aux traducteurs : dans la console, copoLangMissing('zh') donne les textes pas encore traduits (ils s'affichent en anglais) */
window.copoLangMissing = k => { const D = (LDICT[k] || {}).I18N || {}; return Object.keys(I18N_EN).filter(x => D[x] === undefined); };
/* choix de la langue : liste (barre du haut) et menu déroulant (Paramètres), faits d'après COPO_LANGS */
function langUi() {
  const d = document.getElementById('langDrop'); if (d && !d.children.length) d.innerHTML = COPO_LANGS.map(L => '<button data-act="lang" data-lang="' + L.k + '" data-notr lang="' + (L.html || L.k) + '">' + L.name + '</button>').join('');
  const sel = document.getElementById('cfgLang'); if (sel && !sel.options.length) { sel.innerHTML = COPO_LANGS.map(L => '<option value="' + L.k + '" lang="' + (L.html || L.k) + '">' + L.name + '</option>').join(''); sel.onchange = () => setLang(sel.value); }
}
function langMarks() { if (typeof showCurFile === 'function') setTimeout(showCurFile, 0); langUi(); const cur = document.getElementById('langCur'); if (cur) cur.textContent = (langOf(LANG) || {}).short || LANG.toUpperCase(); const sel = document.getElementById('cfgLang'); if (sel) sel.value = LANG; document.querySelectorAll('[data-lfr]').forEach(e => e.textContent = LANG === 'fr' ? e.dataset.lfr : LANG === 'en' ? e.dataset.len : (e.dataset['l' + LANG] || e.dataset.len)); document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('on', b.dataset.lang === LANG)); const g = document.getElementById('guideLink'); if (g) g.href = 'guide.html#' + (LANG === 'fr' ? 'fr' : 'en'); }
// ---------- unités d'affichage (le modèle reste toujours en mm et en mm/min) ----------
const UNIT = (() => { const d = { len: 'mm', feed: 'mm/min', frac: false }; try { return { ...d, ...JSON.parse(localStorage.getItem('copo.units') || '{}') }; } catch { return d; } })();
const uK = u => u === 'feed' ? ({ 'mm/s': 60, 'in/min': 25.4 }[UNIT.feed] || 1) : u === 'len' ? (UNIT.len === 'in' ? 25.4 : 1) : 1;
const uOn = () => UNIT.len !== 'mm' || UNIT.feed !== 'mm/min';
const decSep = s => LANG === 'fr' ? s.replace('.', ',') : s;
function fracIn(v) { const a = Math.abs(v) * 64, n = Math.round(a); if (Math.abs(a - n) > 0.02) return null; const w = Math.floor(n / 64); let r = n % 64, d = 64; while (r && r % 2 === 0) { r /= 2; d /= 2; } return (v < 0 && n ? '-' : '') + (w ? String(w) : '') + (r ? (w ? ' ' : '') + r + '/' + d : (w ? '' : '0')); }
function uNum(mm, kind = 'len', dec, noFrac) {
  const v = mm / uK(kind);
  if (kind === 'feed') return decSep(String(+v.toFixed(UNIT.feed === 'mm/min' ? 0 : 1)));
  if (UNIT.len === 'in') { if (UNIT.frac && !noFrac) { const f = fracIn(v); if (f) return f; } return decSep(String(+v.toFixed(dec == null ? 3 : dec))); }
  return decSep((Math.round(v * 10 ** (dec == null ? 2 : dec)) / 10 ** (dec == null ? 2 : dec)).toFixed(dec == null ? 2 : dec));
}
const uLbl = (kind = 'len') => kind === 'feed' ? UNIT.feed : UNIT.len;
const uTxt = (mm, dec) => uNum(mm, 'len', dec) + ' ' + uLbl();
function uConv(s) {
  if (!uOn() || !s || s.indexOf('mm') < 0) return s;
  const num = x => parseFloat(x.replace(',', '.')), N = '(-?\\d+(?:[.,]\\d+)?)';
  if (UNIT.feed !== 'mm/min') s = s.replace(new RegExp(N + '\\s?mm\\/min', 'g'), (m, a) => uNum(num(a), 'feed') + ' ' + UNIT.feed).replace(/\bmm\/min\b/g, UNIT.feed);
  if (UNIT.len === 'in') {
    s = s.replace(/1 mm \((Maj|Shift)\s?: 10 mm\)/g, '1/16 in ($1: 1/4 in)');
    s = s.replace(new RegExp(N + '\\s?/\\s?' + N + '\\s?mm(?![\\w/²³])', 'g'), (m, x, y) => uNum(num(x)) + ' / ' + uNum(num(y)) + ' in');
    s = s.replace(new RegExp(N + '\\s?×\\s?' + N + '(?:\\s?×\\s?' + N + ')?\\s?mm(?![\\w/²³])', 'g'), (m, a, b, c) => [a, b, c].filter(x => x != null).map(x => uNum(num(x))).join(' × ') + ' in');
    s = s.replace(new RegExp(N + '\\s?mm(?![\\w/²³])', 'g'), (m, a) => uNum(num(a)) + ' in').replace(/\bmm\b(?![\/²³])/g, 'in');
  }
  return s;
}
// champs de saisie marqués data-u="len" ou "feed" : affichés dans l'unité choisie, lus et écrits en mm par le reste du code
const _iv = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
Object.defineProperty(HTMLInputElement.prototype, 'value', {
  configurable: true, enumerable: _iv.enumerable,
  get() { const raw = _iv.get.call(this), u = this.dataset ? this.dataset.u : null; if (!u) return raw; const k = uK(u); if (k === 1 || raw === '') return raw; if (this._uDisp != null && raw === this._uDisp) return String(this._uMM); const n = parseFloat(String(raw).replace(',', '.')); return isFinite(n) ? String(n * k) : raw; },
  set(v) { const u = this.dataset ? this.dataset.u : null; if (!u) return _iv.set.call(this, v); const k = uK(u), n = parseFloat(v); if (k === 1 || v === '' || v == null || !isFinite(n)) { this._uDisp = null; return _iv.set.call(this, v); } const d = String(+(n / k).toFixed(4)); this._uMM = n; this._uDisp = d; _iv.set.call(this, d); }
});
function niceStep(x) { const p = 10 ** Math.floor(Math.log10(x)), m = x / p; return +((m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p).toPrecision(3); }
function uAttrs(root) {
  const list = root.matches && root.matches('input[data-u]') ? [root] : [...(root.querySelectorAll ? root : document).querySelectorAll('input[data-u]')];
  for (const el of list) { if (el.dataset.s0 === undefined) { el.dataset.s0 = el.getAttribute('step') || ''; el.dataset.m0 = el.getAttribute('min') || ''; } const k = uK(el.dataset.u); if (el.dataset.s0 && el.dataset.s0 !== 'any') el.setAttribute('step', k === 1 ? el.dataset.s0 : niceStep(+el.dataset.s0 / k)); if (el.dataset.m0) el.setAttribute('min', k === 1 ? el.dataset.m0 : String(+(+el.dataset.m0 / k).toPrecision(3))); }
}
const GRID_MM = [[0.5, '0,5 mm'], [1, '1 mm'], [5, '5 mm'], [10, '10 mm']], GRID_IN = [[1 / 32, '1/32 in'], [1 / 16, '1/16 in'], [1 / 8, '1/8 in'], [1 / 4, '1/4 in'], [1, '1 in']];
function gridOptions() {
  const sel = document.getElementById('gridStep'); if (!sel) return; const inch = UNIT.len === 'in', L = inch ? GRID_IN.map(([v, t]) => [v * 25.4, t]) : GRID_MM;
  sel.innerHTML = L.map(([v, t]) => '<option value="' + v + '">' + t + '</option>').join('');
  let cur = L.find(([v]) => Math.abs(v - S.ui.gridStep) < 1e-6); if (!cur) { cur = inch ? L[1] : L[1]; S.ui.gridStep = cur[0]; } sel.value = String(cur[0]);
}
function setUnits(nu) {
  const els = [...document.querySelectorAll('input[data-u]')], vals = els.map(el => el.value);
  Object.assign(UNIT, nu); try { localStorage.setItem('copo.units', JSON.stringify(UNIT)); } catch { }
  els.forEach((el, i) => { el.value = vals[i]; }); uAttrs(document); gridOptions();
  trObs.disconnect(); trRestore(document.body); if (trOn()) trTree(document.body); trWatch();
  unitsUi(); renderSel(); renderTools(); renderTpList(); renderGuides(); setTool(S.ui.tool); gcDirty = true; renderGcode(); draw();
  toast(UNIT.len === 'in' ? 'Unités : pouces.' : 'Unités : millimètres.');
}
function unitsUi() {
  const a = document.getElementById('uLen'), b = document.getElementById('uFeed'), c = document.getElementById('uFrac'), g = document.getElementById('mG20');
  if (a) a.value = UNIT.len; if (b) b.value = UNIT.feed; if (c) c.checked = !!UNIT.frac; if (g) g.checked = !!S.machine.g20;
  const fr_ = document.getElementById('uFracRow'), gr = document.getElementById('uG20Row'); if (fr_) fr_.hidden = UNIT.len !== 'in'; if (gr) gr.hidden = UNIT.len !== 'in';
}
const machineEff = () => ({ ...S.machine, g20: !!S.machine.g20 && UNIT.len === 'in' });
/*CORE-START*/
