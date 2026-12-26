// Headless COPO MCP stdio server (JSON-RPC 2.0 over stdin/stdout).
// Supports standard MCP newline-delimited JSON as well as Content-Length framing,
// strict --read-root / --write-root path confinement, and COPO's real headless CAM engine.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PathConfiner, PathConfinementError } from './confinement.mjs';
import { CopoEngine } from './engine.mjs';

const PROTOCOL_VERSION = '2024-11-05';
const SERVER_NAME = 'copo-mcp';

const OPERATION_SCHEMA = {
  type: 'object',
  required: ['type'],
  properties: {
    type: {
      type: 'string',
      enum: ['profile', 'contour', 'pocket', 'drill', 'vcarve', 'chamfer', 'thread'],
      description: 'CAM operation type ("contour" is an alias for "profile").',
    },
    name: { type: 'string', description: 'Optional operation name.' },
    tool_id: { type: 'string', description: 'Tool ID (e.g. "t1", "t2", "t6") or tool number/name from copo.list_tools.' },
    tool: {
      type: 'object',
      description: 'Optional inline tool definition or overrides (dia/diameter, type, rpm, feed, plunge, pass/stepdown, over).',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        type: { type: 'string', enum: ['flat', 'ball', 'v', 'drill', 'thread', 'engrave'] },
        dia: { type: 'number' },
        diameter: { type: 'number' },
        flutes: { type: 'integer' },
        angle: { type: 'number' },
        rpm: { type: 'number' },
        feed: { type: 'number' },
        plunge: { type: 'number' },
        pass: { type: 'number' },
        stepdown: { type: 'number' },
        over: { type: 'number' },
        stepover_pct: { type: 'number' },
      },
    },
    shape_ids: { type: 'array', items: { type: 'string' }, description: 'Explicit shape IDs from copo.load_dxf / copo.get_state.' },
    layer: { type: 'string', description: 'Select all shapes on this layer (by layer ID or layer name, e.g. "OUTLINE").' },
    closed_only: { type: 'boolean', description: 'Restrict shape selection to closed contours.' },
    side: { type: 'string', enum: ['out', 'in', 'on', 'outside', 'inside'], description: 'Profile cut side relative to contour.' },
    open_side: { type: 'string', enum: ['on', 'left', 'right'], description: 'Cut side for open vectors.' },
    depth: { type: 'number', description: 'Total cut depth in mm (positive value, e.g. 12).' },
    stepdown: { type: 'number', description: 'Depth per pass in mm (alias for pass; defaults to tool pass).' },
    pass: { type: 'number', description: 'Depth per pass in mm.' },
    stepover_pct: { type: 'number', description: 'Pocket lateral stepover percentage (5-95).' },
    feed: { type: 'number', description: 'Override cutting feedrate in mm/min.' },
    plunge: { type: 'number', description: 'Override plunge feedrate in mm/min.' },
    rpm: { type: 'number', description: 'Override spindle speed in RPM.' },
    strategy: { type: 'string', enum: ['rings', 'ringsIn', 'raster', 'zigzag', 'adaptive'], description: 'Pocket clearing strategy.' },
    raster_angle: { type: 'number', description: 'Raster/zigzag angle in degrees.' },
    direction: { type: 'string', enum: ['climb', 'conv', 'conventional'], description: 'Cutting direction (climb or conventional).' },
    entry: { type: 'string', enum: ['plunge', 'ramp', 'rampzz', 'arc', 'arcramp', 'helix'], description: 'Lead-in / entry strategy.' },
    ramp_len: { type: 'number', description: 'Ramp length in mm.' },
    arc_r: { type: 'number', description: 'Lead-in arc radius in mm.' },
    allowance: { type: 'number', description: 'Finishing allowance in mm.' },
    finish: { type: 'string', enum: ['none', 'last', 'full'], description: 'Finishing pass mode.' },
    tabs: {
      oneOf: [
        { type: 'boolean' },
        {
          type: 'object',
          properties: {
            enabled: { type: 'boolean' },
            count: { type: 'integer' },
            length: { type: 'number' },
            height: { type: 'number' },
            shape: { type: 'string', enum: ['rect', 'tri'] },
          },
        },
      ],
      description: 'Holding tabs for profile cutouts (boolean or { count, length, height, shape }).',
    },
    tab_count: { type: 'integer', description: 'Number of holding tabs per contour.' },
    tab_length: { type: 'number', description: 'Holding tab length in mm.' },
    tab_height: { type: 'number', description: 'Holding tab height in mm.' },
    tab_shape: { type: 'string', enum: ['rect', 'tri'], description: 'Holding tab profile shape.' },
    peck: { type: 'number', description: 'Peck drilling depth increment in mm.' },
    dwell: { type: 'number', description: 'Bottom dwell time in seconds for drilling.' },
    helix_holes: { type: 'boolean', description: 'Mill holes larger than tool diameter helically.' },
    helix_pitch: { type: 'number', description: 'Helical pitch per turn in mm.' },
    chamfer_width: { type: 'number', description: 'Chamfer width in mm (for chamfer operations).' },
    chamfer_clearance: { type: 'number', description: 'V-bit tip clearance below chamfer in mm.' },
    chamfer_side: { type: 'string', enum: ['out', 'in'], description: 'Chamfer side.' },
    vstart: { type: 'number', description: 'Start depth below top of stock in mm.' },
    face: { type: 'integer', enum: [1, 2], description: 'Workpiece face (1 = top, 2 = bottom).' },
    visible: { type: 'boolean', description: 'Include operation in G-code output (default true).' },
    params: { type: 'object', description: 'Advanced raw COPO operation parameters.' },
  },
};

