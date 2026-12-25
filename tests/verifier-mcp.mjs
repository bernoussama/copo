// End-to-end stdio MCP tests for bin/copo-mcp (real DXF, real .copo golden parity, path confinement).
// Run: node tests/verifier-mcp.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin/copo-mcp');

class TestMcpClient {
  constructor(args = []) {
    this.proc = spawn(BIN, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    this.nextId = 1;
    this.pending = new Map();
    this.stderr = '';
    this.buf = '';

    this.proc.stderr.on('data', chunk => { this.stderr += chunk.toString('utf8'); });
    this.proc.stdout.on('data', chunk => {
      this.buf += chunk.toString('utf8');
      for (;;) {
        const nl = this.buf.indexOf('\n');
        if (nl < 0) break;
        const line = this.buf.slice(0, nl).trim();
        this.buf = this.buf.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.id != null && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          clearTimeout(p.timer);
          if (msg.error) p.reject(new Error(`RPC ${msg.error.code}: ${msg.error.message}`));
          else p.resolve(msg.result);
        }
      }
    });
    this.proc.on('exit', code => {
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error(`copo-mcp exited early (code ${code}): ${this.stderr}`));
      }
      this.pending.clear();
    });
  }

  request(method, params = {}, { contentLength = false, timeoutMs = 30000 } = {}) {
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout waiting for ${method} (stderr: ${this.stderr})`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      if (contentLength) {
        const len = Buffer.byteLength(payload, 'utf8');
        this.proc.stdin.write(`Content-Length: ${len}\r\n\r\n${payload}`);
      } else {
        this.proc.stdin.write(payload + '\n');
      }
    });
  }

  notify(method, params = {}) {
    this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  async callTool(name, args = {}, opts = {}) {
    const res = await this.request('tools/call', { name, arguments: args }, opts);
    assert.ok(Array.isArray(res.content) && res.content.length > 0, `Expected content array for ${name}`);
    const parsed = JSON.parse(res.content[0].text);
    assert.deepEqual(res.structuredContent, parsed, `structuredContent should match text JSON for ${name}`);
    return { isError: !!res.isError, data: parsed };
  }

  async close() {
    this.proc.stdin.end();
    await new Promise(resolve => {
      const t = setTimeout(() => { this.proc.kill('SIGKILL'); resolve(); }, 3000);
      this.proc.once('exit', () => { clearTimeout(t); resolve(); });
    });
  }
}

async function runTests() {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'copo-mcp-test-'));
  const readDir = path.join(tmpBase, 'in');
  const writeDir = path.join(tmpBase, 'out');
  const secretDir = path.join(tmpBase, 'secret');
  fs.mkdirSync(readDir, { recursive: true });
  fs.mkdirSync(writeDir, { recursive: true });
  fs.mkdirSync(secretDir, { recursive: true });

  // Copy real DXF from exemples/ into confined readDir, plus a secret DXF outside readDir
  const exampleDxfSrc = path.join(ROOT, 'exemples/platine-cnc.dxf');
  assert.ok(fs.existsSync(exampleDxfSrc), 'exemples/platine-cnc.dxf must exist');
  const dxfIn = path.join(readDir, 'platine-cnc.dxf');
  fs.copyFileSync(exampleDxfSrc, dxfIn);
  const secretDxf = path.join(secretDir, 'outside.dxf');
  fs.copyFileSync(exampleDxfSrc, secretDxf);

  // Symlink escape attempts inside readDir and writeDir
  const symlinkReadEscape = path.join(readDir, 'sneaky-link.dxf');
  fs.symlinkSync(secretDxf, symlinkReadEscape);
  const symlinkWriteDirEscape = path.join(writeDir, 'sneaky-dir');
  fs.symlinkSync(secretDir, symlinkWriteDirEscape);

  let passed = 0;
  const check = async (label, fn) => {
    await fn();
    passed++;
    console.log(`ok    ${label}`);
  };

  // --- Test Suite 1: Full DXF -> CAM -> G-code + Security Confinement ---
  const client = new TestMcpClient([
    'mcp', '--headless',
    '--read-root', readDir,
    '--write-root', writeDir,
  ]);
  try {
    await check('initialize + notifications/initialized + ping (NDJSON & Content-Length)', async () => {
      const init = await client.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'copo-mcp-test', version: '1.0.0' },
      });
      assert.equal(init.serverInfo.name, 'copo-mcp');
      assert.ok(init.serverInfo.version && init.serverInfo.version.length > 0);
      assert.ok(init.capabilities && init.capabilities.tools);
      client.notify('notifications/initialized', {});

      // Verify Content-Length framing works as well as NDJSON
      const pong = await client.request('ping', {}, { contentLength: true });
      assert.deepEqual(pong, {});
    });

    await check('tools/list exposes all required COPO tools', async () => {
      const res = await client.request('tools/list', {});
      const names = res.tools.map(t => t.name);
      for (const expected of [
        'copo.load_dxf',
        'copo.load_project',
        'copo.list_tools',
        'copo.get_state',
        'copo.configure_stock',
        'copo.add_operation',
        'copo.set_operations',
        'copo.generate_gcode',
      ]) {
        assert.ok(names.includes(expected), `Missing tool: ${expected}`);
      }
    });

    let loaded;
    await check('copo.load_dxf parses exemples/platine-cnc.dxf contours, layers, holes, bounds', async () => {
      const { isError, data } = await client.callTool('copo.load_dxf', {
        path: 'platine-cnc.dxf',
        fit_stock: true,
        stock_margin: 10,
      });
      assert.equal(isError, false, JSON.stringify(data));
      loaded = data;
      assert.equal(data.imported_count, 6);
      assert.equal(data.closed_count, 6);
      assert.equal(data.file_unit, 'mm');
      assert.ok(Math.abs(data.bounds.width - 140) < 0.05, `Expected width 140, got ${data.bounds.width}`);
      assert.ok(Math.abs(data.bounds.height - 90) < 0.05, `Expected height 90, got ${data.bounds.height}`);
      assert.equal(data.stock.w, 160);
      assert.equal(data.stock.h, 110);

      const circles = data.shapes.filter(s => s.is_circle);
      assert.equal(circles.length, 4, 'Expected 4 circular mounting holes');
      for (const c of circles) {
        assert.ok(Math.abs(c.diameter_mm - 6) < 0.1, `Expected Ø6 hole, got ${c.diameter_mm}`);
      }
    });

    await check('copo.list_tools and copo.configure_stock', async () => {
      const listed = await client.callTool('copo.list_tools', {});
      assert.equal(listed.isError, false);
      assert.ok(listed.data.tools.length >= 5);
      assert.ok(listed.data.builtin_posts.some(p => p.id === 'grbl'));

      const cfg = await client.callTool('copo.configure_stock', {
        project_name: 'Platine CNC Demo',
        thickness: 12,
        material: 'hardwood',
        origin_xy: 'bl',
        origin_z: 'top',
        post: 'grbl',
        safe_z: 10,
        clear_z: 2,
      });
      assert.equal(cfg.isError, false);
      assert.equal(cfg.data.stock.t, 12);
      assert.equal(cfg.data.stock.mat, 'hardwood');
      assert.equal(cfg.data.machine.post, 'grbl');
    });

    await check('copo.add_operation (drill, pocket, contour with tabs) + copo.get_state', async () => {
      const drill = await client.callTool('copo.add_operation', {
        type: 'drill',
        name: 'Mounting Holes',
        layer: 'HOLES',
        tool_id: 't6',
        depth: 12,
        peck: 4,
      });
      assert.equal(drill.isError, false, JSON.stringify(drill.data));
      assert.equal(drill.data.operation.error, null);
      assert.equal(drill.data.operation.shape_ids.length, 4);
      assert.ok(drill.data.operation.move_count > 10);

      const pocket = await client.callTool('copo.add_operation', {
        type: 'pocket',
        name: 'Center Pocket',
        layer: 'POCKET',
        tool_id: 't2',
        depth: 6,
        stepdown: 2,
        strategy: 'rings',
        feed: 1600,
        rpm: 16000,
      });
      assert.equal(pocket.isError, false, JSON.stringify(pocket.data));
      assert.equal(pocket.data.operation.error, null);
      assert.ok(pocket.data.operation.move_count > 20);

      const profile = await client.callTool('copo.add_operation', {
        type: 'contour',
        name: 'Outer Cutout',
        layer: 'OUTLINE',
        tool_id: 't2',
        side: 'outside',
        depth: 12,
        stepdown: 3,
        entry: 'rampzz',
        tabs: { count: 4, length: 8, height: 2, shape: 'rect' },
      });
      assert.equal(profile.isError, false, JSON.stringify(profile.data));
      assert.equal(profile.data.operation.type, 'profile');
      assert.equal(profile.data.operation.error, null);
      assert.ok(profile.data.operation.move_count > 30);

      const state = await client.callTool('copo.get_state', { include_shapes: false });
      assert.equal(state.isError, false);
      assert.equal(state.data.operations.length, 3);
      assert.equal(state.data.shape_count, 6);
    });

    await check('copo.generate_gcode writes valid GRBL G-code and .copo project', async () => {
      const gen = await client.callTool('copo.generate_gcode', {
        out_gcode_path: 'platine-cnc.nc',
        out_project_path: 'platine-cnc.copo',
        include_preview: true,
      });
      assert.equal(gen.isError, false, JSON.stringify(gen.data));
      const gcodePath = path.join(writeDir, 'platine-cnc.nc');
      const projPath = path.join(writeDir, 'platine-cnc.copo');
      assert.ok(fs.existsSync(gcodePath), 'G-code file should be written');
      assert.ok(fs.existsSync(projPath), '.copo project file should be written');

      const gcode = fs.readFileSync(gcodePath, 'utf8');
      assert.match(gcode, /\bG21\b/, 'Expected G21 (mm)');
      assert.match(gcode, /\bG90\b/, 'Expected G90 (absolute)');
      assert.match(gcode, /\bG0\b/, 'Expected G0 rapid moves');
      assert.match(gcode, /\bG1\b/, 'Expected G1 feed moves');
      assert.match(gcode, /\bG[23]\b/, 'Expected G2/G3 arc moves from rounded corners');
      assert.match(gcode, /\bM3\b/, 'Expected M3 spindle start');
      assert.match(gcode, /\bM5\b/, 'Expected M5 spindle stop');
      assert.match(gcode, /\bM30\b/, 'Expected M30 program end');
      assert.match(gcode, /\bS16000\b/, 'Expected overridden spindle speed S16000');
      assert.match(gcode, /\bF1600\b/, 'Expected overridden feedrate F1600');

      assert.ok(gen.data.lines > 50);
      assert.ok(gen.data.cut_length_mm > 500);
      assert.ok(gen.data.estimated_time_min > 0);
      assert.ok(gen.data.bounds.min_z <= -11.99 && gen.data.bounds.min_z >= -12.01);
      assert.equal(gen.data.warnings.filter(w => /GRBL arc/.test(w)).length, 0, 'No invalid GRBL arcs');

      const proj = JSON.parse(fs.readFileSync(projPath, 'utf8'));
      assert.equal(proj.shapes.length, 6);
      assert.equal(proj.tps.length, 3);
      assert.equal(proj.stock.t, 12);
    });

    await check('copo.set_operations replaces operations cleanly', async () => {
      const outlineId = loaded.shapes.find(s => s.layer_name.includes('OUTLINE')).id;
      const res = await client.callTool('copo.set_operations', {
        operations: [
          { type: 'profile', name: 'Only Profile', shape_ids: [outlineId], tool_id: 't2', side: 'out', depth: 12, stepdown: 4 },
        ],
      });
      assert.equal(res.isError, false);
      assert.equal(res.data.total_operations, 1);
      assert.equal(res.data.operations[0].name, 'Only Profile');
      assert.equal(res.data.errors.length, 0);
    });

    await check('path confinement rejects read escapes (traversal, absolute, symlink)', async () => {
      const r1 = await client.callTool('copo.load_dxf', { path: '../secret/outside.dxf' });
      assert.equal(r1.isError, true);
      assert.equal(r1.data.code, 'PATH_CONFINEMENT_VIOLATION');

      const r2 = await client.callTool('copo.load_dxf', { path: secretDxf });
      assert.equal(r2.isError, true);
      assert.equal(r2.data.code, 'PATH_CONFINEMENT_VIOLATION');

      const r3 = await client.callTool('copo.load_dxf', { path: 'sneaky-link.dxf' });
      assert.equal(r3.isError, true);
      assert.equal(r3.data.code, 'PATH_CONFINEMENT_VIOLATION');

      const r4 = await client.callTool('copo.load_project', { path: '/etc/hosts' });
      assert.equal(r4.isError, true);
      assert.equal(r4.data.code, 'PATH_CONFINEMENT_VIOLATION');
    });

    await check('path confinement rejects write escapes (traversal, absolute, symlink, out_project_path)', async () => {
      const w1 = await client.callTool('copo.generate_gcode', { out_gcode_path: '../secret/escaped.nc' });
      assert.equal(w1.isError, true);
      assert.equal(w1.data.code, 'PATH_CONFINEMENT_VIOLATION');
      assert.equal(fs.existsSync(path.join(secretDir, 'escaped.nc')), false);

      const w2 = await client.callTool('copo.generate_gcode', { out_gcode_path: path.join(secretDir, 'abs-escaped.nc') });
      assert.equal(w2.isError, true);
      assert.equal(w2.data.code, 'PATH_CONFINEMENT_VIOLATION');
      assert.equal(fs.existsSync(path.join(secretDir, 'abs-escaped.nc')), false);

      const w3 = await client.callTool('copo.generate_gcode', { out_gcode_path: 'sneaky-dir/via-link.nc' });
      assert.equal(w3.isError, true);
      assert.equal(w3.data.code, 'PATH_CONFINEMENT_VIOLATION');
      assert.equal(fs.existsSync(path.join(secretDir, 'via-link.nc')), false);

      const w4 = await client.callTool('copo.generate_gcode', {
        out_gcode_path: 'should-not-exist.nc',
        out_project_path: '../secret/escaped.copo',
      });
      assert.equal(w4.isError, true);
      assert.equal(w4.data.code, 'PATH_CONFINEMENT_VIOLATION');
      assert.equal(fs.existsSync(path.join(writeDir, 'should-not-exist.nc')), false);
      assert.equal(fs.existsSync(path.join(secretDir, 'escaped.copo')), false);
    });
  } finally {
    await client.close();
  }

  // --- Test Suite 2: Golden G-code parity against Chrome reference files in tests/attendus/ ---
  const parityClient = new TestMcpClient([
    '--read-root', path.join(ROOT, 'tests/projets'),
    '--write-root', writeDir,
    '--lang', 'fr',
  ]);
  try {
    await parityClient.request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'parity', version: '1' } });
    parityClient.notify('notifications/initialized', {});

    for (const proj of ['profils', 'poches', 'percages', 'arcs', 'vrais-arcs', 'double-face']) {
      await check(`golden Chrome G-code byte-for-byte parity: ${proj}.copo (grbl)`, async () => {
        const load = await parityClient.callTool('copo.load_project', { path: `${proj}.copo` });
        assert.equal(load.isError, false, JSON.stringify(load.data));
        const outFile = `parity-${proj}.nc`;
        const gen = await parityClient.callTool('copo.generate_gcode', { out_gcode_path: outFile, post: 'grbl' });
        assert.equal(gen.isError, false, JSON.stringify(gen.data));
        const got = fs.readFileSync(path.join(writeDir, outFile), 'utf8');
        const expected = fs.readFileSync(path.join(ROOT, 'tests/attendus', `${proj}__grbl.nc`), 'utf8');
        assert.equal(got, expected, `G-code mismatch for ${proj}`);
      });
    }
  } finally {
    await parityClient.close();
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }

  console.log(`\n${passed} / ${passed} MCP tests passed.`);
}

runTests().catch(err => {
  console.error('FAIL:', err && (err.stack || err.message || err));
  process.exitCode = 1;
});
