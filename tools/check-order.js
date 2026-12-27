// Vérifie l'ordre de chargement des fichiers de COPO : aucune instruction exécutée au chargement d'un fichier
// ne doit avoir besoin d'une fonction ou d'une variable déclarée dans un fichier chargé APRÈS lui (dans un même
// fichier, les fonctions sont « remontées » ; d'un fichier à l'autre, non : l'application planterait au démarrage).
// Les rappels différés (minuteries, promesses, suite d'une fonction async) doivent attendre COPO_READY.
//   node tools/check-order.js
'use strict';
const fs = require('node:fs'), path = require('node:path');
const R = path.resolve(__dirname, '..'), acorn = require(path.join(R, 'lib/acorn.min.js'));
const html = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
const FILES = [...html.matchAll(/<script src="((?:js|lang|data)\/[^"?]+)/g)].map(m => m[1]);
const PLAN = FILES.map(f => [f]);
let src = '', starts = []; for (const f of FILES) { starts.push(src.split('\n').length); src += fs.readFileSync(path.join(R, f), 'utf8') + '\n;\n'; }
const fileOfLine = ln => { let k = 0; for (let i = 0; i < starts.length; i++) if (ln >= starts[i]) k = i; return k; };
const ast = acorn.parse(src, { ecmaVersion: 'latest', locations: true });
// déclarations de premier niveau
const decl = new Map(), stmts = [], dup = []; // 1.739 : un nom déclaré deux fois au premier niveau (même dans deux fichiers) : la seconde déclaration remplace la première sans erreur
const pat = (n, out) => { if (!n) return; if (n.type === 'Identifier') out.push(n.name); else if (n.type === 'ObjectPattern') n.properties.forEach(q => pat(q.value || q.argument, out)); else if (n.type === 'ArrayPattern') n.elements.forEach(q => pat(q, out)); else if (n.type === 'AssignmentPattern') pat(n.left, out); else if (n.type === 'RestElement') pat(n.argument, out); };
for (const st of ast.body) {
  const names = []; if ((st.type === 'FunctionDeclaration' || st.type === 'ClassDeclaration') && st.id) names.push(st.id.name); else if (st.type === 'VariableDeclaration') for (const d of st.declarations) pat(d.id, names);
  const r = { st, names, file: fileOfLine(st.loc.start.line) }; stmts.push(r); for (const n of names) { const o = decl.get(n); if (o && o !== r) dup.push({ n, a: o, b: r }); decl.set(n, r); }
}
// identifiants lus par un nœud (read) et fonctions appelées (call), sans entrer dans les fonctions qui ne s'exécutent pas tout de suite
const SYNC = /^(forEach|map|filter|some|every|reduce|reduceRight|find|findIndex|findLast|flatMap|sort|from|call|apply)$/, LATER = /^(setTimeout|setInterval|requestAnimationFrame|queueMicrotask|requestIdleCallback|then|catch|finally)$/;
const deferred = [];
function refs(node) {
  const read = new Set(), call = new Set();
  const walk = n => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'Identifier') { read.add(n.name); return; }
    if (n.type === 'MemberExpression') { walk(n.object); if (n.computed) walk(n.property); return; }
    if (n.type === 'Property' && !n.computed) { walk(n.value); return; }
    if (/Function/.test(n.type)) return; // une fonction écrite ici n'est pas exécutée ici
    if (n.type === 'CallExpression' || n.type === 'NewExpression' || n.type === 'TaggedTemplateExpression') {
      const c = n.callee || n.tag, iife = /Function/.test(c.type), sync = c.type === 'MemberExpression' && !c.computed && SYNC.test(c.property.name);
      const later = (c.type === 'Identifier' && LATER.test(c.name)) || (c.type === 'MemberExpression' && !c.computed && LATER.test(c.property.name));
      if (iife) { if (c.async) deferred.push({ node: c.body, at: n }); else walk(c.body); } else { walk(c); if (c.type === 'Identifier') call.add(c.name); }
      for (const a of (n.arguments || [n.quasi])) if (/Function/.test(a.type)) { if (sync) walk(a.body); else if (later) deferred.push({ node: a.body, at: n }); } else walk(a);
      return;
    }
    for (const k in n) { if (k === 'type' || k === 'start' || k === 'end' || k === 'loc') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') walk(v); }
  };
  walk(node); return { read, call };
}
const viol = [];
const isFn = st => st.type === 'FunctionDeclaration' || st.type === 'ClassDeclaration' || (st.type === 'VariableDeclaration' && st.declarations.every(d => d.init && /Function/.test(d.init.type)));
const bodyOf = d => { if (d.st.type === 'FunctionDeclaration') return d.st.body; if (d.st.type === 'VariableDeclaration') { const x = d.st.declarations.find(x => x.init && /Function/.test(x.init.type)); return x ? x.init.body : null; } return null; };
for (const r of stmts) {
  const st = r.st; if (isFn(st)) continue;
  const top = refs(st), need = new Set(top.read), seenCall = new Set(), q = [...top.call];
  while (q.length) { const n = q.pop(); if (seenCall.has(n)) continue; seenCall.add(n); const d = decl.get(n); if (!d) continue; const b = bodyOf(d); if (!b) continue; const rr = refs(b); for (const x of rr.read) need.add(x); for (const x of rr.call) q.push(x); }
  for (const n of need) { const d = decl.get(n); if (d && d.file > r.file) viol.push({ ligne: st.loc.start.line - starts[r.file] + 1, fichier: PLAN[r.file][0], besoin: n, dans: PLAN[d.file][0], ligneDecl: d.st.loc.start.line - starts[d.file] + 1 }); }
}
const dv = new Map(); const lineIn = (ln, k) => ln - starts[k] + 1;
for (const r of stmts) { if (isFn(r.st)) continue; deferred.length = 0; { const t0 = refs(r.st), seen0 = new Set(), q0 = [...t0.call]; while (q0.length) { const n = q0.pop(); if (seen0.has(n)) continue; seen0.add(n); const d = decl.get(n); if (!d) continue; const b = bodyOf(d); if (!b) continue; const rr = refs(b); for (const x of rr.call) q0.push(x); } } const D = deferred.slice();
  for (const { node } of D) { const top = refs(node), need = new Set(top.read), seen = new Set(), q = [...top.call];
    while (q.length) { const n = q.pop(); if (seen.has(n)) continue; seen.add(n); const d = decl.get(n); if (!d) continue; const b = bodyOf(d); if (!b) continue; const rr = refs(b); for (const x of rr.read) need.add(x); for (const x of rr.call) q.push(x); }
    for (const n of need) { const d = decl.get(n); if (d && d.file > r.file) dv.set(r.st.loc.start.line + ':' + n, `  ${PLAN[r.file][0]} ligne ${lineIn(r.st.loc.start.line, r.file)} : rappel différé qui a besoin de ${n} (${PLAN[d.file][0]})`); } } }

