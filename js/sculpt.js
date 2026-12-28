// ---------- 1.751 (issue 129) : sculpture du relief au pinceau, dans la vue 2D (et dans la vue 3D depuis la 1.768) ----------
// Le relief choisi devient une image de relief (« fusion » d'un seul élément, avec de la marge jusqu'au dessus du brut).
// Chaque coup de pinceau écrit une nouvelle grille (nouvel identifiant) : Ctrl+Z revient au coup précédent.
var SCULPT = null; // { id, brush, hov, g (grille de travail), old, last, flatV, inv }
const SC_ORIG = new Map(); // grille d'avant la sculpture, par identifiant du relief (pinceau Effacer)
const SC_BR = [['add', 'Ajouter'], ['sub', 'Creuser'], ['smooth', 'Lisser'], ['smudge', 'Étaler'], ['flat', 'Aplanir'], ['erase', 'Effacer']];
const scItem = () => SCULPT && S.relief.items.find(i => i.id === SCULPT.id);
const scSet = () => ({ r: Math.max(0.2, +S.ui.scR || 6), k: Math.max(0.01, Math.min(1, S.ui.scK == null ? 0.5 : +S.ui.scK)), h: Math.max(0, Math.min(0.95, S.ui.scH == null ? 0.4 : +S.ui.scH)), b: S.ui.scBr || 'add' });
function scOpen() { const it = relCur(); if (!it) return toast(tr('Sélectionnez d’abord un relief.')); if (relTwo(it) || it.twin) return toast(tr('La sculpture n’est pas possible sur un modèle double face.')); if (!relGrid[it.id]) return toast(tr('Relief encore en chargement.'));
  let t = it; if (!(it.kind === 'fused' && it.scl)) { if (!confirm(tr('Pour être sculpté, ce relief devient une image de relief : ses réglages d’origine (forme, texture, modèle 3D…) ne seront plus modifiables. Ctrl+Z annule. Continuer ?'))) return;
    t = relFuse([it], it.name); if (!t) return toast(tr('Ce relief n’a pas d’emprise sur le brut.')); t.scl = 1; relDone(''); }
  if (!SC_ORIG.has(t.id)) SC_ORIG.set(t.id, relGrid[t.id]); SCULPT = { id: t.id, hov: null }; bindSc(); fwOpen('scWin'); { const W = $('#scWin'), cw = $('#cw').getBoundingClientRect(); W.style.left = Math.max(8, Math.round(cw.left) + 12) + 'px'; W.style.top = Math.round(cw.top + 40) + 'px'; } /* 1.768 : en haut à gauche de la vue 2D — la vue 3D reste libre pour peindre sur la surface */ scUi(); if (S.ui.tool !== 'select') setTool('select'); draw(); }
function scClose() { if (SCULPT && SCULPT.g) scUp(); SCULPT = null; fwClose('scWin'); draw(); }
function scUi() { const v = scSet(); $$('#scBr button').forEach(b => b.setAttribute('aria-pressed', b.dataset.b === v.b)); for (const [k, x] of [['scR', v.r], ['scK', v.k], ['scH', v.h]]) $$('#scWin [data-k="' + k + '"]').forEach(e => { e.value = x; }); }
function bindSc() { const W = $('#scWin'); if (W._b) return; W._b = 1;
  $('#scBr').innerHTML = SC_BR.map(([k, l]) => '<button type="button" data-b="' + k + '">' + escHtml(tr(l)) + '</button>').join('');
  $('#scBr').onclick = e => { const b = e.target.closest('[data-b]'); if (b) { S.ui.scBr = b.dataset.b; scUi(); } };
  W.addEventListener('input', e => { const k = e.target.dataset.k; if (!k) return; const x = parseFloat(e.target.value); if (!isFinite(x)) return; S.ui[k] = x; $$('#scWin [data-k="' + k + '"]').forEach(o => { if (o !== e.target) o.value = x; }); draw(); });
  $('#scX').onclick = scClose; $('#scDone').onclick = scClose; }
// monde → grille du relief (ligne 0 en haut), comme relAtLocal
function scToGrid(it, g, p) { const r = (it.rot || 0) * Math.PI / 180, co = Math.cos(r), si = Math.sin(r), dx = p[0] - it.x, dy = p[1] - it.y, lu = dx * co + dy * si, lv = -dx * si + dy * co, su = it.fx ? 0.5 - lu / it.w : lu / it.w + 0.5, sv = it.fy ? 0.5 + lv / it.h : 0.5 - lv / it.h; return [su * (g.nx - 1), sv * (g.ny - 1)]; }
function scDown(p, inv) { const it = scItem(); if (!it || !relGrid[it.id]) { SCULPT = null; return false; } const g0 = relGrid[it.id];
  SCULPT.old = g0; SCULPT.g = { nx: g0.nx, ny: g0.ny, d: g0.d.slice() }; relGrid[it.id] = SCULPT.g; SCULPT.inv = !!inv; SCULPT.last = p; SCULPT.prevC = null;
  { const [ci, cj] = scToGrid(it, SCULPT.g, p), i = Math.round(ci), j = Math.round(cj); SCULPT.flatV = i >= 0 && j >= 0 && i < g0.nx && j < g0.ny ? g0.d[j * g0.nx + i] : 0; }
  scDab(it, p); scShow(); return true; }
