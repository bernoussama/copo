// Tests unitaires de la géométrie de COPO (1.739, audit du code), sans navigateur : aires, points dans un polygone,
// décalages et unions (Clipper), arcs par renflement, profondeurs de passes.   node tests/verifier-geometrie.js
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const R = path.resolve(__dirname, '..');
const ctx = { console, Math, JSON, Array, Object, Number, String, Set, Map, Float64Array, Int32Array, Uint8Array, isFinite, parseFloat };
ctx.window = ctx; ctx.self = ctx; ctx.navigator = { userAgent: 'node' }; vm.createContext(ctx);
for (const f of ['lib/clipper.js', 'js/geometry.js']) vm.runInContext(fs.readFileSync(path.join(R, f), 'utf8'), ctx, { filename: f });
const G = src => vm.runInContext(src, ctx);
let ok = 0, ko = 0; const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
function t(nom, f) { try { const r = f(); if (r === true) ok++; else { ko++; console.log('ÉCHEC', nom, r); } } catch (e) { ko++; console.log('ERREUR', nom, e.message); } }
const sq = (x0, y0, s) => [[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s]];
t('aire d’un carré 10 × 10 (sens direct)', () => near(Math.abs(G('area')(sq(0, 0, 10))), 100) || G('area')(sq(0, 0, 10)));
t('aire signée : le sens inverse change le signe', () => near(G('area')(sq(0, 0, 10)), -G('area')(sq(0, 0, 10).reverse())));
t('centre d’un carré', () => { const c = G('centroid')(sq(0, 0, 10)); return near(c[0], 5) && near(c[1], 5) || c; });
t('point dans le carré', () => G('pip')([5, 5], sq(0, 0, 10)) === true);
t('point hors du carré', () => G('pip')([15, 5], sq(0, 0, 10)) === false);
t('distance d’un point à un segment', () => near(G('segDist')([5, 3], [0, 0], [10, 0]), 3) || G('segDist')([5, 3], [0, 0], [10, 0]));
const aires = L => L.reduce((s, l) => s + G('area')(l), 0);
t('décalage extérieur de 1 mm d’un carré de 10 : aire 144 − (4 − π)', () => { const a = Math.abs(aires(G('offLoops')([sq(0, 0, 10)], 1))); return near(a, 144 - (4 - Math.PI), 0.05) || a; });
t('décalage intérieur de 2 mm : carré de 6 × 6', () => { const a = Math.abs(aires(G('offLoops')([sq(0, 0, 10)], -2))); return near(a, 36, 0.01) || a; });
t('décalage intérieur trop grand : plus rien', () => G('offLoops')([sq(0, 0, 10)], -6).length === 0);
t('vecteur dans un vecteur : un îlot (aire 100 − 16)', () => { const L = G('baseLoops')([{ closed: true, pts: sq(0, 0, 10) }, { closed: true, pts: sq(3, 3, 4) }]); const a = Math.abs(aires(L)); return (L.length === 2 && near(a, 84, 0.01)) || [L.length, a]; });
t('deux vecteurs séparés : deux contours', () => G('baseLoops')([{ closed: true, pts: sq(0, 0, 10) }, { closed: true, pts: sq(20, 0, 10) }]).length === 2);
t('vecteur ouvert ignoré par les contours fermés', () => G('baseLoops')([{ closed: false, pts: sq(0, 0, 10) }]).length === 0);
t('conversion Clipper aller-retour au micromètre', () => { const P = [[1.2345, 6.789], [10.0004, 3]], Q = G('fromCP')(G('toCP')(P)); return P.every((p, i) => near(p[0], Q[i][0], 6e-4) && near(p[1], Q[i][1], 6e-4)) || Q; });
t('dédoublonnage des points répétés', () => { const L = G('dedupe')([[0, 0], [0, 0], [10, 0], [10, 0], [10, 10]]); return L.length === 3 || L; });
t('passes : 6 mm en passes de 2 mm = −2, −4, −6', () => { const L = G('depthLevels')(6, 2); return JSON.stringify(L.map(v => +v.toFixed(6))) === '[-2,-4,-6]' || L; });
t('passes : 5 mm en passes de 2 mm = 3 passes égales, la dernière à −5', () => { const L = G('depthLevels')(5, 2); return (L.length === 3 && near(L[2], -5) && near(L[0], -5 / 3)) || L; });
t('quart de cercle par arcPts : points à 10 mm du centre', () => { const P = G('arcPts')([0, 0], 10, 0, Math.PI / 2); return (P.length >= 4 && P.every(p => near(Math.hypot(p[0], p[1]), 10, 1e-6))) || P; });
console.log(ok + ' / ' + (ok + ko) + ' tests de géométrie réussis.');
process.exitCode = ko ? 1 : 0;
