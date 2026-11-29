// Différences ligne à ligne (algorithme de Myers) : une ligne ajoutée ou retirée n'apparaît qu'une fois,
// au lieu de décaler toutes les lignes suivantes comme dans une comparaison ligne par ligne.
'use strict';

// suite d'opérations [' ' | '-' | '+', ligne, n° attendu, n° obtenu]
function myers(a, b) {
  const N = a.length, M = b.length, MAX = N + M, off = MAX + 1, V = new Int32Array(2 * MAX + 3), trace = [];
  let fin = -1;
  for (let D = 0; D <= MAX; D++) {
    trace.push(V.slice());
    for (let k = -D; k <= D; k += 2) {
      let x = k === -D || (k !== D && V[off + k - 1] < V[off + k + 1]) ? V[off + k + 1] : V[off + k - 1] + 1, y = x - k;
      while (x < N && y < M && a[x] === b[y]) { x++; y++; }
      V[off + k] = x;
      if (x >= N && y >= M) { fin = D; break; }
    }
    if (fin >= 0) break;
    if (D > 20000) return null; // trop différents : on s'arrête là
  }
  const ops = []; let x = N, y = M;
  for (let D = fin; D > 0; D--) {
    const W = trace[D], k = x - y, kp = k === -D || (k !== D && W[off + k - 1] < W[off + k + 1]) ? k + 1 : k - 1, xp = W[off + kp], yp = xp - kp;
    while (x > xp && y > yp) { x--; y--; ops.push([' ', a[x], x + 1, y + 1]); }
    if (x === xp) { y--; ops.push(['+', b[y], x + 1, y + 1]); } else { x--; ops.push(['-', a[x], x + 1, y + 1]); }
  }
  while (x > 0 && y > 0) { x--; y--; ops.push([' ', a[x], x + 1, y + 1]); }
  return ops.reverse();
}

const lignes = t => t.replace(/\r\n/g, '\n').split('\n');

// { n : lignes retirées + ajoutées, texte : les premiers blocs, avec 1 ligne de contexte }
function differences(attendu, obtenu, maxBlocs = 4) {
  const a = lignes(attendu), b = lignes(obtenu), ops = myers(a, b);
  if (!ops) return { n: Math.abs(a.length - b.length) || 1, texte: '    (fichiers trop différents pour être comparés en détail)' };
  const n = ops.filter(o => o[0] !== ' ').length, out = [];
  let i = 0, blocs = 0;
  while (i < ops.length && blocs < maxBlocs) {
    if (ops[i][0] === ' ') { i++; continue; }
    let j = i; while (j < ops.length && ops[j][0] !== ' ') j++; // bloc de lignes retirées / ajoutées [i, j)
    out.push(`    vers la ligne ${ops[i][2]} (attendu) / ${ops[i][3]} (obtenu) :`);
    for (let k = Math.max(0, i - 1); k < Math.min(ops.length, j + 1); k++) if (k < i + 12 || k >= j) out.push('      ' + (ops[k][0] === ' ' ? '  ' : ops[k][0] + ' ') + ops[k][1]); else if (k === i + 12) out.push('      …');
    blocs++; i = j;
  }
  const reste = ops.slice(i).filter(o => o[0] !== ' ').length;
  if (reste) out.push(`    … et ${reste} autre(s) ligne(s) différente(s)`);
  return { n, texte: out.join('\n') };
}

module.exports = { differences, myers, lignes };
