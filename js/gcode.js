// COPO — G-code et post-processeurs
// Partie de l'application, chargée dans l'ordre par index.html (voir ARCHITECTURE.md).
// ---------- G-code ----------
const ORIGIN_LBL = { tl: 'coin haut gauche', tc: 'milieu haut', tr: 'coin haut droit', ml: 'milieu gauche', mc: 'centre du brut', mr: 'milieu droit', bl: 'coin bas gauche', bc: 'milieu bas', br: 'coin bas droit' };
const originKey = st => st.originXY === 'c' ? 'mc' : (ORIGIN_LBL[st.originXY] ? st.originXY : 'bl');
function originOf(st) { const o = originKey(st), r = o[0], c = o[1]; return [(c === 'l' ? 0 : c === 'c' ? st.w / 2 : st.w) + (+st.offX || 0), (r === 'b' ? 0 : r === 'm' ? st.h / 2 : st.h) + (+st.offY || 0)]; }
function originLabel(st) { const dx = +st.offX || 0, dy = +st.offY || 0; return ORIGIN_LBL[originKey(st)] + (dx || dy ? ' décalé de X ' + nf(dx) + ' Y ' + nf(dy) + ' mm' : ''); }
const nf = v => { const s = (Math.round(v * 1000) / 1000).toFixed(3).replace(/\.?0+$/, ''); return s === '-0' ? '0' : s; };
// post-processeurs : tc = mode de changement d'outil ; m6 = format ; g911 = mode IJ incrémental explicite ; head = ligne de sécurité en tête
// ---------- post-processeurs au format .pp (syntaxe des fichiers Vectric) ----------
const VP_BLOCKS = ['HEADER', 'FOOTER', 'TOOLCHANGE', 'NEW_SEGMENT', 'RAPID_MOVE', 'FIRST_RAPID_MOVE', 'INITIAL_RAPID_MOVE', 'FIRST_FEED_MOVE', 'FEED_MOVE', 'PLUNGE_MOVE', 'RETRACT_MOVE', 'CW_ARC_MOVE', 'CCW_ARC_MOVE', 'FIRST_CW_ARC_MOVE', 'FIRST_CCW_ARC_MOVE', 'FEED_RATE_CHANGE', 'CW_HELICAL_ARC_MOVE', 'CCW_HELICAL_ARC_MOVE', 'FIRST_CW_HELICAL_ARC_MOVE', 'FIRST_CCW_HELICAL_ARC_MOVE', 'PLUNGE_CW_HELICAL_ARC_MOVE', 'PLUNGE_CCW_HELICAL_ARC_MOVE', 'DWELL_MOVE', 'JET_TOOL_ON', 'JET_TOOL_OFF', 'JET_TOOL_POWER'];
function vpParse(txt) {
  const d = { name: '', ext: 'nc', inch: false, rapidPlunge: true, wrap: null, subst: null, eol: '\r\n', ln: { start: 0, inc: 10, max: 999999 }, vars: {}, blocks: {} };
  const codes = s => s.replace(/\[([0-9a-fA-F]{1,3})\]/g, (m, c) => String.fromCharCode(/^\d+$/.test(c) ? +c : parseInt(c, 16)));
  let cur = null;
  for (const raw of String(txt || '').replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line[0] === '+') continue; let m;
    if (line[0] === '"') { const q = /^"(.*)"\s*$/.exec(line); if (cur && q) d.blocks[cur].push(q[1]); continue; }
    if ((m = /^begin\s+(\w+)/i.exec(line))) { cur = m[1].toUpperCase(); d.blocks[cur] = d.blocks[cur] || []; continue; }
    if ((m = /^VAR\s+\w+\s*=\s*\[([^\]]*)\]/i.exec(line))) { const f = m[1].split('|'), k = (f[0] || '').trim().toUpperCase(); if (!k) continue; const fs = String(f[3] || '1.0').trim(), pp = fs.replace(/^\+/, '').split(/[.,]/);
      d.vars[k] = { mode: (f[1] || 'A').trim().toUpperCase() === 'C' ? 'C' : 'A', pre: f[2] || '', dec: +(pp[1] || 0) || 0, pad: /^0\d/.test(pp[0]) ? +pp[0] : 0, mul: f[4] !== undefined && String(f[4]).trim() !== '' ? (+f[4] || 1) : 1, plus: /^\+/.test(fs), comma: /,/.test(fs) }; continue; } /* 1.781 : « +1,3 » (signe toujours écrit, virgule décimale) des posts ArtCAM/Carveco */
    if ((m = /^(\w+)\s*=\s*"?([^"]*)"?\s*$/.exec(line))) { const k = m[1].toUpperCase(), v = m[2].trim();
      if (k === 'POST_NAME') d.name = v; else if (k === 'FILE_EXTENSION') d.ext = v.replace(/[^\w]/g, ''); else if (k === 'UNITS') d.inch = /^inch/i.test(v); else if (k === 'RAPID_PLUNGE_TO_STARTZ') d.rapidPlunge = !/^no/i.test(v); else if (k === 'ROTARY_WRAP_X' || k === 'ROTARY_WRAP_Y') { if (!/^no/i.test(v)) d.wrap = { axis: k.slice(-1), sign: /^-/.test(v) ? -1 : 1, letter: /^-?A$/i.test(v) ? 'A' : /^-?B$/i.test(v) ? 'B' : '' }; } else if (k === 'SUBSTITUTE') d.subst = v; else if (k === 'RAPID_FEED_RATE') d.rapidF = +v || 0; else if (k === 'LINE_ENDING') d.eol = codes(v) || '\r\n';
      else if (k === 'LINE_NUMBER_START') d.ln.start = +v || 0; else if (k === 'LINE_NUMBER_INCREMENT') d.ln.inc = +v || 1; else if (k === 'LINE_NUMBER_MAXIMUM') d.ln.max = +v || 999999; }
  }
  d.ignored = Object.keys(d.blocks).filter(b => !VP_BLOCKS.includes(b));
  d.ok = !!(d.blocks.RAPID_MOVE && (d.blocks.FEED_MOVE || d.blocks.FIRST_FEED_MOVE));
  return d;
}
/* 1.781 : post-processeur ArtCAM / Carveco (.con) → texte .pp que le moteur ci-dessus applique.
   FORMAT = [VAR|@ toujours / # si changé|préfixe|format|échelle] ; blocs START, END, TOOLCHANGE, FIRST_TOOLCHANGE, NEW_SEGMENT_PRE/POST_TOOLCHANGE,
   (FIRST_)RAPID_RATE_MOVE, (FIRST_)FEED_RATE_MOVE, (FIRST_)PLUNGE_RATE_MOVE, RETRACT_MOVE, (FIRST_)CW/CCW_ARC_MOVE, FEED_RATE_CHANGE ; ROTARY_AXIS (variable R = angle) */
