// 1.732 (issue 2) : assistant IA. L'utilisateur branche sa propre IA (OpenRouter, clé API, modèle local) ; l'IA appelle des
// commandes de COPO (COPO_API), toujours vérifiées par COPO ; le résultat est montré en aperçu (avant / après) et n'est gardé
// qu'avec « Appliquer » (un seul pas d'annulation). Jamais d'exécution de code, de G-code écrit par l'IA ni d'envoi à la machine.
'use strict';
const IA_PROV = {
  anthropic: { n: 'Anthropic (Claude)', base: 'https://api.anthropic.com/v1', fmt: 'anthropic' },
  openai: { n: 'OpenAI', base: 'https://api.openai.com/v1' },
  gemini: { n: 'Google (Gemini)', base: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  mistral: { n: 'Mistral', base: 'https://api.mistral.ai/v1' },
};
const IA_LOCAL = { ollama: { n: 'Ollama', url: 'http://localhost:11434/v1' }, lmstudio: { n: 'LM Studio', url: 'http://localhost:1234/v1' } };
const IA = { msgs: [], busy: false, stop: false, prop: null, open: false };
function iaCfg() { let c = {}; try { c = JSON.parse(LS.get('copo.ia') || '{}') || {}; } catch { } return { mode: 'or', prov: 'anthropic', local: 'ollama', localUrl: '', ...c, model: { ...(c.model || {}) } }; }
function iaCfgSet(c) { LS.set('copo.ia', JSON.stringify(c)); }
function iaKeys() { try { return JSON.parse(LS.get('copo.iaKeys') || '{}') || {}; } catch { return {}; } }
function iaKeySet(k, v) { const o = iaKeys(); if (v) o[k] = v; else delete o[k]; LS.set('copo.iaKeys', JSON.stringify(o)); }
function iaConn(c) { c = c || iaCfg(); const K = iaKeys();
  if (c.mode === 'local') { const L = IA_LOCAL[c.local] || IA_LOCAL.ollama; return { base: (c.localUrl || L.url).replace(/\/+$/, ''), key: '', model: c.model.local || '', label: L.n }; }
  if (c.mode === 'key') { const P = IA_PROV[c.prov] || IA_PROV.anthropic; return { base: P.base, key: K[c.prov] || '', model: c.model[c.prov] || '', fmt: P.fmt, label: P.n, prov: c.prov }; }
  return { base: 'https://openrouter.ai/api/v1', key: K.or || '', model: c.model.or || '', label: 'OpenRouter', or: true }; }
function iaHeaders(C) { const h = { 'content-type': 'application/json' };
  if (C.fmt === 'anthropic') { h['x-api-key'] = C.key; h['anthropic-version'] = '2023-06-01'; h['anthropic-dangerous-direct-browser-access'] = 'true'; }
  else if (C.key) h.authorization = 'Bearer ' + C.key;
  if (C.or) h['X-Title'] = 'COPO'; return h; }
async function iaModels(C) { const r = await fetch(C.base + '/models', { headers: iaHeaders(C) }); if (!r.ok) throw new Error(await iaErrText(r)); const j = await r.json();
  let L = (j.data || j.models || []).map(m => ({ id: m.id || m.name, tools: !m.supported_parameters || m.supported_parameters.includes('tools') }));
  if (C.or) L = L.filter(m => m.tools); return L.map(m => m.id).filter(Boolean).sort(); }
async function iaErrText(r) { let t = ''; try { const j = await r.json(); t = (j.error && (j.error.message || j.error)) || j.message || JSON.stringify(j); } catch { try { t = await r.text(); } catch { } } return 'HTTP ' + r.status + (t ? ' : ' + String(t).slice(0, 300) : ''); }

// ---------- commandes de COPO appelables par l'IA ----------
const iaR = v => Math.round(v * 100) / 100, iaF = v => { const t = String(iaR(+v)); return (typeof LANG === 'undefined' || LANG !== 'en') ? t.replace('.', ',') : t; };
function iaShapeInfo(s) { const b = bbox([s]), o = { id: s.id, closed: !!s.closed, layer: s.layer, bbox: [iaR(b.x0), iaR(b.y0), iaR(b.x1), iaR(b.y1)] }; if (s.txt && s.txt.text) o.text = s.txt.text; if (s.g) o.group = s.g; return o; }
function iaToolInfo(t) { return { id: t.id, name: t.name, type: t.type, diameter: +t.dia, ...(t.type === 'v' || t.type === 'engrave' ? { angle: +t.angle } : {}) }; }
function iaTpInfo(t) { return { id: t.id, name: t.name, type: t.type, tool_id: t.toolId, shape_ids: (t.shapeIds || []).slice(0, 40), depth: t.p && +t.p.depth, ...(t.p && t.p.side ? { side: t.p.side } : {}), state: t.err ? 'error: ' + t.err : t.stale ? 'not computed' : 'ok', ...(t.stats && t.stats.min ? { minutes: iaR(t.stats.min) } : {}) }; }
function iaProject(full) { const st = S.stock, sh = S.shapes;
  return { units: 'mm', stock: { x0: iaR(+st.offX || 0), y0: iaR(+st.offY || 0), width: +st.w, height: +st.h, thickness: +st.t, material: projMat(), z_zero: st.originZ === 'bottom' ? 'table' : 'stock top' },
    layers: S.layers.map(l => ({ id: l.id, name: l.name, active: l.id === S.layerActive })), shapes_count: sh.length, shapes: sh.slice(0, full ? 400 : 60).map(iaShapeInfo), selection: [...S.sel].slice(0, 100),
    tools: S.tools.map(iaToolInfo), toolpaths: S.tps.map(iaTpInfo) }; }
const iaN = (v, lo, hi) => { v = +v; if (!isFinite(v)) return NaN; return Math.max(lo, Math.min(hi, v)); };
function iaMk(nodes, closed, made) { const s = mkShape(nodes, closed); if (!s) throw new Error('shape too small'); made.push(s.id); return s; }
function iaToolOf(id) { let t = S.tools.find(x => x.id === id); if (t) return t; const L = libTool(id); if (L) return libToProject(L, projMat()); throw new Error('unknown tool_id ' + id + ' (use get_project or list_library_tools)'); }
function iaDur(m) { const s = Math.round(m * 60); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + String(s % 60).padStart(2, '0') + ' s'; }
function iaSleep(ms) { return new Promise(r => setTimeout(r, ms)); }
async function iaTpWait(tp) { const t0 = Date.now(); while (tp.stale && S.tps.includes(tp) && !IA.stop && Date.now() - t0 < 240000) await iaSleep(150); }
function iaWarnTp(tp) { const w = [], t = S.tools.find(x => x.id === tp.toolId), d = +tp.p.depth || 0; if (d > +S.stock.t + 1e-6) w.push(trf('Profondeur {d} mm : plus que l’épaisseur du brut ({t} mm).', { d: iaF(d), t: iaF(+S.stock.t) }));
  if (t && tp.type === 'pocket' && t.type !== 'flat') w.push(tr('Poche avec une fraise qui n’est pas droite : le fond ne sera pas plat.')); return w; }
async function iaTpRun(a, edit) { const F = { ...newForm(), ...(edit ? { ...edit.p, type: edit.type, toolId: edit.toolId, name: edit.nameAuto === false ? edit.name : '' } : {}) };
  if (a.type) { if (!['profile', 'pocket', 'drill', 'vcarve', 'chamfer'].includes(a.type)) throw new Error('type must be profile, pocket, drill, vcarve or chamfer'); F.type = a.type; }
  if (a.tool_id) F.toolId = iaToolOf(a.tool_id).id; else if (!edit) { if (F.type === 'vcarve' || F.type === 'chamfer') { const v = S.tools.find(t => t.type === 'v'); if (v) F.toolId = v.id; } }
  if (!F.toolId || !S.tools.some(t => t.id === F.toolId)) throw new Error('tool_id required');
  if (a.depth != null) { const d = iaN(a.depth, 0, 500); if (!(d >= 0)) throw new Error('bad depth'); F.depth = d; } else if (!edit && F.type !== 'vcarve' && F.type !== 'profile') F.depth = 6;
  if (a.side) { if (!['out', 'in', 'on'].includes(a.side)) throw new Error('side must be out, in or on'); F.side = a.side; }
  if (a.pass_depth != null) F.pass = +a.pass_depth > 0 ? iaN(a.pass_depth, 0.05, 100) : '';
  if (a.stepover_percent != null) F.stepPct = +a.stepover_percent > 0 ? iaN(a.stepover_percent, 5, 95) : '';
  if (a.strategy) { if (!['rings', 'ringsIn', 'raster', 'zigzag', 'adaptive'].includes(a.strategy)) throw new Error('bad strategy'); F.strategy = a.strategy; }
  if (a.tabs != null) F.tabs = !!a.tabs; if (a.tab_count != null) F.tabN = Math.round(iaN(a.tab_count, 1, 40)); if (a.chamfer_width != null) F.chW = iaN(a.chamfer_width, 0.1, 50);
  if (a.name) F.name = String(a.name).slice(0, 80);
  let ids = Array.isArray(a.shape_ids) ? a.shape_ids.filter(id => shapeById(id)) : null; if (a.shape_ids && (!ids || ids.length !== a.shape_ids.length)) throw new Error('unknown shape id in shape_ids');
  if (!edit && (!ids || !ids.length)) throw new Error('shape_ids required');
  if (!edit && F.type === 'profile' && ids.every(id => !shapeById(id).closed) && !a.side) F.side = 'on';
  const sel0 = new Set(S.sel); S.sel = new Set(ids || (edit ? [] : [])); S.tpRels = new Set(); S.editTp = edit ? edit.id : null; S.form = F;
  try { applyForm(); } finally { S.sel = sel0; }
  const tp = edit || S.tps.find(t => t.id === S.editTp); if (!tp) throw new Error('toolpath not created');
  await iaTpWait(tp); const out = iaTpInfo(tp), w = iaWarnTp(tp); if (w.length) out.warnings = w; return { out, step: (edit ? tr('Parcours modifié') : tr('Parcours')) + ' : ' + tp.name + (tp.stats && tp.stats.min ? ' · ' + iaDur(tp.stats.min) : ''), warn: w, err: tp.err }; }
const IA_TOOLS = [
  { name: 'get_project', d: 'Full project state: stock, layers, shapes (id, bbox), selection, project tools, toolpaths.', p: {}, ro: true,
    run: () => ({ out: iaProject(true) }) },
  { name: 'list_library_tools', d: 'Tools of the tool library that can be used as tool_id (they are added to the project when used).', p: { type: { type: 'string', description: 'flat, ball, v, drill, engrave, taper… (optional)' } }, ro: true,
    run: a => ({ out: LIB.tools.filter(t => !a.type || t.type === a.type).slice(0, 80).map(t => iaToolInfo({ ...t, name: libToolName(t) })) }) },
  { name: 'add_rectangle', d: 'Draw a rectangle. x,y = lower-left corner (or the centre with anchor "center").', p: { x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' }, corner_radius: { type: 'number' }, anchor: { type: 'string', enum: ['corner', 'center'] } }, req: ['x', 'y', 'width', 'height'],
    run: (a, made) => { const w = iaN(a.width, 0.01, 1e5), h = iaN(a.height, 0.01, 1e5); if (!(w > 0 && h > 0)) throw new Error('bad size'); let x = +a.x, y = +a.y; if (a.anchor === 'center') { x -= w / 2; y -= h / 2; } const r = Math.max(0, +a.corner_radius || 0);
      const s = iaMk(r > 0 ? rectInnerNodes(x, y, x + w, y + h, r) : rectNodes(x, y, x + w, y + h), true, made); return { out: { id: s.id }, step: trf('Rectangle {w} × {h} mm', { w: iaF(w), h: iaF(h) }) }; } },
  { name: 'add_circle', d: 'Draw a circle.', p: { cx: { type: 'number' }, cy: { type: 'number' }, diameter: { type: 'number' } }, req: ['cx', 'cy', 'diameter'],
    run: (a, made) => { const d = iaN(a.diameter, 0.01, 1e5); if (!(d > 0)) throw new Error('bad diameter'); const s = iaMk(ellipseNodes([+a.cx, +a.cy], d / 2, d / 2), true, made); return { out: { id: s.id }, step: trf('Cercle Ø {d} mm', { d: iaF(d) }) }; } },
  { name: 'add_polygon', d: 'Draw a regular polygon (radius to the corners).', p: { cx: { type: 'number' }, cy: { type: 'number' }, radius: { type: 'number' }, sides: { type: 'integer' }, rotation_deg: { type: 'number' } }, req: ['cx', 'cy', 'radius', 'sides'],
    run: (a, made) => { const n = Math.round(iaN(a.sides, 3, 200)), r = iaN(a.radius, 0.01, 1e5); if (!(n >= 3 && r > 0)) throw new Error('bad polygon'); const s = iaMk(polyNodes([+a.cx, +a.cy], r, n, (+a.rotation_deg || 0) * Math.PI / 180 + Math.PI / 2), true, made); return { out: { id: s.id }, step: trf('Polygone à {n} côtés', { n }) }; } },
  { name: 'add_path', d: 'Draw a polyline from points [[x,y],…], closed or open.', p: { points: { type: 'array', items: { type: 'array', items: { type: 'number' } } }, closed: { type: 'boolean' } }, req: ['points'],
    run: (a, made) => { const P = (a.points || []).filter(q => Array.isArray(q) && isFinite(+q[0]) && isFinite(+q[1])).slice(0, 5000); if (P.length < 2) throw new Error('need 2 points or more'); const s = iaMk(P.map(q => NODE(+q[0], +q[1])), a.closed !== false && P.length > 2, made); return { out: { id: s.id }, step: trf('Tracé de {n} points', { n: P.length }) }; } },
  { name: 'add_text', d: 'Write a single line of text as closed vectors (current font). x,y = start of the baseline (or its middle with align "center").', p: { text: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, height: { type: 'number', description: 'capital height in mm' }, align: { type: 'string', enum: ['left', 'center', 'right'] } }, req: ['text', 'x', 'y', 'height'],
    run: async (a, made) => { const str = String(a.text || '').slice(0, 200), h = iaN(a.height, 0.5, 2000); if (!str.trim() || !(h > 0)) throw new Error('bad text'); if (!S.font) await copoFonts(); const f0 = S.font; if (!S.font && typeof VF !== 'undefined' && VF.length) S.font = vfFont(VF[0]); if (!S.font) throw new Error('no font loaded');
      const k = { text: S.ui.text, textH: S.ui.textH, textAlign: S.ui.textAlign }; S.ui.text = str; S.ui.textH = h; S.ui.textAlign = a.align === 'center' ? 'mid' : a.align === 'right' ? 'right' : 'left';
      try { const loops = textLine(str, h, [+a.x, +a.y]), tid = uid(), g = loops.length > 1 ? uid() : null, tx = txSnap({ at: [+a.x, +a.y] }, tid); tx.textMode = 'line';
        for (const l of loops) { const s = mkShape(l.nodes, l.closed, { g }); if (s) { s.txt = tx; made.push(s.id); } } if (!loops.length) throw new Error('nothing to write');
        return { out: { ids: made.slice(-loops.length) }, step: trf('Texte « {t} », {h} mm', { t: str, h: iaF(h) }) }; }
      finally { Object.assign(S.ui, k); if (!f0 && S.font && S.font !== f0) { /* police par défaut gardée */ } } } },
  { name: 'move_shapes', d: 'Move shapes by dx, dy.', p: { ids: { type: 'array', items: { type: 'string' } }, dx: { type: 'number' }, dy: { type: 'number' } }, req: ['ids'],
    run: a => { const L = (a.ids || []).map(shapeById).filter(Boolean); if (!L.length) throw new Error('no such shapes'); const dx = +a.dx || 0, dy = +a.dy || 0; for (const s of L) transformShape(s, q => [q[0] + dx, q[1] + dy]); return { out: { moved: L.length }, step: trf('{n} forme(s) déplacée(s)', { n: L.length }) }; } },
  { name: 'delete_shapes', d: 'Delete shapes (toolpaths that use them lose them).', p: { ids: { type: 'array', items: { type: 'string' } } }, req: ['ids'],
    run: a => { const set = new Set((a.ids || []).filter(id => shapeById(id))); if (!set.size) throw new Error('no such shapes'); S.shapes = S.shapes.filter(s => !set.has(s.id)); for (const id of set) S.sel.delete(id); for (const t of S.tps) if (t.shapeIds && t.shapeIds.some(id => set.has(id))) { t.shapeIds = t.shapeIds.filter(id => !set.has(id)); t.stale = true; }
      return { out: { deleted: set.size }, step: trf('{n} forme(s) supprimée(s)', { n: set.size }) }; } },
  { name: 'set_stock', d: 'Change the stock size, thickness or material.', p: { width: { type: 'number' }, height: { type: 'number' }, thickness: { type: 'number' }, material: { type: 'string', description: 'one of the library materials: ' } },
    run: a => { const st = S.stock, ch = []; if (a.width != null) st.w = iaN(a.width, 1, 1e5) || st.w; if (a.height != null) st.h = iaN(a.height, 1, 1e5) || st.h; if (a.width != null || a.height != null) ch.push(trf('{w} × {h} mm', { w: iaF(st.w), h: iaF(st.h) })); if (a.thickness != null) { st.t = iaN(a.thickness, 0.1, 1e4) || st.t; ch.push(trf('épaisseur {t} mm', { t: iaF(st.t) })); }
      if (a.material) { const m = LIB.materials.find(x => x.id === a.material || (x.name || '').toLowerCase() === String(a.material).toLowerCase()); if (!m) throw new Error('unknown material; use one of ' + LIB.materials.map(x => x.id).join(', ')); st.mat = m.id; ch.push(m.name); if (typeof libSyncProject === 'function') libSyncProject(); }
      syncStock(); for (const t of S.tps) t.stale = true; return { out: { stock: iaProject().stock }, step: tr('Brut') + ' : ' + ch.join(', ') }; } },
  { name: 'create_toolpath', d: 'Create and compute a toolpath on shapes. depth = mm below the stock top (vcarve: 0 = no limit). profile side: out (keep the part), in (cut a hole), on (on the line). Pocket strategies: rings (spiral out), ringsIn, raster, zigzag, adaptive.', p: { type: { type: 'string', enum: ['profile', 'pocket', 'drill', 'vcarve', 'chamfer'] }, shape_ids: { type: 'array', items: { type: 'string' } }, tool_id: { type: 'string' }, depth: { type: 'number' }, side: { type: 'string', enum: ['out', 'in', 'on'] }, pass_depth: { type: 'number', description: 'mm per pass; omit = tool setting' }, stepover_percent: { type: 'number' }, strategy: { type: 'string' }, tabs: { type: 'boolean' }, tab_count: { type: 'integer' }, chamfer_width: { type: 'number' }, name: { type: 'string' } }, req: ['type', 'shape_ids', 'tool_id'],
    run: a => iaTpRun(a, null) },
  { name: 'edit_toolpath', d: 'Change a toolpath (same fields as create_toolpath, all optional) and compute it again.', p: { id: { type: 'string' }, shape_ids: { type: 'array', items: { type: 'string' } }, tool_id: { type: 'string' }, depth: { type: 'number' }, side: { type: 'string', enum: ['out', 'in', 'on'] }, pass_depth: { type: 'number' }, stepover_percent: { type: 'number' }, strategy: { type: 'string' }, tabs: { type: 'boolean' }, tab_count: { type: 'integer' }, chamfer_width: { type: 'number' }, name: { type: 'string' } }, req: ['id'],
    run: a => { const tp = S.tps.find(t => t.id === a.id); if (!tp) throw new Error('unknown toolpath id'); if (tp.p && (tp.p.ilId || tp.vclrOf)) throw new Error('this toolpath belongs to an inlay or a clearing set: change it in COPO'); return iaTpRun({ ...a, type: null }, tp); } },
  { name: 'delete_toolpaths', d: 'Delete toolpaths.', p: { ids: { type: 'array', items: { type: 'string' } } }, req: ['ids'],
    run: a => { const set = new Set(a.ids || []), n = S.tps.filter(t => set.has(t.id)).length; if (!n) throw new Error('no such toolpaths'); S.tps = S.tps.filter(t => !set.has(t.id)); renderTpList(); return { out: { deleted: n }, step: trf('{n} parcours supprimé(s)', { n }) }; } },
  { name: 'open_simulation', d: 'Open the 3D machining simulation for the user (changes nothing).', p: {}, ro: true, late: true,
    run: () => ({ out: { ok: true, note: 'the simulation opens when the user has applied or rejected the changes' } }) },
];
const IA_FN = Object.fromEntries(IA_TOOLS.map(t => [t.name, t]));
function iaToolDefs(fmt) { return IA_TOOLS.map(t => { const sch = { type: 'object', properties: t.p, ...(t.req ? { required: t.req } : {}) };
  if (t.name === 'set_stock') sch.properties = { ...t.p, material: { type: 'string', description: 'one of: ' + LIB.materials.map(x => x.id).join(', ') } };
  return fmt === 'anthropic' ? { name: t.name, description: t.d, input_schema: sch } : { type: 'function', function: { name: t.name, description: t.d, parameters: sch } }; }); }
function iaSystem() { const L = { fr: 'French', en: 'English', de: 'German' }[typeof LANG !== 'undefined' ? LANG : 'fr'] || 'English';
  return 'You are the assistant built into COPO, a free CAM program for CNC routers that runs in the browser. You work only by calling the functions provided; never write G-code, scripts or code, and never claim to have done something you did not do with a function.\n'
    + 'Units are millimetres. 2D coordinates: X to the right, Y away from the operator (up on screen). The stock is the rectangle from (stock.x0, stock.y0) of size width × height; place shapes inside it unless asked otherwise. Depths are positive numbers in mm below the stock top.\n'
    + 'Everything you change is shown to the user as a preview; they then click Apply or Reject. So do the whole requested job in one go, then answer with a short summary (1 to 3 sentences) and mention any risk (a depth deeper than the stock, a tool too big for the shape…). If the request is unclear, ask one short question instead of guessing. Prefer the project tools; call list_library_tools when none fits. Reply in ' + L + '.\n'
    + 'Current project (shapes truncated to 60; call get_project for all):\n' + JSON.stringify(iaProject(false)); }

// ---------- appel du modèle ----------
async function iaCall(C, msgs) {
  if (C.fmt === 'anthropic') { const out = []; for (const m of msgs) { if (m.role === 'tool') { const r = { type: 'tool_result', tool_use_id: m.tool_call_id, content: m.content }, l = out[out.length - 1]; if (l && l.role === 'user' && Array.isArray(l.content) && l.content.every(c => c.type === 'tool_result')) l.content.push(r); else out.push({ role: 'user', content: [r] }); }
      else if (m.role === 'assistant') { const c = []; if (m.content) c.push({ type: 'text', text: m.content }); for (const t of m.tool_calls || []) c.push({ type: 'tool_use', id: t.id, name: t.function.name, input: JSON.parse(t.function.arguments || '{}') }); out.push({ role: 'assistant', content: c }); }
      else out.push({ role: 'user', content: m.content }); }
    const r = await fetch(C.base + '/messages', { method: 'POST', headers: iaHeaders(C), body: JSON.stringify({ model: C.model, max_tokens: 4096, system: iaSystem(), tools: iaToolDefs('anthropic'), messages: out }) });
    if (!r.ok) throw new Error(await iaErrText(r)); const j = await r.json();
    return { content: (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n'), tool_calls: (j.content || []).filter(c => c.type === 'tool_use').map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input || {}) } })) }; }
  const r = await fetch(C.base + '/chat/completions', { method: 'POST', headers: iaHeaders(C), body: JSON.stringify({ model: C.model, messages: [{ role: 'system', content: iaSystem() }, ...msgs], tools: iaToolDefs(), tool_choice: 'auto' }) });
  if (!r.ok) throw new Error(await iaErrText(r)); const j = await r.json(); if (j.error) throw new Error(j.error.message || JSON.stringify(j.error));
  const m = (j.choices && j.choices[0] && j.choices[0].message) || {}; return { content: m.content || '', tool_calls: (m.tool_calls || []).map((t, k) => ({ id: t.id || 'c' + k + uid(), type: 'function', function: { name: t.function.name, arguments: typeof t.function.arguments === 'string' ? t.function.arguments : JSON.stringify(t.function.arguments || {}) } })) }; }

// ---------- un tour de conversation ----------
function iaHistMark() { return hist[hi]; }
function iaCollapse(mark) { let k = hist.indexOf(mark); if (k < 0 || hi <= k) return false; if (hi > k + 1) { hist.splice(k + 1, hi - k - 1); hi = k + 1; } return true; }
async function iaSend(text) {
  text = String(text || '').trim(); if (!text || IA.busy) return; const C = iaConn();
  if (!C.model || (!C.key && iaCfg().mode !== 'local')) { iaAdd('note', tr('Choisissez d’abord votre IA et son modèle dans Paramètres › Assistant IA.'), [{ t: tr('Paramètres…'), f: () => cfgOpen('ia') }]); return; }
  if (IA.prop) iaDecide(true, true);
  IA.busy = true; IA.stop = false; iaUi(); iaAdd('user', text); IA.msgs.push({ role: 'user', content: text });
  const mark = iaHistMark(), steps = [], warns = [], late = []; let changed = false, txt = '', made = [], errN = 0; const wait = iaAdd('wait', tr('L’assistant réfléchit…'));
  try {
    for (let turn = 0; turn < 16 && !IA.stop; turn++) {
      const m = await iaCall(C, IA.msgs); IA.msgs.push({ role: 'assistant', content: m.content || '', ...(m.tool_calls.length ? { tool_calls: m.tool_calls } : {}) }); if (m.content) txt = m.content;
      if (!m.tool_calls.length) break;
      for (const tc of m.tool_calls) { const T = IA_FN[tc.function.name]; let res;
        if (!T) res = { error: 'unknown function' };
        else { let a = {}; try { a = JSON.parse(tc.function.arguments || '{}') || {}; } catch { a = null; }
          if (!a) res = { error: 'arguments are not valid JSON' };
          else try { wait.querySelector('span').textContent = tr('L’assistant travaille…') + ' (' + T.name + ')'; const o = await T.run(a, made);
            res = o.out; if (o.step) steps.push({ t: o.step, ok: !o.err, e: o.err }); if (o.warn) warns.push(...o.warn); if (!T.ro) { changed = true; commit(); draw(); renderSel(); } if (T.late) late.push(T.name); }
          catch (e) { res = { error: e.message || String(e) }; if (++errN > 12) IA.stop = true; } }
        IA.msgs.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(res).slice(0, 30000) }); } }
  } catch (e) { txt = ''; iaAdd('err', tr('Erreur de l’IA') + ' : ' + (e.message || e) + (/Failed to fetch|NetworkError|Load failed/i.test(String(e.message)) ? ' — ' + tr('le fournisseur refuse peut-être les appels depuis une page web, ou le modèle local n’accepte pas cette adresse (voir Paramètres › Assistant IA).') : '')); }
  wait.remove(); IA.busy = false; iaUi();
  if (txt) iaAdd('bot', txt);
  if (changed && iaCollapse(mark)) { IA.prop = { mark, steps, warns, view: 'after', late }; iaPropCard(); }
  else if (late.includes('open_simulation')) act('v3d');
  if (IA.stop && !changed) iaAdd('note', tr('Arrêté.'));
}
function iaDecide(keep, quiet) { const P = IA.prop; if (!P) return; IA.prop = null; const k = hist.indexOf(P.mark);
  if (k < 0 || (hi !== k && hi !== k + 1) || hist.length > k + 2) { if (!quiet) toast(tr('D’autres changements ont suivi : utilisez Annuler (Ctrl+Z) si besoin.')); }
  else if (keep) { if (hi === k) redo(); }
  else { if (hi === k + 1) undo(); hist = hist.slice(0, hi + 1); }
  const c = P.el; if (c) { c.querySelectorAll('button').forEach(b => b.remove()); const s = document.createElement('div'); s.className = 'ia-done ' + (keep ? 'ok' : ''); s.textContent = keep ? tr('Appliqué. Annuler : Ctrl+Z.') : tr('Refusé : rien n’a changé.'); c.appendChild(s); }
  iaUi(); if (keep && P.late.includes('open_simulation')) act('v3d'); }
function iaView(v) { const P = IA.prop; if (!P) return; const k = hist.indexOf(P.mark); if (k < 0) return; if (v === 'before' && hi === k + 1) undo(); if (v === 'after' && hi === k) redo(); P.view = v; P.el.querySelectorAll('.ia-ab button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); }

// ---------- panneau ----------
function iaAdd(kind, text, btns) { const log = $('#iaLog'); if (!log) return null; const d = document.createElement('div'); d.className = 'ia-m ia-' + kind;
  if (kind === 'wait') d.innerHTML = '<i class="ia-dots"></i><span></span>';
  if (kind === 'bot') d.innerHTML = iaMd(text); else (d.querySelector('span') || d).textContent = text;
  for (const b of btns || []) { const e = document.createElement('button'); e.type = 'button'; e.textContent = b.t; e.onclick = b.f; d.appendChild(e); }
  log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
function iaMd(t) { return escHtml(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>'); }
function iaPropCard() { iaPropRender(IA.prop); }
function iaPropRender(P) { let d = P.el; if (!d) { d = P.el = document.createElement('div'); d.className = 'ia-m ia-prop'; const log = $('#iaLog'); log.appendChild(d); }
  d.innerHTML = '<div class="ia-ph">' + escHtml(P.src === 'mcp' ? tr('Proposition de Claude Desktop (MCP) — vérifiée par COPO, pas encore gardée') : tr('Proposition — vérifiée par COPO, pas encore gardée')) + '</div><ul>' + P.steps.map(s => '<li class="' + (s.ok ? 'ok' : 'bad') + '">' + escHtml(s.t) + (s.e ? '<small>' + escHtml(s.e) + '</small>' : '') + '</li>').join('') + '</ul>'
    + P.warns.map(w => '<p class="ia-warn">' + escHtml(w) + '</p>').join('')
    + '<div class="ia-ab" role="group" aria-label="' + escHtml(tr('Aperçu')) + '"><button type="button" data-v="before" aria-pressed="' + (P.view === 'before') + '">' + escHtml(tr('Avant')) + '</button><button type="button" data-v="after" aria-pressed="' + (P.view !== 'before') + '">' + escHtml(tr('Après')) + '</button></div>'
    + '<div class="ia-act"><button type="button" class="primary" data-k="ok">' + escHtml(tr('Appliquer')) + '</button><button type="button" data-k="no">' + escHtml(tr('Refuser')) + '</button></div>';
  d.querySelectorAll('.ia-ab button').forEach(b => b.onclick = () => iaView(b.dataset.v)); d.querySelector('[data-k=ok]').onclick = () => iaDecide(true); d.querySelector('[data-k=no]').onclick = () => iaDecide(false);
  const log = $('#iaLog'); log.scrollTop = log.scrollHeight; }
function iaUi() { const C = iaConn(), b = $('#iaModel'); if (b) { b.textContent = C.model ? C.model.replace(/^[^/]+\//, '') + ' · ' + C.label : tr('aucune IA choisie'); b.classList.toggle('off', !C.model); }
  const s = $('#iaSend'); if (s) { s.classList.toggle('stop', IA.busy); s.setAttribute('aria-label', IA.busy ? tr('Arrêter') : tr('Envoyer')); s.title = IA.busy ? tr('Arrêter') : tr('Envoyer (Entrée)'); } }
function iaToggle(on) { const was = IA.open; IA.open = on == null ? !IA.open : !!on; const p = $('#iaPane'); if (!p) return; const w0 = cw.getBoundingClientRect().width; p.hidden = !IA.open; document.querySelector('.work').classList.toggle('ia-on', IA.open); $('#iaBtn').setAttribute('aria-pressed', IA.open); LS.set('copo.iaOpen', IA.open ? '1' : '');
  if (IA.open) { iaUi(); if (!$('#iaLog').children.length) iaAdd('note', tr('Décrivez ce que vous voulez faire : COPO vérifie chaque étape et vous montre le résultat avant de le garder.')); setTimeout(() => $('#iaIn').focus(), 0); }
  if (was !== IA.open) requestAnimationFrame(() => { const w1 = cw.getBoundingClientRect().width; if (w0 > 0 && w1 > 0 && Math.abs(w1 - w0) > 1) { S.view.ox += (w1 - w0) / 2; draw(); } }); /* la vue 2D garde son centre */
  setTimeout(() => window.dispatchEvent(new Event('resize')), 0); }

// ---------- Paramètres › Assistant IA ----------
function iaCfgFill() { const c = iaCfg(), K = iaKeys(); if (!$('#iaCfgBox')) return;
  $$('#iaModes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === c.mode)); $$('#iaCfgBox [data-mode]').forEach(e => e.hidden = e.dataset.mode !== c.mode);
  $('#iaProv').value = c.prov; $('#iaKey').value = K[c.prov] || ''; $('#iaOrKey').value = K.or || ''; $('#iaLocal').value = c.local; $('#iaLocalUrl').value = c.localUrl || ''; $('#iaLocalUrl').placeholder = (IA_LOCAL[c.local] || IA_LOCAL.ollama).url;
  const C = iaConn(c); $('#iaModelIn').value = C.model; $('#iaOrState').textContent = K.or ? tr('Connecté') : tr('Pas connecté'); $('#iaOrState').classList.toggle('ok', !!K.or);
  $('#iaMcpOn').checked = !!c.mcp; $('#iaMcpUrl').value = c.mcpUrl || ''; iaMcpUi(); $('#iaOrLogin').hidden = location.protocol !== 'https:' && location.hostname !== 'localhost'; $('#iaOrOut').hidden = !K.or; iaUi(); }
function iaCfgSave() { const c = iaCfg(); c.prov = $('#iaProv').value; c.local = $('#iaLocal').value; c.localUrl = $('#iaLocalUrl').value.trim();
  const mk = c.mode === 'or' ? 'or' : c.mode === 'key' ? c.prov : 'local'; c.model[mk] = $('#iaModelIn').value.trim(); iaCfgSet(c);
  if (c.mode === 'key') iaKeySet(c.prov, $('#iaKey').value.trim()); if (c.mode === 'or') iaKeySet('or', $('#iaOrKey').value.trim()); iaUi(); }
async function iaLoadModels(quiet) { iaCfgSave(); const C = iaConn(), st = $('#iaTestState'); st.className = 'hint'; st.textContent = tr('Connexion…');
  try { const L = await iaModels(C); $('#iaModelList').innerHTML = L.slice(0, 600).map(m => '<option value="' + escHtml(m) + '">').join('');
    if (!$('#iaModelIn').value && L.length) { const pick = L.find(m => /claude-sonnet/.test(m)) || L.find(m => /qwen|llama|mistral|gpt|gemini/.test(m)) || L[0]; $('#iaModelIn').value = pick; iaCfgSave(); }
    st.className = 'hint ok'; st.textContent = trf('{n} modèles trouvés. Choisissez-en un qui sait appeler des fonctions.', { n: L.length }); }
  catch (e) { st.className = 'hint warn'; st.textContent = tr('Échec') + ' : ' + (e.message || e) + (/Failed to fetch|NetworkError|Load failed/i.test(String(e.message)) ? ' — ' + tr('adresse injoignable ou appels refusés depuis cette page.') : ''); } }
async function iaOrLogin() { const v = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join(''); sessionStorage.setItem('copo.orVerifier', v);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))), ch = btoa(String.fromCharCode(...h)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  location.href = 'https://openrouter.ai/auth?' + new URLSearchParams({ callback_url: location.origin + location.pathname, code_challenge: ch, code_challenge_method: 'S256' }); }
async function iaOrReturn() { const q = new URLSearchParams(location.search), code = q.get('code'), v = sessionStorage.getItem('copo.orVerifier'); if (!code || !v) return; sessionStorage.removeItem('copo.orVerifier');
  q.delete('code'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  try { const r = await fetch('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: v, code_challenge_method: 'S256' }) }); if (!r.ok) throw new Error(await iaErrText(r)); const j = await r.json(); if (!j.key) throw new Error('no key');
    iaKeySet('or', j.key); const c = iaCfg(); c.mode = 'or'; iaCfgSet(c); toast(tr('Connecté à OpenRouter.')); cfgOpen('ia'); iaCfgFill(); iaLoadModels(true); }
  catch (e) { toast(tr('Connexion à OpenRouter impossible') + ' : ' + (e.message || e)); } }


// ---------- relais MCP (1.733) : Claude Desktop pilote COPO par le petit programme mcp/server/index.js ----------
const MCP = { ws: null, ok: false, t: 0, fail: 0, q: Promise.resolve() };
function mcpTools() { return [...IA_TOOLS.map(t => { const d = iaToolDefs()[IA_TOOLS.indexOf(t)].function; return { name: d.name, description: d.description, inputSchema: d.parameters }; }),
  { name: 'get_view_image', description: 'Picture (PNG) of the COPO 2D view as the user sees it: drawing, stock and toolpaths.', inputSchema: { type: 'object', properties: {} } }]; }
function mcpSync() { const c = iaCfg(); clearTimeout(MCP.t);
  if (!c.mcp) { if (MCP.ws) { MCP.ws.onclose = null; try { MCP.ws.close(); } catch { } MCP.ws = null; } MCP.ok = false; MCP.fail = 0; iaMcpUi(); return; }
  if (MCP.ws) return; let ws; try { ws = new WebSocket(c.mcpUrl || 'ws://127.0.0.1:8770'); } catch { MCP.t = setTimeout(mcpSync, 10000); iaMcpUi(); return; } MCP.ws = ws;
  ws.onopen = () => { MCP.ok = true; MCP.fail = 0; ws.send(JSON.stringify({ t: 'hello', info: 'COPO ' + (typeof COPO_VERSION !== 'undefined' ? COPO_VERSION : ''), tools: mcpTools() })); iaMcpUi(); toast(tr('Claude Desktop est relié à COPO (relais MCP).')); };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t === 'call') MCP.q = MCP.q.then(() => mcpRun(m)).catch(() => { }); };
  ws.onclose = () => { const was = MCP.ok; MCP.ws = null; MCP.ok = false; iaMcpUi(); if (was) toast(tr('Relais MCP déconnecté.')); MCP.fail++; MCP.t = setTimeout(mcpSync, Math.min(15000, 1500 * 2 ** Math.min(MCP.fail, 4))); };
  ws.onerror = () => { }; iaMcpUi(); }
async function mcpRun(m) { const send = o => { if (MCP.ws && MCP.ws.readyState === 1) MCP.ws.send(JSON.stringify({ t: 'result', id: m.id, ...o })); };
  try { if (m.name === 'get_view_image') { draw(); const k = Math.min(1, 1280 / Math.max(1, cv.width)), c2 = document.createElement('canvas'); c2.width = Math.round(cv.width * k); c2.height = Math.round(cv.height * k); const g = c2.getContext('2d'); g.fillStyle = getComputedStyle(cv).backgroundColor && getComputedStyle(cv).backgroundColor !== 'rgba(0, 0, 0, 0)' ? getComputedStyle(cv).backgroundColor : '#2b2b2b'; g.fillRect(0, 0, c2.width, c2.height); g.drawImage(cv, 0, 0, c2.width, c2.height); const u = c2.toDataURL('image/png'); return send({ image: { data: u.slice(u.indexOf(',') + 1), mime: 'image/png' }, out: { note: 'COPO 2D view' } }); }
    if (m.name === 'open_simulation') { act('v3d'); return send({ out: { ok: true } }); }
    const T = IA_FN[m.name]; if (!T) return send({ error: 'unknown tool ' + m.name });
    if (!T.ro && IA.busy) return send({ error: 'the assistant inside COPO is busy; try again in a moment' });
    const mark = !T.ro && !IA.prop ? hist[hi] : null; if (!T.ro && IA.prop && IA.prop.view === 'before') iaView('after');
    const made = [], o = await T.run(m.args || {}, made);
    if (!T.ro) { if (!IA.prop) { IA.prop = { mark, steps: [], warns: [], view: 'after', late: [], src: 'mcp' }; if (!IA.open) iaToggle(true); } const P = IA.prop; commit(); draw(); renderSel(); iaCollapse(P.mark);
      if (o.step) P.steps.push({ t: o.step, ok: !o.err, e: o.err }); if (o.warn) P.warns.push(...o.warn); iaPropRender(P);
      o.out = { ...(o.out && typeof o.out === 'object' ? o.out : { result: o.out }), preview: 'Shown in COPO as a preview: the user applies or rejects it there.' }; }
    send({ out: o.out }); }
  catch (e) { send({ error: e.message || String(e) }); } }
function iaMcpUi() { const c = iaCfg(), st = $('#iaMcpState'), b = $('#iaMcpBadge'); const txt = !c.mcp ? tr('Relais désactivé.') : MCP.ok ? tr('Relié : Claude Desktop peut piloter COPO.') : tr('En attente du relais (Claude Desktop lancé avec l’extension COPO ?)');
  if (st) { st.textContent = txt; st.className = 'hint' + (MCP.ok ? ' ok' : ''); } if (b) { b.hidden = !c.mcp; b.classList.toggle('on', MCP.ok); b.title = txt; } }

(function iaInit() {
  const btn = $('#iaBtn'); if (!btn) return; btn.onclick = () => iaToggle();
  $('#iaClose').onclick = () => iaToggle(false); $('#iaCfg').onclick = () => cfgOpen('ia');
  $('#iaNew').onclick = () => { if (IA.busy) return; if (IA.prop) iaDecide(true, true); IA.msgs = []; $('#iaLog').innerHTML = ''; iaAdd('note', tr('Nouvelle conversation.')); };
  const inp = $('#iaIn'); inp.placeholder = tr('Décrivez ce que vous voulez faire…'); inp.setAttribute('aria-label', tr('Demande à l’assistant')); const go = () => { if (IA.busy) { IA.stop = true; return; } const t = inp.value; inp.value = ''; iaSend(t); };
  $('#iaSend').onclick = go; inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } });
  $$('#iaChips button').forEach(b => b.onclick = () => iaSend(b.textContent));
  $$('#iaModes button').forEach(b => b.onclick = () => { const c = iaCfg(); c.mode = b.dataset.m; iaCfgSet(c); iaCfgFill(); });
  for (const id of ['#iaProv', '#iaLocal']) $(id).addEventListener('change', () => { iaCfgSave(); iaCfgFill(); });
  for (const id of ['#iaKey', '#iaOrKey', '#iaLocalUrl', '#iaModelIn']) $(id).addEventListener('change', () => { iaCfgSave(); if (id !== '#iaModelIn') iaCfgFill(); });
  $('#iaTest').onclick = () => iaLoadModels(); $('#iaOrLogin').onclick = iaOrLogin; $('#iaOrOut').onclick = () => { iaKeySet('or', ''); iaCfgFill(); };
  $('#iaProv').innerHTML = Object.entries(IA_PROV).map(([k, P]) => '<option value="' + k + '">' + P.n + '</option>').join(''); $('#iaLocal').innerHTML = Object.entries(IA_LOCAL).map(([k, P]) => '<option value="' + k + '">' + P.n + '</option>').join('');
  $('#iaMcpOn').addEventListener('change', () => { const c = iaCfg(); c.mcp = $('#iaMcpOn').checked; iaCfgSet(c); MCP.fail = 0; mcpSync(); });
  $('#iaMcpUrl').addEventListener('change', () => { const c = iaCfg(); c.mcpUrl = $('#iaMcpUrl').value.trim(); iaCfgSet(c); if (MCP.ws) { MCP.ws.onclose = null; MCP.ws.close(); MCP.ws = null; } mcpSync(); });
  iaCfgFill(); if (LS.get('copo.iaOpen')) iaToggle(true); iaOrReturn(); mcpSync();
})();
