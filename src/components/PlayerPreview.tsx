import { useCallback, useEffect, useMemo, useRef } from 'react';
import { createPreviewRenderer, type PreviewRenderer } from '../engine/previewRenderer';
import { renderSubtitles } from '../engine/subtitleRenderer';
import { useTimelineStore } from '../state/useTimelineStore';
import type { AspectRatio, Clip, Track } from '../types/timeline';

const PREVIEW_DIMS: Record<AspectRatio, { width: number; height: number; aspectClass: string }> = {
  '9:16': { width: 540, height: 960, aspectClass: 'aspect-[9/16]' },
  '16:9': { width: 960, height: 540, aspectClass: 'aspect-video' },
  '1:1': { width: 720, height: 720, aspectClass: 'aspect-square' },
};

const RATIOS: AspectRatio[] = ['9:16', '16:9', '1:1'];

type VideoFrameCallbackHandle = number;
type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: DOMHighResTimeStamp, metadata: unknown) => void) => VideoFrameCallbackHandle;
  cancelVideoFrameCallback?: (handle: VideoFrameCallbackHandle) => void;
};

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function findActiveVideo(tracks: Track[], time: number): { clip: Clip; muted: boolean } | null {
  for (const track of tracks) {
    if (track.type !== 'video' || track.muted) continue;
    const clip = track.clips.find(
      (c: Clip) => time >= c.startTime && time < c.startTime + c.duration,
    );
    if (clip) return { clip, muted: track.muted };
  }
  return null;
}

function findActiveSubtitles(tracks: Track[], time: number): Clip[] {
  const subs: Clip[] = [];
  for (const track of tracks) {
    if (track.type !== 'subtitle' || track.muted) continue;
    for (const clip of track.clips) {
      if (time >= clip.startTime && time < clip.startTime + clip.duration) {
        subs.push(clip);
      }
    }
  }
  return subs;
}

function clipRequiresWebGL(clip: Clip | undefined): boolean {
  if (!clip) return false;
  if (clip.stabilized || clip.chromaKey?.enabled || clip.keyframes.length > 0) return true;
  const c = clip.colorAdjust;
  if (!c) return false;
  return c.brightness !== 0 || c.contrast !== 1 || c.saturation !== 1 || c.temperature !== 0;
}

function subtitleSignature(subs: Clip[]): string {
  if (subs.length === 0) return '';
  return subs
    .map((s) => `${s.id}:${s.subtitle?.text ?? s.subtitleText ?? ''}:${s.subtitle?.positionY ?? ''}:${s.subtitle?.color ?? ''}`)
    .join('|');
}