export const TOOL_DEFINITIONS = [
  {
    name: 'copo.load_dxf',
    description: 'Load an ASCII DXF file (within --read-root) into COPO and return detected contours/shapes, layers, and bounding box.',
    inputSchema: {
      type: 'object',
      required: ['path'],
      properties: {
        path: { type: 'string', description: 'Path to the DXF file (must be inside --read-root).' },
        clear: { type: 'boolean', description: 'Start a fresh project before importing (default true).' },
        fit_stock: { type: 'boolean', description: 'Resize stock width/height to fit the imported DXF plus stock_margin (default false).' },
        stock_margin: { type: 'number', description: 'Margin around imported DXF in mm when fit_stock is true (default 10).' },
      },
    },
  },
  {
    name: 'copo.load_project',
    description: 'Load an existing .copo project JSON file (within --read-root) and return its stock, layers, shapes, tools, and operations.',
    inputSchema: {
      type: 'object',
      required: ['path'],
      properties: {
        path: { type: 'string', description: 'Path to the .copo project JSON file (must be inside --read-root).' },
        recompute: { type: 'boolean', description: 'Recompute all toolpaths on load (default true).' },
      },
    },
  },
  {
    name: 'copo.list_tools',
    description: 'List all tools currently configured in the COPO project along with supported materials and G-code post-processors.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'copo.get_state',
    description: 'Inspect the current COPO project state: stock/material settings, machine/post-processor, layers, shapes, tools, and operations.',
    inputSchema: {
      type: 'object',
      properties: {
        include_shapes: { type: 'boolean', description: 'Include detailed per-shape bounds/circle metadata (default true).' },
      },
    },
  },
  {
    name: 'copo.configure_stock',
    description: 'Configure stock dimensions (width, height, thickness), material, work origin, machine/post-processor settings, and project tools.',
    inputSchema: {
      type: 'object',
      properties: {
        project_name: { type: 'string', description: 'Project title.' },
        width: { type: 'number', description: 'Stock X width in mm.' },
        height: { type: 'number', description: 'Stock Y height in mm.' },
        thickness: { type: 'number', description: 'Stock Z thickness in mm.' },
        material: { type: 'string', description: 'Material ID or label (e.g. softwood, hardwood, mdf, acrylic, pvc, hdpe, alu, brass).' },
        origin_xy: { type: 'string', enum: ['bl', 'bc', 'br', 'ml', 'mc', 'mr', 'tl', 'tc', 'tr'], description: 'XY origin position on stock (default "bl").' },
        origin_z: { type: 'string', enum: ['top', 'bottom'], description: 'Z zero reference ("top" of stock or "bottom" / spoilboard).' },
        offset_x: { type: 'number', description: 'Additional X origin offset in mm.' },
        offset_y: { type: 'number', description: 'Additional Y origin offset in mm.' },
        post: { type: 'string', description: 'Post-processor ID (e.g. "grbl", "grblhal", "linuxcnc", "mach3", "vpu:haas_mm").' },
        safe_z: { type: 'number', description: 'Safe retract Z height in mm.' },
        clear_z: { type: 'number', description: 'Clearance Z height in mm.' },
        rapid: { type: 'number', description: 'Rapid traverse speed in mm/min (for time estimation).' },
        max_feed: { type: 'number', description: 'Max feedrate in mm/min.' },
        arcs: { type: 'boolean', description: 'Fit G2/G3 arcs in G-code (default true).' },
        comments: { type: 'boolean', description: 'Include G-code comments (default true).' },
        add_tool: { type: 'object', description: 'Add or replace a tool in the project tool list.' },
        update_tool: { type: 'object', description: 'Update an existing tool by id or num.' },
        tools: { type: 'array', items: { type: 'object' }, description: 'Replace the full project tool list.' },
      },
    },
  },
  {
    name: 'copo.add_operation',
    description: 'Add a CAM machining operation (profile/contour, pocket, drill, vcarve, chamfer, thread) and compute its real toolpath.',
    inputSchema: OPERATION_SCHEMA,
  },
  {
    name: 'copo.set_operations',
    description: 'Replace the full ordered list of CAM machining operations and compute all toolpaths.',
    inputSchema: {
      type: 'object',
      required: ['operations'],
      properties: {
        operations: {
          type: 'array',
          items: OPERATION_SCHEMA,
          description: 'Ordered list of operations to compute.',
        },
      },
    },
  },
  {
    name: 'copo.generate_gcode',
    description: 'Generate real G-code (and optional .copo project JSON) from the configured operations, write to --write-root, and return stats and warnings.',
    inputSchema: {
      type: 'object',
      required: ['out_gcode_path'],
      properties: {
        out_gcode_path: { type: 'string', description: 'Output G-code file path (must be inside --write-root).' },
        out_project_path: { type: 'string', description: 'Optional output .copo project JSON path (must be inside --write-root).' },
        post: { type: 'string', description: 'Optional post-processor override (e.g. "grbl", "linuxcnc", "mach3").' },
        face: { type: 'string', enum: ['all', '1', '2'], description: 'Which workpiece face to export (default "all").' },
        include_preview: { type: 'boolean', description: 'Include a short preview of the generated G-code in the response (default false).' },
      },
    },
  },
];