function conToPP(txt, fname) {
  const K = {}, F = [], warn = new Set(), add = (k, v) => (K[k] = K[k] || []).push(v);
  for (const raw of String(txt || '').replace(/^\uFEFF/, '').split(/\r?\n/)) { const line = raw.trim(); if (!line || line[0] === ';') continue; let m;
    if ((m = /^FORMAT\s*=\s*\[([^\]]*)\]/i.exec(line))) { F.push(m[1]); continue; }
    if ((m = /^([A-Za-z_0-9]+)\s*=\s*"(.*)"\s*(;.*)?$/.exec(line))) { add(m[1].toUpperCase(), m[2]); continue; }
    if ((m = /^([A-Za-z_0-9]+)\s*=\s*([^;]*)/.exec(line))) add(m[1].toUpperCase(), m[2].trim()); }
  const one = k => (K[k] || [])[0], q = s => '"' + s + '"', out = [];
  const rotA = (one('ROTARY_AXIS') || '').toUpperCase().replace(/[^XY]/g, ''), vars = {};
  for (const f of F) { const a = f.split('|'), k = (a[0] || '').trim().toUpperCase(); if (k) vars[k] = a; }
  const VN = { TOOLDESC: 'TOOLNAME', TOOLDESCU: 'TOOLNAME', TOOL_DB_DESC: 'TOOLNAME', TOOL_DB_DESCU: 'TOOLNAME', FILENAME: 'TP_FILENAME', FILENAMEU: 'TP_FILENAME', PATHNAME: 'PATHNAME', PATHNAMEU: 'PATHNAME', TOOLPATHNAME: 'TOOLPATH_NAME', TOOLPATHNAMEU: 'TOOLPATH_NAME', PARENT_TOOLPATHNAME: 'TOOLPATH_NAME', PARENT_TOOLPATHNAMEU: 'TOOLPATH_NAME', FILEEXTENSION: 'TP_EXT', FILEEXTENSIONU: 'TP_EXT', FILEDIRECTORY: 'TP_DIR', FILEDIRECTORYU: 'TP_DIR', COMMENT: 'FILE_NOTES', COMMENTU: 'FILE_NOTES', XSIZE: 'XLENGTH', YSIZE: 'YLENGTH', ZSIZE: 'ZLENGTH', ZMATERIAL: 'ZLENGTH', ZMATERIAL_TOP: 'ZMAX', ZMATERIAL_BOTTOM: 'ZMIN', SZ: 'SAFEZ' };
  if (rotA) { VN.R = rotA; VN.RH = rotA + 'H'; } else VN.R = 'RADIUS';
  const KNOWN = new Set(['N', 'S', 'F', 'FC', 'FP', 'FR', 'X', 'Y', 'Z', 'XH', 'YH', 'ZH', 'I', 'J', 'IA', 'JA', 'RADIUS', 'SAFEZ', 'T', 'TP', 'TOOLNAME', 'TP_FILENAME', 'PATHNAME', 'TOOLPATH_NAME', 'TP_EXT', 'TP_DIR', 'FILE_NOTES', 'XLENGTH', 'YLENGTH', 'ZLENGTH', 'XMIN', 'XMAX', 'YMIN', 'YMAX', 'ZMIN', 'ZMAX', 'TOOL_DIA', 'TDIA']);
  const tpl = t => { let s = String(t); if (rotA) s = s.replace(new RegExp('\\[' + rotA + '(H?)\\]', 'g'), ''); /* l'axe enroulé ne sort que sous la forme de l'angle R */
    return s.replace(/\[([A-Za-z_0-9]+)\]/g, (m0, v) => { const k = v.toUpperCase(); if (/^\d{1,3}$/.test(k)) return m0; const n = VN[k] || k; if (!KNOWN.has(n)) { warn.add(k); return ''; } return '[' + n + ']'; }); };
  out.push('POST_NAME = ' + q((one('DESCRIPTION') || fname || 'ArtCAM').replace(/"/g, '')));
  out.push('FILE_EXTENSION = ' + q((one('FILE_EXTENSION') || 'nc').replace(/[^\w]/g, '')));
  out.push('UNITS = ' + q(/^inch/i.test(one('UNITS') || '') ? 'INCHES' : 'MM'));
  if (one('END_OF_LINE')) out.push('LINE_ENDING = ' + q(one('END_OF_LINE')));
  for (const [a, b] of [['LINE_NUM_START', 'LINE_NUMBER_START'], ['LINE_NUM_INCREMENT', 'LINE_NUMBER_INCREMENT'], ['LINE_NUM_MAXIMUM', 'LINE_NUMBER_MAXIMUM']]) if (one(a) != null) out.push(b + ' = ' + one(a));
  if (+one('RAPID_FEED_RATE') > 0) out.push('RAPID_FEED_RATE = ' + (+one('RAPID_FEED_RATE')));
  if (rotA) { const r = vars.R, letter = r ? (String(r[2] || '').replace(/[^A-Za-z]/g, '').slice(-1) || 'A').toUpperCase() : 'A'; out.push('ROTARY_WRAP_' + rotA + ' = ' + q(letter)); }
  /* « F[F] » avec une variable modale sans préfixe : la lettre passe dans le préfixe, sinon une ligne sans changement d'avance garderait un « F » seul */
  const allT = Object.entries(K).filter(([k]) => /MOVE|START|END|TOOLCHANGE|SEGMENT/.test(k)).flatMap(([, v]) => v), lift = {};
  for (const [k0, a] of Object.entries(vars)) { if (String(a[1] || '').trim() !== '#' || String(a[2] || '').trim()) continue; const re = new RegExp('([A-Za-z])\\[' + k0 + '\\]', 'gi'), Ls = new Set(); let bare = false;
    for (const t of allT) { let m; re.lastIndex = 0; while ((m = re.exec(t))) Ls.add(m[1].toUpperCase()); if (new RegExp('(^|[^A-Za-z])\\[' + k0 + '\\]', 'i').test(t)) bare = true; }
    if (Ls.size === 1 && !bare) { const Lt = [...Ls][0]; a[2] = Lt; lift[k0] = Lt; } }
  for (const k0 of Object.keys(lift)) for (const k of Object.keys(K)) K[k] = K[k].map(t => typeof t === 'string' ? t.replace(new RegExp('[A-Za-z](\\[' + k0 + '\\])', 'gi'), '$1') : t);
  for (const [k0, a] of Object.entries(vars)) { if (rotA && (k0 === rotA || k0 === rotA + 'H')) continue; const k = VN[k0] || k0; if (!KNOWN.has(k)) continue;
    out.push('VAR ' + k + ' = [' + k + '|' + (String(a[1] || '').trim() === '#' ? 'C' : 'A') + '|' + (a[2] || '') + '|' + String(a[3] || '1.0').trim() + (a[4] !== undefined && String(a[4]).trim() !== '' ? '|' + String(a[4]).trim() : '') + ']'); }
  const blk = (name, lines) => { if (!lines || !lines.length) return; out.push('', 'begin ' + name); for (const t of lines) out.push(q(tpl(t))); };
  const L = k => K[k] && K[k].length ? K[k] : null;
  blk('HEADER', [...(L('START') || []), ...(L('FIRST_TOOLCHANGE') || [])]);
  blk('TOOLCHANGE', L('TOOLCHANGE') || L('NEW_SEGMENT_PRE_TOOLCHANGE') ? [...(L('NEW_SEGMENT_PRE_TOOLCHANGE') || []), ...(L('TOOLCHANGE') || [])] : null);
  blk('NEW_SEGMENT', L('NEW_SEGMENT_POST_TOOLCHANGE'));
  const ff = L('FIRST_FEED_RATE_MOVE') || L('FEED_RATE_MOVE'), rap = L('RAPID_RATE_MOVE') || L('FIRST_RAPID_RATE_MOVE') || ff;
  blk('FIRST_RAPID_MOVE', L('FIRST_RAPID_RATE_MOVE') || (!L('RAPID_RATE_MOVE') ? ff : null)); blk('RAPID_MOVE', rap);
  blk('FIRST_FEED_MOVE', L('FIRST_FEED_RATE_MOVE')); blk('FEED_MOVE', L('FEED_RATE_MOVE') || L('FIRST_FEED_RATE_MOVE'));
  blk('PLUNGE_MOVE', L('FIRST_PLUNGE_RATE_MOVE') || L('PLUNGE_RATE_MOVE')); blk('RETRACT_MOVE', L('RETRACT_MOVE'));
  for (const a of ['CW_ARC_MOVE', 'CCW_ARC_MOVE']) { blk('FIRST_' + a, L('FIRST_' + a)); blk(a, L(a) || L('FIRST_' + a)); }
  blk('FEED_RATE_CHANGE', L('FEED_RATE_CHANGE')); blk('FOOTER', L('END'));
  const notes = []; if (L('AUX_DLL')) notes.push(tr('ce post appelle un programme Windows (AUX_DLL) qui retouche le fichier : cette partie est ignorée')); if (L('ROTARY_A_INDEX')) notes.push(tr('rotations indexées (ROTARY_A_INDEX) ignorées')); if (L('DRILLBANK_ON') || L('DRILLPATTERN_START') || L('DRILLCHANGE')) notes.push(tr('perçage par tête multiple (drill bank) ignoré : les perçages sortent en mouvements simples')); if (L('CCOMP_LEFT')) notes.push(tr('compensation de rayon (G41/G42) ignorée'));
  if (warn.size) notes.push(trf('variables inconnues laissées vides : {v}', { v: [...warn].join(', ') }));
  return { text: '+ ' + tr('Converti par COPO depuis') + ' ' + (fname || 'ArtCAM .con') + '\n' + out.join('\n') + '\n', notes, rotary: rotA || '', centre: /^yes/i.test(one('ROTARY_ORIGIN_IS_CENTRE') || '') };
}
const isConPost = (t, n) => /\.con$/i.test(n || '') || (/^\s*FORMAT\s*=\s*\[/im.test(t) && /^\s*START\s*=/im.test(t) && !/^\s*begin\s+HEADER/im.test(t));
const vpCache = new Map(), vpGet = t => { let d = vpCache.get(t); if (!d) { d = vpParse(t); vpCache.set(t, d); } return d; };
function vpNum(v, sp) { let s = (v * (sp.mul || 1)).toFixed(sp.dec || 0); if (/^-0(\.0*)?$/.test(s)) s = s.slice(1); if (sp.pad) { const neg = s[0] === '-', [i, f] = (neg ? s.slice(1) : s).split('.'); s = (neg ? '-' : '') + i.padStart(sp.pad, '0') + (f !== undefined ? '.' + f : ''); } if (sp.plus && s[0] !== '-') s = '+' + s; if (sp.comma) s = s.replace('.', ','); return s; }
/* .pp : la broche est-elle démarrée ailleurs que dans les blocs JET_ ? (alors JET_ = module laser, à ne pas utiliser pour les fraises, comme Vectric) */
function vpSpindle(B) { return Object.keys(B).some(k => !/^JET_/.test(k) && (B[k] || []).some(t => /\[S\]|\bM0?[34]\b/i.test(t))); }
/* .pp en G-code (et non ShopBot, HPGL…) : on peut y écrire M5 / M0 */
function vpGcodeLike(B) { return Object.values(B).some(b => (b || []).some(t => /(^|[\s\]N0-9])G0?[01](?![0-9])/i.test(t))); }
function makeGcodeVP(tps, tools, stock, M, d) {
  const [ox, oy] = originOf(stock), oz = !(stock.rotary && stock.rotary.on) && stock.originZ === 'bottom' ? +stock.t : 0, U = v => d.inch ? v / 25.4 : v, p = d.inch ? 4 : 3; // 1.585 : rotatif → le Z vient de zA seul (comme le post interne)
  const D0 = (pre, dec, mode) => ({ mode: mode || 'A', pre, dec, pad: 0, mul: 1 });
  const DEF = { N: D0('N', 0), S: D0('S', 0), F: D0('F', 1, 'C'), FC: D0('F', 1, 'C'), FP: D0('F', 1, 'C'), X: D0('X', p, 'C'), Y: D0('Y', p, 'C'), Z: D0('Z', p, 'C'), XH: D0('X', p), YH: D0('Y', p), ZH: D0('Z', p), I: D0('I', p), J: D0('J', p), IA: D0('I', p), JA: D0('J', p), FR: D0('F', 1), RADIUS: D0('R', p), SAFEZ: D0('Z', p), DWELL: D0('P', 2), POWER: D0('', 0), TOOL_DIA: D0('', p), TDIA: D0('', p), XMIN: D0('', p), XMAX: D0('', p), YMIN: D0('', p), YMAX: D0('', p), ZMIN: D0('', p), ZMAX: D0('', p), XLENGTH: D0('', p), YLENGTH: D0('', p), ZLENGTH: D0('', p), WRAP_DIA: D0('', p), X_ORIGIN_POS: D0('', p), Y_ORIGIN_POS: D0('', p) };
  const V = k => d.vars[k] || DEF[k], B = d.blocks, L = [], last = {}; let ln = d.ln.start, ctx = {};
  const RT = stock.rotary || {}, Dw = +stock.t || 0, W = d.wrap, zA = RT.on && RT.z0 === 'axis' ? Dw / 2 : 0, ang = v => W.sign * v / (Math.PI * Dw) * 360;
  const SUB = t => { if (!d.subst) return t; let o = String(t); for (let i = 0; i + 1 < d.subst.length; i += 2) o = o.split(d.subst[i]).join(d.subst[i + 1]); return o; };
  const usesR = Object.values(B).some(b => b.some(t => /\[radius\]/i.test(t)));
  const reset = () => { for (const k of ['X', 'Y', 'Z', 'F', 'FC', 'FP']) delete last[k]; for (const k of Object.keys(last)) if (k[0] === '@') delete last[k]; };
  const val = k => ({ X: () => W && W.axis === 'X' && Dw ? ang(ctx.x) : U(ctx.x), Y: () => W && W.axis === 'Y' && Dw ? ang(ctx.y) : U(ctx.y), Z: () => U(ctx.z + zA), XH: () => 0, YH: () => 0, ZH: () => U(M.safeZ + oz + zA), SAFEZ: () => U(M.safeZ + oz + zA), WRAP_DIA: () => U(Dw), X_ORIGIN_POS: () => U(ox), Y_ORIGIN_POS: () => U(oy), F: () => U(ctx.f || 0), FC: () => U(+ctx.tool.feed || 0), FP: () => U(+ctx.tool.plunge || 0), S: () => rpmClamp(+ctx.tool.rpm || 0), I: () => U(ctx.i || 0), J: () => U(ctx.j || 0), IA: () => U(ctx.ia || 0), JA: () => U(ctx.ja || 0), FR: () => U(d.rapidF || M.rapid || 0), RADIUS: () => U(ctx.r || 0), DWELL: () => +ctx.dwell || 0, POWER: () => +ctx.tool.power || 100, TOOL_DIA: () => U(+ctx.tool.dia || 0), TDIA: () => U(+ctx.tool.dia || 0),
    XMIN: () => U(-ox), XMAX: () => U(stock.w - ox), YMIN: () => U(-oy), YMAX: () => U(stock.h - oy), ZMIN: () => U(oz - stock.t), ZMAX: () => U(oz), XLENGTH: () => U(stock.w), YLENGTH: () => U(stock.h), ZLENGTH: () => U(stock.t) }[k] || (() => null))();
  const rend = t => { let nTok = '', nv = 0, nvOut = 0; const s = t.replace(/\[([^\]]*)\]/g, (m, raw) => { const k = raw.trim().toUpperCase();
      if (k === 'N') { const sp = V('N'); nTok = sp.pre + vpNum(ln, { ...sp, mul: 1 }); return nTok; }
      if (k === 'T') return String(ctx.tool.num || 1);
      if (k === 'TOOLPATH_NAME') return SUB(ctx.tpName || ''); if (k === 'TP_FILENAME') return SUB((S.meta && S.meta.name) || 'copo'); if (k === 'TP') return String(ctx.prevT || ''); if (k === 'TP_EXT') return d.ext; if (k === 'PATHNAME') return SUB(((S.meta && S.meta.name) || 'copo') + (d.ext ? '.' + d.ext : '')); if (k === 'TP_DIR') return ''; if (k === 'TOOLPATHS_OUTPUT') return SUB(list.map(o => o.tp.name).join(', ')); if (k === 'TOOLS_USED') return SUB([...new Set(list.map(o => o.tool.name))].join(', ')); if (k === 'FILE_NOTES') return SUB((S.meta && (S.meta.notes || S.meta.material)) || ''); if (k === 'TOOLPATH_NOTES') return SUB((ctx.tp && ctx.tp.notes) || ''); if (k === 'TOOLNAME' || k === 'TOOL_NAME') return SUB(ctx.tool.name || ''); if (k === 'Z_ORIGIN') return stock.originZ === 'bottom' ? 'Table Surface' : 'Material Surface'; if (k === 'XY_ORIGIN') return SUB(typeof originLabel === 'function' ? originLabel(stock) : ''); if (k === 'DATE') { const t = new Date(); return String(t.getDate()).padStart(2, '0') + '/' + String(t.getMonth() + 1).padStart(2, '0') + '/' + t.getFullYear(); } if (k === 'TIME') { const t = new Date(); return String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); }
      const sp = V(k); if (sp) { const v = val(k); if (v === null) return ''; nv++; const str = vpNum(v, sp), pre = W && W.letter && Dw && (k === W.axis || k === W.axis + 'H') ? sp.pre.replace(/[A-Za-z](?=[^A-Za-z]*$)/, W.letter) : sp.pre, mk = /^[A-Za-z]+$/.test(String(pre).trim()) ? '@' + String(pre).trim().toUpperCase() : k; if (sp.mode === 'C' && last[mk] === str) return ''; last[mk] = str; if (mk !== k) last[k] = str; nvOut++; return pre + str; } // valeur modale suivie par lettre écrite (F de coupe et F de plongée partagent la même avance machine)
      if (/^\d{1,3}$/.test(raw)) return String.fromCharCode(+raw); if (/^[0-9a-f]{1,2}$/i.test(raw) && /\d/.test(raw)) return String.fromCharCode(parseInt(raw, 16));
      return m; });
    return { s, core: nTok ? s.split(nTok).join('') : s, n: !!nTok, empty: nv > 0 && nvOut === 0 }; };
  let lastCore = null, footF = null; const emit = (b, mv) => { for (const t of ((b === 'FOOTER' && footF) || B[b] || [])) { if (t === '') { L.push(''); lastCore = null; continue; } const r = rend(t); if (!r.core.trim()) continue; if (mv && (r.core === lastCore || r.empty)) continue; L.push(r.s); lastCore = r.core; if (r.n) { ln += d.ln.inc; if (ln > d.ln.max) ln = d.ln.start; } } }; // mv : mouvement identique au précédent (machine sans Z) non répété
  const spin = vpSpindle(B); const arcsOK = M.arcs !== false && !(stock.rotary && stock.rotary.on && d.wrap) && (B.CW_ARC_MOVE || B.FIRST_CW_ARC_MOVE) && (B.CCW_ARC_MOVE || B.FIRST_CCW_ARC_MOVE);
  const list = tps.map(tp => ({ tp, tool: tools.find(t => t.id === tp.toolId) })).filter(o => o.tool && o.tp.moves && o.tp.moves.length); if (!list.length) return '';
  ctx = { tool: list[0].tool, tp: list[0].tp, tpName: list[0].tp.name, f: +list[0].tool.feed || 0, x: 0, y: 0, z: M.safeZ + oz };
  emit('HEADER'); reset();
  let vOrg = null; let lastTool = null, lastFace = null, prev = null, pos = null, first = true;
  const pick = (k, b) => B[k] ? k : b;
  if (tps._zone && vpGcodeLike(B) && M.comments !== false) for (const t of zoneNote(stock, tps._zone)) L.push('(' + String(typeof tr === 'function' ? tr(t) : t).replace(/[()]/g, '') + ')'); /* zones (issue 58) */
  for (const { tp, tool } of list) {
    ctx.tool = tool; ctx.tpName = tp.name; ctx.tp = tp; const fc = tp.face === 2 ? 2 : 1;
    if (tp._org !== undefined && tp._org !== vOrg && vpGcodeLike(B)) { const code = orgCode(stock, tp._org), nm = orgName(stock, tp._org), cmt = t => { if (M.comments !== false) L.push('(' + String(typeof tr === 'function' ? tr(t) : t).replace(/[()]/g, '') + ')'); }; /* origines de travail (issue 58) */
      if (code) { cmt(gcF('Origine {o} : {c}', { o: nm, c: code })); L.push(code); } else if (vOrg !== null || tp._org !== '') { if (lastTool !== null) L.push('M5'); cmt(gcF('ORIGINE {o} : placer la fraise sur cette origine, refaire X0 Y0 (et Z0 si besoin) puis reprendre', { o: nm })); L.push('M0'); if (lastTool !== null && spin) L.push('S' + Math.round(+tool.rpm || 0) + ' M3'); }
      vOrg = tp._org; pos = null; prev = null; lastCore = null; }
    if (lastTool !== null) { if (tool.id !== lastTool || fc !== lastFace) { const pt = tools.find(t => t.id === lastTool); ctx.prevT = pt ? pt.num || 1 : ''; if (B.TOOLCHANGE) emit('TOOLCHANGE'); else if (vpGcodeLike(B)) { /* .pp sans changement d'outil (Vectric ferait un fichier par outil) : arrêt broche et pause */
        L.push('M5'); if (M.comments !== false) L.push('(' + String(typeof tr === 'function' ? tr('Changer l’outil') : 'Changer l’outil').replace(/[()]/g, '') + ' : T' + (tool.num || 1) + ' ' + String(tool.name || '').replace(/[()]/g, '') + ')'); L.push('M0'); lastCore = null;
        if (spin && !(B.NEW_SEGMENT || []).some(t => /\[S\]|\bM0?3\b/i.test(t))) L.push('S' + Math.round(+tool.rpm || 0) + ' M3'); emit('NEW_SEGMENT'); } else emit('NEW_SEGMENT'); reset(); } else emit('NEW_SEGMENT'); prev = null; }
    lastTool = tool.id; lastFace = fc;
    const moves = dropTiny(mergeLines(arcsOK ? fitArcs(tp.moves, 0.015) : tp.moves, gcTolTp(M, tp))); let jetOn = false, jetTool = null;
    const jet = on => { if (!(B.JET_TOOL_ON || B.JET_TOOL_OFF) || spin) return; if (on && !jetOn) { emit('JET_TOOL_ON'); if (jetTool !== tool.id) { emit('JET_TOOL_POWER'); jetTool = tool.id; } jetOn = true; } else if (!on && jetOn) { emit('JET_TOOL_OFF'); jetOn = false; } };
    const one = (m, x, y, z) => {
      const xyS = pos && Math.hypot(x - pos[0], y - pos[1]) < 1e-6, dz = pos ? z - pos[2] : 0; let blk;
      if (m.g === 2 || m.g === 3) { const hx = Math.abs(dz) > 1e-6, H = m.g === 2 ? 'CW_HELICAL_ARC_MOVE' : 'CCW_HELICAL_ARC_MOVE', useH = hx && (B[H] || B['FIRST_' + H] || B['PLUNGE_' + H]), k = (m.g === 2 ? 'cw' : 'ccw') + (useH ? 'h' : ''), A = useH ? H : m.g === 2 ? 'CW_ARC_MOVE' : 'CCW_ARC_MOVE';
        blk = useH && dz < 0 && B['PLUNGE_' + H] ? 'PLUNGE_' + H : prev === k && m.f === ctx.fSeq ? pick(A, 'FIRST_' + A) : pick('FIRST_' + A, A); if (!B[blk]) blk = pick(A, pick('FIRST_' + A, 'PLUNGE_' + A)); prev = k; ctx.fSeq = m.f;
        ctx.i = m.i; ctx.j = m.j; const cx = pos[0] + m.i, cy = pos[1] + m.j; ctx.ia = cx; ctx.ja = cy; const r = Math.hypot(m.i, m.j); let sw = Math.atan2(y - cy, x - cx) - Math.atan2(pos[1] - cy, pos[0] - cx); if (m.g === 2) sw = -sw; sw = ((sw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); ctx.r = !usesR && sw > Math.PI + 1e-9 ? -r : r; }
      else if (m.g === 0) { blk = xyS && dz > 0 && B.RETRACT_MOVE ? 'RETRACT_MOVE' : first && B.INITIAL_RAPID_MOVE ? 'INITIAL_RAPID_MOVE' : prev !== 'rapid' && B.FIRST_RAPID_MOVE ? 'FIRST_RAPID_MOVE' : 'RAPID_MOVE'; prev = 'rapid'; ctx.f = d.rapidF || M.rapid; }
      else if (xyS && dz < 0 && B.PLUNGE_MOVE) { blk = 'PLUNGE_MOVE'; prev = 'plunge'; }
      else if (xyS && dz > 0 && B.RETRACT_MOVE) { blk = 'RETRACT_MOVE'; prev = 'retract'; }
      else { blk = prev === 'feed' && m.f === ctx.fSeq ? pick('FEED_MOVE', 'FIRST_FEED_MOVE') : pick('FIRST_FEED_MOVE', 'FEED_MOVE'); prev = 'feed'; ctx.fSeq = m.f; }
      jet(m.g !== 0);
      if (m.g !== 0 && m.f) { if (B.FEED_RATE_CHANGE && m.f !== ctx.fOut) { ctx.f = m.f; emit('FEED_RATE_CHANGE'); ctx.fOut = m.f; } ctx.f = m.f; ctx.lastFeed = m.f; }
      ctx.x = x; ctx.y = y; ctx.z = z; emit(blk, true); pos = [x, y, z]; first = false;
    };
    for (const m of moves) {
      if (m.g === 4) { if (B.DWELL_MOVE) { ctx.dwell = m.p; emit('DWELL_MOVE'); } continue; }
      const x = m.x - ox, y = m.y - oy, z = m.z + oz;
      if (m.g === 0 && !d.rapidPlunge && pos && z < pos[2] - 1e-7 && Math.hypot(x - pos[0], y - pos[1]) < 1e-6) { one({ ...m, g: 1, f: +tool.plunge || m.f || 0 }, x, y, z); continue; } // pas de descente en rapide
      if ((m.g === 0 || m.g === 1) && pos && Math.abs(x - pos[0]) < 1e-7 && Math.abs(y - pos[1]) < 1e-7 && Math.abs(z - pos[2]) < 1e-7) continue;
      if ((m.g === 2 || m.g === 3) && !pos) { one({ ...m, g: 1 }, x, y, z); continue; }
      if ((m.g === 2 || m.g === 3) && Math.hypot(x - pos[0], y - pos[1]) < 1e-6) { // cercle complet : deux demi-arcs (le format R ne le permet pas d'un coup)
        const cx = pos[0] + m.i, cy = pos[1] + m.j, mx = 2 * cx - pos[0], my = 2 * cy - pos[1], mz = (pos[2] + z) / 2; one({ ...m, i: cx - pos[0], j: cy - pos[1] }, mx, my, mz); one({ ...m, i: cx - mx, j: cy - my }, x, y, z); continue; }
      if ((m.g === 2 || m.g === 3) && usesR) { const cx = pos[0] + m.i, cy = pos[1] + m.j, r = Math.hypot(m.i, m.j), a0 = Math.atan2(pos[1] - cy, pos[0] - cx); let sw = Math.atan2(y - cy, x - cx) - a0; if (m.g === 2) sw = -sw; sw = ((sw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        if (sw > Math.PI + 1e-9) { const am = a0 + (m.g === 2 ? -1 : 1) * sw / 2, mx = cx + r * Math.cos(am), my = cy + r * Math.sin(am), mz = (pos[2] + z) / 2; one({ ...m, i: cx - pos[0], j: cy - pos[1] }, mx, my, mz); one({ ...m, i: cx - mx, j: cy - my }, x, y, z); continue; } }
      one(m, x, y, z);
    }
    jet(false);
  }
  reset(); lastCore = null; ctx.f = ctx.lastFeed || +ctx.tool.feed || 0; if (M.endHome === false && B.FOOTER) footF = B.FOOTER.filter(t => !/\[(XH|YH)\]/.test(t) || /\[(ZH|SAFEZ)\]/.test(t)); /* sans retour à l'origine XY : lignes qui ne font que revenir en XH YH retirées */ emit('FOOTER');
  return L.join(d.eol) + d.eol;
}
const POSTS = {
  grbl: { label: "GRBL (pause M0 au changement d'outil)", short: 'GRBL', tc: 'pause', g911: false, ext: 'nc' },
  grblhal: { label: "grblHAL (pause M0 au changement d'outil, cycles de perçage)", short: 'grblHAL', tc: 'pause', g911: false, cyc: true, ext: 'nc' },
  fluidnc: { label: "FluidNC (pause M0 au changement d'outil)", short: 'FluidNC', tc: 'pause', g911: false, ext: 'nc' },
  grblm6: { label: "GRBL (T… M6 au changement d'outil : gSender, CNCjs)", short: 'GRBL M6', tc: 'm6', m6: 'T{T} M6', g911: false, ext: 'nc' }, // pour un logiciel d'envoi qui intercepte M6 (GRBL seul refuse M6 : erreur 20)
  gsender: { label: "gSender (GRBL, T… M6 au changement d'outil)", short: 'gSender', tc: 'm6', m6: 'T{T} M6', g911: false, ext: 'nc' }, // gSender intercepte M6 : pause, palpage du Z ou capteur fixe selon ses réglages
  grblm: { label: 'GRBL manuel (G53 + pause à chaque outil)', short: 'GRBL G53', tc: 'manual', g911: false, ext: 'nc' },
  carbide: { label: 'Carbide Motion (Shapeoko, Nomad)', short: 'Carbide Motion', tc: 'm6', m6: 'M6 T{T}', g911: false, ext: 'nc' },
  onefinity: { label: 'Onefinity / Buildbotics', short: 'Onefinity', tc: 'm6', m6: 'M6 T{T}', g911: false, ext: 'nc' },
  linuxcnc: { label: 'LinuxCNC (T… M6)', short: 'LinuxCNC', tc: 'm6', m6: 'T{T} M6', g911: true, cyc: true, ext: 'ngc', head: 'G40 G49 G80' },
  mach3: { label: 'Mach3 / Mach4', short: 'Mach3/4', tc: 'm6', m6: 'T{T} M6', g911: true, cyc: true, ext: 'tap', head: 'G40 G49 G80' },
  uccnc: { label: 'UCCNC', short: 'UCCNC', tc: 'm6', m6: 'T{T} M6', g911: true, cyc: true, ext: 'tap', head: 'G40 G49 G80' },
  masso: { label: 'MASSO', short: 'MASSO', tc: 'm6', m6: 'T{T} M6', g911: true, cyc: true, ext: 'nc', head: 'G40 G49 G80' },
  custom: { label: 'Personnalisé', short: 'Personnalisé', tc: 'custom', g911: false, ext: 'nc' },
  // autres contrôleurs CNC (d'après le comportement des post-processeurs Fusion 360 de ces commandes)
  estlcam: { label: 'Estlcam', short: 'Estlcam', tc: 'm6', m6: 'M6 (Outil {T})', g911: false, ext: 'nc', group: 'hob' },
  tinyg: { label: 'TinyG / g2core', short: 'TinyG', tc: 'm6', m6: 'T{T} M6', g911: false, ext: 'gcode', group: 'hob' },
  wincnc: { label: 'WinCNC (CAMaster…)', short: 'WinCNC', tc: 'm6', m6: 'T{T}', g911: false, cyc: true, ext: 'tap', group: 'hob' },
  winpcnc: { label: 'WinPC-NC', short: 'WinPC-NC', tc: 'm6', m6: 'T{T} M6', g911: false, ext: 'nc', group: 'hob' },
  stepcraft: { label: 'Stepcraft (UCCNC)', short: 'Stepcraft', tc: 'm6', m6: 'T{T} M6', g911: true, cyc: true, ext: 'nc', head: 'G40 G49 G80', group: 'hob' },
  // famille ISO type Fanuc : %, O…, T… M6, G43 H…, G54, G28, arrosage, point décimal toujours écrit
  haas: { label: 'Haas NGC (Next Generation Control)', short: 'Haas NGC', tc: 'iso', g911: false, cyc: true, ext: 'nc', group: 'iso', iso: { o: 5, endY: true } },
  haaspre: { label: 'Haas (commande classique, avant NGC)', short: 'Haas', tc: 'iso', g911: false, cyc: true, ext: 'nc', group: 'iso', iso: { o: 5, endY: true } },
  fanuc: { label: 'Fanuc (0i, 30i…)', short: 'Fanuc', tc: 'iso', g911: false, cyc: true, ext: 'nc', group: 'iso', iso: { o: 4, up: true } },
  robodrill: { label: 'Fanuc Robodrill', short: 'Robodrill', tc: 'iso', g911: false, cyc: true, ext: 'nc', group: 'iso', iso: { o: 4, up: true } },
  makino: { label: 'Makino (Fanuc Professional)', short: 'Makino', tc: 'iso', g911: false, cyc: true, ext: 'nc', group: 'iso', iso: { o: 4, up: true } },
  yasnac: { label: 'Yasnac', short: 'Yasnac', tc: 'iso', g911: false, cyc: true, ext: 'nc', group: 'iso', iso: { o: 4, up: true } },
  meldas: { label: 'Mitsubishi Meldas', short: 'Meldas', tc: 'iso', g911: false, cyc: true, ext: 'nc', group: 'iso', iso: { o: 4 } },
  syntec: { label: 'Syntec (SYIL…)', short: 'Syntec', tc: 'iso', g911: false, cyc: true, ext: 'nc', group: 'iso', iso: { o: 4 } },
  hurco: { label: 'Hurco WinMax (programme ISO)', short: 'Hurco ISO', tc: 'iso', g911: false, cyc: true, ext: 'hnc', group: 'iso', iso: { o: 4 } },
  centroid: { label: 'Centroid (Acorn, M400…)', short: 'Centroid', tc: 'iso', g911: false, cyc: true, ext: 'nc', group: 'iso', iso: { o: 4 } },
  fadal: { label: 'Fadal', short: 'Fadal', tc: 'iso', g911: false, cyc: true, ext: 'nc', group: 'iso', iso: { o: 4 } },
  heid: { label: 'Heidenhain TNC (Klartext)', short: 'Heidenhain', tc: 'heid', g911: false, cyc: false, ext: 'h', group: 'tnc' },
};
const ISO_DEF = { o: 1000, cool: '', ret: 'g28', m1: false, pre: false, n: false }; // options d'un programme ISO (machine.isoOpt)
const CUSTOM_POST = () => ({ head: '{UNITS} G90 G17 G94\nG0 Z{SAFEZ}', tc: 'M5\nT{T} M6\nS{S} M3\nG4 P3', foot: 'M5\nG0 X0 Y0\nM30', ext: 'nc', g911: false });
// machines au format .pp intégrées (définitions COPO réécrites d'après le comportement de chaque machine)
/* VPOSTS : dans data/post-processeurs.js (1.739) */
for (const [k, t] of Object.entries(VPOSTS)) { const d = vpParse(t); POSTS['vp_' + k] = { label: d.name, short: d.name.replace(/\s*\(\*\.\w+\)\s*$/, ''), tc: 'vp', vp: t, ext: d.ext, group: 'vp' }; }
const vpUserList = () => { try { const a = JSON.parse(LS.get('copo.vposts') || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const postOf = M => { if (M.post && String(M.post).startsWith('vpu:') && M.vpText) { const d = vpGet(M.vpText); return { label: M.vpName || d.name || 'Post-processeur importé', short: (M.vpName || d.name || 'Importé').replace(/\s*\(\*\.\w+\)\s*$/, ''), tc: 'vp', vp: M.vpText, ext: d.ext, group: 'vpu' }; } return POSTS[M.post] || POSTS.grbl; };
/* ligne de retour à l'origine XY en fin de programme (« G0 X0 Y0 », « G00 X0. Y0. »…), retirée si la machine est réglée pour rester au-dessus de la pièce */
const isHomeXY = l => /^\s*(N\d+\s+)?G0?0\s+X-?0(\.0*)?\s+Y-?0(\.0*)?\s*$/i.test(String(l));
/* ---- suivre la surface palpée : Z corrigé d'après la dernière grille de palpage du projet (onglet Usiner › Palper une surface) ---- */
function probeGrid() { const L = typeof S !== 'undefined' && S.probe && S.probe.grids ? S.probe.grids : []; for (let k = L.length - 1; k >= 0; k--) { const g = L[k]; if (g && g.z && g.z.filter(v => v != null).length >= 4) return g; } return null; }
function gridFilled(g) { const Z = g.z.map(v => v == null ? null : +v), n = g.nx; for (let it = 0; it < g.nx + g.ny && Z.some(v => v == null); it++) { const C = Z.slice(); for (let k = 0; k < Z.length; k++) if (Z[k] == null) { const i = k % n, j = (k - i) / n, nb = [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < g.ny).map(([a, b]) => C[b * n + a]).filter(v => v != null); if (nb.length) Z[k] = nb.reduce((a, b) => a + b, 0) / nb.length; } } return Z.map(v => v == null ? 0 : v); }
function gridAt(g, Z, x, y) { const u = Math.max(0, Math.min(g.nx - 1, (x - g.x0) / (g.dx || 1))), v = Math.max(0, Math.min(g.ny - 1, (y - g.y0) / (g.dy || 1))), i = Math.min(g.nx - 2, Math.floor(u)), j = Math.min(g.ny - 2, Math.floor(v)), a = u - i, b = v - j, n = g.nx;
  return (Z[j * n + i] * (1 - a) + Z[j * n + i + 1] * a) * (1 - b) + (Z[(j + 1) * n + i] * (1 - a) + Z[(j + 1) * n + i + 1] * a) * b; }
function gridOut(g, x, y) { const e = 0.5; return x < g.x0 - e || y < g.y0 - e || x > g.x0 + (g.nx - 1) * g.dx + e || y > g.y0 + (g.ny - 1) * g.dy + e; }
/* trajets coupés en petits segments ; sous le dessus du brut : Z + (surface − surface à l'origine pièce) ; au-dessus (dégagements) : décalés du plus haut écart, jamais plus bas */
function followMoves(mv, g, ox, oy) { const Z = gridFilled(g), ref = gridAt(g, Z, ox, oy), dzAt = (x, y) => gridAt(g, Z, x, y) - ref, dzMax = Math.max(0, ...Z.map(v => v - ref)), seg = Math.max(0.3, Math.min(g.dx, g.dy) / 4), out = [], cyc = new Map(); let p = null, outN = 0;
  const put = (m, x, y, z) => { const below = z < -1e-6, d = below ? dzAt(x, y) : Math.max(dzMax, dzAt(x, y)); if (below && gridOut(g, x, y)) outN++; out.push({ ...m, g: m.g === 0 ? 0 : 1, x, y, z: z + d }); };
  for (const m of mv) {
    if (m.cy) { let c = cyc.get(m.cy); if (!c) { const d = dzAt(m.cy.x, m.cy.y); c = { ...m.cy, zb: m.cy.zb + d, r: m.cy.r + Math.max(d, 0) }; cyc.set(m.cy, c); } out.push({ ...m, cy: c, z: m.z + dzMax }); p = [m.x, m.y, m.z]; continue; }
    if (m.g === 4 || m.x == null) { out.push(m); continue; }
    if (!p || m.g === 0) { put(m, m.x, m.y, m.z); p = [m.x, m.y, m.z]; continue; }
    let pts; if ((m.g === 2 || m.g === 3) && m.i != null) { const cx = p[0] + m.i, cy = p[1] + m.j, r = Math.hypot(m.i, m.j), a0 = Math.atan2(p[1] - cy, p[0] - cx); let a1 = Math.atan2(m.y - cy, m.x - cx), da = a1 - a0; if (m.g === 3 && da <= 1e-9) da += 2 * Math.PI; if (m.g === 2 && da >= -1e-9) da -= 2 * Math.PI; const n = Math.max(2, Math.ceil(Math.abs(da) * r / seg)); pts = []; for (let k = 1; k <= n; k++) { const a = a0 + da * k / n; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), p[2] + (m.z - p[2]) * k / n]); } }
    else { const L = Math.hypot(m.x - p[0], m.y - p[1]), n = Math.max(1, Math.ceil(L / seg)); pts = []; for (let k = 1; k <= n; k++) pts.push([p[0] + (m.x - p[0]) * k / n, p[1] + (m.y - p[1]) * k / n, p[2] + (m.z - p[2]) * k / n]); }
    for (const q of pts) put(m, q[0], q[1], q[2]); p = [m.x, m.y, m.z]; }
  out.outN = outN; return out; }
function makeGcode(tps, tools, stock, M, faceMode) {
  { const P0 = postOf(M); if (P0.vp && stock.rotary && stock.rotary.on && tps.some(t => t.moves && t.moves.some(m => m.a !== undefined))) { const g = makeGcode(tps, tools, stock, { ...M, post: 'grbl' }, faceMode); return typeof g === 'string' ? '(Faces indexees : post-processeur Vectric remplace par GRBL : il ne sait pas ecrire A bloque + axe lateral)\n' + g : g; } /* 1.714 */
    if (P0.vp) return makeGcodeVP(tps, tools, stock, M, vpGet(P0.vp)); if (P0.tc === 'heid') return makeHeid(tps, tools, stock, M); }
  const RT = stock.rotary || {}, ROT = !!RT.on && +stock.t > 0, Dw = +stock.t || 0, angA = v => { const t = nf(v / (Math.PI * Dw) * 360); return postOf(M).tc === 'iso' && !/\./.test(t) ? t + '.' : t; };
  const [ox, oy] = originOf(stock), oz = ROT ? (RT.z0 === 'axis' ? Dw / 2 : 0) : stock.originZ === 'bottom' ? stock.t : 0;
  const KU = M.g20 ? 1 / 25.4 : 1, nx0 = v => M.g20 ? (v2 => { const t = (Math.round(v2 * 10000) / 10000).toFixed(4).replace(/\.?0+$/, ''); return t === '-0' ? '0' : t; })(v * KU) : nf(v), fF = v => M.g20 ? nf(v / 25.4) : Math.round(v), UL = M.g20 ? ' in' : ' mm';
  const ISO = postOf(M).tc === 'iso', IS = postOf(M).iso || {}, ISOP = { ...ISO_DEF, ...(M.isoOpt || {}) }, nx = v => { const t = nx0(v); return ISO && !/\./.test(t) ? t + '.' : t; }; // ISO : X10. et non X10 (sinon 0,010 mm sur Fanuc)
  const RET = () => ISOP.ret === 'g53' ? ['G53 G0 Z0.'] : ['G28 G91 Z0.', 'G90'];
  const RL = M.rotL === 'B' ? 'B' : 'A', cX = v => ROT && RT.axis === 'y' ? RL + angA(v) : 'X' + nx(v), cY = v => ROT && RT.axis !== 'y' ? RL + angA(v) : 'Y' + nx(v); // axe rotatif : la coordonnée enroulée sort en angle A (degrés)
  const L = [], cm = t => { if (!M.comments) return; let c = String(typeof tr === 'function' ? tr(t) : t).replace(/[()]/g, ''); if (ISO) { c = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, ' '); if (IS.up) c = c.toUpperCase(); } L.push('(' + c + ')'); };
  cm('COPO FAO 2D'); if (ROT) cm('Cylindre L ' + nx(RT.axis === 'y' ? stock.h : stock.w) + ' x D ' + nx(Dw) + UL + ' (feuille deroulee ' + nx(stock.w) + ' x ' + nx(stock.h) + ')'); else cm('Brut ' + nx(stock.w) + ' x ' + nx(stock.h) + ' x ' + nx(stock.t) + UL);
  cm('Origine XY : ' + originLabel(stock) + ' - Z0 : ' + (ROT ? (RT.z0 === 'axis' ? 'axe du cylindre' : 'surface du cylindre') : stock.originZ === 'bottom' ? 'table' : 'dessus du brut'));
  if (tps._zone) for (const t of zoneNote(stock, tps._zone)) cm(t); /* zones (issue 58) */
  const FL = stock.flip === 'y' ? "l'axe Y (gauche - droite)" : "l'axe X (haut - bas)", has2 = tps.some(t => t.face === 2), has1 = tps.some(t => t.face !== 2);
  if (has2 && !has1) cm('FACE 2 (dessous) - piece retournee autour de ' + FL + ', origine refaite au meme point');
  else if (has1 && has2) cm('Double face : face 1 puis pause M0 pour retourner la piece autour de ' + FL);
  const TC = !ISO && ['none', 'pause', 'cmd'].includes(M.tcMode) ? M.tcMode : null, tcCmd = tool => TC === 'pause' ? String(M.tcPause || 'M0') : TC === 'cmd' ? String(M.tcA ?? 'T') + (M.tcN !== false ? (tool.num || 1) : '') + String(M.tcB ?? ' M6') : ''; // changement d'outil choisi dans la machine (sinon celui du post-processeur)
  const PP = postOf(M), MAN = PP.tc === 'manual', CUS = PP.tc === 'custom', CP = { ...CUSTOM_POST(), ...(M.custom || {}) }, G53 = M.tcOn ? 'G53 G0 Z' + nx(M.tcZ === undefined || M.tcZ === '' ? -10 : +M.tcZ) : 'G0 Z' + nx(M.safeZ + oz); // G53 seulement si activé dans la machine (sinon Z de sécurité)
  const tpl = (t, tool) => String(t || '').replace(/\{(\w+)\}/g, (m, k) => { const v = { UNITS: M.g20 ? 'G20' : 'G21', SAFEZ: nx(M.safeZ + oz), TCZ: nx(M.tcZ === undefined || M.tcZ === '' ? -10 : +M.tcZ), T: tool ? (tool.num || 1) : '', S: tool ? rpmClamp(tool.rpm || 0) : '', D: tool && tool.dia ? nx(tool.dia) : '', TOOL: tool ? String(tool.name).replace(/[()]/g, '') : '' }[k]; return v === undefined ? m : v; }).split('\n').filter(x => x.trim() !== '' && (M.tcOn || !/G53/i.test(x))); // sans G53 activé, les lignes G53 des modèles sont retirées
  if (MAN) cm('Changement manuel : remontee en ' + G53 + ' puis pause M0 avant chaque outil');
  const PS = { m: 'stay', ...(M.posS || {}) }, PE = { m: 'stay', ...(M.posE || {}) }, PF = { m: M.endHome !== false ? 'zero' : 'stay', ...(M.posF || {}) };
  const posL = P => { const n = k => P[k] === '' || P[k] == null || isNaN(+P[k]) ? null : +P[k], x = n('x'), y = n('y'); let z = n('z'); const sz = M.safeZ + oz, o = [];
    if (P.m === 'zero') o.push('G0 ' + cX(0) + ' ' + cY(0));
    else if (P.m === 'g28' || P.m === 'g30') { const g = P.m === 'g28' ? 'G28' : 'G30'; o.push('G91 ' + g + ' Z0', 'G90', g); }
    else if (P.m === 'mach') { if (z !== null) o.push('G53 G0 Z' + nx(z)); const xy = (x !== null ? ' X' + nx(x) : '') + (y !== null ? ' Y' + nx(y) : ''); if (xy) o.push('G53 G0' + xy); }
    else if (P.m === 'work') { if (z !== null) z += oz; /* 1.584 : Z compté au-dessus du dessus du brut, comme le Z de sécurité (avant : Z pièce brut, Z10 dans le brut avec l'origine Z sur la table) */ const xy = (x !== null ? ' ' + cX(x) : '') + (y !== null ? ' ' + cY(y) : ''); if (z !== null && z > sz) o.push('G0 Z' + nx(z)); if (xy) o.push('G0' + xy); if (z !== null && z < sz) o.push('G0 Z' + nx(z)); } // Z = Z de sécurité : la fraise y est déjà
    return o; };
  const posGo = (P, t) => { const o = posL(P); if (!o.length) return; if (P.m !== 'work' && P.m !== 'zero') cm(t); L.push(...o); st = { g: null, x: null, y: null, z: null, f: null }; };
  if (ISO) { L.push('G90 G94 G17 G40 G49 G80'); L.push(M.g20 ? 'G20' : 'G21'); L.push(...RET()); } else if (CUS) L.push(...tpl(CP.head)); else { L.push((M.g20 ? 'G20' : 'G21') + ' G90 G17 G94' + (PP.head ? ' ' + PP.head : '')); }
  if (M.arcs !== false && !ROT && (CUS ? CP.g911 : PP.g911)) L.push('G91.1');
  if (ROT) cm('Axe rotatif : ' + (RT.axis === 'y' ? 'X' : 'Y') + ' enroule en ' + RL + ' - diametre ' + nx(Dw) + UL + ' - Z0 ' + (RT.z0 === 'axis' ? 'sur l axe' : 'a la surface'));
  if (!MAN && !CUS && !ISO) L.push('G0 Z' + nx(M.safeZ + oz));
  let curOrg = null, curCode = null; let lastTool = null, curFace = null, flipTool = null, st = { g: null, x: null, y: null, z: null, f: null }, pendH = null, pendS = 0; // ISO : approche G54 + G43 H au premier mouvement après T… M6
  const CYC = M.cycles === undefined ? !!PP.cyc : !!M.cycles; let inCyc = false, lastCy = null; const endCyc = () => { if (inCyc) { L.push('G80'); inCyc = false; lastCy = null; st.g = null; } };
  for (const tp of tps) {
    const tool = tools.find(t => t.id === tp.toolId); if (!tool || !tp.moves || !tp.moves.length) continue;
    const fc = tp.face === 2 ? 2 : 1;
    if (tp._org !== undefined && tp._org !== curOrg) { const code = orgCode(stock, tp._org), nm = orgName(stock, tp._org); /* origines de travail (issue 58) */
      if (code) { if (curOrg !== null && (st.z === null || nx(st.z) !== nx(M.safeZ + oz))) L.push('G0 Z' + nx(M.safeZ + oz)); cm(gcF('Origine {o} : {c}', { o: nm, c: code })); L.push(code); curCode = code; }
      else if (curOrg !== null || tp._org !== '') { L.push(MAN ? G53 : 'G0 Z' + nx(M.safeZ + oz)); if (lastTool !== null) { L.push('M5'); flipTool = lastTool; lastTool = null; } cm(gcF('ORIGINE {o} : placer la fraise sur cette origine, refaire X0 Y0 (et Z0 si besoin) puis reprendre', { o: nm })); L.push('M0'); curCode = null; }
      curOrg = tp._org; st = { g: null, x: null, y: null, z: null, f: null }; }
    if (curFace !== null && fc !== curFace) { L.push(MAN ? G53 : 'G0 Z' + nx(M.safeZ + oz)); L.push('M5'); flipTool = lastTool; L.push('G0 X0 Y0'); cm('RETOURNER LA PIECE autour de ' + FL + ', refaire X0 Y0 Z0 puis reprendre'); L.push('M0'); lastTool = null; st = { g: null, x: null, y: null, z: null, f: null }; }
    if (curFace !== fc) { if (!ROT) cm(fc === 2 ? '=== FACE 2 (dessous) ===' : '=== FACE 1 (dessus) ==='); curFace = fc; }
    if (lastTool !== tool.id) {
      if (MAN) {
        if (tool.id === flipTool) cm('Outil : ' + tool.name + ' (inchange)');
        else { if (lastTool !== null) L.push('M5'); L.push(G53); if (lastTool !== null) posGo(PE, "Position de fin d'outil"); cm("Mettre l'outil : " + tool.name + (tool.dia ? ' D' + nx(tool.dia) : '') + ' - refaire le zero Z puis reprendre'); if (!TC) L.push('M0'); else if (TC !== 'none') L.push(tcCmd(tool)); }
        st = { g: null, x: null, y: null, z: null, f: null };
      } else if (lastTool !== null) { if (st.z === null || nx(st.z) !== nx(M.safeZ + oz)) L.push('G0 Z' + nx(M.safeZ + oz)); if (ISO) { if (ISOP.cool) L.push('M9'); L.push('M5'); L.push(...RET()); if (ISOP.m1) L.push('M1'); } else L.push('M5'); st.z = M.safeZ + oz; st.g = 0; if (!ISO) posGo(PE, "Position de fin d'outil"); }
      if (MAN) { }
      else if (TC) { cm((TC === 'pause' && lastTool !== null ? "Changer d'outil : " : 'Outil : ') + tool.name); if (TC === 'cmd' || (TC === 'pause' && lastTool !== null)) L.push(tcCmd(tool)); }
      else if (CUS) { cm('Outil : ' + tool.name); L.push(...tpl(CP.tc, tool)); }
      else if (ISO) { cm('Outil : ' + tool.name + (tool.dia ? ' D' + nx(tool.dia) : '')); L.push('T' + (tool.num || 1) + ' M6');
        if (ISOP.pre) { const k = tps.indexOf(tp); for (const t2 of tps.slice(k + 1)) { const n2 = tools.find(x => x.id === t2.toolId); if (n2 && t2.moves && t2.moves.length && n2.id !== tool.id) { L.push('T' + (n2.num || 1)); break; } } }
        pendH = tool.num || 1; pendS = rpmClamp(tool.rpm || 0); st = { g: null, x: null, y: null, z: null, f: null }; }
      else if (PP.tc === 'pause') { cm((lastTool === null ? 'Outil : ' : "Changer d'outil : ") + tool.name); if (lastTool !== null) L.push('M0'); }
      else { cm('Outil : ' + tool.name); L.push(PP.m6.replace('{T}', tool.num || 1)); }
      if (!ISO) { const zs = 'G0 Z' + nx(M.safeZ + oz); let li = L.length - 1; while (li >= 0 && /^\s*[(;]/.test(L[li])) li--; if (L[li] !== zs) L.push(zs); st = { g: 0, x: null, y: null, z: M.safeZ + oz, f: null }; } // nouvel outil : d'abord au Z de sécurité (après le changement, la fraise peut être basse : zéro Z refait, déplacements à la main), avant tout déplacement en X Y
      if (!ISO) posGo(PS, "Position de depart de l'outil");
      if ((!CUS || TC) && !ISO) { L.push('S' + rpmClamp(tool.rpm || 0) + ' M3'); L.push('G4 P3'); }
      lastTool = tool.id; flipTool = null;
    }
    cm('Parcours : ' + tp.name);
    const PG = tp.p && tp.p.follow && !ROT && tp.face !== 2 ? probeGrid() : null, FM = PG ? followMoves(tp.moves, PG, ox, oy) : null; if (PG) { cm('Suit la surface palpée « ' + PG.name + ' » (zéro Z à faire sur la pièce en X0 Y0)'); if (FM.outN) cm('ATTENTION : ' + FM.outN + ' point(s) hors de la zone palpée (surface prolongée à plat)'); }
    /* 1.714 (issue 122) : faces indexées : A bloqué (m.a, angle déroulé), les deux axes linéaires libres ; le latéral est compté depuis le plan de l'axe (pas d'origine) */
    const IDX = ROT && tp.moves.some(m => m.a !== undefined), AY = RT.axis === 'y'; let aCur = null; if (IDX) { cm('Faces indexees : ' + RL + ' bloque sur chaque face, ' + (AY ? 'X' : 'Y') + '0 = plan de l axe de rotation'); st = { ...st, g: null, x: null, y: null, a: null }; }
    for (const m of dropTiny(mergeLines(FM || (M.arcs === false || ROT ? tp.moves : fitArcs(tp.moves, 0.015)), gcTolTp(M, tp)))) {
      if (IDX) { if (m.g === 4) { L.push('G4 P' + (ISO ? Math.round(m.p * 1000) : nf(m.p))); continue; } if (m.a !== undefined) aCur = m.a; if (aCur === null || m.x == null) continue;
        const x = AY ? m.x : m.x - ox, y = AY ? m.y - oy : m.y, z = m.z + oz, aw = RL + angA(aCur - (AY ? ox : oy)), w = [];
        if (pendH !== null) { L.push('G0 G90 ' + (curCode || 'G54') + ' X' + nx(x) + ' Y' + nx(y) + ' ' + aw); L.push('S' + pendS + ' M3'); L.push('G43 H' + String(pendH).padStart(2, '0') + ' Z' + nx(M.safeZ + oz)); if (ISOP.cool) L.push(ISOP.cool); st = { g: 0, x, y, z: M.safeZ + oz, f: null, a: aw }; pendH = null; }
        if (st.a !== aw && st.a != null) { const zs = Math.max(st.z === null ? -Infinity : st.z, M.safeZ + oz); if (st.z === null || st.z < zs - 1e-6) { L.push('G0 Z' + nx(zs)); st.z = zs; } L.push('G0 ' + aw); st.a = aw; st.g = 0; } /* rotation seule, toujours au Z de sécurité */
        if (st.g !== m.g) w.push('G' + m.g);
        if (st.x === null || nx(x) !== nx(st.x)) w.push('X' + nx(x)); if (st.y === null || nx(y) !== nx(st.y)) w.push('Y' + nx(y)); if (st.a !== aw) w.push(aw); if (st.z === null || nx(z) !== nx(st.z)) w.push('Z' + nx(z));
        if (!w.length || (w.length === 1 && w[0][0] === 'G')) continue; if (m.g === 1 && st.f !== m.f && m.f) { w.push('F' + fF(m.f)); st.f = m.f; }
        L.push(w.join(' ')); st = { ...st, g: m.g, x, y, z, a: aw }; continue; }
      if (pendH !== null && m.g !== 4) { const X = (m.cy ? m.cy.x : m.x) - ox, Y = (m.cy ? m.cy.y : m.y) - oy, Zs = M.safeZ + oz; L.push('G0 G90 ' + (curCode || 'G54') + ' ' + cX(X) + ' ' + cY(Y)); L.push('S' + pendS + ' M3'); L.push('G43 H' + String(pendH).padStart(2, '0') + ' Z' + nx(Zs)); if (ISOP.cool) L.push(ISOP.cool); st = { g: 0, x: X, y: Y, z: Zs, f: null }; pendH = null; }
      if (CYC && m.cy) {
        if (m.cy === lastCy) continue;
        const c = m.cy, zc = M.clearZ + oz;
        if (!inCyc) { const X = c.x - ox, Y = c.y - oy; if (st.x === null || nx(st.x) !== nx(X) || nx(st.y) !== nx(Y)) L.push('G0 X' + nx(X) + ' Y' + nx(Y)); if (st.z === null || nx(st.z) !== nx(zc)) L.push('G0 Z' + nx(zc)); }
        L.push((inCyc ? '' : 'G98 ') + (c.q > 0 ? 'G83' : c.p > 0 ? 'G82' : 'G81') + ' ' + cX(c.x - ox) + ' ' + cY(c.y - oy) + ' Z' + nx(c.zb + oz) + ' R' + nx(c.r + oz) + (c.q > 0 ? ' Q' + nx(c.q) : c.p > 0 ? ' P' + (ISO ? Math.round(c.p * 1000) : nf(c.p)) : '') + ' F' + fF(c.f));
        inCyc = true; lastCy = c; st = { ...st, g: null, x: c.x - ox, y: c.y - oy, z: zc, f: c.f }; continue;
      }
      endCyc();
      if (m.g === 4) { L.push('G4 P' + (ISO ? Math.round(m.p * 1000) : nf(m.p))); continue; }
      const x = m.x - ox, y = m.y - oy, z = m.z + oz, w = [];
      if (m.g === 2 || m.g === 3) { w.push('G' + m.g, cX(x), cY(y)); if (st.z === null || nx(z) !== nx(st.z)) w.push('Z' + nx(z)); w.push('I' + nx(m.i), 'J' + nx(m.j)); if (st.f !== m.f) { w.push('F' + fF(m.f)); st.f = m.f; } L.push(w.join(' ')); st = { ...st, g: m.g, x, y, z }; continue; }
      if (m.g === 0 && st.x === null && st.z === null) { L.push('G0 ' + cX(x) + ' ' + cY(y)); L.push('G0 Z' + nx(z)); st = { ...st, g: 0, x, y, z }; continue; }
      if (st.g !== m.g) w.push('G' + m.g);
      if (st.x === null || nx(x) !== nx(st.x)) w.push(cX(x));
      if (st.y === null || nx(y) !== nx(st.y)) w.push(cY(y));
      if (st.z === null || nx(z) !== nx(st.z)) w.push('Z' + nx(z));
      if (w.length === 1 && w[0][0] === 'G') continue;
      if (!w.length) continue;
      if (m.g === 1 && st.f !== m.f && m.f) { w.push('F' + fF(m.f)); st.f = m.f; }
      L.push(w.join(' ')); st = { ...st, g: m.g, x, y, z };
    }
    endCyc(); if (IDX) st = { g: null, x: null, y: null, z: st.z, f: st.f, a: null };
    if (ROT && !IDX) { const kc = RT.axis === 'y' ? 'x' : 'y', C = Math.PI * Dw, c = st[kc]; if (c != null && Math.abs(c) > C * 1.01) { const c2 = c - Math.round(c / C) * C, nT = Math.round(Math.abs(c - c2) / C); /* 1.775 : spirale, filetage : A a fait plusieurs tours ; on le remet modulo 360 (décalage d'un nombre entier de tours : A0 reste au même endroit) */
      if (ISO) cm('A apres ' + nT + ' tours : reglez l axe ' + RL + ' en rotatif modulo 360, sinon il les deroule au parcours suivant');
      else { const zs = Math.max(st.z === null ? -Infinity : st.z, M.safeZ + oz); if (st.z === null || st.z < zs - 1e-6) { L.push('G0 Z' + nx(zs)); st.z = zs; } cm('Remise de ' + RL + ' modulo 360 (' + nT + ' tours) : evite de les derouler'); L.push('G92 ' + RL + angA(c2)); st = { ...st, [kc]: c2 }; } } }
  }
  if (st.z === null || nx(st.z) !== nx(M.safeZ + oz)) L.push('G0 Z' + nx(M.safeZ + oz));
  if (ISO) { if (ISOP.cool) L.push('M9'); L.push('M5'); L.push(...RET()); if (M.endHome !== false) { if (ISOP.ret === 'g53') L.push(IS.endY ? 'G53 G0 Y0.' : 'G53 G0 X0. Y0.'); else L.push(IS.endY ? 'G28 G91 Y0.' : 'G28 G91 X0. Y0.', 'G90'); } L.push('M30');
    const on = Math.max(1, Math.min(IS.o === 5 ? 99999 : 9999, Math.round(+ISOP.o || 1000))); let k = 0; const B = ISOP.n ? L.map(x => /^[(%]/.test(x) ? x : 'N' + (10 + 5 * k++) + ' ' + x) : L;
    return ['%', ...(IS.o ? ['O' + String(on).padStart(IS.o, '0')] : []), ...B, '%'].join('\n') + '\n'; }
  if (CUS) { const F = tpl(CP.foot).filter(l => PF.m === 'zero' || !isHomeXY(l)); if (PF.m !== 'zero' && PF.m !== 'stay') { let k = F.findIndex(l => /\bM0?(30|2)\b/i.test(l)); if (k < 0) k = F.length; const o = posL(PF); if (o.length) F.splice(k, 0, ...(M.comments ? ['(Position de fin du programme)'] : []), ...o); } L.push(...F); }
  else { L.push('M5'); if (MAN) L.push(G53); if (PF.m === 'zero') L.push('G0 ' + cX(0) + ' ' + cY(0)); else posGo(PF, 'Position de fin du programme'); L.push('M30'); }
  return L.join('\n') + '\n';
}
/* Heidenhain TNC, dialogue Klartext (.h) : programme GRBL de COPO réécrit en blocs L, CC, C, CP, TOOL CALL (1.364) */
function makeHeid(tps, tools, stock, M) {
  const RT = stock.rotary || {}, ROT = !!RT.on && +stock.t > 0, oz = ROT ? (RT.z0 === 'axis' ? (+stock.t || 0) / 2 : 0) : stock.originZ === 'bottom' ? +stock.t : 0, [ox, oy] = originOf(stock);
  const PF = { m: M.endHome !== false ? 'zero' : 'stay', ...(M.posF || {}) };
  const g = makeGcode(tps, tools, stock, { ...M, post: 'grbl', tcMode: 'cmd', tcA: 'T', tcN: true, tcB: ' M6', cycles: false, g20: false, posS: { m: 'stay' }, posE: { m: 'stay' }, posF: ['zero', 'stay', 'work', 'mach'].includes(PF.m) ? PF : { m: 'zero' } });
  const f3 = v => { const t = (Math.round(v * 1000) / 1000).toFixed(3).replace(/\.?0+$/, ''); return (t === '-0' || t === '0' ? '+0' : (v > 0 ? '+' : '') + t); };
  const asc = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, ' ').trim();
  const name = (asc((typeof S !== 'undefined' && S.meta && S.meta.name) || 'COPO').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'COPO').slice(0, 20);
  const O = [], c = { x: null, y: null, z: null, a: null, b: null, g: 0 }; let tool = null, pendM = [], started = false, lastM = false, skipDwell = false;
  const curZ = () => c.z === null ? M.safeZ + oz : c.z;
  const push = (t, motion) => { O.push(t); lastM = !!motion; };
  const mNow = m => { if (lastM && !/ M\d+$/.test(O[O.length - 1])) O[O.length - 1] += ' M' + m; else push('L Z' + f3(curZ()) + ' R0 FMAX M' + m, false); };
  const takeM = () => { const s = pendM.length ? ' M' + pendM.join(' M') : ''; pendM = []; return s; };
  for (const raw of g.split('\n')) {
    const ln = raw.trim(); if (!ln) continue;
    if (/^\(.*\)$/.test(ln)) { if (M.comments !== false) push('; ' + asc(ln.slice(1, -1)), false); continue; }
    const W = {}; for (const [, k, v] of ln.toUpperCase().matchAll(/([A-Z])\s*([-+]?[0-9.]+)/g)) { if (k === 'G' || k === 'M') (W[k] = W[k] || []).push(+v); else W[k] = +v; }
    const G = W.G || [], Mm = W.M || [];
    if (G.includes(4)) { if (skipDwell) { skipDwell = false; continue; } push('CYCL DEF 9.0 DWELL TIME', false); push('CYCL DEF 9.1 DWELL' + f3(W.P || 0).replace('+', ' '), false); continue; }
    skipDwell = false;
    if (W.T !== undefined && Mm.includes(6)) { tool = W.T; continue; }
    if (W.S !== undefined) { const s = Math.round(W.S); if (tool !== null) { push('TOOL CALL ' + tool + ' Z S' + s, false); tool = null; started = true; push('L Z' + f3(M.safeZ + oz) + ' R0 FMAX', true); c.z = M.safeZ + oz; } }
    for (const m of Mm) { if (m === 3 || m === 4 || m === 7 || m === 8) { if (lastM && O[O.length - 1].startsWith('L Z') && !/ M\d+$/.test(O[O.length - 1])) O[O.length - 1] += ' M' + m; else pendM.push(m); skipDwell = m === 3 || m === 4; } else if (m === 0 || m === 1) push(m === 1 ? 'STOP M1' : 'STOP', false); else if (m === 5 || m === 9) mNow(m); }
    if (Mm.some(m => m === 30 || m === 2)) { mNow(30); continue; }
    if (G.some(v => v >= 17 && v <= 21) || G.includes(90) || G.includes(94) || G.includes(91.1)) { if (W.X === undefined && W.Y === undefined && W.Z === undefined) continue; }
    const mot = G.find(v => v === 0 || v === 1 || v === 2 || v === 3); if (mot !== undefined) c.g = mot;
    const has = ['X', 'Y', 'Z', 'A', 'B'].some(k => W[k] !== undefined); if (!has) continue;
    if (!started && !G.includes(53)) { for (const k of ['x', 'y', 'z', 'a', 'b']) if (W[k.toUpperCase()] !== undefined) c[k] = W[k.toUpperCase()]; continue; } // avant le premier TOOL CALL : rien n'est envoyé
    const M91 = G.includes(53) ? ' M91' : '';
    const nx = W.X ?? c.x, ny = W.Y ?? c.y, nz = W.Z ?? c.z;
    if ((c.g === 2 || c.g === 3) && !M91) {
      const cx = c.x + (W.I || 0), cy = c.y + (W.J || 0), dr = c.g === 2 ? 'DR-' : 'DR+', fs = W.F !== undefined ? ' F' + Math.round(W.F) : '';
      push('CC X' + f3(cx) + ' Y' + f3(cy), false);
      const full = f3(nx) === f3(c.x) && f3(ny) === f3(c.y), dz = nz - c.z;
      if (full || Math.abs(dz) > 0.0005) {
        let a0 = Math.atan2(c.y - cy, c.x - cx), a1 = Math.atan2(ny - cy, nx - cx), sw = (a1 - a0) * 180 / Math.PI;
        if (c.g === 3) { while (sw <= 0.0005) sw += 360; } else { while (sw >= -0.0005) sw -= 360; }
        if (full) sw = c.g === 3 ? 360 : -360;
        push('CP IPA' + f3(sw) + (Math.abs(dz) > 0.0005 ? ' IZ' + f3(dz) : '') + ' ' + dr + ' R0' + fs + takeM(), true);
      } else push('C X' + f3(nx) + ' Y' + f3(ny) + ' ' + dr + ' R0' + fs + takeM(), true);
      c.x = nx; c.y = ny; c.z = nz; continue;
    }
    let w = 'L'; for (const k of ['X', 'Y', 'Z', 'A', 'B']) if (W[k] !== undefined) w += ' ' + k + f3(W[k]);
    w += c.g === 0 || M91 ? ' R0 FMAX' : ' R0' + (W.F !== undefined ? ' F' + Math.round(W.F) : ''); // F modal, FMAX non modal (le F reste valable)
    push(w + M91 + takeM(), true);
    if (!M91) for (const k of ['x', 'y', 'z', 'a', 'b']) if (W[k.toUpperCase()] !== undefined) c[k] = W[k.toUpperCase()];
  }
  const x0 = -ox, y0 = -oy, H = [];
  H.push('BEGIN PGM ' + name + ' MM');
  if (!ROT) { H.push('BLK FORM 0.1 Z X' + f3(x0) + ' Y' + f3(y0) + ' Z' + f3(oz - (+stock.t || 0))); H.push('BLK FORM 0.2 X' + f3(x0 + (+stock.w || 0)) + ' Y' + f3(y0 + (+stock.h || 0)) + ' Z' + f3(oz)); }
  const all = [...H, ...O, 'END PGM ' + name + ' MM'];
  return all.map((l, i) => i + ' ' + l).join('\n') + '\n';
}
/* 1.602 : temps avec l'accélération de la machine (mm/s²) : vitesse limitée aux jonctions (déviation de jonction 0,01 mm, comme GRBL) puis rampes trapézoïdales
   sur chaque segment ; sans accélération (0) : à avance pleine, comme avant */
function moveStats(moves, rapid, acc) { if (!(acc > 0)) return moveStatsFlat(moves, rapid);
  const a = acc, jd = 0.01, seg = []; let t = 0, cut = 0, px = null, py, pz;
  const flush = () => { const n = seg.length; if (!n) return; const ve = new Float64Array(n + 1); /* ve[k] : vitesse à l'entrée du segment k ; arrêt au début et à la fin */
    for (let k = 1; k < n; k++) { const A = seg[k - 1], B = seg[k], cs = -(A.ux * B.ux + A.uy * B.uy + A.uz * B.uz); let v = Math.min(A.v, B.v); if (cs > 0.999999) v = 0; else if (cs > -0.999999) { const sn = Math.sqrt(0.5 * (1 - cs)); v = Math.min(v, Math.sqrt(a * jd * sn / (1 - sn))); } ve[k] = v; }
    for (let k = n - 1; k >= 0; k--) ve[k] = Math.min(ve[k], Math.sqrt(ve[k + 1] * ve[k + 1] + 2 * a * seg[k].d));
    for (let k = 0; k < n; k++) ve[k + 1] = Math.min(ve[k + 1], Math.sqrt(ve[k] * ve[k] + 2 * a * seg[k].d));
    for (let k = 0; k < n; k++) { const { d, v } = seg[k], v0 = ve[k], v1 = ve[k + 1], vp = Math.sqrt((2 * a * d + v0 * v0 + v1 * v1) / 2);
      if (vp <= v) t += ((vp - v0) + (vp - v1)) / a; else t += (v - v0) / a + (v - v1) / a + (d - (v * v - v0 * v0) / (2 * a) - (v * v - v1 * v1) / (2 * a)) / v; }
    seg.length = 0; };
  for (const m of moves) { if (m.g === 4) { flush(); t += (m.p || 0); continue; } if (px !== null) { const dx = m.x - px, dy = m.y - py, dz = m.z - pz, d = Math.hypot(dx, dy, dz); if (d > 1e-9) { const f = m.g === 0 ? rapid : m.f; if (m.g !== 0) cut += d; seg.push({ d, v: Math.max(1, f) / 60, ux: dx / d, uy: dy / d, uz: dz / d }); } } px = m.x; py = m.y; pz = m.z; }
  flush(); return { min: t / 60, cut }; }
function moveStatsFlat(moves, rapid) { let t = 0, cut = 0, px = null, py, pz; for (const m of moves) { if (m.g === 4) { t += (m.p || 0) / 60; continue; } if (px !== null) { const d = Math.hypot(m.x - px, m.y - py, m.z - pz); if (m.g === 0) t += d / rapid; else { t += d / m.f; cut += d; } } px = m.x; py = m.y; pz = m.z; } return { min: t, cut }; }
/*CORE-END*/
/*NODES-START*/

/* ---------- origines de travail et zones (issue 58, 1.674) ----------
   Origines : O1 = l'origine du projet ; O2, O3… décalées de dx, dy (mm) par rapport à O1, chacune avec un code G54 à G59, ou une pause pour la refaire à la main.
   Chaque parcours choisit son origine (tp.org) : ses coordonnées sont écrites par rapport à elle.
   Zones : pièce plus grande que la machine, usinée en plusieurs fois en faisant glisser le brut (défilement en X ou en Y) ou en tuiles séparées (X et Y).
   Les parcours sont calculés sur la pièce entière, puis coupés à la limite de chaque zone (remontée, puis replongée au même endroit dans la zone suivante),
   avec un recouvrement ; chaque zone est écrite par rapport à son propre départ. En option, des trous de goupilles percés à travers le brut jusque dans le martyr
   pendant une zone servent à replacer le brut exactement pour la suivante. Rien ne change sans origine ajoutée ni zones. */
function orgList(st) { return st && Array.isArray(st.orgs) ? st.orgs : []; }
function orgOf(st, id) { return id ? orgList(st).find(o => o.id === id) || null : null; }
function orgName(st, id) { const o = orgOf(st, id); return o ? (o.name || 'O' + (orgList(st).indexOf(o) + 2)) : 'O1'; }
function tileOn(st) { const T = st && st.tile; return !!(T && T.on && ['x', 'y', 'xy'].includes(T.mode) && +T.len > 0); }
/* découpe d'un axe de longueur Lt en zones de longueur len (la plus petite en premier si demandé) */
function tileAxis(Lt, len, ov, small1st) { len = Math.max(1, +len || 0); ov = Math.max(0, +ov || 0); const n = Math.max(1, Math.ceil(Lt / len - 1e-9)), rest = Lt - (n - 1) * len, sz = [];
  for (let k = 0; k < n; k++) sz.push(n === 1 ? Lt : small1st ? (k === 0 ? rest : len) : (k === n - 1 ? rest : len));
  const Z = []; let a = 0; sz.forEach((s, k) => { const lo = k ? a - ov : -Infinity, hi = k === n - 1 ? Infinity : a + s; Z.push({ k, a, b: a + s, lo, hi, s: k ? a - ov : 0 }); a += s; }); return Z; }
function tileZones(st) {
  if (!tileOn(st)) return null; const T = st.tile, ov = Math.max(0, +T.ov || 0), m = T.mode, sm = !!T.small1st;
  const AX = m === 'y' ? [{ k: 0, a: 0, b: st.w, lo: -Infinity, hi: Infinity, s: 0 }] : tileAxis(st.w, T.len, ov, sm),
    AY = m === 'x' ? [{ k: 0, a: 0, b: st.h, lo: -Infinity, hi: Infinity, s: 0 }] : tileAxis(st.h, m === 'xy' ? (+T.len2 > 0 ? T.len2 : T.len) : T.len, ov, sm), Z = [];
  for (const y of AY) for (const x of AX) Z.push({ i: Z.length, ix: x.k, iy: y.k, R: { x0: x.lo, x1: x.hi, y0: y.lo, y1: y.hi }, A: { x0: x.a, x1: x.b, y0: y.a, y1: y.b }, sx: x.s, sy: y.s });
  const n = Z.length; Z.forEach((z, i) => { z.n = n; const p = Z[i - 1]; z.dx = p ? z.sx - p.sx : 0; z.dy = p ? z.sy - p.sy : 0; z.pins = []; });
  /* goupilles (défilement seulement) : trous en position locale fixe yp ; la zone k perce aussi ceux de la zone k+1 */
  const P = T.pins || {}; if (P.on && m !== 'xy' && n > 1) { const pos = (Array.isArray(P.pos) ? P.pos : []).map(Number).filter(v => isFinite(v)), yp = +P.at > 0 ? +P.at : Math.max(ov / 2, (+P.d || 6) / 2 + 1);
    Z.forEach((z, i) => { const at = []; if (i === 0) at.push(yp); if (i < n - 1) at.push(Z[i + 1][m === 'y' ? 'sy' : 'sx'] + yp); for (const u of at) for (const v of pos) z.pins.push(m === 'y' ? { x: v, y: u } : { x: u, y: v }); }); }
  return Z;
}
/* arcs G2/G3 d'un parcours en segments (avant la découpe) */
function tileLin(moves) { const out = []; let P = null;
  for (const m of moves) { if (m.g === 4 || m.x === undefined) { out.push(m); continue; }
    if ((m.g === 2 || m.g === 3) && P) { const cx = P[0] + m.i, cy = P[1] + m.j, r = Math.hypot(m.i, m.j), a0 = Math.atan2(P[1] - cy, P[0] - cx); let sw = Math.atan2(m.y - cy, m.x - cx) - a0; if (m.g === 2) { if (sw >= -1e-9) sw -= 2 * Math.PI; } else if (sw <= 1e-9) sw += 2 * Math.PI;
      const n = Math.max(2, Math.ceil(Math.abs(sw) * r / 0.3), Math.ceil(Math.abs(sw) / 0.09)); for (let k = 1; k <= n; k++) { const a = a0 + sw * k / n; out.push({ g: 1, f: m.f, x: k === n ? m.x : cx + r * Math.cos(a), y: k === n ? m.y : cy + r * Math.sin(a), z: P[2] + (m.z - P[2]) * k / n }); } }
    else out.push(m); P = [m.x, m.y, m.z]; }
  return out; }
/* découpe des mouvements à la zone R : la fraise remonte en zr à la limite et redescend (en avance de plongée) à l'entrée suivante */
function tileClip(moves, R, zr, pf) {
  const out = [], e = 1e-7, inPt = (x, y) => x >= R.x0 - e && x <= R.x1 + e && y >= R.y0 - e && y <= R.y1 + e;
  const clip = (a, b) => { let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1]; for (const [p, q] of [[-dx, a[0] - R.x0], [dx, R.x1 - a[0]], [-dy, a[1] - R.y0], [dy, R.y1 - a[1]]]) { if (!isFinite(q)) continue; if (Math.abs(p) < 1e-12) { if (q < -e) return null; continue; } const r = q / p; if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } } return t1 - t0 < -1e-12 ? null : [t0, t1]; };
  const at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  let P = null, inside = false;
  const up = Q => { if (Q[2] < zr - 1e-9) out.push({ g: 0, x: Q[0], y: Q[1], z: zr }); inside = false; };
  const enter = (E, g) => { out.push({ g: 0, x: E[0], y: E[1], z: Math.max(zr, E[2]) }); if (E[2] < zr - 1e-9) out.push(g === 0 ? { g: 0, x: E[0], y: E[1], z: E[2] } : { g: 1, x: E[0], y: E[1], z: E[2], f: pf }); inside = true; };
  for (const m of tileLin(moves)) {
    if (m.g === 4 || m.x === undefined) { if (inside) out.push(m); continue; }
    const Q = [m.x, m.y, m.z], cyOk = !m.cy || inPt(m.cy.x, m.cy.y);
    if (!P) { if (inPt(Q[0], Q[1])) { const mm = { ...m }; if (!cyOk) delete mm.cy; if (Q[2] < zr - 1e-9) enter(Q, m.g); else { out.push(mm); inside = true; } } P = Q; continue; }
    const c = clip(P, Q); if (!c) { if (inside) up(P); P = Q; continue; }
    const A = at(P, Q, c[0]), B = at(P, Q, c[1]);
    if (!inside || c[0] > 1e-9) { if (inside) up(P); enter(A, m.g); }
    const mm = { ...m, x: B[0], y: B[1], z: B[2] }; if (!cyOk || c[0] > 1e-9 || c[1] < 1 - 1e-9) delete mm.cy; if (Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) > 1e-9 || !(c[0] > 1e-9)) out.push(mm);
    if (c[1] < 1 - 1e-9) up(B); P = Q;
  }
  if (inside && P && P[2] < zr - 1e-9) out.push({ g: 0, x: P[0], y: P[1], z: zr });
  return out.some(m => m.g === 1 || m.g === 2 || m.g === 3) ? out : [];
}
function tileShift(moves, dx, dy) { if (!dx && !dy) return moves; return moves.map(m => { if (m.x === undefined) return m; const r = { ...m, x: m.x - dx, y: m.y - dy }; if (m.cy) r.cy = { ...m.cy, x: m.cy.x - dx, y: m.cy.y - dy }; return r; }); }
/* trous de goupilles : perçage débourré si le trou fait le diamètre de la fraise, sinon hélice */
function tilePinMoves(holes, tool, st, P, zr) {
  const D = +tool.dia || 6, d = Math.max(D, +P.d || D), zb = -((+st.t || 0) + Math.max(0, +P.spoil || 0)), fz = +tool.plunge || (+tool.feed || 600) / 3, f = +tool.feed || 600, q = Math.max(0.5, Math.min(D, 3)), out = [];
  for (const h of holes) {
    if (d <= D + 0.05) { out.push({ g: 0, x: h.x, y: h.y, z: zr }); let z = 0; while (z > zb + 1e-9) { const z2 = Math.max(zb, z - q); if (z < 0) out.push({ g: 0, x: h.x, y: h.y, z: z + 0.5 }); out.push({ g: 1, x: h.x, y: h.y, z: z2, f: fz }); out.push({ g: 0, x: h.x, y: h.y, z: zr }); z = z2; } }
    else { const r = (d - D) / 2, pitch = Math.max(0.3, Math.min(D / 2, 1.5)), stp = Math.PI / 18; out.push({ g: 0, x: h.x + r, y: h.y, z: zr }); out.push({ g: 0, x: h.x + r, y: h.y, z: 0.5 });
      let a = 0, z = 0.5; while (z > zb + 1e-9) { a += stp; z = Math.max(zb, z - pitch * stp / (2 * Math.PI)); out.push({ g: 1, x: h.x + r * Math.cos(a), y: h.y + r * Math.sin(a), z, f: a < stp * 1.5 ? fz : f }); }
      for (let k = 1; k <= 36; k++) { a += stp; out.push({ g: 1, x: h.x + r * Math.cos(a), y: h.y + r * Math.sin(a), z: zb, f }); }
      out.push({ g: 1, x: h.x, y: h.y, z: zb, f }); out.push({ g: 0, x: h.x, y: h.y, z: zr }); } }
  return out; }
