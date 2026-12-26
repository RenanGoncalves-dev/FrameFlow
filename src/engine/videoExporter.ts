import { createPreviewRenderer } from './previewRenderer';
import { renderSubtitles } from './subtitleRenderer';
import { renderFreeTexts } from './textRenderer';
import { evaluateTransition } from './transitions';
import type { ExportWorkerResponse } from './exportWorker';
import type { AspectRatio, Clip, ColorAdjust, Project } from '../types/timeline';

export type ExportResolution = '720p' | '1080p';
export type ExportPresetId = 'fast' | 'quality' | 'social';

export interface ExportPreset {
  id: ExportPresetId;
  label: string;
  description: string;
  resolution: ExportResolution;
  fps: number;
  videoBitsPerSecond: number;
  forcePortrait?: boolean;
}

export const EXPORT_PRESETS: Record<ExportPresetId, ExportPreset> = {
  fast: {
    id: 'fast',
    label: 'Rápido',
    description: '720p · 30fps',
    resolution: '720p',
    fps: 30,
    videoBitsPerSecond: 3_500_000,
  },
  quality: {
    id: 'quality',
    label: 'Qualidade',
    description: '1080p · 30fps',
    resolution: '1080p',
    fps: 30,
    videoBitsPerSecond: 7_000_000,
  },
  social: {
    id: 'social',
    label: 'Redes Sociais',
    description: '1080×1920 · 60fps',
    resolution: '1080p',
    fps: 60,
    videoBitsPerSecond: 8_500_000,
    forcePortrait: true,
  },
};

export function estimateExportSizeBytes(durationSec: number, presetId: ExportPresetId): number {
  const preset = EXPORT_PRESETS[presetId];
  const audioBps = 128_000;
  return Math.max(0, Math.round((durationSec * (preset.videoBitsPerSecond + audioBps)) / 8));
}

export interface ExportOptions {
  project: Project;
  presetId: ExportPresetId;
  onProgress: (percent: number, elapsedSec: number, etaSec: number | null) => void;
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

function shouldUseCrossOrigin(url: string): boolean {
  if (!url.startsWith('http://') && !url.startsWith('https://')) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1';
  } catch {
    return false;
  }
}

function applySafeSource(el: HTMLMediaElement, url: string): boolean {
  if (el.getAttribute('data-source-url') === url) return false;
  if (shouldUseCrossOrigin(url)) {
    el.crossOrigin = 'anonymous';
  } else {
    el.removeAttribute('crossorigin');
  }
  el.setAttribute('data-source-url', url);
  el.src = url;
  return true;
}

function waitForVideoFrame(
  video: HTMLVideoElement,
  src: string,
  targetTime: number,
  timeoutMs = 4000,
): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onMetadata);
      video.removeEventListener('loadeddata', onFrame);
      video.removeEventListener('canplay', onFrame);
      video.removeEventListener('seeked', onFrame);
      video.removeEventListener('error', finish);
      resolve();
    };

    const seekIfNeeded = () => {
      const safeTarget = Math.max(0, targetTime);
      if (video.readyState >= 1 && Math.abs(video.currentTime - safeTarget) > 0.08) {
        try {
          video.currentTime = safeTarget;
          return true;
        } catch {
          return false;
        }
      }
      return false;
    };

    const onMetadata = () => {
      const didSeek = seekIfNeeded();
      if (!didSeek && video.readyState >= 2) finish();
    };

    const onFrame = () => {
      if (video.readyState >= 2) finish();
    };

    const timer = setTimeout(finish, timeoutMs);
    video.addEventListener('loadedmetadata', onMetadata);
    video.addEventListener('loadeddata', onFrame);
    video.addEventListener('canplay', onFrame);
    video.addEventListener('seeked', onFrame);
    video.addEventListener('error', finish);

    const changed = applySafeSource(video, src);
    if (changed) {
      video.load();
    } else if (video.readyState >= 1) {
      const didSeek = seekIfNeeded();
      if (!didSeek && video.readyState >= 2) finish();
    }
  });
}