const uniq = new Map(); for (const v of viol) uniq.set(v.fichier + v.besoin, v);
for (const d of dup) console.log(`${d.n} est déclaré deux fois : ${PLAN[d.a.file][0]} ligne ${d.a.st.loc.start.line - starts[d.a.file] + 1} et ${PLAN[d.b.file][0]} ligne ${d.b.st.loc.start.line - starts[d.b.file] + 1} (le second remplace le premier)`);
for (const v of uniq.values()) console.log(`${v.fichier} ligne ${v.ligne} a besoin, dès le chargement, de ${v.besoin} (${v.dans} ligne ${v.ligneDecl}) : déplacez l'un des deux`);
// rappels différés : acceptés s'ils attendent COPO_READY (await COPO_READY au début, ou COPO_READY.then(...))
const dvBad = [...dv.values()].filter(x => { const m = /^  (\S+) ligne (\d+)/.exec(x); if (!m) return true; const t = fs.readFileSync(path.join(R, m[1]), 'utf8').split('\n').slice(+m[2] - 1, +m[2] + 3).join('\n'); return !/COPO_READY/.test(t); });
for (const x of new Set(dvBad.map(x => x.replace(/ qui a besoin de .*/, ' : à faire attendre COPO_READY')))) console.log(x.trim());
const nbad = uniq.size + dvBad.length + dup.length;
console.log(FILES.length + ' fichiers, ' + (nbad ? nbad + ' problème(s)' : 'ordre de chargement correct, aucun nom en double'));
process.exitCode = nbad ? 1 : 0;
