#!/usr/bin/env node
// COPO — relais MCP (1.733, issue 2). Claude Desktop (ou un autre client MCP) lance ce programme ; il parle MCP sur
// stdin/stdout et attend la page COPO ouverte dans le navigateur sur ws://127.0.0.1:8770 (Paramètres › Assistant IA ›
// « Autoriser le relais local »). Chaque appel d'outil est transmis à la page, qui l'exécute avec ses propres commandes
// (js/ia.js) et le montre en aperçu : l'utilisateur applique ou refuse dans COPO. Node 18 ou plus, aucune dépendance.
'use strict';
const http = require('node:http'), crypto = require('node:crypto'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const VERSION = '1.1.0', PORT = +process.env.COPO_PORT || 8770, CACHE = path.join(os.homedir(), '.copo-mcp-tools.json');
const log = (...a) => process.stderr.write('[copo-mcp] ' + a.join(' ') + '\n');

// ---------- WebSocket minimal (serveur, trames texte) ----------
let page = null, pageTools = null, pageInfo = '', waiters = []; const MAXF = 64 * 1024 * 1024;
const pending = new Map(); let seq = 0;
function wsSend(sock, str) { const b = Buffer.from(str, 'utf8'), n = b.length; let h;
  if (n < 126) h = Buffer.from([0x81, n]); else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 126; h.writeUInt16BE(n, 2); } else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  sock.write(Buffer.concat([h, b])); }
function wsAttach(sock) { let buf = Buffer.alloc(0), frag = [];
  sock.on('data', d => { buf = Buffer.concat([buf, d]);
    for (;;) { if (buf.length < 2) return; const op = buf[0] & 15, fin = buf[0] & 128, m = buf[1] & 128; let n = buf[1] & 127, o = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); o = 10; }
      if (n > MAXF || buf.length > MAXF + 16) { log('message trop gros, connexion fermée'); sock.destroy(); return; } /* 1.739 : 64 Mo au plus */
      const k = m ? 4 : 0; if (buf.length < o + k + n) return; const key = m ? buf.slice(o, o + 4) : null, p = Buffer.from(buf.slice(o + k, o + k + n)); buf = buf.slice(o + k + n);
      if (key) for (let i = 0; i < p.length; i++) p[i] ^= key[i & 3];
      if (op === 8) { sock.end(); return; } if (op === 9) { sock.write(Buffer.concat([Buffer.from([0x8a, p.length]), p])); continue; } if (op === 10) continue;
      frag.push(p); if (!fin) continue; const txt = Buffer.concat(frag).toString('utf8'); frag = []; onPage(sock, txt); } });
  sock.on('close', () => { if (page === sock) { page = null; log('COPO déconnecté'); for (const [id, w] of pending) { w.done({ error: 'COPO page disconnected' }); pending.delete(id); } } });
  sock.on('error', () => { }); }
function onPage(sock, txt) { let m; try { m = JSON.parse(txt); } catch { return; }
  if (m.t === 'hello') { page = sock; pageInfo = m.info || ''; const was = JSON.stringify(pageTools); pageTools = m.tools || []; log('COPO connecté', pageInfo);
    try { fs.writeFileSync(CACHE, JSON.stringify(pageTools)); } catch { }
    waiters.splice(0).forEach(f => f()); if (was !== JSON.stringify(pageTools) && ready) out({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' }); return; }
  if (m.t === 'result' && pending.has(m.id)) { const w = pending.get(m.id); pending.delete(m.id); w.done(m); } }
const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); r.end('Relais MCP de COPO : ' + (page ? 'COPO connecté.' : 'en attente de la page COPO.') + '\n'); });
/* 1.739 (audit du code) : seules les pages de COPO peuvent se connecter (site en ligne, copie locale ou fichier ouvert depuis le disque) :
   une autre page ouverte dans le navigateur ne peut plus se faire passer pour COPO. COPO_ORIGINS=a,b ajoute d'autres adresses. */
