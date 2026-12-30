// ---------- 1.750 (issue 130) : répétition des parcours (copie en réseau des trajectoires, sans recalcul) ----------
// tp.rep = { mode: 'grid', nx, ny, dx, dy } ou { mode: 'circ', n, ang, cx, cy, rot } — cx, cy dans le repère du dessin (origine du brut appliquée)
// Le calcul du parcours n'est pas touché : ses mouvements (gardés dans tp._rb) sont recopiés, décalés ou tournés, à la suite, avec une remontée au Z de sécurité entre deux copies.
const TPR_K = ['moves', 'dmoves', 'loops', 'holes', 'grain', 'seq', 'stats', 'warns'];
function tpRepOf(tp) { const src = tp.vclrOf ? S.tps.find(x => x.id === tp.vclrOf) || tp : tp, R = src.rep; if (!R) return null; return tpRepN(R) > 1 ? R : null; }
function tpRepN(R) { if (!R) return 1; return R.mode === 'circ' ? Math.max(1, Math.round(+R.n || 1)) : Math.max(1, Math.round(+R.nx || 1)) * Math.max(1, Math.round(+R.ny || 1)); }
function tpRepXf(R) { const X = [];
  if (R.mode === 'circ') { const n = Math.max(1, Math.round(+R.n || 1)), tot = +R.ang || 360, step = Math.abs(tot - 360) < 1e-6 ? 360 / n : n > 1 ? tot / (n - 1) : 0, C = [+R.cx || 0, +R.cy || 0], B = R._c || C;
    for (let k = 0; k < n; k++) { const a = step * k * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), rt = q => [C[0] + (q[0] - C[0]) * co - (q[1] - C[1]) * si, C[1] + (q[0] - C[0]) * si + (q[1] - C[1]) * co];
      if (R.rot === false) { const p = rt(B), dx = p[0] - B[0], dy = p[1] - B[1]; X.push(q => [q[0] + dx, q[1] + dy]); } else X.push(rt); } } /* sans rotation : chaque copie est seulement déplacée (son centre suit le cercle) */
  else { const nx = Math.max(1, Math.round(+R.nx || 1)), ny = Math.max(1, Math.round(+R.ny || 1)), dx = +R.dx || 0, dy = +R.dy || 0;
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { const cc = r % 2 ? nx - 1 - c : c, ox = cc * dx, oy = r * dy; X.push(q => [q[0] + ox, q[1] + oy]); } /* en serpentin : moins de déplacements à vide */ }
  return X; }
