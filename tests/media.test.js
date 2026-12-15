import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { loadConfig } from '../src/config.js';
import { createImageGeneratorTool } from '../src/tools/imageGenerator.js';
import { createVideoGeneratorTool } from '../src/tools/videoGenerator.js';
import { createAppServer } from '../src/server.js';
import { MockProvider } from '../src/llm/provider.js';
import { JsonMemoryStore } from '../src/memory/jsonMemory.js';

describe('Media Generation Tools & /media/ Serving', () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-fw-media-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('generate_image saves Gemini Imagen output to data/media/ and returns /media/ URL', async () => {
    const config = loadConfig({ GEMINI_API_KEY: 'gem-key', IMAGE_PROVIDER: 'gemini', DATA_DIR: tempDir });
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64');
    const mockFetch = async () => ({
      ok: true,
      async json() {
        return { predictions: [{ bytesBase64Encoded: fakePng, mimeType: 'image/png' }] };
      }
    });

    const tool = createImageGeneratorTool({ config, fetchImpl: mockFetch });
    const result = await tool.execute({ prompt: 'Futuristic terminal UI', aspectRatio: '16:9' });

    assert.match(result.url, /^\/media\/img_[a-z0-9-]+\.png$/);
    assert.equal(result.provider, 'gemini-imagen');
    const saved = await fs.readFile(path.join(config.media.dir, path.basename(result.url)));
    assert.equal(saved.length, 4);
  });

  it('generate_video polls Veo long-running operation and saves MP4', async () => {
    const config = loadConfig({ GEMINI_API_KEY: 'gem-key', VIDEO_PROVIDER: 'veo', DATA_DIR: tempDir });
    let callCount = 0;
    const mockFetch = async (url) => {
      callCount += 1;
      if (url.includes(':predictLongRunning')) {
        return { ok: true, async json() { return { name: 'operations/vid-1', done: false }; } };
      }
      if (url.includes('operations/vid-1')) {
        return {
          ok: true,
          async json() {
            return {
              done: true,
              response: {
                generateVideoResponse: {
                  generatedSamples: [{ video: { uri: 'https://example.com/out.mp4' } }]
                }
              }
            };
          }
        };
      }
      return { ok: true, async arrayBuffer() { return Uint8Array.from([0, 0, 0, 24]).buffer; } };
    };

    const tool = createVideoGeneratorTool({ config, fetchImpl: mockFetch, pollIntervalMs: 0 });
    const result = await tool.execute({ prompt: 'Orbiting satellite', durationSeconds: 4 });

    assert.equal(callCount, 3);
    assert.match(result.url, /^\/media\/vid_[a-z0-9-]+\.mp4$/);
    assert.equal(result.provider, 'veo');
  });

  it('GET /media/ serves valid media files and blocks invalid paths', async () => {
    const config = loadConfig({ LLM_PROVIDER: 'mock', DATA_DIR: tempDir });
    await fs.mkdir(config.media.dir, { recursive: true });
    await fs.writeFile(path.join(config.media.dir, 'img_sample-1.png'), Buffer.from([1, 2, 3]));

    const server = createAppServer({
      config,
      llmProvider: new MockProvider(),
      memoryStore: new JsonMemoryStore(tempDir)
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const okRes = await fetch(`${baseUrl}/media/img_sample-1.png`);
      assert.equal(okRes.status, 200);
      assert.equal(okRes.headers.get('content-type'), 'image/png');

      const badRes = await fetch(`${baseUrl}/media/secret.txt`);
      assert.equal(badRes.status, 403);

      const missingRes = await fetch(`${baseUrl}/media/img_missing.png`);
      assert.equal(missingRes.status, 404);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