export function PlayerPreview() {
  const {
    project,
    currentTime,
    isPlaying,
    setCurrentTime,
    publishLiveTime,
    getLiveTime,
    setPlaying,
    setAspectRatio,
  } = useTimelineStore();

  const dims = PREVIEW_DIMS[project.aspectRatio ?? '9:16'];
  const videoRef = useRef<VideoWithRVFC | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const subtitleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PreviewRenderer | null>(null);
  const timeLabelRef = useRef<HTMLSpanElement | null>(null);
  const lastSubSigRef = useRef<string>('');
  const activeClipIdRef = useRef<string | null>(null);

  const activeVideo = useMemo(
    () => findActiveVideo(project.tracks, currentTime),
    [project.tracks, currentTime],
  );

  const useWebGLPreview = clipRequiresWebGL(activeVideo?.clip);

  const syncSubtitlesAt = useCallback(
    (time: number, force = false) => {
      const subCanvas = subtitleCanvasRef.current;
      if (!subCanvas) return;
      const subs = findActiveSubtitles(project.tracks, time);
      const sig = subtitleSignature(subs);
      if (!force && sig === lastSubSigRef.current) return;
      lastSubSigRef.current = sig;
      renderSubtitles(subCanvas, subs);
    },
    [project.tracks],
  );

  useEffect(() => {
    syncSubtitlesAt(getLiveTime(), true);
  }, [syncSubtitlesAt, getLiveTime]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = createPreviewRenderer(canvas);
    rendererRef.current = renderer;
    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  // Sync static seek / pause state (only when NOT playing)
  useEffect(() => {
    if (isPlaying) return;
    if (timeLabelRef.current) {
      timeLabelRef.current.textContent = formatTime(currentTime);
    }
    const video = videoRef.current;
    const renderer = rendererRef.current;
    if (!activeVideo || !video) {
      activeClipIdRef.current = null;
      renderer?.clear();
      return;
    }
    const { clip } = activeVideo;
    activeClipIdRef.current = clip.id;
    const localTime = Math.max(0, currentTime - clip.startTime);
    const targetTime = Math.max(0, localTime * clip.speed + clip.trimStart);

    if (video.playbackRate !== clip.speed) {
      video.playbackRate = clip.speed;
    }
    if (!video.paused) {
      video.pause();
    }
    if (video.readyState >= 1 && Math.abs(video.currentTime - targetTime) > 0.05) {
      video.currentTime = targetTime;
    }
    if (useWebGLPreview && renderer) {
      renderer.renderFrame(video, clip, localTime);
    }
    syncSubtitlesAt(currentTime, false);
  }, [isPlaying, currentTime, activeVideo, useWebGLPreview, syncSubtitlesAt]);

  // Ensure newly mounted/switched clip starts playing when isPlaying is true
  useEffect(() => {
    if (!isPlaying || !activeVideo) return;
    const video = videoRef.current;
    if (!video) return;
    const { clip } = activeVideo;
    activeClipIdRef.current = clip.id;
    const targetTime = Math.max(0, (getLiveTime() - clip.startTime) * clip.speed + clip.trimStart);
    if (video.playbackRate !== clip.speed) video.playbackRate = clip.speed;
    if (video.readyState >= 1 && Math.abs(video.currentTime - targetTime) > 0.1) {
      video.currentTime = targetTime;
    }
    if (video.paused) {
      void video.play().catch((err) => {
        console.warn('[PlayerPreview] video.play() on clip switch failed:', err);
      });
    }
  }, [isPlaying, activeVideo, getLiveTime]);

  // Playback loop: zero React setState per frame, hardware-accelerated <video> + RVFC
  useEffect(() => {
    if (!isPlaying) return;

    let cancelled = false;
    let rafId: number | null = null;
    let rvfcId: VideoFrameCallbackHandle | null = null;
    let rvfcVideo: VideoWithRVFC | null = null;
    let lastPerf = performance.now();
    let liveTime = getLiveTime();

    const initialActive = findActiveVideo(project.tracks, liveTime);
    const video = videoRef.current;

    if (initialActive && video) {
      const { clip } = initialActive;
      activeClipIdRef.current = clip.id;
      const targetTime = Math.max(0, (liveTime - clip.startTime) * clip.speed + clip.trimStart);
      if (video.playbackRate !== clip.speed) video.playbackRate = clip.speed;
      if (video.readyState >= 1 && Math.abs(video.currentTime - targetTime) > 0.1) {
        video.currentTime = targetTime;
      }
      if (video.paused) {
        void video.play().catch((err) => {
          console.warn('[PlayerPreview] video.play() failed:', err);
        });
      }
    }

    const updateUI = (t: number) => {
      if (timeLabelRef.current) {
        timeLabelRef.current.textContent = formatTime(t);
      }
      publishLiveTime(t);
      syncSubtitlesAt(t, false);
    };

    const stopAtEnd = () => {
      if (cancelled) return;
      cancelled = true;
      videoRef.current?.pause();
      publishLiveTime(0);
      setCurrentTime(0);
      setPlaying(false);
    };

    const step = (now: number) => {
      if (cancelled) return;

      const currentVideo = videoRef.current;
      const active = findActiveVideo(project.tracks, liveTime);

      if (active && currentVideo && !currentVideo.paused && currentVideo.readyState >= 2) {
        const { clip } = active;
        if (activeClipIdRef.current !== clip.id) {
          // Switched to a new clip on timeline
          setCurrentTime(liveTime);
          return;
        }
        const speed = Math.max(0.25, clip.speed);
        liveTime = clip.startTime + Math.max(0, currentVideo.currentTime - clip.trimStart) / speed;
        if (useWebGLPreview && rendererRef.current) {
          rendererRef.current.renderFrame(currentVideo, clip, Math.max(0, liveTime - clip.startTime));
        }
        lastPerf = now;
      } else {
        const dt = Math.min(0.1, (now - lastPerf) / 1000);
        lastPerf = now;
        liveTime += dt;
        const nextActive = findActiveVideo(project.tracks, liveTime);
        if (nextActive && nextActive.clip.id !== activeClipIdRef.current) {
          setCurrentTime(liveTime);
          return;
        }
      }

      if (liveTime >= project.duration) {
        stopAtEnd();
        return;
      }

      updateUI(liveTime);

      if (
        active &&
        currentVideo &&
        !currentVideo.paused &&
        typeof currentVideo.requestVideoFrameCallback === 'function'
      ) {
        rvfcVideo = currentVideo;
        rvfcId = currentVideo.requestVideoFrameCallback((cbNow) => step(cbNow));
      } else {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (rvfcId !== null && rvfcVideo?.cancelVideoFrameCallback) {
        rvfcVideo.cancelVideoFrameCallback(rvfcId);
      }
      videoRef.current?.pause();
      setCurrentTime(getLiveTime());
    };
  }, [isPlaying, project.tracks, project.duration, useWebGLPreview, getLiveTime, publishLiveTime, setCurrentTime, setPlaying, syncSubtitlesAt]);

  const handleVideoFrameReady = () => {
    const video = videoRef.current;
    const renderer = rendererRef.current;
    if (!video || !activeVideo) return;
    if (isPlaying && video.paused) {
      void video.play().catch(() => {});
    }
    const localTime = Math.max(0, getLiveTime() - activeVideo.clip.startTime);
    if (!isPlaying && useWebGLPreview && renderer) {
      renderer.renderFrame(video, activeVideo.clip, localTime);
    }
  };

  const togglePlay = () => {
    if (project.duration <= 0) return;
    setPlaying(!isPlaying);
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 overflow-hidden bg-neutral-950 p-1.5 sm:gap-2 sm:p-2">
      <div className="flex shrink-0 items-center gap-1 rounded-lg border border-neutral-800 bg-neutral-900 p-0.5 text-[11px]">
        {RATIOS.map((ratio) => (
          <button
            key={ratio}
            type="button"
            onClick={() => setAspectRatio(ratio)}
            className={`min-h-[34px] rounded-md px-3 font-semibold ${
              (project.aspectRatio ?? '9:16') === ratio
                ? 'bg-indigo-600 text-white'
                : 'text-neutral-400 active:text-white'
            }`}
          >
            {ratio}
          </button>
        ))}
      </div>

      <div className={`relative flex ${dims.aspectClass} h-full max-h-[28dvh] max-w-full items-center justify-center overflow-hidden rounded-xl border border-neutral-800 bg-black sm:max-h-[38dvh] md:max-h-[44dvh]`}>
        {activeVideo && (
          <video
            ref={videoRef}
            src={activeVideo.clip.sourceUrl}
            playsInline
            preload="auto"
            muted={activeVideo.muted}
            onLoadedData={handleVideoFrameReady}
            onSeeked={handleVideoFrameReady}
            onError={(e) => console.error('[PlayerPreview] Video playback error:', e.currentTarget.error)}
            className={
              useWebGLPreview
                ? 'pointer-events-none absolute inset-0 h-full w-full object-contain opacity-0'
                : 'h-full w-full object-contain'
            }
          />
        )}
        <canvas
          ref={canvasRef}
          width={dims.width}
          height={dims.height}
          className={
            useWebGLPreview && activeVideo
              ? 'pointer-events-none absolute inset-0 h-full w-full object-contain'
              : 'pointer-events-none hidden'
          }
        />
        <canvas
          ref={subtitleCanvasRef}
          width={dims.width}
          height={dims.height}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
        />
        {!activeVideo && (
          <span className="pointer-events-none absolute px-4 text-center text-xs text-neutral-500">
            Importe um vídeo para visualizar
          </span>
        )}
      </div>

      <div className="flex w-full max-w-md shrink-0 items-center justify-between gap-3 px-2">
        <span ref={timeLabelRef} className="font-mono text-xs text-neutral-300">
          {formatTime(currentTime)}
        </span>
        <button
          type="button"
          onClick={togglePlay}
          disabled={project.duration <= 0}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-indigo-600 px-5 text-xs font-semibold text-white disabled:opacity-40 active:bg-indigo-500"
        >
          {isPlaying ? 'Pausar' : 'Play'}
        </button>
        <span className="font-mono text-xs text-neutral-500">{formatTime(project.duration)}</span>
      </div>
    </section>
  );
}
