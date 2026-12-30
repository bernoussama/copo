// Headless COPO CAM engine running COPO's real JS modules inside a clean Node vm context.
// Uses COPO's own acorn dependency shaker (same mechanism as js/app.js wkBoot) so geometry,
// DXF import, Clipper offsets, toolpath computation, and G-code post-processors are 100% faithful.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const COPO_ROOT = path.resolve(__dirname, '..');

const ENGINE_ROOTS = [
  'COPO_VERSION',
  'computeTP', 'tpSig', 'moveStats', 'importDXF', 'makeGcode', 'gcPrep',
  'POSTS', 'VPOSTS', 'DEFAULT_TOOLS', 'DEFAULT_LAYERS', 'MACH_DEF', 'LIB_MATS', 'VT_MAT',
  'newForm', 'S', 'tpDef', 'tpPackAll', 'tpUnpackAll', 'vclrRelink', 'migrateShape',
  'bbox', 'area', 'originOf', 'originKey', 'originLabel', 'machineEff', 'postOf',
  'tpAutoName', 'tpFn', 'toolDef', 'TPC', 'TPC_K', 'tpRun', 'snapObj', 'snapState',
  'mkShape', 'layerOf', 'shapeById', 'allowNorm', 'projMat', 'refresh', 'transformShape',
  'dxfParse', 'relGrid', 'relSm', 'relMesh', 'relUnpack', 'relPack', 'relGenGrid',
  'relStore', 'relPrecK', 'REL_GEN_V', 'imgData', 'b64ToF32', 'f32ToB64',
  'tr', 'trf', 'LANG', 'UNIT', 'uid', 'projJSON',
];

const SHAKER_FN = `(function(src, roots) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest' }), decl = new Map(), order = [];
  const pat = (n, out) => {
    if (!n) return;
    if (n.type === 'Identifier') out.push(n.name);
    else if (n.type === 'ObjectPattern') n.properties.forEach(q => pat(q.value || q.argument, out));
    else if (n.type === 'ArrayPattern') n.elements.forEach(q => pat(q, out));
    else if (n.type === 'AssignmentPattern') pat(n.left, out);
    else if (n.type === 'RestElement') pat(n.argument, out);
  };
  for (const st of ast.body) {
    const names = [];
    if ((st.type === 'FunctionDeclaration' || st.type === 'ClassDeclaration') && st.id) names.push(st.id.name);
    else if (st.type === 'VariableDeclaration') for (const d of st.declarations) pat(d.id, names);
    const r = { st, names };
    order.push(r);
    for (const n of names) decl.set(n, r);
  }
  const refs = r => {
    const o = new Set();
    let pv = null;
    for (const tk of acorn.tokenizer(src.slice(r.st.start, r.st.end), { ecmaVersion: 'latest' })) {
      if (tk.type.label === 'name' && !(pv && (pv.type.label === '.' || pv.type.label === '?.'))) o.add(tk.value);
      pv = tk;
    }
    return o;
  };
  const tgt = st => {
    if (st.type !== 'ExpressionStatement') return null;
    const e = st.expression;
    if (e.type === 'CallExpression' && e.callee.type === 'MemberExpression' && e.callee.object.name === 'Object'
      && /^(assign|defineProperty)$/.test(e.callee.property.name) && e.arguments[0] && e.arguments[0].type === 'Identifier') {
      return e.arguments[0].name;
    }
    if (e.type === 'AssignmentExpression' && e.left.type === 'MemberExpression' && e.left.object.type === 'Identifier') {
      return e.left.object.name;
    }
    return null;
  };
  const extra = order.filter(r => !r.names.length && tgt(r.st)), need = new Set(), q = roots.slice();
  for (let more = true; more;) {
    while (q.length) {
      const r = decl.get(q.pop());
      if (!r || need.has(r)) continue;
      need.add(r);
      for (const x of refs(r)) if (decl.has(x)) q.push(x);
    }
    more = false;
    for (const r of extra) {
      if (!need.has(r) && need.has(decl.get(tgt(r.st)))) {
        need.add(r);
        more = true;
        for (const x of refs(r)) if (decl.has(x)) q.push(x);
      }
    }
  }
  let out = '';
  for (const r of order) {
    if (!need.has(r)) continue;
    const st = r.st, t = src.slice(st.start, st.end);
    if (!r.names.length) out += 'try { ' + t + ' } catch (e) { }\\n';
    else if (st.type === 'FunctionDeclaration') out += t + '\\n';
    else if (st.type === 'ClassDeclaration') out += 'var ' + st.id.name + ' = ' + t + ';\\n';
    else if (st.type === 'VariableDeclaration') {
      out += 'var ' + r.names.join(', ') + ';\\n';
      for (const d of st.declarations) {
        if (d.init) out += 'try { (' + src.slice(d.id.start, d.id.end) + ' = ' + src.slice(d.init.start, d.init.end) + '); } catch (e) { }\\n';
      }
    }
  }
  return out;
})`;

// Cached shaken bundle across multiple CopoEngine instances in the same process.
let cachedBundle = null;
let cachedLibs = null;

