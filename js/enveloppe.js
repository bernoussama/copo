// ---------- 1.751 (issue 129) : déformation par enveloppe, pour les vecteurs et les reliefs ----------
// Cage à 4 côtés courbes (Bézier cubiques) : 4 coins + 2 poignées par côté. Carreau de Coons : chaque point (u, v) du cadre d'origine va sur la surface tendue entre les 4 côtés.
var ENV = null; // { sh: [ids], rel: [ids], bb, C: { P00, P10, P11, P01, b1, b2, t1, t2, l1, l2, r1, r2 }, prev }
const ENV_K = ['P00', 'P10', 'P11', 'P01', 'b1', 'b2', 't1', 't2', 'l1', 'l2', 'r1', 'r2'];
function envCage(bb) { const L = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], P00 = [bb.x0, bb.y0], P10 = [bb.x1, bb.y0], P11 = [bb.x1, bb.y1], P01 = [bb.x0, bb.y1];
  return { P00, P10, P11, P01, b1: L(P00, P10, 1 / 3), b2: L(P00, P10, 2 / 3), t1: L(P01, P11, 1 / 3), t2: L(P01, P11, 2 / 3), l1: L(P00, P01, 1 / 3), l2: L(P00, P01, 2 / 3), r1: L(P10, P11, 1 / 3), r2: L(P10, P11, 2 / 3) }; }
const envBz = (a, b, c, d, t) => { const s = 1 - t; return [s * s * s * a[0] + 3 * s * s * t * b[0] + 3 * s * t * t * c[0] + t * t * t * d[0], s * s * s * a[1] + 3 * s * s * t * b[1] + 3 * s * t * t * c[1] + t * t * t * d[1]]; };
function envMap(C, u, v) { const B = envBz(C.P00, C.b1, C.b2, C.P10, u), T = envBz(C.P01, C.t1, C.t2, C.P11, u), L = envBz(C.P00, C.l1, C.l2, C.P01, v), R = envBz(C.P10, C.r1, C.r2, C.P11, v);
  const k = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v]; return [0, 1].map(i => (1 - v) * B[i] + v * T[i] + (1 - u) * L[i] + u * R[i] - (k[0] * C.P00[i] + k[1] * C.P10[i] + k[2] * C.P01[i] + k[3] * C.P11[i])); }
const envUV = (bb, q) => [(q[0] - bb.x0) / Math.max(1e-9, bb.w), (q[1] - bb.y0) / Math.max(1e-9, bb.h)];
function envOpen() { const ss = selShapes().filter(s => s.pts && s.pts.length > 1), rs = ss.length ? [] : relSelIds().filter(id => relGrid[id]);
  if (!ss.length && !rs.length) return toast(tr('Sélectionnez les vecteurs (ou un relief) à déformer.'));
  let bb; if (ss.length) bb = bbox(ss); else { const b = relBoxOf(S.relief.items.filter(i => rs.includes(i.id))); bb = { x0: b.x0, y0: b.y0, w: b.w, h: b.h }; }
  bb = { x0: bb.x0, y0: bb.y0, x1: bb.x0 + Math.max(bb.w, 0.01), y1: bb.y0 + Math.max(bb.h, 0.01), w: Math.max(bb.w, 0.01), h: Math.max(bb.h, 0.01) };
  ENV = { sh: ss.map(s => s.id), rel: rs, bb, C: envCage(bb) }; bindEnv(); fwOpen('envWin'); { const W = $('#envWin'); W.style.left = Math.max(8, innerWidth - W.offsetWidth - 16) + 'px'; W.style.top = '96px'; }
  if (S.ui.tool !== 'select') setTool('select'); envPrev(); draw(); toast(tr('Faites glisser les coins et les poignées de l’enveloppe dans la vue 2D.')); }
