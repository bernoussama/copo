/* COPO : lecture des fichiers STEP, IGES et BREP dans un worker, avec occt-import-js 0.0.23 (OpenCascade compilé en WebAssembly, LGPL-2.1).
   Source : https://github.com/kovacsv/occt-import-js (tag 0.0.23, dossier dist) ; licences dans ce dossier.
   Rend un tableau de triangles (9 nombres par triangle, en mm), comme un STL lu par COPO. */
importScripts('occt-import-js.js');
let P = null;
onmessage = async ev => {
  try {
    if (!P) P = occtimportjs({ locateFile: p => p });
    const o = await P, d = ev.data;
    const r = o.ReadFile(d.format, new Uint8Array(d.buffer), { linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: d.tol || 0.02, angularDeflection: d.ang || 0.2 });
    if (!r || !r.success) { postMessage({ ok: false, err: 'read' }); return; }
    let n = 0; for (const m of r.meshes) n += m.index.array.length / 3;
    const T = new Float32Array(n * 9); let k = 0;
    for (const m of r.meshes) { const p = m.attributes.position.array, ix = m.index.array; for (let i = 0; i < ix.length; i++) { const v = ix[i] * 3; T[k++] = p[v]; T[k++] = p[v + 1]; T[k++] = p[v + 2]; } }
    postMessage({ ok: true, T, parts: r.meshes.length }, [T.buffer]);
  } catch (e) { postMessage({ ok: false, err: String(e && e.message || e) }); }
};
