// COPO — onglet Usiner (pilotage de la machine) et positions de départ / de fin des outils
// (deux scripts autrefois intégrés à index.html, gardés séparés : chacun est une fonction exécutée tout de suite)
/* version test : positions de départ et de fin (à chaque outil, en fin de programme) — Bibliothèque de machines › Post-processeur */
(function () {
  const KEYS = ['posS', 'posE', 'posF'];
  const def = k => k === 'posF' ? { m: S.machine.endHome !== false ? 'zero' : 'stay' } : { m: 'stay' };
  const get = k => ({ ...def(k), ...(S.machine[k] || {}) });
  function sync() {
    const box = document.getElementById('mPosBox'); if (!box) return;
    KEYS.forEach(k => {
      const row = box.querySelector('[data-pos="' + k + '"]'), P = get(k); if (!row) return;
      row.querySelector('select').value = P.m;
      const xyz = P.m === 'work' || P.m === 'mach'; row.querySelector('.mpos-xyz').hidden = !xyz;
      ['x', 'y', 'z'].forEach(a => { const i = row.querySelector('[data-a="' + a + '"]'); i.value = P[a] ?? ''; });
      { const i = row.querySelector('[data-a="z"]'), lb = i && i.parentNode, tn = lb && [...lb.childNodes].find(n => n.nodeType === 3); if (tn) tn.textContent = tr(P.m === 'work' ? 'Z au-dessus du brut (mm)' : 'Z (mm)'); if (i) i.title = P.m === 'work' ? tr('Hauteur au-dessus du dessus du brut, quelle que soit l’origine Z du projet (table ou dessus du brut).') : ''; } // 1.584
    });
    const P = postOf(S.machine), lim = P.vp || P.tc === 'iso' || P.tc === 'heid'; box.querySelectorAll('[data-pos="posS"],[data-pos="posE"]').forEach(r => r.classList.toggle('mpos-off', !!lim));
    document.getElementById('mPosLim').hidden = !lim;
  }
  function changed(e) {
    const row = e.target.closest('[data-pos]'); if (!row) return; const k = row.dataset.pos, P = get(k);
    if (e.target.tagName === 'SELECT') P.m = e.target.value; else { const v = e.target.value.trim(); if (v === '' || isNaN(+v)) delete P[e.target.dataset.a]; else P[e.target.dataset.a] = +v; }
    S.machine[k] = P; if (k === 'posF') S.machine.endHome = P.m !== 'stay'; // ISO et .pp : revenir ou rester
    sync(); autosave(); gcDirty = true; renderGcode();
  }
  window.posSync = sync;
  const box = document.getElementById('mPosBox');
  if (box) { box.addEventListener('change', changed); document.getElementById('mPost')?.addEventListener('change', () => setTimeout(sync, 0)); sync(); }
})();
;
/* ======================================================================
   COPO — onglet « Usiner » (VERSION TEST)
   Pilotage d'une CNC GRBL / grblHAL / FluidNC par USB (Web Serial),
   ou d'une machine simulée pour essayer sans machine.
   ====================================================================== */
(() => {
'use strict';
const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f2 = (v, d = 2) => { v = +v || 0; if (Math.abs(v) < 0.5 * 10 ** -d) v = 0; return typeof fr === 'function' ? fr(v, d) : v.toFixed(d); };
const n3 = v => { const s = (Math.round((+v || 0) * 1000) / 1000).toFixed(3).replace(/\.?0+$/, ''); return s === '-0' ? '0' : s; };
const fmtT = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const AX = ['x', 'y', 'z'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (m) => { try { toast(m); } catch { } };

/* ---------------- réglages (gardés dans le navigateur) ---------------- */
const DEF = { pos: [], on: true, steps: [0.1, 1, 10, 50], step: 1, jogF: 1500, aStep: 5, jogA: 1800, plate: 15, blockZ: 15, prbChk: true, blockOff: 10, xyDrop: 0, xyzDepth: 0, holeX: 10, holeY: 10, prbCorner: 'bl', holeD: 20, probeF: 100, probeDist: 30, retract: 5, sim: 10, baud: 115200, m3: true,
  macros: [{ n: 'Parking', g: 'G53 G0 Z-5\nG53 G0 X-5 Y-5' }, { n: 'Aspiration ON', g: 'M8' }, { n: 'Aspiration OFF', g: 'M9' }, { n: 'Au-dessus de X0 Y0', g: 'G53 G0 Z-5\nG90 G0 X0 Y0' }, { n: 'Lever Z', g: 'G53 G0 Z-5' }, { n: 'Infos ($I)', g: '$I' }],
  probe: false, shim: 0, guide: true,
  gp: { on: true, sa: { 0: 'x', 1: 'y', 2: '', 3: 'z' }, si: {}, lock: 4, fn: -1, a: { 0: 'stepP', 1: 'stepN', 2: 'stepR', 3: 'home', 5: 'zeroZ', 9: 'start', 8: 'hold' }, a2: {}, invX: false, invY: false, invZ: false, thr: 25 } };
const CF_LIM = { plate: [0, 100], blockZ: [0, 100], shim: [0, 50], jogF: [1, 30000], probeF: [1, 5000], probeDist: [0.5, 300], retract: [0, 100], blockOff: [0, 300], xyDrop: [0, 50], xyzDepth: [0, 50], holeX: [-200, 200], holeY: [-200, 200], holeD: [2, 100], baud: [1200, 4000000] }; // réglages numériques : bornes (une valeur hors bornes ou illisible garde la précédente)
const cfNum = (k, v, old) => { const L = CF_LIM[k], x = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); if (!Number.isFinite(x)) return old; return L ? Math.min(L[1], Math.max(L[0], x)) : x; };
const cfMerge = o => { o = o || {}; for (const k in CF_LIM) if (k in o) o[k] = cfNum(k, o[k], DEF[k]); if (o.steps && Array.isArray(o.steps)) o.steps = o.steps.map((v, i) => { const x = +v; return Number.isFinite(x) && x > 0 && x <= 500 ? x : (DEF.steps[i] || 1); }); const g = o.gp && !o.gp.btn ? o.gp : {}; return { ...DEF, ...o, steps: Array.isArray(o.steps) && o.steps.length === 4 ? o.steps.map(Number) : DEF.steps.slice(), macros: Array.isArray(o.macros) ? o.macros.map(m => m && m.g === 'G90 G0 Z5\nG0 X0 Y0' ? { ...m, g: 'G53 G0 Z-5\nG90 G0 X0 Y0' } : m) : DEF.macros.map(m => ({ ...m })), /* 1.585 : l'ancienne macro « Au-dessus de X0 Y0 » (Z5 pièce) entrait dans le brut avec l'origine Z sur la table */ gp: { ...DEF.gp, ...g, a: { ...(g.a || DEF.gp.a) }, a2: { ...(g.a2 || {}) }, sa: { ...(g.sa || DEF.gp.sa) }, si: { ...(g.si || { 0: !!g.invX, 1: !!g.invY, 3: !!g.invZ }) } } }; };
let CF = (() => { try { const o = JSON.parse(LS.get('copo.cnc') || '{}'); if (o && o.blockZ == null && o.plate != null) o.blockZ = o.plate; /* 1.605 : hauteur du bloc XYZ séparée de l'épaisseur de la plaque Z (même valeur au départ) */ return cfMerge(o); } catch { return cfMerge({}); } })();
if (CF.shim === 0.1 && !CF.shim2) { CF.shim = 0; CF.shim2 = 1; }
if (!CF.on2) { CF.on = true; CF.on2 = 1; try { if (LS.get('copo.cnc')) LS.set('copo.cnc', JSON.stringify(CF)); } catch { } } // 1.565 : onglet Usiner affiché par défaut, une fois aussi pour les réglages enregistrés avant (on peut toujours le cacher dans les paramètres)
const cfSave = () => { try { LS.set('copo.cnc', JSON.stringify(CF)); } catch { } };

/* ---------------- état de la machine ---------------- */
const K = { sp: [-1, -1, -1], wcs: 1, acc: '', T: null, kind: '', name: '', st: 'Off', sub: '', ctrl: '', fluid: false, hal: false, mpos: [0, 0, 0], wco: [0, 0, 0], fs: [0, 0], ov: [100, 100, 100], pn: '',
  set: {}, g54: null, homed: false, homeSkip: false, noLim: null, lostPos: false, originLost: false, ws: { x: false, y: false, z: false }, alarm: null, alarmN: 0,
  out: [], fly: [], flyLen: 0, prog: null, tool: null, trail: [], prb: null, idleW: [], finished: false, air: false, busy: '', lastSt: 0, cap: null, sim: null };
const RX = 127;
const LOG = [];
const U = { face: 1, vol: 1, pmode: CF.probe ? 'probe' : 'hand', paxis: 'Z', pre: {}, fix: {}, launch: {}, drawer: false, mtab: 'machine', hideOk: true, edit: null, posMp: false, posOpen: true, runOpen: true, homeConfirm: false, prevViews: null, hist: [], hi: -1 };
const ALARMS = { 1: 'Fin de course touchée : la position est perdue. Refaites la prise d’origine.', 2: 'Le mouvement demandé sort de la zone de travail (limites logicielles).', 3: 'Remise à zéro pendant un mouvement : la position n’est plus garantie. Refaites la prise d’origine.', 4: 'Le capteur était déjà en contact avant le palpage.', 5: 'Pas de contact pendant le palpage : rapprochez la fraise de la plaque.', 6: 'Prise d’origine interrompue.', 7: 'Porte ouverte pendant la prise d’origine.', 8: 'Prise d’origine : le capteur ne se libère pas.', 9: 'Prise d’origine : capteur de fin de course non trouvé.', 10: 'Fin de course déclenchée (contrôle).', 11: 'Prise d’origine nécessaire.' };
const ERRS = { 1: 'lettre attendue', 2: 'valeur incorrecte', 3: 'commande $ inconnue', 5: 'prise d’origine désactivée ($22)', 8: 'machine occupée', 9: 'verrouillée (alarme)', 15: 'déplacement hors de la zone de travail', 16: 'commande de déplacement incorrecte', 20: 'commande non reconnue', 22: 'avance non définie', 33: 'arc incorrect' };
const SETS = { 0: 'Durée des impulsions (µs)', 1: 'Délai de mise en veille des moteurs (ms)', 2: 'Inversion des impulsions', 3: 'Inversion des sens', 4: 'Inversion « enable »', 5: 'Inversion des fins de course', 6: 'Inversion du capteur', 10: 'Contenu du rapport d’état', 11: 'Écart en jonction (mm)', 12: 'Tolérance des arcs (mm)', 13: 'Rapport en pouces', 20: 'Limites logicielles', 21: 'Fins de course matérielles', 22: 'Prise d’origine activée', 23: 'Sens de prise d’origine', 24: 'Vitesse lente de prise d’origine (mm/min)', 25: 'Vitesse de recherche (mm/min)', 26: 'Anti-rebond (ms)', 27: 'Dégagement après prise d’origine (mm)', 30: 'Vitesse de broche maxi (tr/min)', 31: 'Vitesse de broche mini (tr/min)', 32: 'Mode laser', 100: 'Pas par mm X', 101: 'Pas par mm Y', 102: 'Pas par mm Z', 110: 'Vitesse maxi X (mm/min)', 111: 'Vitesse maxi Y (mm/min)', 112: 'Vitesse maxi Z (mm/min)', 120: 'Accélération X (mm/s²)', 121: 'Accélération Y (mm/s²)', 122: 'Accélération Z (mm/s²)', 130: 'Course X (mm)', 131: 'Course Y (mm)', 132: 'Course Z (mm)', 103: 'Pas par degré A (4ᵉ axe)', 104: 'Pas par degré B', 113: 'Vitesse maxi A (°/min)', 114: 'Vitesse maxi B (°/min)', 123: 'Accélération A (°/s²)', 124: 'Accélération B (°/s²)', 133: 'Course A (°)', 134: 'Course B (°)', 376: 'Axes rotatifs (grblHAL)', 14: 'Inversion des entrées (grblHAL)', 15: 'Inversion « enable » par axe (grblHAL)', 16: 'Prise d’origine par axe (grblHAL)', 18: 'Pilotage des moteurs (grblHAL)', 28: 'Erreur maxi en G73 (grblHAL)', 37: 'Moteurs maintenus après déplacement (grblHAL)', 44: 'Ordre de prise d’origine, cycle 1 (grblHAL)', 45: 'Ordre de prise d’origine, cycle 2 (grblHAL)', 46: 'Ordre de prise d’origine, cycle 3 (grblHAL)' };
/* 1.788 : explications des réglages qui comptent pour le 4ᵉ axe (affichées sous le nom du réglage) */
const SETH = {
  1: '255 : moteurs toujours alimentés, le rondin ne tourne pas entre deux faces indexées. Une autre valeur coupe les moteurs après ce délai.',
  3: 'Masque des sens : X = 1, Y = 2, Z = 4, A = 8, B = 16 (additionner). Pour inverser A : ajouter 8, ou retirer 8 s’il est déjà inversé.',
  20: 'Si A90 déclenche une alarme, c’est souvent la cause (course A trop petite en $133). $20=0 la supprime, mais plus rien n’arrête alors X, Y et Z en bout de course.',
  22: 'Prise d’origine : sans elle, $20 et la position du home ne sont pas utilisables.',
  103: 'Pas moteur par degré de rotation : (pas par tour × micro-pas × réduction) ÷ 360. Exemple : 200 × 16 × 6 ÷ 360 = 53,333. Faux, les faces indexées ne tombent pas au bon angle.',
  113: 'Vitesse maxi de rotation en degrés par minute (et non en mm/min).',
  123: 'Accélération de rotation en degrés par seconde². Trop haute avec un rondin lourd : pas perdus, faces décalées.',
  133: 'Course de A en degrés. Avec $20=1, elle doit couvrir tous les angles du programme (par exemple 360, ou bien plus pour une spirale).',
  376: 'Masque des axes rotatifs (A = 8, B = 16) : déclare A comme axe rotatif, en degrés. Uniquement sous grblHAL.',
  37: 'grblHAL : axes dont les moteurs restent alimentés (A = 8) : utile si $1 ne vaut pas 255.'
};
const ST_FR = { Off: 'Non connectée', Conn: 'Connexion…', Idle: 'Prête', Run: 'Usinage en cours', Hold: 'En pause', Jog: 'Déplacement', Home: 'Prise d’origine…', Alarm: 'Alarme', Door: 'Porte ouverte', Check: 'Contrôle', Sleep: 'Veille', Tool: 'Changement d’outil', Probe: 'Palpage…' };

function log(t, c) { LOG.push({ t, c }); if (LOG.length > 600) LOG.splice(0, 100); conRender(); }

/* ---------------- liaisons ---------------- */
const VID = { 0x2341: 'Arduino', 0x2a03: 'Arduino', 0x1a86: 'CH340', 0x0403: 'FTDI', 0x10c4: 'CP210x (ESP32…)', 0x303a: 'ESP32', 0x0483: 'STM32 (grblHAL)', 0x16c0: 'Teensy', 0x1d50: 'grblHAL' };
const portName = p => { const i = p.getInfo ? p.getInfo() : {}; return (VID[i.usbVendorId] || 'Port USB') + (i.usbVendorId ? ' · ' + i.usbVendorId.toString(16).padStart(4, '0') + ':' + (i.usbProductId || 0).toString(16).padStart(4, '0') : ''); };
async function serialOpen(port) {
  await port.open({ baudRate: +CF.baud || 115200, bufferSize: 4096 });
  const enc = new TextEncoder(), dec = new TextDecoder(), w = port.writable.getWriter(); let reading = true, reader = port.readable.getReader();
  const T = { kind: 'serial', write: s => w.write(s.length === 1 && s.charCodeAt(0) > 0x7f && s.charCodeAt(0) < 0x100 ? Uint8Array.of(s.charCodeAt(0)) : enc.encode(s)).catch(() => { }), /* commandes temps réel 0x80–0xFF (réglages d'avance et de broche, arrêt du déplacement) : un seul octet brut, pas 2 octets UTF-8 */ close: async () => { reading = false; try { await reader.cancel(); } catch { } try { w.releaseLock(); } catch { } try { await port.close(); } catch { } } };
  (async () => { let buf = ''; try { while (reading) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); const parts = buf.split(/\r\n|\n|\r/); buf = parts.pop(); for (const l of parts) if (l.trim()) T.onLine && T.onLine(l.trim()); } } catch (e) { } finally { try { reader.releaseLock(); } catch { } if (reading && T.onClose) T.onClose(); } })();
  return T;
}

/* 1.705 : liaison Wi-Fi avec FluidNC, par WebSocket (port 81 avant FluidNC 4, port 80 depuis). La carte renvoie ses lignes en trames binaires ;
   les trames texte de son interface web (PING:, currentID:…) sont ignorées. Les commandes partent en texte, les commandes temps réel 0x80–0xFF en binaire.
   Depuis la page https de COPO, Chrome et Edge autorisent ws:// vers une adresse IP locale ou un nom .local, après la question « appareils du réseau local ». */
function wsUrls(h) { h = String(h || '').trim().replace(/^(wss?|https?):\/\//i, '').replace(/\/.*$/, ''); if (!h) return []; return /:\d+$/.test(h) || /\]:\d+$/.test(h) ? ['ws://' + h + '/'] : ['ws://' + h + ':81/', 'ws://' + h + '/']; }
function wsTry(url, ms) { return new Promise((ok, ko) => { let w; try { w = new WebSocket(url, ['arduino']); } catch (e) { ko(e); return; } w.binaryType = 'arraybuffer'; const t = setTimeout(() => { try { w.close(); } catch { } ko(new Error('pas de réponse')); }, ms);
  w.onopen = () => { clearTimeout(t); w.onerror = null; ok(w); }; w.onerror = () => { clearTimeout(t); ko(new Error('refusée')); }; }); }
async function wsOpen(host) { const urls = wsUrls(host); if (!urls.length) throw new Error('adresse vide'); let w = null, last = null;
  for (const u of urls) { try { w = await wsTry(u, 4000); break; } catch (e) { last = e; } }
  if (!w) throw new Error((last && last.message) || 'refusée');
  const dec = new TextDecoder(); let buf = '';
  const T = { kind: 'ws', url: w.url, write: s => { if (w.readyState !== 1) return; const c = s.length === 1 ? s.charCodeAt(0) : 0; if (c > 0x7f && c < 0x100) w.send(Uint8Array.of(c)); else w.send(s); }, close: () => { try { w.onclose = null; w.close(); } catch { } } };
  const feed = txt => { buf += txt; const parts = buf.split(/\r\n|\n|\r/); buf = parts.pop(); for (const l of parts) if (l.length && T.onLine) T.onLine(l); };
  w.onmessage = e => { if (typeof e.data === 'string') { if (/^(PING|currentID|CURRENT_ID|activeID|ACTIVE_ID|NOTIFICATION|DHT|ERROR|MSG):/.test(e.data)) return; feed(e.data.endsWith('\n') ? e.data : e.data + '\n'); } else feed(dec.decode(new Uint8Array(e.data), { stream: true })); };
  w.onclose = () => { if (T.onClose) T.onClose(); };
  return T; }
/* ---------------- machine simulée (GRBL 1.1) ---------------- */
/* résumé d'une machine virtuelle : courses, axe A */
const virtSum = v => { const t = [130, 131, 132].map(k => v[k]).filter(x => x != null); return (t.length === 3 ? t.map(x => +x).join(' × ') + ' mm' : 'Réglages importés') + (v[103] != null || v[133] != null ? ' · axe A' + (v[133] != null ? ' ' + v[133] + '°' : '') : '') + (+v[22] ? ' · prise d’origine' : '') + (+v[20] ? ' · limites logicielles' : ''); };
class SimGrbl {
  constructor(o) {
    this.fluid = !!o.fluid; this.lim = o.limits !== false; const VS = o.set || null; this.virt = !!VS; this.na = VS && (VS[103] != null || VS[133] != null) ? 4 : 3; this.AX = this.na > 3 ? [...AX, 'a'] : AX; if (VS) this.lim = !!+VS[22]; /* 1.789 : machine virtuelle construite d'après un fichier $$ (courses, vitesses, prise d'origine, axe A) */ const st = S.stock || { w: 200, h: 150, t: 18 };
    this.trav = [500, 500, 150]; this.table = -120; this.sx = 60; this.sy = 40; this.sw = +st.w || 200; this.sh = +st.h || 150; this.top = this.table + (+st.t || 18);
    this.PL = 15; this.OFF = 10; const t0 = (S.tools || []).find(t => t.dia) || { dia: 6 }; this.r = (+t0.dia || 6) / 2;
    this.mpos = [190, 150, -22]; if (this.na > 3) this.mpos.push(0); this.pe = this.mpos.slice(); const oo = (() => { try { const o = stockO(); return o; } catch { return { ox: 0, oy: 0, oz: 0 }; } })(); this.wco = [this.sx + oo.ox, this.sy + oo.oy, this.top - oo.oz]; if (this.na > 3) this.wco.push(0); this.g92 = this.z0(); this.prb = this.z0();
    this.state = this.lim ? 'Alarm' : 'Idle'; this.q = []; this.pend = 0; this.abs = true; this.mode = 0; this.f = 0; this.ov = [100, 100, 100]; this.spin = 0; this.S = 0; this.hold = false; this.lb = ''; this.touch = 0;
    this.set = { 0: 10, 1: 25, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 10: 1, 11: 0.01, 12: 0.002, 13: 0, 20: this.lim ? 1 : 0, 21: 0, 22: this.lim ? 1 : 0, 23: 0, 24: 25, 25: 500, 26: 250, 27: 1, 30: 24000, 31: 0, 32: 0, 100: 800, 101: 800, 102: 800, 110: 5000, 111: 5000, 112: 1500, 120: 500, 121: 500, 122: 200, 130: 500, 131: 500, 132: 150 }; if (VS) { Object.assign(this.set, VS); this.trav = [+VS[130] || 500, +VS[131] || 500, +VS[132] || 150, +VS[133] || 360]; this.mpos = [Math.min(190, this.trav[0] * 0.4), Math.min(150, this.trav[1] * 0.4), -Math.min(22, this.trav[2] * 0.2), ...(this.na > 3 ? [0] : [])]; this.pe = this.mpos.slice(); } this.wa = [null, this.z0(), this.z0(), this.z0(), this.z0(), this.z0()]; this.wi = 0; this.cool = '';
    this.T = { kind: 'sim', write: s => this.rx(s), close: () => { clearInterval(this.tm); } };
    let last = performance.now(); this.tm = setInterval(() => { const n = performance.now(); this.tick(Math.min(0.1, (n - last) / 1000)); last = n; }, 20);
    setTimeout(() => this.boot(), 350);
  }
  z0() { return Array(this.na || 3).fill(0); }
  outLim(t) { if (!+this.set[20]) return false; return t.some((v, i) => i === 2 ? (v > 0.001 || v < -this.trav[2] - 0.001) : i === 3 ? Math.abs(v) > this.trav[3] + 0.001 : (v < -0.001 || v > this.trav[i] + 0.001)); } /* A : ± course $133 */
  emit(l) { Promise.resolve().then(() => this.T.onLine && this.T.onLine(l)); }
  boot() { this.emit(this.fluid ? "Grbl 3.9 [FluidNC v3.9.1 (machine simulée) '$' for help]" : "Grbl 1.1h ['$' for help]"); if (this.state === 'Alarm') this.emit("[MSG:'$H'|'$X' to unlock]"); }
  sc() { return Math.max(1, +CF.sim || 1); }
  rx(s) {
    for (const ch of s) {
      const c = ch.charCodeAt(0);
      if (ch === '?') this.report();
      else if (ch === '!') { if (['Run', 'Jog', 'Home'].includes(this.state) || this.q.length) { this.hold = true; this.state = 'Hold'; } }
      else if (ch === '~') { if (this.hold) { this.hold = false; this.spinOff = false; this.state = this.q.length ? 'Run' : 'Idle'; } }
      else if (c === 0x18) this.reset();
      else if (c === 0x9E) { if (this.state === 'Hold') this.spinOff = !this.spinOff; }
      else if (c === 0x85) { if (this.q.length && this.q[0].jog) { this.q = this.q.filter(m => !m.jog); this.pe = this.mpos.slice(); } if (this.state === 'Jog') this.state = 'Idle'; }
      else if (c >= 0x90 && c <= 0x9d) this.ovr(c);
      else if (ch === '\n') { const l = this.lb; this.lb = ''; this.line(l); }
      else if (ch !== '\r') this.lb += ch;
    }
  }
  ovr(c) { const o = this.ov, cl = (v, a, b) => Math.max(a, Math.min(b, v)); if (c === 0x90) o[0] = 100; if (c === 0x91) o[0] = cl(o[0] + 10, 10, 200); if (c === 0x92) o[0] = cl(o[0] - 10, 10, 200); if (c === 0x93) o[0] = cl(o[0] + 1, 10, 200); if (c === 0x94) o[0] = cl(o[0] - 1, 10, 200); if (c === 0x95) o[1] = 100; if (c === 0x96) o[1] = 50; if (c === 0x97) o[1] = 25; if (c === 0x99) o[2] = 100; if (c === 0x9a) o[2] = cl(o[2] + 10, 10, 200); if (c === 0x9b) o[2] = cl(o[2] - 10, 10, 200); }
  report() { const p = this.mpos, w = this.AX.map((_, i) => this.wco[i] + this.g92[i]); const pn = (this.touch > performance.now() || this.inContact()) ? '|Pn:P' : '';
    const fd = this.cur ? Math.round(this.cur) : 0, acc = (this.spin && !this.spinOff ? 'S' : '') + this.cool; this.emit('<' + (this.state === 'Hold' ? 'Hold:0' : this.state) + '|MPos:' + p.map(v => v.toFixed(3)).join(',') + '|FS:' + fd + ',' + (this.spin ? Math.round(this.S * this.ov[2] / 100) : 0) + '|WCO:' + w.map(v => v.toFixed(3)).join(',') + '|Ov:' + this.ov.join(',') + (acc ? '|A:' + acc : '') + pn + '>'); }
  inContact() { return false; }
  reset() { const moving = this.q.length > 0 && !this.hold || ['Run', 'Jog', 'Home'].includes(this.state) && this.q.length; this.q = []; this.pend = 0; this.hold = false; this.spin = 0; this.g92 = this.z0(); this.abs = true; this.pe = this.mpos.slice(); this.homeOk = 0;
    if (moving) { this.state = 'Alarm'; this.emit('ALARM:3'); } else if (this.state !== 'Alarm') this.state = 'Idle';
    this.emit(''); this.boot(); }
  ok() { if (this.q.length >= 15) this.pend++; else this.emit('ok'); }
  err(n) { this.emit('error:' + n); }
  alarm(n) { this.state = 'Alarm'; this.q = []; this.pend = 0; this.hold = false; this.spin = 0; this.pe = this.mpos.slice(); this.emit('ALARM:' + n); }
  wpos(i) { return this.mpos[i] - this.wco[i] - this.g92[i]; }
  line(l) {
    const u = l.replace(/\(.*?\)|;.*$/g, '').replace(/\s+/g, '').toUpperCase();
    if (!u) { this.emit('ok'); return; }
    if (u[0] === '$') return this.dollar(u);
    if (this.state === 'Alarm') return this.err(9);
    const W = {}, G = [], Ms = []; const re = /([A-Z])(-?\d*\.?\d+)/g; let m;
    while ((m = re.exec(u))) { const k = m[1], v = +m[2]; if (k === 'G') G.push(v); else if (k === 'M') Ms.push(v); else W[k] = v; }
    if (Ms.includes(6)) return this.err(20);
    if (W.F !== undefined) this.f = W.F; if (W.S !== undefined) this.S = W.S;
    let g53 = false, g38 = false, g10 = false, g92 = false, g4 = false;
    for (const g of G) { if ([0, 1, 2, 3].includes(g)) this.mode = g; else if (g === 90) this.abs = true; else if (g === 91) this.abs = false; else if (g === 53) g53 = true; else if (g === 38.2) g38 = true; else if (g === 38.3) g38 = 3; else if (g === 10) g10 = true; else if (g === 92) g92 = true; else if (g === 92.1) this.g92 = [0, 0, 0]; else if (g === 4) g4 = true; }
    for (const g of G) if (g >= 54 && g <= 59) { this.wa[this.wi] = this.wco.slice(); this.wi = g - 54; this.wco = (this.wa[this.wi] || this.z0()).slice(); }
    for (const mm of Ms) { if (mm === 8) this.cool = 'F'; if (mm === 7) this.cool = 'M'; if (mm === 9) this.cool = ''; if (mm === 3 || mm === 4) this.spin = 1; if (mm === 5) this.spin = 0; if (mm === 0) this.q.push({ m0: 1 }); }
    if (g10) { if (W.L === 20) { const pi = W.P ? W.P - 1 : this.wi; const tg = pi === this.wi ? this.wco : (this.wa[pi] = this.wa[pi] || this.z0()); this.AX.forEach((a, i) => { const k = a.toUpperCase(); if (W[k] !== undefined) tg[i] = this.pe[i] - this.g92[i] - W[k]; }); } else if (W.L === 2) this.AX.forEach((a, i) => { const k = a.toUpperCase(); if (W[k] !== undefined) this.wco[i] = W[k]; }); return this.ok(); }
    if (g92) { this.AX.forEach((a, i) => { const k = a.toUpperCase(); if (W[k] !== undefined) this.g92[i] = this.pe[i] - this.wco[i] - W[k]; }); return this.ok(); }
    if (g4) { this.q.push({ dw: (W.P || 0) }); if (!this.hold) this.state = 'Run'; return this.ok(); }
    const has = (this.na > 3 ? 'XYZA' : 'XYZ').split('').some(k => W[k] !== undefined);
    const tgt = this.pe.slice(); this.AX.forEach((a, i) => { const k = a.toUpperCase(); if (W[k] === undefined) return; tgt[i] = g53 ? W[k] : this.abs ? W[k] + this.wco[i] + this.g92[i] : this.pe[i] + W[k]; });
    { const gr = G.find(g => g === 28 || g === 30), gs = G.find(g => g === 28.1 || g === 30.1);
      if (gs) { this['p' + Math.round(gs)] = this.pe.slice(); return this.ok(); }
      if (gr) { const sto = this['p' + gr] || this.z0(), fin = has ? this.pe.slice() : sto.slice(); if (has) { this.q.push({ to: tgt.slice(), f: this.f, rapid: true }); this.AX.forEach((a, i) => { if (W[a.toUpperCase()] !== undefined) fin[i] = sto[i]; }); } this.q.push({ to: fin, f: this.f, rapid: true }); this.pe = fin.slice(); if (!this.hold) this.state = 'Run'; return this.ok(); } }
    if (g38) { if (!this.f && W.F === undefined) return this.err(22); this.q.push({ to: tgt, f: this.f, probe: g38 === 3 ? 3 : 1, from: this.pe.slice() }); this.pe = tgt.slice(); this.state = this.hold ? 'Hold' : 'Run'; this.probeLine = 1; return; }
    if (!has) return this.ok();
    if (this.mode === 2 || this.mode === 3) { const s = this.pe, cx = s[0] + (W.I || 0), cy = s[1] + (W.J || 0), r = Math.hypot(s[0] - cx, s[1] - cy); let a0 = Math.atan2(s[1] - cy, s[0] - cx), a1 = Math.atan2(tgt[1] - cy, tgt[0] - cx);
      if (this.mode === 2) { if (a1 >= a0 - 1e-9) a1 -= 2 * Math.PI; } else { if (a1 <= a0 + 1e-9) a1 += 2 * Math.PI; } const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / 1.5));
      for (let k = 1; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; this.q.push({ to: [cx + r * Math.cos(a), cy + r * Math.sin(a), s[2] + (tgt[2] - s[2]) * k / n, ...(this.na > 3 ? [s[3] + (tgt[3] - s[3]) * k / n] : [])], f: this.f }); } }
    else { if (this.mode === 1 && !this.f) return this.err(22); if (this.virt && this.homeOk !== -1 && this.outLim(tgt)) { this.alarm(2); return; } /* soft limit : ALARM:2, comme GRBL */ this.q.push({ to: tgt, f: this.f, rapid: this.mode === 0 }); }
    this.pe = tgt.slice(); if (!this.hold) this.state = 'Run'; this.ok();
  }
  dollar(u) {
    if (u === '$$') { for (const [k, v] of Object.entries(this.set)) this.emit('$' + k + '=' + v); return this.emit('ok'); }
    if (u === '$I') { this.emit(this.fluid ? '[VER:3.9 FluidNC v3.9.1:]' : '[VER:1.1h.20190825:]'); this.emit(this.fluid ? '[OPT:MPHS]' : '[OPT:V,15,128]'); return this.emit('ok'); } /* FluidNC ne donne pas la taille du tampon : COPO garde 127 */
    if (u === '$#') { this.wa[this.wi] = this.wco.slice(); for (let i = 0; i < 6; i++) this.emit('[G5' + (4 + i) + ':' + (this.wa[i] || this.z0()).map(v => v.toFixed(3)).join(',') + ']'); this.emit('[G92:' + this.g92.map(v => v.toFixed(3)).join(',') + ']'); this.emit('[TLO:0.000]'); this.emit('[PRB:' + this.prb.map(v => v.toFixed(3)).join(',') + ':0]'); return this.emit('ok'); }
    if (u === '$G') { this.emit('[GC:G' + this.mode + ' G5' + (4 + this.wi) + ' G17 G21 ' + (this.abs ? 'G90' : 'G91') + ' G94 M' + (this.spin ? 3 : 5) + ' M9 T0 F' + this.f + ' S' + this.S + ']'); return this.emit('ok'); }
    if (u === '$X') { if (this.state === 'Alarm') { this.state = 'Idle'; this.emit('[MSG:Caution: Unlocked]'); } return this.emit('ok'); }
    if (/^\$H[XYZ]?$/.test(u)) { if (!this.lim) return this.err(5); if (u.length > 2 && !this.fluid) return this.err(3); if (!['Idle', 'Alarm'].includes(this.state)) return this.err(8);
      const ax = u.length > 2 ? u.slice(2).toLowerCase() : 'xyz'; this.state = 'Home'; this.q = []; const xa = this.na > 3 ? [this.mpos[3]] : []; if (ax.includes('z')) this.q.push({ to: [this.mpos[0], this.mpos[1], -1, ...xa], f: 1500, home: 1 }); const t = [ax.includes('x') ? 1 : this.mpos[0], ax.includes('y') ? 1 : this.mpos[1], ax.includes('z') ? -1 : this.mpos[2], ...xa]; this.q.push({ to: t, f: 2500, home: 1, last: 1 }); this.pe = t.slice(); return; }
    if (/^\$J=/.test(u)) { if (!['Idle', 'Jog'].includes(this.state)) return this.err(8); const s = u.slice(3); const W = {}; let m; const re = /([A-Z])(-?\d*\.?\d+)/g; while ((m = re.exec(s))) W[m[1]] = +m[2]; const rel = /G91/.test(s), g53 = /G53/.test(s);
      const base = this.q.length ? this.pe : this.mpos; const t = base.slice(); this.AX.forEach((a, i) => { const k = a.toUpperCase(); if (W[k] === undefined) return; t[i] = rel ? base[i] + W[k] : g53 ? W[k] : W[k] + this.wco[i] + this.g92[i]; });
      if (this.state !== 'Alarm' && this.outLim(t)) return this.err(15);
      if (!W.F) return this.err(22); this.q.push({ to: t, f: W.F, jog: 1 }); this.pe = t.slice(); this.state = 'Jog'; return this.ok(); }
    { const m = /^\$(\d+)=(-?[\d.]+)$/.exec(u); if (m) { this.set[m[1]] = +m[2]; if (m[1] === '22') this.lim = !!+m[2]; const ti = +m[1] - 130; if (this.virt && ti >= 0 && ti < this.na) this.trav[ti] = +m[2]; return this.emit('ok'); } }
    if (u === '$CONFIG/DUMP' && this.fluid) { ['name: Machine simulée', 'board: ESP32', 'stepping:', '  engine: RMT', 'axes:', '  x:', '    steps_per_mm: 800', '    max_rate_mm_per_min: 5000', '    max_travel_mm: 400', '  y:', '    max_travel_mm: 300', '  z:', '    max_travel_mm: 80', 'probe:', '  pin: gpio.32:low'].forEach(l => this.emit(l)); return this.emit('ok'); }
    if (u === '$SD/LIST' && this.fluid) { this.emit('[FILE: /sd/test.nc|SIZE:2481]'); return this.emit('ok'); }
    this.err(3);
  }
  warp(x, y) { return 0.6 * Math.sin(x / 45) * Math.cos(y / 60) + 0.003 * x - 0.002 * y; } /* défaut de planéité simulé (mm) */
  contact(m) { // point de contact sur le trajet m (null si aucun)
    const s = m.from, t = m.to, d = [t[0] - s[0], t[1] - s[1], t[2] - s[2]], r = this.r, cn = CF.prbCorner || 'bl', L = cn[1] !== 'r', F = cn[0] !== 't', sx = L ? this.sx : this.sx + this.sw, sy = F ? this.sy : this.sy + this.sh, top = this.top, bT = top + this.PL, bx0 = L ? sx - this.OFF : sx - 40, by0 = F ? sy - this.OFF : sy - 40, bx1 = L ? sx + 40 : sx + this.OFF, by1 = F ? sy + 40 : sy + this.OFF, bB = top - 12; /* 1.742 : bloc au coin choisi */
    const inBlk = (x, y) => x > bx0 && x < bx1 && y > by0 && y < by1;
    { const hx = L ? sx + 6 : sx - 6, hy = F ? sy + 6 : sy - 6, R = 6 - r; /* trou du bloc (simulé) : centre 6 mm au-dessus de la pièce depuis chaque bord, Ø 12 */
      if (R > 0 && Math.hypot(s[0] - hx, s[1] - hy) < R && s[2] < bT && s[2] > bB && Math.abs(d[2]) < 1e-6 && (Math.abs(d[0]) < 1e-6) !== (Math.abs(d[1]) < 1e-6)) {
        if (Math.abs(d[1]) < 1e-6) { const w = Math.sqrt(Math.max(0, R * R - (s[1] - hy) ** 2)), c = hx + Math.sign(d[0]) * w; return (c - s[0]) * Math.sign(d[0]) <= Math.abs(d[0]) ? [c, s[1], s[2]] : null; }
        const w = Math.sqrt(Math.max(0, R * R - (s[0] - hx) ** 2)), c = hy + Math.sign(d[1]) * w; return (c - s[1]) * Math.sign(d[1]) <= Math.abs(d[1]) ? [s[0], c, s[2]] : null; } }
    if (d[2] < 0 && Math.abs(d[0]) < 1e-6 && Math.abs(d[1]) < 1e-6) { const onSt = s[0] > this.sx && s[0] < this.sx + this.sw && s[1] > this.sy && s[1] < this.sy + this.sh, surf = this.plate !== false && inBlk(s[0], s[1]) ? bT : (onSt && !this.zTab ? top + (this.plate === false ? this.warp(s[0] - this.sx, s[1] - this.sy) : 0) : this.table) + (this.plate === false ? 0 : this.PL); /* palpage d'une surface : pièce un peu voilée, sans plaque */ if (s[2] <= surf + 1e-6) return 'already'; return surf >= t[2] ? [s[0], s[1], surf] : null; }
    if (d[0] > 0 && Math.abs(d[1]) < 1e-6 && Math.abs(d[2]) < 1e-6) { const c = bx0 - r; if (s[1] > by0 && s[1] < by1 && s[2] < bT && s[2] > bB && s[0] < c && t[0] >= c) return [c, s[1], s[2]]; return null; }
    if (d[0] < 0 && Math.abs(d[1]) < 1e-6 && Math.abs(d[2]) < 1e-6) { const c = bx1 + r; if (s[1] > by0 && s[1] < by1 && s[2] < bT && s[2] > bB && s[0] > c && t[0] <= c) return [c, s[1], s[2]]; return null; }
    if (d[1] > 0 && Math.abs(d[0]) < 1e-6 && Math.abs(d[2]) < 1e-6) { const c = by0 - r; if (s[0] > bx0 && s[0] < bx1 && s[2] < bT && s[2] > bB && s[1] < c && t[1] >= c) return [s[0], c, s[2]]; return null; }
    if (d[1] < 0 && Math.abs(d[0]) < 1e-6 && Math.abs(d[2]) < 1e-6) { const c = by1 + r; if (s[0] > bx0 && s[0] < bx1 && s[2] < bT && s[2] > bB && s[1] > c && t[1] <= c) return [s[0], c, s[2]]; return null; }
    return null;
  }
  tick(dt) {
    this.cur = 0;
    while (this.pend && this.q.length < 15) { this.pend--; this.emit('ok'); }
    if (this.hold || !this.q.length) { if (!this.q.length && ['Run', 'Jog'].includes(this.state) && !this.hold) this.state = 'Idle'; return; }
    const m = this.q[0];
    if (m.m0) { this.q.shift(); this.hold = true; this.state = 'Hold'; return; }
    if (m.dw !== undefined) { m.dw -= dt * this.sc(); if (m.dw <= 0) this.q.shift(); return; }
    if (m.probe && !m.c) { const c = this.contact(m); if (c === 'already') { this.q.shift(); this.alarm(4); this.emit('ok'); return; } m.c = c || 'none'; if (c) m.to = c; }
    const v = m.rapid ? 2500 * this.ov[1] / 100 : m.jog || m.home ? m.f : m.f * this.ov[0] / 100, sc = m.jog ? 1 : m.home ? 4 : this.sc();
    const p = this.mpos, d = p.map((x, i) => (m.to[i] ?? x) - x), L = Math.hypot(...d); let vv = v; if (this.virt && L > 1e-9 && !m.home) { let lim = Infinity; d.forEach((x, i) => { const r = +this.set[110 + i]; if (r > 0 && Math.abs(x) > 1e-9) lim = Math.min(lim, r * L / Math.abs(x)); }); vv = m.rapid ? Math.min(lim * this.ov[1] / 100, lim) : Math.min(v, lim); } /* vitesses maxi $110-$113 (une rotation mêlée à X compte en degrés, comme GRBL) */ const st = vv / 60 * dt * sc; this.cur = vv;
    if (L <= st || L < 1e-9) { this.mpos = m.to.slice(); this.q.shift();
      if (m.probe) { if (m.c !== 'none') { this.prb = this.mpos.slice(); this.emit('[PRB:' + this.prb.map(x => x.toFixed(3)).join(',') + ':1]'); this.emit('ok'); this.touch = performance.now() + 400; } else if (m.probe === 3) { this.prb = this.mpos.slice(); this.emit('[PRB:' + this.prb.map(x => x.toFixed(3)).join(',') + ':0]'); this.emit('ok'); } else { this.alarm(5); this.emit('ok'); } this.pe = this.mpos.slice(); }
      if (m.home && m.last) { this.state = 'Idle'; this.emit('ok'); }
      if (!this.q.length && !this.hold && ['Run', 'Jog'].includes(this.state)) this.state = 'Idle';
    } else { const k = st / L; for (let i = 0; i < p.length; i++) p[i] += d[i] * k; }
  }
}

/* ---------------- protocole GRBL ---------------- */
function rt(ch) { if (K.T) K.T.write(ch); }
function pump() {
  while (K.out.length && K.T) { const it = K.out[0], n = it.line.length + 1; if (K.fly.length && K.flyLen + n > (K.rx || RX)) break; K.out.shift(); K.fly.push(it); K.flyLen += n; K.T.write(it.line + '\n'); if (!it.quiet) log('> ' + it.line, 's'); }
}
const LINE_BAD = /NaN|Infinity|undefined|null|[\r\n]/; // garde-fou : une valeur non numérique ou un saut de ligne dans une commande ne part jamais vers la machine
function enqueue(line, cb, quiet) { line = String(line); if (LINE_BAD.test(line)) { log('Commande refusée (valeur invalide) : ' + line.replace(/[\r\n]+/g, ' ⏎ '), 'e'); try { cb && cb('error:copo valeur invalide'); } catch { } return; } K.out.push({ line, cb, quiet }); pump(); }
function cmd(line, quiet) { return new Promise((res, rej) => { if (!K.T) return rej('off'); enqueue(line, e => e ? rej(e) : res(), quiet); }); }
function ack(err) { const it = K.fly.shift(); if (!it) return; K.flyLen -= it.line.length + 1; try { it.cb && it.cb(err); } catch { } pump(); progFeed(); }
function flush(reason, fly) { const L = fly ? [...K.fly, ...K.out] : K.out.slice(); if (fly) { K.fly = []; K.flyLen = 0; } K.out = []; for (const it of L) try { it.cb && it.cb(reason); } catch { } }
async function seq(lines) { const a = K.alarmN; for (const l of lines) { if (typeof l === 'function') await l(); else await cmd(l); if (K.alarmN !== a) throw 'alarm'; } }
function waitIdle(ms = 600000) { return new Promise((res, rej) => { const t0 = Date.now(); const ck = () => { if (!K.T) return rej('off'); if (K.st === 'Alarm') return rej('alarm'); if (K.st === 'Idle' && !K.fly.length && !K.out.length && K.lastSt > K.idleFrom) return res(); if (Date.now() - t0 > ms) return rej('timeout'); setTimeout(ck, 60); }; K.idleFrom = performance.now(); setTimeout(ck, 120); }); }

function onLine(l) {
  if (K.cap && !/^</.test(l)) { if (l === 'ok') { const c = K.cap; K.cap = null; ack(null); c.res(c.lines); return; } if (/^error:/.test(l)) { const c = K.cap; K.cap = null; ack(l); c.rej(l); return; } K.cap.lines.push(l); return; }
  if (l[0] === '<') return status(l);
  if (l === 'ok') { if (!U.hideOk) log('ok', 'm'); ack(null); return; }
  if (/^error:/.test(l)) { const n = +l.slice(6); log(l + (ERRS[n] ? ' (' + ERRS[n] + ')' : ''), 'e'); ack(l); return; }
  if (/^ALARM:/.test(l)) { const n = +l.slice(6); K.alarm = { n, t: ALARMS[n] || '' }; K.alarmN++; K.st = 'Alarm'; log(l + ' — ' + (ALARMS[n] || ''), 'a');
    flush('alarm', false); if (K.prog) progAbort('alarm');
    if ([1, 3, 6, 7, 8, 9].includes(n)) { if (K.homed || limOn()) { K.homed = false; K.lostPos = true; U.vol = 2; } else { K.originLost = true; K.ws = { x: false, y: false, z: false }; U.vol = 3; } }
    const N = K.alarmN; setTimeout(() => { if (K.alarmN === N && K.fly.length) flush('alarm', true); }, 1500);
    ui(); return; }
  if (/^\[PRB:/.test(l)) { const m = /PRB:([-\d.]+),([-\d.]+),([-\d.]+)(?:,[-\d.]+)*:(\d)/.exec(l); if (m) K.prb = { p: [+m[1], +m[2], +m[3]], ok: m[4] === '1' }; log(l); return; }
  if (/^\[GC:/.test(l)) { const m = /G5([4-9])/.exec(l); if (m) K.wcs = +m[1] - 3; log(l, 'm'); return; }
  { const m = /^\[G(5[4-9]|92):([-\d.]+),([-\d.]+),([-\d.]+)/.exec(l); if (m) { const v = [+m[2], +m[3], +m[4]]; if (m[1] === '92') K.g92v = v; else { (K.wa = K.wa || {})[+m[1] - 53] = v; if (m[1] === '54') K.g54 = v; } log(l, 'm'); return; } } /* 1.679 : toutes les origines lues par $# */
  if (/^\[OPT:/.test(l)) { const m = /^\[OPT:[^,]*,(\d+),(\d+)/.exec(l); if (m && +m[2] >= 64) K.rx = Math.min(+m[2], 4096) - 1; log(l + (K.rx && K.rx !== RX ? ' — tampon de réception : ' + (K.rx + 1) + ' octets' : ''), 'm'); return; }
  if (/^\[VER:/.test(l)) { K.ver = l.slice(5, -1); if (/fluidnc/i.test(l)) K.fluid = true; log(l); return; }
  { const m = /^\$(\d+)=(-?[\d.]+)/.exec(l); if (m) { K.set[+m[1]] = +m[2]; log(l, 'm'); return; } }
  if (/^Grbl|^GrblHAL/i.test(l)) { K.fluid = /fluidnc/i.test(l) || K.fluid; K.hal = /grblhal/i.test(l); K.ctrl = K.fluid ? 'FluidNC' : K.hal ? 'grblHAL' : 'GRBL'; K.welcome = true; log(l, 'a'); K.wcsFix = true; if (K.wcsKeep == null) K.wcsKeep = K.wcs; K.wcoPrev = K.wcoSeen ? K.wco.slice() : null; K.wcoSeen = false; flush('reset', true); if (K.prog) progAbort('reset'); ui(); return; }
  if (/safety door|door (has been |is )?open/i.test(l)) { log(l, 'a'); doorOpen(l.replace(/^\[msg:?|\]$/gi, '')); return; }
  if (/Reset to continue/i.test(l)) K.needReset = true; /* 1.625 : la carte attend une remise à zéro (0x18) */
  log(l, /^\[MSG/.test(l) ? 'a' : '');
}
function status(l) {
  const f = l.slice(1, -1).split('|'); K.sub = f[0]; const st = f[0].split(':')[0]; let wp = null;
  for (const x of f.slice(1)) { const i = x.indexOf(':'), k = x.slice(0, i), v = x.slice(i + 1).split(',').map(Number);
    if (k === 'MPos') K.mpos = v; else if (k === 'WPos') wp = v; else if (k === 'WCO') { K.wco = v; K.wcoSeen = true; } else if (k === 'FS') K.fs = v; else if (k === 'F') K.fs = [v[0], 0]; else if (k === 'Ov') K.ov = v; else if (k === 'SD') { K.sdPct = v[0]; K.sdName = x.slice(i + 1).split(',').slice(1).join(',') || K.sdName; } }
  if (!f.some(x => x.startsWith('SD:')) && K.sdJob && K.sdPct != null && /^(Idle|Alarm)/.test(f[0])) { const n = K.sdJob; K.sdJob = null; K.sdPct = null; say(f[0].startsWith('Idle') ? 'Programme de la carte SD terminé : ' + n + '.' : 'Programme de la carte SD interrompu (' + f[0] + ').'); setTimeout(() => ui(), 0); } /* 1.713 : usinage depuis la carte SD */
  K.pn = (f.find(x => x.startsWith('Pn:')) || '').slice(3); if (/P/.test(K.pn)) K.prbT = Date.now(); /* 1.675 : dernier contact vu (test fait avant d'appuyer sur Palper) */ K.acc = (f.find(x => x.startsWith('A:')) || '').slice(2); if (wp) K.mpos = wp.map((v, i) => v + K.wco[i]);
  for (let i = 0; i < 3; i++) if (Math.abs(K.mpos[i]) > 0.5) { K.sp[i] = Math.sign(K.mpos[i]); (K.spK = K.spK || [false, false, false])[i] = true; } // 1.706 : sens des coordonnées machine connu (vu à plus de 0,5 mm de 0)
  const prev = K.st; K.st = st; K.lastSt = performance.now(); K.qT0 = 0; if (K.mute) muteCheck();
  if (K.wcsFix && st === 'Idle' && !K.busy && !K.prog && !K.fly.length && !K.out.length) { K.wcsFix = false; wcsCheck(); } /* 1.676 : après une remise à zéro (arrêt, reconnexion), origine active renvoyée, comme gSender */
  if (st !== 'Alarm' && K.alarm && prev === 'Alarm') K.alarm = null;
  if (prev === 'Hold' && st !== 'Hold') { K.spOff = false; }
  if (st === 'Door' && prev !== 'Door' && !q('#cncDoor')) doorOpen(''); if (st === 'Run' && prev !== 'Run' && q('#cncDoor') && Date.now() - (K.doorT || 0) > 1500) doorClose(); /* reprise faite sur la machine : la fenêtre se ferme */
  if (K.prog && (st === 'Run' || st === 'Hold' || st === 'Idle')) trackPath();
  if (K.prog && K.prog.all && !K.prog.tc && !K.prog.err && !K.fly.length && !K.out.length && st === 'Idle' && Date.now() - K.prog.t0 > 1500) progDone();
  if (prev !== st) { ui(); if (K.prog && st === 'Hold' && !K.uHold && K.prog.m0q && K.prog.m0q.length) K.prog.m0 = K.prog.m0q[0]; if (K.prog && prev === 'Hold' && st !== 'Hold') { if (K.prog.m0 && K.prog.m0q) K.prog.m0q.shift(); K.prog.m0 = ''; } if (K.prog && st === 'Run') K.prog.m0 = ''; if (st !== 'Hold') K.uHold = false; if (K.prog && st === 'Idle') progFeed(); } else live();
  if (curTab === 'usiner' && typeof rvReq === 'function') rvReq();
}
const spinOn = () => (U.spinT && Date.now() - U.spinT < 700) ? !!U.spin : (/[SC]/.test(K.acc) || K.fs[1] > 0);
const coolOn = () => (U.coolT && Date.now() - U.coolT < 700) ? !!U.cool : /[FM]/.test(K.acc);
const wpos = () => K.mpos.map((v, i) => v - K.wco[i]);
const allSet = () => K.ws.x && K.ws.y && K.ws.z;
const limOn = () => K.noLim === null ? (K.set[22] !== undefined ? !!K.set[22] : K.fluid ? true : !!K.homed) : !K.noLim;
const conn = () => !!K.T && K.st !== 'Conn';
const moving = () => ['Run', 'Jog', 'Home'].includes(K.st) || !!K.busy;
function stockO() { const st = S.stock, RT = st.rotary || {}; const [ox, oy] = originOf(st); const oz = RT.on ? (RT.z0 === 'axis' ? st.t / 2 : 0) : st.originZ === 'bottom' ? +st.t : 0; return { ox, oy, oz, rot: !!RT.on }; }
/* 1.582 : la plaque (ou la cale) du zéro Z se pose sur la surface de l'origine Z du projet : dessus du brut, ou table. Avant, COPO la croyait toujours sur la pièce et ajoutait l'épaisseur du brut (zéro 30 mm trop bas avec la plaque sur la table). Le bloc XYZ, lui, se pose toujours sur le coin de la pièce. Plateau rotatif : sur la pièce. */
const zTab = () => { const st = S.stock, RT = st.rotary || {}; return !RT.on && st.originZ === 'bottom'; };
const zSurfO = () => zTab() ? 0 : stockO().oz;
const zWhere = () => zTab() ? 'la table' : 'la pièce';
function toInt(w) { const o = stockO(); return [w[0] + o.ox, w[1] + o.oy, w[2] - o.oz]; }
const toV = toInt;
function view3d() { if (typeof RV !== 'undefined') RV.lsig = ''; if (typeof rvSync === 'function') rvSync(); if (typeof rvReq === 'function') rvReq(); } // la vue 3D de COPO ne se redessine pas seule quand la face change // point du G-code → vue 3D (dans l'onglet Usiner, la vue montre la face usinée telle qu'elle est sur la machine : voir cncFace)
window.cncFace = () => curTab === 'usiner' && pane ? (EXT ? 3 : U.face === 2 ? 2 : 1) : 0; // 3 : fichier G-code ouvert, aucun parcours du projet // lu par la vue 3D de COPO : face 2 dessinée retournée, sur le dessus, seule

function trackPath() { // retrouve où en est l'outil sur le trajet du programme (pas de raccourcis entre deux relevés)
  const pts = K.pts, P = K.prog; if (!pts || !pts.length || !P) return; const w = wpos(); let k0 = Math.max(0, K.doneK), best = -1, bd = 1e9;
  const lim = Math.min(pts.length - 1, k0 + 3000), maxLi = P.i;
  for (let k = k0; k <= lim; k++) { const b = pts[k]; if (b.li > maxLi) break; const a = k ? pts[k - 1].p : b.p, q = b.p, d = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]; let u = L2 ? ((w[0] - a[0]) * d[0] + (w[1] - a[1]) * d[1] + (w[2] - a[2]) * d[2]) / L2 : 0; u = Math.max(0, Math.min(1, u)); const e = Math.hypot(a[0] + d[0] * u - w[0], a[1] + d[1] * u - w[1], a[2] + d[2] * u - w[2]); if (e < bd - 1e-6) { bd = e; best = k - 1; } if (bd < 0.02 && k > best + 40) break; }
  if (best >= K.doneK && bd < 2) K.doneK = best;
}

async function goTo(t, mach) { // Z d'abord si la fraise monte, en dernier si elle descend
  if (!canJog()) return; const cur = mach ? K.mpos : wpos(), pre = mach ? 'G53 G0 ' : 'G0 ', xy = ['x', 'y'].filter(a => t[a] !== undefined).map(a => a.toUpperCase() + n3(t[a])).join(' '), L = mach ? [] : ['G90'];
  const zl = t.z !== undefined ? pre + 'Z' + n3(t.z) : '', up = t.z !== undefined && t.z >= cur[2];
  if (zl && up) L.push(zl); if (xy) L.push(pre + xy); if (zl && !up) L.push(zl);
  K.busy = 'goto'; ui(); try { await seq(L); await waitIdle(); } catch (e) { if (e !== 'alarm') say('Déplacement refusé (' + e + ').'); } K.busy = ''; ui();
}

/* ---------------- connexion ---------------- */
let pollT = 0;
async function connect(kind, port) {
  if (K.T) return;
  U.conOpen = false; K.st = 'Conn'; K.name = ''; K.rx = 0; ui();
  try {
    if (kind === 'serial') { if (!('serial' in navigator)) { say('Ce navigateur ne sait pas parler au port USB. Utilisez Chrome, Edge, Opera, Vivaldi ou Firefox 151+ sur ordinateur (pas Safari).'); K.st = 'Off'; ui(); return; }
      const p = port || await navigator.serial.requestPort(); K.T = await serialOpen(p); K.kind = 'serial'; K.name = portName(p) + ' · ' + CF.baud + ' bauds'; }
    else if (kind === 'ws') { const h = String(port || CF.wsHost || '').trim(); if (!h) { say('Entrez l’adresse IP de la carte FluidNC (par exemple 192.168.1.50) ou son nom (fluidnc.local).'); K.st = 'Off'; ui(); return; }
      CF.wsHost = h; cfSave(); K.T = await wsOpen(h); K.kind = 'ws'; K.name = 'Wi-Fi · ' + K.T.url.replace(/^ws:\/\//, '').replace(/\/$/, ''); }
    else if (/^virt:/.test(kind)) { const vm = (CF.virt || []).find(v => 'virt:' + v.id === kind); if (!vm) { K.st = 'Off'; ui(); return; } const sim = new SimGrbl({ set: vm.set }); K.sim = sim; K.T = sim.T; K.kind = 'sim'; K.name = vm.name + ' (virtuelle)'; }
    else { const sim = new SimGrbl({ fluid: kind === 'simf', limits: kind !== 'simn' }); K.sim = sim; K.T = sim.T; K.kind = 'sim'; K.name = kind === 'simf' ? 'Machine simulée (FluidNC)' : kind === 'simn' ? 'Machine simulée sans fins de course' : 'Machine simulée (GRBL 1.1)'; }
  } catch (e) { K.T = null; K.st = 'Off'; ui(); if (kind === 'ws') { say('Pas de liaison Wi-Fi avec ' + (CF.wsHost || 'la carte') + ' (' + ((e && e.message) || e) + '). Vérifiez l’adresse (celle affichée par FluidNC au démarrage, ou fluidnc.local), que l’ordinateur est sur le même réseau, et acceptez la question du navigateur sur les appareils du réseau local. Chrome ou Edge récents.'); return; } if (e && e.name === 'NotFoundError') { say('Aucun port choisi. Si la machine n’apparaissait pas dans la liste, installez le pilote USB de sa carte.'); } else { say('Connexion impossible : ' + (e.message || e)); driversOpen(); } return; }
  Object.assign(K, { sp: [-1, -1, -1], spK: [false, false, false], pieceFixed: false, st: 'Conn', set: {}, g54: null, homed: false, homeSkip: false, noLim: null, lostPos: false, originLost: false, ws: { x: false, y: false, z: false }, alarm: null, out: [], fly: [], flyLen: 0, prog: null, trail: [], finished: false, air: false, welcome: false, fluid: false, hal: false, ctrl: '', ver: '' });
  K.T.onLine = onLine; K.T.onClose = () => { log('— Liaison coupée —', 'e'); hardOff(); say('La liaison avec la machine est coupée.'); };
  log('— Connexion : ' + K.name + ' —', 'm');
  for (let i = 0; i < 32 && !K.welcome; i++) await sleep(100);
  if (!K.welcome) { K.T.write('\n'); await sleep(300); }
  clearInterval(pollT); K.qT0 = 0; K.mute = 0; pollT = setInterval(() => { if (!K.T) return; if (!K.qT0) K.qT0 = performance.now(); K.T.write('?'); muteCheck(); }, 200); K.T.write('?');
  try { await cmd('$I'); } catch { }
  try { await cmd('$$'); } catch { }
  try { await cmd('$#'); } catch { }
  try { await cmd('$G'); } catch { }
  if (K.fluid) { try { const L = await capture('$Config/Dump'); let inP = false, pin = ''; for (const l of L) { if (/^probe:\s*$/.test(l)) { inP = true; continue; } if (inP && /^\S/.test(l)) inP = false; const m = inP && /^\s+pin:\s*(\S+)/.exec(l); if (m) pin = m[1]; }
    K.fProbe = !!pin && !/no_pin/i.test(pin); log('config.yaml : capteur ' + (K.fProbe ? 'déclaré (' + pin + ')' : 'non déclaré'), 'm');
    if (K.fProbe && !CF.probe) { CF.probe = true; cfSave(); U.pmode = 'probe'; const c2 = q('#cfgCncProbe'); if (c2) c2.checked = true; setTimeout(() => say('FluidNC : capteur déclaré dans config.yaml (' + pin + '), capteur activé.'), 800); } } catch { } }
  if (!K.ctrl) K.ctrl = K.fluid ? 'FluidNC' : 'GRBL';
  await sleep(250); if (K.st === 'Conn') K.st = 'Idle';
  if (!CF.guide) { K.ws = { x: true, y: true, z: true }; if (K.st === 'Alarm' && !K.alarm) { try { await cmd('$X'); await cmd('G90'); } catch { } K.homeSkip = true; log('Déverrouillée sans prise d’origine (vérifications désactivées) : la position actuelle est conservée.', 'm'); } }
  U.vol = 2; ui(); say('Machine connectée : ' + K.ctrl + (K.kind === 'ws' ? ' (Wi-Fi). Pendant un usinage, une coupure du réseau arrête l’envoi des lignes : gardez la machine près de la borne.' : ''));
}
/* 1.686 : la machine ne répond plus (aucun état reçu depuis 3 s) : carte ou liaison USB figée, souvent des parasites de la broche (issue 102).
   Les commandes de COPO, l'arrêt compris, ne lui parviennent plus : on le dit en grand, au lieu d'attendre sans rien dire. */
function muteCheck() { const dt = K.qT0 ? performance.now() - K.qT0 : 0, m = dt > 3000 && K.st !== 'Conn' ? Math.round(dt / 1000) : 0;
  if (!!m !== !!K.mute) { K.mute = m; if (m) { log('— La machine ne répond plus' + (K.prog ? ' pendant l’usinage' : '') + ' —', 'e'); say('La machine ne répond plus : arrêtez-la avec son bouton d’arrêt.'); } else log('— La machine répond de nouveau —', 'm'); ovRender(); ui(); }
  else if (m && m !== K.mute) { K.mute = m; const e = q('#cncMuteT'); if (e) e.textContent = m; } }
async function linkCut() { const T = K.T; log('— Liaison coupée par l’utilisateur (machine muette) —', 'e'); hardOff(); K.mute = 0; try { T && (T.onLine = null, T.onClose = null); await (T && T.close()); } catch { } ovRender(); }
function hardOff() { clearInterval(pollT); K.mute = 0; K.spOff = false; K.spWait = false; doorClose(); flush('off', true); if (K.prog) progAbort('off'); K.T = null; K.sim = null; K.st = 'Off'; K.alarm = null; U.vol = 1; ui(); }
async function disconnect() { if (K.prog) { say('Arrêtez l’usinage avant de déconnecter.'); return; } const T = K.T; K.T = null; clearInterval(pollT); try { T && T.onLine && (T.onLine = null); await (T && T.close()); } catch { } log('— Déconnectée —', 'm'); hardOff(); }

/* ---------------- origine machine ---------------- */
async function home(ax) {
  if (!conn() || moving() || K.prog) return; K.busy = 'home'; ui();
  try { await cmd(ax ? '$H' + ax.toUpperCase() : '$H'); K.homedAx = ax ? (K.homedAx || '') + ax : 'xyz'; if (AX.every(a => K.homedAx.includes(a))) { K.homed = true; K.lostPos = false; K.alarm = null; say('Origine machine faite.'); K.wcsFix = true; /* 1.679 : origine pièce vérifiée après la prise d'origine */ if (K.pieceFixed) U.vol = allSet() ? 4 : 3; } }
  catch (e) { say('Prise d’origine interrompue (' + e + ').'); }
  K.busy = ''; ui();
}
/* 1.625 : fin de course touché (ALARM 1 ou 2, « Reset to continue ») : la carte ne répond plus qu'à la remise à zéro (0x18) ; $X seul restait sans réponse.
   Remise à zéro d'abord (sans réponse à $X en 3 s aussi), puis $X. */
function cmdT(line, ms) { return Promise.race([cmd(line), new Promise((_, rej) => setTimeout(() => rej('timeout'), ms))]); }
async function softReset() { flush('reset', true); K.welcome = false; log('> remise à zéro (0x18)', 'e'); rt('\x18'); const t0 = Date.now(); while (!K.welcome && Date.now() - t0 < 4000) await sleep(50); K.needReset = false; await sleep(200); }
async function unlock() { if (!conn()) return;
  if (K.needReset || (K.alarm && [1, 2, 10].includes(K.alarm.n))) await softReset();
  try { await cmdT('$X', 3000); } catch (e) { if (e === 'timeout') { await softReset(); try { await cmdT('$X', 3000); } catch { } } }
  try { await cmdT('G90', 3000); } catch { }
  if (limOn() && !K.homed) K.homeSkip = true; K.alarm = null; K.wcsFix = true; /* 1.679 : origine pièce vérifiée après le déverrouillage */ ui(); if (/[XYZ]/.test(K.pn || '')) say('Fin de course encore appuyé : éloignez la machine de la butée avec les flèches, dans l’autre sens.'); }

/* ---------------- origine pièce ---------------- */
/* 1.676 : après une remise à zéro, la carte revient sur G54 et certaines (GRBL modifiés) n'envoient plus le décalage d'origine (WCO) : coordonnées pièce affichées 0, 0, 0.
   COPO renvoie l'origine active (G54…G59, aucun mouvement) : la carte la reprend et renvoie son décalage. Si ce décalage n'est plus celui d'avant l'arrêt, avertissement. */
async function wcsCheck() { if (!conn() || K.prog || K.busy) return; const n = +(K.wcsKeep || K.wcs) || 1; K.wcsKeep = null; K.wcs = n; const g = 'G5' + (3 + n), prev = K.wcoPrev; K.wcoPrev = null;
  /* 1.679 : après un incident (remise à zéro, alarme, prise d'origine), certaines cartes (GRBL modifiés : TTC, Lunyee…) gardent un décalage d'origine faux : coordonnées à 0 et G0 X0 Y0 ne bouge plus.
     COPO lit les origines enregistrées ($#), compare avec le décalage appliqué (WCO) et, s'ils diffèrent, recharge l'origine en passant par une autre (G55 puis G54) : seule façon qui marche sur ces cartes. Aucun mouvement. */
  const wco = async () => { K.wcoSeen = false; const t0 = Date.now(); while (!K.wcoSeen && Date.now() - t0 < 3000) { rt('?'); await sleep(150); } return K.wcoSeen; };
  const ok = () => { const w = K.wa && K.wa[n]; if (!w) return null; const g9 = K.g92v || [0, 0, 0]; return w.every((v, i) => Math.abs(v + g9[i] - K.wco[i]) < 0.01); };
  try { K.wa = {}; await cmd('$#', true); } catch { return; } await sleep(80);
  const seen = await wco(); let good = seen ? ok() : null;
  if (good === false || (good === null && !seen)) { const o = n === 1 ? 2 : 1; try { await cmd('G5' + (3 + o), true); await cmd(g, true); } catch { return; } log('> G5' + (3 + o) + ' puis ' + g + ' : origine ' + g + ' rechargée (' + (good === false ? 'la carte appliquait un autre décalage' : 'décalage non reçu') + ')', 'a'); if (await wco()) good = ok(); }
  else { try { await cmd(g, true); } catch { } }
  if (good === false) { say('Attention : la machine n’applique toujours pas l’origine ' + g + ' enregistrée. Vérifiez le zéro pièce avant de lancer un usinage.'); ui(); return; }
  if (prev && K.wcoSeen && prev.some((v, i) => Math.abs(v - K.wco[i]) > 0.05)) { K.wcoWas = prev; say('Attention : l’origine pièce ' + g + ' de la machine a changé pendant l’arrêt (avant X ' + f2(prev[0]) + ' Y ' + f2(prev[1]) + ' Z ' + f2(prev[2]) + ', maintenant X ' + f2(K.wco[0]) + ' Y ' + f2(K.wco[1]) + ' Z ' + f2(K.wco[2]) + ', en coordonnées machine). Vérifiez le zéro pièce avant de reprendre.'); }
  ui(); }
async function setZero(a, v) { if (!conn() || moving()) return; v = +v || 0; try { await cmd('G10 L20 P' + K.wcs + ' ' + a.toUpperCase() + n3(v)); K.ws[a] = true; K.originLost = false; if (a === 'z' && K.prog && K.prog.tc && K.prog.tc.ready) K.prog.tc.probed = true; } catch (e) { say('Refusé par la machine : ' + e); } ui(); }
async function zeroAll() { if (!conn() || moving()) return; try { await cmd('G10 L20 P' + K.wcs + ' X0 Y0'); K.ws.x = true; K.ws.y = true; K.originLost = false; } catch (e) { say('Refusé : ' + e); } ui(); }
/* 1.706 : origine pièce enregistrée dans la carte (origine active G54…G59, gardée machine éteinte). Valable après la prise d'origine machine (ou sans fins de course). */
const savedWcs = () => { const v = (K.wa && K.wa[K.wcs]) || (K.wcs === 1 ? K.g54 : null); return v && v.some(x => Math.abs(x) > 0.001) ? v : null; };
const savedOk = () => !!savedWcs() && !allSet() && !K.originLost && (K.homed || !limOn());
function keepXY() { K.ws.x = K.ws.y = true; K.ws.z = false; K.originLost = false; ui(); say('Origine X Y enregistrée dans la machine reprise. Refaites le zéro Z (nouvelle fraise ou nouvelle surface).'); }
function keepG54() { K.ws = { x: true, y: true, z: true }; K.originLost = false; ui(); say('Origine pièce enregistrée dans la machine reprise. Vérifiez-la.'); }
/* 1.585 : hauteur sûre = Z de sécurité au-dessus du dessus du brut, quelle que soit l'origine Z (avant : Z5, dans le brut avec l'origine sur la table) */
const safeW = () => (+S.machine.safeZ || 5) + stockO().oz;
async function gotoOrigin() { if (!conn() || moving() || !allSet()) return; const z = Math.max(wpos()[2], safeW()); K.busy = 'goto'; ui(); try { await seq(['G90', 'G0 Z' + n3(z), 'G0 X0 Y0']); await waitIdle(); } catch { } K.busy = ''; ui(); }
const toolR = () => { const d = +U.dia || curToolDia(); return d / 2; };
function curTool() { if (EXT) { const I = progInfo(), d = I.tdia[K.tool]; return d ? { dia: d, type: 'flat' } : null; } return toolByNum(K.tool) || (progInfo().tools[0] && toolByNum(progInfo().tools[0])) || (S.tools || [])[0] || null; }
function curToolDia() { const t = curTool(); return t ? (+t.dia || 6) : 6; }
function toolRad(t, h) { // rayon (mm) de la partie coupante à la hauteur h au-dessus de la pointe : fraise droite, hémisphérique, en V, foret
  const R = (t ? +t.dia || 6 : 6) / 2, ty = t ? t.type : 'flat';
  if (ty === 'ball' || ty === 'engball') { const r0 = ty === 'engball' ? Math.min(+t.tipR || R, R) : R; return h >= r0 ? Math.min(R, r0 + (ty === 'engball' ? (h - r0) * Math.tan((+t.angle || 30) * Math.PI / 360) : 0)) : Math.sqrt(Math.max(0, r0 * r0 - (r0 - h) * (r0 - h))); }
  if (ty === 'round') { const Rq = Math.min(R, +t.tipR || 0); return h >= Rq ? R : R - Math.sqrt(Math.max(0, Rq * Rq - h * h)); }
  if (ty === 'form' && Array.isArray(t.prof) && t.prof.length > 1) { let m = 0; for (const [r, z] of t.prof) if (z <= h + 1e-9) m = Math.max(m, r); return Math.min(R, m); }
  if (ty === 'v' || ty === 'engrave' || ty === 'taper' || ty === 'drill') { const a = (+t.angle || (ty === 'drill' ? 118 : 90)) * Math.PI / 360, f = ty === 'engrave' ? (+t.flat || 0) / 2 : ty === 'taper' ? +t.tipR || 0 : 0; return Math.min(R, f + h * Math.tan(a)); }
  return R; }
const toolByNum = n => { const L = (S.tools || []).filter(t => (t.num || 1) === n); if (L.length < 2) return L[0]; const tps = S.tps || [], use = id => tps.some(p => p.toolId === id && p.visible !== false) ? 2 : tps.some(p => p.toolId === id) ? 1 : 0; return L.slice().sort((a, b) => use(b.id) - use(a.id))[0]; }; // deux outils de la bibliothèque avec le même numéro : celui des parcours
const xyDropAuto = () => Math.max(2, Math.min(8, (+CF.blockZ || 0) - 3));
const xyDrop = () => +CF.xyzDepth > 0 ? +CF.xyzDepth : xyDropAuto(); // XYZ : profondeur sous le dessus du bloc (dessus connu par le palpage Z)
const xyRel = () => +CF.xyDrop > 0 ? +CF.xyDrop : 10; // 1.587 : XY : descente depuis la hauteur de départ (pas de contact sur le dessus du bloc, souvent percé dans l'angle)
function xyRc(sd) { const r = toolR(); if (U.dia) return r; const t = curTool(); return t ? Math.min(r, toolRad(t, sd)) : r; }
/* 1.605 : champs du palpage selon le mode (avant : « Plaque » partout, lu comme la paroi XY en mode XY, puis pris pour le Z) ; valeurs rappelées sur le bouton ; vérification avant de lancer (comme gSender) */
const fmm = v => String(+(+v || 0).toFixed(2)).replace('.', ',');
function prbFields(a) { const inp = (k, lbl, tip) => '<label class="cnc-s cnc-il" title="' + tip + '">' + lbl + ' <input type="number" step="0.1" value="' + CF[k] + '" data-cf="' + k + '" style="width:62px"> mm</label>';
  if (a === 'Z') return inp('plate', 'Épaisseur plaque (Z)', 'Épaisseur de la plaque Z posée sur la pièce, mesurée au pied à coulisse');
  if (a === 'XYZ') return inp('blockZ', 'Hauteur du bloc (Z)', 'Du dessous au dessus du bloc posé sur la pièce : donne le zéro Z') + inp('blockOff', 'Paroi du bloc (XY)', 'Distance entre la face que touche la fraise et le bord de la pièce : donne X0 et Y0');
  if (a === 'XY' || a === 'X' || a === 'Y') return inp('blockOff', 'Paroi du bloc (XY)', 'Distance entre la face que touche la fraise et le bord de la pièce : donne X0 et Y0. Le zéro Z n’est pas touché.');
  return ''; }
/* 1.743 : libellé traduit en entier (avant, seul « Palper Z » l'était : les nombres empêchaient la traduction) */
function prbBtn(a) { return a === 'Z' ? trf('Palper Z (plaque {p} mm)', { p: fmm(CF.plate) }) : a === 'XYZ' ? trf('Palper XYZ (bloc {z} mm, paroi {w} mm)', { z: fmm(CF.blockZ), w: fmm(CF.blockOff) }) : a === 'H' ? tr('Palper dans le trou') : trf('Palper {a} (paroi {w} mm)', { a, w: fmm(CF.blockOff) }); }
function prbConfirm() { if (!U.prbAsk) return ''; const a = U.prbAsk, on = /P/.test(K.pn) || U.prbSeen;
  return '<div class="cnc-box cnc-s" style="margin-top:8px"><b>Avant de palper ' + (a === 'H' ? 'dans le trou' : a) + '</b><br>1. Fraise ' + (a === 'Z' ? 'au-dessus de la plaque, à quelques mm' : a === 'H' ? 'au-dessus du trou du bloc' : 'au-dessus du bloc, près du coin, comme sur l’image') + '.<br>2. Pince branchée sur la fraise : touchez la plaque avec la fraise ou la pince, le voyant doit passer à <b>fermé</b> — ' + (on ? '<b style="color:var(--ok,#2e9d5b)">contact vu ✓</b>' : '<span class="cnc-m">pas encore vu</span>') + (K.kind === 'sim' ? ' <button class="cnc-btn lnk" data-c="simTouch">simuler</button>' : '') + '<br>3. Valeurs : ' + (a === 'Z' ? 'plaque <b>' + fmm(CF.plate) + '</b> mm' : a === 'XYZ' ? 'bloc <b>' + fmm(CF.blockZ) + '</b> mm, paroi <b>' + fmm(CF.blockOff) + '</b> mm' : a === 'H' ? 'centre du trou <b>' + fmm(CF.holeX) + '</b> ; <b>' + fmm(CF.holeY) + '</b> mm' : 'paroi <b>' + fmm(CF.blockOff) + '</b> mm') + ', fraise Ø <b>' + fmm(a === 'Z' ? curToolDia() : (U.dia || curToolDia())) + '</b> mm.' +
    '<label class="cnc-chk" style="margin-top:6px"><input type="checkbox" data-c="prbNoAsk"><span>Ne plus demander ce test (je vérifie le voyant moi-même ; réglage dans Paramètres machine › Capteur)</span></label>' + '<div class="cnc-row" style="justify-content:flex-end;gap:8px;margin-top:6px"><button class="cnc-btn sm" data-c="prbNo">Annuler</button><button class="cnc-btn sm pri" data-c="prbGo" ' + (on ? '' : 'disabled title="Faites d’abord le test de contact"') + '>Lancer le palpage</button></div></div>'; }
async function probe() {
  if (!conn()) return; if (!(K.st === 'Idle' || K.st === 'Hold' && K.prog && K.prog.tc)) { say('La machine doit être à l’arrêt pour palper.'); return; }
  const a = U.paxis, o = stockO(), r = toolR(), PL = +CF.plate, OFF = +CF.blockOff, F = +CF.probeF, D = +CF.probeDist, RET = +CF.retract, c = 10, sd = xyDrop(), rc = xyRc(sd); /* 1.583 : descente réglable sous le dessus du bloc, rayon de contact réel (fraise hémisphérique, en V : contact sur l'arrondi ou la pointe) */
  const Zp = (blk) => ['G91', 'G38.2 Z-' + n3(D) + ' F' + n3(F * 2), ckP, 'G0 Z2', 'G38.2 Z-5 F' + n3(F / 2), ckP, 'G90', 'G10 L20 P' + K.wcs + ' Z' + n3((blk ? +CF.blockZ : PL) + (blk ? o.oz : zSurfO())), () => { K.ws.z = true; }, 'G91', 'G0 Z' + n3(RET), 'G90'];
  /* 1.742 : bloc posé à l'un des 4 coins de la pièce (choix dans le panneau, comme gSender) : sx, sy = sens du palpage, bords en coordonnées pièce */
  const cn = CF.prbCorner || 'bl', sx = cn[1] === 'r' ? -1 : 1, sy = cn[0] === 't' ? -1 : 1, eX = sx > 0 ? -o.ox : +S.stock.w - o.ox, eY = sy > 0 ? -o.oy : +S.stock.h - o.oy;
  const Xp = () => ['G91', 'G38.2 X' + n3(sx * (c + r + 12)) + ' F' + n3(F), ckP, 'G90', 'G10 L20 P' + K.wcs + ' X' + n3(eX - sx * ((a === 'XYZ' ? rc : r) + OFF)), () => { K.ws.x = true; }, 'G91', 'G0 X' + n3(-sx * 2), 'G90'];
  const Yp = () => ['G91', 'G38.2 Y' + n3(sy * (c + r + 12)) + ' F' + n3(F), ckP, 'G90', 'G10 L20 P' + K.wcs + ' Y' + n3(eY - sy * ((a === 'XYZ' ? rc : r) + OFF)), () => { K.ws.y = true; }, 'G91', 'G0 Y' + n3(-sy * 2), 'G90'];
  const dz = a === 'XY' ? xyRel() : RET + sd;
  const toSideX = ['G91', 'G0 X' + n3(-sx * (c + r + 3)), 'G0 Z-' + n3(dz), 'G90'], backX = ['G91', 'G0 Z' + n3(dz), 'G0 X' + n3(sx * (c + r + 5)), 'G90'];
  const toSideY = ['G91', 'G0 Y' + n3(-sy * (c + r + 3)), 'G0 Z-' + n3(dz), 'G90'], backY = ['G91', 'G0 Z' + n3(dz), 'G0 Y' + n3(sy * (c + r + 5)), 'G90'];
  const blkXY = a === 'XYZ' || a === 'XY', Zr = ['G91', 'G38.2 Z-' + n3(D) + ' F' + n3(F * 2), ckP, 'G0 Z2', 'G38.2 Z-5 F' + n3(F / 2), ckP, 'G0 Z' + n3(RET), 'G90']; // XY : touche le dessus du bloc pour le repérer, sans toucher au zéro Z
  let L;
  if (a === 'Z') L = Zp();
  else if (a === 'XYZ') L = [...Zp(true), ...toSideX, ...Xp(), ...backX, ...toSideY, ...Yp(), ...backY];
  else if (a === 'XY') L = [...toSideX, ...Xp(), ...backX, ...toSideY, ...Yp(), ...backY]; /* 1.587 : sans contact sur le dessus : on part juste au-dessus du bloc, descente de « Descente X/Y » */
  else if (a === 'H') { const hd = +CF.holeD || 20, H = {}, cap = (k, i) => async () => { await sleep(30); if (!K.prb || !K.prb.ok) throw 'alarm'; H[k] = K.prb.p[i]; K.prb = null; };
    /* 1.587 : palpage dans le trou du bloc : deux côtés opposés en X puis en Y, centre = milieu (l'erreur de rayon et de dents s'annule), puis zéro X Y d'après la position du trou par rapport aux bords de la pièce */
    L = ['G91', 'G38.2 X-' + n3(hd) + ' F' + n3(F), cap('x1', 0), 'G0 X0.5', 'G38.2 X' + n3(hd) + ' F' + n3(F), cap('x2', 0), 'G90', async () => { await cmd('G53 G0 X' + n3((H.x1 + H.x2) / 2)); },
      'G91', 'G38.2 Y-' + n3(hd) + ' F' + n3(F), cap('y1', 1), 'G0 Y0.5', 'G38.2 Y' + n3(hd) + ' F' + n3(F), cap('y2', 1), 'G90', async () => { await cmd('G53 G0 Y' + n3((H.y1 + H.y2) / 2)); },
      async () => { await waitIdle(); await cmd('G10 L20 P' + K.wcs + ' X' + n3(eX + sx * +CF.holeX) + ' Y' + n3(eY + sy * +CF.holeY)); K.ws.x = K.ws.y = true; U.holeM = (H.x2 - H.x1) + 2 * r; },
      'G91', 'G0 Z' + n3(Math.max(RET, 10)), 'G90']; } /* 1.583 : XY indépendant du Z (avant : zéro Z obligatoire et montée à plaque + brut + dégagement) */
  else if (a === 'X') L = Xp(); else L = Yp();
  if (K.sim) K.sim.zTab = a === 'Z' && zTab(); K.busy = 'probe'; K.prb = null; ui();
  try { await seq(L); await waitIdle(); if (a !== 'Z' && a !== 'X' && a !== 'Y' && a !== 'H' && K.st === 'Idle') { await seq(['G90', 'G0 X0 Y0']); await waitIdle(); } if (K.prog && K.prog.tc) K.prog.tc.probed = true; say(a === 'H' ? 'Palpage dans le trou terminé : X0 Y0 réglés (trou mesuré ≈ Ø ' + (U.holeM || 0).toFixed(2).replace('.', ',') + ' mm avec la fraise).' : 'Palpage ' + a + ' terminé.'); }
  catch (e) { try { await cmd('G90', true); } catch { } say(e === 'alarm' ? 'Palpage arrêté : ' + ((K.alarm && K.alarm.t) || 'alarme') + ' Déverrouillez puis recommencez.' : 'Palpage interrompu (' + e + ').'); }
  K.prbDone = Date.now(); K.busy = ''; ui(); tcRender();
}
async function ckP() { await sleep(30); if (!K.prb || !K.prb.ok) throw 'alarm'; K.prb = null; }

/* ---------------- déplacements ---------------- */
const canJog = () => conn() && (K.st === 'Idle' || K.st === 'Jog' || (K.prog && K.prog.tc && K.st !== 'Run')) && !K.busy;
async function jogStep(v) {
  if (!canJog()) { if (K.st === 'Alarm') say('Machine en alarme : déverrouillez ou faites la prise d’origine.'); return; }
  const s = +CF.step, w = AX.map((a, i) => v[i] ? a.toUpperCase() + n3(v[i] * s) : '').filter(Boolean).join(' ');
  try { await cmd('$J=G91 G21 ' + w + ' F' + Math.round(CF.jogF)); } catch (e) { if (/error:15/.test(e)) say('Déplacement refusé : il sortirait de la zone de travail.'); }
}
let jogging = null;
function jogStart(v) {
  if (!canJog() || jogging) return; const tr0 = [K.set[130], K.set[131], K.set[132]], d = [];
  /* 1.706 : la course restante n'est calculée que si le sens des coordonnées machine est connu. Juste après la prise d'origine, beaucoup de cartes affichent 0,000 :
     le sens supposé (négatif) était faux sur les machines en coordonnées positives (Genmitsu GRBL ARM32) : déplacement de 0 mm ou refusé (error:15), les flèches ne répondaient qu'après quelques clics.
     Et si la carte refuse (limites logicielles), on réessaie plus court. */
  const Ls = AX.map((a, i) => { if (!v[i]) return 0; if (K.homed && tr0[i] && K.spK && K.spK[i]) { const neg = K.sp[i] < 0; const p = K.mpos[i], hi = neg ? 0 : tr0[i], lo = neg ? -tr0[i] : 0; return Math.max(0, (v[i] > 0 ? hi - p : p - lo) - 0.5); }
    if (K.homed && Math.abs(K.mpos[i]) <= 0.5 && K.set[23] != null) { const homeNeg = (+K.set[23] >> i) & 1; if ((v[i] < 0) === !!homeNeg) return 0; } /* juste après la prise d'origine, sens inconnu : pas vers la butée d'origine ($23) */
    return Math.min(100, tr0[i] || 100); });
  if (!AX.some((a, i) => v[i] && Ls[i] > 0.01)) return; jogging = v;
  const go = k => { if (jogging !== v) return; const d = AX.map((a, i) => v[i] && Ls[i] > 0.01 ? a.toUpperCase() + n3(v[i] * Ls[i] / k) : '').filter(Boolean); cmd('$J=G91 G21 ' + d.join(' ') + ' F' + Math.round(CF.jogF)).catch(e => { if (/error:15/.test(e) && k < 64 && jogging === v) go(k * 4); }); };
  go(1);
}
function jogStop() { if (!jogging) return; jogging = null; rt('\x85'); }
/* 1.707 (issue 123) : axe rotatif A (ou B) dans l'onglet Usiner, seulement pour un projet rotatif avec une machine déclarée à 4ᵉ axe */
const aVis = () => !!(S.stock && S.stock.rotary && S.stock.rotary.on && S.machine && S.machine.rotary);
const aL = () => (S.machine && S.machine.rotL === 'B') ? 'B' : 'A';
const aPos = () => K.mpos.length > 3 ? K.mpos[3] - (K.wco.length > 3 ? K.wco[3] : 0) : null;
function jogA(d, cont) { if (!canJog() || jogging) { if (K.st === 'Alarm') say('Machine en alarme : déverrouillez ou faites la prise d’origine.'); return; } if (K.mpos.length < 4) say('La carte ne signale pas d’axe ' + aL() + ' (position à 3 axes) : vérifiez que son firmware gère le 4ᵉ axe.');
  const F = Math.round(+CF.jogA || 1800); if (cont) { jogging = [0, 0, 0, d]; cmd('$J=G91 ' + aL() + n3(d * 3600) + ' F' + F).catch(() => { }); } else cmd('$J=G91 ' + aL() + n3(d * (+CF.aStep || 5)) + ' F' + F).catch(e => { if (/error/.test(e)) say('Rotation refusée : ' + e); }); }
async function aZero() { if (!conn() || moving()) return; try { await cmd('G10 L20 P' + K.wcs + ' ' + aL() + '0'); K.aSet = true; say('Angle ' + aL() + '0 de la pièce enregistré.'); } catch (e) { say('Refusé : ' + e); } ui(); }
async function aGo0() { if (!canJog()) return; try { await cmd('G90 G0 ' + aL() + '0'); } catch (e) { say('Refusé : ' + e); } }

/* ---------------- programme ---------------- */
function progGcode() {
  const tps = S.tps.filter(t => t.visible && !t.err && t.moves && t.moves.length), f1 = tps.filter(t => t.face !== 2 && U.face !== 2), f2 = tps.filter(t => t.face === 2 && U.face === 2);
  const M0 = machineEff(); const Mg = { ...M0, post: M0.post === 'grblhal' ? 'grblhal' : 'grbl', tcMode: 'cmd', tcA: 'T', tcN: true, tcB: ' M6', comments: true, cycles: false };
  const P = typeof gcPrepUI === 'function' ? gcPrep(f1.concat(f2), S.stock, S.tools, Mg, S.ui.gcZone) : f1.concat(f2); /* origines et zone choisie dans l'onglet G-code (issue 58) */
  return { g: makeGcode(P, S.tools, S.stock, Mg), tps: f1.concat(f2) };
}
/* ---------------- G-code d'un autre logiciel (.nc, .gcode, .ngc, .tap) ---------------- */
let EXT = null, extInp = null, XD = null; // EXT : { name, text, id } ; XD : trajet projeté en cache pour la vue 3D
const CYC = [73, 81, 82, 83, 84, 85, 86, 87, 88, 89];
const EXT_C = { // ce que chaque contrôleur accepte ; c : « selon la configuration de la carte » (avertissement seulement)
  grbl: { g: [0, 1, 2, 3, 4, 10, 17, 18, 19, 20, 21, 28, 28.1, 30, 30.1, 38.2, 38.3, 38.4, 38.5, 40, 43.1, 49, 53, 54, 55, 56, 57, 58, 59, 61, 80, 90, 91, 91.1, 92, 92.1, 93, 94], m: [0, 1, 2, 3, 4, 5, 7, 8, 9, 30, 56], w: '', len: 80, n: 'GRBL' } };
EXT_C.fluid = { g: EXT_C.grbl.g, m: EXT_C.grbl.m.concat([62, 63, 64, 65, 66, 67, 68]), w: '', len: 255, n: 'FluidNC', abc: true };
EXT_C.hal = { g: EXT_C.grbl.g.concat([5, 5.1, 50, 51, 59.1, 59.2, 59.3, 73, 81, 82, 83, 85, 86, 89, 98, 99]), gc: [7, 8, 33, 43, 43.2, 65, 66, 67, 76, 95, 96, 97, 10], m: EXT_C.grbl.m.concat([48, 49, 50, 51, 53, 60, 61, 62, 63, 64, 65, 66, 67, 68, 99]), mc: [70, 71, 72, 73], w: 'HQ', len: 256, n: 'grblHAL', abc: true };
const EXT_D = { G41: 'compensation de rayon', G42: 'compensation de rayon', G43: 'correction de longueur d’outil, mot H', G64: 'lissage de trajectoire', G15: 'coordonnées polaires', G16: 'coordonnées polaires', G68: 'rotation du repère', G69: 'rotation du repère', G51: 'mise à l’échelle', G50: 'mise à l’échelle', G5: 'courbe spline', G33: 'filetage', G76: 'cycle de filetage', G95: 'avance par tour', G96: 'vitesse de coupe constante', G97: 'vitesse de coupe constante', G98: 'retrait des cycles', G99: 'retrait des cycles', 'G90.1': 'centres d’arc en absolu', M98: 'sous-programme', M99: 'sous-programme', M60: 'changement de palette' };
CYC.forEach(g => EXT_D['G' + g] = 'cycle de perçage');
const extCtl = () => K.hal ? 'hal' : K.fluid ? 'fluid' : 'grbl';
// étiquette d'outil des commentaires (Fusion : « D=6 CR=0 - ZMIN=-3 - flat end mill »)
// Expressions sans quantificateurs imbriqués ni parties qui se chevauchent : l'ancienne /(\s*-\s*){2,}/ et le début /\s*-?\s*\bZMIN/
// pouvaient bloquer l'onglet sur une longue suite d'espaces (plusieurs secondes pour quelques milliers). Mêmes résultats qu'avant.
const tTidy = c => {
  let s = /\bZMIN/i.test(c) ? c.replace(/(?:\s*-)?\s*\bZMIN\s*=\s*[-+\d.]+/ig, '') : c; // sans ZMIN, rien à retirer
  s = s.replace(/\bCR\s*=\s*0(?:\.0+)?\b\s*/ig, '');
  if (s.indexOf('-') !== s.lastIndexOf('-')) s = s.replace(/\s*-(?:\s*-)+\s*/g, ' - '); // au moins deux tirets, sinon rien à regrouper
  let a = 0, b = s.length; // retire espaces et tirets au début et à la fin
  while (a < b && /[\s-]/.test(s[a])) a++;
  while (b > a && /[\s-]/.test(s[b - 1])) b--;
  return s.slice(a, b).slice(0, 60);
};
function parseExt(text) { // trajet, encombrement (mm), temps, outils et commandes utilisées
  const RAP = Math.min(+K.set[110] || 3000, +K.set[111] || 3000), L = [], tools = [], tname = {}, tdia = {}, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], cum = [], pts = [];
  const codes = new Map(), words = new Map(), wcs = new Set(), g92 = [], noF = [], m6noT = [], lens = [], noSpin = [], note = (m, k, ln) => { let a = m.get(k); if (!a) m.set(k, a = []); a.push(ln); };
  let p = [0, 0, 0], kn = [0, 0, 0], abs = true, mode = 0, F = 0, inv = false, unit = 1, inch = false, plane = 17, t = 0, curT = null, spin = false, hasM3 = false, spinWarn = false, cycZ = null, cycR = null, nMv = 0, rapZ = -1e9;
  const rows = text.split(/\r\n|\n|\r/);
  rows.forEach((raw, i) => {
    const ln = i + 1, cm = ((/\((.*?)\)/.exec(raw) || /;(.*)$/.exec(raw) || [])[1] || '').trim(); let tx = raw.replace(/\(.*?\)|;.*$/g, '').trim(); if (/^%/.test(tx)) tx = ''; // % : début / fin de fichier, pas envoyé
    { const m = /^T0*(\d+)\b[\s:=-]*(.*)$/i.exec(cm); if (m && m[2] && !tname[+m[1]]) tname[+m[1]] = tTidy(m[2]); if (m) { const d = /\b(?:D|DIA|Ø)\s*=?\s*(\d+(?:[.,]\d+)?)/i.exec(m[2]); if (d && !tdia[+m[1]]) tdia[+m[1]] = +d[1].replace(',', '.'); } }
    const u = tx.toUpperCase().replace(/\s+/g, ''); if (!u) { L.push({ raw, t: '', tc: null, cm, ln }); cum.push(t); return; }
    const W = {}, G = [], M = []; const rest = u.replace(/([A-Z])([-+]?(?:\d+\.?\d*|\.\d+))/g, (x, a, v) => { if (a === 'G') G.push(+v); else if (a === 'M') M.push(+v); else { W[a] = +v; if (!'XYZIJKFRPSTNL'.includes(a)) note(words, a, ln); } return ''; });
    if (rest) note(words, '?', ln); // reste illisible : variables #, O…, crochets
    if (u.length >= 70) lens.push([ln, u.length]);
    if (W.T !== undefined) curT = Math.round(W.T);
    const m6 = M.includes(6); let tc = null, send = tx;
    if (m6) { tc = curT === null ? 0 : curT; if (curT === null) m6noT.push(ln); tools.push(tc); if (cm && tc && !tname[tc]) tname[tc] = tTidy(cm); send = tx.replace(/T\s*0*\d+/i, '').replace(/M\s*0*6(?![\d.])/i, '').trim(); spin = false; }
    let pause = 0; if (M.includes(0) || M.includes(1)) { pause = M.includes(1) ? 1 : 0; if (pause) send = send.replace(/M\s*0*1(?![\d.])/i, 'M0'); } // M1 (arrêt optionnel, ignoré par GRBL) devient M0
    for (const g of G) note(codes, 'G' + g, ln); for (const m of M) if (m !== 6) note(codes, 'M' + m, ln);
    if (M.includes(3) || M.includes(4)) { spin = true; hasM3 = true; } if (M.includes(5) || M.includes(2) || M.includes(30)) spin = false;
    if (tc !== null) { L.push({ raw, t: '', tc, cm, ln, zb: p[2] }); cum.push(t); if (!send) return; }
    const it = { raw, t: send, tc: null, cm, ln, pause: M.includes(0) || M.includes(1) ? 1 : 0 };
    let skip = false; for (const g of G) { if ([0, 1, 2, 3].includes(g)) mode = g; else if (CYC.includes(g)) mode = g; else if (g === 80) mode = -1; else if (g === 90) abs = true; else if (g === 91) abs = false; else if (g === 20) { unit = 25.4; inch = true; } else if (g === 21) unit = 1; else if (g === 17 || g === 18 || g === 19) plane = g; else if (g === 93) inv = true; else if (g === 94) inv = false; else if (g === 4) t += W.P || 0; else if (g >= 54 && g < 60) wcs.add(g); else if (g === 92) g92.push(ln);
      if ([4, 10, 28, 28.1, 30, 30.1, 38.2, 38.3, 38.4, 38.5, 53, 92, 92.1].includes(g)) skip = true; }
    if (W.F !== undefined) F = W.F * (inv ? 1 : unit);
    const q2 = p.slice(); let mv = false; ['X', 'Y', 'Z'].forEach((k, j) => { if (W[k] !== undefined) { const v = W[k] * unit; q2[j] = abs ? v : p[j] + v; mv = true; kn[j] = 1; } }); // kn : axes dont la position est connue (le point de départ de la machine ne l'est pas)
    if (mv && !skip && mode !== -1) { const li = L.length, cut = mode !== 0; it.mv = 1;
      if (cut && !F && !inv && !noF.length) noF.push(ln); if (cut && !spin && hasM3 && !spinWarn) { noSpin.push(ln); spinWarn = true; } if (spin) spinWarn = false;
      const add = (q, r) => { const len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); t += r ? len / RAP * 60 : inv ? 0 : len / (F || 1000) * 60; pts.push({ li, p: q.slice(), r }); p = q.slice(); for (let j = 0; j < 3; j++) if (kn[j]) { mn[j] = Math.min(mn[j], p[j]); mx[j] = Math.max(mx[j], p[j]); } };
      if (CYC.includes(mode)) { if (W.R !== undefined) cycR = abs ? W.R * unit : p[2] + W.R * unit; if (W.Z !== undefined) cycZ = q2[2]; const r = cycR !== null ? cycR : p[2], z = cycZ !== null ? cycZ : r; add([q2[0], q2[1], Math.max(p[2], r)], true); add([q2[0], q2[1], r], true); add([q2[0], q2[1], z], false); add([q2[0], q2[1], r], true); }
      else if ((mode === 2 || mode === 3) && plane === 17) { let cx, cy; if (W.R !== undefined && W.I === undefined && W.J === undefined) { const R = W.R * unit, dx = q2[0] - p[0], dy = q2[1] - p[1], d = Math.hypot(dx, dy) || 1e-9, h = Math.sqrt(Math.max(0, R * R - d * d / 4)) * (R < 0 ? -1 : 1) * (mode === 3 ? 1 : -1); cx = (p[0] + q2[0]) / 2 - dy / d * h; cy = (p[1] + q2[1]) / 2 + dx / d * h; } else { cx = p[0] + (W.I || 0) * unit; cy = p[1] + (W.J || 0) * unit; }
        const r = Math.hypot(p[0] - cx, p[1] - cy); let a0 = Math.atan2(p[1] - cy, p[0] - cx), a1 = Math.atan2(q2[1] - cy, q2[0] - cx); if (mode === 2) { if (a1 >= a0 - 1e-9) a1 -= 2 * Math.PI; } else if (a1 <= a0 + 1e-9) a1 += 2 * Math.PI;
        const n = Math.max(2, Math.min(120, Math.ceil(Math.abs(a1 - a0) * r / 1))), z0 = p[2]; for (let k = 1; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; add(k === n ? q2 : [cx + r * Math.cos(a), cy + r * Math.sin(a), z0 + (q2[2] - z0) * k / n], false); } }
      else add(q2, mode === 0);
      if (inv && W.F) t += 60 / W.F; if (mode === 0) rapZ = Math.max(rapZ, p[2]); nMv++; }
    L.push(it); cum.push(t);
  });
  for (let j = 0; j < 3; j++) if (mn[j] > mx[j]) mn[j] = mx[j] = 0;
  return { ext: true, L, tools, tname, tdia, mn, mx, t, cum, tps: [], g: text, pts, has: nMv > 0, nMv, nLines: rows.length, codes, words, wcs, g92, noF, m6noT, lens, inch, hasM3, noSpin, rapZ };
}
const lnList = a => (a.length > 1 ? 'lignes ' : 'ligne ') + a.slice(0, 4).join(', ') + (a.length > 4 ? ' (+ ' + (a.length - 4) + ')' : '');
function extChecks(P) { // ce qui arrêterait la machine en cours d'usinage, ou ce qui mérite un coup d'œil
  const C = EXT_C[extCtl()], nm = C.n + (K.T ? '' : ' (supposé : machine pas encore connectée)'), c = [], bad = [], cfg = [];
  c.push(P.has ? { ok: true, t: 'Fichier « ' + esc(EXT.name) + ' » : ' + P.nLines + ' lignes, ' + P.nMv + ' déplacements' } : { ok: false, t: 'Aucun déplacement dans le fichier « ' + esc(EXT.name) + ' »', fix: 'Ce n’est peut-être pas un G-code. Ouvrez un autre fichier.', go: { sel: '#cncFloat [data-c=extOpen]', l: '📂 Ouvrir un G-code…' } });
  for (const [k, a] of P.codes) { const v = +k.slice(1), g = k[0] === 'G'; if ((g ? C.g : C.m).includes(v)) continue; ((g ? C.gc : C.mc) || []).includes(v) ? cfg.push([k, a]) : bad.push([k, a]); }
  for (const [k, a] of P.words) { if (C.w.includes(k) || (k === 'H' && P.codes.has('G43')) || (k === 'D' && (P.codes.has('G41') || P.codes.has('G42')))) continue; if ('ABC'.includes(k) && C.abc) { cfg.push([k, a, 'axe ' + k]); continue; } bad.push([k === '?' ? 'Syntaxe' : k, a, k === '?' ? 'variables, sous-programmes ou texte illisible' : 'ABC'.includes(k) ? 'axe rotatif ' + k : 'mot ' + k]); }
  const row = x => '<b>' + x[0] + '</b>' + (x[2] || EXT_D[x[0]] ? ' (' + (x[2] || EXT_D[x[0]]) + ')' : '') + ' : ' + lnList(x[1]);
  if (bad.length) c.push({ ok: false, t: 'Commandes refusées par ' + nm + ' : ' + bad.map(x => x[0]).join(', '), fix: bad.map(row).join('<br>') + '<br>La machine s’arrêterait sur une erreur 20 en cours d’usinage. COPO envoie le fichier tel quel : refaites le G-code dans votre logiciel de FAO avec un post-processeur ' + C.n + ' (perçages en G0/G1, sans G43 ni compensation de rayon).' });
  if (cfg.length) c.push({ ok: true, wa: true, t: 'Commandes acceptées selon la configuration de la carte : ' + cfg.map(x => x[0]).join(', '), fix: cfg.map(row).join('<br>') + '<br>Si la carte ne les connaît pas, elle s’arrêtera sur une erreur 20.' });
  const long = P.lens.filter(x => x[1] >= C.len); if (long.length) c.push({ ok: false, t: long.length + ' ligne(s) trop longue(s) pour ' + C.n + ' (' + (C.len - 1) + ' caractères au plus)', fix: lnList(long.map(x => x[0])) + '. Réduisez le nombre de décimales dans le post-processeur de votre logiciel de FAO.' });
  const ow = [...P.wcs].filter(w => w !== 53 + K.wcs); if (ow.length) c.push({ ok: false, t: 'Le fichier utilise le repère ' + ow.map(w => 'G' + w).join(', ') + ', l’origine pièce est réglée dans G5' + (3 + K.wcs), fix: 'Choisissez ' + ow.map(w => 'G' + w).join(' ou ') + ' dans la liste du repère, en haut du panneau, puis refaites l’origine pièce. Sinon le programme partirait d’une autre origine.' });
  if (P.g92.length) c.push({ ok: true, wa: true, t: 'Le fichier décale l’origine avec G92 (' + lnList(P.g92) + ')', fix: 'Après cette ligne, les cotes ne partent plus de l’origine pièce réglée ici, et l’aperçu ne le montre pas.' });
  if (P.noF.length) c.push({ ok: true, wa: true, t: 'Pas d’avance (F) avant le premier usinage, ' + lnList(P.noF), fix: 'GRBL refuse un G1, G2 ou G3 sans avance connue (erreur 22). Vérifiez le fichier.' });
  if (P.m6noT.length) c.push({ ok: true, wa: true, t: 'Changement d’outil M6 sans numéro d’outil (T), ' + lnList(P.m6noT), fix: 'COPO demandera de monter l’outil suivant sans pouvoir dire lequel.' });
  if (!P.hasM3 && CF.m3) c.push({ ok: true, wa: true, t: 'Le fichier n’allume pas la broche (pas de M3)', fix: 'Allumez la broche ou la défonceuse vous-même avant ▶ Démarrer.' });
  if (P.noSpin.length) c.push({ ok: true, wa: true, t: 'Usinage broche arrêtée, ' + lnList(P.noSpin), fix: 'Après un M5 ou un changement d’outil, le fichier usine sans rallumer la broche (M3). Vérifiez le fichier.' });
  if (P.inch) c.push({ ok: true, t: 'Fichier en pouces (G20) : aperçu et contrôles convertis en mm' });
  return c;
}
function extName(n) { const I = PI_ && PI_.ext ? PI_ : null; if (!n) return 'outil suivant'; const c = I && I.tname[n]; return 'T' + n + (c ? ' (' + c + ')' : ''); }
function tName(n) { if (EXT) return extName(n); const t = toolByNum(n); return t ? t.name : 'outil ' + n; }
function extLoad(file) {
  if (!file) return; if (file.size > 60e6) { say('Fichier trop gros (' + Math.round(file.size / 1e6) + ' Mo, 60 Mo au plus).'); return; }
  const r = new FileReader(); r.onload = () => { const tx = String(r.result || ''); if (/\0/.test(tx.slice(0, 4000))) { say('Ce fichier n’est pas un G-code (texte).'); return; }
    EXT = { name: file.name, text: tx, id: Date.now() }; PI_ = null; XD = null; K.finished = false; K.pts = null; K.doneK = -1; K.trail0 = 0; U.posOpen = true; const P = progInfo();
    log('— G-code ouvert : ' + file.name + ' (' + P.nLines + ' lignes) —', 'm'); view3d(); ui(); ovRender(); say(P.has ? 'G-code ouvert : ' + file.name : 'Aucun déplacement trouvé dans ' + file.name + '.'); };
  r.onerror = () => say('Lecture du fichier impossible.'); r.readAsText(file);
}
function extClose() { if (K.prog) return; EXT = null; PI_ = null; XD = null; K.finished = false; K.pts = null; K.doneK = -1; K.trail0 = 0; view3d(); ui(); ovRender(); }
function segBar() { // une case par parcours, largeur selon le temps : vert fait, bleu en cours, gris à faire ; le nom au survol
  const P = progInfo(); if (!P.segs || !P.segs.length) return '';
  return '<div class="cnc-segbar">' + P.segs.map((g, i) => { const tl = (S.tools || []).find(x => x.id === g.tp.toolId); return '<i data-seg="' + i + '" style="flex:' + Math.max(0.6, g.t1 - g.t0).toFixed(1) + ' 1 0" title="' + esc((i + 1) + '. ' + g.tp.name + (tl ? ' · ' + tl.name : '') + ' · ' + fmtT(g.t1 - g.t0)) + '"><b></b></i>'; }).join('') + '</div><div class="cnc-segl"><span data-live="segcur"></span><span data-live="segrest"></span></div>';
}
function segLive() { // état des cases, appelé avec live()
  const I = PI_; if (!I || !I.segs || !I.segs.length || EXT) return; const P = K.prog, D = K.doneTps || (K.doneTps = new Set());
  const ex = P && K.pts && K.doneK >= 0 && K.pts === I.pts ? K.pts[Math.min(K.pts.length - 1, K.doneK)].li : -1; let cur = -1, rest = 0;
  I.segs.forEach((g, i) => { if (P && ex > g.li1) D.add(g.tp.id); if (P && cur < 0 && !D.has(g.tp.id) && ex >= g.li0 - 1) cur = i; });
  I.segs.forEach((g, i) => { const el = q('#cncFloat [data-seg="' + i + '"]'), ok = D.has(g.tp.id), on = i === cur; let f = 0; if (on) { const dn = I.cum[Math.max(0, ex)] || 0; f = Math.max(0, Math.min(1, (dn - g.t0) / Math.max(0.01, g.t1 - g.t0))); } if (!ok) rest += (g.t1 - g.t0) * (1 - f);
    if (el) { el.className = ok ? 'ok' : on ? 'cur' : ''; const b = el.firstChild; if (b) b.style.width = (ok ? 100 : f * 100).toFixed(1) + '%'; } });
  const nd = I.segs.filter(g => D.has(g.tp.id)).length, nx = cur >= 0 ? cur : I.segs.findIndex(g => !D.has(g.tp.id));
  setL('segcur', nd === I.segs.length ? '✓ ' + trf('{n} parcours faits', { n: nd }) : (nx + 1) + '/' + I.segs.length + ' · ' + (I.segs[nx] ? I.segs[nx].tp.name : '') + (cur >= 0 ? '' : nd ? ' ' + tr('(suivant)') : ''));
  setL('segrest', nd === I.segs.length ? '' : trf('reste {t}', { t: fmtT(rest / ((K.ov[0] || 100) / 100)) }));
}
function extCard() { // choix du programme : projet COPO ou fichier G-code
  const dis = K.prog ? ' disabled' : '';
  const nTp = S.tps.filter(t => t.visible && !t.err && t.moves && t.moves.length).length;
  const sel = '<div class="cnc-prg"><span>Programme</span><select data-prg="1" aria-label="Programme"' + dis + ' title="Usiner les parcours du projet, ou un G-code fait par un autre logiciel (.nc, .gcode, .ngc, .tap)"><option value="copo"' + (EXT ? '' : ' selected') + '>' + esc(trf('Projet COPO ({n} parcours)', { n: nTp })) + '</option>' + (EXT ? '<option value="ext" selected>' + esc(EXT.name) + '</option>' : '') + '<option value="file">' + esc(tr(EXT ? 'Autre fichier G-code…' : 'Fichier G-code…')) + '</option></select></div>';
  if (!EXT) return '<div class="cnc-card2 cnc-ext">' + sel + segBar() + '</div>';
  const P = progInfo(), C = extChecks(P).slice(1).filter(c => !c.ok || c.wa), tl = [...new Set(P.tools)];
  return '<div class="cnc-card2 cnc-ext">' + sel +
    '<div class="cnc-kv"><span>Temps estimé</span><span><b>' + fmtT(P.t) + '</b></span><span>Lignes</span><span>' + P.nLines + '</span><span>Outils</span><span>' + (tl.length ? tl.map(n => esc(extName(n))).join(', ') : 'pas de changement (M6)') + '</span></div>' +
    (C.length ? C.map(c => '<div class="cnc-ck ' + (c.ok ? 'wa' : 'no') + '"><i>' + (c.ok ? '!' : '✗') + '</i>' + c.t + '</div>').join('') : P.has ? '<div class="cnc-ck ok"><i>✓</i>Commandes reconnues par ' + EXT_C[extCtl()].n + '</div>' : '') +
    '<p class="cnc-s cnc-m" style="margin:5px 0 0">Envoyé tel quel. Dessiné avec son X0 Y0 sur l’origine du projet (' + esc(tr(originLabel(S.stock))) + ') et Z0 sur ' + (S.stock.originZ === 'bottom' ? 'la table' : 'le dessus du brut') + '. Les M6 passent par la carte de changement d’outil, M0 et M1 font une pause.</p>' +
    '</div>';
}
function extDraw(g) { // trajet du fichier dans la vue 3D : usinage en bleu, déplacements rapides en pointillés
  const P = progInfo(), pts = P.pts; if (!pts.length) return; const c = q('#rvc'), key = RV.mvp.join(',') + ':' + c.clientWidth + 'x' + c.clientHeight;
  if (!XD || XD.pts !== pts || XD.key !== key) { const cut = new Path2D(), rap = new Path2D(), xy = new Float32Array(pts.length * 2); let a = null, la = -1;
    pts.forEach((b, k) => { const s = rvProj(toV(b.p)); xy[2 * k] = s[0]; xy[2 * k + 1] = s[1]; if (a) { const ty = b.r ? 1 : 0, P2 = ty ? rap : cut; if (la !== ty || k === 1) { P2.moveTo(a[0], a[1]); } P2.lineTo(s[0], s[1]); la = ty; } a = s; });
    XD = { pts, key, cut, rap, xy }; }
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; g.setLineDash([4, 4]); g.strokeStyle = tok('--v-path-rapid'); g.lineWidth = 1; g.stroke(XD.rap); g.setLineDash([]); g.strokeStyle = tok('--v-path-cut'); g.lineWidth = 1.4; g.stroke(XD.cut); g.restore();
}
let PI_ = null, PI_sig = '';
function progInfo() {
  if (EXT) { const sig = 'ext:' + EXT.id + ':' + K.set[110] + ':' + K.set[111]; if (PI_ && PI_sig === sig) return PI_; PI_sig = sig; PI_ = parseExt(EXT.text); PI_.sig = sig; return PI_; }
  const sig = S.tps.map(t => [t.id, t.visible ? 1 : 0, t.err ? 1 : 0, typeof objId === 'function' ? objId(t.moves) : (t.moves || []).length, t.toolId].join(':')).join(',') + '|' + JSON.stringify(S.stock) + '|' + JSON.stringify(S.machine) + '|' + (S.tools || []).map(t => t.id + ':' + t.num + ':' + t.dia + ':' + t.rpm).join(',') + '|' + U.face;
  if (PI_ && sig === PI_sig) return PI_; PI_sig = sig;
  let g = '', tps = []; try { ({ g, tps } = progGcode()); } catch (e) { g = ''; }
  const L = [], tools = [], mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], cum = [], pts = []; let p = [0, 0, 0], abs = true, mode = 0, F = 1000, t = 0; const RAP = Math.min(+K.set[110] || 3000, +K.set[111] || 3000);
  for (const raw of g.split('\n')) { const tx = raw.replace(/\(.*?\)|;.*$/g, '').trim(); const tc = /^T(\d+)\s*M0?6$/i.exec(tx); const it = { raw, t: tc ? '' : tx, tc: tc ? +tc[1] : null, cm: (/\((.*)\)/.exec(raw) || [])[1] || '' };
    if (tc) tools.push(+tc[1]);
    if (it.t) { const u = it.t.toUpperCase(), W = {}; let m; const re = /([A-Z])(-?\d*\.?\d+)/g; const G = []; while ((m = re.exec(u))) { if (m[1] === 'G') G.push(+m[2]); else W[m[1]] = +m[2]; }
      for (const gg of G) { if ([0, 1, 2, 3].includes(gg)) mode = gg; if (gg === 90) abs = true; if (gg === 91) abs = false; if (gg === 4) t += (W.P || 0); }
      if (W.F) F = W.F; if (G.some(gg => gg === 53 || gg === 28 || gg === 30 || gg === 28.1 || gg === 30.1)) { cum.push(t); L.push(it); continue; } const q2 = p.slice(); let mv = false; ['X', 'Y', 'Z'].forEach((k, i) => { if (W[k] !== undefined) { q2[i] = abs ? W[k] : p[i] + W[k]; mv = true; } });
      if (mv && !G.includes(4)) { let len = Math.hypot(q2[0] - p[0], q2[1] - p[1], q2[2] - p[2]); if (mode === 2 || mode === 3) { /* 1.686 : longueur vraie de l'arc (avant : au moins un quart de cercle, soit des heures de trop pour les grands rayons des courbes : issue 102) */ const cx = p[0] + (W.I || 0), cy = p[1] + (W.J || 0), r = Math.hypot(W.I || 0, W.J || 0); let a = Math.atan2(q2[1] - cy, q2[0] - cx) - Math.atan2(p[1] - cy, p[0] - cx); if (mode === 2) { if (a >= -1e-9) a -= 2 * Math.PI; } else if (a <= 1e-9) a += 2 * Math.PI; len = Math.hypot(Math.abs(a) * r, q2[2] - p[2]); } t += len / (mode === 0 ? RAP : F) * 60; const li = L.length;
        if (mode === 2 || mode === 3) { const cx = p[0] + (W.I || 0), cy = p[1] + (W.J || 0), r = Math.hypot(p[0] - cx, p[1] - cy); let a0 = Math.atan2(p[1] - cy, p[0] - cx), a1 = Math.atan2(q2[1] - cy, q2[0] - cx); if (mode === 2) { if (a1 >= a0 - 1e-9) a1 -= 2 * Math.PI; } else if (a1 <= a0 + 1e-9) a1 += 2 * Math.PI; const n = Math.max(2, Math.min(90, Math.ceil(Math.abs(a1 - a0) * r / 1))); for (let k = 1; k < n; k++) { const a = a0 + (a1 - a0) * k / n; pts.push({ li, p: [cx + r * Math.cos(a), cy + r * Math.sin(a), p[2] + (q2[2] - p[2]) * k / n] }); } }
        pts.push({ li, p: q2.slice(), r: mode === 0 }); p = q2; for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p[i]); mx[i] = Math.max(mx[i], p[i]); } } }
    cum.push(t); L.push(it); }
  const segs = []; { let k = 0; for (let i = 0; i < L.length && k < tps.length; i++) { const nm = String(tps[k].name || '').replace(/[()]/g, ''); if (nm && L[i].cm && L[i].cm.endsWith(nm)) { segs.push({ tp: tps[k], li0: i }); k++; } } if (segs.length !== tps.length) segs.length = 0; segs.forEach((g, k) => { g.li1 = k + 1 < segs.length ? segs[k + 1].li0 - 1 : L.length - 1; g.t0 = g.li0 ? cum[g.li0 - 1] || 0 : 0; g.t1 = cum[g.li1] || t; }); } // un segment par parcours, pour la barre d'avancement
  PI_ = { L, tools, mn, mx, t, cum, tps, g, sig, pts, segs, has: tps.length > 0 }; return PI_;
}
function checks() { // chaque point non conforme dit ce qui ne va pas (fix) et propose le bouton qui corrige (go)
  const P = progInfo(), c = [], o = stockO(), st = S.stock, oriL = esc(tr(originLabel(st)));
  c.push(conn() ? { ok: true, t: 'Machine connectée' } : { ok: false, t: 'Machine non connectée', fix: 'Branchez la machine en USB, allumez-la, puis cliquez sur 🔌 Connecter.', go: { sel: '#cncScroll [data-c=conMenu]', l: '🔌 Connecter' } });
  c.push(!limOn() || K.homed ? { ok: true, t: limOn() ? 'Prise d’origine faite' : 'Prise d’origine (pas de fins de course)' } : { ok: false, t: 'Prise d’origine machine pas faite', fix: 'Sans elle, la machine ne sait pas où elle est. Retirez tout de la table, placez la fraise au-dessus de la pièce, puis lancez la prise d’origine.', go: { sel: '.cnc-top [data-c=home]', l: '⌂ Prise d’origine' } });
  if (allSet()) c.push({ ok: true, t: 'Origine pièce définie (X, Y et Z)' });
  else { const m = AX.filter(a => !K.ws[a]).map(a => a.toUpperCase()); c.push({ ok: false, t: 'Origine pièce incomplète : ' + m.join(', ') + ' à faire', fix: (!K.ws.z ? 'Z : descendez la fraise sur ' + (zTab() ? 'la table' : 'le dessus de la pièce') + ' (⌖ Palper, manuel ou capteur). ' : '') + (m.some(a => a !== 'Z') ? (EXT ? 'X et Y : amenez la fraise sur le X0 Y0 du fichier, puis ↺ sur la ligne de l’axe.' : 'X et Y : amenez la fraise sur l’origine du projet (' + oriL + '), puis ↺ sur la ligne de l’axe.') : ''), go: !K.ws.z ? { sel: '#cncScroll [data-c=probeT]', l: '⌖ Palper' } : { sel: '#cncScroll [data-c=zero][data-a=' + AX.find(a => !K.ws[a]) + ']', l: '↺ ' + AX.find(a => !K.ws[a]).toUpperCase() } }); }
  if (aVis() && conn()) { /* 1.707 : projet rotatif : la carte doit connaître l'axe rotatif */ const n4 = K.mpos.length > 3; c.push(n4 ? { ok: true, t: 'Axe ' + aL() + ' reconnu par la carte' + (K.aSet ? ', angle 0 de la pièce défini' : '') } : { ok: false, t: 'La carte ne signale pas d’axe ' + aL(), fix: 'Sa position n’a que 3 axes (X Y Z) : le programme rotatif ne tournerait pas la pièce. Vérifiez que le firmware gère le 4ᵉ axe et la lettre ' + aL() + ' (Projet › Machine).' }); }
  if (P.ext) extChecks(P).forEach(x => c.push(x)); else {
  c.push(P.tps.length > 0 ? { ok: true, t: P.tps.length + ' parcours visible(s) à usiner' } : { ok: false, t: 'Aucun parcours à usiner', fix: 'Dans l’onglet 4 Parcours, calculez au moins un parcours et rendez-le visible (œil)' + (S.tps.some(t => t.visible) ? '. Vérifiez aussi la face choisie (Face 1 ou Face 2, en haut du panneau Données).' : '.') });
  const stale = S.tps.filter(t => t.visible && t.stale); c.push(!stale.length ? { ok: true, t: 'Parcours à jour' } : { ok: false, t: stale.length + ' parcours pas à jour', fix: 'Le dessin ou un réglage a changé depuis le calcul : ' + stale.map(t => '« ' + esc(t.name || t.type) + ' »').join(', ') + '. Recalculez-les avant d’usiner.', go: { act: 'tpRecalc', l: '⟳ Recalculer' } });
  if (o.rot && !(S.machine && S.machine.rotary)) c.push({ ok: false, t: 'Projet rotatif : la machine n’a pas d’axe rotatif déclaré', fix: 'Cochez « Axe rotatif (4ᵉ axe) installé » dans Projet › Machine, avec la lettre de l’axe (A ou B) : le G-code tournera alors la pièce.' }); }
  if (P.has) { const bot = o.oz - (+st.t || 0), deep = P.mn[2] < bot - 1; c.push(deep ? { ok: true, wa: true, t: 'La fraise descend ' + f2(bot - P.mn[2], 1) + ' mm sous le dessous du brut : martyr nécessaire', fix: P.ext ? 'Le fichier descend à Z ' + f2(P.mn[2], 2) + ', le brut du projet fait ' + f2(+st.t || 0, 1) + ' mm d’épaisseur (onglet 1). Posez une planche martyre sous la pièce, ou vérifiez l’épaisseur du brut et le zéro Z du fichier.' : 'Posez une planche martyre sous la pièce, ou vérifiez la profondeur des parcours.' } : { ok: true, t: 'Profondeur dans l’épaisseur du brut' }); }
  if (P.has && allSet() && K.homed && K.set[130]) { const tr0 = [K.set[130], K.set[131], K.set[132]], bad = [];
    AX.forEach((a, i) => { const lo = K.wco[i] + P.mn[i], hi = K.wco[i] + P.mx[i], neg = K.sp[i] < 0, L0 = neg ? -tr0[i] : 0, L1 = neg ? 0 : tr0[i], up = hi - L1, dn = L0 - lo;
      if (up > 0.01 || dn > 0.01) bad.push({ a: a.toUpperCase(), up: up > 0.01, d: f2(Math.max(up, dn), 1), v: f2(up > 0.01 ? P.mx[i] : P.mn[i], 2) }); });
    if (!bad.length) c.push({ ok: true, t: 'Le programme tient dans la zone de travail' });
    else c.push({ ok: false, t: 'Le programme sort de la course de la machine en ' + bad.map(b => b.a).join(', '), fix: bad.map(b => b.a === 'Z' ? (b.up ? 'En Z, le programme monte à Z ' + b.v + ' (pièce), soit ' + b.d + ' mm au-dessus du haut de la machine. Le zéro Z est trop haut (la fraise était près du haut quand il a été fait) : descendez la fraise sur la pièce et refaites le zéro Z.' : 'En Z, la fraise descendrait ' + b.d + ' mm sous le bas de la course. Le zéro Z est trop bas, ou la pièce trop basse : refaites le zéro Z sur le dessus de la pièce, ou surélevez la pièce.')
      : 'Axe ' + b.a + ' : le programme dépasse de ' + b.d + ' mm ' + (b.a === 'X' ? (b.up ? 'à droite' : 'à gauche') : (b.up ? 'vers l’arrière' : 'vers l’avant')) + '. L’origine ' + b.a + ' est mal placée, ou la pièce trop près du bord : vérifiez avec ✈ Aller à X0 Y0, refaites l’origine ' + b.a + ' ou déplacez la pièce.').join('<br>'), go: bad.some(b => b.a === 'Z') ? { sel: '#cncScroll [data-c=probeT]', l: '⌖ Refaire le zéro Z' } : { sel: '#cncScroll [data-c=zero][data-a=' + bad[0].a.toLowerCase() + ']', l: '↺ ' + bad[0].a } }); }
  else if (P.has) c.push({ ok: true, wa: true, t: 'Zone de travail non vérifiable', fix: !K.homed ? 'Faites la prise d’origine : COPO pourra vérifier que le programme tient dans la course de la machine.' : 'La carte n’a pas donné ses courses ($130 à $132) : vérifiez ses réglages (⚙ › Machine).' });
  return c;
}
const ckHtml = (C, fix) => C.map((c, k) => '<div class="cnc-ck ' + (c.ok ? c.wa ? 'wa' : 'ok' : 'no') + '"><i>' + (c.ok ? c.wa ? '!' : '✓' : '✗') + '</i>' + c.t +
  (fix && c.fix && (!c.ok || c.wa) ? '<div class="cnc-ckfix">' + c.fix + (c.go ? ' <button class="cnc-btn sm' + (c.ok ? '' : ' cnc-next') + '" data-c="scFix" data-k="' + k + '">' + c.go.l + '</button>' : '') + '</div>' : '') + '</div>').join('');
const LAUNCH = [['tool', () => { const P = progInfo(); if (P.ext) return P.tools.length && P.L.findIndex(x => x.tc !== null) < P.L.findIndex(x => x.mv) ? 'La bonne fraise est montée : <b>' + esc(extName(P.tools[0])) + '</b>' : 'La fraise prévue pour ce fichier est montée'; const t = toolByNum(P.tools[0]); return 'La bonne fraise est montée : <b>' + esc(t ? t.name : 'outil ' + (P.tools[0] || 1)) + '</b>'; }], ['clamp', () => 'La pièce est bridée, brides hors du trajet de l’outil'], ['probe', () => 'Le capteur et sa pince sont rangés'], ['spindle', () => CF.m3 ? 'La broche est commandée par la machine (M3)' : 'La défonceuse est allumée'], ['dust', () => 'L’aspiration est en marche'], ['ppe', () => 'Lunettes et protection auditive portées'], ['estop', () => 'Je sais où est l’arrêt d’urgence de la machine']];
const canStart = () => K.st === 'Idle' && !K.prog && !K.busy && !K.sdJob && conn() && (EXT ? progInfo().has : progInfo().tps.length > 0 && (!stockO().rot || !!(S.machine && S.machine.rotary)) && !S.tps.some(t => t.visible && t.stale));

async function progStart() {
  if (K.prog && K.st === 'Hold') { if (K.spOff) { /* 1.691 : broche arrêtée pendant la pause : rallumée, 3 s pour reprendre sa vitesse, puis reprise */ const P = K.prog; rt('\x9E'); K.spOff = false; K.spWait = true; ui(); log('— Broche rallumée : reprise dans 3 s —', 'm'); setTimeout(() => { K.spWait = false; if (K.prog === P && K.st === 'Hold') rt('~'); ui(); }, 3000); return; } rt('~'); return; }
  if (!canStart()) { say('La machine doit être prête (à l’arrêt) avec des parcours à jour.'); return; }
  if (K.homed && !(K.prog && K.prog.tc)) { const w = K.wco || [0, 0, 0], zH = w[2] > -0.5, xyH = Math.abs(w[0]) < 0.5 && Math.abs(w[1]) < 0.5; /* zéro pièce resté sur la prise d'origine machine : le programme partirait dans le vide */
    if ((zH || xyH) && !confirm(tr(zH ? 'Le zéro Z de la pièce est à la hauteur de la prise d’origine machine : il n’a sans doute pas été fait, l’usinage se ferait dans le vide. Lancer quand même ?' : 'L’origine X Y de la pièce est au point de prise d’origine machine : elle n’a sans doute pas été faite. Lancer quand même ?'))) { U.vol = 3; ui(); return; } }
  if ((CF.guide || (EXT && !checks().every(c => c.ok))) && !U.launchOk) { startCheck(); return; } U.launchOk = false; // fichier G-code : commandes refusées signalées même sans les vérifications
  const P = progInfo(); K.finished = false; K.trail = []; K.doneK = -1; K.trail0 = 0; K.pts = P.pts; K.tool = P.tools[0] || null;
  K.prog = { L: P.L, i: 0, acked: 0, moved: false, all: false, tc: null, err: null, t0: Date.now(), cum: P.cum, tot: P.t, ext: !!P.ext };
  log('— Envoi du programme' + (P.ext ? ' « ' + EXT.name + ' »' : '') + ' : ' + P.L.length + ' lignes —', 'm'); U.vol = 4;
  ui(); progFeed();
}
function progFeed() {
  const P = K.prog; if (!P || P.tc || P.lift || P.err || P.all) return;
  while (P.i < P.L.length && K.out.length < 4) {
    const it = P.L[P.i], idx = P.i;
    if (it.tc !== null) { if (!P.tcSeen && (!P.ext || !P.moved)) { P.tcSeen = true; K.tool = it.tc; P.i++; P.acked = Math.max(P.acked, idx + 1); continue; } // premier outil : monté avant le départ
      if (K.fly.length || K.out.length || K.st !== 'Idle') return; P.tcSeen = true; P.i++; P.m0 = ''; P.tc = { tool: it.tc, probed: false, mounted: false, zb: it.zb }; tcStart(); return; }
    P.i++; if (!it.t) { if (!K.fly.length && !K.out.length) P.acked = Math.max(P.acked, idx + 1); continue; }
    if (it.mv || /^G[0-3]\b|^[XYZ]/i.test(it.t)) P.moved = true;
    if (it.pause || /^M0?0$/i.test(it.t)) { let m = it.cm; for (let j = idx - 1; j >= Math.max(0, idx - 4) && !m; j--) m = P.L[j].cm; (P.m0q || (P.m0q = [])).push(m.replace(/^MSG\s*,\s*/i, '') || 'Pause du programme (' + (it.pause === 1 && /M0*1(?![\d.])/i.test(it.raw) ? 'M1' : 'M0') + ')'); } // message affiché quand la machine s'arrête vraiment sur cette pause
    enqueue(it.t.replace(/\s+/g, ''), e => { /* sans espaces : plus de lignes d'avance dans le tampon de la carte */ if (!K.prog || K.prog !== P) return; if (e) { if (/^error/.test(e)) progError(idx, e); return; } P.acked = Math.max(P.acked, idx + 1); }, true);
  }
  if (P.i >= P.L.length) P.all = true;
}
/* 1.625 : ligne refusée qui déplaçait la fraise : les lignes suivantes, déjà dans la carte, ont pu partir d'une autre hauteur */
function errNote(E) { const t = String((E && E.line) || '').toUpperCase(); if (!/[XYZ]\s*[-+.\d]|G0*[0-3](?![\d.])/.test(t)) return ''; return '<p class="cnc-s" style="margin:6px 0 0"><b>Attention :</b> cette ligne déplaçait la fraise' + (/Z\s*[-+.\d]/.test(t) ? ' en Z' : '') + '. Les lignes suivantes, déjà envoyées, ont pu s’exécuter depuis une autre position. Plus sûr : <b>Arrêter</b>, corriger, puis <b>Reprendre à la ligne ' + E.ln + '</b>.</p>'; }
function progError(idx, e) { const P = K.prog; if (!P) return; rt('!'); P.err = { idx, ln: P.L[idx].ln || idx + 1, e, line: P.L[idx].t }; log('Arrêt sur erreur, ligne ' + P.err.ln + ' : ' + P.L[idx].t, 'e'); U.vol = 4; ui(); }
function progResumeErr() { const P = K.prog; if (!P || !P.err) return; P.err = null; rt('~'); progFeed(); ui(); }
async function progDone() { const P = K.prog; K.prog = null; if (K.pts) K.doneK = K.pts.length - 1; { const I = PI_; if (I && I.segs && !EXT) { const D = K.doneTps || (K.doneTps = new Set()); I.segs.forEach(g => D.add(g.tp.id)); } } K.finished = true; log('— Programme terminé (' + fmtT((Date.now() - P.t0) / 1000) + ') —', 'm');
  if (!P.ext && U.face !== 2 && S.tps.some(t => t.visible && t.face === 2) && S.tps.some(t => t.visible && t.face !== 2)) { // double face : la face 2 reste à faire
    U.face = 2; K.flipTodo = true; K.pieceFixed = false; K.ws.x = K.ws.y = K.ws.z = false; K.finished = false; K.pts = null; ui(); view3d(); flipOpen(); say('Face 1 terminée : retournez la pièce, puis refaites l’origine pièce.'); return; }
  ui(); say('Usinage terminé. Attendez l’arrêt de la broche avant de toucher la pièce.'); }
function progAbort(why) { const P = K.prog; if (!P) return; resumeMark(P, why); K.prog = null; flush('abort', false); tcClose(); log('— Programme arrêté (' + why + ') —', 'e'); ui(); }
// ---------- reprise après un arrêt (alarme, fin de course, arrêt, câble) ou à partir d'une ligne ----------
function resumeMark(P, why) { // ligne du mouvement en cours au moment de l'arrêt (suivi de position) : on reprendra au début de ce mouvement
  if (!P.moved || !K.pts || !K.pts.length) return; const k = Math.max(0, K.doneK), seg = K.pts[Math.min(K.pts.length - 1, k + 1)];
  const li = Math.max(0, Math.min(seg ? seg.li : P.acked, P.L.length - 1)); K.resume = { li, sig: progInfo().sig, why: String(why || ''), t: Date.now() }; U.fromOpen = true; U.fromLn = lnOf(P.L, li); U.fromLi = li; U.floatMin = false; setTimeout(() => { if (curTab === 'usiner') ovRender(); }, 50);
}
const lnOf = (L, i) => (L[i] && L[i].ln) || i + 1;
function resumePlan(li) { // état de la machine juste avant la ligne li (unités, repère, avance, broche, arrosage, outil, mode) et point de départ
  const P = progInfo(), L = P.L; let inch = false, wcs = '', F = 0, S = 0, spin = '', cool = '', mode = 1, tool = P.tools[0] || null, tcs = 0;
  for (let i = 0; i < li && i < L.length; i++) { const it = L[i]; if (it.tc !== null && it.tc !== undefined) { tool = it.tc; tcs++; continue; } const u = (it.t || '').toUpperCase(); if (!u) continue; let m; const re = /([A-Z])\s*(-?\d*\.?\d+)/g;
    while ((m = re.exec(u))) { const k = m[1], v = +m[2]; if (k === 'G') { if (v === 20) inch = true; else if (v === 21) inch = false; else if (v >= 54 && v <= 59 && Number.isInteger(v)) wcs = 'G' + v; else if ([0, 1, 2, 3].includes(v)) mode = v; } else if (k === 'F') F = v; else if (k === 'S') S = v; else if (k === 'M') { if (v === 3 || v === 4) spin = 'M' + v; else if (v === 5 || v === 30 || v === 2) spin = ''; else if (v === 7 || v === 8) cool = 'M' + v; else if (v === 9) cool = ''; } else if (k === 'T') tool = v; } }
  let at = null; for (const q of P.pts) { if (q.li >= li) break; at = q.p; } const fst = P.pts.find(q => q.li >= li);
  return { li, ln: lnOf(L, li), inch, wcs, F, S, spin, cool, mode, tool, tcs, at, first: !at && fst ? fst.p : null, zs: Math.max(P.mx[2], at ? at[2] + 2 : 0), pct: P.t ? Math.round(100 * (P.cum[Math.max(0, li - 1)] || 0) / P.t) : 0, rest: Math.max(0, P.t - (P.cum[Math.max(0, li - 1)] || 0)) };
}
const fromInfo = (P, Q) => trf('Ligne {n} sur {m} · déjà fait {a} (≈ {p} %) · reste {r}', { n: Q.ln, m: lnOf(P.L, P.L.length - 1), a: fmtT(P.t - Q.rest), p: Q.pct, r: fmtT(Q.rest) });
function fromTimeIdx(v) { const P = progInfo(), a = String(v || '').trim().split(/[:h ]+/).filter(Boolean).map(x => +x.replace(',', '.')); if (!a.length || a.some(x => !isFinite(x))) return -1; const t = a.reduce((s, x) => s * 60 + x, 0) * (a.length === 1 ? 60 : 1); /* un seul nombre : minutes */ for (let i = 0; i < P.L.length; i++) if ((P.cum[i] || 0) >= t) return i; return P.L.length - 1; }
function fromLive(li) { /* 1.686 : curseur de reprise : mise à jour sans reconstruire la carte (le curseur resterait sinon bloqué pendant le glissement) */ const P = progInfo(); li = Math.max(0, Math.min(P.L.length - 1, li | 0)); const Q = resumePlan(li); U.fromLn = Q.ln; U.fromLi = li;
  const set = (sel, f) => { const e = q(sel); if (e) f(e); }; set('[data-c=fromLn]', e => { e.value = Q.ln; }); set('[data-c=fromT]', e => { if (document.activeElement !== e) e.value = fmtT(P.t - Q.rest); }); set('[data-c=fromSl]', e => { if (+e.value !== li) e.value = li; }); set('#cncFromInfo', e => { e.textContent = fromInfo(P, Q); }); set('#cncFromCode', e => { e.textContent = (P.L[li] && (P.L[li].raw || P.L[li].t)) || ''; });
  if (typeof rvReq === 'function') rvReq(); }
function resumeIdx(ln) { const L = progInfo().L; ln = Math.max(1, Math.round(+ln || 1)); for (let i = 0; i < L.length; i++) if (lnOf(L, i) >= ln) return i; return L.length - 1; }
function resumeCard() { // carte « reprendre » dans l'étape Lancer
  if (K.prog || !conn()) return ''; const P = progInfo(); if (!P.has || !P.L.length) return '';
  const R = K.resume && K.resume.sig === P.sig ? K.resume : null;
  if (!R && !U.fromOpen) return '<div class="cnc-card2"><div class="cnc-row"><button class="cnc-btn sm" data-c="fromOpen" title="Reprendre un usinage interrompu, ou ne faire que la fin du programme">⤼ Démarrer à partir d’une ligne…</button></div></div>';
  const li = U.fromLi != null && lnOf(P.L, U.fromLi) === U.fromLn ? U.fromLi : resumeIdx(U.fromLn || (R ? lnOf(P.L, R.li) : 1)), Q = resumePlan(li), f = v => f2(v, 2), mm = Q.inch ? ' (fichier en pouces, cotes converties)' : '';
  const tl = Q.tool ? tName(Q.tool) : '', ok = canStart();
  return '<div class="cnc-card2"><div class="cnc-box ' + (R ? 'warn' : '') + '" style="margin:0"><b class="t">' + (R ? '⤼ Reprendre là où l’usinage s’est arrêté' : '⤼ Démarrer à partir d’une ligne') + '</b>' +
    (R ? '<span class="cnc-s">' + ({ alarm: 'Alarme' + (K.alarm && K.alarm.n ? ' ' + K.alarm.n : ''), 'arrêt': 'Bouton Arrêt', off: 'Liaison coupée' }[R.why] || esc(R.why)) + ', pendant la ligne <b>' + lnOf(P.L, R.li) + '</b>. COPO reprend au début de ce mouvement.</span>' : '') +
    '<div class="cnc-row" style="margin:6px 0;gap:6px;align-items:center"><span class="cnc-s">Ligne</span><input type="number" min="1" max="' + lnOf(P.L, P.L.length - 1) + '" value="' + Q.ln + '" data-c="fromLn" style="width:90px"><span class="cnc-s">ou temps</span><input type="text" inputmode="numeric" value="' + fmtT(P.t - Q.rest) + '" data-c="fromT" style="width:70px" title="Temps d’usinage déjà fait (min:s ou h:min:s), comme sur la barre d’avancement"></div>' +
    '<input type="range" class="cnc-from" min="0" max="' + (P.L.length - 1) + '" value="' + li + '" data-c="fromSl" aria-label="Point de reprise" title="Glissez : le point de reprise se déplace sur la pièce dans la vue 3D">' +
    '<div class="cnc-s cnc-m" id="cncFromInfo" data-notr>' + fromInfo(P, Q) + '</div>' +
    '<code class="cnc-s" id="cncFromCode" style="display:block;margin-bottom:6px">' + esc((P.L[li] && (P.L[li].raw || P.L[li].t)) || '') + '</code>' +
    '<ol class="cnc-s" style="margin:0 0 6px;padding-left:18px;line-height:1.5">' +
    (tl ? '<li>Vérifiez que la fraise montée est bien <b>' + esc(tl) + '</b>' + (Q.tcs ? ' (après ' + Q.tcs + ' changement(s) d’outil)' : '') + ', et que le zéro Z est toujours bon.</li>' : '') +
    (limOn() ? '<li>Après une alarme de fin de course, refaites d’abord la prise d’origine (⌂) : l’origine pièce est gardée par la carte.</li>' : '') +
    '<li>Montée à Z ' + f(Q.zs) + ', ' + (Q.spin ? (CF.m3 ? 'broche ' + Q.spin + ' S' + Q.S + ' et 3 s d’attente, ' : 'allumez la défonceuse avant (le programme envoie ' + Q.spin + '), ') : '') + 'puis au-dessus de X ' + f((Q.at || Q.first || [0, 0])[0]) + ' Y ' + f((Q.at || Q.first || [0, 0])[1]) + mm + '.</li>' +
    (Q.at ? '<li>Descente lente à Z ' + f(Q.at[2]) + ', là où était la fraise au début de ce mouvement.</li>' : '') +
    '<li>Le programme continue à partir de cette ligne' + (Q.F ? ', avance F' + Q.F : '') + '.</li></ol>' +
    '<div class="cnc-row" style="gap:6px"><button class="cnc-btn pri' + (ok && R ? ' cnc-next' : '') + '" data-c="fromGo" ' + (ok ? '' : 'disabled') + '>▶ Reprendre à la ligne ' + Q.ln + '</button><button class="cnc-btn sm" data-c="fromClose">' + (R ? 'Oublier' : 'Fermer') + '</button></div>' +
    (ok ? '' : '<p class="cnc-s cnc-m" style="margin:5px 0 0">La machine doit être à l’arrêt, déverrouillée, l’origine faite, avec des parcours à jour.</p>') + '</div></div>';
}
async function progFrom(li) {
  if (!canStart()) { say('La machine doit être prête (à l’arrêt) avec des parcours à jour.'); return; }
  const P = progInfo(), Q = resumePlan(li), u = v => n3(v), at = Q.at || Q.first; K.finished = false; K.trail = []; K.pts = P.pts; K.tool = Q.tool;
  K.doneK = -1; K.trail0 = 0; for (let k = 0; k < P.pts.length && P.pts[k].li < li; k++) K.doneK = k;
  const pre = ['G21', 'G90']; if (Q.wcs) pre.push(Q.wcs); pre.push('G0 Z' + u(Q.zs)); if (Q.spin) { pre.push(Q.spin + ' S' + Q.S); pre.push('G4 P3'); } if (Q.cool) pre.push(Q.cool);
  if (at) { pre.push('G0 X' + u(at[0]) + ' Y' + u(at[1])); if (Q.at) pre.push('G1 Z' + u(Q.at[2]) + ' F' + Math.max(50, Math.round((Q.F || 600) * (Q.inch ? 25.4 : 1) * 0.5))); }
  if (Q.inch) pre.push('G20'); if (Q.F) pre.push('F' + Q.F); // F seul : avance rétablie sans mouvement
  const L = P.L.slice(), it0 = L[li], u0 = ((it0 && it0.t) || '').toUpperCase(); if (it0 && /[XYZ]/.test(u0) && !/G0*[0-3](?![\d.])/.test(u0)) L[li] = { ...it0, t: 'G' + Q.mode + ' ' + it0.t }; // ligne modale : on y remet le mode (G0, G1, G2, G3) d'avant
  K.prog = { L, i: li, acked: li, moved: true, tcSeen: true, all: false, tc: null, err: null, t0: Date.now(), cum: P.cum, tot: P.t, ext: !!P.ext };
  const G = K.prog; K.resume = null; U.fromOpen = false; ovRender();
  log('— Reprise à la ligne ' + Q.ln + ' : ' + pre.join(' | ') + ' —', 'm'); U.vol = 4;
  for (const l of pre) enqueue(l, e => { if (e && /^error/.test(e) && K.prog === G) { log('Reprise refusée : ' + l + ' → ' + e, 'e'); progAbort('erreur de reprise'); } }, false);
  ui(); progFeed();
}
function pause() { if (K.st === 'Run' || K.st === 'Jog' || K.st === 'Home') { K.uHold = true; rt('!'); } }
function stopAll() {
  if (!K.T) return; log('> ! puis remise à zéro (0x18)', 'e'); if (K.mute) say('La machine ne répond pas : arrêtez-la avec son bouton d’arrêt.'); const wasProg = !!K.prog; jogging = null;
  rt('!'); if (K.prog) progAbort('arrêt'); flush('stop', false); tcClose(); K.spOff = false;
  /* 1.691 : remise à zéro seulement une fois la machine immobile (pause terminée « Hold:0 », ou prête), 2 s au plus.
     Une remise à zéro pendant le freinage fait perdre la position (alarme 3 : « refaites la prise d'origine »). Prise d'origine en cours : tout de suite. */
  const t0 = Date.now(), T = K.T; K.qT0 = 0; T.write('?');
  const go = () => { if (K.T !== T) return; const still = K.sub === 'Hold:0' || K.st === 'Idle' || K.st === 'Alarm' || K.st === 'Check' || K.st === 'Sleep', late = Date.now() - t0 > 2000;
    if (still || late || K.st === 'Home' || K.mute) { if (late && !still) log('— La machine ne s’est pas immobilisée en 2 s : remise à zéro quand même —', 'e'); rt('\x18'); } else setTimeout(go, 40); };
  setTimeout(go, 120);
  K.busy = ''; ui();
}

/* ---------------- changement d'outil ---------------- */
async function tcStart() {
  const P = K.prog; if (!P || !P.tc) return; U.vol = 4; ui();
  try { await waitIdle(); await cmd('M5'); await waitIdle(); /* aucun mouvement ajouté : la fraise reste où le programme l'a laissée (« Fin de chaque outil » de la machine) */ } catch (e) { return; }
  if (K.prog !== P) return; P.tc.ready = true; tcRender();
}
const tcSafeZ = tc => tc && K.prog && K.prog.ext ? Math.max(tc.zb !== undefined && tc.zb > -1e8 ? tc.zb : 0, +S.machine.safeZ || 5) : (+S.machine.safeZ || 5) + stockO().oz; // fichier : la hauteur où il était avant le M6
async function tcResume() {
  const P = K.prog; if (!P || !P.tc) return; const sz = tcSafeZ(P.tc); K.tool = P.tc.tool; P.tc = null; tcClose(); K.trail0 = Math.max(0, K.doneK); /* nouvelle fraise : le tracé gris des parcours précédents s'efface */
  P.lift = true; /* 1.624 : aucune ligne du programme avant la fin de la remontée (sinon le G0 Z arrivait au milieu d'une passe : passe usinée en l'air, ou déplacement X Y au ras du brut) */
  let F = 0; for (let j = Math.min(P.i, P.L.length) - 1; j >= 0 && !F; j--) { const m = /F\s*([\d.]+)/i.exec((P.L[j] && P.L[j].t) || ''); if (m && !/^\s*G0*(38|4)\b/i.test(P.L[j].t)) F = +m[1]; } /* 1.625 : avance du programme rétablie (le palpage l'avait changée) */
  let ok = true; try { await seq(['G90', 'G0 Z' + n3(sz)].concat(F > 0 ? ['F' + n3(F)] : [])); } catch { ok = false; } P.lift = false;
  if (!ok || K.prog !== P) { if (K.prog === P) progAbort('remontée impossible après le changement d’outil'); say('La remontée après le changement d’outil n’a pas pu se faire : usinage arrêté. Vérifiez la machine, puis « Reprendre à la ligne… ».'); ui(); return; } /* 1.625 : avant, le programme continuait quand même */
  ui(); progFeed();
}
function tcRender() { const el = q('#cncTc'); if (el) el.remove(); if (K.prog && K.prog.tc && !K.prog.tc.shown) { K.prog.tc.shown = true; U.fTop = true; U.floatMin = false; const rv = q('#rv3'); if (rv) rv.classList.remove('cnc-fmin'); } if (curTab === 'usiner') ovRender(); }
function tcClose() { const el = q('#cncTc'); if (el) el.remove(); }

/* ---------------- interface : onglet et panneau ---------------- */
let pane, scroll, ctl, tabBtn, ov;
function build() {
  const tabs = q('.panel .tabs'); if (!tabs || q('[data-tab="usiner"]', tabs)) return;
  tabBtn = document.createElement('button'); tabBtn.setAttribute('role', 'tab'); tabBtn.dataset.tab = 'usiner'; tabBtn.setAttribute('aria-selected', 'false');
  tabBtn.innerHTML = '<i aria-hidden="true">6</i><span>Usiner</span><span class="cnc-tdot"></span>'; tabBtn.onclick = () => setTab('usiner'); tabs.appendChild(tabBtn);
  pane = document.createElement('div'); pane.className = 'pane cnc-pane'; pane.dataset.pane = 'usiner'; pane.hidden = true; pane.innerHTML = '<div id="cncScroll"></div><div id="cncCtl"></div><div id="cncDr"></div>';
  q('.panel').appendChild(pane); scroll = q('#cncScroll'); ctl = q('#cncCtl');
  ov = document.createElement('div'); ov.id = 'cncOv'; ov.hidden = true; q('#rv3').appendChild(ov);
  extInp = document.createElement('input'); extInp.type = 'file'; extInp.accept = '.nc,.gcode,.ngc,.tap'; extInp.hidden = true; extInp.onchange = () => { extLoad(extInp.files[0]); extInp.value = ''; }; document.body.appendChild(extInp);
  pane.addEventListener('click', onClick); document.body.addEventListener('click', e => { if (e.target.closest('#cncTc,.cnc-modal,#cncOv')) onClick(e); });
  pane.addEventListener('change', onChange); document.body.addEventListener('input', e => { const t = e.target; if (t.dataset && t.dataset.c === 'fromSl' && t.closest('#cncOv,#cncFloat,.cnc-pane,body')) fromLive(+t.value); }); document.body.addEventListener('change', e => { if (e.target.closest('#cncTc,.cnc-modal,#cncOv')) onChange(e); });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'cncWsHost') { e.preventDefault(); connect('ws', e.target.value); } });
  document.addEventListener('click', e => { if (U.conOpen && !e.target.closest('.cnc-cwrap')) { U.conOpen = false; topRender(); } });
  tabVis(); ctlRender();
}
function tabVis() { if (tabBtn) tabBtn.hidden = !CF.on; if (!CF.on && curTab === 'usiner') setTab('parcours'); }
window.cncGridImport = (fit, then) => { const f = document.createElement('input'); f.type = 'file'; f.accept = '.csv,.txt,.xyz,.asc,.probe,.log,.pts'; f.onchange = async () => { const x = f.files[0]; if (!x) return; const g = gpImport(await x.text(), x.name.replace(/\.[^.]+$/, ''), fit); if (g && then) then(g); }; f.click(); };
/* 1.741 (issue 114) : réglages de la carte pour Projet › Machine (« Lire depuis la machine ») : $110-$112 vitesses maxi, $130-$132 courses. */
window.cncReadMachine = async () => { if (!conn()) return null; if (K.st === 'Idle' && !K.prog && !K.busy) { try { await cmd('$$', true); } catch { } } return { set: { ...K.set }, fluid: !!K.fluid, ctrl: K.ctrl || '', name: K.name || '' }; };
window.cncSim = () => K.sim; // 1.789 : machine simulée (essais)
window.cncState = () => ({ st: K.st, busy: K.busy, conn: conn(), moving: moving(), prog: !!K.prog, wsz: !!K.ws.z, kind: K.kind, sim: !!K.sim, log: LOG.slice(-6).map(x => x.t), simZ: K.sim ? { wco: K.sim.wco.slice(), table: K.sim.table, top: K.sim.top, PL: K.sim.PL } : null }); /* état lu par les tests */
window.cncOpenGcode = () => { if (curTab !== 'usiner' && tabBtn) tabBtn.click(); if (K.prog) { toast(tr('Usinage en cours.')); return; } if (extInp) extInp.click(); };
window.cncCleanTrail = () => { if (K.prog) { K.trail0 = Math.max(0, K.doneK); K.trail = []; view3d(); ovRender(); return; } /* pendant l'usinage : le tracé repart d'ici */ K.doneTps = new Set(); K.pts = null; K.doneK = -1; K.trail0 = 0; K.trail = []; K.finished = false; view3d(); ovRender(); };
window.cncOnTab = t => {
  if (!tabBtn) return; const on = t === 'usiner', rv = q('#rv3'); document.body.classList.toggle('tab-usiner', on);
  const cb = document.getElementById('cncClean'); if (cb) cb.hidden = !on; // balai à côté de « Tout voir », seulement dans l'onglet Usiner
  const drawBtn = v => { const b = document.querySelector('[data-act="rvDraw"]'); if (b) b.setAttribute('aria-pressed', v); };
  if (on) { if (U.prevDraw === undefined) { U.prevDraw = RV.showDraw; RV.showDraw = false; drawBtn(false); } /* dessin caché par défaut dans l'onglet Usiner */ if (!U.prevViews) U.prevViews = { d2: VIEWS.d2, d3: VIEWS.d3 }; VIEWS.d2 = false; VIEWS.d3 = true; viewsApply(); RV.showTp = true; rv.classList.add('cnc-on'); if (U.floatMin === undefined && rv.getBoundingClientRect().width < 700) U.floatMin = true; /* 1.738 (audit) : vue étroite (petit portable) : panneau Données replié au départ, il couvrait presque toute la vue */ rv.classList.toggle('cnc-fmin', !!U.floatMin); setTimeout(() => { if (typeof rvFit === 'function') rvFit(true); rvReq(); }, 60); ov.hidden = false; PI_ = null; ui(); }
  else if (U.prevDraw !== undefined) { RV.showDraw = U.prevDraw; U.prevDraw = undefined; drawBtn(RV.showDraw); rvReq(); }
  if (!on && U.prevViews) { VIEWS.d2 = U.prevViews.d2; VIEWS.d3 = U.prevViews.d3; U.prevViews = null; viewsApply(); rv.classList.remove('cnc-on'); ov.hidden = true; }
};
/* machine connectée : l'écran (et donc l'ordinateur) ne se met pas en veille, sinon l'envoi du G-code s'arrête ; le navigateur relâche ce verrou quand l'onglet est caché, on le reprend au retour */
let wakeL = null, wakeP = false;
function wakeSync() { const want = !!K.T; if (!('wakeLock' in navigator)) return; if (want && !wakeL && !wakeP && document.visibilityState === 'visible') { wakeP = true; navigator.wakeLock.request('screen').then(l => { wakeP = false; if (!K.T) { l.release().catch(() => {}); return; } wakeL = l; l.addEventListener('release', () => { if (wakeL === l) wakeL = null; }); }).catch(() => { wakeP = false; }); } else if (!want && wakeL) { const l = wakeL; wakeL = null; l.release().catch(() => {}); } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wakeSync(); });
function ui() { wakeSync(); if (!pane) return; tabBtn.classList.toggle('cnc-conn', !!K.T && K.st !== 'Alarm'); tabBtn.classList.toggle('cnc-alarm', K.st === 'Alarm'); if (curTab === 'usiner') { topRender(); drRender(); if (U.aVisSig !== aVis()) { U.aVisSig = aVis(); ctlRender(); } /* 1.707 : rangée de l'axe rotatif selon le type de projet */ } tcRender(); live(); }

function stat() { return {
  s1: conn() ? 'done' : '',
  s2: !conn() ? '' : K.lostPos ? 'redo' : (K.homed || K.homeSkip) ? (K.homed || !limOn() ? 'done' : 'redo') : '',
  s3: K.prog && K.prog.tc ? 'redo' : K.originLost ? 'redo' : allSet() ? 'done' : '',
  s4: K.prog ? 'cur' : K.finished ? 'done' : '' }; }
function vol(n, title, st, sum, body) { const open = U.vol === n; if (open && !st) st = 'cur'; return '<section class="cnc-vol' + (open ? ' open' : '') + '"><header data-c="vol" data-n="' + n + '"><span class="cnc-dot ' + st + '"></span><span class="cnc-vn">' + n + '</span><span class="cnc-vt">' + title + '</span><span class="cnc-vs">' + sum + '</span><span class="cnc-chev">▼</span></header>' + (open ? '<div class="cnc-vb">' + body + '</div>' : '') + '</section>'; }
const chk = (g, k, label) => '<label class="cnc-chk"><input type="checkbox" data-u="' + g + '.' + k + '" ' + (U[g][k] ? 'checked' : '') + '><span>' + label + '</span></label>';

function panel() {
  const box = q('#cncVols'); if (!box || curTab !== 'usiner') return; const fl = q('#cncFloat'), sc = fl ? fl.scrollTop : 0, st = stat();
  { box.innerHTML = liteBody(); if (fl) fl.scrollTop = sc; live(); return; }
  let h = '';
  // 1 connexion
  let b1;
  if (!K.T) b1 = '<p class="cnc-s" style="margin-top:0">Cliquez sur <b>🔌 Connecter</b> en haut du panneau Usiner : USB ou machine simulée pour essayer.</p><div class="cnc-box info"><b class="t">Avant de connecter</b><ul><li>La machine est sous tension, le câble USB branché.</li><li>Aucun autre logiciel n’utilise la machine (UGS, gSender, Candle…).</li><li>Navigateur : Chrome, Edge, Opera, Vivaldi ou Firefox 151+ sur ordinateur (pas Safari). Il demande d’autoriser le port la première fois.</li></ul></div>';
  else b1 = '<div class="cnc-kv"><span>Contrôleur</span><span><b>' + esc(K.ctrl || '…') + '</b></span><span>Liaison</span><span>' + esc(K.name) + '</span><span>Fins de course</span><span>' + (limOn() ? 'oui' : 'non') + '</span>' + (K.set[130] ? '<span>Course</span><span>' + K.set[130] + ' × ' + K.set[131] + ' × ' + K.set[132] + ' mm</span>' : '') + '</div>';
  h += vol(1, 'Connexion', st.s1, K.T ? (K.st === 'Conn' ? 'Connexion…' : '<span style="color:var(--v-ok)">●</span> ' + esc(K.ctrl || 'Connectée')) : '○ Non connectée', b1);
  // 2 origine machine
  let b2 = '';
  if (!conn()) b2 = '<p class="cnc-m">Connectez d’abord la machine.</p>';
  else {
    if (limOn()) {
      if (K.lostPos) b2 += '<div class="cnc-box warn"><b class="t">Refaites la prise d’origine</b>La position de la machine n’est plus sûre. Votre <b>origine pièce est conservée</b> : la prise d’origine la retrouve exactement.</div>';
      if (!K.homed) { b2 += '<p class="cnc-s">La prise d’origine envoie chaque axe sur son capteur de fin de course : la machine sait ensuite exactement où elle est.</p><div class="cnc-lbl">À vérifier avant</div>' + chk('pre', 'a', 'Rien ne gêne sur la table ni le long des axes') + chk('pre', 'b', 'La fraise est au-dessus de la pièce, pas dedans') + chk('pre', 'c', 'Ma main est près de l’arrêt d’urgence') +
        '<button class="cnc-btn pri big" style="margin-top:7px" data-c="home" ' + (['a', 'b', 'c'].every(k => U.pre[k]) && !moving() ? '' : 'disabled') + '>⌂ Prise d’origine (tous les axes)</button>' +
        '<div class="cnc-row cnc-s" style="margin-top:7px"><span class="cnc-m">Un seul axe :</span>' + AX.map(a => '<button class="cnc-btn sm" data-c="homeAx" data-a="' + a + '" ' + ((K.fluid || K.hal) && !moving() ? '' : 'disabled') + '>' + a.toUpperCase() + '</button>').join('') + (K.fluid || K.hal ? '' : '<span class="cnc-m">(pas avec GRBL 1.1)</span>') + '</div>' +
        (K.busy === 'home' || K.st === 'Home' ? '<p class="cnc-m">Prise d’origine en cours… <b>Échap</b> ou ■ Arrêt pour stopper.</p>' : '') +
        '<p class="cnc-s" style="margin:8px 0 0"><button class="cnc-btn lnk" data-c="unlock">Déverrouiller sans prise d’origine ($X)</button> <span class="cnc-m">– déconseillé</span><br><button class="cnc-btn lnk" data-c="noLim">Ma machine n’a pas de fins de course</button></p>'; }
    } else if (!K.homeSkip) b2 += '<div class="cnc-box info"><b class="t">Pas de fins de course</b>Pas de prise d’origine automatique : le point de départ de la machine est sa position à la mise sous tension.</div><button class="cnc-btn pri big" data-c="skipHome">Continuer</button>';
    if (limOn() && K.homeSkip && !K.homed && !K.lostPos) b2 += '<button class="cnc-btn pri" data-c="home" ' + (moving() || K.prog ? 'disabled' : '') + '>⌂ Prise d’origine</button>';
    if (limOn() && K.homed) b2 += '<div class="cnc-row wrap" style="margin-bottom:4px"><button class="cnc-btn pri" data-c="home" ' + (moving() || K.prog ? 'disabled' : '') + '>⌂ Prise d’origine</button>' + ((K.fluid || K.hal) ? AX.map(a => '<button class="cnc-btn sm" data-c="homeAx" data-a="' + a + '" ' + (moving() || K.prog ? 'disabled' : '') + '>' + a.toUpperCase() + '</button>').join('') : '') + '</div>';
    if ((K.homed || K.homeSkip) && !K.lostPos) b2 += '<div class="cnc-box ok"><b class="t">✓ ' + (K.homed ? 'Origine machine faite' : 'Étape passée') + '</b>' + (K.homed ? 'La machine connaît sa position. Le bouton ci-dessus la refait si besoin.' : 'Sans prise d’origine, la zone de travail ne peut pas être vérifiée.') + '</div><div class="cnc-lbl">Maintenant, fixez votre pièce</div>' +
      chk('fix', 'a', 'La pièce est bridée (brides, vis ou adhésif double face) et ne bouge pas') + chk('fix', 'b', 'Les brides sont hors de la zone usinée et du passage de la broche') + chk('fix', 'c', 'La pièce est à plat, sans copeaux dessous') +
      '<button class="cnc-btn pri big" style="margin-top:7px" data-c="fixed" ' + (['a', 'b', 'c'].every(k => U.fix[k]) ? '' : 'disabled') + '>Ma pièce est fixée →</button>';
  }
  h += vol(2, 'Origine machine', st.s2, !conn() ? '' : K.lostPos ? 'À refaire' : K.homed ? '✓ Faite' : !limOn() && K.homeSkip ? 'Pas de fins de course' : K.homeSkip ? 'Déverrouillée sans origine' : 'À faire', b2);
  h += vol(3, 'Origine pièce', st.s3, allSet() ? '✓ X Y Z définis' : AX.filter(a => K.ws[a]).map(a => a.toUpperCase()).join(' ') || 'À faire', originBody());
  h += vol(4, 'Usinage', st.s4, K.prog ? (K.prog.tc ? 'Changement d’outil' : K.st === 'Hold' ? 'En pause' : 'En cours…') : K.finished ? '✓ Terminé' : '', launchBody());
  box.innerHTML = h; if (fl) fl.scrollTop = sc; conRender(); live();
}
/* ---------------- aide : étape suivante et contrôle au démarrage ---------------- */
function nextStep() {
  const boot = K.st === 'Alarm' && !K.alarm && limOn() && !K.homed; // verrouillage normal au démarrage
  if (!CF.guide || (K.st === 'Alarm' && !boot) || K.st === 'Door' || K.st === 'Conn') return null; const P = K.prog;
  if (P) { if (!P.tc) return null; const kb = x => '<span class="cnc-kb">' + x + '</span>', X = '<b class="cx">X</b>', Y = '<b class="cy">Y</b>', Z = '<b class="cz">Z</b>';
    if (!P.tc.ready || !tcMounted(P)) return { n: 5, t: 'Changement d’outil : montez la fraise demandée, puis cochez <b>1.</b> dans la carte « Changement d’outil ».' };
    if (!P.tc.probed) return { n: 5, img: zSvg(), t: 'Changement d’outil, <b>zéro Z seulement</b> : amenez la fraise au-dessus de la pièce avec ' + kb(X + '−') + kb(X + '+') + kb(Y + '+') + kb(Y + '−') + ', approchez du dessus avec ' + kb(Z + '−') + ', puis ' + kb('Zéro Z ici') + ' (ou le capteur). Ne refaites pas X et Y.', sel: '#cncCtl [data-j="-1,0,0"], #cncCtl [data-j="1,0,0"], #cncCtl [data-j="0,1,0"], #cncCtl [data-j="0,-1,0"], #cncCtl [data-j="0,0,-1"]' };
    return { n: 5, t: 'Zéro Z refait : <b>▶ Reprendre l’usinage</b>.', sel: '#cncFloat [data-c=tcResume]' }; }
  if (!K.T) return { n: 1, t: 'Connectez la machine : <b>Connecter</b> (USB, Wi-Fi pour FluidNC, ou machine simulée pour essayer).', btn: '<button class="cnc-btn sm" data-c="drivers">Pilotes USB</button>', sel: '#cncScroll [data-c=conMenu]' };
  if (limOn() && !K.homed && !K.homeSkip) return { n: 2, t: 'Faites la <b>prise d’origine machine</b>. Avant : rien sur la table, fraise au-dessus de la pièce.', sel: '.cnc-top [data-c=home]' };
  if (!K.pieceFixed) return { n: 3, t: K.flipTodo ? flipHead() + flipTxt().replace(/^R/, 'r') + ' Bridez-la de nouveau, à plat (schéma à droite).' : 'Fixez la pièce : bridée, à plat, brides hors du trajet de l’outil.', btn: '<button class="cnc-btn sm pri" data-c="fixed">C’est fait</button>' };
  if (!allSet()) { const m = AX.filter(a => !K.ws[a]).map(a => a.toUpperCase()).join(' '), kb = x => '<span class="cnc-kb">' + x + '</span>', X = '<b class="cx">X</b>', Y = '<b class="cy">Y</b>', Z = '<b class="cz">Z</b>', ol = '<b>' + (EXT ? esc(tr(originLabel(S.stock))) + ', X0 Y0 du fichier' : esc(tr(originLabel(S.stock)))) + '</b>';
    if ((!K.ws.x || !K.ws.y) && savedOk()) { return { n: 4, t: 'Origine pièce de la dernière fois trouvée dans la machine. Même pièce en place : gardez-la. Sinon, faites une nouvelle origine avec les flèches.', btn: '<button class="cnc-btn sm pri" data-c="keepG54">Garder X Y Z</button> <button class="cnc-btn sm" data-c="keepXY">Garder X Y, refaire Z</button>' }; }
    if (!K.ws.x || !K.ws.y) return { n: 4, img: origSvg(), t: 'Origine pièce (' + m + ' à faire). <b>① X Y</b> : amenez la fraise au-dessus de l’origine du projet (' + ol + ') avec ' + kb(X + '−') + kb(X + '+') + kb(Y + '+') + kb(Y + '−') + ', puis ' + kb(X + Y + '0 ici') + '. <b>② Z</b> ensuite.', sel: '#cncCtl [data-j="-1,0,0"], #cncCtl [data-j="1,0,0"], #cncCtl [data-j="0,1,0"], #cncCtl [data-j="0,-1,0"], #cncScroll .cnc-icons [data-c=zeroAll]' };
    return { n: 4, img: zSvg(), t: 'Origine pièce (Z à faire). <b>② Z</b> : approchez la fraise du dessus de la pièce avec ' + kb(Z + '−') + ' (sans toucher), puis ' + kb('⌖ Palper') + ' : à la main ou avec le capteur.', sel: '#cncCtl [data-j="0,0,-1"], #cncScroll .cnc-icons [data-c=probeT]' }; }
  if (EXT) { const P = progInfo(); if (!P.has) return { n: 5, t: 'Aucun déplacement dans le fichier G-code.' }; if (!checks().every(c => c.ok)) return { n: 5, t: 'Le fichier G-code a des points à corriger (carte « 📄 » à droite).' }; return { n: 5, t: 'Tout est prêt : <b>▶ Démarrer</b>.', sel: '#cncCtl [data-c=start]' }; }
  if (S.tps.some(t => t.visible && t.stale)) return { n: 5, t: 'Des parcours ne sont pas à jour.', btn: '<button class="cnc-btn sm pri" data-act="tpRecalc">⟳ Recalculer</button>' };
  if (!progInfo().tps.length) return { n: 5, t: 'Aucun parcours visible à usiner (onglet Parcours).' };
  return { n: 5, t: 'Tout est prêt : <b>▶ Démarrer</b>.', sel: '#cncCtl [data-c=start]' };
}
function origSvg() { // pièce vue en perspective, origine du projet en rouge
  const st = S.stock, o = stockO(), w = +st.w || 1, hh = +st.h || 1, fx = Math.min(1, Math.max(0, o.ox / w)), fy = Math.min(1, Math.max(0, o.oy / hh)), bot = st.originZ === 'bottom';
  const P = (u, v, z) => [14 + u * 70 + v * 22, 52 - v * 20 - z * 14]; // u : X (0..1), v : Y (0..1), z : 0 dessous, 1 dessus
  const pt = a => a.map(n => n.toFixed(1)).join(','), top = [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], fr = [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)], rs = [P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1)];
  const O = P(fx, fy, bot ? 0 : 1), X1 = P(Math.min(1.25, fx + .3), fy, bot ? 0 : 1), Y1 = P(fx, Math.min(1.3, fy + .45), bot ? 0 : 1), Z1 = [O[0], O[1] - 17];
  return '<svg width="112" height="66" viewBox="0 0 112 66"><polygon points="' + fr.map(pt).join(' ') + '" fill="var(--stock)" stroke="var(--stock-edge)" opacity=".85"/><polygon points="' + rs.map(pt).join(' ') + '" fill="var(--stock)" stroke="var(--stock-edge)" opacity=".7"/><polygon points="' + top.map(pt).join(' ') + '" fill="var(--stock)" stroke="var(--stock-edge)"/>' +
    '<line x1="' + O[0] + '" y1="' + O[1] + '" x2="' + X1[0] + '" y2="' + X1[1] + '" stroke="#e5484d" stroke-width="2"/><line x1="' + O[0] + '" y1="' + O[1] + '" x2="' + Y1[0] + '" y2="' + Y1[1] + '" stroke="#2e9b5c" stroke-width="2"/><line x1="' + O[0] + '" y1="' + O[1] + '" x2="' + Z1[0] + '" y2="' + Z1[1] + '" stroke="#3e7be0" stroke-width="2"/>' +
    '<circle cx="' + O[0] + '" cy="' + O[1] + '" r="3.6" fill="#e5484d" stroke="#fff" stroke-width="1"/><text x="' + (O[0] + 4) + '" y="' + (O[1] - 4) + '" font-size="8" font-weight="700" fill="var(--ink)">0</text></svg>';
}
function zSvg() { // zéro Z : capteur sur la plaque, ou fraise sur la cale
  const pr = CF.probe && U.pmode === 'probe', sh = +CF.shim || 0;
  const tool = '<rect x="44" y="4" width="10" height="16" fill="#6b727c"/><rect x="46" y="20" width="6" height="' + (pr ? 20 : 24) + '" fill="#b4bac2" stroke="#4b5058" stroke-width=".6"/><path d="M46 26 l6 -3 M46 32 l6 -3 M46 38 l6 -3" stroke="#4b5058" stroke-width=".6"/>';
  const block = '<path d="M8 50 L70 50 L86 42 L24 42 Z" fill="var(--stock)" stroke="var(--stock-edge)"/><path d="M8 50 L8 62 L70 62 L70 50 Z" fill="var(--stock)" stroke="var(--stock-edge)" opacity=".85"/><path d="M70 50 L86 42 L86 54 L70 62 Z" fill="var(--stock)" stroke="var(--stock-edge)" opacity=".7"/>';
  const plate = pr ? '<path d="M36 44 L60 44 L66 41 L42 41 Z" fill="#c9ccd1" stroke="#555" stroke-width=".7"/><path d="M36 44 v3 h24 v-3 Z M60 44 L66 41 v3 L60 47 Z" fill="#a9adb4" stroke="#555" stroke-width=".7"/><path d="M60 46 q14 4 24 -10" stroke="#d9480f" stroke-width="1" fill="none"/><circle cx="84" cy="36" r="2" fill="#d9480f"/>' : (sh > 0 ? '<rect x="38" y="43.5" width="22" height="1.6" fill="#fff" stroke="#888" stroke-width=".4"/>' : '');
  const lbl = pr ? 'plaque ' + String(+CF.plate).replace('.', ',') + ' mm' : sh > 0 ? 'cale ' + String(sh).replace('.', ',') + ' mm' : 'touche ' + zWhere();
  return '<svg width="96" height="66" viewBox="0 0 96 66">' + block + plate + tool + '<path d="M60 8 v12" stroke="var(--danger)" stroke-width="2" marker-end="url(#cncAr2)"/><defs><marker id="cncAr2" markerWidth="5" markerHeight="5" refX="2.5" refY="2.5" orient="auto"><path d="M0 0 L5 2.5 L0 5 Z" fill="var(--danger)"/></marker></defs><text x="64" y="14" font-size="7.5" fill="var(--ink)">Z</text><text x="2" y="9" font-size="7.5" fill="var(--muted)">' + lbl + '</text></svg>';
}
function guideRender() {
  const el = q('#cncGuide'), ns = nextStep(); qa('.cnc-next').forEach(e => { if (e.closest('.cnc-modal') || e.dataset.hl) return; if (!ns || !ns.sel || !e.matches(ns.sel)) e.classList.remove('cnc-next'); });
  if (!el) return; if (!ns) { if (el.innerHTML) el.innerHTML = ''; el.className = ''; return; }
  const h = '<span class="cnc-gn">' + ns.n + '/5</span>' + (ns.img ? '<span class="cnc-gimg">' + ns.img + '</span>' : '') + '<span>' + ns.t + '</span>' + (ns.btn || '');
  if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; } el.className = 'cnc-box info';
  if (ns.sel) qa(ns.sel).forEach(t => { if (!t.disabled) t.classList.add('cnc-next'); });
}
const LA = () => LAUNCH.filter(l => l[0] !== 'probe' || CF.probe);
function brwBox() {
  const ok = 'serial' in navigator, Y = '<td style="color:var(--v-serial-yes)">✔</td>', N = '<td style="color:var(--v-serial-no)">✘</td>';
  const B = [['Google Chrome', 'Windows, macOS, Linux, ChromeOS', 1], ['Microsoft Edge', 'Windows, macOS, Linux', 1], ['Opera, Vivaldi', 'ordinateur', 1], ['Firefox 151 et plus', 'ordinateur ; autorisation demandée au premier branchement', 1], ['Chrome pour Android', 'tablette + câble USB OTG (non testé avec COPO)', 1], ['Safari', 'Mac, iPhone, iPad', 0], ['Firefox avant 151, Firefox Android, Samsung Internet', '', 0]];
  return '<div class="cnc-box ' + (ok ? 'info' : 'warn') + '" style="margin-top:0"><b class="t">1. Le bon navigateur ?</b>' +
    (ok ? 'Ce navigateur sait parler au port USB ✔. Si la fenêtre de choix du port s’ouvre mais reste vide, voir les pilotes plus bas.' : '<b>Ce navigateur ne sait pas parler au port USB</b> : la machine ne peut pas apparaître. Ouvrez COPO dans un navigateur de la liste ci-dessous.') +
    '<table class="cnc-set" style="margin-top:6px"><tr><th></th><th>Navigateur</th><th>Remarque</th></tr>' + B.map(b => '<tr>' + (b[2] ? Y : N) + '<td><b>' + b[0] + '</b></td><td>' + b[1] + '</td></tr>').join('') + '</table>' +
    '<small>Sur un ordinateur d’entreprise, l’accès USB peut être bloqué par l’administrateur (Firefox le coupe par défaut dans ce cas).</small></div><b class="t" style="display:block;margin:10px 0 4px">2. Le pilote USB ?</b>';
}
function driversOpen() { // pilotes USB des cartes courantes
  let el = q('#cncDrv'); if (!el) { el = document.createElement('div'); el.id = 'cncDrv'; el.className = 'cnc-modal'; el.addEventListener('mousedown', e => { if (e.target === el) el.remove(); }); document.body.appendChild(el); }
  const L = (u, t) => '<a href="' + u + '" target="_blank" rel="noopener">' + t + '</a>';
  const R = [
    ['CH340 / CH341 (WCH)', 'Arduino Uno et Nano « compatibles », cartes GRBL bon marché (CNC 3018…), beaucoup de cartes ESP32 / FluidNC', L('https://www.wch-ic.com/downloads/CH341SER_ZIP.html', 'Windows') + ' · ' + L('https://www.wch-ic.com/downloads/CH341SER_MAC_ZIP.html', 'macOS')],
    ['CH9102 / CH343 (WCH)', 'Cartes ESP32 récentes (FluidNC)', L('https://www.wch-ic.com/downloads/CH343SER_ZIP.html', 'Windows') + ' · ' + L('https://www.wch-ic.com/downloads/CH34XSER_MAC_ZIP.html', 'macOS')],
    ['CP2102 / CP2104 (Silicon Labs)', 'Cartes ESP32 « DevKit » et beaucoup de cartes FluidNC', L('https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers', 'Windows et macOS')],
    ['FT232 (FTDI)', 'Anciens Arduino, adaptateurs USB-série', L('https://ftdichip.com/drivers/vcp-drivers/', 'Windows et macOS')],
    ['Arduino officiel (ATmega16U2)', 'Arduino Uno / Mega d’origine', 'Inclus dans Windows 10 et 11 et macOS. Windows 7 : pilote fourni avec l’' + L('https://www.arduino.cc/en/software', 'IDE Arduino')],
    ['USB natif (STM32, ESP32-S3…)', 'Cartes grblHAL, FluidNC sur ESP32-S3', 'Rien à installer (Windows 10/11, macOS, Linux)']];
  el.innerHTML = '<div class="cnc-mb" style="width:min(820px,95vw)"><div class="cnc-mh"><h2>🔌 La machine n’apparaît pas dans la liste ?</h2><button class="cnc-btn sm" data-c="drvX">✕</button></div><div class="cnc-mbody">' +
    brwBox() + '<p>La carte de la machine communique par une petite <b>puce USB-série</b>. Si l’ordinateur n’a pas son <b>pilote</b>, le navigateur ne voit pas la machine. Windows 10/11 l’installe souvent tout seul, mais pas toujours.</p>' +
    '<div class="cnc-box info"><b class="t">Quelle puce ?</b><ul><li>Elle est écrite sur la carte, à côté de la prise USB (CH340G, CP2102, CH9102F, FT232RL…).</li><li>Windows : clic droit sur Démarrer › <b>Gestionnaire de périphériques</b>, machine branchée. Dans « Ports (COM et LPT) » : bien installé. Dans « Autres périphériques » avec un point d’exclamation : pilote manquant (le nom indique la puce).</li></ul></div>' +
    '<table class="cnc-set"><tr><th>Puce</th><th>Cartes courantes</th><th>Pilote officiel</th></tr>' + R.map(r => '<tr><td><b>' + r[0] + '</b></td><td>' + r[1] + '</td><td>' + r[2] + '</td></tr>').join('') + '</table>' +
    '<div class="cnc-box warn"><b class="t">Si ça ne marche toujours pas</b><ul><li><b>Câble USB</b> : certains câbles ne servent qu’à charger. Essayez-en un autre, de préférence court, sans rallonge ni hub.</li><li>Fermez les autres logiciels qui utilisent la machine (UGS, gSender, LightBurn, Candle, IDE Arduino…).</li><li>Après l’installation du pilote : débranchez et rebranchez la machine, puis rechargez COPO.</li><li>FluidNC peut aussi se piloter en Wi-Fi par son interface web (pas encore depuis COPO).</li></ul></div>' +
    '<div class="cnc-box' + (/Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) ? ' info' : '') + '"><b class="t">🐧 Linux</b>Les pilotes (CH340, CP2102, FTDI, Arduino) sont déjà dans le noyau : rien à installer. Mais trois réglages bloquent souvent l’accès :<ul>' +
      '<li><b>Droits sur le port</b> : ajoutez votre compte au groupe des ports série, puis fermez la session et reconnectez-vous :<br><code class="cnc-cmd">sudo usermod -aG dialout $USER</code> (Ubuntu, Debian, Mint, Fedora)<br><code class="cnc-cmd">sudo usermod -aG uucp $USER</code> (Arch, Manjaro)</li>' +
      '<li><b>brltty</b> (afficheur braille, installé d’office sur Ubuntu et Mint) s’empare des cartes CH340 : la machine apparaît dans <code>lsusb</code> mais pas comme port. Si vous n’utilisez pas d’afficheur braille :<br><code class="cnc-cmd">sudo apt remove brltty</code> puis débranchez et rebranchez la machine.</li>' +
      '<li><b>Chromium installé en « snap »</b> (Ubuntu) n’a pas accès à l’USB par défaut :<br><code class="cnc-cmd">sudo snap connect chromium:raw-usb</code> puis relancez Chromium. Ou installez Google Chrome (paquet .deb).</li>' +
      '<li><b>Vérifier</b>, machine branchée : <code class="cnc-cmd">ls /dev/ttyUSB* /dev/ttyACM*</code> doit afficher un port (<code>ttyUSB0</code> pour CH340, CP2102, FTDI ; <code>ttyACM0</code> pour un Arduino officiel ou une carte en USB natif). <code class="cnc-cmd">lsusb</code> montre la puce.</li></ul></div>' +
    '<p class="cnc-s cnc-m">Les liens ouvrent les pages officielles des fabricants (WCH, Silicon Labs, FTDI, Arduino).</p></div></div>';
}
/* 1.686 : porte de sécurité (ou barrière infrarouge) ouverte : état « Door » de GRBL, ou simple message de certaines cartes (TTC : « The safety door has been opened… ») (issue 102) */
function doorOpen(msg) { if (!K.T) return; K.doorT = Date.now(); let el = q('#cncDoor'); if (!el) { el = document.createElement('div'); el.id = 'cncDoor'; el.className = 'cnc-modal'; document.body.appendChild(el); }
  el.innerHTML = '<div class="cnc-mb" role="alertdialog" aria-labelledby="cncDoorH" style="width:min(480px,94vw)"><div class="cnc-mh"><h2 id="cncDoorH">⚠ Porte de sécurité ouverte</h2><button class="cnc-btn sm" data-c="doorX" title="Fermer">✕</button></div><div class="cnc-mbody">' +
    '<p style="margin-top:0">La machine signale la porte de sécurité ouverte, ou la barrière infrarouge coupée' + (K.prog ? ' : <b>l’usinage est suspendu par la machine</b>' : '') + '.</p>' +
    (msg ? '<code class="cnc-s" style="display:block;margin-bottom:8px">' + esc(msg) + '</code>' : '') +
    '<ol class="cnc-s" style="padding-left:18px;line-height:1.5"><li>Dégagez la zone de travail, ou fermez la porte.</li><li>' + (K.prog ? 'Puis « Reprendre » pour continuer l’usinage, ou « Arrêter l’usinage ».' : 'Puis « Reprendre ».') + '</li></ol>' +
    '<div class="cnc-row" style="gap:6px;justify-content:flex-end"><button class="cnc-btn pri" data-c="doorGo">▶ Reprendre</button>' + (K.prog ? '<button class="cnc-btn" data-c="doorStop">■ Arrêter l’usinage</button>' : '') + '<button class="cnc-btn sm" data-c="doorX">Fermer</button></div></div></div>';
  const b = el.querySelector('[data-c=doorGo]'); if (b) b.focus(); }
const doorClose = () => { const el = q('#cncDoor'); if (el) el.remove(); };
function startCheck() {
  let el = q('#cncStart'); if (!el) { el = document.createElement('div'); el.id = 'cncStart'; el.className = 'cnc-modal'; el.addEventListener('mousedown', e => { if (e.target === el) el.remove(); }); document.body.appendChild(el); }
  if (!U.scOpen) { U.launch = {}; U.scOpen = true; }
  const C = checks(), okC = C.every(c => c.ok), okL = LA().every(l => U.launch[l[0]]), P = progInfo();
  el.innerHTML = '<div class="cnc-mb" style="width:min(520px,94vw)"><div class="cnc-mh"><h2>▶ Avant de lancer</h2><button class="cnc-btn sm" data-c="scX">✕</button></div><div class="cnc-mbody">' +
    '<div class="cnc-s cnc-m" style="margin-bottom:6px">' + (P.ext ? '📄 ' + esc(EXT.name) : P.tps.length + ' parcours') + ' · ' + fmtT(P.t) + ' · ' + (new Set(P.tools)).size + ' outil(s)</div>' +
    '<div class="cnc-lbl" style="margin-top:0">Contrôles automatiques</div>' + ckHtml(C, true) +
    '<div class="cnc-lbl">À vérifier par vous</div>' + LA().map(l => '<label class="cnc-chk"><input type="checkbox" data-sc="' + l[0] + '" ' + (U.launch[l[0]] ? 'checked' : '') + '><span>' + l[1]() + '</span></label>').join('') +
    '<div class="cnc-row" style="justify-content:flex-end;margin-top:14px;gap:8px"><button class="cnc-btn" data-c="scX">Annuler</button><button class="cnc-btn pri' + (okC && okL ? ' cnc-next' : '') + '" data-c="scGo" ' + (okC && okL ? '' : 'disabled') + '>▶ Lancer l’usinage</button></div>' +
    (okC ? okL ? '' : '<p class="cnc-s cnc-m" style="margin:8px 0 0">Cochez chaque point de la liste « À vérifier par vous ».</p>' : '<p class="cnc-s" style="color:var(--danger);margin:8px 0 0">Corrigez d’abord les points en ✗ : le bouton qui clignote sous chacun mène au bon réglage.</p>') + '</div></div>';
}
function alarmBanner() { // alarmes en haut de la vue 3D
  if (K.T && K.mute) return '<div id="cncAlarm" role="alert" class="cnc-box err cnc-mute"><div><b>⚠ La machine ne répond plus</b> <span class="cnc-m" data-notr>(<span id="cncMuteT">' + K.mute + '</span> s)</span></div><div>' + (K.prog ? 'En plein usinage : les commandes de COPO, Pause et Arrêt compris, ne lui parviennent plus :' : 'Les commandes de COPO, Pause et Arrêt compris, ne lui parviennent plus :') + ' <b>arrêtez la machine avec son bouton d’arrêt ou l’arrêt d’urgence.</b></div>' +
    '<span class="cnc-s" style="display:block;margin-top:4px">Cause fréquente : parasites de la broche sur l’USB (carte figée). Ce qui aide : câble USB court et blindé avec une ferrite, machine et ordinateur sur la même prise, mise en veille de l’USB désactivée sur l’ordinateur. Ensuite : débranchez et rebranchez l’USB, reconnectez, puis « Reprendre là où l’usinage s’est arrêté ».</span>' +
    '<div class="cnc-row" style="margin-top:6px;gap:6px"><button class="cnc-btn sm" data-c="linkCut">Couper la liaison</button></div></div>';
  if (!conn()) return ''; let t = '', k = 'err'; if (CF.guide && K.st === 'Alarm' && !K.alarm && limOn() && !K.homed) return '';
  if (K.st === 'Alarm') { const n = K.alarm ? K.alarm.n : 0, needHome = [1, 3, 6, 7, 8, 9, 11].includes(n) || (!n && limOn() && !K.homed);
    t = '<b>⚠ Alarme' + (n ? ' ' + n : '') + '</b> — ' + esc(K.alarm ? K.alarm.t : limOn() ? 'Prise d’origine nécessaire au démarrage (normal).' : 'Machine verrouillée.') + (needHome && limOn() ? ' <span class="cnc-m">Utilisez « Prise d’origine machine » dans le panneau, ou déverrouillez.</span>' : '') + ' <button class="cnc-btn sm" data-c="unlock">Déverrouiller ($X)</button>'; }
  else if (K.st === 'Door') { k = 'warn'; t = '<b>Porte ouverte</b> — fermez la porte (ou le capteur) puis reprenez.'; }
  return t ? '<div id="cncAlarm" role="alert" class="cnc-box ' + k + '">' + t + '</div>' : '';
}
function flipSvg() { // schéma du retournement pour la face 2, vue isométrique comme les dessins de palpage
  const y = (S.stock.flip || 'x') === 'y', P = (ox, x, yy, z) => [+(ox + (x - yy) * 0.866).toFixed(1), +(120 - (x + yy) * 0.5 - z).toFixed(1)];
  const blk = (ox, n) => { const f = (pts, c) => '<path d="M' + pts.map(q => P(ox, ...q).join(' ')).join(' L') + ' Z" fill="' + c + '" stroke="#6b5418" stroke-width=".8" stroke-linejoin="round"/>', c = P(ox, 45, 25, 22);
    return f([[0, 0, 22], [90, 0, 22], [90, 50, 22], [0, 50, 22]], '#f6b20f') + f([[0, 0, 0], [90, 0, 0], [90, 0, 22], [0, 0, 22]], '#e8a20a') + f([[0, 0, 0], [0, 50, 0], [0, 50, 22], [0, 0, 22]], '#d39207') + '<text x="' + c[0] + '" y="' + (c[1] + 7) + '" font-size="20" font-weight="700" text-anchor="middle" fill="#5a4310">' + n + '</text>'; };
  const ax = y ? [P(30, 45, -22, 11), P(30, 45, 72, 11)] : [P(30, -22, 25, 11), P(30, 112, 25, 11)], m = y ? P(30, 45, 25, 11) : P(30, 45, 25, 11);
  const arc = y ? 'M' + (m[0] - 30) + ' ' + (m[1] - 20) + ' C' + (m[0] - 30) + ' ' + (m[1] - 52) + ' ' + (m[0] + 30) + ' ' + (m[1] - 52) + ' ' + (m[0] + 30) + ' ' + (m[1] - 20) : 'M' + (m[0] + 30) + ' ' + (m[1] - 22) + ' C' + (m[0] + 30) + ' ' + (m[1] - 56) + ' ' + (m[0] - 30) + ' ' + (m[1] - 56) + ' ' + (m[0] - 30) + ' ' + (m[1] - 22);
  return '<div class="cnc-illu"><svg width="100%" style="max-width:340px" viewBox="0 25 340 125"><defs><marker id="cncAr2" markerWidth="5" markerHeight="5" refX="2.5" refY="2.5" orient="auto"><path d="M0 0 L5 2.5 L0 5 Z" fill="#e5262c"/></marker></defs>' + blk(30, '1') +
    '<path d="M' + ax[0].join(' ') + ' L' + ax[1].join(' ') + '" stroke="#e8edf3" stroke-width="1.6" stroke-dasharray="5 4"/><text x="' + (ax[1][0] + 4) + '" y="' + (ax[1][1] - 4) + '" font-size="13" font-weight="700" fill="#e8edf3">' + (y ? 'Y' : 'X') + '</text>' +
    '<path d="' + arc + '" fill="none" stroke="#e5262c" stroke-width="3" marker-end="url(#cncAr2)"/>' + blk(222, '2') + '<path d="M160 66 L186 66" stroke="#e8edf3" stroke-width="2.4" marker-end="url(#cncAr2)"/></svg></div>';
}
const flipHead = () => K.flipTodo === 'f2' ? 'Face 2 : ' : K.flipTodo === 'f1' ? 'Retour à la face 1 : ' : 'Face 1 terminée : ';
const flipTxt = () => (S.stock.flip || 'x') === 'y' ? 'Retournez la pièce autour de l’axe Y : la gauche passe à droite, l’avant reste devant.' : 'Retournez la pièce autour de l’axe X : l’avant passe à l’arrière, la gauche reste à gauche.';
function flipOpen() { // fin de la face 1 : retourner la pièce
  let el = q('#cncFlip'); if (!el) { el = document.createElement('div'); el.id = 'cncFlip'; el.className = 'cnc-modal'; document.body.appendChild(el); }
  el.innerHTML = '<div class="cnc-mb" style="width:min(560px,95vw)"><div class="cnc-mh"><h2>⇅ ' + flipHead() + 'retournez la pièce</h2><button class="cnc-btn sm" data-c="flipX">✕</button></div><div class="cnc-mbody">' + flipSvg() +
    '<p><b>' + flipTxt() + '</b></p><ol style="margin:8px 0 0;padding-left:20px;line-height:1.6"><li>Attendez l’arrêt de la broche, aspirez les copeaux.</li><li>Débridez la pièce et retournez-la comme sur le schéma.</li><li>Bridez-la de nouveau, à plat, brides hors du trajet de l’outil.</li><li>Refaites l’origine pièce (X, Y et Z) : le dessous n’est pas à la même hauteur.</li><li>' + (U.face === 2 ? 'La face 2 est choisie : ▶ Démarrer.' : 'La face 1 est choisie : ▶ Démarrer.') + '</li></ol><div style="display:flex;justify-content:flex-end;margin-top:14px"><button class="cnc-btn pri" data-c="flipX">J’ai compris</button></div></div></div>';
}
function faceCard() { // projet double face : une face à la fois
  const has2 = S.tps.some(t => t.visible && t.face === 2), has1 = S.tps.some(t => t.visible && t.face !== 2); if (has2 && !has1) U.face = 2; if (has1 && !has2) U.face = 1; if (!(has1 && has2)) return '';
  return '<div class="cnc-card2 cnc-face"><div class="cnc-seg"><button class="' + (U.face !== 2 ? 'on' : '') + '" data-c="face" data-v="1" ' + (K.prog ? 'disabled' : '') + '>Face 1 (dessus)</button><button class="' + (U.face === 2 ? 'on' : '') + '" data-c="face" data-v="2" ' + (K.prog ? 'disabled' : '') + '>Face 2 (dessous)</button></div>' + (K.flipTodo && allSet() && K.pieceFixed ? (K.flipTodo = false, '') : '') + (K.flipTodo ? '<div class="cnc-box warn cnc-s" style="margin:6px 0 0"><b class="t">⇅ Retournez la pièce pour la face 2</b>' + flipTxt() + ' Puis refaites l’origine pièce (X, Y et Z).</div>' + flipSvg() : CF.guide ? '<p class="cnc-s cnc-m" style="margin:5px 0 0">Projet double face, une face à la fois : après la face 1, retournez la pièce et refaites l’origine pièce.</p>' : '') + '</div>';
}
const tcMounted = P => !!(P && P.tc && (P.tc.mounted || !CF.guide)); /* sans les vérifications, pas de case « fraise montée » à cocher */
function tcCard() {
  const P = K.prog; if (!P || !P.tc) return ''; const nm = esc(tName(P.tc.tool)), rd = P.tc.ready;
  return '<div class="cnc-card2 cnc-tc"><div class="cnc-ch"><span>🔧 Changement d’outil</span></div>' + (rd ? '<p style="margin:0 0 6px">Outil demandé : <b>' + nm + '</b>' + (EXT ? '' : ' (T' + P.tc.tool + ')') + '. Besoin de place : remontez avec <b class="cz">Z</b>+.</p>' +
    (CF.guide ? '<label class="cnc-chk"><input type="checkbox" data-tc="mounted" ' + (P.tc.mounted ? 'checked' : '') + '><span><b>1.</b> Broche arrêtée : montez la <b>' + nm + '</b>, serrez la pince.</span></label>'
      : '<p class="cnc-s" style="margin:4px 0"><b>1.</b> Broche arrêtée : montez la <b>' + nm + '</b>, serrez la pince.</p>') + /* 1.666 : case à cocher seulement avec les vérifications */
    '<p class="cnc-s" style="margin:4px 0"><b>2.</b> Fraise au-dessus de la pièce (flèches X Y), puis <b>zéro Z seulement</b> : ' + (P.tc.probed ? '<b style="color:var(--v-ok)">✓ Z refait</b>' : '') + '</p>' + tcZCtl() + '<p class="cnc-s cnc-m" style="margin:2px 0 4px">Ne refaites pas X et Y.</p>' +
    '<p class="cnc-s" style="margin:4px 0"><b>3.</b> ▶ Reprendre : remontée au Z de sécurité (Z' + f2(tcSafeZ(P.tc), 1) + '), puis le programme continue.</p>' +
    '<div class="cnc-row" style="justify-content:space-between;margin-top:8px"><button class="cnc-btn sm" data-c="stop">Arrêter l’usinage</button><button class="cnc-btn pri" data-c="tcResume" ' + (P.tc.probed ? '' : 'disabled') + '>▶ Reprendre l’usinage</button></div>'
    : '<p class="cnc-m" style="margin:0">Fin des mouvements en cours et arrêt de la broche…</p>') + '</div>';
}
function tcZCtl() { // zéro Z pendant le changement d'outil, directement dans la carte (plus besoin de chercher la carte Palpage plus bas)
  const c = conn(), P = K.prog, lock = !(P.tc.ready && tcMounted(P)), dis = !c || K.st === 'Alarm' || !!K.busy || lock; U.paxis = 'Z';
  if (!CF.probe) U.pmode = 'hand'; const auto = U.pmode === 'probe';
  let h = '<div class="cnc-tcz">' + (CF.probe ? '<div class="cnc-seg cnc-pm"><button class="' + (!auto ? 'on' : '') + '" data-c="pmode" data-v="hand">✋ Manuel (Z)</button><button class="' + (auto ? 'on' : '') + '" data-c="pmode" data-v="probe">⚡ Automatique (capteur)</button></div>' : '');
  if (auto) h += '<div class="cnc-row wrap" style="gap:10px;margin-top:6px">' + prbFields('Z') + '<span class="cnc-s"><span class="cnc-led ' + (/P/.test(K.pn) ? 'on' : '') + '" data-live="led"></span>contact <b data-live="ledt">' + (/P/.test(K.pn) ? 'fermé' : 'ouvert') + '</b>' + (K.kind === 'sim' ? ' <button class="cnc-btn lnk" data-c="simTouch">simuler</button>' : '') + '</span></div>' +
    '<button class="cnc-btn pri big" style="margin-top:6px" data-c="probe" ' + (dis ? 'disabled' : '') + '>' + (K.busy === 'probe' ? 'Palpage…' : prbBtn('Z')) + '</button>' + prbConfirm();
  else h += '<p class="cnc-s cnc-m" style="margin:6px 0 4px">Descendez la fraise avec <b class="cz">Z</b>− (pas de 0,1 mm à la fin) jusqu’à toucher ' + zWhere() + ' ou la cale posée dessus, indiquez son épaisseur (0 sans cale), puis :</p><div class="cnc-zm"><input type="number" step="0.01" min="0" value="' + CF.shim + '" data-cf="shim" title="Épaisseur de la cale ou de la plaque posée sous la fraise (0 = la fraise touche directement ' + zWhere() + ')"><span>mm</span><button class="cnc-btn sm pri" data-c="zShim" ' + (dis ? 'disabled' : '') + '>Zéro Z ici</button></div>';
  return h + (lock && P.tc.ready ? '<p class="cnc-s cnc-m" style="margin:4px 0 0">Cochez d’abord l’étape 1.</p>' : '') + '</div>';
}
/* ---------------- palper une surface : grille de points X × Y (Z relevés, enregistrés dans le projet) ----------------
   grille : { id, name, x0, y0, dx, dy, nx, ny, z: [hauteur / dessus théorique du brut (mm) ou null], probe: { type, ball }, date } en coordonnées du dessin */
const GP_DEF = { zone: 'stock', mode: 'n', nx: 10, ny: 8, step: 10, margin: 3, safe: 5, depth: 10, f1: 200, f2: 40, back: 1, quick: true, clr: 2, miss: 'skip', ptype: 'plate', ball: 2, inside: false, c1: null, c2: null };
const GP = Object.assign({}, GP_DEF, (() => { try { return JSON.parse(LS.get('copo.gridProbe') || '{}'); } catch { return {}; } })());
const gpSave = () => { try { const o = { ...GP }; delete o.c1; delete o.c2; LS.set('copo.gridProbe', JSON.stringify(o)); } catch { } };
let GR = null; /* palpage en cours : { g, order, i, stop, pause, t0, ok, miss } */
function probeStore() { if (!S.probe || !Array.isArray(S.probe.grids)) S.probe = { grids: [] }; return S.probe; }
function gpZone() { const st = S.stock, ox = +st.offX || 0, oy = +st.offY || 0; let b;
  if (GP.zone === 'sel') { const L = (typeof selShapes === 'function' ? selShapes() : []).filter(x => x.pts && x.pts.length); if (!L.length) return null; b = [Infinity, Infinity, -Infinity, -Infinity]; for (const x of L) for (const q of x.pts) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); } }
  else if (GP.zone === 'pts') { if (!GP.c1 || !GP.c2) return null; b = [Math.min(GP.c1[0], GP.c2[0]), Math.min(GP.c1[1], GP.c2[1]), Math.max(GP.c1[0], GP.c2[0]), Math.max(GP.c1[1], GP.c2[1])]; return b[2] - b[0] > 0.5 && b[3] - b[1] > 0.5 ? b : null; }
  else b = [ox, oy, ox + +st.w, oy + +st.h];
  const m = Math.max(0, +GP.margin || 0); b = [b[0] + m, b[1] + m, b[2] - m, b[3] - m]; return b[2] - b[0] > 0.5 && b[3] - b[1] > 0.5 ? b : null; }
function gpPlan() { const b = gpZone(); if (!b) return null; const W = b[2] - b[0], H = b[3] - b[1]; let nx, ny;
  if (GP.mode === 'step') { const s0 = Math.max(0.5, +GP.step || 10); nx = Math.max(2, Math.round(W / s0) + 1); ny = Math.max(2, Math.round(H / s0) + 1); } else { nx = Math.max(2, Math.min(200, Math.round(+GP.nx) || 2)); ny = Math.max(2, Math.min(200, Math.round(+GP.ny) || 2)); }
  const dx = W / (nx - 1), dy = H / (ny - 1), polys = GP.zone === 'sel' && GP.inside ? selShapes().filter(x => x.closed && x.pts && x.pts.length > 2).map(x => x.pts) : null;
  const inP = (x, y) => !polys || !polys.length || polys.some(P => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const A = P[i], B = P[j]; if ((A[1] > y) !== (B[1] > y) && x < (B[0] - A[0]) * (y - A[1]) / (B[1] - A[1]) + A[0]) c = !c; } return c; });
  const order = []; for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) { const i = j % 2 ? nx - 1 - k : k; if (inP(b[0] + i * dx, b[1] + j * dy)) order.push(j * nx + i); } /* zigzag */
  const vR = +K.set[110] || 3000, vZ = +K.set[112] || 800, zt = GP.quick ? (+GP.clr || 2) + 1 : +GP.safe || 5, step = Math.hypot(dx, dy) / 2 + Math.min(dx, dy) / 2;
  const tPt = step / vR * 60 + 2 * zt / vZ * 60 + (zt + 0.5) / Math.max(1, +GP.f1) * 60 + 2 * (+GP.back || 1) / Math.max(1, +GP.f2) * 60 + 1.2; /* secondes par point, échanges compris */
  return { b, nx, ny, dx, dy, order, sec: order.length * tPt }; }
const gpDur = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? h + ' h ' + String(m).padStart(2, '0') : Math.max(1, m) + ' min'; };
async function gpOne(x, y, zStart, zLow) { /* x, y, z : repère pièce ; descente jusqu'à zLow au plus ; renvoie le Z pièce du contact, ou null */
  await cmd('G90'); await cmd('G0 Z' + n3(zStart)); await cmd('G0 X' + n3(x) + ' Y' + n3(y)); await waitIdle();
  K.prb = null; await cmd('G91'); await cmd('G38.3 Z-' + n3(Math.max(0.5, zStart - zLow)) + ' F' + n3(GP.f1)); await waitIdle(); await sleep(20); let p = K.prb;
  if (!p || !p.ok) { await cmd('G90'); return null; }
  const bk = Math.max(0.2, +GP.back || 1); await cmd('G0 Z' + n3(bk)); K.prb = null; await cmd('G38.3 Z-' + n3(bk + 1) + ' F' + n3(GP.f2)); await waitIdle(); await sleep(20); if (K.prb && K.prb.ok) p = K.prb; await cmd('G90');
  return p.p[2] - K.wco[2]; }
async function gridRun(resume) {
  if (!conn() || K.busy || moving() || K.prog) { say('La machine doit être connectée et à l’arrêt.'); return; }
  let g, order; const o = stockO();
  if (resume && GR && GR.g) { g = GR.g; order = GR.order; }
  else { const P = gpPlan(); if (!P) { say(GP.zone === 'pts' ? 'Prenez les deux coins de la zone.' : GP.zone === 'sel' ? 'Sélectionnez des vecteurs dans le dessin.' : 'Zone trop petite.'); return; }
    const pg = probeStore(); g = { id: 'pg' + Date.now().toString(36), name: 'Palpage ' + (pg.grids.length + 1), x0: P.b[0], y0: P.b[1], dx: P.dx, dy: P.dy, nx: P.nx, ny: P.ny, z: new Array(P.nx * P.ny).fill(null), probe: { type: GP.ptype, ball: GP.ptype === 'ball' ? +GP.ball || 0 : 0 }, date: new Date().toISOString().slice(0, 16).replace('T', ' '), done: 0 };
    pg.grids.push(g); order = P.order; GR = { g, order, i: 0 }; }
  GR.stop = false; GR.pause = false; GR.t0 = Date.now(); GR.n0 = GR.i; K.busy = 'grid'; if (K.sim) K.sim.plate = false; ui(); ovRender();
  try {
    let last = null; const zSafe = o.oz + (+GP.safe || 5), zLow = o.oz - (+GP.depth || 10), clr = Math.max(0.5, +GP.clr || 2);
    for (; GR.i < order.length; GR.i++) {
      if (GR.stop || GR.pause) break; const k = order[GR.i], i = k % g.nx, j = (k - i) / g.nx, wx = g.x0 + i * g.dx - o.ox, wy = g.y0 + j * g.dy - o.oy;
      let zs = zSafe; if (GP.quick && last != null) { const nb = [last]; if (j > 0 && g.z[k - g.nx] != null) nb.push(g.z[k - g.nx] + o.oz); zs = Math.min(zSafe, Math.max(...nb) + clr); } /* mode rapide : juste au-dessus des points voisins déjà mesurés */
      const z = await gpOne(wx, wy, zs, zLow);
      if (z == null) { if (GP.miss === 'stop') { say('Aucun contact au point ' + (GR.i + 1) + ' : palpage arrêté.'); GR.stop = true; break; } }
      else { g.z[k] = +(z - o.oz).toFixed(4); last = z; }
      g.done = GR.i + 1; if (GR.i % 5 === 0) { gridLive(); autosave(); }
    }
    await cmd('G90'); await cmd('G0 Z' + n3(zSafe)); await waitIdle();
    if (GR.i >= order.length) { say('Palpage terminé : ' + g.z.filter(v => v != null).length + ' points.'); GR = null; }
    else if (GR.pause) say('Palpage en pause au point ' + (GR.i + 1) + ' / ' + order.length + '.');
    else if (GR.stop) { say('Palpage arrêté. Les points mesurés sont gardés.'); GR = null; }
  } catch (e) { try { await cmd('G90', true); } catch { } say(e === 'alarm' || K.st === 'Alarm' ? 'Palpage arrêté : ' + ((K.alarm && K.alarm.t) || 'alarme') + '. Déverrouillez puis « Reprendre ».' : 'Palpage interrompu (' + e + ').'); if (GR) GR.pause = true; }
  if (K.sim) K.sim.plate = true; K.busy = ''; commit(false); ui(); ovRender(); }
function gpCsv(g) { const o = stockO(); let t = 'X;Y;Z\n'; for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) { const z = g.z[j * g.nx + i]; if (z != null) t += n3(g.x0 + i * g.dx - o.ox) + ';' + n3(g.y0 + j * g.dy - o.oy) + ';' + n3(z + o.oz) + '\n'; } return t; }
function gpImport(text, name, fit) { /* points X Y Z (repère pièce, mm) d'un autre logiciel, ou grille ASC (IGN, ESRI) ; fit : ramené à la taille du brut */
  const o = stockO(), T = String(text); let g = null;
  if (/^\s*ncols\s/i.test(T)) { /* grille ASC : en-tête ncols, nrows, xllcorner, yllcorner, cellsize, NODATA_value, puis les lignes du nord au sud */
    const H = {}, L = T.split(/\r?\n/); let k = 0; for (; k < L.length; k++) { const m = /^\s*([a-z_]+)\s+(-?[\d.eE+-]+)/i.exec(L[k]); if (!m || !/^(ncols|nrows|xll|yll|cellsize|nodata|dx|dy)/i.test(m[1])) break; H[m[1].toLowerCase()] = +m[2]; }
    const nc = H.ncols, nr = H.nrows, cs = H.cellsize || H.dx || 1, csy = H.cellsize || H.dy || cs, nd = H.nodata_value; if (!(nc > 1 && nr > 1)) { say('Grille ASC illisible.'); return; }
    const v = T.split(/\r?\n/).slice(k).join(' ').trim().split(/\s+/).map(Number); if (v.length < nc * nr) { say('Grille ASC incomplète.'); return; }
    const x0 = (H.xllcorner != null ? H.xllcorner + cs / 2 : H.xllcenter || 0), y0 = (H.yllcorner != null ? H.yllcorner + csy / 2 : H.yllcenter || 0), z = new Array(nc * nr);
    for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) { const q = v[r * nc + c]; z[(nr - 1 - r) * nc + c] = q === nd || !isFinite(q) ? null : q; }
    g = { x0, y0, dx: cs, dy: csy, nx: nc, ny: nr, z }; }
  else { const P = []; for (const ln of T.split(/\r?\n/)) { const t = ln.trim(); if (!t || /^[#;(%/]/.test(t)) continue; /* une ligne = X Y Z (les 3 premiers nombres : LinuxCNC, Mach3 écrivent aussi A B C…, les nuages de points la couleur) */
      let f; if (/[;\t]/.test(t)) f = t.split(/[;\t]+/).map(x => x.trim().replace(',', '.')); else if (/\./.test(t) || (t.match(/,/g) || []).length >= 2 && !/\s/.test(t.replace(/,\s+/g, ','))) f = t.split(/[,\s]+/); else f = t.split(/\s+/).map(x => x.replace(',', '.'));
      const a = f.map(x => x.replace(/^[xyzXYZ]:?/, '')).filter(x => x !== '' && isFinite(+x)).map(Number); if (a.length >= 3 && f.length - a.length <= f.length / 2) P.push(a[0], a[1], a[2]); }
    const N = P.length / 3; if (N < 4) { say('Fichier sans points X Y Z.'); return; }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let k = 0; k < N; k++) { const x = P[3 * k], y = P[3 * k + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const sc = Math.max(x1 - x0, y1 - y0) * 1e-6, r = v => Math.round(v / sc), xs = new Map(), ys = new Map(); for (let k = 0; k < N && xs.size <= 4000 && ys.size <= 4000; k++) { xs.set(r(P[3 * k]), P[3 * k]); ys.set(r(P[3 * k + 1]), P[3 * k + 1]); }
    if (xs.size > 1 && ys.size > 1 && xs.size * ys.size <= N * 1.05 && xs.size <= 4000) { /* grille régulière retrouvée */ const X = [...xs.keys()].sort((a, b) => a - b), Y = [...ys.keys()].sort((a, b) => a - b), ix = new Map(X.map((v, i) => [v, i])), iy = new Map(Y.map((v, i) => [v, i])), z = new Array(X.length * Y.length).fill(null);
      for (let k = 0; k < N; k++) z[iy.get(r(P[3 * k + 1])) * X.length + ix.get(r(P[3 * k]))] = P[3 * k + 2]; g = { x0: xs.get(X[0]), y0: ys.get(Y[0]), dx: (x1 - x0) / (X.length - 1), dy: (y1 - y0) / (Y.length - 1), nx: X.length, ny: Y.length, z }; }
    else { const W = x1 - x0 || 1, H = y1 - y0 || 1, n = Math.max(2, Math.min(300, Math.round(Math.sqrt(N)))), nx = W >= H ? n : Math.max(2, Math.round(n * W / H)), ny = W >= H ? Math.max(2, Math.round(n * H / W)) : n, z = new Array(nx * ny).fill(null);
      if (N <= 2000) { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = x0 + W * i / (nx - 1), y = y0 + H * j / (ny - 1); let sw = 0, sz = 0, hit = null; for (let k = 0; k < N; k++) { const d2 = (P[3 * k] - x) ** 2 + (P[3 * k + 1] - y) ** 2; if (d2 < 1e-12) { hit = P[3 * k + 2]; break; } sw += 1 / d2; sz += P[3 * k + 2] / d2; } z[j * nx + i] = hit != null ? hit : sz / sw; } } /* peu de points : pondération par l'inverse du carré de la distance */
      else { for (let k = 0; k < N; k++) { const i = Math.round((P[3 * k] - x0) / W * (nx - 1)), j = Math.round((P[3 * k + 1] - y0) / H * (ny - 1)), q = j * nx + i; if (z[q] == null || P[3 * k + 2] > z[q]) z[q] = P[3 * k + 2]; } } /* nuage dense : le point le plus haut de chaque case (la surface vue de dessus) ; trous bouchés à l'usage */
      g = { x0, y0, dx: W / (nx - 1), dy: H / (ny - 1), nx, ny, z }; } }
  { const K = Math.ceil(Math.max(g.nx, g.ny) / 300); if (K > 1) { /* grille trop fine : moyenne par blocs, 300 points au plus par côté */ const nx = Math.ceil(g.nx / K), ny = Math.ceil(g.ny / K), z = new Array(nx * ny).fill(null);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s2 = 0, c = 0; for (let b = j * K; b < Math.min(g.ny, j * K + K); b++) for (let a = i * K; a < Math.min(g.nx, i * K + K); a++) { const v = g.z[b * g.nx + a]; if (v != null) { s2 += v; c++; } } z[j * nx + i] = c ? s2 / c : null; }
    g = { x0: g.x0 + (K - 1) * g.dx / 2, y0: g.y0 + (K - 1) * g.dy / 2, dx: g.dx * K, dy: g.dy * K, nx, ny, z }; } }
  let lo = Infinity; for (const v of g.z) if (v != null && v < lo) lo = v; const W = (g.nx - 1) * g.dx, H = (g.ny - 1) * g.dy, st = S.stock, sw = +st.w, sh = +st.h, ox0 = +st.offX || 0, oy0 = +st.offY || 0;
  const far = !(g.x0 - o.ox > -sw * 2 && g.x0 - o.ox < sw * 3 && g.y0 - o.oy > -sh * 2 && g.y0 - o.oy < sh * 3) || W > sw * 5 || H > sh * 5;
  if (fit || far) { /* ramené au brut : même échelle en X, Y et Z, centré, point le plus bas à 0 */ const k = Math.min(sw / W, sh / H) * 0.98; g.z = g.z.map(v => v == null ? null : (v - lo) * k); g.dx *= k; g.dy *= k; g.x0 = ox0 + (sw - W * k) / 2; g.y0 = oy0 + (sh - H * k) / 2; say(trf('Points ramenés à la taille du brut (échelle 1 : {k}).', { k: +(1 / k).toPrecision(3) })); }
  else { g.x0 += o.ox; g.y0 += o.oy; g.z = g.z.map(v => v == null ? null : v - o.oz); }
  const pg = probeStore(); Object.assign(g, { id: 'pg' + Date.now().toString(36), name: name || 'Palpage importé', probe: { type: 'import', ball: 0 }, date: new Date().toISOString().slice(0, 16).replace('T', ' '), done: g.nx * g.ny }); pg.grids.push(g); commit(false); say(g.nx + ' × ' + g.ny + ' points importés.'); ovRender(); if (typeof relPanel === 'function') relPanel(); return g; }
function gpMap(g, W) { /* carte des hauteurs : bleu bas, rouge haut, gris non mesuré */ const v = g.z.filter(z => z != null); if (!v.length) return ''; const lo = Math.min(...v), hi = Math.max(...v), H = Math.round(W * (g.ny - 1) * g.dy / Math.max(1e-9, (g.nx - 1) * g.dx)), cw = W / g.nx, ch = Math.min(260, H) / g.ny;
  let s = '<svg class="cnc-gmap" viewBox="0 0 ' + W + ' ' + (ch * g.ny) + '" width="100%">'; for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) { const z = g.z[j * g.nx + i], t = z == null ? -1 : hi - lo < 1e-6 ? 0.5 : (z - lo) / (hi - lo), col = t < 0 ? 'rgba(128,128,128,.25)' : 'hsl(' + Math.round(230 - 230 * t) + ',70%,52%)'; s += '<rect x="' + (i * cw).toFixed(1) + '" y="' + ((g.ny - 1 - j) * ch).toFixed(1) + '" width="' + (cw + 0.3).toFixed(1) + '" height="' + (ch + 0.3).toFixed(1) + '" fill="' + col + '"/>'; }
  return s + '</svg><div class="cnc-s cnc-m">' + g.nx + ' × ' + g.ny + ' points, pas ' + f2(g.dx, 1) + ' × ' + f2(g.dy, 1) + ' mm · Z de ' + f2(lo) + ' à ' + f2(hi) + ' mm (écart ' + f2(hi - lo) + ')</div>'; }
function gridLive() { const el = q('#cncGridLive'); if (!el || !GR || !GR.g) return; const n = GR.order.length, k = GR.i, el2 = (Date.now() - GR.t0) / 1000, per = k > GR.n0 ? el2 / (k - GR.n0) : 0; el.innerHTML = '<div class="cnc-prog"><i style="width:' + (100 * k / n).toFixed(1) + '%"></i></div><div class="cnc-s">' + k + ' / ' + n + ' points' + (per ? ' · reste ' + gpDur(per * (n - k)) : '') + '</div>' + gpMap(GR.g, 260); }
function gpTabs(k) { return '<div class="cnc-seg" style="margin:2px 0 8px"><button class="' + (k ? '' : 'on') + '" data-c="gpTab" data-v="0">Zéro pièce</button><button class="' + (k ? 'on' : '') + '" data-c="gpTab" data-v="1">⊞ Surface (grille de points)</button></div>'; }
function gridCard() {
  const c = conn(), run = K.busy === 'grid', P = gpPlan(), dis = !c || K.st === 'Alarm' || (!!K.busy && !run) || (moving() && !run) || !!K.prog, pg = probeStore(), seg = (k, L) => '<div class="cnc-seg">' + L.map(([v, t]) => '<button class="' + (String(GP[k]) === String(v) ? 'on' : '') + '" data-c="gpSet" data-k="' + k + '" data-v="' + v + '">' + t + '</button>').join('') + '</div>', num = (k, lbl, st, w) => '<label class="cnc-s cnc-il">' + lbl + ' <input type="number" step="' + (st || 1) + '" value="' + GP[k] + '" data-gp="' + k + '" style="width:' + (w || 58) + 'px"></label>';
  let h = '<div class="cnc-card2 cnc-pc"><div class="cnc-ch"><span>⌖ Palpage et zéro</span><button data-c="gridT" title="Fermer">✕</button></div>' + gpTabs(1);
  h += '<p class="cnc-s cnc-m" style="margin:2px 0 6px">La machine touche la pièce point par point sur une grille et relève les Z, <b>mesurés depuis le zéro Z pièce</b> : faites-le d’abord avec la même sonde, sur la pièce.</p><div class="cnc-box info cnc-s" style="margin:0 0 6px">Pour usiner en suivant la surface : changez d’outil puis refaites le <b>zéro Z avec la fraise en X0 Y0</b>, sur la pièce. COPO corrige chaque point par rapport à la surface mesurée en X0 Y0.</div>';
  h += '<div class="cnc-lbl">Zone</div>' + seg('zone', [['stock', 'Brut'], ['sel', 'Sélection'], ['pts', 'Deux coins']]);
  if (GP.zone === 'pts') h += '<div class="cnc-row wrap" style="margin-top:5px"><button class="cnc-btn sm" data-c="gpCorner" data-v="1" ' + (c ? '' : 'disabled') + '>Coin 1 ici</button><span class="cnc-s">' + (GP.c1 ? f2(GP.c1[0] - stockO().ox, 1) + ' ; ' + f2(GP.c1[1] - stockO().oy, 1) : '–') + '</span><button class="cnc-btn sm" data-c="gpCorner" data-v="2" ' + (c ? '' : 'disabled') + '>Coin 2 ici</button><span class="cnc-s">' + (GP.c2 ? f2(GP.c2[0] - stockO().ox, 1) + ' ; ' + f2(GP.c2[1] - stockO().oy, 1) : '–') + '</span></div>';
  if (GP.zone === 'sel') h += '<label class="cnc-s cnc-il" style="margin-top:5px"><input type="checkbox" data-gpc="inside"' + (GP.inside ? ' checked' : '') + '> Seulement à l’intérieur des contours fermés</label>';
  h += '<div class="cnc-lbl">Grille</div>' + seg('mode', [['n', 'Nombre de points'], ['step', 'Pas']]) + '<div class="cnc-row wrap" style="gap:10px;margin-top:5px">' + (GP.mode === 'step' ? num('step', 'Pas', 0.5) + '<span class="cnc-s">mm</span>' : num('nx', 'X') + num('ny', 'Y')) + num('margin', 'Marge', 0.5) + '<span class="cnc-s">mm</span></div>';
  h += '<div class="cnc-lbl">Sonde</div>' + seg('ptype', [['plate', 'Pince + plaque'], ['ball', 'Sonde 3D à bille']]) + (GP.ptype === 'ball' ? '<div class="cnc-row" style="margin-top:5px">' + num('ball', 'Ø bille', 0.1) + '<span class="cnc-s">mm</span></div>' : '');
  h += '<div class="cnc-lbl">Mouvements</div><div class="cnc-row wrap" style="gap:8px">' + num('safe', 'Passage Z', 0.5) + num('depth', 'Recherche', 0.5) + num('f1', 'Avance rapide', 10, 62) + num('f2', 'lente', 5) + num('back', 'Remontée', 0.1) + '</div>' +
    '<label class="cnc-s cnc-il" style="margin-top:5px"><input type="checkbox" data-gpc="quick"' + (GP.quick ? ' checked' : '') + '> Mode rapide : passer à <input type="number" step="0.5" value="' + GP.clr + '" data-gp="clr" style="width:46px"> mm au-dessus des points voisins déjà mesurés</label>' +
    '<label class="cnc-s cnc-il"><input type="checkbox" data-gpc="missStop"' + (GP.miss === 'stop' ? ' checked' : '') + '> Arrêter si un point ne touche rien (sinon : point vide, on continue)</label>';
  h += '<div class="cnc-box info cnc-s" style="margin-top:6px">' + (P ? '<b>' + P.order.length + ' points</b> (' + P.nx + ' × ' + P.ny + ', pas ' + f2(P.dx, 1) + ' × ' + f2(P.dy, 1) + ' mm) · environ <b>' + gpDur(P.sec) + '</b>' : 'Zone à définir.') + (c && !K.ws.z ? '<br>⚠ Zéro Z pièce pas encore fait.' : '') + '</div>';
  h += '<div class="cnc-row wrap" style="margin-top:6px"><span class="cnc-s"><span class="cnc-led ' + (/P/.test(K.pn) ? 'on' : '') + '" data-live="led"></span>sonde <b data-live="ledt">' + (/P/.test(K.pn) ? 'fermé' : 'ouvert') + '</b> <span class="cnc-m">(touchez la pointe : le voyant change)</span>' + (K.kind === 'sim' ? ' <button class="cnc-btn lnk" data-c="simTouch">simuler</button>' : '') + '</span></div>';
  if (run) h += '<div class="cnc-row" style="margin-top:7px"><button class="cnc-btn" data-c="gpPause">Pause</button><button class="cnc-btn" data-c="gpStop">Arrêter</button></div>';
  else h += '<div class="cnc-row wrap" style="margin-top:7px"><button class="cnc-btn pri big" data-c="gpGo" ' + (dis || !P ? 'disabled' : '') + '>Lancer le palpage</button>' + (GR && GR.g ? '<button class="cnc-btn" data-c="gpResume" ' + (dis ? 'disabled' : '') + '>Reprendre (' + GR.i + ' / ' + GR.order.length + ')</button>' : '') + '</div>';
  h += '<div id="cncGridLive"></div>';
  h += '<div class="cnc-lbl" style="margin-top:8px">Palpages du projet</div>' + (pg.grids.length ? pg.grids.map((g, n) => '<div class="cnc-gp"><div class="cnc-row" style="justify-content:space-between"><b class="cnc-s">' + esc(g.name) + '</b><span class="cnc-s cnc-m">' + esc(g.date || '') + '</span></div>' + gpMap(g, 260) + '<div class="cnc-row wrap"><button class="cnc-btn sm" data-c="gpCsv" data-v="' + n + '">Exporter (CSV)</button><button class="cnc-btn sm" data-c="gpRen" data-v="' + n + '">Renommer</button><button class="cnc-btn sm" data-c="gpDel" data-v="' + n + '">Supprimer</button></div></div>').join('') : '<p class="cnc-s cnc-m">Aucun palpage enregistré.</p>') +
    '<div class="cnc-row wrap" style="margin-top:4px"><button class="cnc-btn sm" data-c="gpImp">Importer des points (CSV, XYZ, ASC)…</button><button class="cnc-btn sm" data-c="gpImp" data-v="fit">Importer et ajuster au brut…</button></div>';
  return h + '</div>';
}
function probeCard() {
  const c = conn(), P = K.prog, tc = !!(P && P.tc), lock = tc && !(P.tc.ready && tcMounted(P)), dis = !c || K.st === 'Alarm' || !!K.busy || (moving() && !tc) || lock, st = S.stock, o = stockO();
  if (tc) U.paxis = 'Z';
  let h = '<div class="cnc-card2 cnc-pc"><div class="cnc-ch"><span>⌖ Palpage et zéro</span>' + (tc ? '' : '<button data-c="probeT" title="Fermer">✕</button>') + '</div>' + (tc ? '' : gpTabs(0));
  if (!CF.probe) U.pmode = 'hand'; const auto = U.pmode === 'probe';
  h += '<div class="cnc-seg cnc-pm"><button class="' + (!auto ? 'on' : '') + '" data-c="pmode" data-v="hand">✋ Manuel (Z)</button><button class="' + (auto ? 'on' : '') + '" data-c="pmode" data-v="probe" ' + (CF.probe ? '' : 'disabled title="Cochez « J’ai un capteur » dans Édition › Paramètres › Pilotage de la machine"') + '>⚡ Automatique (capteur)</button></div>' +
    '<p class="cnc-s cnc-m" style="margin:5px 0 8px">' + (auto ? 'La machine descend seule jusqu’à toucher la plaque du capteur, puis règle le zéro. Pour le Z, et aussi X et Y avec un bloc XYZ.' : 'Z seulement : vous descendez la fraise avec le pavé (pas de 0,1 mm à la fin) jusqu’à toucher ' + zWhere() + ', ou une cale posée dessus, puis vous indiquez son épaisseur (0 sans cale) et validez.') + '</p>';
  if (auto) {
    h += '<div class="cnc-seg">' + ['Z', 'XYZ', 'XY', 'H', 'X', 'Y'].map(a => '<button class="' + (U.paxis === a ? 'on' : '') + '" data-c="paxis" data-v="' + a + '" ' + (tc && a !== 'Z' ? 'disabled' : '') + (a === 'H' ? ' title="XY dans le trou du bloc"' : '') + '>' + (a === 'H' ? '◎ Trou' : a) + '</button>').join('') + '</div>' + (U.paxis !== 'Z' ? cornerPick() : '') /* 1.742 : coin du bloc */ + illu(U.paxis) + '<p class="cnc-s" style="margin:0 0 6px">' + PTXT[U.paxis].replace('§', zWhere()) + (U.paxis === 'XYZ' && zTab() ? '<br>Le bloc reste sur la pièce : COPO déduit le zéro de la table avec l’épaisseur du brut (<b>' + String(+S.stock.t).replace('.', ',') + '</b> mm).' : '') + '</p>';
    if (U.paxis !== 'Z' && typeof originKey === 'function' && originKey(st) !== (CF.prbCorner || 'bl')) h += '<div class="cnc-box warn cnc-s">Le bloc se pose au coin choisi ; COPO décale X0 et Y0 jusqu’à l’origine du projet (' + esc(tr(originLabel(st))) + ').</div>';
    h += '<div class="cnc-row wrap" style="gap:10px">' + prbFields(U.paxis) + (U.paxis !== 'Z' ? '<label class="cnc-s cnc-il">Outil Ø <input type="number" step="0.01" value="' + (U.dia || curToolDia()) + '" data-u2="dia" style="width:66px"> mm</label>' : '') + (U.paxis === 'XYZ' ? '<label class="cnc-s cnc-il" title="De combien la fraise descend sous le dessus du bloc pour palper X et Y. Plus bas que le rayon de la fraise si elle est hémisphérique, sans dépasser le bas du rebord du bloc. Vide : automatique.">Profondeur X/Y <input type="number" step="0.5" min="0" value="' + (+CF.xyzDepth > 0 ? CF.xyzDepth : '') + '" placeholder="' + xyDropAuto() + '" data-cf="xyzDepth" style="width:58px"> mm</label>' : '') +
      (U.paxis === 'XY' ? '<label class="cnc-s cnc-il" title="De combien la fraise descend depuis sa hauteur de départ, juste au-dessus du bloc, pour palper X et Y. Sans dépasser le bas du rebord du bloc.">Descente X/Y <input type="number" step="0.5" min="0" value="' + (+CF.xyDrop > 0 ? CF.xyDrop : '') + '" placeholder="10" data-cf="xyDrop" style="width:58px"> mm</label>' : '') +
      (U.paxis === 'H' ? '<label class="cnc-s cnc-il" title="Distance du centre du trou au bord X de la pièce, côté coin choisi (positif : au-dessus de la pièce)">Centre du trou X <input type="number" step="0.01" value="' + CF.holeX + '" data-cf="holeX" style="width:66px"> mm</label><label class="cnc-s cnc-il" title="Distance du centre du trou au bord Y de la pièce, côté coin choisi (positif : au-dessus de la pièce)">Y <input type="number" step="0.01" value="' + CF.holeY + '" data-cf="holeY" style="width:66px"> mm</label><label class="cnc-s cnc-il" title="Course maximale de recherche dans chaque direction : au moins le diamètre du trou">Ø trou <input type="number" step="0.5" value="' + CF.holeD + '" data-cf="holeD" style="width:58px"> mm</label>' : '') + '<span class="cnc-s"><span class="cnc-led ' + (/P/.test(K.pn) ? 'on' : '') + '" data-live="led"></span>contact <b data-live="ledt">' + (/P/.test(K.pn) ? 'fermé' : 'ouvert') + '</b>' + (K.kind === 'sim' ? ' <button class="cnc-btn lnk" data-c="simTouch">simuler</button>' : '') + '</span></div>' +
      (U.paxis === 'XYZ' && xyRc(xyDrop()) < toolR() - 0.02 ? '<p class="cnc-s" style="margin:6px 0 0">⚠ À cette descente, la fraise touche le bloc par son arrondi : COPO compte un rayon de <b>' + xyRc(xyDrop()).toFixed(2).replace('.', ',') + '</b> mm au lieu de <b>' + toolR().toFixed(2).replace('.', ',') + '</b> mm. Pour plus de précision, augmentez « Descente X/Y » (au moins le rayon + 1 mm), sans dépasser le bas du rebord du bloc.</p>' : '') +
      '<button class="cnc-btn pri big" style="margin-top:8px" data-c="probe" ' + (dis ? 'disabled' : '') + '>' + (K.busy === 'probe' ? 'Palpage…' : prbBtn(U.paxis)) + '</button>' + prbConfirm();
  } else h += '' +
    '<div class="cnc-zm"><input type="number" step="0.01" min="0" value="' + CF.shim + '" data-cf="shim" title="Épaisseur de la cale ou de la plaque posée sous la fraise (0 = la fraise touche directement ' + zWhere() + ')"><span>mm</span><button class="cnc-btn sm pri" data-c="zShim" ' + (dis ? 'disabled' : '') + '>Zéro Z ici</button></div>' +
    (tc ? '' : '<p class="cnc-s cnc-m" style="margin:6px 0 0">X et Y à la main : boutons ↺ du panneau, ou tapez une cote dans la colonne « Pièce ».</p>');
  h += '</div>';
  return h;
}
const CI = {"plug": "<path d=\"M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0zM12 16v5\"/>", "gear": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z\"/>", "home": "<path d=\"M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10\"/>", "corner": "<path d=\"M5 5v14h14\"/><path d=\"M17 7L8 16M8 10v6h6\"/>", "goto": "<path d=\"M3 11l18-8-8 18-2-8z\"/>", "bookmark": "<path d=\"M6 3h12v18l-6-4-6 4z\"/>", "probe": "<circle cx=\"12\" cy=\"12\" r=\"7\"/><circle cx=\"12\" cy=\"12\" r=\"1.5\"/><path d=\"M12 2v3M12 19v3M2 12h3M19 12h3\"/>", "origin": "<path d=\"M12 3v18M3 12h18\"/><circle cx=\"12\" cy=\"12\" r=\"4\"/>", "reset": "<path d=\"M4 12a8 8 0 1 0 2.3-5.7\"/><path d=\"M4 4v4h4\"/>", "arrowTo": "<path d=\"M5 12h14M13 6l6 6-6 6\"/>", "spin": "<path d=\"M20 12a8 8 0 1 1-2.3-5.7\"/><path d=\"M20 4v4h-4\"/>", "drop": "<path d=\"M12 3c-4 5-6 8-6 11a6 6 0 0 0 12 0c0-3-2-6-6-11z\"/>", "play": "<path d=\"M7 4l13 8-13 8z\"/>", "pause": "<path d=\"M7 4h3v16H7zM14 4h3v16h-3z\"/>", "stop": "<rect x=\"5\" y=\"5\" width=\"14\" height=\"14\" rx=\"1.5\"/>", "arrow": "<path d=\"M7 17L17 7M9 7h8v8\"/>", "folder": "<path d=\"M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/>", "file": "<path d=\"M14 3H6v18h12V7zM14 3v4h4\"/>", "flask": "<path d=\"M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3\"/>", "wifi": "<path d=\"M2 9a14 14 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01\"/>", "info": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 11v5M12 8h.01\"/>", "eject": "<path d=\"M12 5l7 9H5zM5 19h14\"/>", "resume": "<path d=\"M4 17V9a4 4 0 0 1 4-4h9\"/><path d=\"M14 2l3 3-3 3\"/>", "plus": "<path d=\"M12 5v14M5 12h14\"/>", "x": "<path d=\"M6 6l12 12M18 6L6 18\"/>", "refresh": "<path d=\"M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4\"/>", "chev": "<path d=\"M6 9l6 6 6-6\"/>", "panel": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M15 4v16\"/>"};
const ci = (n, z, r) => '<svg class="ci" viewBox="0 0 24 24" width="' + (z || 16) + '" height="' + (z || 16) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (r ? ' style="transform:rotate(' + r + 'deg)"' : '') + '>' + CI[n] + '</svg>'; // icônes au trait, comme le reste de COPO
const spBox = () => K.prog && K.st === 'Hold' && !K.prog.tc && !K.prog.err ? '<div class="cnc-box"><div class="cnc-row" style="gap:6px;align-items:center"><button class="cnc-btn sm" data-c="spPause"' + (K.spWait ? ' disabled' : '') + '>' + (K.spOff ? 'Rallumer la broche' : 'Arrêter la broche') + '</button><span class="cnc-s cnc-m">' + (K.spWait ? 'La broche reprend sa vitesse…' : K.spOff ? 'Broche arrêtée : elle repart seule, 3 s avant la reprise.' : 'Pour souffler ou regarder la pièce. Pour déplacer la fraise : Arrêt, puis « Reprendre là où l’usinage s’est arrêté ».') + '</span></div></div>' : ''; /* 1.691 : arrêt de la broche pendant une pause */
function liteBody() { // sans étapes guidées : seulement les outils prise d'origine et palpage
  const c = conn(), dis = !c || moving() || !!K.prog; let h = '';
  if (K.prog && K.prog.err) h += '<div class="cnc-box err"><b class="t">Erreur de la machine, ligne ' + K.prog.err.ln + '</b><code>' + esc(K.prog.err.line) + '</code> → ' + esc(K.prog.err.e) + '' + errNote(K.prog.err) + '<div class="cnc-row" style="margin-top:7px"><button class="cnc-btn sm" data-c="errGo">Ignorer et reprendre</button><button class="cnc-btn sm" data-c="stop">Arrêter</button></div></div>';
  if (K.prog && K.st === 'Hold' && !K.prog.tc && !K.prog.err && K.prog.m0) h += '<div class="cnc-box warn"><b class="t">Pause demandée par le programme</b>' + esc(K.prog.m0) + '</div>';
  h += spBox(); h += sdBox();
  return h;
}
function illu(a) { // dessins du palpage en vue isométrique, d'après les croquis de l'auteur : pièce jaune, bloc gris troué posé au coin (vu depuis le coin : dessin en miroir pour avant droit et arrière gauche), fraise, flèche rouge
  const P = (x, y, z) => [+(78 + (x - y) * 0.866).toFixed(1), +(178 - (x + y) * 0.5 - z).toFixed(1)], pt = q => q.join(' ');
  const box = (x0, x1, y0, y1, z0, z1, ft, ff, fs, st, sw) => { const f = (pts, c) => '<path d="M' + pts.map(q => pt(P(...q))).join(' L') + ' Z" fill="' + c + '" stroke="' + st + '" stroke-width="' + sw + '" stroke-linejoin="round"/>';
    return f([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], ft) + f([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], ff) + f([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], fs); }; // dessus, face avant (y0) et face gauche (x0) : vue du coin avant gauche
  const stock = box(0, 130, 0, 70, 0, 35, '#f6b20f', '#e8a20a', '#d39207', '#6b5418', .8);
  const c = P(20, 20, 59), bloc = box(0, 40, 0, 40, 35, 59, '#d4d4d4', '#bdbdbd', '#a3a3a3', '#222', 1.6) + '<ellipse cx="' + c[0] + '" cy="' + c[1] + '" rx="9" ry="5.2" fill="#111"/>';
  const plate = box(50, 90, 22, 50, 35, 38, '#e3e3e3', '#c4c4c4', '#ababab', '#222', 1.2);
  const tool = (x, y, z) => { const [sx, sy] = P(x, y, z); return '<rect x="' + (sx - 9) + '" y="' + (sy - 62) + '" width="18" height="13" rx="1" fill="#5f656e"/><rect x="' + (sx - 5) + '" y="' + (sy - 49) + '" width="10" height="49" fill="#a9afb7" stroke="#4b5058"/>' + [42, 34, 26, 18, 10].map(d => '<path d="M' + (sx - 5) + ' ' + (sy - d + 3) + ' l10 -6" stroke="#4b5058"/>').join(''); };
  const ar = (p1, p2) => '<path d="M' + pt(p1) + ' L' + pt(p2) + '" stroke="#e5262c" stroke-width="3.2" marker-end="url(#cncAr)"/>';
  const zt = P(70, 36, 38);
  const ex = { Z: plate + tool(70, 36, 54) + ar([zt[0], zt[1] - 46], [zt[0], zt[1] - 22]), XYZ: bloc + tool(20, 20, 77), XY: bloc + tool(20, 20, 77), H: bloc + tool(20, 20, 52), X: bloc + tool(-28, 20, 46) + ar(P(-24, 20, 50), P(-3, 20, 50)), Y: bloc + tool(20, -28, 46) + ar(P(20, -24, 50), P(20, -3, 50)) }[a];
  const flip = a !== 'Z' && ['br', 'tl'].includes(CF.prbCorner || 'bl'); /* 1.742 : dessin vu depuis le coin choisi (miroir pour avant droit et arrière gauche) */
  return '<div class="cnc-illu"><svg width="100%" style="max-width:280px' + (flip ? ';transform:scaleX(-1)' : '') + '" viewBox="0 12 230 190"><defs><marker id="cncAr" markerWidth="5" markerHeight="5" refX="2.5" refY="2.5" orient="auto"><path d="M0 0 L5 2.5 L0 5 Z" fill="#e5262c"/></marker></defs>' + stock + ex + '</svg></div>';
}
const PTXT = { Z: 'Posez la plaque sur §, sous la fraise. Approchez la fraise à 1 ou 2 cm au-dessus de la plaque.', XYZ: 'Posez le bloc sur le coin choisi de la pièce. Placez la fraise au-dessus du bloc, à 1 ou 2 cm, à moins de 10 mm de ses deux bords extérieurs.', XY: 'Posez le bloc sur le coin choisi de la pièce. Placez la fraise juste au-dessus du bloc (2 à 3 mm), à moins de 10 mm de ses deux bords extérieurs. COPO se décale sur le côté, descend de « Descente X/Y » et palpe X puis Y, sans toucher le dessus du bloc ni le zéro Z.', H: 'Posez le bloc sur le coin choisi de la pièce. Descendez la fraise dans le trou du bloc, à peu près au centre, sans toucher le fond. COPO touche les deux côtés du trou en X puis en Y et en prend le milieu : l’erreur due au rayon et aux dents de la fraise s’annule. Le zéro Z n’est pas touché.', X: 'Placez la fraise à côté du bloc, du côté du bord X de la pièce (gauche ou droit selon le coin choisi), à moins de 10 mm, sous le dessus du bloc.', Y: 'Placez la fraise à côté du bloc, du côté du bord Y de la pièce (avant ou arrière selon le coin choisi), à moins de 10 mm, sous le dessus du bloc.' };
/* 1.742 : choix du coin où le bloc est posé, comme dans gSender : un carré (la pièce vue de dessus) et un point à chaque coin */
const CORNERS = { tl: 'Arrière gauche', tr: 'Arrière droit', bl: 'Avant gauche', br: 'Avant droit' };
function cornerPick() { const cn = CF.prbCorner || 'bl';
  return '<div class="cnc-corner"><div class="cnc-cq" role="radiogroup" aria-label="Coin du bloc">' + ['tl', 'tr', 'bl', 'br'].map(k => '<button class="' + k + (k === cn ? ' on' : '') + '" data-c="pcorner" data-v="' + k + '" role="radio" aria-checked="' + (k === cn) + '" title="' + CORNERS[k] + '" aria-label="' + CORNERS[k] + '"></button>').join('') + '</div><div class="cnc-s"><b>Coin du bloc</b><br><span>' + CORNERS[cn] + '</span></div></div>'; }
function originBody() {
  if (!conn()) return '<p class="cnc-m">Connectez d’abord la machine.</p>';
  const w = wpos(), dis = moving() && !(K.prog && K.prog.tc), st = S.stock, bl = typeof originKey === 'function' ? originKey(st) === 'bl' : true, o = stockO();
  let h = (allSet() && !K.prog ? '<div class="cnc-row" style="justify-content:space-between;margin-bottom:6px"><span class="cnc-s">✓ X Y Z définis</span><button class="cnc-btn sm" data-c="wsRedo">Refaire l’origine pièce</button></div>' : '') /* après un arrêt ou une erreur, les étapes se refont */ + '<div class="cnc-box info cnc-row" style="gap:10px"><svg width="70" height="50" viewBox="0 0 70 50" style="flex:none"><rect x="6" y="6" width="58" height="38" fill="var(--stock)" stroke="var(--stock-edge)"/><circle cx="' + (6 + 58 * Math.min(1, Math.max(0, o.ox / (+st.w || 1)))) + '" cy="' + (44 - 38 * Math.min(1, Math.max(0, o.oy / (+st.h || 1)))) + '" r="4.5" fill="var(--danger)"/></svg><span>Origine du projet : <b>' + esc(tr(originLabel(st))) + '</b>, Z0 sur ' + (st.originZ === 'bottom' ? '<b>la table</b>' : '<b>le dessus du brut</b>') + '.</span></div>';
  if (K.prog && K.prog.tc) h += '<div class="cnc-box warn"><b class="t">Changement d’outil en cours</b>Refaites seulement le <b>Z</b> (fenêtre de droite).</div>';
  if (K.wcoWas) h += '<div class="cnc-box warn"><b class="t">Origine pièce changée pendant l’arrêt</b>Avant : X ' + f2(K.wcoWas[0]) + ' · Y ' + f2(K.wcoWas[1]) + ' · Z ' + f2(K.wcoWas[2]) + '<br>Maintenant : X ' + f2(K.wco[0]) + ' · Y ' + f2(K.wco[1]) + ' · Z ' + f2(K.wco[2]) + ' (coordonnées machine)<div style="margin-top:6px"><button class="cnc-btn sm pri" data-c="wcoBack">Remettre celle d’avant</button> <button class="cnc-btn sm" data-c="wcoKeep">Garder la nouvelle</button></div></div>';
  if (K.originLost) h += '<div class="cnc-box warn"><b class="t">Origine pièce à refaire</b>Sans fins de course, un arrêt pendant un mouvement fait perdre la position.</div>';
  { const w = savedWcs(); if (w && !allSet() && !K.originLost) h += '<div class="cnc-box"><b class="t">Origine enregistrée dans la machine</b>G5' + (3 + K.wcs) + ' : X ' + f2(w[0]) + ' · Y ' + f2(w[1]) + ' · Z ' + f2(w[2]) + (K.homed || !limOn() ? '<div class="cnc-row wrap" style="margin-top:6px;gap:6px"><button class="cnc-btn sm" data-c="keepG54">Garder X Y Z</button><button class="cnc-btn sm" data-c="keepXY">Garder X Y, refaire Z</button></div><div class="cnc-s cnc-m" style="margin-top:4px">Même pièce restée en place. Garder X Y Z : même fraise, même longueur sortie. Sinon, refaites seulement Z. Pour une nouvelle origine, ignorez cet encadré.</div>' : '<div class="cnc-s cnc-m" style="margin-top:4px">Faites d’abord la prise d’origine machine : l’origine enregistrée n’est juste qu’après.</div>') + '</div>'; }
  h += U.probeOpen ? '<p class="cnc-s" style="margin:4px 0">Le menu <b>⌖ Palpage et zéro</b> est ouvert en haut de ce panneau : capteur, ou zéro Z à la main sur cale ou plaque.</p>' : '<button class="cnc-btn pri big" style="margin:4px 0" data-c="probeT">⌖ Ouvrir le palpage et zéro Z</button>';
  h += '<p class="cnc-s" style="margin:6px 0">X et Y à la main : approchez la fraise avec le pavé, puis <b>↺</b> dans le panneau (ou tapez une cote dans la colonne « Pièce » : elle devient la nouvelle référence, la machine ne bouge pas).</p>';
  h += '<div class="cnc-chips">' + AX.map(a => '<span class="cnc-chip ' + (K.ws[a] ? 'ok' : '') + '">' + (K.ws[a] ? '✓' : '○') + ' ' + a.toUpperCase() + '</span>').join('') + '</div>';
  if (allSet() && !(K.prog && K.prog.tc)) h += '<div class="cnc-box ok cnc-s"><b class="t">Vérifiez avant de continuer</b>Envoyez la fraise au-dessus de X0 Y0 et regardez si elle est bien à l’origine de la pièce.</div><div class="cnc-row"><button class="cnc-btn" data-c="goto" ' + (canJog() ? '' : 'disabled') + '>Aller au-dessus de X0 Y0</button><button class="cnc-btn pri" style="flex:1" data-c="go4">Continuer →</button></div>';
  return h;
}
function launchBody() {
  if (!conn()) return '<p class="cnc-m">Connectez d’abord la machine.</p>';
  const P = progInfo(), C = checks();
  let h = '';
  if (K.prog && K.prog.err) h += '<div class="cnc-box err"><b class="t">Erreur de la machine, ligne ' + K.prog.err.ln + '</b><code>' + esc(K.prog.err.line) + '</code> → ' + esc(K.prog.err.e) + '' + errNote(K.prog.err) + '<div class="cnc-row" style="margin-top:7px"><button class="cnc-btn sm" data-c="errGo">Ignorer et reprendre</button><button class="cnc-btn sm" data-c="stop">Arrêter</button></div></div>';
  if (K.prog && K.st === 'Hold' && !K.prog.tc && !K.prog.err) h += K.prog.m0 ? '<div class="cnc-box warn"><b class="t">Pause demandée par le programme</b>' + esc(K.prog.m0) + '<br>Une fois prêt : ▶ Reprendre en bas du panneau.</div>' : '<div class="cnc-box warn"><b class="t">En pause</b>▶ Reprendre en bas du panneau.</div>';
  h += spBox(); h += sdBox();
  const has2 = S.tps.some(t => t.visible && t.face === 2), has1 = S.tps.some(t => t.visible && t.face !== 2); if (has2 && !has1) U.face = 2; if (has1 && !has2) U.face = 1;
  if (false) h += '<div class="cnc-lbl" style="margin-top:0">Projet double face : une face à la fois</div><div class="cnc-seg"><button class="' + (U.face !== 2 ? 'on' : '') + '" data-c="face" data-v="1" ' + (K.prog ? 'disabled' : '') + '>Face 1 (dessus)</button><button class="' + (U.face === 2 ? 'on' : '') + '" data-c="face" data-v="2" ' + (K.prog ? 'disabled' : '') + '>Face 2 (dessous)</button></div><p class="cnc-s cnc-m" style="margin:5px 0 0">Après la face 1 : retournez la pièce, refaites l’origine pièce (étape 3), puis usinez la face 2.</p>';
  h += '<div class="cnc-lbl"' + (has1 && has2 ? '' : ' style="margin-top:0"') + '>Programme (parcours visibles)</div>' + (P.tps.length ? P.tps.map((t, i) => { const tl = (S.tools || []).find(x => x.id === t.toolId); return '<div class="cnc-op"><span class="cnc-sw" style="background:var(--' + ({ profile: 'pf', pocket: 'pk', vcarve: 'vc', drill: 'dr', thread: 'th', chamfer: 'ch', relief: 'rl' }[t.type] || 'accent') + ')"></span><b>' + (i + 1) + '. ' + esc(t.name) + '</b><span class="cnc-m">' + esc(tl ? tl.name : '') + (t.face === 2 ? ' · face 2' : '') + '</span></div>'; }).join('') : '<p class="cnc-m cnc-s">Aucun parcours visible et calculé.</p>');
  h += '<div class="cnc-s cnc-m" style="margin:4px 0">Temps estimé : <b>' + fmtT(P.t) + '</b> · ' + P.L.length + ' lignes · ' + (new Set(P.tools)).size + ' outil(s)' + ((new Set(P.tools)).size > 1 ? ' (changement guidé)' : '') + '</div>';
  if (S.tps.some(t => t.visible && t.stale)) h += '<button class="cnc-btn sm" data-act="tpRecalc">⟳ Recalculer les parcours</button>';
  h += '<div class="cnc-lbl">Contrôles automatiques</div>' + C.map(c => '<div class="cnc-ck ' + (c.ok ? c.wa ? 'wa' : 'ok' : 'no') + '"><i>' + (c.ok ? c.wa ? '!' : '✓' : '✗') + '</i>' + c.t + '</div>').join('');
  h += '<div class="cnc-lbl">À vérifier par vous</div>' + LAUNCH.map(l => chk('launch', l[0], l[1]())).join('');
  if (!K.prog) h += canStart() ? '<div class="cnc-box ok cnc-s">Tout est prêt : <b>▶ Démarrer</b> en bas du panneau. Restez près de la machine.</div>' : '<div class="cnc-box cnc-s cnc-m">▶ Démarrer s’active quand tout est vert et coché.</div>';
  if (K.finished) h += '<div class="cnc-box ok cnc-s"><b class="t">✓ Usinage terminé</b>Attendez l’arrêt de la broche, aspirez les copeaux, puis débridez la pièce.</div>';
  return h;
}

/* ---------------- commandes du bas ---------------- */
function ctlRender() {
  if (!ctl) return;
  ctl.innerHTML = '<div class="cnc-sec">Déplacements</div><div class="cnc-jog" title="Clavier : flèches, PgUp, PgDn (souris sur la vue) · maintenir = continu"><div class="cnc-padw"><div class="cnc-pad">' +
    [[-1, 1, ci('arrow', 18, -90), 1], [0, 1, '<b class="cy">Y</b>+'], [1, 1, ci('arrow', 18), 1], [-1, 0, '<b class="cx">X</b>−'], null, [1, 0, '<b class="cx">X</b>+'], [-1, -1, ci('arrow', 18, 180), 1], [0, -1, '<b class="cy">Y</b>−'], [1, -1, ci('arrow', 18, 90), 1]].map(b => b ? '<button class="cnc-pb' + (b[3] ? ' dg' : '') + '" data-j="' + b[0] + ',' + b[1] + ',0"' + (b[3] ? ' aria-label="' + tr('Déplacer en diagonale') + ' X' + (b[0] > 0 ? '+' : '−') + ' Y' + (b[1] > 0 ? '+' : '−') + '"' : '') + '>' + b[2] + '</button>' : '<button class="cnc-pb xy0" data-c="padHome" title="Remonte si besoin, puis va au-dessus de X0 Y0 (cliquer deux fois)">' + (U.homeConfirm ? 'OK ?' : '<b class="cx">X</b><b class="cy">Y</b>0') + '</button>').join('') +
    '</div><div class="cnc-zpad"><button class="cnc-pb" data-j="0,0,1"><b class="cz">Z</b>+</button><span></span><button class="cnc-pb" data-j="0,0,-1"><b class="cz">Z</b>−</button></div>' +
    '</div><div class="cnc-stepl"><div><div class="cnc-s cnc-m">Pas (mm)</div><div class="cnc-seg">' + CF.steps.map(s => '<button class="' + (+CF.step === +s ? 'on' : '') + '" data-c="step" data-v="' + s + '">' + f2(s, s < 1 ? 1 : 0) + '</button>').join('') + '</div></div>' +
    '<div class="cnc-jf"><div class="cnc-s cnc-m">Vitesse <b data-live="jf">' + CF.jogF + '</b> mm/min</div><input type="range" min="100" max="6000" step="100" value="' + CF.jogF + '" data-cf="jogF"></div></div></div>' +
    (aVis() ? '<div class="cnc-arow"><div class="cnc-sec">Axe rotatif ' + aL() + '</div><div class="cnc-row wrap" style="gap:6px;align-items:center"><button class="cnc-pb" data-ja="-1"><b>' + aL() + '</b>−</button><button class="cnc-pb" data-ja="1"><b>' + aL() + '</b>+</button><span class="cnc-s">' + aL() + ' <b data-live="apos">–</b>°</span><button class="cnc-btn sm" data-c="aZero" title="L’angle actuel devient l’angle 0 de la pièce (G10 L20 ' + aL() + '0)">' + aL() + '0 ici</button><button class="cnc-btn sm" data-c="aGo0" title="Tourne jusqu’à l’angle 0 de la pièce">Aller à ' + aL() + '0</button></div><div class="cnc-row" style="gap:6px;margin-top:6px;align-items:center"><span class="cnc-s cnc-m">Pas (°)</span><div class="cnc-seg">' + [1, 5, 15, 90].map(v => '<button class="' + (+CF.aStep === v ? 'on' : '') + '" data-c="aStep" data-v="' + v + '">' + v + '</button>').join('') + '</div></div></div>' : '') +
    '<div class="cnc-runbox"><div class="cnc-sec">Usinage</div><div class="cnc-row" style="gap:6px"><button class="cnc-btn" style="flex:1" data-c="spin" data-live="bspin">' + ci('spin') + '<span>Broche (M3)</span></button><button class="cnc-btn" style="flex:1" data-c="cool" data-live="bcool">' + ci('drop') + '<span>Arrosage (M8)</span></button></div>' +
    '<div class="cnc-run"><button class="cnc-rb go" data-c="start" data-live="bstart">' + ci('play') + '<span>Démarrer</span></button><button class="cnc-rb pa" data-c="pause" data-live="bpause">' + ci('pause') + '<span>Pause</span></button><button class="cnc-rb st" data-c="stop" data-live="bstop" title="Échap">' + ci('stop') + '<span>Arrêt</span></button></div>' +
    '<div class="cnc-ovr"><span>Avance</span><input type="range" min="10" max="200" step="10" value="100" data-ovr="f"><b data-live="ovf">100 %</b></div>' +
    '<div class="cnc-ovr"><span>Broche</span><input type="range" min="10" max="200" step="10" value="100" data-ovr="s"><b data-live="ovs">100 %</b></div></div>';
  qa('[data-j]', ctl).forEach(b => {
    const v = b.dataset.j.split(',').map(Number); let tm = 0, cont = false;
    b.onpointerdown = e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { } cont = false; tm = setTimeout(() => { cont = true; jogStart(v); }, 350); };
    b.onpointerup = () => { clearTimeout(tm); if (cont) jogStop(); else jogStep(v); };
    b.onpointercancel = () => { clearTimeout(tm); jogStop(); };
  });
  qa('[data-ja]', ctl).forEach(b => { const d = +b.dataset.ja; let tm = 0, cont = false; /* 1.707 : axe rotatif, appui court = un pas, maintenu = continu */
    b.onpointerdown = e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { } cont = false; tm = setTimeout(() => { cont = true; jogA(d, true); }, 350); };
    b.onpointerup = () => { clearTimeout(tm); if (cont) jogStop(); else jogA(d, false); }; b.onpointercancel = () => { clearTimeout(tm); jogStop(); }; });
  qa('[data-ovr]', ctl).forEach(r => { r.onchange = () => ovrSet(r.dataset.ovr, +r.value); r.ondblclick = () => { r.value = 100; ovrSet(r.dataset.ovr, 100); }; });
  live();
}
function ovrSet(k, v) { if (!K.T) return; const cur = k === 'f' ? K.ov[0] : K.ov[2]; if (v === 100) { rt(k === 'f' ? '\x90' : '\x99'); return; } let d = Math.round((v - cur) / 10); const up = k === 'f' ? '\x91' : '\x9a', dn = k === 'f' ? '\x92' : '\x9b'; for (; d > 0; d--) rt(up); for (; d < 0; d++) rt(dn); log('> ' + (k === 'f' ? 'avance' : 'broche') + ' ' + v + ' %', 's'); }

/* ---------------- cartouches de la vue 3D ---------------- */
function ovRender() {
  if (!ov || curTab !== 'usiner') return; const P = progInfo(), old = q('#cncFloat'), sc = old ? old.scrollTop : 0;
  ov.innerHTML = '<div id="cncPill" role="status" aria-live="polite"></div>' + (alarmBanner() || '<div id="cncGuide"></div>') + '<div id="cncFloat" class="cnc-float' + (U.floatMin ? ' min' : '') + '">' + (U.floatMin ? '<div class="cnc-fh"><button class="cnc-btn sm cnc-rail" data-c="floatT" title="Déplier le panneau Données" aria-label="Déplier le panneau Données">' + ci('panel', 18) + '<span>Données</span></button></div>' : '') + '<div class="cnc-fh"' + (U.floatMin ? ' hidden' : '') + '><b>Données</b><label class="cnc-sw2" title="Étapes guidées et vérifications avant le démarrage"><input type="checkbox" data-cfb="guide" ' + (CF.guide ? 'checked' : '') + (K.prog ? ' disabled' : '') + '><span></span>Vérifications</label><button class="cnc-btn sm" data-c="floatT" title="Replier le panneau Données" aria-label="Replier le panneau Données">' + ci('panel', 16) + '</button></div>' + (U.floatMin ? '' :
    extCard() + resumeCard() + (EXT ? '' : faceCard()) + (false ? '<div class="cnc-test"><b>Version test.</b> Pilotage d’une vraie machine : restez près de l’arrêt d’urgence.</div>' : '') + tcCard() + (U.probeOpen && !(K.prog && K.prog.tc) && conn() ? probeCard() : '') + (U.gridOpen ? gridCard() : '') +
    '<div class="cnc-card2"><div class="cnc-ch"><span>Encombrement du programme (mm)</span><button data-c="posT">' + (U.posOpen ? '–' : '+') + '</button></div>' + (U.posOpen ? '<table class="cnc-bb"><tr><th></th><th>min</th><th>max</th><th>taille</th></tr>' + AX.map((a, i) => '<tr><th>' + a.toUpperCase() + '</th><td data-live="bn' + a + '">' + (P.has ? f2(P.mn[i]) : '–') + '</td><td data-live="bx' + a + '">' + (P.has ? f2(P.mx[i]) : '–') + '</td><td>' + (P.has ? f2(P.mx[i] - P.mn[i], 1) : '–') + '</td></tr>').join('') + '</table>' : '') + '</div>' +
    '<div class="cnc-card2"><div class="cnc-ch"><span>Usinage</span><button data-c="runT">' + (U.runOpen ? '–' : '+') + '</button></div>' + (U.runOpen ? '<div class="cnc-kv"><span>Écoulé</span><span data-live="tel">0:00</span><span>Restant</span><span data-live="trest"></span></div><div class="cnc-prog"><i data-live="pbar"></i></div><div class="cnc-kv"><span>Avance réelle</span><span data-live="fcur"></span><span>Broche</span><span data-live="scur"></span><span>Outil</span><span data-live="tcur"></span><span>Suivant</span><span data-live="tnext"></span></div><div class="cnc-gl" data-live="gl"></div>' : '') + '</div>' +
    '<div id="cncVols"></div>') + '</div>';
  panel(); const f = q('#cncFloat'); if (f) f.scrollTop = U.fTop ? 0 : sc; U.fTop = false; live();
}

/* ---------------- panneau Usiner : connexion, coordonnées ---------------- */
function drRender() { // console et macros, en bas du panneau
  const el = q('#cncDr'); if (!el) return;
  el.innerHTML = '<div class="cnc-dr"><header data-c="drawer"><span>' + ci('chev', 14, U.drawer ? 0 : -90) + '</span><b>Console et macros</b><span class="cnc-s">(utilisateurs avancés)</span></header>' + (U.drawer ? '<div class="cnc-mac">' + CF.macros.map((m, i) => '<button data-c="macro" data-i="' + i + '" ' + (conn() && !K.prog ? '' : 'disabled') + '>' + esc(m.n) + '</button>').join('') + '</div>' + conHtml('c1') : '') + '</div>';
  conRender();
}
function topRender() {
  if (!scroll || curTab !== 'usiner') return; const ser = 'serial' in navigator, c = conn(), dis = !c || moving() || !!K.prog;
  let h = '<div class="cnc-sec first">Machine</div><div class="cnc-top"><div class="cnc-cwrap' + (U.conOpen ? ' open' : '') + '" style="flex:1">';
  if (!K.T) h += '<button class="cnc-btn pri big" data-c="conMenu">' + ci('plug') + 'Connecter ' + ci('chev', 14) + '</button><div class="cnc-cmenu"><div class="cnc-ct">USB</div>' +
    (U.ports || []).map((p, i) => '<button class="cnc-ci" data-c="conPort" data-i="' + i + '"><span class="ic">' + ci('plug') + '</span><span><b>' + esc(portName(p)) + '</b><small>Déjà autorisé · ' + CF.baud + ' bauds</small></span></button>').join('') +
    '<button class="cnc-ci" data-c="conSerial" ' + (ser ? '' : 'disabled') + '><span class="ic">' + ci('plus') + '</span><span><b>Choisir un port USB…</b><small>' + (ser ? 'Le navigateur affiche la liste des appareils' : 'Navigateur non compatible : Chrome, Edge ou Firefox 151+') + '</small></span></button>' +
    '<div class="cnc-ct">Wi-Fi</div><div class="cnc-ci cnc-wifi"><span class="ic">' + ci('wifi') + '</span><span style="flex:1"><b>Wi-Fi : FluidNC ou GRBL ESP32</b><small>Adresse IP de la carte ou fluidnc.local</small><span class="cnc-row" style="gap:6px;margin-top:4px"><input id="cncWsHost" type="text" spellcheck="false" placeholder="192.168.1.50" value="' + esc(CF.wsHost || '') + '" style="flex:1;min-width:0"><button class="cnc-btn sm pri" data-c="conWs">Connecter</button></span></span></div>' +
    '<div class="cnc-ct">Essai sans machine</div><button class="cnc-ci" data-c="conSim" data-k="sim"><span class="ic">' + ci('flask') + '</span><span><b>Machine simulée – GRBL 1.1</b><small>Avec fins de course</small></span></button><button class="cnc-ci" data-c="conSim" data-k="simf"><span class="ic">' + ci('flask') + '</span><span><b>Machine simulée – FluidNC</b><small>Prise d’origine axe par axe</small></span></button><button class="cnc-ci" data-c="conSim" data-k="simn"><span class="ic">' + ci('flask') + '</span><span><b>Machine simulée sans fins de course</b><small>GRBL 1.1</small></span></button>' + (CF.virt || []).map(v => '<button class="cnc-ci" data-c="conSim" data-k="virt:' + esc(v.id) + '"><span class="ic">' + ci('flask') + '</span><span><b>' + esc(v.name) + ' (virtuelle)</b><small>' + esc(virtSum(v.set)) + '</small></span></button>').join('') +
    '<div class="cnc-ct">Aide</div><button class="cnc-ci" data-c="drivers"><span class="ic">' + ci('info') + '</span><span><b>La machine n’apparaît pas ?</b><small>Pilotes USB (Arduino, ESP32, FluidNC…)</small></span></button></div>';
  else h += '<button class="cnc-btn big cnc-conn" data-c="conMenu">' + (K.st === 'Conn' ? 'Connexion…' : '<span class="cnc-cdot ' + (K.st === 'Alarm' ? 'al' : '') + '"></span>' + esc(K.ctrl || 'Connectée') + ' · ' + esc(K.kind === 'sim' ? 'simulée' : K.kind === 'ws' ? 'Wi-Fi' : 'USB')) + ' ' + ci('chev', 14) + '</button><div class="cnc-cmenu"><div class="cnc-ct">' + esc(K.name) + '</div><button class="cnc-ci" data-c="disc"><span class="ic">' + ci('eject') + '</span><span><b>Déconnecter</b></span></button></div>';
  const homeB = '<button class="cnc-btn cnc-gear cnc-gozero' + (c && limOn() && !K.homed && CF.guide ? ' pri' : '') + '" data-c="home" ' + (c && limOn() && !moving() && !K.prog && ['Idle', 'Alarm'].includes(K.st) ? '' : 'disabled') + ' title="Prise d’origine machine : ' + (c && !limOn() ? 'Pas de fins de course sur cette machine' : 'Envoie chaque axe sur son fin de course ($H)') + '" aria-label="Prise d’origine machine">' + ci('home', 18) + (K.homed ? '<i class="cnc-ok">✓</i>' : '') + '</button>';
  h += '</div>' + homeB + '<button class="cnc-btn cnc-gear" data-c="mset" title="Paramètres machine : réglages $$, déplacements, capteur, manette, macros, console" aria-label="Paramètres machine">' + ci('gear', 18) + '</button></div>';

  const jd = !(c && canJog());
  h += '<div class="cnc-icons"><select class="cnc-wcs" data-wcs="1" aria-label="Repère de travail" ' + (c && !K.prog && !moving() ? '' : 'disabled') + ' title="Repère de travail actif">' + [1, 2, 3, 4, 5, 6].map(n => '<option value="' + n + '" ' + (K.wcs === n ? 'selected' : '') + '>G5' + (3 + n) + '</option>').join('') + '</select>' +
    '<button class="cnc-btn cnc-ib" data-c="goHome" ' + (c && K.homed && canJog() ? '' : 'disabled') + ' title="' + (K.homed ? 'Aller à l’origine machine : Z d’abord, puis X Y' : 'Aller à l’origine machine (faites d’abord la prise d’origine)') + '" aria-label="Aller à l’origine machine">' + ci('corner', 18) + '</button>' +
    '<button class="cnc-btn cnc-ib' + (U.menu === 'goto' ? ' pri' : '') + '" data-c="menu" data-v="goto" ' + (c ? '' : 'disabled') + ' title="Aller à… (coordonnées, coins et centre de la pièce)" aria-label="Aller à…">' + ci('goto', 18) + '</button>' +
    '<button class="cnc-btn cnc-ib' + (U.menu === 'pos' ? ' pri' : '') + '" data-c="menu" data-v="pos" ' + (c ? '' : 'disabled') + ' title="Positions enregistrées" aria-label="Positions enregistrées">' + ci('bookmark', 18) + '</button>' +
    '<button class="cnc-btn cnc-ib cnc-pr' + (U.probeOpen || U.gridOpen ? ' pri' : '') + '" data-c="probeT" ' + (c ? '' : 'disabled') + ' title="Palpage et zéro Z à la main (panneau de droite)">' + ci('probe') + 'Palper</button>' +
    '<button class="cnc-btn cnc-ib cnc-z0" data-c="zeroAll" ' + (c && !K.prog && !moving() ? '' : 'disabled') + ' title="Zéro X et Y ici : la position actuelle de la fraise devient X0 Y0 (G10 L20 X0 Y0)">' + ci('origin') + '<b class="cx">X</b><b class="cy">Y</b>0 ici</button></div>';
  if (U.menu === 'goto' && c) { const g = U.go || (U.go = { x: '', y: '', z: '', m: false }); h += '<div class="cnc-menu"><div class="cnc-row" style="justify-content:space-between"><b>Aller à…</b><div class="cnc-seg"><button class="' + (!g.m ? 'on' : '') + '" data-c="goM" data-v="0">Pièce</button><button class="' + (g.m ? 'on' : '') + '" data-c="goM" data-v="1">Machine</button></div></div>' +
    '<div class="cnc-gor">' + AX.map(a => '<label><b class="cnc-axl ' + a + '">' + a.toUpperCase() + '</b><input type="number" step="0.1" data-go="' + a + '" value="' + esc(g[a]) + '" placeholder="="></label>').join('') + '<button class="cnc-btn pri" data-c="goGo" ' + (jd ? 'disabled' : '') + '>Aller</button></div><p class="cnc-s cnc-m" style="margin:4px 0 6px">Case vide : l’axe ne bouge pas. Si la fraise doit monter, Z part en premier ; si elle doit descendre, Z part en dernier.</p>' +
    '<div class="cnc-lbl" style="margin-top:4px">Repères de la pièce (fraise à la hauteur de sécurité)</div><div class="cnc-gq">' + [['XY0', 'X0 Y0'], ['c', 'Centre'], ['fl', 'Avant gauche'], ['fr', 'Avant droit'], ['bl', 'Arrière gauche'], ['br', 'Arrière droit'], ['zs', 'Z sécurité']].map(x => '<button class="cnc-btn sm" data-c="goQ" data-v="' + x[0] + '" ' + (jd ? 'disabled' : '') + '>' + x[1] + '</button>').join('') + '</div>' +
    '<div class="cnc-lbl" style="margin-top:8px">Machine</div><div class="cnc-gq"><button class="cnc-btn sm" data-c="goHome" ' + (jd || !K.homed ? 'disabled' : '') + ' title="' + (K.homed ? 'Retour à la position du home (prise d’origine) : Z monte d’abord, puis X et Y' : 'Faites d’abord une prise d’origine ($H) : sans elle, la position du home n’est pas connue') + '">Position du home (Z, puis X Y)</button></div>' + (K.homed ? '' : '<p class="cnc-s cnc-m" style="margin:4px 0 0">Position du home : faites d’abord une prise d’origine.</p>') + '</div>'; } /* 1.778 : le home dans « Aller à… » */
  if (U.menu === 'pos' && c) { const P = CF.pos || []; h += '<div class="cnc-menu"><b>Positions enregistrées</b>' + (K.homed ? '' : '<p class="cnc-s" style="color:var(--warn);margin:4px 0">Sans prise d’origine, une position enregistrée n’est pas fiable d’une session à l’autre.</p>') +
    (P.length ? P.map((x, i) => '<div class="cnc-pos"><span><b>' + esc(x.n) + '</b><small>X ' + f2(x.m[0], 1) + ' · Y ' + f2(x.m[1], 1) + ' · Z ' + f2(x.m[2], 1) + ' (machine)</small></span><button class="cnc-btn sm pri" data-c="posGo" data-i="' + i + '" ' + (jd ? 'disabled' : '') + '>Aller</button><button class="cnc-btn sm" data-c="posDel" data-i="' + i + '" title="Supprimer cette position" aria-label="Supprimer cette position"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="display:block" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button></div>').join('') : '<p class="cnc-s cnc-m" style="margin:5px 0">Aucune position. Exemples : changement d’outil, aspiration, chargement de la pièce.</p>') +
    '<div class="cnc-row" style="margin-top:6px"><input id="cncPosN" placeholder="Nom de la position actuelle" style="flex:1"><button class="cnc-btn sm" data-c="posAdd">Enregistrer ici</button></div></div>'; }
  h += '<div class="cnc-sec">Position</div><div class="cnc-coord"><div class="cnc-crow cnc-chd"><span></span><span>Zéro</span><span>Pièce <span class="cnc-badge">G5' + (3 + K.wcs) + '</span></span><span>Machine</span><span>Aller</span></div>' +
    AX.map((a, i) => '<div class="cnc-crow"><b class="cnc-axl ' + a + '">' + a.toUpperCase() + '</b><button class="cnc-btn sm" data-c="zero" data-a="' + a + '" ' + (dis ? 'disabled' : '') + ' title="Zéro ' + a.toUpperCase() + ' ici (G10 L20 P1 ' + a.toUpperCase() + '0)" aria-label="Zéro ' + a.toUpperCase() + ' ici">' + ci('reset', 15) + '</button><input class="cnc-wsin ' + a + (K.ws[a] ? ' set' : '') + '" aria-label="Position pièce ' + a.toUpperCase() + '" type="number" step="0.01" data-wsin="' + a + '" title="Tapez une cote puis Entrée : la position actuelle prend cette valeur" ' + (dis ? 'disabled' : '') + '><span class="cnc-mv" data-live="m' + a + '">–</span><button class="cnc-btn sm" data-c="goAx" data-a="' + a + '" ' + (c && K.ws[a] && canJog() ? '' : 'disabled') + ' title="' + (a === 'z' ? 'Aller 1 mm au-dessus du dessus du brut' : 'Aller à ' + a.toUpperCase() + '0') + '" aria-label="Aller à ' + a.toUpperCase() + '0">' + ci('arrowTo', 15) + '</button></div>').join('') +
    '</div>';
  scroll.innerHTML = h; live();
}
const L$ = k => qa('[data-live="' + k + '"]');
const setL = (k, t) => { for (const e of L$(k)) if (e.textContent !== t) e.textContent = t; };
function live() {
  if (U.gridOpen && curTab === 'usiner') { const sg = [conn(), K.st, K.busy, K.busy === 'grid' ? 0 : moving(), !!K.prog, !!(GR && GR.g)].join(); if (sg !== U.gpSig) { U.gpSig = sg; ovRender(); return; } if (K.busy === 'grid') gridLive(); } /* carte « Palper une surface » : suit l'état de la machine */
  if (!pane) return; const w = wpos(), P = K.prog, I = PI_;
  if (curTab === 'usiner') { if (aVis()) { const ap = aPos(); setL('apos', ap == null ? '–' : f2(ap)); }
    const o = allSet() || K.T; setL('ox', o ? f2(w[0]) : '–'); setL('oy', o ? f2(w[1]) : '–'); setL('oz', o ? f2(w[2]) : '–'); if (!U.edit) AX.forEach((a, i) => setL('w' + a, f2(w[i]))); qa('[data-wsin]').forEach(e => { if (document.activeElement !== e) { const v = K.T ? (Math.round(w[AX.indexOf(e.dataset.wsin)] * 1000) / 1000).toFixed(3) : ''; if (e.value !== v) e.value = v; } }); AX.forEach((a, i) => setL('m' + a, K.T ? f2(K.mpos[i]) : '–'));
    setL('mp', 'MPos  X ' + f2(K.mpos[0]) + '  Y ' + f2(K.mpos[1]) + '  Z ' + f2(K.mpos[2]));
    const pill = q('#cncPill'); if (pill) { const s = P && P.tc ? 'Tool' : K.busy === 'probe' ? 'Probe' : K.st; pill.className = s; pill.textContent = '● ' + (ST_FR[s] || s) + (K.T && K.ctrl ? ' · ' + K.ctrl : ''); }
    const lon = /P/.test(K.pn); for (const e of L$('led')) e.classList.toggle('on', lon); setL('ledt', lon ? 'fermé' : 'ouvert'); if (lon && U.prbAsk && !U.prbSeen) { U.prbSeen = true; ovRender(); tcRender(); } /* vérification avant palpage : contact vu */
    if (I && allSet() && K.homed && K.set[130]) AX.forEach((a, i) => { const tr0 = K.set[130 + i], neg = K.sp[i] < 0, lo = K.wco[i] + I.mn[i], hi = K.wco[i] + I.mx[i]; for (const e of L$('bn' + a)) e.classList.toggle('cnc-bad', lo < (neg ? -tr0 : 0) - 0.01); for (const e of L$('bx' + a)) e.classList.toggle('cnc-bad', hi > (neg ? 0 : tr0) + 0.01); });
    if (I) { const tot = I.t, done = P ? (I.cum[Math.max(0, P.acked - 1)] || 0) : K.finished ? tot : 0, el = P ? (Date.now() - P.t0) / 1000 : 0; setL('tel', fmtT(el)); setL('trest', fmtT(Math.max(0, tot - done) / ((K.ov[0] || 100) / 100))); for (const e of L$('pbar')) e.style.width = (tot ? Math.min(100, done / tot * 100) : 0) + '%';
      let nx = '—'; if (P) { for (let i = P.i; i < P.L.length; i++) if (P.L[i].tc !== null) { nx = tName(P.L[i].tc); break; } } else if ((new Set(I.tools)).size > 1) nx = tName(I.tools[1]);
      segLive(); setL('tnext', nx); setL('gl', P && P.L[P.acked] ? 'N' + (P.L[P.acked].ln || P.acked + 1) + '  ' + (P.L[P.acked].t || P.L[P.acked].raw) : ''); }
    setL('fcur', Math.round(K.fs[0] || 0) + ' mm/min'); setL('scur', K.fs[1] ? Math.round(K.fs[1]) + ' tr/min' : 'arrêtée'); { const t0 = !P && I && I.tools && I.tools.length ? I.tools[0] : K.tool; setL('tcur', t0 !== null && t0 !== undefined ? tName(t0) + (!P && t0 !== K.tool ? ' ' + tr('(à monter)') : '') : '—'); } // avant le départ : la première fraise du programme
    setL('ovf', (K.ov[0] || 100) + ' %'); setL('ovs', (K.ov[2] || 100) + ' %');
    for (const r of qa('[data-ovr]', ctl)) if (document.activeElement !== r) r.value = r.dataset.ovr === 'f' ? K.ov[0] || 100 : K.ov[2] || 100;
  }
  const bs = L$('bstart')[0]; if (bs) { const hold = P && K.st === 'Hold' && !P.tc && !P.err; bs.disabled = !(canStart() || hold); { const sp = bs.querySelector('span'), t = hold ? 'Reprendre' : 'Démarrer'; if (sp && sp.textContent !== t) sp.textContent = t; } }
  const bp = L$('bpause')[0]; if (bp) bp.disabled = !(K.st === 'Run' || K.st === 'Jog' || K.st === 'Home');
  const bt = L$('bstop')[0]; if (bt) bt.disabled = !K.T;
  const jd = !canJog() && !jogging; if (ctl) { qa('.cnc-pb', ctl).forEach(b => b.disabled = jd); qa('[data-c=spin],[data-c=cool]', ctl).forEach(b => b.disabled = !conn() || (!!K.prog && b.dataset.c === 'spin' && !(K.st === 'Hold' && !K.prog.tc && !K.spWait))); const so = spinOn(), co = coolOn(); for (const b of L$('bspin')) { const k = so ? 'stop|Arrêt broche (M5)' : 'spin|Broche (M3)'; if (b.dataset.k !== k) { b.dataset.k = k; b.innerHTML = ci(k.split('|')[0]) + '<span>' + k.split('|')[1] + '</span>'; } b.classList.toggle('pri', so); } for (const b of L$('bcool')) { const k = co ? 'stop|Arrêt arrosage (M9)' : 'drop|Arrosage (M8)'; if (b.dataset.k !== k) { b.dataset.k = k; b.innerHTML = ci(k.split('|')[0]) + '<span>' + k.split('|')[1] + '</span>'; } b.classList.toggle('pri', co); } }
  setL('jf', String(CF.jogF));
}
setInterval(() => { if (curTab === 'usiner') { live(); guideRender(); } }, 250);

/* outil dans la vue 3D (appelé par rvOverlay) */
window.cncOverlay = g => {
  if (curTab !== 'usiner' || typeof rvProj !== 'function' || !RV.mvp) return; if (EXT) extDraw(g); if (!K.T) return;
  if (K.homed && K.set[130] && K.set[131] && K.set[132]) { // course de la machine, en pointillés
    const tv = [K.set[130], K.set[131], K.set[132]], R = AX.map((a, i) => K.sp[i] > 0 ? [0, tv[i]] : [-tv[i], 0]), m2i = (x, y, z) => rvProj(toV([x - K.wco[0], y - K.wco[1], z - K.wco[2]]));
    const C = [0, 1, 2, 3, 4, 5, 6, 7].map(k => m2i(R[0][k & 1], R[1][(k >> 1) & 1], R[2][(k >> 2) & 1])), E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    g.save(); g.setLineDash([6, 5]); g.strokeStyle = tok('--v-course'); g.lineWidth = 1.3; g.beginPath(); for (const [a, b] of E) { g.moveTo(C[a][0], C[a][1]); g.lineTo(C[b][0], C[b][1]); } g.stroke(); g.setLineDash([]);
    g.fillStyle = tok('--v-course-text'); g.font = '600 11px ' + tok('--v-f-sys'); g.fillText('Course machine ' + tv[0] + ' × ' + tv[1] + ' × ' + tv[2] + ' mm', C[6][0] + 6, C[6][1] - 6); g.restore(); }
  const pts = K.pts, curP = K.prog || !pts ? null : progInfo(); if (pts && !K.prog && curP && curP.pts !== pts) { K.pts = null; K.doneK = -1; K.trail0 = 0; K.finished = false; } // autre programme choisi (parcours, face) : le tracé gris du précédent disparaît
  if (K.pts && K.doneK >= 0 && allSet()) { g.strokeStyle = tok('--v-done'); g.lineWidth = 2.2; g.lineJoin = 'round'; g.beginPath(); const xy = EXT && XD && XD.pts === pts ? XD.xy : null; const k0 = Math.min(K.trail0 || 0, K.doneK); for (let k = k0; k <= K.doneK && k < pts.length; k++) { const s = xy ? [xy[2 * k], xy[2 * k + 1]] : rvProj(toV(pts[k].p)); k > k0 ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1]); } if (K.prog) { const s = rvProj(toV(wpos())); g.lineTo(s[0], s[1]); } g.stroke(); }
  if (!K.prog && U.fromOpen && conn()) { /* 1.686 : point de reprise choisi (ligne, temps ou curseur) : trajet jusque-là en pointillés, repère sur la pièce */
    const P = progInfo(); if (P.has && P.pts && P.pts.length) { const li = U.fromLi != null && lnOf(P.L, U.fromLi) === U.fromLn ? U.fromLi : resumeIdx(U.fromLn || 1), Q = resumePlan(li), at = Q.at || Q.first;
      const xy = EXT && XD && XD.pts === P.pts ? XD.xy : null, pr = k => xy ? [xy[2 * k], xy[2 * k + 1]] : rvProj(toV(P.pts[k].p));
      g.save(); g.strokeStyle = tok('--v-done'); g.globalAlpha = .9; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); let n = 0; for (let k = 0; k < P.pts.length && P.pts[k].li < li; k++) { const s2 = pr(k); n++ ? g.lineTo(s2[0], s2[1]) : g.moveTo(s2[0], s2[1]); } g.stroke(); g.setLineDash([]);
      if (at) { const s2 = rvProj(toV(at)), top = rvProj(toV([at[0], at[1], at[2] + 30])); g.strokeStyle = '#e2560f'; g.fillStyle = '#e2560f'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(top[0], top[1]); g.lineTo(s2[0], s2[1]); g.stroke(); g.beginPath(); g.arc(s2[0], s2[1], 7, 0, 7); g.stroke(); g.beginPath(); g.arc(s2[0], s2[1], 2.5, 0, 7); g.fill();
        const lb = tr('Reprise') + ' · ' + trf('ligne {n}', { n: Q.ln }) + ' · ' + fmtT(P.t - Q.rest); g.font = '600 12px ' + tok('--v-f-sys'); const w = g.measureText(lb).width; g.fillStyle = 'rgba(20,20,20,.78)'; g.fillRect(top[0] + 6, top[1] - 16, w + 10, 20); g.fillStyle = '#fff'; g.fillText(lb, top[0] + 11, top[1] - 2); }
      g.restore(); } }
  const p = wpos(), d = curToolDia(), a = rvProj(toV(p)), b = rvProj(toV([p[0], p[1], p[2] + 25])), c = rvProj(toV([p[0], p[1], p[2] + 40])), e = rvProj(toV([p[0], p[1], p[2] + 110])), u = rvProj(toV([p[0] + 10, p[1], p[2]])), v = rvProj(toV([p[0], p[1] + 10, p[2]]));
  const k = Math.max(Math.hypot(u[0] - a[0], u[1] - a[1]), Math.hypot(v[0] - a[0], v[1] - a[1])) / 10;
  g.lineCap = 'butt'; g.globalAlpha = .4; g.strokeStyle = '#4a4f57'; g.lineWidth = Math.max(8, 46 * k); g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(e[0], e[1]); g.stroke(); g.globalAlpha = 1;
  g.strokeStyle = '#7b828c'; g.lineWidth = Math.max(4, 16 * k); g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.stroke();
  { // partie coupante : silhouette selon le type de fraise (droite, hémisphérique, en V…)
    const t = curTool(), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, wmin = 1 / Math.max(k, .01), Lf = [], Rt = [];
    for (let i = 0; i <= 40; i++) { const h = 25 * i / 40, r = Math.max(toolRad(t, h), i ? wmin : 0) * k, x = a[0] + (b[0] - a[0]) * i / 40, y = a[1] + (b[1] - a[1]) * i / 40; Lf.push([x + nx * r, y + ny * r]); Rt.push([x - nx * r, y - ny * r]); }
    const P = Lf.concat(Rt.reverse()); g.fillStyle = '#b4bac2'; g.strokeStyle = '#6f757e'; g.lineWidth = 1; g.beginPath(); P.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill(); g.stroke(); }
  g.fillStyle = K.fs[1] ? '#e2560f' : '#1e1c19'; g.beginPath(); g.arc(a[0], a[1], 2, 0, 7); g.fill();
  if (K.prog && K.pts && K.pts.length) { /* 1.686 : ligne et temps en cours, à côté de la fraise (issue 102) */ const P = K.prog, sg = K.pts[Math.min(K.pts.length - 1, Math.max(0, K.doneK) + 1)], li = sg ? sg.li : P.acked, I = PI_, tt = I && I.cum ? I.cum[Math.max(0, li - 1)] || 0 : 0;
    const lb = trf('ligne {n}', { n: lnOf(P.L, li) }) + (I && I.t ? ' · ' + fmtT(tt) + ' / ' + fmtT(I.t) : ''); g.font = '600 12px ' + tok('--v-f-sys'); const w = g.measureText(lb).width; g.fillStyle = 'rgba(20,20,20,.78)'; g.fillRect(e[0] + 8, e[1] - 4, w + 10, 20); g.fillStyle = '#fff'; g.fillText(lb, e[0] + 13, e[1] + 10); }
};

/* ---------------- fenêtre « Paramètres machine » ---------------- */
function msetOpen(t) {
  if (t) U.mtab = t; let el = q('#cncMset'); if (!el) { el = document.createElement('div'); el.id = 'cncMset'; el.className = 'cnc-modal'; el.addEventListener('mousedown', e => { if (e.target === el) el.remove(); }); document.body.appendChild(el); }
  const T = [['machine', 'Machine'], ['moves', 'Déplacements'], ['probe', 'Capteur'], ['pad', 'Manette'], ['macros', 'Macros'], ['console', 'Console']]; let b = '';
  if (U.mtab === 'machine') {
    b += '<div class="cnc-row wrap" style="margin-bottom:10px"><label class="cnc-s">Vitesse de la liaison USB <select data-cf="baud">' + [115200, 250000, 230400, 57600, 38400].map(v => '<option ' + (+CF.baud === v ? 'selected' : '') + '>' + v + '</option>').join('') + '</select></label><span class="cnc-s cnc-m">(prise en compte à la prochaine connexion)</span></div>';
    if (K.fluid) b += '<div class="cnc-box info"><b class="t">FluidNC : la configuration est dans config.yaml</b>Les réglages de la carte sont dans le fichier <code>config.yaml</code> (les $ ci-dessous sont partiels).<div class="cnc-row wrap" style="margin-top:7px"><button class="cnc-btn sm" data-c="fDump" ' + (conn() ? '' : 'disabled') + '>Télécharger config.yaml</button><button class="cnc-btn sm" data-c="fSd" ' + (conn() ? '' : 'disabled') + '>Fichiers de la carte ($SD/List)</button><button class="cnc-btn sm" disabled title="Pas encore disponible">Envoyer un config.yaml…</button></div></div>';
    if (U.impSet) { const L = U.impSet, diff = Object.entries(L).filter(([k, v]) => +K.set[k] !== +v); b += '<div class="cnc-box warn"><b class="t">Réglages $ importés : ' + Object.keys(L).length + '</b>' + (conn() ? diff.length + ' différent(s) de la machine : ' + esc(diff.slice(0, 12).map(([k, v]) => '$' + k + '=' + v).join(' · ')) + (diff.length > 12 ? '…' : '') : 'Connectez la machine pour les lui envoyer.') + '<div class="cnc-row" style="margin-top:7px"><button class="cnc-btn sm pri" data-c="impSend" ' + (conn() && !K.prog && diff.length ? '' : 'disabled') + '>Envoyer à la machine</button><button class="cnc-btn sm" data-c="impDrop">Ignorer</button><button class="cnc-btn sm" data-c="virtNew" data-src="imp" title="Une machine simulée qui reprend ces réglages : courses, vitesses, prise d’origine, axe A">Créer une machine virtuelle</button></div></div>'; }
    const keys = Object.keys(K.set).map(Number).sort((a, b) => a - b);
    b += keys.length ? '<table class="cnc-set"><tr><th>Code</th><th>Réglage</th><th>Valeur</th></tr>' + keys.map(k => '<tr><td class="c">$' + k + '</td><td>' + esc(SETS[k] || '') + (SETH[k] ? '<div class="cnc-s cnc-m" style="margin-top:2px">' + esc(SETH[k]) + '</div>' : '') + '</td><td><input type="number" step="any" value="' + K.set[k] + '" data-set="' + k + '" ' + (conn() && !K.prog ? '' : 'disabled') + '></td></tr>').join('') + '</table><div class="cnc-row" style="margin-top:10px"><button class="cnc-btn sm" data-c="setSave">Enregistrer les $$ dans un fichier</button><button class="cnc-btn sm" data-c="setRead" ' + (conn() ? '' : 'disabled') + '>Relire ($$)</button>' + (K.kind !== 'sim' ? '<button class="cnc-btn sm" data-c="virtNew" data-src="mach" title="Une machine simulée qui reprend les réglages de cette machine : pour préparer et essayer sans l’allumer">Machine virtuelle de celle-ci</button>' : '') + '<span class="cnc-s cnc-m">Une valeur modifiée est envoyée tout de suite à la machine.</span></div>' : '<p class="cnc-m">Connectez la machine pour lire ses réglages ($$).</p>';
    b += '<div class="cnc-lbl">Machines virtuelles</div>' + ((CF.virt || []).length ? (CF.virt || []).map(v => '<div class="cnc-row" style="margin:3px 0"><span style="flex:1"><b>' + esc(v.name) + '</b> <span class="cnc-s cnc-m">' + esc(virtSum(v.set)) + '</span></span><button class="cnc-btn sm" data-c="virtDel" data-id="' + esc(v.id) + '">Supprimer</button></div>').join('') : '') + '<p class="cnc-s cnc-m" style="margin:4px 0 0">Une machine simulée qui reprend les réglages $$ d’une vraie machine (courses, vitesses, prise d’origine, axe A) : importez son fichier $$ ci-dessus ou, machine branchée, « Machine virtuelle de celle-ci ». Elle apparaît dans Connecter › Essai sans machine.</p>';
  } else if (U.mtab === 'moves') {
    b = '<div class="cnc-lbl" style="margin-top:0">Les 4 pas du pavé (mm)</div><div class="cnc-row">' + CF.steps.map((s, i) => '<input type="number" step="0.01" value="' + s + '" data-step="' + i + '" style="width:80px">').join('') + '</div><div class="cnc-lbl">Vitesse de déplacement manuel (mm/min)</div><input type="number" value="' + CF.jogF + '" data-cf="jogF"><div class="cnc-lbl">Broche</div><label class="cnc-chk"><input type="checkbox" data-cfb="m3" ' + (CF.m3 ? 'checked' : '') + '><span>La broche est commandée par la machine (M3 / M5). Décochez pour une défonceuse allumée à la main.</span></label>' +
      (K.kind === 'sim' || !K.T ? '<div class="cnc-lbl">Machine simulée : vitesse de la simulation</div><div class="cnc-seg">' + [1, 10, 50].map(v => '<button class="' + (+CF.sim === v ? 'on' : '') + '" data-c="simSp" data-v="' + v + '">× ' + v + '</button>').join('') + '</div>' : '');
  } else if (U.mtab === 'probe') {
    b = '<label class="cnc-chk" style="margin-bottom:10px"><input type="checkbox" data-cfb="probe" ' + (CF.probe ? 'checked' : '') + '><span><b>J’ai un capteur</b> (plaque Z ou bloc XYZ branché sur la machine). Sinon, l’origine pièce et le changement d’outil se font à la main.</span></label>' + '<label class="cnc-chk" style="margin-bottom:10px"><input type="checkbox" data-cfb="prbChk" ' + (CF.prbChk !== false ? 'checked' : '') + '><span><b>Vérifier le contact avant de palper</b> : le palpage attend que le voyant de la sonde soit passé à « fermé » (un test fait avant d’appuyer sur Palper compte).</span></label>' + '<div class="cnc-kv" style="max-width:470px;gap:8px 16px;align-items:center;margin-bottom:12px"><span><b>Épaisseur de la cale</b> pour le zéro Z à la main (mm, 0 = directement sur la pièce)</span><span><input type="number" step="0.01" min="0" value="' + CF.shim + '" data-cf="shim"></span><span><b>Épaisseur de la plaque Z</b> (capteur ou zéro à la main, mm)</span><span><input type="number" step="0.1" value="' + CF.plate + '" data-cf="plate"></span></div><p class="cnc-s cnc-m" style="margin:-6px 0 12px">Feuille de papier ≈ 0,1 mm. Cale ou plaque : mesurez-la au pied à coulisse. Sans capteur, « Zéro Z sur plaque » se fait en descendant la fraise jusqu’à toucher la plaque.</p>' + (CF.probe ? '' : '<div style="opacity:.5;pointer-events:none">') + '<div class="cnc-kv" style="max-width:470px;gap:8px 16px;align-items:center"><span><b>Bloc XYZ : hauteur</b> (du dessous au dessus du bloc, pour le zéro Z en XYZ, mm)</span><span><input type="number" step="0.1" value="' + CF.blockZ + '" data-cf="blockZ"></span><span><b>Bloc XYZ : paroi</b> (distance entre la face palpée et le bord de la pièce, pour X et Y, mm)</span><span><input type="number" step="0.1" value="' + CF.blockOff + '" data-cf="blockOff"></span><span>Vérifier avant de palper (position de la fraise, contact)</span><span><input type="checkbox" data-cfb="prbChk" ' + (CF.prbChk !== false ? 'checked' : '') + '></span><span>Vitesse de palpage (mm/min)</span><span><input type="number" value="' + CF.probeF + '" data-cf="probeF"></span><span>Distance maxi de recherche en Z (mm)</span><span><input type="number" value="' + CF.probeDist + '" data-cf="probeDist"></span><span>Dégagement après palpage (mm)</span><span><input type="number" value="' + CF.retract + '" data-cf="retract"></span></div><p class="cnc-s cnc-m">Le Z se palpe en deux passes : une rapide, puis une lente plus précise. Les côtés X et Y se palpent 8 mm sous le dessus du bloc.</p>' + (CF.probe ? '' : '</div>');
  } else if (U.mtab === 'pad') {
    let gp = null; try { gp = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean); } catch { }
    const N = Math.max(12, gp ? gp.buttons.length : 16), G = CF.gp, opt = sel => '<option value="">—</option>' + GPA.map(c => '<optgroup label="' + c.c + '">' + c.i.map(x => '<option value="' + x[0] + '" ' + (sel === x[0] ? 'selected' : '') + '>' + x[1] + '</option>').join('') + '</optgroup>').join('');
    const bsel = (k, v) => '<select data-gpk="' + k + '"><option value="-1">Aucun</option>' + Array.from({ length: N }, (_, i) => '<option value="' + i + '" ' + (+v === i ? 'selected' : '') + '>Bouton ' + i + '</option>').join('') + '</select>';
    b = '<div class="cnc-row wrap" style="margin-bottom:9px;gap:10px"><b>Manette</b><span class="cnc-chip ' + (gp ? 'ok' : '') + '" id="cncGpId">' + (gp ? 'Détectée : ' + esc(gp.id.slice(0, 60)) : 'Non détectée : appuyez sur un bouton de la manette') + '</span><label class="cnc-chk"><input type="checkbox" data-gpo="on" ' + (G.on ? 'checked' : '') + '><span>Manette active</span></label></div>' +
      '<div class="cnc-box info cnc-s">Appuyez sur un bouton de la manette : sa ligne s’allume dans le tableau. Choisissez ensuite son action. Pendant que cet onglet est ouvert, la manette ne commande pas la machine.</div>' +
      '<div class="cnc-row wrap" style="gap:18px;margin:8px 0"><label class="cnc-s">Bouton de sécurité (à maintenir pour bouger) ' + bsel('lock', G.lock) + '</label><label class="cnc-s">Bouton « 2ᵉ action » (comme une touche Fn) ' + bsel('fn', G.fn) + '</label></div>' +
      '<div class="cnc-row" style="align-items:flex-start;gap:18px;flex-wrap:wrap"><table class="cnc-set" style="width:auto" id="cncGpT"><tr><th>Bouton</th><th>Action</th><th>2ᵉ action (avec le bouton 2ᵉ action)</th></tr>' +
      Array.from({ length: N }, (_, i) => '<tr data-gprow="' + i + '"><td><b>' + i + '</b>' + (+G.lock === i ? ' <span class="cnc-chip">sécurité</span>' : +G.fn === i ? ' <span class="cnc-chip">2ᵉ action</span>' : '') + '</td><td><select data-gpa="' + i + '">' + opt(G.a[i] || '') + '</select></td><td><select data-gpa2="' + i + '">' + opt(G.a2[i] || '') + '</select></td></tr>').join('') + '</table>' +
      '<div><table class="cnc-set" style="width:auto"><tr><th>Stick</th><th>Action</th><th>Inverser</th><th></th></tr>' + [['Stick 1 gauche / droite', 0], ['Stick 1 haut / bas', 1], ['Stick 2 gauche / droite', 2], ['Stick 2 haut / bas', 3]].map(r => '<tr><td>' + r[0] + '</td><td><select data-gps="' + r[1] + '">' + [['', '—'], ['x', 'Jog X'], ['y', 'Jog Y'], ['z', 'Jog Z'], ['feed', 'Avance ±10 %'], ['spin', 'Broche ±10 %'], ['step', 'Pas suivant / précédent']].map(o => '<option value="' + o[0] + '" ' + ((G.sa[r[1]] || '') === o[0] ? 'selected' : '') + '>' + o[1] + '</option>').join('') + '</select></td><td><input type="checkbox" data-gpinv="' + r[1] + '" ' + (G.si[r[1]] ? 'checked' : '') + '></td><td><span class="cnc-bar"><i data-gpax="' + r[1] + '"></i></span></td></tr>').join('') +
      '<tr><td>Zone morte</td><td colspan="3"><input type="number" value="' + G.thr + '" data-gpt="thr" style="width:64px"> %</td></tr></table><p class="cnc-s cnc-m" style="max-width:300px">Les sticks déplacent la machine seulement en maintenant le bouton de sécurité. Les déplacements suivent la vitesse réglée sous le pavé.</p>' +
      '<div class="cnc-row"><button class="cnc-btn sm" data-c="gpReset">Valeurs par défaut</button></div></div></div>';
  } else if (U.mtab === 'macros') {
    b = '<p class="cnc-s cnc-m">Boutons de G-code personnalisés, sous « Console et macros » dans l’onglet Usiner.</p>' + CF.macros.map((m, i) => '<div class="cnc-row" style="align-items:flex-start;margin-bottom:7px"><input value="' + esc(m.n) + '" data-mn="' + i + '" style="width:160px"><textarea rows="2" data-mg="' + i + '" style="flex:1;font:12px var(--f-mono);background:var(--input);color:var(--ink);border:1px solid var(--line);border-radius:var(--r);padding:5px">' + esc(m.g) + '</textarea><button class="cnc-btn sm" data-c="macro" data-i="' + i + '" ' + (conn() && !K.prog ? '' : 'disabled') + '>▶</button></div>').join('');
  } else b = conHtml('c2') + '<p class="cnc-s cnc-m">Exemples : <code>?</code> <code>$$</code> <code>$I</code> <code>$G</code> <code>$#</code> <code>$X</code> <code>$H</code> <code>G0 Z5</code>. Les commandes sont refusées pendant l’usinage.</p>';
  el.innerHTML = '<div class="cnc-mb"><div class="cnc-mh"><h2>Paramètres machine' + (K.ctrl ? ' – ' + esc(K.ctrl) : '') + '</h2><button class="cnc-btn sm" data-c="cfExp" title="Enregistre dans un fichier les réglages de l’onglet Usiner (pas, capteur, manette, macros) et les $ de la machine connectée">⤓ Exporter les réglages</button><button class="cnc-btn sm" data-c="cfImp" title="Relit un fichier de réglages COPO (.json) ou une liste de $n=valeur">⤒ Importer…</button><input type="file" id="cncImp" accept=".json,.txt,.nc,.gcode,text/plain,application/json" hidden><button class="cnc-btn sm" data-c="msetX">✕</button></div><div class="cnc-mt">' + T.map(t => '<button class="' + (U.mtab === t[0] ? 'on' : '') + '" data-c="mtab" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div><div class="cnc-mbody">' + b + '</div></div>';
  conRender();
}
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
async function capture(line) { for (let i = 0; i < 50 && (K.fly.length || K.out.length); i++) await sleep(50); return new Promise((res, rej) => { if (!K.T) return rej('off'); const it = { line, cb: null, quiet: false }; K.cap = { lines: [], res, rej }; K.out.push(it); pump(); }); }

/* ---------------- console ---------------- */
function conHtml(id) { return '<div class="cnc-con" data-notr id="' + id + '"></div><div class="cnc-cin"><input id="' + id + 'in" placeholder="Commande (ex. $$, ?, G0 Z5)…" data-con="1"><button class="cnc-btn sm" data-c="conSend" data-i="' + id + '">Envoyer</button></div><label class="cnc-chk cnc-s"><input type="checkbox" data-u="hideOk" ' + (U.hideOk ? 'checked' : '') + '><span>Masquer les « ok »</span></label>'; }
function conRender() { for (const id of ['c1', 'c2']) { const e = document.getElementById(id); if (!e) continue; e.innerHTML = LOG.slice(-250).map(l => '<div class="' + (l.c || '') + '">' + esc(l.c === 's' || /^>/.test(l.t) || typeof tr !== 'function' ? l.t : tr(l.t)) + '</div>').join(''); e.scrollTop = e.scrollHeight; } }
async function conSend(id) { const i = document.getElementById(id + 'in'); if (!i) return; const v = i.value.trim(); if (!v) return; i.value = ''; U.hist.push(v); U.hi = U.hist.length; if (!conn()) { log('Non connectée', 'e'); return; } if (K.prog) { log('Refusé pendant l’usinage', 'e'); return; }
  if (v === '?') { rt('?'); log('> ?', 's'); return; } try { await cmd(v); } catch { } if (/^\$X$/i.test(v)) { K.alarm = null; } if (/^G10/i.test(v)) { const W = v.toUpperCase(); AX.forEach(a => { if (W.includes(a.toUpperCase())) K.ws[a] = true; }); } ui(); }
async function runMacro(i) { const m = CF.macros[i]; if (!m || !conn() || K.prog) return; for (const l of m.g.split('\n').map(x => x.trim()).filter(Boolean)) { try { await cmd(l); } catch { break; } } }

/* ---------------- événements ---------------- */
/* 1.713 : carte SD par le Wi-Fi (FluidNC, et GRBL sur ESP32 : Grbl_Esp32, MKS DLC32, cartes à interface ESP3D).
   Envoi : POST multipart sur http://<carte>/upload (même requête que l'interface web de la carte) ; la réponse n'est pas lisible depuis COPO (autre origine),
   donc on vérifie en relisant la liste des fichiers. Liste, lancement, suppression : $SD/List, $SD/Run=, $SD/Delete= (FluidNC et Grbl_Esp32).
   Pendant l'usinage, la carte lit le fichier elle-même (plus de risque de coupure Wi-Fi) ; l'état donne l'avancement (|SD:pourcentage,fichier). */
const sdOk = () => K.kind === 'ws' && conn();
const sdHost = () => String(CF.wsHost || '').trim().replace(/^(wss?|https?):\/\//i, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
const sdCmd = { list: () => '$SD/List', run: n => '$SD/Run=' + n, del: n => '$SD/Delete=' + n }; /* mêmes commandes sur FluidNC et Grbl_Esp32 (MKS DLC32…) */
function sdFileName() { const b = String((S.meta && S.meta.name) || document.title || 'copo').replace(/\s*[-–·|].*$/, ''); const a = b.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'copo'; return a + '.nc'; }
async function sdList() { if (!sdOk()) return []; try { const L = await capture(sdCmd.list()); const F = []; for (const l of L) { const m = /FILE:\s*([^|\]]+)\|SIZE:\s*(\d+)/i.exec(l); if (m) { const n = m[1].trim().replace(/^\/sd(?=\/)/, ''); F.push({ name: n, size: +m[2] }); } } U.sdFiles = F; return F; } catch (e) { say('Liste de la carte SD refusée : ' + e); U.sdFiles = []; return []; } }
async function sdUpload() { if (!sdOk()) return; if (moving() || K.prog || K.sdJob) { say('Attendez la fin du mouvement en cours.'); return; } const P = progInfo(); if (!P.tps.length) { say('Aucun parcours à envoyer : cochez-en au moins un.'); return; }
  if (P.L.filter(it => it.tc != null).length > 1 || (P.tools && P.tools.length > 1)) { say('Ce programme utilise plusieurs fraises : depuis la carte SD, la machine ne s’arrêterait pas pour le changement d’outil. Envoyez un programme par fraise (décochez les parcours des autres fraises), ou usinez-le en direct.'); return; }
  const name = sdFileName(), txt = P.L.map(it => it.raw).join('\n') + '\n', blob = new Blob([txt], { type: 'text/plain' }), fd = new FormData(); fd.append('path', '/'); fd.append(name + 'S', String(blob.size)); fd.append('myfile[]', blob, '/' + name);
  U.sdBusy = 'Envoi de ' + name + ' (' + Math.round(blob.size / 1024) + ' ko)…'; ui();
  const hst = sdHost(), tas = /^(localhost|127\.|\[?::1\]?$)/i.test(hst) ? 'loopback' : 'local'; /* espace d'adresses annoncé (Chrome : pas de blocage « contenu mixte » vers le réseau local) */
  try { try { await fetch('http://' + hst + '/upload', { method: 'POST', body: fd, mode: 'no-cors', targetAddressSpace: tas }); } catch (e1) { await fetch('http://' + hst + '/upload', { method: 'POST', body: fd, mode: 'no-cors' }); } } catch (e) { U.sdBusy = ''; ui(); say('Envoi refusé par le navigateur ou la carte : ' + ((e && e.message) || e) + '. Chrome ou Edge récents, et acceptez la question sur les appareils du réseau local.'); return; }
  await sleep(600); const F = await sdList(), f = F.find(x => x.name.replace(/^\//, '').toLowerCase() === name.toLowerCase()); U.sdBusy = '';
  if (f && f.size === blob.size) { U.sdLast = '/' + f.name.replace(/^\//, ''); say('Programme envoyé sur la carte SD : ' + name + ' (' + Math.round(blob.size / 1024) + ' ko, vérifié).'); }
  else if (f) say('Fichier ' + name + ' trouvé sur la carte, mais sa taille (' + f.size + ' octets) diffère de l’envoi (' + blob.size + ') : renvoyez-le.');
  else say('Le fichier ' + name + ' n’apparaît pas sur la carte SD. Vérifiez qu’une carte SD est insérée, puis réessayez.');
  ui(); }
async function sdRun(n) { if (!sdOk() || !n) return; if (!['Idle'].includes(K.st)) { say('La machine doit être au repos (Idle) pour lancer un programme.'); return; } if (!allSet()) { say('Définissez d’abord l’origine pièce X Y Z : le programme de la carte s’en sert.'); return; }
  try { K.sdJob = n.replace(/^\//, ''); K.sdPct = null; await cmd(sdCmd.run(n.startsWith('/') ? n : '/' + n)); say('Usinage lancé depuis la carte SD : ' + K.sdJob + '. La carte lit le fichier elle-même ; Pause, Reprendre et Arrêter restent actifs.'); } catch (e) { K.sdJob = null; say('Lancement refusé : ' + e); } ui(); }
async function sdDel(n) { if (!sdOk() || !n) return; try { await cmd(sdCmd.del(n.startsWith('/') ? n : '/' + n)); } catch (e) { say('Suppression refusée : ' + e); } await sdList(); ui(); }
function sdBox() { if (!sdOk()) return '';
  if (K.sdJob) return '<div class="cnc-box"><b class="t">Usinage depuis la carte SD</b>' + esc(K.sdJob) + ' · <b>' + (K.sdPct == null ? '…' : f2(K.sdPct)) + ' %</b><div class="cnc-row wrap" style="gap:6px;margin-top:6px"><button class="cnc-btn sm" data-c="sdPause">' + (K.st === 'Hold' ? 'Reprendre' : 'Pause') + '</button><button class="cnc-btn sm danger" data-c="sdStop">Arrêter</button></div></div>';
  const F = U.sdFiles || []; return '<div class="cnc-box"><b class="t">Carte SD de la machine (Wi-Fi)</b><div class="cnc-s cnc-m">Le programme est copié sur la carte SD, puis la carte l’usine elle-même : une coupure du Wi-Fi ne l’arrête plus.</div>' +
    (U.sdBusy ? '<div class="cnc-s" style="margin-top:6px">' + esc(U.sdBusy) + '</div>' : '<div class="cnc-row wrap" style="gap:6px;margin-top:6px"><button class="cnc-btn sm pri" data-c="sdUp">Envoyer le programme sur la carte SD</button><button class="cnc-btn sm" data-c="sdLs">Fichiers de la carte</button></div>') +
    (F.length ? '<div style="margin-top:6px">' + F.slice(0, 30).map(f => '<div class="cnc-row" style="gap:6px;align-items:center;margin-top:2px"><span class="cnc-s" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(f.name) + '">' + esc(f.name.replace(/^\//, '')) + (U.sdLast && U.sdLast.toLowerCase() === ('/' + f.name.replace(/^\//, '')).toLowerCase() ? ' · <b>envoyé</b>' : '') + ' <span class="cnc-m">' + Math.max(1, Math.round(f.size / 1024)) + ' ko</span></span><button class="cnc-btn sm" data-c="sdRun" data-v="' + esc(f.name) + '">Lancer</button><button class="cnc-btn sm" data-c="sdDel" data-v="' + esc(f.name) + '" title="Supprimer de la carte">✕</button></div>').join('') + '</div>' : '') + '</div>'; }
function spPauseTog() { if (!(K.prog && K.st === 'Hold' && !K.spWait)) return; rt('\x9E'); K.spOff = !K.spOff; log('— Broche ' + (K.spOff ? 'arrêtée' : 'rallumée') + ' pendant la pause —', 'm'); ovRender(); ui(); }
async function onClick(e) {
  const b = e.target.closest('[data-c]'); if (!b || b.disabled) return; const c = b.dataset.c;
  switch (c) {
    case 'vol': U.vol = U.vol === +b.dataset.n ? 0 : +b.dataset.n; panel(); break;
    case 'conMenu': U.conOpen = !U.conOpen; if (U.conOpen && !K.T && 'serial' in navigator) { try { U.ports = await navigator.serial.getPorts(); } catch { U.ports = []; } } topRender(); break;
    case 'goHome': { if (!K.homed || !canJog()) break; const po = +K.set[27] || 1, v = i => K.sp[i] > 0 ? po : -po; K.busy = 'goto'; ui(); try { await seq(['G53 G0 Z' + n3(v(2)), 'G53 G0 X' + n3(v(0)) + ' Y' + n3(v(1))]); await waitIdle(); } catch { } K.busy = ''; ui(); break; }
    case 'menu': U.menu = U.menu === b.dataset.v ? null : b.dataset.v; topRender(); break;
    case 'gpTab': if (b.dataset.v === '1') { U.probeOpen = false; U.gridOpen = true; } else { U.gridOpen = false; U.probeOpen = true; } ovRender(); topRender(); break;
    case 'gridT': U.gridOpen = !U.gridOpen; if (U.gridOpen && U.floatMin) { U.floatMin = false; q('#rv3').classList.remove('cnc-fmin'); } ovRender(); break;
    case 'gpSet': GP[b.dataset.k] = b.dataset.v; gpSave(); ovRender(); break;
    case 'gpCorner': { const o = stockO(), w = wpos(); GP['c' + b.dataset.v] = [w[0] + o.ox, w[1] + o.oy]; ovRender(); break; }
    case 'gpGo': gridRun(false); break;
    case 'gpResume': gridRun(true); break;
    case 'gpPause': if (GR) GR.pause = true; break;
    case 'gpStop': if (GR) GR.stop = true; break;
    case 'gpCsv': { const g = probeStore().grids[+b.dataset.v]; if (g) download((g.name || 'palpage').replace(/[^\w\- ]+/g, '_') + '.csv', gpCsv(g)); break; }
    case 'gpRen': { const g = probeStore().grids[+b.dataset.v]; const n = g && prompt('Nom du palpage', g.name); if (n) { g.name = n; commit(false); ovRender(); } break; }
    case 'gpDel': { const pg = probeStore(), g = pg.grids[+b.dataset.v]; if (g && confirm('Supprimer « ' + g.name + ' » ?')) { pg.grids.splice(+b.dataset.v, 1); if (GR && GR.g === g) GR = null; commit(false); ovRender(); } break; }
    case 'gpImp': window.cncGridImport(b.dataset.v === 'fit'); break;
    case 'probeT': if (U.gridOpen) { U.gridOpen = false; ovRender(); topRender(); break; } U.probeOpen = !U.probeOpen; if (U.probeOpen && U.floatMin) { U.floatMin = false; q('#rv3').classList.remove('cnc-fmin'); } ovRender(); topRender(); break;
    case 'goM': U.go.m = b.dataset.v === '1'; topRender(); break;
    case 'goGo': { const g = U.go, t = {}; AX.forEach(a => { if (String(g[a]).trim() !== '' && isFinite(+g[a])) t[a] = +g[a]; }); if (Object.keys(t).length) goTo(t, g.m); break; }
    case 'goQ': { const st = S.stock, o = stockO(), w = wpos(), sz = Math.max(w[2], (+S.machine.safeZ || 5) + o.oz), v = b.dataset.v, X = { XY0: [0, 0], c: [st.w / 2 - o.ox, st.h / 2 - o.oy], fl: [-o.ox, -o.oy], fr: [st.w - o.ox, -o.oy], bl: [-o.ox, st.h - o.oy], br: [st.w - o.ox, st.h - o.oy] }[v];
      if (v === 'zs') goTo({ z: (+S.machine.safeZ || 5) + o.oz }, false); else goTo({ x: X[0], y: X[1], z: sz }, false); break; }
    case 'posAdd': { const i = q('#cncPosN'), n = (i && i.value.trim()) || 'Position ' + ((CF.pos || []).length + 1); CF.pos = (CF.pos || []).concat([{ n, m: K.mpos.slice() }]); cfSave(); topRender(); say('Position « ' + n + ' » enregistrée.'); break; }
    case 'posDel': CF.pos.splice(+b.dataset.i, 1); cfSave(); topRender(); break;
    case 'posGo': { const x = CF.pos[+b.dataset.i]; if (x) goTo({ x: x.m[0], y: x.m[1], z: x.m[2] }, true); break; }
    case 'scX': { const el = q('#cncStart'); if (el) el.remove(); U.scOpen = false; break; }
    case 'scFix': { const c = checks()[+b.dataset.k], el = q('#cncStart'); if (el) el.remove(); U.scOpen = false; if (!c || !c.go) break;
      if (c.go.act) { if (typeof act === 'function') act(c.go.act); break; }
      const t = q(c.go.sel); if (t) { t.scrollIntoView({ block: 'center' }); t.classList.add('cnc-next'); setTimeout(() => t.classList.remove('cnc-next'), 6000); if (/probeT|conMenu/.test(c.go.sel)) t.click(); /* ouvre le menu ou la carte ; jamais la prise d’origine ni un zéro, qui font bouger ou changent l’origine */ } break; }
    case 'scGo': { const el = q('#cncStart'); if (el) el.remove(); U.scOpen = false; U.launchOk = true; progStart(); break; }
    case 'drivers': U.conOpen = false; topRender(); driversOpen(); break;
    case 'drvX': { const el = q('#cncDrv'); if (el) el.remove(); break; }
    case 'flipX': { const el = q('#cncFlip'); if (el) el.remove(); break; }
    case 'floatT': U.floatMin = !U.floatMin; q('#rv3').classList.toggle('cnc-fmin', !!U.floatMin); ovRender(); rvReq(); break;
    case 'goAx': { const a = b.dataset.a, z = Math.max(wpos()[2], safeW()); if (!canJog()) break; K.busy = 'goto'; ui(); try { await seq(a === 'z' ? ['G90', 'G0 Z' + n3(stockO().oz + 1)] : ['G90', 'G0 Z' + n3(z), 'G0 ' + a.toUpperCase() + '0']); await waitIdle(); } catch { } K.busy = ''; ui(); break; }
    case 'spin': if (K.prog && K.st === 'Hold' && !K.prog.tc) { spPauseTog(); break; } /* 1.691 : en pause, arrêt / remise en route de la broche (commande temps réel de GRBL) */
      if (!conn() || K.prog) break; if (spinOn()) { cmd('M5').catch(() => { }); U.spin = false; } else { const t = toolByNum(K.tool) || toolByNum(progInfo().tools[0]) || (S.tools || [])[0]; cmd('M3 S' + Math.round(+(t && t.rpm) || 12000)).catch(() => { }); U.spin = true; } U.spinT = Date.now(); live(); break;
    case 'cool': if (!conn()) break; { const on = coolOn(); cmd(on ? 'M9' : 'M8').catch(() => { }); U.cool = !on; U.coolT = Date.now(); live(); } break;
    case 'conPort': connect('serial', (U.ports || [])[+b.dataset.i]); break;
    case 'conSerial': connect('serial'); break;
    case 'conSim': connect(b.dataset.k); break;
    case 'conWs': { const i = q('#cncWsHost'); connect('ws', i ? i.value : ''); break; }
    case 'disc': disconnect(); break;
    case 'mset': msetOpen(); break;
    case 'msetX': { const el = q('#cncMset'); if (el) el.remove(); break; }
    case 'mtab': msetOpen(b.dataset.v); break;
    case 'home': home(); break;
    case 'homeAx': home(b.dataset.a); break;
    case 'unlock': unlock(); break;
    case 'noLim': K.noLim = true; K.homeSkip = false; ui(); break;
    case 'skipHome': K.homeSkip = true; ui(); break;
    case 'fixed': K.pieceFixed = true; U.vol = allSet() ? 4 : 3; ui(); break;
    case 'pmode': U.pmode = b.dataset.v; ovRender(); break;
    case 'paxis': U.paxis = b.dataset.v; U.prbAsk = null; ovRender(); break;
    case 'pcorner': CF.prbCorner = b.dataset.v; cfSave(); U.prbAsk = null; ovRender(); break;
    case 'probe': if (CF.prbChk !== false && !K.busy) { U.prbAsk = U.paxis; U.prbSeen = /P/.test(K.pn) || (K.prbT > (K.prbDone || 0) && Date.now() - K.prbT < 15 * 60000); /* 1.675 : un contact testé avant d'appuyer (depuis le dernier palpage, moins de 15 min) suffit : plus besoin de retourner à la machine */ ovRender(); tcRender(); } else probe(); break;
    case 'prbNo': U.prbAsk = null; ovRender(); tcRender(); break;
    case 'wcoBack': { const w = K.wcoWas; K.wcoWas = null; if (w) { try { await cmd('G10 L2 P' + (+K.wcs || 1) + ' X' + n3(w[0]) + ' Y' + n3(w[1]) + ' Z' + n3(w[2])); say('Origine pièce d’avant l’arrêt remise.'); } catch (er) { say('Refusé : ' + er); } } ui(); break; }
    case 'wcoKeep': K.wcoWas = null; ui(); break;
    case 'prbNoAsk': CF.prbChk = false; cfSave(); U.prbSeen = true; ovRender(); tcRender(); say('Test de contact désactivé : vérifiez le voyant de la sonde vous-même avant de palper (réactivable dans Paramètres machine).'); break;
    case 'prbGo': U.prbAsk = null; ovRender(); tcRender(); probe(); break;
    case 'tcProbe': U.paxis = 'Z'; probe(); break;
    case 'zPlate': setZero('z', (+CF.plate || 0) + zSurfO()); break;
    case 'zShim': setZero('z', (+CF.shim || 0) + zSurfO()); break;
    case 'tcPlate': { await setZero('z', (+CF.plate || 0) + zSurfO()); if (K.prog && K.prog.tc && K.ws.z) K.prog.tc.probed = true; tcRender(); break; }
    case 'tcPaper': { await setZero('z', (+CF.shim || 0) + zSurfO()); if (K.prog && K.prog.tc && K.ws.z) K.prog.tc.probed = true; tcRender(); break; }
    case 'msetProbe': msetOpen('probe'); break;
    case 'cfExp': cfExport(); break;
    case 'cfImp': { const i = q('#cncImp'); if (i) i.click(); break; }
    case 'impSend': impSend(); break;
    case 'impDrop': U.impSet = null; msetOpen('machine'); break;
    case 'virtNew': { const set = b.dataset.src === 'imp' ? U.impSet : K.set; if (!set || !Object.keys(set).length) break; const nm = prompt('Nom de la machine virtuelle', (U.impName || K.ctrl || 'Ma machine').replace(/\.[a-z0-9]+$/i, '')); if (!nm) break; CF.virt = (CF.virt || []).filter(v => v.name !== nm); CF.virt.push({ id: Date.now().toString(36), name: nm.slice(0, 60), set: { ...set } }); cfSave(); say('Machine virtuelle « ' + nm + ' » créée : Connecter › Essai sans machine.'); if (b.dataset.src === 'imp') U.impSet = null; msetOpen('machine'); break; }
    case 'virtDel': { const i = (CF.virt || []).findIndex(v => v.id === b.dataset.id); if (i >= 0 && confirm('Supprimer la machine virtuelle « ' + CF.virt[i].name + ' » ?')) { CF.virt.splice(i, 1); cfSave(); msetOpen('machine'); } break; }
    case 'gpReset': CF.gp = cfMerge({}).gp; cfSave(); msetOpen('pad'); break;
    case 'simTouch': if (K.sim) { K.sim.touch = performance.now() + 1500; } break;
    case 'edit': U.edit = b.dataset.a; panel(); setTimeout(() => { const i = q('#cncAxIn'); if (i) { i.focus(); i.select(); } }, 0); break;
    case 'zero': setZero(b.dataset.a, 0); break;
    case 'zeroAll': zeroAll(); break;
    case 'keepG54': keepG54(); break;
    case 'keepXY': keepXY(); break;
    case 'aZero': aZero(); break;
    case 'aGo0': aGo0(); break;
    case 'aStep': CF.aStep = +b.dataset.v; cfSave(); ctlRender(); break;
    case 'wsRedo': K.ws = { x: false, y: false, z: false }; K.finished = false; U.vol = 3; ui(); say('Refaites l’origine pièce : X et Y, puis Z.'); break;
    case 'goto': gotoOrigin(); break;
    case 'go4': U.vol = 4; panel(); break;
    case 'face': { const nf = +b.dataset.v === 2 ? 2 : 1; if (nf === (U.face === 2 ? 2 : 1)) break;
      const had = K.ws.x || K.ws.y || K.ws.z || K.pieceFixed; U.face = nf; PI_ = null;
      if (had && !K.prog) { K.ws.x = K.ws.y = K.ws.z = false; K.pieceFixed = false; K.flipTodo = nf === 2 ? 'f2' : 'f1'; K.finished = false; K.pts = null; ui(); view3d(); flipOpen(); say(flipHead() + 'retournez la pièce, puis refaites l’origine pièce.'); break; } /* l'origine faite sur l'autre face ne vaut plus */
      if (K.flipTodo) K.flipTodo = false; /* retour avant d'avoir rien refait : la pièce n'a pas été retournée */ ui(); view3d(); break; }
    case 'start': progStart(); break;
    case 'pause': pause(); break;
    case 'stop': stopAll(); break;
    case 'errGo': progResumeErr(); break;
    case 'fromOpen': U.fromOpen = true; U.fromLn = 1; U.fromLi = null; ui(); ovRender(); break;
    case 'linkCut': linkCut(); break;
    case 'spPause': spPauseTog(); break;
    case 'sdUp': sdUpload(); break;
    case 'sdLs': sdList().then(F => { if (!F.length) say('Aucun fichier sur la carte SD (ou pas de carte insérée).'); ui(); }); break;
    case 'sdRun': sdRun(b.dataset.v); break;
    case 'sdDel': sdDel(b.dataset.v); break;
    case 'sdPause': rt(K.st === 'Hold' ? '~' : '!'); break;
    case 'sdStop': stopAll(); break;
    case 'doorGo': doorClose(); rt('~'); break;
    case 'doorStop': doorClose(); stopAll(); break;
    case 'doorX': doorClose(); break;
    case 'fromClose': U.fromOpen = false; K.resume = null; ui(); ovRender(); break;
    case 'fromGo': { const inp = q('[data-c=fromLn]'); if (inp && +inp.value !== U.fromLn) { U.fromLn = +inp.value || 1; U.fromLi = null; } progFrom(U.fromLi != null && lnOf(progInfo().L, U.fromLi) === U.fromLn ? U.fromLi : resumeIdx(U.fromLn)); break; }
    case 'tcResume': tcResume(); break;
    case 'step': CF.step = +b.dataset.v; cfSave(); ctlRender(); break;
    case 'padHome': if (!allSet()) { say('Définissez d’abord l’origine pièce.'); break; } if (!U.homeConfirm) { U.homeConfirm = true; ctlRender(); setTimeout(() => { U.homeConfirm = false; ctlRender(); }, 2500); break; } U.homeConfirm = false; ctlRender(); gotoOrigin(); break;
    case 'drawer': U.drawer = !U.drawer; drRender(); break;
    case 'macro': runMacro(+b.dataset.i); break;
    case 'conSend': conSend(b.dataset.i); break;
    case 'posT': U.posOpen = !U.posOpen; ovRender(); break;

    case 'extOpen': if (!K.prog && extInp) extInp.click(); break;
    case 'extClose': extClose(); break;
    case 'runT': U.runOpen = !U.runOpen; ovRender(); break;
    case 'mpT': U.posMp = !U.posMp; ovRender(); break;
    case 'simSp': CF.sim = +b.dataset.v; cfSave(); msetOpen(); break;
    case 'setSave': download('reglages-' + (K.ctrl || 'grbl').toLowerCase() + '.txt', Object.entries(K.set).map(([k, v]) => '$' + k + '=' + v).join('\n') + '\n'); break;
    case 'setRead': K.set = {}; try { await cmd('$$'); } catch { } msetOpen(); break;
    case 'fDump': try { const L = await capture('$Config/Dump'); download('config.yaml', L.join('\n') + '\n'); } catch (er) { say('Lecture de config.yaml impossible (' + er + ').'); } break;
    case 'fSd': try { const L = await capture('$SD/List'); L.forEach(l => log(l)); U.mtab = 'console'; msetOpen(); } catch (er) { say('Lecture de la carte impossible (' + er + ').'); } break;
  }
}
async function onChange(e) {
  const t = e.target, d = t.dataset;
  if (d.c === 'fromLn') { U.fromLn = +t.value || 1; U.fromLi = null; ovRender(); return; }
  if (d.c === 'fromSl') { fromLive(+t.value); ovRender(); return; }
  if (d.c === 'fromT') { const i = fromTimeIdx(t.value); if (i < 0) { say('Temps illisible : écrivez min:s (ex. 12:30) ou h:min:s.'); ovRender(); return; } fromLive(i); ovRender(); return; }
  if (d.prg) { const v = t.value; if (v === 'copo') extClose(); else if (v === 'file') { t.value = EXT ? 'ext' : 'copo'; if (!K.prog && extInp) extInp.click(); } return; }
  if (d.u) { const [g, k] = d.u.split('.'); if (k) U[g][k] = t.checked; else U[g] = t.checked; if (d.u === 'hideOk') conRender(); else { panel(); live(); } return; }
  if (d.u2) { U[d.u2] = +t.value; return; }
  if (d.gp) { const v = +String(t.value).replace(',', '.'); if (isFinite(v)) { GP[d.gp] = v; gpSave(); } ovRender(); return; }
  if (d.gpc) { if (d.gpc === 'missStop') GP.miss = t.checked ? 'stop' : 'skip'; else GP[d.gpc] = t.checked; gpSave(); ovRender(); return; }
  if (d.tc) { if (K.prog && K.prog.tc) K.prog.tc[d.tc] = t.checked; tcRender(); return; }
  if (d.sc) { U.launch[d.sc] = t.checked; startCheck(); return; }
  if ((d.cf === 'xyDrop' || d.cf === 'xyzDepth') && !String(t.value).trim()) { CF[d.cf] = 0; cfSave(); topRender(); return; } if (d.cf === 'xyDrop' || d.cf === 'xyzDepth') setTimeout(topRender, 0);
  if (d.cf) { const old = CF[d.cf], v = cfNum(d.cf, t.value, old); if (v !== +String(t.value).replace(',', '.')) { t.value = v; if (v === old) say('Valeur invalide : ' + old + ' gardé.'); } CF[d.cf] = v; cfSave(); if (d.cf === 'jogF') setL('jf', String(CF.jogF)); if (d.cf === 'plate' || d.cf === 'blockZ' || d.cf === 'blockOff') { topRender(); tcRender(); ovRender(); } if (d.cf === 'shim') { qa('[data-cf="shim"]').forEach(x => { if (x !== t) x.value = CF.shim; }); tcRender(); topRender(); } return; }
  if (d.cfb) { CF[d.cfb] = t.checked; cfSave(); if (d.cfb === 'guide') { const g2 = q('#cfgCncGuide'); if (g2) g2.checked = CF.guide; ui(); return; } if (d.cfb === 'probe') { U.pmode = CF.probe ? 'probe' : 'hand'; const c2 = q('#cfgCncProbe'); if (c2) c2.checked = CF.probe; if (q('#cncMset')) msetOpen(); ui(); } return; }
  if (d.step !== undefined) { const x = parseFloat(String(t.value).replace(',', '.')); if (Number.isFinite(x) && x > 0 && x <= 500) CF.steps[+d.step] = x; else t.value = CF.steps[+d.step]; cfSave(); ctlRender(); return; }
  if (d.go) { U.go[d.go] = t.value; return; }
  if (d.wcs) { const n = +t.value; try { await cmd('G5' + (3 + n)); K.wcs = n; await cmd('$#', true).catch(() => { }); } catch (er) { say('Refusé : ' + er); } ui(); return; }
  if (d.wsin) { const a = d.wsin, v = t.value.trim(); t.blur(); if (v !== '' && isFinite(+v)) await setZero(a, +v); return; }
  if (d.ax) { const a = d.ax; U.edit = null; await setZero(a, +t.value); return; }
  if (d.set) { const k = d.set; try { await cmd('$' + k + '=' + t.value); K.set[k] = +t.value; say('$' + k + ' = ' + t.value + ' envoyé.'); } catch (er) { say('Refusé par la machine : ' + er); t.value = K.set[k]; } return; }
  if (d.gpa !== undefined) { if (t.value) CF.gp.a[d.gpa] = t.value; else delete CF.gp.a[d.gpa]; cfSave(); return; }
  if (d.gpa2 !== undefined) { if (t.value) CF.gp.a2[d.gpa2] = t.value; else delete CF.gp.a2[d.gpa2]; cfSave(); return; }
  if (d.gpk) { CF.gp[d.gpk] = +t.value; cfSave(); msetOpen('pad'); return; }
  if (d.gpo) { CF.gp[d.gpo] = t.checked; cfSave(); return; }
  if (t.id === 'cncImp') { const f = t.files && t.files[0]; t.value = ''; if (f) { U.impName = f.name; f.text().then(cfImportText); } return; }
  if (d.gpi) { CF.gp[d.gpi] = t.checked; cfSave(); return; }
  if (d.gps !== undefined) { CF.gp.sa[d.gps] = t.value; cfSave(); return; }
  if (d.gpinv !== undefined) { CF.gp.si[d.gpinv] = t.checked; cfSave(); return; }
  if (d.gpt) { CF.gp.thr = +t.value; cfSave(); return; }
  if (d.mn !== undefined) { CF.macros[+d.mn].n = t.value; cfSave(); return; }
  if (d.mg !== undefined) { CF.macros[+d.mg].g = t.value; cfSave(); return; }
}
document.addEventListener('keydown', e => { const t = e.target; if (t && t.dataset && t.dataset.con && e.key === 'Enter') { conSend(t.id.slice(0, -2)); e.preventDefault(); } if (t && t.id === 'cncAxIn' && e.key === 'Escape') { U.edit = null; panel(); } if (t && t.id === 'cncAxIn' && e.key === 'Enter') t.blur(); });
document.addEventListener('focusout', e => { if (e.target && e.target.id === 'cncAxIn') { setTimeout(() => { if (U.edit) { U.edit = null; panel(); } }, 0); } });

/* clavier : flèches / PgUp / PgDn quand la souris est sur la vue 3D ou sur le pavé ; Échap = arrêt */
let over = false; const held = {};
const KEYS = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0], PageUp: [0, 0, 1], PageDown: [0, 0, -1] };
window.addEventListener('keydown', e => {
  if (curTab !== 'usiner' || !K.T) return; const tg = document.activeElement, typing = tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName);
  if (e.key === 'Escape' && !typing && (moving() || K.prog || K.st === 'Hold')) { e.preventDefault(); e.stopImmediatePropagation(); stopAll(); return; }
  const v = KEYS[e.key]; if (!v || typing || !over) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat || held[e.key]) return;
  held[e.key] = { t: setTimeout(() => { held[e.key].c = true; jogStart(v); }, 350) };
}, true);
window.addEventListener('keyup', e => { const h = held[e.key]; if (!h) return; e.stopImmediatePropagation(); clearTimeout(h.t); if (h.c) jogStop(); else jogStep(KEYS[e.key]); delete held[e.key]; }, true);
window.addEventListener('blur', () => { for (const k in held) clearTimeout(held[k].t); for (const k in held) delete held[k]; jogStop(); });
window.addEventListener('beforeunload', e => { if (K.prog) { e.preventDefault(); e.returnValue = ''; } });

/* ---------------- manette ---------------- */
const GPA = [
  { c: 'Déplacements', i: [['stepP', 'Pas 1 (le plus fin)'], ['stepN', 'Pas 2'], ['stepM', 'Pas 3'], ['stepR', 'Pas 4 (le plus grand)'], ['stepC', 'Pas suivant (cycle)'], ['jX+', 'Jog X+ (droite)'], ['jX-', 'Jog X− (gauche)'], ['jY+', 'Jog Y+ (arrière)'], ['jY-', 'Jog Y− (avant)'], ['jZ+', 'Jog Z+ (haut)'], ['jZ-', 'Jog Z− (bas)'], ['jX+Y+', 'Jog X+ Y+'], ['jX+Y-', 'Jog X+ Y−'], ['jX-Y+', 'Jog X− Y+'], ['jX-Y-', 'Jog X− Y−']] },
  { c: 'Positions', i: [['park', 'Parking (1ʳᵉ macro)'], ['zeroX', 'Zéro X'], ['zeroY', 'Zéro Y'], ['zeroZ', 'Zéro Z'], ['zeroAll', 'Zéro X Y'], ['goXY', 'Aller à X0 Y0'], ['goX', 'Aller à X0'], ['goY', 'Aller à Y0'], ['goZ', 'Aller à Z0'], ['cBL', 'Coin arrière gauche'], ['cBR', 'Coin arrière droit'], ['cFL', 'Coin avant gauche'], ['cFR', 'Coin avant droit'], ['home', 'Prise d’origine']] },
  { c: 'Palpage', i: [['probe', 'Lancer le palpage'], ['pNext', 'Palpage suivant (Z, XYZ…)'], ['pPrev', 'Palpage précédent'], ['diaUp', 'Diamètre d’outil +'], ['diaDn', 'Diamètre d’outil −']] },
  { c: 'Broche', i: [['spOn', 'Broche marche (M3)'], ['spOff', 'Broche arrêt (M5)']] },
  { c: 'Arrosage', i: [['m7', 'Brouillard (M7)'], ['m8', 'Arrosage / aspiration (M8)'], ['m9', 'Arrêt arrosage (M9)']] },
  { c: 'Usinage', i: [['start', 'Démarrer / Reprendre'], ['pause', 'Pause'], ['stop', 'Arrêt (remise à zéro)']] },
  { c: 'Réglages d’avance', i: [['f+', 'Avance +1 %'], ['f++', 'Avance +10 %'], ['f-', 'Avance −1 %'], ['f--', 'Avance −10 %'], ['f0', 'Avance 100 %'], ['s+', 'Broche +1 %'], ['s++', 'Broche +10 %'], ['s-', 'Broche −1 %'], ['s--', 'Broche −10 %'], ['s0', 'Broche 100 %']] },
  { c: 'Général', i: [['gpTog', 'Manette active / inactive'], ['unlock', 'Déverrouiller ($X)'], ['reset', 'Remise à zéro (0x18)'], ['report', 'Rapport d’état (?)'], ['tcOk', 'Valider le changement d’outil'], ['hold', 'Pause immédiate (!)']] },
  { c: 'Vue 3D', i: [['v3d', 'Vue 3D'], ['vTop', 'Vue de dessus'], ['vFront', 'Vue de face'], ['vRight', 'Vue de droite'], ['vLeft', 'Vue de gauche'], ['vFit', 'Tout voir'], ['zIn', 'Zoom +'], ['zOut', 'Zoom −']] }];
const MOVE_A = /^(j|park|zero|go|c[BF]|home|probe|spOn|m[78]|start|unlock|tcOk)/;
function gpJog(id) { const m = /^j((?:[XYZ][+-])+)$/.exec(id); if (!m) return null; const v = [0, 0, 0]; for (const x of m[1].match(/[XYZ][+-]/g)) v['XYZ'.indexOf(x[0])] = x[1] === '+' ? 1 : -1; return v; }
async function gpDo(id, lk) {
  if (!id) return; if (MOVE_A.test(id) && !lk) { say('Maintenez le bouton de sécurité de la manette.'); return; }
  const st = n => { CF.step = CF.steps[n]; cfSave(); ctlRender(); }, o = stockO(), trv = [K.set[130], K.set[131], K.set[132]];
  const corner = (bx, by) => { if (!K.homed || !trv[0]) { say('Coins : prise d’origine et courses ($130, $131) nécessaires.'); return; } const ps = i => K.sp[i] > 0, cx = ps(0) ? (bx ? trv[0] - 5 : 5) : (bx ? -5 : -trv[0] + 5), cy = ps(1) ? (by ? trv[1] - 5 : 5) : (by ? -5 : -trv[1] + 5); seq(['G53 G0 Z' + n3(K.sp[2] > 0 ? trv[2] - 5 : -5), 'G53 G0 X' + n3(cx) + ' Y' + n3(cy)]).catch(() => { }); };
  const view = (y, p) => { RV.yaw = y; RV.pitch = p; rvReq(); };
  switch (id) {
    case 'stepR': st(3); break; case 'stepM': st(2); break; case 'stepN': st(1); break; case 'stepP': st(0); break; case 'stepC': { const k = CF.steps.indexOf(+CF.step); st((k + 1) % 4); break; }
    case 'park': runMacro(0); break; case 'zeroX': setZero('x', 0); break; case 'zeroY': setZero('y', 0); break; case 'zeroZ': setZero('z', 0); break; case 'zeroAll': zeroAll(); break;
    case 'goXY': gotoOrigin(); break; case 'goX': if (allSet()) seq(['G90', 'G0 X0']).catch(() => { }); break; case 'goY': if (allSet()) seq(['G90', 'G0 Y0']).catch(() => { }); break; case 'goZ': if (allSet()) seq(['G90', 'G0 Z' + n3(o.oz + 1)]).catch(() => { }); break;
    case 'cBL': corner(0, 1); break; case 'cBR': corner(1, 1); break; case 'cFL': corner(0, 0); break; case 'cFR': corner(1, 0); break; case 'home': home(); break;
    case 'probe': if (CF.probe) probe(); else say('Capteur non activé (Paramètres machine › Capteur).'); break; // raccourci : sans vérification (geste volontaire au clavier ou à la manette)
    case 'pNext': case 'pPrev': { const L = ['Z', 'XYZ', 'XY', 'H', 'X', 'Y'], k = L.indexOf(U.paxis); U.paxis = L[(k + (id === 'pNext' ? 1 : 5)) % 6]; panel(); say('Palpage : ' + U.paxis); break; }
    case 'diaUp': case 'diaDn': U.dia = Math.max(0.5, Math.round(((+U.dia || curToolDia()) + (id === 'diaUp' ? 0.5 : -0.5)) * 100) / 100); panel(); say('Diamètre d’outil : ' + f2(U.dia) + ' mm'); break;
    case 'spOn': { const t = toolByNum(K.tool) || (S.tools || [])[0]; cmd('M3 S' + Math.round(+(t && t.rpm) || 12000)).catch(() => { }); break; }
    case 'spOff': cmd('M5').catch(() => { }); break; case 'm7': cmd('M7').catch(() => { }); break; case 'm8': cmd('M8').catch(() => { }); break; case 'm9': cmd('M9').catch(() => { }); break;
    case 'start': progStart(); break; case 'pause': pause(); break; case 'stop': stopAll(); break;
    case 'f+': rt('\x93'); break; case 'f++': rt('\x91'); break; case 'f-': rt('\x94'); break; case 'f--': rt('\x92'); break; case 'f0': rt('\x90'); break;
    case 's+': rt('\x9c'); break; case 's++': rt('\x9a'); break; case 's-': rt('\x9d'); break; case 's--': rt('\x9b'); break; case 's0': rt('\x99'); break;
    case 'gpTog': CF.gp.on = !CF.gp.on; cfSave(); say('Manette ' + (CF.gp.on ? 'active' : 'inactive')); break;
    case 'unlock': unlock(); break; case 'reset': rt('\x18'); break; case 'report': rt('?'); break; case 'hold': rt('!'); break;
    case 'tcOk': if (K.prog && K.prog.tc && K.prog.tc.probed) tcResume(); else say('Changement d’outil : refaites d’abord le zéro Z.'); break;
    case 'v3d': view(-Math.PI / 2 + 0.35, 0.75); break; case 'vTop': view(-Math.PI / 2, 1.5707); break; case 'vFront': view(-Math.PI / 2, 0); break; case 'vRight': view(0, 0); break; case 'vLeft': view(Math.PI, 0); break;
    case 'vFit': if (typeof rvFit === 'function') rvFit(true); rvReq(); break; case 'zIn': RV.dist *= 0.8; rvReq(); break; case 'zOut': RV.dist *= 1.25; rvReq(); break;
  }
}
let gpPrev = {}, gpJ = null, gpV = null, gpT = 0, gpCont = false;
/* 1.665 : manette comme le pavé et le clavier : un appui bref = un pas (pas choisi), maintenu plus de 0,35 s = continu */
function gpOff() { clearTimeout(gpT); if (gpJ && gpCont) jogStop(); gpJ = null; gpV = null; gpCont = false; }
function gpLoop() {
  requestAnimationFrame(gpLoop); let g = null; try { g = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean); } catch { return; }
  const cfgOpen = !!q('#cncGpT');
  if (cfgOpen) { // configuration : on allume la ligne du bouton appuyé
    const id = q('#cncGpId'); if (id && g && !id.dataset.ok) { id.textContent = 'Détectée : ' + g.id.slice(0, 60); id.classList.add('ok'); id.dataset.ok = 1; }
    if (g) { g.buttons.forEach((b, i) => { const r = q('[data-gprow="' + i + '"]'); if (!r) return; if (b.pressed) { r.classList.add('on'); r.classList.add('last'); if (!gpPrev['c' + i]) { qa('#cncGpT tr.last').forEach(x => { if (x !== r) x.classList.remove('last'); }); r.scrollIntoView({ block: 'nearest' }); } } else r.classList.remove('on'); gpPrev['c' + i] = b.pressed; });
      qa('[data-gpax]').forEach(e => { const v = g.axes[+e.dataset.gpax] || 0; e.style.left = (50 + Math.min(0, v) * 50) + '%'; e.style.width = Math.abs(v) * 50 + '%'; }); }
    if (gpJ) gpOff(); return; }
  if (!g || curTab !== 'usiner' || !K.T || !CF.gp.on && !(g.buttons.some((b, i) => b.pressed && (CF.gp.a[i] === 'gpTog')))) { if (gpJ) gpOff(); return; }
  const G = CF.gp, lk = +G.lock < 0 ? true : !!(g.buttons[+G.lock] && g.buttons[+G.lock].pressed), fn = +G.fn >= 0 && g.buttons[+G.fn] && g.buttons[+G.fn].pressed, th = G.thr / 100, ax = i => { const v = g.axes[i] || 0; return Math.abs(v) < th ? 0 : Math.sign(v); };
  // boutons de déplacement maintenus, puis sticks
  let jv = null;
  g.buttons.forEach((b, i) => { if (i === +G.lock || i === +G.fn) return; const id = (fn ? G.a2[i] : G.a[i]) || ''; const v = gpJog(id); if (v && b.pressed && lk) jv = v; });
  if (!jv && lk) { const v = [0, 0, 0]; for (let i = 0; i < 4; i++) { const a = G.sa[i] || '', k = 'xyz'.indexOf(a); if (k < 0 || !a) continue; v[k] = ax(i) * (i % 2 ? -1 : 1) * (G.si[i] ? -1 : 1) || v[k]; } if (v.some(Boolean)) jv = v; }
  { const now = Date.now(); for (let i = 0; i < 4; i++) { const a = G.sa[i] || '', d = ax(i) * (i % 2 ? -1 : 1) * (G.si[i] ? -1 : 1); if (!['feed', 'spin', 'step'].includes(a) || !d) { gpPrev['s' + i] = 0; continue; } if (now - (gpPrev['s' + i] || 0) < 350) continue; gpPrev['s' + i] = now;
    if (a === 'feed') rt(d > 0 ? '\x91' : '\x92'); else if (a === 'spin') rt(d > 0 ? '\x9a' : '\x9b'); else { const k = CF.steps.indexOf(+CF.step); CF.step = CF.steps[Math.max(0, Math.min(3, k + (d > 0 ? 1 : -1)))]; cfSave(); ctlRender(); } } }
  const key = jv ? jv.join(',') : '';
  if (key !== (gpJ || '')) { const was = gpJ, wasV = gpV, wasC = gpCont; clearTimeout(gpT);
    if (was && wasC) jogStop(); else if (was && !key && wasV) jogStep(wasV); /* relâché avant 0,35 s : un pas */
    gpJ = key || null; gpV = jv; gpCont = false;
    if (jv) gpT = setTimeout(() => { if (gpJ === key) { gpCont = true; jogStart(jv); } }, wasC ? 60 : 350); }
  g.buttons.forEach((b, i) => { if (b.pressed && !gpPrev['b' + i] && i !== +G.lock && i !== +G.fn) { const id = (fn ? G.a2[i] : G.a[i]) || ''; if (!gpJog(id)) gpDo(id, lk); } gpPrev['b' + i] = b.pressed; });
}

/* ---------------- exporter / importer les réglages ---------------- */
function cfExport() {
  const o = { copo: 'usiner', version: 1, date: new Date().toISOString(), reglages: CF, grbl: Object.keys(K.set).length ? K.set : undefined, controleur: K.ctrl || undefined };
  download('copo-usiner-reglages.json', JSON.stringify(o, null, 2)); say('Réglages exportés.');
}
function cfImportText(txt) {
  let o = null; try { o = JSON.parse(txt); } catch { }
  if (o && o.reglages) { const keep = CF.on; if (o.reglages.blockZ == null && o.reglages.plate != null) o.reglages.blockZ = o.reglages.plate; CF = cfMerge(o.reglages); CF.on = keep; cfSave(); U.impSet = o.grbl && Object.keys(o.grbl).length ? o.grbl : null; U.pmode = CF.probe ? 'probe' : 'hand'; ctlRender(); ui(); msetOpen('machine'); say('Réglages importés' + (U.impSet ? ' (avec ' + Object.keys(U.impSet).length + ' réglages $ de la machine)' : '') + '.'); return; }
  if (o && (o.copo === 'machines' || Array.isArray(o.machines))) { say('Ce fichier contient la bibliothèque de machines : importez-le dans Projet › Machine › Changer… › Importer…'); return; } /* issue 105 */
  const L = {}; for (const l of String(txt).split(/\r?\n/)) { const m = /^\s*\$(\d+)\s*=\s*(-?[\d.]+)/.exec(l); if (m) L[m[1]] = +m[2]; }
  if (Object.keys(L).length) { U.impSet = L; msetOpen('machine'); say(Object.keys(L).length + ' réglages $ lus dans le fichier.'); return; }
  say('Fichier non reconnu : réglages COPO (.json) ou liste de $n=valeur attendus.');
}
async function impSend() {
  const L = U.impSet; if (!L || !conn() || K.prog) return; let n = 0, err = 0;
  for (const [k, v] of Object.entries(L)) { if (+K.set[k] === +v) continue; try { await cmd('$' + k + '=' + v); K.set[k] = +v; n++; } catch { err++; } }
  U.impSet = null; msetOpen('machine'); say(n + ' réglage(s) envoyé(s) à la machine' + (err ? ', ' + err + ' refusé(s)' : '') + '.');
}

/* ---------------- réglage dans Paramètres ---------------- */
function cfgHook() {
  const g2 = q('#cfgCncGuide'); if (g2) { g2.checked = CF.guide !== false; g2.addEventListener('change', () => { if (K.prog) { g2.checked = CF.guide; say('Pas pendant un usinage.'); return; } CF.guide = g2.checked; cfSave(); ui(); }); }
  const p2 = q('#cfgCncProbe'); if (p2) { p2.checked = !!CF.probe; p2.addEventListener('change', () => { CF.probe = p2.checked; cfSave(); U.pmode = CF.probe ? 'probe' : 'hand'; ui(); }); }
  const c = q('#cfgCnc'); if (!c) return; c.checked = !!CF.on;
  c.addEventListener('change', () => { if (!c.checked && K.prog) { c.checked = true; say('Arrêtez l’usinage avant de cacher l’onglet Usiner.'); return; } CF.on = c.checked; cfSave(); if (!CF.on && K.T) disconnect(); tabVis(); say(CF.on ? 'Onglet 6 « Usiner » ajouté.' : 'Onglet Usiner caché.'); });
}

function init() { build(); cfgHook(); const rv = q('#rv3'); if (rv) { rv.addEventListener('pointerenter', () => over = true); rv.addEventListener('pointerleave', () => over = false); } if (ctl) { ctl.addEventListener('pointerenter', () => over = true); ctl.addEventListener('pointerleave', () => over = false); } requestAnimationFrame(gpLoop); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
window.COPO_CNC = { K, CF, U, connect, progInfo, checks, LOG, driversOpen, progDone, extLoad, extClose, ext: () => EXT, progStart, stopAll, jogStart, jogStop, sdUpload, sdList, sdRun, progFrom, resumePlan, cmd, wpos, probe }; // pour les tests
})();