function pickMimeType(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
    { mimeType: 'video/mp4', ext: 'mp4' },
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
      worker.onerror = () => {
        worker.terminate();
        resolve(new Blob(chunks, { type: safeType }));
      };
      worker.postMessage({ type: 'ASSEMBLE', chunks, mimeType: safeType });
    } catch {
      resolve(new Blob(chunks, { type: safeType }));
    }
  });
}

function findActiveClip(
  project: Project,
  type: 'video' | 'audio',
  time: number,
): { clip: Clip; muted: boolean } | null {
  for (const track of project.tracks) {
    if (track.type !== type || track.muted) continue;
    const clip = track.clips.find((c) => time >= c.startTime && time < c.startTime + c.duration);
    if (clip) return { clip, muted: track.muted };
  }
  return null;
}

function clipRequiresWebGL(clip: Clip): boolean {
  return Boolean(clip.stabilized || clip.chromaKey?.enabled || clip.keyframes.length > 0);
}

function buildCanvasFilter(color?: ColorAdjust): string {
  if (!color) return 'none';
  const b = Math.max(0.2, 1 + color.brightness);
  const c = Math.max(0.2, color.contrast);
  const s = Math.max(0, color.saturation);
  const temp = color.temperature ?? 0;
  const parts: string[] = [];
  if (Math.abs(b - 1) > 0.01) parts.push(`brightness(${b.toFixed(2)})`);
  if (Math.abs(c - 1) > 0.01) parts.push(`contrast(${c.toFixed(2)})`);
  if (Math.abs(s - 1) > 0.01) parts.push(`saturate(${s.toFixed(2)})`);
  if (temp > 0.02) parts.push(`sepia(${(temp * 0.6).toFixed(2)})`);
  if (temp < -0.02) parts.push(`hue-rotate(${Math.round(temp * 35)}deg)`);
  return parts.length > 0 ? parts.join(' ') : 'none';
}

function computeAudioFadeMultiplier(clip: Clip, localTime: number): number {
  let mult = 1;
  const fadeIn = Math.max(0, Math.min(3, clip.fadeIn ?? 0));
  const fadeOut = Math.max(0, Math.min(3, clip.fadeOut ?? 0));
  if (fadeIn > 0 && localTime < fadeIn) {
    mult *= Math.max(0, Math.min(1, localTime / fadeIn));
  }
  const remaining = clip.duration - localTime;
  if (fadeOut > 0 && remaining < fadeOut) {
    mult *= Math.max(0, Math.min(1, remaining / fadeOut));
  }
  return mult;
}

