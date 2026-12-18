import { pipeline } from '@huggingface/transformers';

export interface SubtitleChunk {
  text: string;
  timestamp: [number, number | null];
}

export interface SubtitleWorkerRequest {
  type: 'TRANSCRIBE';
  audio: Float32Array;
  language: 'pt' | 'en';
}

export type SubtitleWorkerResponse =
  | { type: 'downloading'; progress: number }
  | { type: 'transcribing'; progress: number }
  | { type: 'done'; chunks: SubtitleChunk[] }
  | { type: 'error'; message: string };

type AsrFn = (
  audio: Float32Array,
  options: Record<string, unknown>,
) => Promise<{ text?: string; chunks?: SubtitleChunk[] }>;

let cachedAsr: AsrFn | null = null;

async function getTranscriber(onProgress: (pct: number) => void): Promise<AsrFn> {
  if (cachedAsr) return cachedAsr;
  const transcriber = await (pipeline as unknown as (
    task: string,
    model: string,
    opts: Record<string, unknown>,
  ) => Promise<AsrFn>)('automatic-speech-recognition', 'Xenova/whisper-base', {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (info: { status?: string; progress?: number }) => {
      if (typeof info.progress === 'number') {
        onProgress(Math.min(99, Math.round(info.progress)));
      }
    },
  });
  cachedAsr = transcriber;
  return transcriber;
}

self.onmessage = async (e: MessageEvent<SubtitleWorkerRequest>) => {
  if (e.data.type !== 'TRANSCRIBE') return;
  try {
    const asr = await getTranscriber((progress) => {
      self.postMessage({ type: 'downloading', progress } satisfies SubtitleWorkerResponse);
    });

    self.postMessage({ type: 'transcribing', progress: 50 } satisfies SubtitleWorkerResponse);

    const language = e.data.language === 'en' ? 'english' : 'portuguese';
    const output = await asr(e.data.audio, {
      language,
      task: 'transcribe',
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
    });

    const chunks: SubtitleChunk[] = Array.isArray(output.chunks)
      ? output.chunks
      : output.text
        ? [{ text: output.text, timestamp: [0, null] }]
        : [];

    self.postMessage({ type: 'done', chunks } satisfies SubtitleWorkerResponse);
  } catch (err) {
    console.error('[subtitleWorker] Transcription failed:', err);
    const message = err instanceof Error ? err.message : 'Falha na transcrição local.';
    self.postMessage({ type: 'error', message } satisfies SubtitleWorkerResponse);
  }
};
