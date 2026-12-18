import { createPreviewRenderer } from './previewRenderer';
import { renderSubtitles } from './subtitleRenderer';
import { renderFreeTexts } from './textRenderer';
import { evaluateTransition } from './transitions';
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
  const safeType = mimeType || 'video/webm';
  return new Promise((resolve) => {
    try {
      const worker = new Worker(new URL('./exportWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<ExportWorkerResponse>) => {
        worker.terminate();
        resolve(e.data.blob);
      };
      worker.onerror = (err) => {
        console.error('[exportWorker] Error assembling video:', err);
        worker.terminate();
        resolve(new Blob(chunks, { type: safeType }));
      };
      worker.postMessage({ type: 'ASSEMBLE', chunks, mimeType: safeType });
    } catch (err) {
      console.error('[exportWorker] Failed to initialize worker, assembling on fallback:', err);
      resolve(new Blob(chunks, { type: safeType }));
    }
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
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Gravação de vídeo (MediaRecorder) não suportada neste ambiente.');
  }

  const { width, height } = RESOLUTIONS[project.aspectRatio ?? '9:16'][resolution];
  const { mimeType, ext } = pickMimeType();

  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = width;
  compositeCanvas.height = height;
  if (typeof compositeCanvas.captureStream !== 'function') {
    throw new Error('Captura de canvas (captureStream) não suportada neste ambiente.');
  }
  const compCtx = compositeCanvas.getContext('2d');

  const glCanvas = document.createElement('canvas');
  glCanvas.width = width;
  glCanvas.height = height;
  const renderer = createPreviewRenderer(glCanvas);

  const prevGlCanvas = document.createElement('canvas');
  prevGlCanvas.width = width;
  prevGlCanvas.height = height;
  const prevRenderer = createPreviewRenderer(prevGlCanvas);

  const subCanvas = document.createElement('canvas');
  subCanvas.width = width;
  subCanvas.height = height;

  const textCanvas = document.createElement('canvas');
  textCanvas.width = width;
  textCanvas.height = height;

  const videoEl = document.createElement('video');
  videoEl.playsInline = true;
  videoEl.crossOrigin = 'anonymous';

  const prevVideoEl = document.createElement('video');
  prevVideoEl.playsInline = true;
  prevVideoEl.muted = true;
  prevVideoEl.crossOrigin = 'anonymous';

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
    prevVideoEl.pause();
    audioEl.pause();
    videoEl.removeAttribute('src');
    prevVideoEl.removeAttribute('src');
    audioEl.removeAttribute('src');
    videoEl.load();
    prevVideoEl.load();
    audioEl.load();
    combinedStream.getTracks().forEach((t) => t.stop());
    renderer.dispose();
    prevRenderer.dispose();
    void audioCtx.close().catch(() => {});
  };

  try {
    await audioCtx.resume();
    recorder.start(200);
    const startPerf = performance.now();

    await new Promise<void>((resolve, reject) => {
      recorder.onerror = (ev) => {
        console.error('[videoExporter] MediaRecorder error:', ev);
        reject(new Error('Erro no gravador de vídeo durante a exportação.'));
      };

      const step = () => {
        try {
          const t = (performance.now() - startPerf) / 1000;
          if (t >= project.duration) {
            onProgress(100);
            resolve();
            return;
          }
          onProgress(Math.min(99, Math.round((t / project.duration) * 100)));

          const activeVid = findActiveClip(project, 'video', t);
          const trans = activeVid ? evaluateTransition(project.tracks, activeVid.clip, t) : null;
          if (activeVid) {
            videoGain.gain.value =
              activeVid.muted || activeVid.clip.muted || activeVid.clip.audioDetached
                ? 0
                : Math.max(0, Math.min(2, activeVid.clip.volume ?? 1));
            if (videoEl.src !== activeVid.clip.sourceUrl) videoEl.src = activeVid.clip.sourceUrl;
            const target = (t - activeVid.clip.startTime) * activeVid.clip.speed + activeVid.clip.trimStart;
            if (videoEl.playbackRate !== activeVid.clip.speed) videoEl.playbackRate = activeVid.clip.speed;
            if (videoEl.readyState >= 1 && Math.abs(videoEl.currentTime - target) > 0.2) {
              videoEl.currentTime = Math.max(0, target);
            }
            if (videoEl.paused) void videoEl.play().catch(() => {});
            renderer.renderFrame(videoEl, activeVid.clip, t - activeVid.clip.startTime);

            if (trans?.outgoingClip) {
              const outClip = trans.outgoingClip;
              if (prevVideoEl.src !== outClip.sourceUrl) prevVideoEl.src = outClip.sourceUrl;
              const outTarget = Math.max(0, (t - outClip.startTime) * outClip.speed + outClip.trimStart);
              if (prevVideoEl.readyState >= 1 && Math.abs(prevVideoEl.currentTime - outTarget) > 0.25) {
                prevVideoEl.currentTime = outTarget;
              }
              prevRenderer.renderFrame(prevVideoEl, outClip, Math.max(0, t - outClip.startTime));
            }
          } else {
            if (!videoEl.paused) videoEl.pause();
            if (!prevVideoEl.paused) prevVideoEl.pause();
            renderer.clear();
          }

          const activeAud = findActiveClip(project, 'audio', t);
          if (activeAud && activeAud.clip.sourceUrl) {
            audioGain.gain.value =
              activeAud.muted || activeAud.clip.muted
                ? 0
                : Math.max(0, Math.min(2, activeAud.clip.volume ?? 1));
            if (audioEl.src !== activeAud.clip.sourceUrl) audioEl.src = activeAud.clip.sourceUrl;
            const target = (t - activeAud.clip.startTime) * activeAud.clip.speed + activeAud.clip.trimStart;
            if (audioEl.playbackRate !== activeAud.clip.speed) audioEl.playbackRate = activeAud.clip.speed;
            if (audioEl.readyState >= 1 && Math.abs(audioEl.currentTime - target) > 0.2) {
              audioEl.currentTime = Math.max(0, target);
            }
            if (audioEl.paused) void audioEl.play().catch(() => {});
          } else if (!audioEl.paused) {
            audioEl.pause();
          }

          const subs = project.tracks
            .filter((tr) => tr.type === 'subtitle' && !tr.muted)
            .flatMap((tr) => tr.clips.filter((c) => t >= c.startTime && t < c.startTime + c.duration));
          renderSubtitles(subCanvas, subs);

          const freeTexts = project.tracks
            .filter((tr) => tr.type === 'text' && !tr.muted)
            .flatMap((tr) => tr.clips.filter((c) => c.freeText && t >= c.startTime && t < c.startTime + c.duration));
          renderFreeTexts(textCanvas, freeTexts);

          if (compCtx) {
            compCtx.globalAlpha = 1;
            compCtx.fillStyle = '#000000';
            compCtx.fillRect(0, 0, width, height);
            if (!trans) {
              compCtx.drawImage(glCanvas, 0, 0, width, height);
            } else if (trans.type === 'fade') {
              compCtx.globalAlpha = trans.incomingOpacity ?? trans.progress;
              compCtx.drawImage(glCanvas, 0, 0, width, height);
            } else if (trans.type === 'crossfade') {
              if (trans.outgoingClip) {
                compCtx.globalAlpha = 1 - trans.progress;
                compCtx.drawImage(prevGlCanvas, 0, 0, width, height);
              }
              compCtx.globalAlpha = trans.progress;
              compCtx.drawImage(glCanvas, 0, 0, width, height);
            } else if (trans.type === 'slide-left') {
              if (trans.outgoingClip) {
                compCtx.drawImage(prevGlCanvas, -trans.progress * width, 0, width, height);
              }
              compCtx.drawImage(glCanvas, (1 - trans.progress) * width, 0, width, height);
            } else if (trans.type === 'slide-right') {
              if (trans.outgoingClip) {
                compCtx.drawImage(prevGlCanvas, trans.progress * width, 0, width, height);
              }
              compCtx.drawImage(glCanvas, -(1 - trans.progress) * width, 0, width, height);
            }
            compCtx.globalAlpha = 1;
            compCtx.drawImage(subCanvas, 0, 0, width, height);
            compCtx.drawImage(textCanvas, 0, 0, width, height);
          }
          requestAnimationFrame(step);
        } catch (err) {
          console.error('[videoExporter] Frame render error:', err);
          reject(err instanceof Error ? err : new Error('Erro ao renderizar quadro de vídeo.'));
        }
      };
      requestAnimationFrame(step);
    });

    const blob = await new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        void assembleInWorker(chunks, mimeType).then(resolve, reject);
      };
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          void assembleInWorker(chunks, mimeType).then(resolve, reject);
        }
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Falha ao finalizar gravação.'));
      }
    });

    return { blob, filename: `frameflow-${resolution}.${ext}` };
  } catch (err) {
    console.error('[videoExporter] Export failed:', err);
    throw err;
  } finally {
    cleanup();
  }
}