function loadBundleSources() {
  if (cachedBundle && cachedLibs) return { bundle: cachedBundle, libs: cachedLibs };
  const html = fs.readFileSync(path.join(COPO_ROOT, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => m[1].split('?')[0]);
  const libPaths = scripts.filter(s => /^lib\/(clipper|d3-delaunay|vor-wasm|adaptive-wasm)/i.test(s));
  const ownPaths = scripts.filter(s => /^(data|lang|js)\//.test(s));
  cachedLibs = libPaths.map(rel => ({ rel, code: fs.readFileSync(path.join(COPO_ROOT, rel), 'utf8') }));

  const acornCode = fs.readFileSync(path.join(COPO_ROOT, 'lib/acorn.min.js'), 'utf8');
  const ownSrc = ownPaths.map(rel => fs.readFileSync(path.join(COPO_ROOT, rel), 'utf8')).join('\n;\n');
  const shakeCtx = vm.createContext({ Map, Set, Array, Object, RegExp, String, Number, Boolean, Math, Error, console });
  vm.runInContext(acornCode, shakeCtx, { filename: 'lib/acorn.min.js' });
  const shake = vm.runInContext(SHAKER_FN, shakeCtx, { filename: 'copo-shaker.js' });
  cachedBundle = shake(ownSrc, ENGINE_ROOTS);
  return { bundle: cachedBundle, libs: cachedLibs };
}

function round(v, d = 4) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

/**
 * GRBL arc consistency check (same criterion as tests/verifier-gcode.js arcsRefuses):
 * flags G2/G3 I/J arcs where start and end radii diverge by > 0.005mm and (> 0.5mm or > 0.1% R).
 */
function checkGrblArcs(gcode) {
  let x = 0, y = 0, mode = 0, inc = false;
  const bad = [];
  const lines = gcode.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const t = lines[n].replace(/\(.*?\)|;.*/g, '').toUpperCase();
    if (/G91(?!\.)/.test(t)) inc = true;
    if (/G90(?!\.)/.test(t)) inc = false;
    const w = {};
    t.replace(/([GXYIJ])\s*(-?[\d.]+)/g, (_, k, v) => {
      if (k === 'G') { if (+v <= 3 && !/\./.test(v)) mode = +v; }
      else w[k] = +v;
    });
    if (inc || (w.X == null && w.Y == null)) continue;
    const nx = w.X ?? x, ny = w.Y ?? y;
    if ((mode === 2 || mode === 3) && (w.I != null || w.J != null)) {
      const r0 = Math.hypot(w.I || 0, w.J || 0);
      const r1 = Math.hypot(nx - x - (w.I || 0), ny - y - (w.J || 0));
      const d = Math.abs(r1 - r0);
      if (d > 0.005 && (d > 0.5 || d > 0.001 * r0)) {
        bad.push(`Line ${n + 1}: GRBL arc radius mismatch (${d.toFixed(4)} mm): ${lines[n].trim()}`);
      }
    }
    x = nx; y = ny;
  }
  return bad;
}

const SIDE_ALIASES = { out: 'out', outside: 'out', exterior: 'out', in: 'in', inside: 'in', interior: 'in', on: 'on', online: 'on', center: 'on' };
const DIR_ALIASES = { climb: 'climb', conv: 'conv', conventional: 'conv', grain: 'grain', zz: 'zz' };
const TYPE_ALIASES = {
  profile: 'profile', contour: 'profile', cutout: 'profile',
  pocket: 'pocket',
  drill: 'drill', drilling: 'drill',
  vcarve: 'vcarve', engrave: 'vcarve',
  chamfer: 'chamfer',
  thread: 'thread',
  relief: 'relief',
};

export class CopoEngine {
  constructor({ lang = 'en' } = {}) {
    this.lang = lang === 'fr' ? 'fr' : 'en';
    const { bundle, libs } = loadBundleSources();

    // Redirect all VM console output to stderr so MCP stdout stays strictly JSON-RPC.
    const stderrConsole = {
      log: (...a) => process.stderr.write('[copo] ' + a.join(' ') + '\n'),
      info: (...a) => process.stderr.write('[copo] ' + a.join(' ') + '\n'),
      warn: (...a) => process.stderr.write('[copo warn] ' + a.join(' ') + '\n'),
      error: (...a) => process.stderr.write('[copo err] ' + a.join(' ') + '\n'),
      debug: () => {},
    };

    const ctxObj = {
      console: stderrConsole,
      Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Map, Set, WeakMap, WeakSet,
      Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, Uint8ClampedArray,
      BigInt, BigInt64Array, BigUint64Array, ArrayBuffer, SharedArrayBuffer, DataView, WebAssembly,
      Error, TypeError, RangeError, SyntaxError, Promise, Symbol, Proxy, Reflect,
      parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent, btoa, atob,
      setTimeout, clearTimeout, setInterval, clearInterval, performance, URL, TextEncoder, TextDecoder,
      structuredClone,
      LDICT: {},
      COPO_LANGS: [
        { k: 'fr', name: 'Français', short: 'FR' },
        { k: 'en', name: 'English', short: 'EN' },
      ],
      COPO_LANG: (k, d) => { ctxObj.LDICT[k] = d; },
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      navigator: { language: this.lang, userAgent: 'Mozilla/5.0 (COPO-Headless)' },
      location: { search: '', href: 'http://localhost/' },
      document: {
        querySelector: () => null,
        querySelectorAll: () => [],
        getElementById: () => null,
        addEventListener: () => {},
        documentElement: { dataset: {} },
        body: {},
      },
    };
    ctxObj.window = ctxObj;
    ctxObj.self = ctxObj;
    ctxObj.globalThis = ctxObj;
    this.ctx = vm.createContext(ctxObj);

    for (const lib of libs) {
      vm.runInContext(lib.code, this.ctx, { filename: lib.rel });
    }
    vm.runInContext(bundle, this.ctx, { filename: 'copo-headless.js' });

    // Stub UI/DOM-only helpers so COPO functions like importDXF / mkShape never touch DOM.
    vm.runInContext(`
      LANG = ${JSON.stringify(this.lang)};
      renderLayers = function() {};
      renderTools = function() {};
      renderSel = function() {};
      renderGuides = function() {};
      renderTpList = function() {};
      renderForm = function() {};
      renderGcode = function() {};
      syncStock = function() {};
      toast = function() {};
      draw = function() {};
      fit = function() {};
      commit = function() {};
      autosave = function() {};
      tpIdbSave = function() {};
      idbPutImg = function() { return Promise.resolve(); };
      if (typeof relGrid === 'undefined' || !relGrid) relGrid = {};
      if (typeof relMesh === 'undefined' || !relMesh) relMesh = {};
      if (typeof imgData === 'undefined' || !imgData) imgData = {};
      if (typeof relSm === 'undefined' || !relSm) relSm = new Map();
    `, this.ctx);

    this.version = String(vm.runInContext(`typeof COPO_VERSION === 'string' ? COPO_VERSION : '1.0'`, this.ctx));
    this.resetProject();
  }

  _run(fnSrc, ...args) {
    const fn = vm.runInContext(`(${fnSrc})`, this.ctx);
    return fn(...args);
  }

  resetProject() {
    this._run(`() => {
      S.meta = {};
      S.stock = { w: 300, h: 200, t: 18, originXY: 'bl', originZ: 'top', offX: 0, offY: 0, mat: 'softwood' };
      S.shapes = [];
      S.sel = new Set();
      S.tools = DEFAULT_TOOLS();
      S.tps = [];
      S.layers = DEFAULT_LAYERS();
      S.layerActive = S.layers[0].id;
      S.images = [];
      S.imgSel = null;
      S.relief = { items: [], show: true, res: 0.3 };
      S.relSel = null;
      S.guides = { x: [], y: [] };
      S.dims = [];
      S.selDim = null;
      S.machine = { ...MACH_DEF };
      for (const k of Object.keys(relGrid)) delete relGrid[k];
      for (const k of Object.keys(relMesh)) delete relMesh[k];
      for (const k of Object.keys(imgData)) delete imgData[k];
      relSm.clear();
      TPC.clear();
    }`);
  }

  _summarizeShapes() {
    return this._run(`() => {
      return S.shapes.map(s => {
        const P = s.pts || [];
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of P) {
          if (p[0] < x0) x0 = p[0];
          if (p[1] < y0) y0 = p[1];
          if (p[0] > x1) x1 = p[0];
          if (p[1] > y1) y1 = p[1];
        }
        const w = P.length ? x1 - x0 : 0;
        const h = P.length ? y1 - y0 : 0;
        const cx = P.length ? (x0 + x1) / 2 : 0;
        const cy = P.length ? (y0 + y1) / 2 : 0;
        let isCircle = false;
        let dia = null;
        if (s.closed && P.length >= 8 && w > 1e-4 && Math.abs(w - h) <= Math.max(0.05, 0.015 * Math.max(w, h))) {
          const rExp = (w + h) / 4;
          let maxDev = 0;
          for (const p of P) {
            const dev = Math.abs(Math.hypot(p[0] - cx, p[1] - cy) - rExp);
            if (dev > maxDev) maxDev = dev;
          }
          if (maxDev <= Math.max(0.05, 0.02 * rExp)) {
            isCircle = true;
            dia = (w + h) / 2;
          }
        }
        const lay = layerOf(s);
        return {
          id: s.id,
          closed: !!s.closed,
          layer_id: lay.id,
          layer_name: lay.name,
          node_count: (s.nodes || []).length,
          point_count: P.length,
          bounds: P.length ? { x0, y0, x1, y1, width: w, height: h, cx, cy } : null,
          area_mm2: s.closed && P.length > 2 ? Math.abs(area(P)) : 0,
          is_circle: isCircle,
          diameter_mm: dia,
        };
      });
    }`).map(s => ({
      ...s,
      bounds: s.bounds ? {
        x0: round(s.bounds.x0, 3), y0: round(s.bounds.y0, 3),
        x1: round(s.bounds.x1, 3), y1: round(s.bounds.y1, 3),
        width: round(s.bounds.width, 3), height: round(s.bounds.height, 3),
        cx: round(s.bounds.cx, 3), cy: round(s.bounds.cy, 3),
      } : null,
      area_mm2: round(s.area_mm2, 3),
      diameter_mm: s.diameter_mm != null ? round(s.diameter_mm, 3) : null,
    }));
  }

  _summarizeOperations() {
    return this._run(`() => {
      return S.tps.map((tp, index) => {
        const tool = S.tools.find(t => t.id === tp.toolId) || null;
        return {
          index,
          id: tp.id,
          name: tp.name,
          type: tp.type,
          tool_id: tp.toolId,
          tool_name: tool ? tool.name : null,
          shape_ids: (tp.shapeIds || []).slice(),
          face: tp.face === 2 ? 2 : 1,
          visible: tp.visible !== false,
          params: tp.p || {},
          move_count: (tp.moves || []).length,
          stats: tp.stats || null,
          info: tp.info || '',
          warnings: (tp.warns || []).slice(),
          error: tp.err || null,
        };
      });
    }`).map(op => ({
      ...op,
      estimated_time_min: op.stats ? round(op.stats.min, 3) : 0,
      cut_length_mm: op.stats ? round(op.stats.cut, 2) : 0,
    }));
  }

  loadDxfText(dxfText, { filename = 'input.dxf', clear = true, fit_stock = false, stock_margin = 10 } = {}) {
    if (clear) this.resetProject();
    const res = this._run(`(text, name, fitStock, margin) => {
      if (!S.meta.name && name) S.meta.name = name.replace(/^.*[\\\\/]/, '').replace(/\\.dxf$/i, '');
      const r = importDXF(text);
      if (fitStock && S.shapes.length) {
        const bb = bbox(S.shapes);
        const m = Math.max(0, +margin || 0);
        S.stock.w = +(bb.w + 2 * m).toFixed(3);
        S.stock.h = +(bb.h + 2 * m).toFixed(3);
        const dx = (S.stock.w - bb.w) / 2 - bb.x0;
        const dy = (S.stock.h - bb.h) / 2 - bb.y0;
        for (const s of S.shapes) {
          transformShape(s, q => [q[0] + dx, q[1] + dy]);
          refresh(s);
        }
      }
      const bb = S.shapes.length ? bbox(S.shapes) : null;
      return {
        imported_count: r.n,
        closed_count: r.nc,
        open_count: r.n - r.nc,
        file_unit: r.unit || 'mm (assumed)',
        skipped_entities: r.skip || {},
        bounds: bb ? { x0: bb.x0, y0: bb.y0, x1: bb.x1, y1: bb.y1, width: bb.w, height: bb.h } : null,
        fits_stock: bb ? (bb.x0 >= -1e-3 && bb.y0 >= -1e-3 && bb.x1 <= S.stock.w + 1e-3 && bb.y1 <= S.stock.h + 1e-3) : true,
        stock: { ...S.stock },
        layers: S.layers.map(l => ({ id: l.id, name: l.name, visible: l.visible, face: l.face === 2 ? 2 : 1 })),
      };
    }`, dxfText, filename, !!fit_stock, stock_margin);

    const shapes = this._summarizeShapes();
    return {
      ...res,
      bounds: res.bounds ? {
        x0: round(res.bounds.x0, 3), y0: round(res.bounds.y0, 3),
        x1: round(res.bounds.x1, 3), y1: round(res.bounds.y1, 3),
        width: round(res.bounds.width, 3), height: round(res.bounds.height, 3),
      } : null,
      shapes,
    };
  }

  loadProjectText(projectJsonText, { recompute = true } = {}) {
    const o = JSON.parse(projectJsonText);
    if (!o || !Array.isArray(o.shapes) || !o.stock) {
      throw new Error('Invalid COPO project file: missing "shapes" or "stock".');
    }
    this.resetProject();
    this._run(`(o, doRecompute) => {
      if (o.imgData) {
        for (const [k, v] of Object.entries(o.imgData)) imgData[k] = v;
      }
      if (o.relData) {
        for (const [k, v] of Object.entries(o.relData)) { relGrid[k] = relUnpack(v); relSm.delete(k); }
      }
      if (o.relMesh) {
        for (const [k, v] of Object.entries(o.relMesh)) {
          try { relMesh[k] = b64ToF32(v); } catch {}
        }
      }
      if (o.tpData && !doRecompute) tpUnpackAll(o.tpData);
      S.meta = o.meta || {};
      S.stock = { offX: 0, offY: 0, ...o.stock };
      S.stock.originXY = originKey(S.stock);
      S.layers = o.layers && o.layers.length ? o.layers : DEFAULT_LAYERS();
      S.layerActive = S.layers.find(l => l.id === o.layerActive) ? o.layerActive : S.layers[0].id;
      S.shapes = (o.shapes || []).map(migrateShape);
      if (o.tools && o.tools.length) S.tools = o.tools;
      S.tps = (o.tps || []).map(t => ({ ...t }));
      vclrRelink();
      S.relief = o.relief && Array.isArray(o.relief.items)
        ? { show: true, res: 0.3, ...o.relief, items: o.relief.items.map(i => ({ ...i })) }
        : { items: [], show: true, res: 0.3 };
      for (const it of S.relief.items) {
        if (it.top === undefined) it.top = 0;
        if (it.kind === 'gen' && it.gen && it.gen.polys && !relGrid[it.id] && it.gen.gv === REL_GEN_V) {
          const R = relGenGrid(it.gen);
          relStore(it.id, R.g);
        }
      }
      S.probe = o.probe && Array.isArray(o.probe.grids) ? { grids: o.probe.grids.map(g => ({ ...g })) } : { grids: [] };
      S.guides = o.guides || { x: [], y: [] };
      S.dims = o.dims || [];
      S.dimsOff = !!o.dimsOff;
      S.images = (o.images || []).map(i => ({ ...i }));
      if (o.machine && typeof o.machine === 'object') {
        S.machine = { ...MACH_DEF, ...o.machine };
      }
      TPC.clear();
      if (doRecompute) {
        for (const tp of S.tps) computeTP(tp);
      }
    }`, o, recompute);

    return this.getState({ include_shapes: true });
  }

  listTools() {
    return this._run(`() => ({
      tools: S.tools.map(t => ({ ...t })),
      materials: (typeof LIB_MATS !== 'undefined' ? LIB_MATS : []).map(([id, label]) => ({ id, label })),
      builtin_posts: Object.entries(POSTS).map(([id, p]) => ({ id, label: p.label, ext: p.ext })),
      vectric_posts: Object.keys(VPOSTS || {}).map(k => 'vpu:' + k),
    })`);
  }

  getState({ include_shapes = true } = {}) {
    const base = this._run(`() => ({
      copo_version: typeof COPO_VERSION === 'string' ? COPO_VERSION : 'unknown',
      meta: { ...(S.meta || {}) },
      stock: { ...S.stock },
      machine: { ...S.machine },
      layers: S.layers.map(l => ({ id: l.id, name: l.name, visible: l.visible, locked: !!l.locked, face: l.face === 2 ? 2 : 1 })),
      tools: S.tools.map(t => ({ ...t })),
      shape_count: S.shapes.length,
      closed_shape_count: S.shapes.filter(s => s.closed).length,
      bounds: S.shapes.length ? bbox(S.shapes) : null,
    })`);
    return {
      ...base,
      bounds: base.bounds ? {
        x0: round(base.bounds.x0, 3), y0: round(base.bounds.y0, 3),
        x1: round(base.bounds.x1, 3), y1: round(base.bounds.y1, 3),
        width: round(base.bounds.w, 3), height: round(base.bounds.h, 3),
      } : null,
      ...(include_shapes ? { shapes: this._summarizeShapes() } : {}),
      operations: this._summarizeOperations(),
    };
  }

  configureStock(cfg = {}) {
    this._run(`(cfg) => {
      if (cfg.project_name != null) S.meta.name = String(cfg.project_name);
      if (cfg.width != null) {
        const w = +cfg.width; if (!(w > 0)) throw new Error('Stock width must be > 0.');
        S.stock.w = w;
      }
      if (cfg.height != null) {
        const h = +cfg.height; if (!(h > 0)) throw new Error('Stock height must be > 0.');
        S.stock.h = h;
      }
      if (cfg.thickness != null) {
        const t = +cfg.thickness; if (!(t > 0)) throw new Error('Stock thickness must be > 0.');
        S.stock.t = t;
      }
      if (cfg.material != null) {
        const raw = String(cfg.material).trim();
        const key = (typeof VT_MAT !== 'undefined' && VT_MAT[raw.toLowerCase()]) || raw;
        if (typeof LIB_MATS !== 'undefined' && LIB_MATS.some(([id]) => id === key)) {
          S.stock.mat = key;
        }
        S.meta.material = raw;
      }
      if (cfg.origin_xy != null) {
        S.stock.originXY = originKey({ originXY: String(cfg.origin_xy) });
      }
      if (cfg.origin_z != null) {
        const oz = String(cfg.origin_z).toLowerCase();
        if (oz !== 'top' && oz !== 'bottom') throw new Error('origin_z must be "top" or "bottom".');
        S.stock.originZ = oz;
      }
      if (cfg.offset_x != null) S.stock.offX = +cfg.offset_x || 0;
      if (cfg.offset_y != null) S.stock.offY = +cfg.offset_y || 0;
      if (cfg.post != null) {
        const p = String(cfg.post);
        if (p.startsWith('vpu:')) {
          const k = p.slice(4);
          if (!VPOSTS || !VPOSTS[k]) throw new Error('Unknown Vectric post-processor: ' + p);
          S.machine.post = p;
          S.machine.vpText = VPOSTS[k];
          S.machine.vpName = k;
        } else if (POSTS[p]) {
          S.machine.post = p;
          delete S.machine.vpText;
          delete S.machine.vpName;
        } else {
          throw new Error('Unknown post-processor: ' + p);
        }
      }
      if (cfg.safe_z != null) S.machine.safeZ = +cfg.safe_z;
      if (cfg.clear_z != null) S.machine.clearZ = +cfg.clear_z;
      if (cfg.rapid != null) S.machine.rapid = +cfg.rapid;
      if (cfg.max_feed != null) S.machine.maxFeed = +cfg.max_feed;
      if (cfg.arcs != null) S.machine.arcs = !!cfg.arcs;
      if (cfg.comments != null) S.machine.comments = !!cfg.comments;

      const normTool = (spec, existing) => {
        const base = existing || {
          id: spec.id || ('t_' + uid()),
          num: S.tools.reduce((m, t) => Math.max(m, +t.num || 0), 0) + 1,
          name: spec.name || 'Custom tool',
          type: spec.type || 'flat',
          dia: +(spec.dia ?? spec.diameter ?? 6),
          flutes: +(spec.flutes ?? 2),
          angle: +(spec.angle ?? (spec.type === 'drill' ? 118 : 90)),
          rpm: +(spec.rpm ?? 18000),
          feed: +(spec.feed ?? 1200),
          plunge: +(spec.plunge ?? 300),
          pass: +(spec.pass ?? spec.stepdown ?? 2),
          over: +(spec.over ?? spec.stepover_pct ?? 40),
        };
        const out = { ...base };
        if (spec.id != null) out.id = String(spec.id);
        if (spec.num != null) out.num = +spec.num;
        if (spec.name != null) out.name = String(spec.name);
        if (spec.type != null) out.type = String(spec.type);
        if (spec.dia != null || spec.diameter != null) out.dia = +(spec.dia ?? spec.diameter);
        if (spec.flutes != null) out.flutes = +spec.flutes;
        if (spec.angle != null) out.angle = +spec.angle;
        if (spec.rpm != null) out.rpm = +spec.rpm;
        if (spec.feed != null) out.feed = +spec.feed;
        if (spec.plunge != null) out.plunge = +spec.plunge;
        if (spec.pass != null || spec.stepdown != null) out.pass = +(spec.pass ?? spec.stepdown);
        if (spec.over != null || spec.stepover_pct != null) out.over = +(spec.over ?? spec.stepover_pct);
        if (!(out.dia > 0)) throw new Error('Tool diameter must be > 0.');
        return out;
      };

      if (Array.isArray(cfg.tools)) {
        S.tools = cfg.tools.map(spec => normTool(spec, null));
      }
      if (cfg.add_tool && typeof cfg.add_tool === 'object') {
        const t = normTool(cfg.add_tool, null);
        const idx = S.tools.findIndex(x => x.id === t.id);
        if (idx >= 0) S.tools[idx] = t; else S.tools.push(t);
      }
      if (cfg.update_tool && typeof cfg.update_tool === 'object') {
        const idx = S.tools.findIndex(x => x.id === cfg.update_tool.id || (cfg.update_tool.num != null && x.num === +cfg.update_tool.num));
        if (idx < 0) throw new Error('Tool not found to update: ' + JSON.stringify(cfg.update_tool.id ?? cfg.update_tool.num));
        S.tools[idx] = normTool(cfg.update_tool, S.tools[idx]);
      }
    }`, cfg);

    return this.getState({ include_shapes: false });
  }

  _buildOperation(spec) {
    if (!spec || typeof spec !== 'object') {
      throw new Error('Operation must be an object.');
    }
    const rawType = String(spec.type || 'profile').toLowerCase();
    const type = TYPE_ALIASES[rawType];
    if (!type) {
      throw new Error(`Unsupported operation type "${spec.type}". Supported: profile (or contour), pocket, drill, vcarve, chamfer, thread.`);
    }

    return this._run(`(spec, type, sideMap, dirMap) => {
      // 1. Resolve tool
      let baseTool = null;
      if (spec.tool_id != null) {
        baseTool = S.tools.find(t => t.id === spec.tool_id || String(t.num) === String(spec.tool_id) || t.name === spec.tool_id) || null;
        if (!baseTool) throw new Error('Tool not found: ' + spec.tool_id);
      } else if (spec.tool && typeof spec.tool === 'object' && spec.tool.id) {
        baseTool = S.tools.find(t => t.id === spec.tool.id) || null;
      }
      if (!baseTool) {
        const pred = type === 'drill' ? (t => t.type === 'drill' || t.type === 'flat')
          : (type === 'vcarve' || type === 'chamfer') ? (t => t.type === 'v')
          : (t => t.type === 'flat' || t.type === 'ball');
        baseTool = toolDef(pred) || S.tools[0];
      }
      if (!baseTool) throw new Error('No tool available in project.');

      // Apply inline tool or feed/speed overrides via a dedicated tool record so we don't silently mutate other ops.
      const ov = { ...(spec.tool && typeof spec.tool === 'object' ? spec.tool : {}) };
      if (spec.feed != null) ov.feed = +spec.feed;
      if (spec.plunge != null) ov.plunge = +spec.plunge;
      if (spec.rpm != null) ov.rpm = +spec.rpm;
      const hasToolOv = Object.keys(ov).some(k => k !== 'id');
      let tool = baseTool;
      if (hasToolOv) {
        const merged = {
          ...baseTool,
          ...(ov.name != null ? { name: String(ov.name) } : {}),
          ...(ov.type != null ? { type: String(ov.type) } : {}),
          ...(ov.dia != null || ov.diameter != null ? { dia: +(ov.dia ?? ov.diameter) } : {}),
          ...(ov.flutes != null ? { flutes: +ov.flutes } : {}),
          ...(ov.angle != null ? { angle: +ov.angle } : {}),
          ...(ov.rpm != null ? { rpm: +ov.rpm } : {}),
          ...(ov.feed != null ? { feed: +ov.feed } : {}),
          ...(ov.plunge != null ? { plunge: +ov.plunge } : {}),
          ...(ov.pass != null || ov.stepdown != null ? { pass: +(ov.pass ?? ov.stepdown) } : {}),
          ...(ov.over != null || ov.stepover_pct != null ? { over: +(ov.over ?? ov.stepover_pct) } : {}),
        };
        const same = S.tools.find(t =>
          t.type === merged.type && t.dia === merged.dia && t.rpm === merged.rpm &&
          t.feed === merged.feed && t.plunge === merged.plunge && t.pass === merged.pass && t.over === merged.over &&
          (ov.name == null || t.name === merged.name)
        );
        if (same) {
          tool = same;
        } else {
          merged.id = ov.id || ('t_' + uid());
          merged.num = ov.num != null ? +ov.num : S.tools.reduce((m, t) => Math.max(m, +t.num || 0), 0) + 1;
          if (!ov.name) merged.name = baseTool.name + ' (' + merged.feed + 'mm/min)';
          S.tools.push(merged);
          tool = merged;
        }
      }

      // 2. Resolve target shapes
      let shapeIds = [];
      if (Array.isArray(spec.shape_ids) && spec.shape_ids.length) {
        for (const id of spec.shape_ids) {
          if (!shapeById(id)) throw new Error('Shape not found: ' + id);
        }
        shapeIds = spec.shape_ids.slice();
      } else if (spec.layer != null) {
        const q = String(spec.layer).trim().toLowerCase();
        const lay = S.layers.find(l =>
          l.id.toLowerCase() === q ||
          l.name.toLowerCase() === q ||
          l.name.toLowerCase() === ('dxf · ' + q) ||
          l.name.toLowerCase().endsWith('· ' + q)
        );
        if (!lay) throw new Error('Layer not found: ' + spec.layer + '. Available layers: ' + S.layers.map(l => l.name).join(', '));
        shapeIds = S.shapes.filter(s => s.layer === lay.id).map(s => s.id);
      } else {
        const needClosed = ['pocket', 'drill', 'chamfer', 'thread', 'vcarve'].includes(type) || !!spec.closed_only;
        shapeIds = S.shapes.filter(s => layerOf(s).visible && (!needClosed || s.closed)).map(s => s.id);
      }
      if (spec.closed_only) {
        shapeIds = shapeIds.filter(id => { const sh = shapeById(id); return sh && sh.closed; });
      }
      if (!shapeIds.length && type !== 'relief') {
        throw new Error('No matching shapes found for operation "' + (spec.name || type) + '".');
      }

      // 3. Build COPO parameter object from newForm() defaults
      const f = newForm();
      const p = { ...f };
      delete p.type; delete p.toolId; delete p.name; delete p.face;
      if (spec.params && typeof spec.params === 'object') Object.assign(p, spec.params);

      if (spec.side != null) {
        const s = sideMap[String(spec.side).toLowerCase()];
        if (!s) throw new Error('Invalid profile side: ' + spec.side);
        p.side = s;
      }
      if (spec.open_side != null) p.openSide = String(spec.open_side);
      if (spec.depth != null) p.depth = +spec.depth;
      if (spec.stepdown != null || spec.pass != null) p.pass = +(spec.stepdown ?? spec.pass);
      if (spec.stepover_pct != null) p.stepPct = +spec.stepover_pct;
      if (spec.strategy != null) p.strategy = String(spec.strategy);
      if (spec.raster_angle != null) p.rasterAng = +spec.raster_angle;
      if (spec.direction != null || spec.dir != null) {
        const d = dirMap[String(spec.direction ?? spec.dir).toLowerCase()];
        if (!d) throw new Error('Invalid cutting direction: ' + (spec.direction ?? spec.dir));
        p.dir = d;
      }
      if (spec.entry != null) p.entry = String(spec.entry);
      if (spec.ramp_len != null) p.rampLen = +spec.ramp_len;
      if (spec.arc_r != null) p.arcR = +spec.arc_r;
      if (spec.allowance != null || spec.allow != null) {
        p.allow = +(spec.allowance ?? spec.allow);
        if (p.allow > 0 && (!p.finish || p.finish === 'none')) p.finish = 'last';
      }
      if (spec.surc != null || spec.offset_allowance != null) p.surc = +(spec.surc ?? spec.offset_allowance);
      if (spec.finish != null) p.finish = String(spec.finish);
      if (spec.vstart != null) p.vstart = +spec.vstart;
      if (spec.peck != null) p.peck = +spec.peck;
      if (spec.dwell != null) p.dwell = +spec.dwell;
      if (spec.helix_holes != null) p.helixHoles = !!spec.helix_holes;
      if (spec.helix_pitch != null) p.helixPitch = +spec.helix_pitch;
      if (spec.chamfer_width != null) p.chW = +spec.chamfer_width;
      if (spec.chamfer_clearance != null) p.chClr = +spec.chamfer_clearance;
      if (spec.chamfer_side != null) p.chSide = sideMap[String(spec.chamfer_side).toLowerCase()] === 'in' ? 'in' : 'out';

      // Tabs: boolean or { count, length, height, shape }
      if (typeof spec.tabs === 'boolean') {
        p.tabs = spec.tabs;
      } else if (spec.tabs && typeof spec.tabs === 'object') {
        p.tabs = spec.tabs.enabled !== false;
        if (spec.tabs.count != null) p.tabN = +spec.tabs.count;
        if (spec.tabs.length != null) p.tabL = +spec.tabs.length;
        if (spec.tabs.height != null) p.tabH = +spec.tabs.height;
        if (spec.tabs.shape != null) p.tabShape = String(spec.tabs.shape);
      }
      if (spec.tab_count != null) { p.tabs = true; p.tabN = +spec.tab_count; }
      if (spec.tab_length != null) { p.tabs = true; p.tabL = +spec.tab_length; }
      if (spec.tab_height != null) { p.tabs = true; p.tabH = +spec.tab_height; }
      if (spec.tab_shape != null) { p.tabs = true; p.tabShape = String(spec.tab_shape); }

      const face = spec.face === 2 ? 2 : 1;
      const autoName = tpAutoName(tpFn(type, p), (shapeIds[0] && layerOf(shapeById(shapeIds[0])).name) || 'layer', tool, face);
      const tp = {
        id: spec.id || ('tp_' + uid()),
        name: spec.name ? String(spec.name) : autoName,
        nameAuto: !spec.name,
        type,
        toolId: tool.id,
        shapeIds,
        relIds: [],
        p,
        visible: spec.visible !== false,
        face,
      };
      return tp;
    }`, spec, type, SIDE_ALIASES, DIR_ALIASES);
  }

  addOperation(spec) {
    const tp = this._buildOperation(spec);
    this._run(`(tp) => {
      S.tps.push(tp);
      computeTP(tp);
    }`, tp);
    const ops = this._summarizeOperations();
    const added = ops[ops.length - 1];
    return {
      operation: added,
      total_operations: ops.length,
    };
  }

  setOperations(operations) {
    if (!Array.isArray(operations)) {
      throw new Error('operations must be an array.');
    }
    const built = operations.map(spec => this._buildOperation(spec));
    this._run(`(list) => {
      S.tps = list;
      TPC.clear();
      for (const tp of S.tps) computeTP(tp);
    }`, built);
    const ops = this._summarizeOperations();
    return {
      operations: ops,
      total_operations: ops.length,
      errors: ops.filter(o => o.error).map(o => ({ id: o.id, name: o.name, error: o.error })),
    };
  }

  generateGcode({ post = null, face = 'all', include_preview = false } = {}) {
    const res = this._run(`(postOverride, faceMode) => {
      // Recompute all visible operations freshly to guarantee up-to-date moves.
      for (const tp of S.tps) {
        if (tp.visible !== false) computeTP(tp);
      }
      const errors = S.tps.filter(t => t.visible !== false && t.err).map(t => ({ id: t.id, name: t.name, error: t.err }));
      const all = S.tps.filter(t => t.visible !== false && !t.err && t.moves && t.moves.length);
      const f1 = all.filter(t => t.face !== 2);
      const f2 = all.filter(t => t.face === 2);
      const selected = faceMode === '1' || faceMode === 1 ? f1 : (faceMode === '2' || faceMode === 2 ? f2 : f1.concat(f2));
      if (!selected.length) {
        const msg = errors.length
          ? 'No valid toolpaths to export. Operation errors: ' + errors.map(e => e.name + ': ' + e.error).join('; ')
          : 'No visible operations with moves to generate G-code. Add at least one operation first.';
        throw new Error(msg);
      }

      const M = { ...machineEff() };
      if (postOverride) {
        const p = String(postOverride);
        if (p.startsWith('vpu:')) {
          const k = p.slice(4);
          if (!VPOSTS || !VPOSTS[k]) throw new Error('Unknown Vectric post-processor: ' + p);
          M.post = p; M.vpText = VPOSTS[k]; M.vpName = k;
        } else if (POSTS[p]) {
          M.post = p; delete M.vpText; delete M.vpName;
        } else {
          throw new Error('Unknown post-processor: ' + p);
        }
      }

      const prepped = gcPrep(selected, S.stock, S.tools, M, 0);
      const gcode = makeGcode(prepped, S.tools, S.stock, M);
      const projectJson = projJSON();

      // Compute work-coordinate bounds and rapid/cut totals across all prepped moves.
      const [ox, oy] = originOf(S.stock);
      const RT = S.stock.rotary || {}, ROT = !!RT.on && +S.stock.t > 0, Dw = +S.stock.t || 0;
      const oz = ROT ? (RT.z0 === 'axis' ? Dw / 2 : 0) : (S.stock.originZ === 'bottom' ? +S.stock.t : 0);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      let totalMin = 0, totalCut = 0, totalRapid = 0;
      const warnings = [];
      for (const tp of prepped) {
        if (tp.warns && tp.warns.length) {
          for (const w of tp.warns) warnings.push(tp.name + ': ' + w);
        }
        const st = moveStats(tp.moves || [], +M.rapid || 3000, +M.acc || 0);
        totalMin += st.min;
        totalCut += st.cut;
        let px = null, py = null, pz = null;
        for (const m of tp.moves || []) {
          if (m.x === undefined) continue;
          const wx = m.x - ox, wy = m.y - oy, wz = m.z + oz;
          if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
          if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
          if (px !== null && m.g === 0) totalRapid += Math.hypot(m.x - px, m.y - py, m.z - pz);
          px = m.x; py = m.y; pz = m.z;
        }
      }

      return {
        gcode,
        projectJson,
        post: M.post,
        units: M.g20 ? 'in' : 'mm',
        bounds: Number.isFinite(minX) ? { min_x: minX, max_x: maxX, min_y: minY, max_y: maxY, min_z: minZ, max_z: maxZ } : null,
        estimated_time_min: totalMin,
        cut_length_mm: totalCut,
        rapid_length_mm: totalRapid,
        warnings,
        errors,
      };
    }`, post, face);

    const arcWarnings = checkGrblArcs(res.gcode);
    const allWarnings = [...res.warnings, ...arcWarnings];
    const lineList = res.gcode.split(/\r?\n/);
    const lineCount = lineList.length && lineList[lineList.length - 1] === '' ? lineList.length - 1 : lineList.length;

    const summary = {
      post: res.post,
      units: res.units,
      lines: lineCount,
      bytes: Buffer.byteLength(res.gcode, 'utf8'),
      bounds: res.bounds ? {
        min_x: round(res.bounds.min_x, 3), max_x: round(res.bounds.max_x, 3),
        min_y: round(res.bounds.min_y, 3), max_y: round(res.bounds.max_y, 3),
        min_z: round(res.bounds.min_z, 3), max_z: round(res.bounds.max_z, 3),
      } : null,
      estimated_time_min: round(res.estimated_time_min, 3),
      estimated_time_sec: round(res.estimated_time_min * 60, 1),
      cut_length_mm: round(res.cut_length_mm, 2),
      rapid_length_mm: round(res.rapid_length_mm, 2),
      operations: this._summarizeOperations(),
      warnings: allWarnings,
      errors: res.errors,
    };

    if (include_preview) {
      const nonEmpty = lineList.filter((_, i) => i < lineCount);
      summary.preview = nonEmpty.length <= 40
        ? nonEmpty.join('\n')
        : [...nonEmpty.slice(0, 25), `... (${nonEmpty.length - 35} lines omitted) ...`, ...nonEmpty.slice(-10)].join('\n');
    }

    return {
      gcode: res.gcode,
      projectJson: res.projectJson,
      summary,
    };
  }
}