function drawVideoDirect(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  clip: Clip,
  dx: number,
  dy: number,
  w: number,
  h: number,
): void {
  if (video.readyState < 2) return;
  const vw = video.videoWidth || w;
  const vh = video.videoHeight || h;
  const va = vw / Math.max(1, vh);
  const ca = w / Math.max(1, h);
  const drawW = va > ca ? w : h * va;
  const drawH = va > ca ? w / va : h;

  const crop = clip.crop;
  const scale = crop ? Math.max(1, Math.min(3, crop.scale)) : 1;
  const panX = crop ? crop.x * w : 0;
  const panY = crop ? crop.y * h : 0;

  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, w, h);
  ctx.clip();
  ctx.filter = buildCanvasFilter(clip.colorAdjust);
  ctx.translate(dx + w / 2 + panX, dy + h / 2 + panY);
  ctx.scale(scale, scale);
  ctx.drawImage(video, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

export async function exportTimeline({ project, presetId, onProgress }: ExportOptions): Promise<ExportResult> {
  if (project.duration <= 0) throw new Error('Timeline vazia');
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Gravação de vídeo (MediaRecorder) não suportada neste ambiente.');
  }

  const preset = EXPORT_PRESETS[presetId];
  const ratio: AspectRatio = preset.forcePortrait ? '9:16' : (project.aspectRatio ?? '9:16');
  const { width, height } = RESOLUTIONS[ratio][preset.resolution];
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

  const outgoingSnapCanvas = document.createElement('canvas');
  outgoingSnapCanvas.width = width;
  outgoingSnapCanvas.height = height;
  const outgoingSnapCtx = outgoingSnapCanvas.getContext('2d');
  let outgoingSnapClipId: string | null = null;

  const hiddenContainer = document.createElement('div');
  hiddenContainer.style.position = 'fixed';
  hiddenContainer.style.left = '0';
  hiddenContainer.style.top = '0';
  hiddenContainer.style.width = '2px';
  hiddenContainer.style.height = '2px';
  hiddenContainer.style.opacity = '0.001';
  hiddenContainer.style.pointerEvents = 'none';
  hiddenContainer.style.overflow = 'hidden';
  hiddenContainer.style.zIndex = '-1';

  const videoEl = document.createElement('video');
  videoEl.playsInline = true;
  videoEl.preload = 'auto';

  const prevVideoEl = document.createElement('video');
  prevVideoEl.playsInline = true;
  prevVideoEl.muted = true;
  prevVideoEl.preload = 'auto';

  const audioEl = document.createElement('audio');
  audioEl.preload = 'auto';

  hiddenContainer.appendChild(videoEl);
  hiddenContainer.appendChild(prevVideoEl);
  hiddenContainer.appendChild(audioEl);
  document.body.appendChild(hiddenContainer);

  const imageCache = new Map<string, HTMLImageElement>();
  for (const track of project.tracks) {
    if (track.type !== 'overlay') continue;
    for (const clip of track.clips) {
      if (clip.sourceUrl && !imageCache.has(clip.sourceUrl)) {
        const img = new Image();
        if (shouldUseCrossOrigin(clip.sourceUrl)) img.crossOrigin = 'anonymous';
        img.src = clip.sourceUrl;
        imageCache.set(clip.sourceUrl, img);
      }
    }
  }

  const audioCtx = new AudioContext();
  const dest = audioCtx.createMediaStreamDestination();
  const videoGain = audioCtx.createGain();
  const audioGain = audioCtx.createGain();
  audioCtx.createMediaElementSource(videoEl).connect(videoGain).connect(dest);
  audioCtx.createMediaElementSource(audioEl).connect(audioGain).connect(dest);

  const canvasStream = compositeCanvas.captureStream(preset.fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const chunks: Blob[] = [];
  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: preset.videoBitsPerSecond,
    ...(mimeType ? { mimeType } : {}),
  };
  const recorder = new MediaRecorder(combinedStream, recorderOptions);
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const cleanup = () => {
    videoEl.pause();
    prevVideoEl.pause();
    audioEl.pause();
    videoEl.removeAttribute('src');
    videoEl.removeAttribute('data-source-url');
    prevVideoEl.removeAttribute('src');
    prevVideoEl.removeAttribute('data-source-url');
    audioEl.removeAttribute('src');
    audioEl.removeAttribute('data-source-url');
    videoEl.load();
    prevVideoEl.load();
    audioEl.load();
    hiddenContainer.remove();
    combinedStream.getTracks().forEach((t) => t.stop());
    renderer.dispose();
    prevRenderer.dispose();
    void audioCtx.close().catch(() => {});
  };

  const captureOutgoingSnapshot = (clip: Clip, useGl: boolean) => {
    if (!outgoingSnapCtx || videoEl.readyState < 2) return;
    outgoingSnapCtx.globalAlpha = 1;
    outgoingSnapCtx.fillStyle = '#000000';
    outgoingSnapCtx.fillRect(0, 0, width, height);
    if (useGl) {
      outgoingSnapCtx.drawImage(glCanvas, 0, 0, width, height);
    } else {
      drawVideoDirect(outgoingSnapCtx, videoEl, clip, 0, 0, width, height);
    }
    outgoingSnapClipId = clip.id;
  };

  let lastSubKey = '';
  let lastTextKey = '';
  let lastActiveClipId: string | null = null;
  let lastActiveClip: Clip | null = null;
  let lastActiveUseGl = false;
  let pausedMs = 0;
  let isSwitching = false;

  try {
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    const firstVid = findActiveClip(project, 'video', 0);
    if (firstVid) {
      const startTarget = Math.max(0, firstVid.clip.trimStart);
      await waitForVideoFrame(videoEl, firstVid.clip.sourceUrl, startTarget, 4000);
      videoEl.playbackRate = firstVid.clip.speed;
      (videoEl as HTMLMediaElement & { preservesPitch?: boolean }).preservesPitch =
        firstVid.clip.preservesPitch ?? true;
      videoGain.gain.value =
        firstVid.muted || firstVid.clip.muted || firstVid.clip.audioDetached
          ? 0
          : Math.max(0, Math.min(2, (firstVid.clip.volume ?? 1) * computeAudioFadeMultiplier(firstVid.clip, 0)));
      lastActiveClipId = firstVid.clip.id;
      lastActiveClip = firstVid.clip;
      lastActiveUseGl = clipRequiresWebGL(firstVid.clip);
      if (compCtx && videoEl.readyState >= 2) {
        compCtx.globalAlpha = 1;
        compCtx.fillStyle = '#000000';
        compCtx.fillRect(0, 0, width, height);
        if (lastActiveUseGl) {
          renderer.renderFrame(videoEl, firstVid.clip, 0);
          compCtx.drawImage(glCanvas, 0, 0, width, height);
        } else {
          drawVideoDirect(compCtx, videoEl, firstVid.clip, 0, 0, width, height);
        }
      }
      await videoEl.play().catch(() => {});
    }

    recorder.start(250);
    const startPerf = performance.now();

    await new Promise<void>((resolve, reject) => {
      recorder.onerror = () => {
        reject(new Error('Erro no gravador de vídeo durante a exportação.'));
      };

      const renderCompositeFrame = (
        t: number,
        activeVid: { clip: Clip; muted: boolean } | null,
        trans: ReturnType<typeof evaluateTransition>,
        useGlForActive: boolean,
      ) => {
        const subs = project.tracks
          .filter((tr) => tr.type === 'subtitle' && !tr.muted)
          .flatMap((tr) => tr.clips.filter((c) => t >= c.startTime && t < c.startTime + c.duration));
        const subKey = subs.map((s) => s.id).join(',');
        if (subKey !== lastSubKey) {
          lastSubKey = subKey;
          renderSubtitles(subCanvas, subs);
        }

        const freeTexts = project.tracks
          .filter((tr) => tr.type === 'text' && !tr.muted)
          .flatMap((tr) => tr.clips.filter((c) => c.freeText && t >= c.startTime && t < c.startTime + c.duration));
        const textKey = freeTexts.map((tx) => tx.id).join(',');
        if (textKey !== lastTextKey) {
          lastTextKey = textKey;
          renderFreeTexts(textCanvas, freeTexts);
        }

        if (!compCtx) return;
        compCtx.globalAlpha = 1;
        compCtx.fillStyle = '#000000';
        compCtx.fillRect(0, 0, width, height);

        const drawActiveAt = (dx: number, dy: number) => {
          if (!activeVid) return;
          if (useGlForActive) {
            compCtx.drawImage(glCanvas, dx, dy, width, height);
          } else {
            drawVideoDirect(compCtx, videoEl, activeVid.clip, dx, dy, width, height);
          }
        };

        const drawOutgoingAt = (dx: number, dy: number) => {
          const outClip = trans?.outgoingClip;
          if (!outClip) return;
          if (outgoingSnapClipId === outClip.id) {
            compCtx.drawImage(outgoingSnapCanvas, dx, dy, width, height);
          } else if (clipRequiresWebGL(outClip)) {
            compCtx.drawImage(prevGlCanvas, dx, dy, width, height);
          } else {
            drawVideoDirect(compCtx, prevVideoEl, outClip, dx, dy, width, height);
          }
        };

        if (!trans) {
          drawActiveAt(0, 0);
        } else if (trans.type === 'fade') {
          compCtx.globalAlpha = trans.incomingOpacity ?? trans.progress;
          drawActiveAt(0, 0);
        } else if (trans.type === 'crossfade') {
          if (trans.outgoingClip) {
            compCtx.globalAlpha = 1 - trans.progress;
            drawOutgoingAt(0, 0);
          }
          compCtx.globalAlpha = trans.progress;
          drawActiveAt(0, 0);
        } else if (trans.type === 'slide-left') {
          if (trans.outgoingClip) drawOutgoingAt(-trans.progress * width, 0);
          drawActiveAt((1 - trans.progress) * width, 0);
        } else if (trans.type === 'slide-right') {
          if (trans.outgoingClip) drawOutgoingAt(trans.progress * width, 0);
          drawActiveAt(-(1 - trans.progress) * width, 0);
        }

        // Picture-in-Picture / Image overlays
        compCtx.globalAlpha = 1;
        for (const tr of project.tracks) {
          if (tr.type !== 'overlay' || tr.muted) continue;
          for (const ovClip of tr.clips) {
            if (!ovClip.overlay || !ovClip.sourceUrl || t < ovClip.startTime || t >= ovClip.startTime + ovClip.duration) continue;
            const img = imageCache.get(ovClip.sourceUrl);
            if (!img || !img.complete || img.naturalWidth <= 0) continue;
            const ov = ovClip.overlay;
            const targetW = width * 0.35 * Math.max(0.15, Math.min(2, ov.scale));
            const targetH = targetW * (img.naturalHeight / Math.max(1, img.naturalWidth));
            compCtx.save();
            compCtx.globalAlpha = Math.max(0.05, Math.min(1, ov.opacity));
            compCtx.drawImage(
              img,
              ov.x * width - targetW / 2,
              ov.y * height - targetH / 2,
              targetW,
              targetH,
            );
            compCtx.restore();
          }
        }

        compCtx.globalAlpha = 1;
        compCtx.drawImage(subCanvas, 0, 0, width, height);
        compCtx.drawImage(textCanvas, 0, 0, width, height);
      };

      const step = () => {
        if (isSwitching) {
          requestAnimationFrame(step);
          return;
        }
        try {
          const elapsedSec = Math.max(0, (performance.now() - startPerf - pausedMs) / 1000);
          const t = elapsedSec;
          if (t >= project.duration) {
            onProgress(100, elapsedSec, 0);
            resolve();
            return;
          }
          const pct = Math.min(99, Math.round((t / project.duration) * 100));
          const etaSec = Math.max(0, project.duration - t);
          onProgress(pct, elapsedSec, etaSec);

          const activeVid = findActiveClip(project, 'video', t);
          const trans = activeVid ? evaluateTransition(project.tracks, activeVid.clip, t) : null;

          if (activeVid && activeVid.clip.id !== lastActiveClipId) {
            if (lastActiveClip) {
              captureOutgoingSnapshot(lastActiveClip, lastActiveUseGl);
            }
            const nextClip = activeVid.clip;
            const localVidTime = Math.max(0, t - nextClip.startTime);
            const targetTime = Math.max(0, localVidTime * nextClip.speed + nextClip.trimStart);
            isSwitching = true;
            const switchStart = performance.now();
            if (recorder.state === 'recording') {
              try {
                recorder.pause();
              } catch {
                // ignore if pause unsupported
              }
            }
            void (async () => {
              try {
                await waitForVideoFrame(videoEl, nextClip.sourceUrl, targetTime, 3000);
                videoEl.playbackRate = nextClip.speed;
                (videoEl as HTMLMediaElement & { preservesPitch?: boolean }).preservesPitch =
                  nextClip.preservesPitch ?? true;
                videoGain.gain.value =
                  activeVid.muted || nextClip.muted || nextClip.audioDetached
                    ? 0
                    : Math.max(0, Math.min(2, (nextClip.volume ?? 1) * computeAudioFadeMultiplier(nextClip, localVidTime)));
                lastActiveClipId = nextClip.id;
                lastActiveClip = nextClip;
                lastActiveUseGl = clipRequiresWebGL(nextClip);
                if (lastActiveUseGl) {
                  renderer.renderFrame(videoEl, nextClip, localVidTime);
                }
                await videoEl.play().catch(() => {});
                renderCompositeFrame(t, activeVid, trans, lastActiveUseGl);
              } finally {
                pausedMs += performance.now() - switchStart;
                if (recorder.state === 'paused') {
                  try {
                    recorder.resume();
                  } catch {
                    // ignore if resume unsupported
                  }
                }
                isSwitching = false;
                requestAnimationFrame(step);
              }
            })();
            return;
          }

          let useGlForActive = false;

          if (activeVid) {
            const localVidTime = Math.max(0, t - activeVid.clip.startTime);
            const fadeMult = computeAudioFadeMultiplier(activeVid.clip, localVidTime);
            videoGain.gain.value =
              activeVid.muted || activeVid.clip.muted || activeVid.clip.audioDetached
                ? 0
                : Math.max(0, Math.min(2, (activeVid.clip.volume ?? 1) * fadeMult));

            const target = localVidTime * activeVid.clip.speed + activeVid.clip.trimStart;
            if (videoEl.playbackRate !== activeVid.clip.speed) videoEl.playbackRate = activeVid.clip.speed;
            (videoEl as HTMLMediaElement & { preservesPitch?: boolean }).preservesPitch =
              activeVid.clip.preservesPitch ?? true;
            if (videoEl.readyState >= 1 && Math.abs(videoEl.currentTime - target) > 0.35) {
              videoEl.currentTime = Math.max(0, target);
            }
            if (videoEl.paused) void videoEl.play().catch(() => {});

            useGlForActive = clipRequiresWebGL(activeVid.clip);
            if (useGlForActive) {
              renderer.renderFrame(videoEl, activeVid.clip, localVidTime);
            }
            lastActiveClip = activeVid.clip;
            lastActiveUseGl = useGlForActive;

            const remainingInClip = activeVid.clip.startTime + activeVid.clip.duration - t;
            if (remainingInClip <= 0.5 && videoEl.readyState >= 2) {
              captureOutgoingSnapshot(activeVid.clip, useGlForActive);
            }

            if (trans?.outgoingClip && outgoingSnapClipId !== trans.outgoingClip.id) {
              const outClip = trans.outgoingClip;
              applySafeSource(prevVideoEl, outClip.sourceUrl);
              const maxOut = outClip.trimStart + outClip.duration * outClip.speed - 0.05;
              const outTarget = Math.max(outClip.trimStart, Math.min(maxOut, (t - outClip.startTime) * outClip.speed + outClip.trimStart));
              if (prevVideoEl.readyState >= 1 && Math.abs(prevVideoEl.currentTime - outTarget) > 0.25) {
                prevVideoEl.currentTime = outTarget;
              }
              if (clipRequiresWebGL(outClip)) {
                prevRenderer.renderFrame(prevVideoEl, outClip, Math.max(0, t - outClip.startTime));
              }
            }
          } else {
            if (!videoEl.paused) videoEl.pause();
            if (!prevVideoEl.paused) prevVideoEl.pause();
          }

          const activeAud = findActiveClip(project, 'audio', t);
          if (activeAud && activeAud.clip.sourceUrl) {
            const localAudTime = Math.max(0, t - activeAud.clip.startTime);
            const fadeMult = computeAudioFadeMultiplier(activeAud.clip, localAudTime);
            audioGain.gain.value =
              activeAud.muted || activeAud.clip.muted
                ? 0
                : Math.max(0, Math.min(2, (activeAud.clip.volume ?? 1) * fadeMult));
            applySafeSource(audioEl, activeAud.clip.sourceUrl);
            const target = localAudTime * activeAud.clip.speed + activeAud.clip.trimStart;
            if (audioEl.playbackRate !== activeAud.clip.speed) audioEl.playbackRate = activeAud.clip.speed;
            (audioEl as HTMLMediaElement & { preservesPitch?: boolean }).preservesPitch =
              activeAud.clip.preservesPitch ?? true;
            if (audioEl.readyState >= 1 && Math.abs(audioEl.currentTime - target) > 0.35) {
              audioEl.currentTime = Math.max(0, target);
            }
            if (audioEl.paused) void audioEl.play().catch(() => {});
          } else if (!audioEl.paused) {
            audioEl.pause();
          }

          renderCompositeFrame(t, activeVid, trans, useGlForActive);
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

    if (chunks.length === 0 || blob.size <= 0) {
      throw new Error('O vídeo exportado ficou vazio. Verifique se o clipe carregou corretamente e tente o preset Rápido.');
    }

    return { blob, filename: `FrameFlow-${preset.id}-${Date.now()}.${ext}` };
  } catch (err) {
    console.error('[videoExporter] Export failed:', err);
    throw err;
  } finally {
    cleanup();
  }
}
