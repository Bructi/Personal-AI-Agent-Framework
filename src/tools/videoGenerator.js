import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

async function generateWithVeo({
  apiKey,
  model,
  prompt,
  durationSeconds,
  fetchImpl,
  pollIntervalMs = 2000,
  maxPolls = 30
}) {
  const startUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:predictLongRunning?key=${encodeURIComponent(apiKey)}`;
  const startRes = await fetchImpl(startUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instances: [{ prompt }],
      parameters: { durationSeconds }
    })
  });

  if (!startRes.ok) {
    throw new Error(`Veo API error (${startRes.status}): ${await startRes.text()}`);
  }

  const startData = await startRes.json();
  const opName = startData.name;
  if (!opName) {
    throw new Error('Veo API did not return an operation name');
  }

  let opData = startData;
  for (let i = 0; i < maxPolls && !opData.done; i += 1) {
    if (pollIntervalMs > 0) {
      await new Promise((r) => setTimeout(r, pollIntervalMs));
    }
    const pollUrl = `https://generativelanguage.googleapis.com/v1beta/${opName}?key=${encodeURIComponent(apiKey)}`;
    const pollRes = await fetchImpl(pollUrl);
    if (!pollRes.ok) {
      throw new Error(`Veo operation poll error (${pollRes.status}): ${await pollRes.text()}`);
    }
    opData = await pollRes.json();
  }

  if (!opData.done) {
    throw new Error('Veo video generation timed out');
  }

  const videoUri =
    opData.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri ??
    opData.response?.generatedSamples?.[0]?.video?.uri;
  if (!videoUri) {
    throw new Error('Veo operation completed without a video URI');
  }

  const sep = videoUri.includes('?') ? '&' : '?';
  const dlRes = await fetchImpl(`${videoUri}${sep}key=${encodeURIComponent(apiKey)}`);
  if (!dlRes.ok) {
    throw new Error(`Failed to download Veo video (${dlRes.status})`);
  }

  return {
    buffer: Buffer.from(await dlRes.arrayBuffer()),
    provider: 'veo'
  };
}

async function generateWithFfmpegSlideshow({ prompt, durationSeconds, mediaDir, imageTool, execImpl = execFileAsync }) {
  const imgResult = await imageTool.execute({ prompt, aspectRatio: '16:9' });
  const imgPath = path.join(mediaDir, path.basename(imgResult.url));
  const outName = `vid_${crypto.randomUUID().slice(0, 12)}.mp4`;
  const outPath = path.join(mediaDir, outName);

  const frames = Math.max(24, Math.min(240, durationSeconds * 24));
  await execImpl('ffmpeg', [
    '-y',
    '-loop', '1',
    '-i', imgPath,
    '-vf', `scale=1280:720,zoompan=z='min(zoom+0.0015,1.18)':d=${frames}:s=1280x720:fps=24`,
    '-t', String(durationSeconds),
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    outPath
  ]);

  return { filename: outName, provider: 'ffmpeg-motion' };
}

export function createVideoGeneratorTool({
  config,
  fetchImpl = fetch,
  imageTool = null,
  execImpl = execFileAsync,
  pollIntervalMs = 2000
}) {
  const mediaDir = config.media?.dir ?? path.join(config.dataDir, 'media');

  return {
    name: 'generate_video',
    description: 'Generate a short MP4 video from a text prompt and save it to data/media/. Returns a /media/ URL for inline playback.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Detailed visual description of the video to generate'
        },
        durationSeconds: {
          type: 'number',
          description: 'Video duration in seconds (2-8, default 4)'
        }
      },
      required: ['prompt']
    },
    destructive: false,
    async execute({ prompt, durationSeconds = 4 }) {
      if (typeof prompt !== 'string' || !prompt.trim()) {
        throw new Error('prompt must be a non-empty string');
      }
      const duration = Math.max(2, Math.min(8, Number(durationSeconds) || 4));
      const providerMode = config.media?.videoProvider ?? 'auto';
      const apiKey = config.media?.videoApiKey || config.media?.geminiApiKey || '';
      const model = config.media?.videoModel || 'veo-2.0-generate-001';

      await fs.mkdir(mediaDir, { recursive: true });

      if (providerMode === 'ffmpeg') {
        if (!imageTool) throw new Error('imageTool is required for ffmpeg video synthesis');
        const res = await generateWithFfmpegSlideshow({
          prompt: prompt.trim(),
          durationSeconds: duration,
          mediaDir,
          imageTool,
          execImpl
        });
        return {
          url: `/media/${res.filename}`,
          filePath: `data/media/${res.filename}`,
          mimeType: 'video/mp4',
          provider: res.provider,
          durationSeconds: duration,
          prompt: prompt.trim()
        };
      }

      if (providerMode === 'veo') {
        if (!apiKey) throw new Error('VIDEO_API_KEY or GEMINI_API_KEY is required for Veo');
        const res = await generateWithVeo({
          apiKey,
          model,
          prompt: prompt.trim(),
          durationSeconds: duration,
          fetchImpl,
          pollIntervalMs
        });
        const filename = `vid_${crypto.randomUUID().slice(0, 12)}.mp4`;
        await fs.writeFile(path.join(mediaDir, filename), res.buffer);
        return {
          url: `/media/${filename}`,
          filePath: `data/media/${filename}`,
          mimeType: 'video/mp4',
          provider: res.provider,
          durationSeconds: duration,
          prompt: prompt.trim()
        };
      }

      // auto: try Veo if key is present, fall back to ffmpeg motion video from generated keyframe
      if (apiKey) {
        try {
          const res = await generateWithVeo({
            apiKey,
            model,
            prompt: prompt.trim(),
            durationSeconds: duration,
            fetchImpl,
            pollIntervalMs
          });
          const filename = `vid_${crypto.randomUUID().slice(0, 12)}.mp4`;
          await fs.writeFile(path.join(mediaDir, filename), res.buffer);
          return {
            url: `/media/${filename}`,
            filePath: `data/media/${filename}`,
            mimeType: 'video/mp4',
            provider: res.provider,
            durationSeconds: duration,
            prompt: prompt.trim()
          };
        } catch (veoErr) {
          if (!imageTool) throw veoErr;
        }
      }

      if (!imageTool) {
        throw new Error('No video provider available (Veo unavailable and no imageTool for ffmpeg fallback)');
      }
      const res = await generateWithFfmpegSlideshow({
        prompt: prompt.trim(),
        durationSeconds: duration,
        mediaDir,
        imageTool,
        execImpl
      });
      return {
        url: `/media/${res.filename}`,
        filePath: `data/media/${res.filename}`,
        mimeType: 'video/mp4',
        provider: res.provider,
        durationSeconds: duration,
        prompt: prompt.trim()
      };
    }
  };
}