export function parseArgs(argv) {
  const args = argv.slice(2);
  const readRoots = [];
  const writeRoots = [];
  let lang = 'en';
  let showHelp = false;
  let showVersion = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === 'mcp' || a === '--headless') continue;
    if (a === '-h' || a === '--help') { showHelp = true; continue; }
    if (a === '-V' || a === '--version') { showVersion = true; continue; }
    if (a === '--read-root') {
      const v = args[++i];
      if (!v) throw new Error('--read-root requires a directory path.');
      readRoots.push(v);
      continue;
    }
    if (a.startsWith('--read-root=')) {
      readRoots.push(a.slice('--read-root='.length));
      continue;
    }
    if (a === '--write-root') {
      const v = args[++i];
      if (!v) throw new Error('--write-root requires a directory path.');
      writeRoots.push(v);
      continue;
    }
    if (a.startsWith('--write-root=')) {
      writeRoots.push(a.slice('--write-root='.length));
      continue;
    }
    if (a === '--allow-path') {
      const v = args[++i];
      if (!v) throw new Error('--allow-path requires a directory path.');
      readRoots.push(v);
      writeRoots.push(v);
      continue;
    }
    if (a.startsWith('--allow-path=')) {
      const v = a.slice('--allow-path='.length);
      readRoots.push(v);
      writeRoots.push(v);
      continue;
    }
    if (a === '--lang') {
      const v = args[++i];
      if (!v) throw new Error('--lang requires "en" or "fr".');
      lang = v;
      continue;
    }
    if (a.startsWith('--lang=')) {
      lang = a.slice('--lang='.length);
      continue;
    }
    throw new Error(`Unknown CLI argument: ${a}`);
  }
  return { readRoots, writeRoots, lang, showHelp, showVersion };
}

