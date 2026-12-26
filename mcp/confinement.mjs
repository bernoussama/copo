// Strict, symlink-safe path confinement for COPO MCP file reads and writes.
import fs from 'node:fs';
import path from 'node:path';

export class PathConfinementError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PathConfinementError';
  }
}

function isInsideRoot(realRoot, candidatePath) {
  const rel = path.relative(realRoot, candidatePath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolveRootDir(dir, label) {
  if (typeof dir !== 'string' || !dir.trim()) {
    throw new PathConfinementError(`Invalid ${label}: path must be a non-empty string.`);
  }
  const abs = path.resolve(dir);
  if (!fs.existsSync(abs)) {
    fs.mkdirSync(abs, { recursive: true });
  }
  const st = fs.statSync(abs);
  if (!st.isDirectory()) {
    throw new PathConfinementError(`Invalid ${label}: "${dir}" is not a directory.`);
  }
  return fs.realpathSync(abs);
}

/**
 * Resolves a potentially non-existent path through the realpath of its deepest existing ancestor,
 * ensuring intermediate symlinks cannot escape a confined root.
 */
function canonicalizeWithExistingAncestor(absPath) {
  const missing = [];
  let cur = absPath;
  for (;;) {
    try {
      const realAncestor = fs.realpathSync(cur);
      return missing.length ? path.join(realAncestor, ...missing.reverse()) : realAncestor;
    } catch (err) {
      if (err && err.code !== 'ENOENT') throw err;
      const parent = path.dirname(cur);
      if (parent === cur) return absPath;
      missing.push(path.basename(cur));
      cur = parent;
    }
  }
}

export class PathConfiner {
  constructor({ readRoots = [], writeRoots = [] } = {}) {
    const fallback = fs.realpathSync(process.cwd());
    const rList = readRoots.length ? readRoots : [fallback];
    const wList = writeRoots.length ? writeRoots : [fallback];
    this.readRoots = [...new Set(rList.map(d => resolveRootDir(d, '--read-root')))];
    this.writeRoots = [...new Set(wList.map(d => resolveRootDir(d, '--write-root')))];
  }

  _normalizeInput(rawPath, roots, kind) {
    if (typeof rawPath !== 'string' || !rawPath.trim()) {
      throw new PathConfinementError(`${kind} path must be a non-empty string.`);
    }
    if (rawPath.includes('\0')) {
      throw new PathConfinementError(`${kind} path contains invalid NUL byte.`);
    }
    const base = roots.length === 1 ? roots[0] : process.cwd();
    return path.isAbsolute(rawPath) ? path.resolve(rawPath) : path.resolve(base, rawPath);
  }

  resolveRead(rawPath) {
    const abs = this._normalizeInput(rawPath, this.readRoots, 'Read');
    let canonical;
    try {
      canonical = fs.realpathSync(abs);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        const approx = canonicalizeWithExistingAncestor(abs);
        const inside = this.readRoots.some(r => isInsideRoot(r, approx));
        if (!inside) {
          throw new PathConfinementError(
            `Access denied: read path "${rawPath}" escapes allowed --read-root (${this.readRoots.join(', ')}).`
          );
        }
        throw new Error(`File not found: "${rawPath}".`);
      }
      throw err;
    }
    if (!this.readRoots.some(r => isInsideRoot(r, canonical))) {
      throw new PathConfinementError(
        `Access denied: read path "${rawPath}" resolves outside allowed --read-root (${this.readRoots.join(', ')}).`
      );
    }
    return canonical;
  }

  resolveWrite(rawPath) {
    const abs = this._normalizeInput(rawPath, this.writeRoots, 'Write');
    // If target already exists as a symlink, verify its real target is inside write roots.
    let canonical;
    try {
      const lst = fs.lstatSync(abs);
      if (lst.isSymbolicLink()) {
        try {
          canonical = fs.realpathSync(abs);
        } catch (e2) {
          if (e2 && e2.code === 'ENOENT') {
            const linkTarget = fs.readlinkSync(abs);
            const resolvedTarget = path.isAbsolute(linkTarget)
              ? linkTarget
              : path.resolve(canonicalizeWithExistingAncestor(path.dirname(abs)), linkTarget);
            canonical = canonicalizeWithExistingAncestor(resolvedTarget);
          } else {
            throw e2;
          }
        }
      } else {
        canonical = fs.realpathSync(abs);
      }
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        canonical = canonicalizeWithExistingAncestor(abs);
      } else {
        throw err;
      }
    }
    if (!this.writeRoots.some(r => isInsideRoot(r, canonical))) {
      throw new PathConfinementError(
        `Access denied: write path "${rawPath}" resolves outside allowed --write-root (${this.writeRoots.join(', ')}).`
      );
    }
    return canonical;
  }
}