function scMove(p) { const it = scItem(); if (!it || !SCULPT.g) return; const v = scSet(), L = SCULPT.last, d = Math.hypot(p[0] - L[0], p[1] - L[1]), st = Math.max(0.05, v.r * 0.2); if (d < st) return;
  const n = Math.floor(d / st); for (let k = 1; k <= n; k++) scDab(it, [L[0] + (p[0] - L[0]) * k * st / d, L[1] + (p[1] - L[1]) * k * st / d]); SCULPT.last = [L[0] + (p[0] - L[0]) * n * st / d, L[1] + (p[1] - L[1]) * n * st / d]; scShow(); }
function scDab(it, p) { const v = scSet(), g = SCULPT.g, { nx, ny } = g, d = g.d, [ci, cj] = scToGrid(it, g, p), rx = v.r / it.w * (nx - 1), ry = v.r / it.h * (ny - 1);
  let b = v.b; if (SCULPT.inv) b = { add: 'sub', sub: 'add' }[b] || b;
  const i0 = Math.max(0, Math.floor(ci - rx)), i1 = Math.min(nx - 1, Math.ceil(ci + rx)), j0 = Math.max(0, Math.floor(cj - ry)), j1 = Math.min(ny - 1, Math.ceil(cj + ry)); if (i0 > i1 || j0 > j1) { SCULPT.prevC = [ci, cj]; return; }
  const zH = Math.max(0.01, +it.zH || 1), amt = v.k * 0.3 / zH * 65534, hard = v.h, fall = t => t >= 1 ? 0 : t <= hard ? 1 : (u => u * u * (3 - 2 * u))((1 - t) / (1 - hard));
  const W = i1 - i0 + 1, src = (b === 'smooth' || b === 'smudge') ? (() => { const pad = b === 'smooth' ? 2 : Math.ceil(Math.max(rx, ry)) + 2, a0 = Math.max(0, i0 - pad), a1 = Math.min(nx - 1, i1 + pad), b0 = Math.max(0, j0 - pad), b1 = Math.min(ny - 1, j1 + pad), w = a1 - a0 + 1, c = new Uint16Array(w * (b1 - b0 + 1)); for (let j = b0; j <= b1; j++) c.set(d.subarray(j * nx + a0, j * nx + a1 + 1), (j - b0) * w); return { a0, a1, b0, b1, w, c, at: (i, j) => c[(j - b0) * w + (i - a0)] }; })() : null;
  const O = SC_ORIG.get(it.id) || SCULPT.old, oOK = O && O.nx === nx && O.ny === ny, pc = SCULPT.prevC, ddi = pc ? ci - pc[0] : 0, ddj = pc ? cj - pc[1] : 0; void W;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const t = Math.hypot((i - ci) / Math.max(1e-9, rx), (j - cj) / Math.max(1e-9, ry)), f = fall(t); if (f <= 0) continue; const q = j * nx + i, cur = d[q]; let nv = cur;
    if (b === 'add') nv = (cur || 1) + amt * f;
    else if (b === 'sub') { if (!cur) continue; nv = cur - amt * f; }
    else if (b === 'smooth') { if (!cur) continue; let s = 0, n = 0; for (let y = Math.max(src.b0, j - 2); y <= Math.min(src.b1, j + 2); y++) for (let x = Math.max(src.a0, i - 2); x <= Math.min(src.a1, i + 2); x++) { const z = src.at(x, y); if (z) { s += z; n++; } } if (n) nv = cur + (s / n - cur) * f * v.k; }
    else if (b === 'smudge') { if (!pc) continue; const x = Math.round(i - ddi), y = Math.round(j - ddj); if (x < src.a0 || x > src.a1 || y < src.b0 || y > src.b1) continue; const z = src.at(x, y); if (!z && !cur) continue; nv = (cur || z) + ((z || cur) - (cur || z)) * f * v.k; }
    else if (b === 'flat') { if (!cur || !SCULPT.flatV) continue; nv = cur + (SCULPT.flatV - cur) * f * v.k; }
    else if (b === 'erase') { if (!oOK) continue; const o = O.d[q]; if (!o) { if (f * v.k >= 0.5) d[q] = 0; continue; } nv = (cur || o) + (o - (cur || o)) * f * v.k; }
    d[q] = nv <= 0 ? (b === 'sub' ? 1 : 0) : Math.max(1, Math.min(65535, Math.round(nv))); }
  SCULPT.prevC = [ci, cj]; }