export class CopoMcpServer {
  constructor({ readRoots = [], writeRoots = [], lang = 'en' } = {}) {
    this.confiner = new PathConfiner({ readRoots, writeRoots });
    this.engine = new CopoEngine({ lang });
  }

  handleToolCall(name, args = {}) {
    const a = args && typeof args === 'object' ? args : {};
    switch (name) {
      case 'copo.load_dxf': {
        const resolved = this.confiner.resolveRead(a.path);
        const text = fs.readFileSync(resolved, 'utf8');
        const result = this.engine.loadDxfText(text, {
          filename: path.basename(resolved),
          clear: a.clear !== false,
          fit_stock: !!a.fit_stock,
          stock_margin: a.stock_margin ?? 10,
        });
        return { path: resolved, ...result };
      }
      case 'copo.load_project': {
        const resolved = this.confiner.resolveRead(a.path);
        const text = fs.readFileSync(resolved, 'utf8');
        const state = this.engine.loadProjectText(text, { recompute: a.recompute !== false });
        return { path: resolved, ...state };
      }
      case 'copo.list_tools':
        return this.engine.listTools();
      case 'copo.get_state':
        return this.engine.getState({ include_shapes: a.include_shapes !== false });
      case 'copo.configure_stock':
        return this.engine.configureStock(a);
      case 'copo.add_operation':
        return this.engine.addOperation(a);
      case 'copo.set_operations':
        return this.engine.setOperations(a.operations);
      case 'copo.generate_gcode': {
        const gcodePath = this.confiner.resolveWrite(a.out_gcode_path);
        const projPath = a.out_project_path != null ? this.confiner.resolveWrite(a.out_project_path) : null;
        const { gcode, projectJson, summary } = this.engine.generateGcode({
          post: a.post ?? null,
          face: a.face ?? 'all',
          include_preview: !!a.include_preview,
        });
        fs.mkdirSync(path.dirname(gcodePath), { recursive: true });
        fs.writeFileSync(gcodePath, gcode, 'utf8');
        if (projPath) {
          fs.mkdirSync(path.dirname(projPath), { recursive: true });
          fs.writeFileSync(projPath, projectJson, 'utf8');
        }
        return {
          out_gcode_path: gcodePath,
          ...(projPath ? { out_project_path: projPath } : {}),
          ...summary,
        };
      }
      default:
        throw Object.assign(new Error(`Unknown tool: ${name}`), { rpcCode: -32601 });
    }
  }