const ORIGINS = ['https://gbulleryahen-hash.github.io', 'null', ...String(process.env.COPO_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean)];
const originOk = o => !o || ORIGINS.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o) || /^file:\/\//.test(o);
srv.on('upgrade', (q, sock) => { const key = q.headers['sec-websocket-key']; if (!key || (q.headers.upgrade || '').toLowerCase() !== 'websocket') { sock.destroy(); return; }
  if (!originOk(q.headers.origin)) { log('connexion refusée depuis ' + q.headers.origin + ' (pas une page de COPO)'); sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n'); sock.setNoDelay(true); wsAttach(sock); });
srv.on('error', e => log(e.code === 'EADDRINUSE' ? 'le port ' + PORT + ' est déjà pris (un autre relais COPO tourne ?)' : e.message));
srv.listen(PORT, '127.0.0.1', () => log('en attente de COPO sur ws://127.0.0.1:' + PORT));

function callPage(name, args) { return new Promise(done => { if (!page) return done({ error: 'COPO is not connected. Ask the user to open COPO in the browser and tick Settings › AI assistant › “Allow the local relay (Claude Desktop, MCP)”.' });
  const id = ++seq, t = setTimeout(() => { if (pending.has(id)) { pending.delete(id); done({ error: 'timeout: COPO did not answer' }); } }, 300000);
  pending.set(id, { done: m => { clearTimeout(t); done(m); } }); wsSend(page, JSON.stringify({ t: 'call', id, name, args: args || {} })); }); }
function waitPage(ms) { return page ? Promise.resolve() : new Promise(res => { const f = () => { clearTimeout(t); res(); }, t = setTimeout(() => { waiters = waiters.filter(x => x !== f); res(); }, ms); waiters.push(f); }); }

// ---------- MCP sur stdio (JSON-RPC, une ligne par message) ----------
let ready = false;
const out = o => process.stdout.write(JSON.stringify(o) + '\n');
const STATUS = { name: 'copo_status', description: 'Tells whether the COPO page is connected to this relay.', inputSchema: { type: 'object', properties: {} } };
const INSTR = 'COPO is a free CAM program for CNC routers that runs in the browser; these tools drive the COPO page the user has open. Units are millimetres; X to the right, Y away from the operator; depths are positive mm below the stock top. Call get_project first. Every change appears in COPO as a preview that the user applies or rejects there, so finish the job, then tell the user to check it in COPO and click Apply. Never write G-code; nothing is ever sent to the machine.';
async function tools() { if (!pageTools) await waitPage(4000); let T = pageTools; if (!T) { try { T = JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch { T = []; } } return [STATUS, ...T]; }
async function handle(m) { const { id, method, params } = m;
  if (method === 'initialize') return { protocolVersion: (params && params.protocolVersion) || '2025-06-18', capabilities: { tools: { listChanged: true } }, serverInfo: { name: 'copo', version: VERSION }, instructions: INSTR };
  if (method === 'notifications/initialized') { ready = true; return undefined; }
  if (method === 'ping') return {};
  if (method === 'tools/list') return { tools: await tools() };
  if (method === 'tools/call') { const name = params && params.name, args = (params && params.arguments) || {};
    if (name === 'copo_status') return { content: [{ type: 'text', text: page ? 'COPO is connected (' + pageInfo + ').' : 'COPO is not connected: open COPO in the browser and tick Settings › AI assistant › “Allow the local relay”.' }] };
    const r = await callPage(name, args);
    if (r.error) return { content: [{ type: 'text', text: String(r.error) }], isError: true };
    const c = []; if (r.image) c.push({ type: 'image', data: r.image.data, mimeType: r.image.mime || 'image/png' }); if (r.out !== undefined) c.push({ type: 'text', text: typeof r.out === 'string' ? r.out : JSON.stringify(r.out) });
    return { content: c.length ? c : [{ type: 'text', text: 'ok' }] }; }
  if (id === undefined) return undefined;
  throw { code: -32601, message: 'Method not found: ' + method }; }
let inBuf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { inBuf += d; let i; while ((i = inBuf.indexOf('\n')) >= 0) { const line = inBuf.slice(0, i).trim(); inBuf = inBuf.slice(i + 1); if (!line) continue; let m; try { m = JSON.parse(line); } catch { continue; }
  Promise.resolve().then(() => handle(m)).then(res => { if (m.id !== undefined && res !== undefined) out({ jsonrpc: '2.0', id: m.id, result: res }); }, e => { if (m.id !== undefined) out({ jsonrpc: '2.0', id: m.id, error: { code: e.code || -32603, message: e.message || String(e) } }); }); } });
process.stdin.on('end', () => process.exit(0));