/* parcours prêts pour le G-code : origine de chaque parcours, zone choisie (i), goupilles en tête ; sans origine ajoutée ni zones, les parcours tels quels */
function gcPrep(tps, st, tools, M, zi, noPins) {
  const Z = tileZones(st), orgs = orgList(st); if (!Z && !orgs.length) return tps;
  const z = Z ? Z[Math.max(0, Math.min(Z.length - 1, +zi || 0))] : null, zr = Math.max(2, +(M && M.clearZ) || 0, ...tps.flatMap(t => (t.moves || []).filter(m => m.g === 0 && m.z !== undefined).map(m => m.z))), out = [];
  if (z && z.pins.length && !noPins) { const P = st.tile.pins, tool = tools.find(t => t.id === P.toolId) || (tps[0] && tools.find(t => t.id === tps[0].toolId)); if (tool) out.push({ id: '_pins', name: 'Goupilles de recalage', type: 'drill', toolId: tool.id, face: 1, p: {}, visible: true, _org: orgs.length ? '' : undefined, moves: tileShift(tilePinMoves(z.pins, tool, st, P, zr), z.sx, z.sy) }); }
  for (const tp of tps) { const o = orgOf(st, tp.org); let mv = tp.moves || [];
    if (z) { const tool = tools.find(t => t.id === tp.toolId), pf = tool ? +tool.plunge || (+tool.feed || 600) / 3 : 200; mv = tileClip(mv, z.R, zr, pf); if (!mv.length) continue; }
    const dx = (z ? z.sx : 0) + (o ? +o.dx || 0 : 0), dy = (z ? z.sy : 0) + (o ? +o.dy || 0 : 0);
    out.push({ ...tp, moves: tileShift(mv, dx, dy), _org: orgs.length ? (o ? o.id : '') : undefined }); }
  if (z) out._zone = z; return out; }
