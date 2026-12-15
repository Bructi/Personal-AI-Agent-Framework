import fs from 'node:fs/promises';
import path from 'node:path';

const BLOCKED_BASENAMES = new Set(['.env', '.env.local', '.env.production', '.env.development']);
const DEFAULT_MAX_BYTES = 64 * 1024;

function isInsideRoot(rootDir, targetPath) {
  const relative = path.relative(rootDir, targetPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * Creates a local file reader strictly sandboxed to projectRoot.
 */
export function createFileReaderTool({ projectRoot, maxBytes = DEFAULT_MAX_BYTES }) {
  const resolvedRoot = path.resolve(projectRoot);

  return {
    name: 'read_file',
    description: 'Read a text file inside the project directory. Path traversal outside the project and secret .env files are blocked.',
    parameters: {
      type: 'object',
      properties: {
        filePath: {
          type: 'string',
          description: 'Relative path from project root (e.g., "docs/PRD.md")'
        }
      },
      required: ['filePath']
    },
    destructive: false,
    async execute({ filePath }) {
      if (typeof filePath !== 'string' || !filePath.trim()) {
        throw new Error('filePath must be a non-empty string');
      }

      const candidate = path.resolve(resolvedRoot, filePath);
      if (!isInsideRoot(resolvedRoot, candidate)) {
        throw new Error(`Access denied: "${filePath}" is outside the project directory`);
      }

      const base = path.basename(candidate).toLowerCase();
      if (BLOCKED_BASENAMES.has(base) || base.startsWith('.env.')) {
        if (base !== '.env.example') {
          throw new Error(`Access denied: "${base}" is a protected environment file`);
        }
      }

      const realRoot = await fs.realpath(resolvedRoot);
      const realTarget = await fs.realpath(candidate);
      if (!isInsideRoot(realRoot, realTarget)) {
        throw new Error(`Access denied: symlink target for "${filePath}" escapes the project directory`);
      }

      const stat = await fs.stat(realTarget);
      if (!stat.isFile()) {
        throw new Error(`Target is not a regular file: "${filePath}"`);
      }

      const handle = await fs.open(realTarget, 'r');
      try {
        const bytesToRead = Math.min(stat.size, maxBytes);
        const buffer = Buffer.alloc(bytesToRead);
        await handle.read(buffer, 0, bytesToRead, 0);
        return {
          filePath: path.relative(realRoot, realTarget).replace(/\\/g, '/'),
          truncated: stat.size > maxBytes,
          sizeBytes: stat.size,
          content: buffer.toString('utf8')
        };
      } finally {
        await handle.close();
      }
    }
  };
}