function envClose() { ENV = null; fwClose('envWin'); draw(); }
function envPreset(k) { if (!ENV) return; const bb = ENV.bb, C = envCage(bb), h = bb.h, w = bb.w, up = (p, d) => { p[1] += d; }, sd = (p, d) => { p[0] += d; };
  if (k === 'arch') { up(C.t1, h * 0.35); up(C.t2, h * 0.35); up(C.b1, h * 0.35); up(C.b2, h * 0.35); }
  else if (k === 'bulge') { up(C.t1, h * 0.3); up(C.t2, h * 0.3); up(C.b1, -h * 0.3); up(C.b2, -h * 0.3); sd(C.l1, -w * 0.15); sd(C.l2, -w * 0.15); sd(C.r1, w * 0.15); sd(C.r2, w * 0.15); }
  else if (k === 'pinch') { up(C.t1, -h * 0.25); up(C.t2, -h * 0.25); up(C.b1, h * 0.25); up(C.b2, h * 0.25); }
  else if (k === 'wave') { up(C.t1, h * 0.3); up(C.t2, -h * 0.3); up(C.b1, h * 0.3); up(C.b2, -h * 0.3); }
  else if (k === 'persp') { const d = w * 0.2; sd(C.P01, d); sd(C.P11, -d); C.t1 = [C.P01[0] + (C.P11[0] - C.P01[0]) / 3, C.P01[1]]; C.t2 = [C.P01[0] + 2 * (C.P11[0] - C.P01[0]) / 3, C.P01[1]]; C.l1 = [C.P00[0] + (C.P01[0] - C.P00[0]) / 3, C.P00[1] + h / 3]; C.l2 = [C.P00[0] + 2 * (C.P01[0] - C.P00[0]) / 3, C.P00[1] + 2 * h / 3]; C.r1 = [C.P10[0] + (C.P11[0] - C.P10[0]) / 3, C.P10[1] + h / 3]; C.r2 = [C.P10[0] + 2 * (C.P11[0] - C.P10[0]) / 3, C.P10[1] + 2 * h / 3]; }
  ENV.C = C; envPrev(); draw(); }