function scShow() { if (scShow.q) return; scShow.q = requestAnimationFrame(() => { scShow.q = 0; S.relief.ver = (S.relief.ver || 0) + 1; relDirty = true; draw(); if (typeof rvReq === 'function') rvReq(); }); }
function scUp() { const it = scItem(); if (!it || !SCULPT.g) return; const g = SCULPT.g, old = it.id, nid = 'r' + Math.random().toString(36).slice(2, 9);
  relGrid[old] = SCULPT.old; SCULPT.g = null; SCULPT.old = null; relStore(nid, g); it.id = nid; if (SC_ORIG.has(old)) SC_ORIG.set(nid, SC_ORIG.get(old)); SCULPT.id = nid; /* l'ancienne grille reste sous l'ancien identifiant : Ctrl+Z la retrouve */
  for (const tp of S.tps) if (Array.isArray(tp.relIds) && tp.relIds.includes(old)) tp.relIds = tp.relIds.map(x => x === old ? nid : x);
  if (S.relSel === old) S.relSel = nid; if (relMulti.has(old)) { relMulti.delete(old); relMulti.add(nid); } relBump(); relDirty = true; commit(false); relPanel(); draw(); if (typeof rvReq === 'function') rvReq(); }
function scDraw(C) { if (!SCULPT || !SCULPT.hov) return; const p = SCULPT.hov, r = scSet().r, R = Math.abs(sx(p[0] + r) - sx(p[0])); ctx.save(); ctx.strokeStyle = C.acc; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(sx(p[0]), sy(p[1]), R, 0, 2 * Math.PI); ctx.stroke(); ctx.globalAlpha = 0.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(sx(p[0]), sy(p[1]), R * scSet().h, 0, 2 * Math.PI); ctx.stroke(); ctx.restore(); }
// 1.768 (issue 129) : peindre aussi dans la vue 3D — le pinceau suit la surface (rayon du pointeur contre la grille de hauteurs de la vue 3D)
function scHit3(mx, my) { return SCULPT ? scHit3Any(mx, my) : null; }
function scHit3Any(mx, my) { const hf = RV.hf, c = $('#rvc'); if (!hf || !RV.mvp || !c) return null; /* 1.770 : aussi pour lire X Y Z sous la souris */ const R = camRay(RV.mvp, c.clientWidth, c.clientHeight, mx, my); if (!R || Math.abs(R.d[2]) < 1e-6) return null;
  const at = t => [R.o[0] + R.d[0] * t, R.o[1] + R.d[1] * t, R.o[2] + R.d[2] * t], H = (x, y) => { const i = Math.round((x - hf.ox) / hf.cx), j = Math.round((y - hf.oy) / hf.cy); if (i < 0 || j < 0 || i >= hf.nx || j >= hf.ny) return null; const q = j * hf.nx + i; return hf.M && !hf.M[q] ? null : hf.H[q]; };
  let ta = (hf.max + 0.01 - R.o[2]) / R.d[2], tb = (hf.min - 0.01 - R.o[2]) / R.d[2]; if (ta > tb) [ta, tb] = [tb, ta]; ta = Math.max(0, ta); const stp = Math.max((tb - ta) / 6000, Math.min(hf.cx, hf.cy) * 0.5);
  for (let t = ta; t <= tb; t += stp) { const p = at(t), z = H(p[0], p[1]); if (z != null && p[2] <= z) { let a = t - stp, b = t; for (let k = 0; k < 12; k++) { const m = (a + b) / 2, q = at(m), zm = H(q[0], q[1]); if (zm != null && q[2] <= zm) b = m; else a = m; } return at(b); } }
  return null; }
function scZ3(x, y) { const hf = RV.hf; if (!hf) return null; const i = Math.round((x - hf.ox) / hf.cx), j = Math.round((y - hf.oy) / hf.cy); if (i < 0 || j < 0 || i >= hf.nx || j >= hf.ny) return null; const q = j * hf.nx + i; return hf.M && !hf.M[q] ? null : hf.H[q]; }
function scDraw3(g) { if (!SCULPT || !SCULPT.hov3) return; const p = SCULPT.hov3, v = scSet(); g.save(); g.strokeStyle = tok('--accent'); g.lineWidth = 2;
  for (const [rr, dash] of [[v.r, []], [v.r * v.h, [3, 3]]]) { g.setLineDash(dash); g.globalAlpha = dash.length ? 0.6 : 1; g.beginPath(); let on = false; for (let k = 0; k <= 48; k++) { const a = k / 48 * 2 * Math.PI, x = p[0] + rr * Math.cos(a), y = p[1] + rr * Math.sin(a), z = scZ3(x, y), q = rvProj([x, y, (z != null ? z : p[2]) + 0.05]); if (q[2] > 0) { if (on) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); on = true; } else on = false; } g.stroke(); }
  g.restore(); }