  handleMessage(msg) {
    if (!msg || typeof msg !== 'object') {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
    }
    const { id, method, params } = msg;
    const isNotification = id === undefined;

    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      return null;
    }

    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: (params && typeof params.protocolVersion === 'string') ? params.protocolVersion : PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: SERVER_NAME, version: this.engine.version },
        },
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: TOOL_DEFINITIONS },
      };
    }

    if (method === 'tools/call') {
      if (!params || typeof params.name !== 'string') {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: 'tools/call requires params.name' } };
      }
      try {
        const data = this.handleToolCall(params.name, params.arguments);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
            structuredContent: data,
            isError: false,
          },
        };
      } catch (err) {
        if (err && err.rpcCode === -32601) {
          return { jsonrpc: '2.0', id, error: { code: -32601, message: err.message } };
        }
        const message = err instanceof Error ? err.message : String(err);
        const payload = {
          error: message,
          code: err instanceof PathConfinementError ? 'PATH_CONFINEMENT_VIOLATION' : 'TOOL_EXECUTION_ERROR',
        };
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
            structuredContent: payload,
            isError: true,
          },
        };
      }
    }

    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  }
}

export function startStdioServer(opts) {
  const server = new CopoMcpServer(opts);
  const send = obj => {
    if (!obj) return;
    process.stdout.write(JSON.stringify(obj) + '\n');
  };

  let buf = Buffer.alloc(0);

  const processPayload = raw => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch (err) {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: `Parse error: ${err.message}` } });
      return;
    }
    const resp = server.handleMessage(msg);
    if (resp) send(resp);
  };

  const drain = () => {
    for (;;) {
      if (!buf.length) return;
      // Support Content-Length framed JSON-RPC messages (LSP/MCP framing)
      const headPreview = buf.subarray(0, Math.min(buf.length, 32)).toString('ascii');
      if (/^Content-Length:/i.test(headPreview)) {
        const sep = buf.indexOf('\r\n\r\n');
        if (sep < 0) return;
        const header = buf.subarray(0, sep).toString('ascii');
        const m = /Content-Length:\s*(\d+)/i.exec(header);
        if (!m) {
          buf = buf.subarray(sep + 4);
          continue;
        }
        const len = Number(m[1]);
        const start = sep + 4;
        if (buf.length < start + len) return;
        const payload = buf.subarray(start, start + len).toString('utf8');
        buf = buf.subarray(start + len);
        processPayload(payload);
        continue;
      }

      // Standard MCP NDJSON (one JSON-RPC message per newline)
      const nl = buf.indexOf(0x0a);
      if (nl < 0) return;
      const line = buf.subarray(0, nl).toString('utf8');
      buf = buf.subarray(nl + 1);
      processPayload(line);
    }
  };

  process.stdin.on('data', chunk => {
    buf = Buffer.concat([buf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
    drain();
  });
  process.stdin.on('end', () => {
    if (buf.length) {
      const rem = buf.toString('utf8');
      buf = Buffer.alloc(0);
      processPayload(rem);
    }
  });
}

function printHelp() {
  process.stderr.write(
`Usage: copo-mcp [mcp] [options]

Headless COPO 2D/2.5D CNC CAM MCP server (JSON-RPC 2.0 over stdio).

Options:
  --read-root <dir>     Confine all file reads (DXF, .copo) to <dir> (repeatable; default: cwd)
  --write-root <dir>    Confine all file writes (G-code, .copo) to <dir> (repeatable; default: cwd)
  --allow-path <dir>    Add <dir> to both read and write roots (repeatable)
  --lang <en|fr>        Comment/diagnostic language (default: en)
  --headless            Accepted for CLI symmetry (server is always headless)
  -V, --version         Print COPO version
  -h, --help            Show this help message
`
  );
}

export function main(argv = process.argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(2);
  }
  if (opts.showHelp) {
    printHelp();
    process.exit(0);
  }
  if (opts.showVersion) {
    const engine = new CopoEngine({ lang: opts.lang });
    process.stdout.write(`copo-mcp ${engine.version}\n`);
    process.exit(0);
  }
  startStdioServer(opts);
}

// Run when invoked directly as `node mcp/copo-mcp.mjs` (including through symlinks)
const invokedDirectly = (() => {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
  }
})();
if (invokedDirectly) {
  main(process.argv);
}
