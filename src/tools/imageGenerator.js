import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const VALID_ASPECTS = new Set(['1:1', '16:9', '9:16', '4:3', '3:4']);

async function generateWithGeminiImagen({ apiKey, model, prompt, aspectRatio, fetchImpl }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:predict?key=${encodeURIComponent(apiKey)}`;
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instances: [{ prompt }],
      parameters: { sampleCount: 1, aspectRatio }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    const error = new Error(`Gemini Imagen API error (${response.status}): ${errText}`);
    error.statusCode = response.status;
    throw error;
  }

  const data = await response.json();
  const prediction = data.predictions?.[0];
  const base64 = prediction?.bytesBase64Encoded;
  if (!base64) {
    throw new Error('Gemini Imagen API returned no image bytes');
  }
  const mimeType = prediction?.mimeType || 'image/png';
  const ext = mimeType.includes('jpeg') ? 'jpg' : 'png';
  return { buffer: Buffer.from(base64, 'base64'), mimeType, ext, provider: 'gemini-imagen' };
}

async function generateWithPollinations({ prompt, aspectRatio, fetchImpl }) {
  const dims = aspectRatio === '16:9'
    ? { width: 1024, height: 576 }
    : aspectRatio === '9:16'
      ? { width: 576, height: 1024 }
      : { width: 768, height: 768 };

  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${dims.width}&height=${dims.height}&nologo=true`;
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`Pollinations image API error (${response.status})`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const mimeType = response.headers?.get?.('content-type') || 'image/jpeg';
  const ext = mimeType.includes('png') ? 'png' : 'jpg';
  return { buffer: Buffer.from(arrayBuffer), mimeType, ext, provider: 'pollinations' };
}

export function createImageGeneratorTool({ config, fetchImpl = fetch }) {
  const mediaDir = config.media?.dir ?? path.join(config.dataDir, 'media');

  return {
    name: 'generate_image',
    description: 'Generate an image from a text prompt and save it to data/media/. Returns a /media/ URL for inline display.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Detailed visual description of the image to generate'
        },
        aspectRatio: {
          type: 'string',
          enum: ['1:1', '16:9', '9:16'],
          description: 'Image aspect ratio (default "1:1")'
        }
      },
      required: ['prompt']
    },
    destructive: false,
    async execute({ prompt, aspectRatio = '1:1' }) {
      if (typeof prompt !== 'string' || !prompt.trim()) {
        throw new Error('prompt must be a non-empty string');
      }
      const ratio = VALID_ASPECTS.has(aspectRatio) ? aspectRatio : '1:1';
      const providerMode = config.media?.imageProvider ?? 'auto';
      const apiKey = config.media?.geminiApiKey || config.llm?.geminiApiKey || '';
      const model = config.media?.imageModel || 'imagen-3.0-generate-002';

      let generated;
      if (providerMode === 'pollinations') {
        generated = await generateWithPollinations({ prompt: prompt.trim(), aspectRatio: ratio, fetchImpl });
      } else if (providerMode === 'gemini') {
        if (!apiKey) throw new Error('GEMINI_API_KEY is required for Gemini image generation');
        generated = await generateWithGeminiImagen({ apiKey, model, prompt: prompt.trim(), aspectRatio: ratio, fetchImpl });
      } else {
        // auto: try Gemini Imagen if key is present, fall back to Pollinations on error
        if (apiKey) {
          try {
            generated = await generateWithGeminiImagen({ apiKey, model, prompt: prompt.trim(), aspectRatio: ratio, fetchImpl });
          } catch {
            generated = await generateWithPollinations({ prompt: prompt.trim(), aspectRatio: ratio, fetchImpl });
          }
        } else {
          generated = await generateWithPollinations({ prompt: prompt.trim(), aspectRatio: ratio, fetchImpl });
        }
      }

      await fs.mkdir(mediaDir, { recursive: true });
      const filename = `img_${crypto.randomUUID().slice(0, 12)}.${generated.ext}`;
      const fullPath = path.join(mediaDir, filename);
      await fs.writeFile(fullPath, generated.buffer);

      return {
        url: `/media/${filename}`,
        filePath: `data/media/${filename}`,
        mimeType: generated.mimeType,
        provider: generated.provider,
        prompt: prompt.trim()
      };
    }
  };
}
