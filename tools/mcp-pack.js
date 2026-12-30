// Fabrique mcp/copo.mcpb (extension Claude Desktop du relais MCP) : archive ZIP de mcp/manifest.json et mcp/server/index.js.
//   node tools/mcp-pack.js
'use strict';
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const R = path.resolve(__dirname, '..', 'mcp'), FILES = ['manifest.json', 'server/index.js'];
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xFFFFFFFF; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }; })();
const parts = [], cen = []; let off = 0; const DOSDATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // date fixe : archive identique d'une fabrication à l'autre
for (const f of FILES) { const data = fs.readFileSync(path.join(R, f)), comp = zlib.deflateRawSync(data, { level: 9 }), name = Buffer.from(f), crc = CRC(data);
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8); lh.writeUInt16LE(0, 10); lh.writeUInt16LE(DOSDATE, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
  parts.push(lh, name, comp);
  const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10); ch.writeUInt16LE(0, 12); ch.writeUInt16LE(DOSDATE, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
  cen.push(ch, name); off += 30 + name.length + comp.length; }
const cd = Buffer.concat(cen), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(FILES.length, 8); end.writeUInt16LE(FILES.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
fs.writeFileSync(path.join(R, 'copo.mcpb'), Buffer.concat([...parts, cd, end]));
console.log('mcp/copo.mcpb écrit (' + FILES.length + ' fichiers)');
