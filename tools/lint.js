// Contrôle du code de COPO (1.739, audit du code), sans dépendance (analyseur acorn de lib/) : erreurs certaines
// qu'on peut juger fichier par fichier. Les noms en double d'un fichier à l'autre et l'ordre de chargement : tools/check-order.js.
//   node tools/lint.js            (code de sortie 1 s'il y a un problème)
'use strict';
const fs = require('node:fs'), path = require('node:path');
const R = path.resolve(__dirname, '..'), acorn = require(path.join(R, 'lib/acorn.min.js'));
const FILES = [...fs.readdirSync(path.join(R, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f), ...fs.readdirSync(path.join(R, 'data')).filter(f => f.endsWith('.js')).map(f => 'data/' + f), 'mcp/server/index.js', ...fs.readdirSync(path.join(R, 'tools')).filter(f => f.endsWith('.js')).map(f => 'tools/' + f)];
const TYPES = new Set(['undefined', 'object', 'boolean', 'number', 'string', 'function', 'symbol', 'bigint']);
const out = [];
const keyOf = p => p.computed ? null : p.key.type === 'Identifier' ? p.key.name : p.key.type === 'Literal' ? String(p.key.value) : null;
const same = (a, b) => a && b && a.type === b.type && (a.type === 'Identifier' ? a.name === b.name : a.type === 'MemberExpression' ? !a.computed && !b.computed && a.property.name === b.property.name && same(a.object, b.object) : a.type === 'ThisExpression');
for (const f of FILES) {
  const src = fs.readFileSync(path.join(R, f), 'utf8'); let ast;
  try { ast = acorn.parse(src.replace(/^#!.*/, ''), { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowHashBang: true }); }
  catch (e) { out.push(`${f}:${e.loc ? e.loc.line : '?'} : erreur de syntaxe (${e.message})`); continue; }
  const say = (n, m) => out.push(`${f}:${n.loc.start.line} : ${m}`);
  const walk = n => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'ObjectExpression') { const seen = new Map(); for (const p of n.properties) { if (p.type !== 'Property' || p.kind !== 'init') continue; const k = keyOf(p); if (k === null) continue; if (seen.has(k)) say(p, `clé « ${k} » écrite deux fois dans le même objet (la seconde l'emporte)`); seen.set(k, 1); } }
    if (n.type === 'SwitchStatement') { const seen = new Set(); for (const c of n.cases) { if (!c.test || c.test.type !== 'Literal') continue; const k = JSON.stringify(c.test.value); if (seen.has(k)) say(c, `cas ${k} écrit deux fois dans le même switch`); seen.add(k); } }
    if (n.type === 'BlockStatement' || n.type === 'Program' || n.type === 'SwitchCase') { const L = n.body || n.consequent; for (let i = 0; i < L.length - 1; i++) { const s = L[i]; if (/^(ReturnStatement|ThrowStatement|BreakStatement|ContinueStatement)$/.test(s.type)) { const nx = L[i + 1]; if (nx.type !== 'FunctionDeclaration' && !(nx.type === 'VariableDeclaration' && nx.kind === 'var')) say(nx, 'code jamais exécuté (après ' + s.type.replace('Statement', '').toLowerCase() + ')'); break; } } }
    if (n.type === 'AssignmentExpression' && n.operator === '=' && same(n.left, n.right)) say(n, 'variable affectée à elle-même');
    if (n.type === 'BinaryExpression' && /^[!=]==?$/.test(n.operator)) { for (const [a, b] of [[n.left, n.right], [n.right, n.left]]) { if (a.type === 'UnaryExpression' && a.operator === 'typeof' && b.type === 'Literal' && typeof b.value === 'string' && !TYPES.has(b.value)) say(n, `typeof comparé à « ${b.value} », qui n'existe pas`); if (b.type === 'Identifier' && b.name === 'NaN') say(n, 'comparaison avec NaN (toujours fausse) : utilisez Number.isNaN'); } }
    for (const k in n) { if (k === 'loc' || k === 'start' || k === 'end') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') walk(v); }
  };
  walk(ast);
}
for (const l of out) console.log(l);
console.log(FILES.length + ' fichiers, ' + (out.length ? out.length + ' problème(s)' : 'aucun problème'));
process.exitCode = out.length ? 1 : 0;
