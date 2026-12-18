import type { Clip } from '../types/timeline';
import { sanitizeSubtitleText } from './subtitleRenderer';
import type { SubtitleChunk, SubtitleWorkerResponse } from './subtitleWorker';

export type AutoSubtitleStage = 'idle' | 'extracting' | 'downloading' | 'transcribing' | 'done' | 'error';

export interface AutoSubtitleProgress {
  stage: AutoSubtitleStage;
  percent: number;
}

const TARGET_SAMPLE_RATE = 16000;

export async function extractMono16kAudio(clip: Clip): Promise<Float32Array> {
  const audioCtx = new AudioContext();
  try {
    const res = await fetch(clip.sourceUrl);
    if (!res.ok) throw new Error('Falha ao ler mídia para transcrição.');
    const raw = await res.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(raw);

    const offset = Math.max(0, Math.min(clip.trimStart, decoded.duration));
    const segDur = Math.max(0.2, Math.min(clip.duration * clip.speed, decoded.duration - offset));
    const frameCount = Math.max(1, Math.ceil(segDur * TARGET_SAMPLE_RATE));

    const offline = new OfflineAudioContext(1, frameCount, TARGET_SAMPLE_RATE);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0, offset, segDur);

    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await audioCtx.close();
  }
}

function chunksToSubtitleClips(chunks: SubtitleChunk[], sourceClip: Clip): Omit<Clip, 'id'>[] {
  const speed = Math.max(0.25, sourceClip.speed);
  const result: Omit<Clip, 'id'>[] = [];

  for (const chunk of chunks) {
    const text = sanitizeSubtitleText(chunk.text).trim();
    if (!text) continue;
    const [rawStart, rawEnd] = chunk.timestamp;
    const startOffset = Math.max(0, rawStart) / speed;
    const endOffset = (rawEnd !== null && rawEnd > rawStart ? rawEnd : rawStart + 2.5) / speed;
    const duration = Math.max(0.4, endOffset - startOffset);

    result.push({
      sourceUrl: '',
      startTime: Number((sourceClip.startTime + startOffset).toFixed(2)),
      duration: Number(duration.toFixed(2)),
      trimStart: 0,
      speed: 1,
      keyframes: [],
      subtitleText: text,
      subtitle: {
        text,
        fontFamily: 'sans-serif',
        fontSize: 28,
        color: '#ffffff',
        backgroundColor: '#000000',
        backgroundOpacity: 0.7,
        positionY: 0.82,
      },
    });
  }

  return result;
}

export async function generateSubtitlesForClip(
  clip: Clip,
  language: 'pt' | 'en',
  onProgress: (p: AutoSubtitleProgress) => void,
): Promise<Omit<Clip, 'id'>[]> {
  onProgress({ stage: 'extracting', percent: 10 });
  const audio = await extractMono16kAudio(clip);

  const chunks = await new Promise<SubtitleChunk[]>((resolve, reject) => {
    let worker: Worker;
    try {
      console.info('[autoSubtitle] Initializing subtitleWorker...');
      worker = new Worker(new URL('./subtitleWorker.ts', import.meta.url), { type: 'module' });
    } catch (err) {
      console.error('[autoSubtitle] Failed to initialize subtitleWorker:', err);
      reject(new Error('Não foi possível inicializar o worker de legendas.'));
      return;
    }

    worker.onmessage = (e: MessageEvent<SubtitleWorkerResponse>) => {
      const msg = e.data;
      if (msg.type === 'downloading') {
        onProgress({ stage: 'downloading', percent: msg.progress });
      } else if (msg.type === 'transcribing') {
        onProgress({ stage: 'transcribing', percent: msg.progress });
      } else if (msg.type === 'done') {
        worker.terminate();
        onProgress({ stage: 'done', percent: 100 });
        resolve(msg.chunks);
      } else if (msg.type === 'error') {
        console.error('[subtitleWorker] Error:', msg.message);
        worker.terminate();
        reject(new Error(msg.message));
      }
    };
    worker.onerror = (err) => {
      console.error('[subtitleWorker] Uncaught worker error:', err);
      worker.terminate();
      reject(new Error('Erro inesperado no worker de transcrição.'));
    };
    worker.postMessage({ type: 'TRANSCRIBE', audio, language }, [audio.buffer]);
  });

  return chunksToSubtitleClips(chunks, clip);
}