/* code G54…G59 (ou pause) d'une origine ; O1 = G54 dès qu'une autre origine a un code */
const gcF = (t, o) => typeof trf === 'function' ? trf(t, o) : t.replace(/\{(\w+)\}/g, (m, k) => o[k]);
function orgCode(st, id) { const o = orgOf(st, id); if (o) return /^G5[4-9]$/.test(o.wcs) ? o.wcs : ''; return orgList(st).some(x => /^G5[4-9]$/.test(x.wcs)) ? (/^G5[4-9]$/.test(st.wcs) ? st.wcs : 'G54') : ''; }
function zoneNote(st, z) { if (!z) return []; const T = st.tile, F = (t, o) => typeof trf === 'function' ? trf(t, o) : t.replace(/\{(\w+)\}/g, (m, k) => o[k]), Y = T.mode === 'y', L = [F('ZONE {i} / {n}', { i: z.i + 1, n: z.n }) + ' - ' + (T.mode === 'xy' ? F('tuile colonne {c} rangee {r}', { c: z.ix + 1, r: z.iy + 1 }) : F(Y ? 'defilement en Y' : 'defilement en X', {}))];
  if (T.mode === 'xy') L.push(F('Tuile separee : placer son brut, origine X0 Y0 comme pour la premiere', {}));
  else if (z.i === 0) L.push(F('Brut a sa place de depart, origine X0 Y0 Z0 comme d habitude', {}));
  else L.push(F(Y ? 'Faire glisser le brut de {d} mm vers -Y (avant) depuis la zone {p} (total {t} mm), sans refaire l origine XY' : 'Faire glisser le brut de {d} mm vers -X (gauche) depuis la zone {p} (total {t} mm), sans refaire l origine XY', { d: nf(Y ? z.dy : z.dx), p: z.i, t: nf(Y ? z.sy : z.sx) }));
  if (z.pins.length) L.push(F(z.i === 0 ? 'Goupilles : trous perces a travers le brut jusque dans le martyr (garder ceux du martyr)' : 'Goupilles : remettre les goupilles dans les trous du martyr a travers ceux du brut avant de serrer', {}));
  return L; }
