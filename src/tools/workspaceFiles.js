import fs from 'node:fs/promises';
import path from 'node:path';

const IGNORED_DIRS = new Set(['.git', 'node_modules', 'data', '.antigravity', 'misc']);
const BLOCKED_BASENAMES = new Set(['.env', '.env.local', '.env.production', '.env.development']);
const MAX_READ_BYTES = 64 * 1024;

function isInsideRoot(rootDir, targetPath) {
  const rel = path.relative(rootDir, targetPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isProtectedEnvFile(fileName) {
  const lower = fileName.toLowerCase();
  return (BLOCKED_BASENAMES.has(lower) || lower.startsWith('.env.')) && lower !== '.env.example';
}

export async function listProjectFiles(projectRoot, { query = '', maxFiles = 200 } = {}) {
  const resolvedRoot = path.resolve(projectRoot);
  const q = query.trim().toLowerCase();
  const files = [];

  async function walk(dir) {
    if (files.length >= maxFiles) return;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        await walk(path.join(dir, entry.name));
      } else if (entry.isFile()) {
        if (isProtectedEnvFile(entry.name)) continue;
        const fullPath = path.join(dir, entry.name);
        const relPath = path.relative(resolvedRoot, fullPath).replace(/\\/g, '/');
        if (q && !relPath.toLowerCase().includes(q)) continue;
        const stat = await fs.stat(fullPath);
        files.push({
          path: relPath,
          name: entry.name,
          sizeBytes: stat.size,
          ext: path.extname(entry.name).toLowerCase()
        });
      }
    }
  }

  await walk(resolvedRoot);
  return files;
}

export async function readProjectFileSafe(projectRoot, relPath) {
  if (typeof relPath !== 'string' || !relPath.trim()) {
    throw new Error('path query parameter is required');
  }
  const resolvedRoot = path.resolve(projectRoot);
  const candidate = path.resolve(resolvedRoot, relPath);
  if (!isInsideRoot(resolvedRoot, candidate)) {
    const err = new Error('Access denied: path is outside project root');
    err.statusCode = 403;
    throw err;
  }

  const base = path.basename(candidate);
  if (isProtectedEnvFile(base)) {
    const err = new Error('Access denied: protected environment file');
    err.statusCode = 403;
    throw err;
  }

  const realRoot = await fs.realpath(resolvedRoot);
  const realTarget = await fs.realpath(candidate);
  if (!isInsideRoot(realRoot, realTarget)) {
    const err = new Error('Access denied: symlink escapes project root');
    err.statusCode = 403;
    throw err;
  }

  const stat = await fs.stat(realTarget);
  if (!stat.isFile()) {
    const err = new Error('Target is not a regular file');
    err.statusCode = 400;
    throw err;
  }

  const handle = await fs.open(realTarget, 'r');
  try {
    const bytesToRead = Math.min(stat.size, MAX_READ_BYTES);
    const buffer = Buffer.alloc(bytesToRead);
    await handle.read(buffer, 0, bytesToRead, 0);
    return {
      path: path.relative(realRoot, realTarget).replace(/\\/g, '/'),
      sizeBytes: stat.size,
      truncated: stat.size > MAX_READ_BYTES,
      content: buffer.toString('utf8')
    };
  } finally {
    await handle.close();
  }
}