function tpRepBase(tp) { const b = tp._rb; if (b && b.out === tp.moves) { const o = {}; for (const k of TPR_K) o[k] = b[k]; return o; } const o = {}; for (const k of TPR_K) o[k] = tp[k]; return o; }
function tpRepSetRb(tp, v) { Object.defineProperty(tp, '_rb', { value: v, writable: true, configurable: true, enumerable: false }); }
function tpRepApply(tp) {
  if (!tp) return; const base = tpRepBase(tp); for (const k of TPR_K) tp[k] = base[k]; tpRepSetRb(tp, null);
  const R = tpRepOf(tp); if (!R || tp.err || !tp.moves || !tp.moves.length) return;
  if (tp.dmoves && tp.face !== 2) { tp.warns = (tp.warns || []).concat([tr('Répétition impossible sur un usinage rotatif ou indexé : une seule copie est usinée.')]); tpRepSetRb(tp, { ...base, out: tp.moves }); return; }
  const f2 = tp.face === 2, cz = +S.machine.clearZ || 5, Rx = R.mode === 'circ' && R.rot === false ? { ...R, _c: tpRepCentre(base) } : R, X = tpRepXf(Rx), mv = [], dm = f2 && base.dmoves ? [] : null;
  const firstXY = ms => ms.find(m => m.x != null && m.g !== 4);
  X.forEach((T, k) => { const Tm = f2 ? q => flipPt(T(flipPt(q))) : T, o = Tm([0, 0]), L = v => { const p = Tm(v); return [p[0] - o[0], p[1] - o[1]]; };
    const put = (out, ms, F, Lf) => { if (k && out.length) { const l = out[out.length - 1], f0 = firstXY(ms); if (l && l.x != null && f0) { const z = Math.max(cz, l.z || 0), p = F([f0.x, f0.y]); out.push({ g: 0, x: l.x, y: l.y, z }, { g: 0, x: p[0], y: p[1], z }); } }
      for (const m of ms) { if (m.x == null || m.g === 4) { out.push(m); continue; } const p = F([m.x, m.y]), n = { ...m, x: p[0], y: p[1] }; if (m.i != null || m.j != null) { const v = Lf([m.i || 0, m.j || 0]); n.i = v[0]; n.j = v[1]; } out.push(n); } };
    put(mv, base.moves, Tm, L); if (dm) { const o2 = T([0, 0]); put(dm, base.dmoves, T, v => { const p = T(v); return [p[0] - o2[0], p[1] - o2[1]]; }); } });
  tp.moves = mv; if (dm) tp.dmoves = dm;
  if (base.loops) tp.loops = X.flatMap(T => base.loops.map(l => l.map(q => T(q))));
  if (base.holes) tp.holes = X.flatMap(T => base.holes.map(q => { const p = T(q); return q.length > 2 ? [p[0], p[1], ...q.slice(2)] : p; }));
  if (base.grain) tp.grain = X.flatMap(T => base.grain.map(g => ({ ...g, pts: g.pts.map(q => T(q)) })));
  if (tp.type === 'profile' && typeof tpSeqOf === 'function') tp.seq = tpSeqOf(tp.dmoves || tp.moves);
  try { tp.stats = tpStatsOf(tp); } catch (e) { }
  { const st = S.stock, D = tp.dmoves || tp.moves; let out = false; for (const m of D) if (m.x != null && m.z < -1e-6 && (m.x < -0.05 || m.y < -0.05 || m.x > st.w + 0.05 || m.y > st.h + 0.05)) { out = true; break; } if (out) tp.warns = (tp.warns || []).concat([tr('Répétition : des copies sortent du brut.')]); }
  tpRepSetRb(tp, { ...base, out: tp.moves });
}
function tpRepCentre(b) { const D = b.dmoves || b.moves; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const m of D) if (m.x != null && m.g !== 4) { x0 = Math.min(x0, m.x); y0 = Math.min(y0, m.y); x1 = Math.max(x1, m.x); y1 = Math.max(y1, m.y); } return isFinite(x0) ? [(x0 + x1) / 2, (y0 + y1) / 2] : [0, 0]; }
function tpRepBox(tp) { const b = tpRepBase(tp), D = b.dmoves || b.moves || []; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const m of D) if (m.x != null && m.g !== 4 && m.z < 0) { x0 = Math.min(x0, m.x); y0 = Math.min(y0, m.y); x1 = Math.max(x1, m.x); y1 = Math.max(y1, m.y); } return isFinite(x0) ? { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 } : null; }
// ----- fenêtre (clic droit sur un parcours › Répéter…)
let REPTP = null;
function tpRepOpen(tp) { bindRep(); REPTP = tp.vclrOf ? S.tps.find(x => x.id === tp.vclrOf) || tp : tp; const R = REPTP.rep || {}, b = tpRepBox(REPTP), st = S.stock, c = outXY(st.w / 2, st.h / 2);
  const v = { mode: R.mode || 'grid', nx: R.nx || 2, ny: R.ny || 1, dx: R.dx != null ? R.dx : +((b ? b.w : 20) + 10).toFixed(2), dy: R.dy != null ? R.dy : +((b ? b.h : 20) + 10).toFixed(2), n: R.n || 4, ang: R.ang || 360, rot: R.rot !== false };
  const cc = R.cx != null ? outXY(R.cx, R.cy) : c; v.cx = +cc[0].toFixed(3); v.cy = +cc[1].toFixed(3);
  for (const k of ['nx', 'ny', 'dx', 'dy', 'n', 'ang', 'cx', 'cy']) $('#rep_' + k).value = v[k]; $('#rep_rot').checked = v.rot; tpRepMode(v.mode);
  $('#repTps').innerHTML = S.tps.filter(t => !t.vclrOf).map(t => '<label class="chk"><input type="checkbox" value="' + escHtml(t.id) + '"' + (t === REPTP ? ' checked' : '') + '> ' + escHtml(t.name) + (tpRepOf(t) ? ' <span class="tprep">×' + tpRepN(t.rep) + '</span>' : '') + '</label>').join('');
  fwOpen('repWin'); tpRepInfo(); }
function tpRepMode(m) { $$('#repMode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); $('#repGrid').hidden = m !== 'grid'; $('#repCirc').hidden = m !== 'circ'; $('#repMode').dataset.m = m; tpRepInfo(); }
function tpRepRead() { const m = $('#repMode').dataset.m, n = id => parseFloat(String($('#rep_' + id).value).replace(',', '.'));
  if (m === 'circ') { const c = inXY(n('cx') || 0, n('cy') || 0); return { mode: 'circ', n: Math.max(1, Math.round(n('n') || 1)), ang: isFinite(n('ang')) ? n('ang') : 360, cx: c[0], cy: c[1], rot: $('#rep_rot').checked }; }
  return { mode: 'grid', nx: Math.max(1, Math.round(n('nx') || 1)), ny: Math.max(1, Math.round(n('ny') || 1)), dx: n('dx') || 0, dy: n('dy') || 0 }; }
function tpRepInfo() { const R = tpRepRead(), N = tpRepN(R); $('#repInfo').textContent = N > 1 ? trf('{n} copies de chaque parcours coché, usinées l’une après l’autre.', { n: N }) : tr('Une seule copie : la répétition sera retirée.'); }
function tpRepGo(clear) { const R = clear ? null : tpRepRead(), ids = [...$$('#repTps input:checked')].map(i => i.value), tps = S.tps.filter(t => ids.includes(t.id)); if (!tps.length) return toast(tr('Cochez au moins un parcours.'));
  for (const t of tps) { if (R && tpRepN(R) > 1) t.rep = R; else delete t.rep; tpRepApply(t); for (const k of S.tps.filter(x => x.vclrOf === t.id)) tpRepApply(k); }
  commit(false); recomputeDone(); fwClose('repWin'); toast(R && tpRepN(R) > 1 ? trf('{p} parcours répété(s) {n} fois.', { p: tps.length, n: tpRepN(R) }) : trf('Répétition retirée de {p} parcours.', { p: tps.length })); }
function bindRep() { const W = $('#repWin'); if (!W || W._b) return; W._b = 1; $('#repMode').onclick = e => { const b = e.target.closest('button[data-m]'); if (b) tpRepMode(b.dataset.m); };
  W.addEventListener('input', tpRepInfo); $('#repOk').onclick = () => tpRepGo(false); $('#repDel').onclick = () => tpRepGo(true); $('#repX').onclick = () => fwClose('repWin'); }