// poignées : un coin entraîne ses deux poignées voisines
const ENV_NB = { P00: ['b1', 'l1'], P10: ['b2', 'r1'], P11: ['t2', 'r2'], P01: ['t1', 'l2'] };
function envHit(X, Y) { if (!ENV) return null; let best = null, bd = 10; for (const k of ENV_K) { const p = ENV.C[k], d = Math.hypot(sx(p[0]) - X, sy(p[1]) - Y); if (d < bd) { bd = d; best = k; } } return best; }
function envDrag(k, p) { const C = ENV.C, o = C[k], dx = p[0] - o[0], dy = p[1] - o[1]; C[k] = [p[0], p[1]]; for (const n of ENV_NB[k] || []) C[n] = [C[n][0] + dx, C[n][1] + dy]; envPrevSoon(); }
function envPrevSoon() { if (envPrevSoon.q) return; envPrevSoon.q = requestAnimationFrame(() => { envPrevSoon.q = 0; envPrev(); draw(); }); }
function envDens(s) { const P = s.closed ? s.pts.concat([s.pts[0]]) : s.pts, step = Math.max(0.05, Math.hypot(ENV.bb.w, ENV.bb.h) / 500); return mvDens(P, step); }
function envPrev() { if (!ENV) return; const out = []; let n = 0; for (const id of ENV.sh) { const s = shapeById(id); if (!s) continue; const P = envDens(s); n += P.length; if (n > 60000) break; out.push({ P: P.map(q => { const [u, v] = envUV(ENV.bb, q); return envMap(ENV.C, u, v); }), closed: s.closed }); } ENV.prev = out; }
function envDraw(C) { if (!ENV) return; const K = ENV.C; ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = C.acc; ctx.setLineDash([5, 4]);
  for (const [e, [a, b, c, d]] of [['b', [K.P00, K.b1, K.b2, K.P10]], ['t', [K.P01, K.t1, K.t2, K.P11]], ['l', [K.P00, K.l1, K.l2, K.P01]], ['r', [K.P10, K.r1, K.r2, K.P11]]]) { ctx.lineWidth = ENV.hovE === e ? 3 : 1.5; ctx.beginPath(); ctx.moveTo(sx(a[0]), sy(a[1])); ctx.bezierCurveTo(sx(b[0]), sy(b[1]), sx(c[0]), sy(c[1]), sx(d[0]), sy(d[1])); ctx.stroke(); } ctx.lineWidth = 1.5; /* bord survolé : plus épais (touche L) */
  ctx.setLineDash([]); ctx.globalAlpha = 0.35; ctx.lineWidth = 1; for (let k = 1; k < 4; k++) for (const vert of [0, 1]) { ctx.beginPath(); for (let q = 0; q <= 24; q++) { const t = q / 24, p = vert ? envMap(K, k / 4, t) : envMap(K, t, k / 4); q ? ctx.lineTo(sx(p[0]), sy(p[1])) : ctx.moveTo(sx(p[0]), sy(p[1])); } ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.lineWidth = 1.6; for (const s of ENV.prev || []) { ctx.beginPath(); s.P.forEach((p, i) => i ? ctx.lineTo(sx(p[0]), sy(p[1])) : ctx.moveTo(sx(p[0]), sy(p[1]))); if (s.closed) ctx.closePath(); ctx.stroke(); }
  ctx.globalAlpha = 0.6; ctx.lineWidth = 1; for (const [c, a, b] of [['P00', 'b1', 'l1'], ['P10', 'b2', 'r1'], ['P11', 't2', 'r2'], ['P01', 't1', 'l2']]) for (const h of [a, b]) { ctx.beginPath(); ctx.moveTo(sx(K[c][0]), sy(K[c][1])); ctx.lineTo(sx(K[h][0]), sy(K[h][1])); ctx.stroke(); }
  ctx.globalAlpha = 1; for (const k of ENV_K) { const p = K[k], c = k[0] === 'P'; ctx.fillStyle = c ? C.acc : '#fff'; ctx.strokeStyle = C.acc; ctx.beginPath(); if (c) ctx.rect(sx(p[0]) - 4.5, sy(p[1]) - 4.5, 9, 9); else ctx.arc(sx(p[0]), sy(p[1]), 4, 0, 2 * Math.PI); ctx.fill(); ctx.stroke(); }
  ctx.restore(); }
// ----- appliquer
function envApply() { if (!ENV) return; const E = ENV; let nS = 0, nR = 0;
  for (const id of E.sh) { const s = shapeById(id); if (!s) continue; const P = envDens(s).map(q => { const [u, v] = envUV(E.bb, q); return envMap(E.C, u, v); }); if (s.closed) P.pop();
    const r = fitShape({ pts: P, closed: s.closed }, { type: 'bez', tol: Math.max(0.005, Math.hypot(E.bb.w, E.bb.h) / 4000), corner: true, ang: 50 }); s.nodes = r ? r.nodes : nodesFromPts(P); delete s.rot; refresh(s); nS++; }
  for (const id of E.rel) { const it = S.relief.items.find(i => i.id === id); if (it && envRelief(it, E)) nR++; }
  ENV = null; fwClose('envWin'); if (nR) { relBump(); relDirty = true; relPanel(); if (typeof rvReq === 'function') rvReq(); } commit(); renderSel(); draw();
  toast(nR ? trf('{n} relief(s) déformé(s).', { n: nR }) : trf('{n} vecteur(s) déformé(s).', { n: nS })); }
// relief : hauteurs composées de l'élément seul, puis pour chaque maille du résultat, (u, v) par Newton (départ : la maille voisine) et lecture dans le relief d'origine
function envRelief(it, E) { if (relTwo(it) || it.twin) { toast(tr('L’enveloppe n’est pas possible sur un modèle double face.')); return false; }
  const f = relFace(it), R0 = relWith(f, false, () => relOnly(i => i.id === it.id, () => reliefCompose(w => Math.max(0.05, Math.max(w, 1) / 1023), true, [it.id], false, true))); if (!R0) return false;
  let lo = Infinity, hi = -Infinity; for (let q = 0; q < R0.H.length; q++) if (R0.M[q]) { lo = Math.min(lo, R0.H[q]); hi = Math.max(hi, R0.H[q]); } if (!isFinite(lo)) return false; if (!(hi > lo)) lo = hi - 0.05;
  const at = (x, y) => { const i = (x - R0.ox) / R0.cx - 0.5, j = (y - R0.oy) / R0.cy - 0.5, i0 = Math.floor(i), j0 = Math.floor(j); if (i0 < 0 || j0 < 0 || i0 >= R0.nx - 1 || j0 >= R0.ny - 1) return NaN; const q = j0 * R0.nx + i0, M = R0.M; if (!M[q] && !M[q + 1] && !M[q + R0.nx] && !M[q + R0.nx + 1]) return NaN; const u = i - i0, v = j - j0, h = k => M[k] ? R0.H[k] : lo; return (h(q) * (1 - u) + h(q + 1) * u) * (1 - v) + (h(q + R0.nx) * (1 - u) + h(q + R0.nx + 1) * u) * v; };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let q = 0; q <= 40; q++) for (const [u, v] of [[q / 40, 0], [q / 40, 1], [0, q / 40], [1, q / 40]]) { const p = envMap(E.C, u, v); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const W = x1 - x0, H = y1 - y0, N = 1023, nx = Math.max(2, Math.round(W >= H ? N : N * W / H)), ny = Math.max(2, Math.round(H >= W ? N : N * H / W)), d = new Uint16Array(nx * ny), rg = hi - lo;
  const J = (u, v) => { const e = 1e-4, a = envMap(E.C, u, v), b = envMap(E.C, u + e, v), c = envMap(E.C, u, v + e); return [a, [(b[0] - a[0]) / e, (b[1] - a[1]) / e], [(c[0] - a[0]) / e, (c[1] - a[1]) / e]]; };
  const solve = (wx_, wy_, g) => { let [u, v] = g; for (let k = 0; k < 12; k++) { const [p, du, dv] = J(u, v), ex = p[0] - wx_, ey = p[1] - wy_; if (ex * ex + ey * ey < 1e-8) return [u, v]; const det = du[0] * dv[1] - du[1] * dv[0]; if (Math.abs(det) < 1e-12) return null; u -= (ex * dv[1] - ey * dv[0]) / det; v -= (du[0] * ey - du[1] * ex) / det; if (!isFinite(u) || !isFinite(v)) return null; } return [u, v]; };
  for (let j = 0; j < ny; j++) { let g = null; const wyv = y1 - (j + 0.5) * H / ny; for (let i = 0; i < nx; i++) { const wxv = x0 + (i + 0.5) * W / nx; const s = solve(wxv, wyv, g || [(wxv - x0) / W, (wyv - y0) / H]); if (!s) { g = null; continue; } g = s; const [u, v] = s; if (u < -1e-4 || u > 1 + 1e-4 || v < -1e-4 || v > 1 + 1e-4) continue; const z = at(E.bb.x0 + u * E.bb.w, E.bb.y0 + v * E.bb.h); if (z === z) d[j * nx + i] = 1 + Math.round(Math.max(0, Math.min(1, (z - lo) / rg)) * 65534); } }
  const oid = it.id, nid = 'r' + Math.random().toString(36).slice(2, 9); relStore(nid, { nx, ny, d });
  const nw = { ...JSON.parse(JSON.stringify(it)), id: nid, kind: 'fused', x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: W, h: H, rot: 0, fx: false, fy: false, rx: 0, ry: 0, zH: +rg.toFixed(4), top: +(-hi).toFixed(4), z0: 0, invert: false, smooth: 0, base: 0 }; delete nw.gen; delete nw.tex; delete nw.src; delete nw.clip; delete nw.cut; delete nw.linked; delete nw.two; delete nw.tabs;
  const A = S.relief.items; A.splice(A.indexOf(it), 1, nw); for (const tp of S.tps) if (Array.isArray(tp.relIds) && tp.relIds.includes(oid)) tp.relIds = tp.relIds.map(x => x === oid ? nid : x); if (S.relSel === oid) S.relSel = nid; if (relMulti.has(oid)) { relMulti.delete(oid); relMulti.add(nid); } return true; }
Object.assign(ACTS, { envOpen: () => envOpen() });
function bindEnv() { const W = $('#envWin'); if (W._b) return; W._b = 1; W.addEventListener('click', e => { const b = e.target.closest('[data-env]'); if (b) envPreset(b.dataset.env); }); $('#envOk').onclick = envApply; $('#envNo').onclick = envClose; $('#envX').onclick = envClose; }
// 1.768 (issue 129) : touche L sur un bord survolé (ou sur une de ses poignées) : le bord redevient droit, comme L dans l'outil Nœuds
const ENV_E = { b: ['P00', 'b1', 'b2', 'P10'], t: ['P01', 't1', 't2', 'P11'], l: ['P00', 'l1', 'l2', 'P01'], r: ['P10', 'r1', 'r2', 'P11'] };
function envEdgeAt(X, Y) { if (!ENV) return null; const C = ENV.C, k = envHit(X, Y); if (k && k.length === 2) return k[0]; let best = null, bd = 9;
  for (const [e, [a, b, c, d]] of Object.entries(ENV_E)) { let q0 = null; for (let i = 0; i <= 32; i++) { const p = envBz(C[a], C[b], C[c], C[d], i / 32), q = [sx(p[0]), sy(p[1])]; if (q0) { const vx = q[0] - q0[0], vy = q[1] - q0[1], L = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((X - q0[0]) * vx + (Y - q0[1]) * vy) / L)), dd = Math.hypot(X - q0[0] - vx * t, Y - q0[1] - vy * t); if (dd < bd) { bd = dd; best = e; } } q0 = q; } }
  return best; }
function envStraight(e) { const C = ENV.C, [a, b, c, d] = ENV_E[e], A = C[a], D = C[d]; C[b] = [A[0] + (D[0] - A[0]) / 3, A[1] + (D[1] - A[1]) / 3]; C[c] = [A[0] + (D[0] - A[0]) * 2 / 3, A[1] + (D[1] - A[1]) * 2 / 3]; envPrev(); draw(); }
document.addEventListener('pointermove', e => { if (!ENV || !e.target || e.target.id !== 'cv') return; const r = e.target.getBoundingClientRect(), h = envEdgeAt(e.clientX - r.left, e.clientY - r.top); if (h !== ENV.hovE) { ENV.hovE = h; draw(); } });
document.addEventListener('keydown', e => { if (!ENV || e.ctrlKey || e.metaKey || e.altKey || (e.key || '').toLowerCase() !== 'l' || (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))) return; if (!ENV.hovE) { toast(tr('Survolez un bord de l’enveloppe, puis appuyez sur L pour le rendre droit.')); e.preventDefault(); e.stopImmediatePropagation(); return; } e.preventDefault(); e.stopImmediatePropagation(); envStraight(ENV.hovE); }, true);
