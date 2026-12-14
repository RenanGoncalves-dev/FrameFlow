import { createPreviewRenderer } from './previewRenderer';
import { renderSubtitles } from './subtitleRenderer';
import type { ExportWorkerResponse } from './exportWorker';
import type { AspectRatio, Clip, Project } from '../types/timeline';

export type ExportResolution = '720p' | '1080p';

export interface ExportOptions {
  project: Project;
  resolution: ExportResolution;
  onProgress: (percent: number) => void;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
}

const RESOLUTIONS: Record<AspectRatio, Record<ExportResolution, { width: number; height: number }>> = {
  '9:16': { '720p': { width: 720, height: 1280 }, '1080p': { width: 1080, height: 1920 } },
  '16:9': { '720p': { width: 1280, height: 720 }, '1080p': { width: 1920, height: 1080 } },
  '1:1': { '720p': { width: 720, height: 720 }, '1080p': { width: 1080, height: 1080 } },
};

function pickMimeType(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: '', ext: 'webm' };
}

function assembleInWorker(chunks: Blob[], mimeType: string): Promise<Blob> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./exportWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<ExportWorkerResponse>) => {
      worker.terminate();
      resolve(e.data.blob);
    };
    worker.onerror = () => {
      worker.terminate();
      resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    };
    worker.postMessage({ type: 'ASSEMBLE', chunks, mimeType: mimeType || 'video/webm' });
  });
}

function findActiveClip(project: Project, type: 'video' | 'audio', time: number): { clip: Clip; muted: boolean } | null {
  for (const track of project.tracks) {
    if (track.type !== type || track.muted) continue;
    const clip = track.clips.find((c) => time >= c.startTime && time < c.startTime + c.duration);
    if (clip) return { clip, muted: track.muted };
  }
  return null;
}

export async function exportTimeline({ project, resolution, onProgress }: ExportOptions): Promise<ExportResult> {
  if (project.duration <= 0) throw new Error('Timeline vazia');
  const { width, height } = RESOLUTIONS[project.aspectRatio ?? '9:16'][resolution];
  const { mimeType, ext } = pickMimeType();

  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = width;
  compositeCanvas.height = height;
  const compCtx = compositeCanvas.getContext('2d');

  const glCanvas = document.createElement('canvas');
  glCanvas.width = width;
  glCanvas.height = height;
  const renderer = createPreviewRenderer(glCanvas);

  const subCanvas = document.createElement('canvas');
  subCanvas.width = width;
  subCanvas.height = height;

  const videoEl = document.createElement('video');
  videoEl.playsInline = true;
  videoEl.crossOrigin = 'anonymous';

  const audioEl = document.createElement('audio');
  audioEl.crossOrigin = 'anonymous';

  const audioCtx = new AudioContext();
  const dest = audioCtx.createMediaStreamDestination();
  const videoGain = audioCtx.createGain();
  const audioGain = audioCtx.createGain();
  audioCtx.createMediaElementSource(videoEl).connect(videoGain).connect(dest);
  audioCtx.createMediaElementSource(audioEl).connect(audioGain).connect(dest);

  const canvasStream = compositeCanvas.captureStream(project.fps || 30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(combinedStream, mimeType ? { mimeType } : undefined);
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const cleanup = () => {
    videoEl.pause();
    audioEl.pause();
    videoEl.removeAttribute('src');
    audioEl.removeAttribute('src');
    videoEl.load();
    audioEl.load();
    combinedStream.getTracks().forEach((t) => t.stop());
    renderer.dispose();
    void audioCtx.close();
  };

  try {
    await audioCtx.resume();
    recorder.start(200);
    const startPerf = performance.now();

    await new Promise<void>((resolve) => {
      const step = () => {
        const t = (performance.now() - startPerf) / 1000;
        if (t >= project.duration) {
          onProgress(100);
          resolve();
          return;
        }
        onProgress(Math.min(99, Math.round((t / project.duration) * 100)));

        const activeVid = findActiveClip(project, 'video', t);
        if (activeVid) {
          if (videoEl.src !== activeVid.clip.sourceUrl) videoEl.src = activeVid.clip.sourceUrl;
          const target = (t - activeVid.clip.startTime) * activeVid.clip.speed + activeVid.clip.trimStart;
          if (videoEl.playbackRate !== activeVid.clip.speed) videoEl.playbackRate = activeVid.clip.speed;
          if (Math.abs(videoEl.currentTime - target) > 0.2) videoEl.currentTime = Math.max(0, target);
          if (videoEl.paused) void videoEl.play().catch(() => {});
          renderer.renderFrame(videoEl, activeVid.clip, t - activeVid.clip.startTime);
        } else {
          if (!videoEl.paused) videoEl.pause();
          renderer.clear();
        }

        const activeAud = findActiveClip(project, 'audio', t);
        if (activeAud && activeAud.clip.sourceUrl) {
          if (audioEl.src !== activeAud.clip.sourceUrl) audioEl.src = activeAud.clip.sourceUrl;
          const target = (t - activeAud.clip.startTime) * activeAud.clip.speed + activeAud.clip.trimStart;
          if (Math.abs(audioEl.currentTime - target) > 0.2) audioEl.currentTime = Math.max(0, target);
          if (audioEl.paused) void audioEl.play().catch(() => {});
        } else if (!audioEl.paused) {
          audioEl.pause();
        }

        const subs = project.tracks
          .filter((tr) => tr.type === 'subtitle' && !tr.muted)
          .flatMap((tr) => tr.clips.filter((c) => t >= c.startTime && t < c.startTime + c.duration));
        renderSubtitles(subCanvas, subs);

        if (compCtx) {
          compCtx.clearRect(0, 0, width, height);
          compCtx.drawImage(glCanvas, 0, 0, width, height);
          compCtx.drawImage(subCanvas, 0, 0, width, height);
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

    const blob = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        void assembleInWorker(chunks, mimeType).then(resolve);
      };
      recorder.stop();
    });

    return { blob, filename: `frameflow-${resolution}.${ext}` };
  } finally {
    cleanup();
  }
}
