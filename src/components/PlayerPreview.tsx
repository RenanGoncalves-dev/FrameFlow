import { useEffect, useMemo, useRef } from 'react';
import { createPreviewRenderer, type PreviewRenderer } from '../engine/previewRenderer';
import { renderSubtitles } from '../engine/subtitleRenderer';
import { useTimelineStore } from '../state/useTimelineStore';
import type { AspectRatio, Clip } from '../types/timeline';

const PREVIEW_DIMS: Record<AspectRatio, { width: number; height: number; aspectClass: string }> = {
  '9:16': { width: 540, height: 960, aspectClass: 'aspect-[9/16]' },
  '16:9': { width: 960, height: 540, aspectClass: 'aspect-video' },
  '1:1': { width: 720, height: 720, aspectClass: 'aspect-square' },
};

const RATIOS: AspectRatio[] = ['9:16', '16:9', '1:1'];

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function PlayerPreview() {
  const { project, currentTime, isPlaying, setCurrentTime, setPlaying, setAspectRatio } = useTimelineStore();
  const dims = PREVIEW_DIMS[project.aspectRatio ?? '9:16'];
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const subtitleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PreviewRenderer | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);

  const activeVideo = useMemo(() => {
    for (const track of project.tracks) {
      if (track.type !== 'video' || track.muted) continue;
      const clip = track.clips.find(
        (c: Clip) => currentTime >= c.startTime && currentTime < c.startTime + c.duration,
      );
      if (clip) return { clip, muted: track.muted };
    }
    return null;
  }, [project.tracks, currentTime]);

  const activeSubtitles = useMemo(() => {
    const subs: Clip[] = [];
    for (const track of project.tracks) {
      if (track.type !== 'subtitle' || track.muted) continue;
      for (const clip of track.clips) {
        if (currentTime >= clip.startTime && currentTime < clip.startTime + clip.duration) {
          subs.push(clip);
        }
      }
    }
    return subs;
  }, [project.tracks, currentTime]);

  useEffect(() => {
    const subCanvas = subtitleCanvasRef.current;
    if (subCanvas) renderSubtitles(subCanvas, activeSubtitles);
  }, [activeSubtitles]);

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

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      videoRef.current?.pause();
      return;
    }

    lastFrameRef.current = performance.now();
    let timeAcc = currentTime;

    const tick = (now: number) => {
      const dt = (now - lastFrameRef.current) / 1000;
      lastFrameRef.current = now;
      timeAcc += dt;
      if (timeAcc >= project.duration) {
        setCurrentTime(0);
        setPlaying(false);
        return;
      }
      setCurrentTime(timeAcc);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, project.duration, setCurrentTime, setPlaying]);

  useEffect(() => {
    const video = videoRef.current;
    const renderer = rendererRef.current;
    if (!renderer) return;
    if (!video || !activeVideo) {
      renderer.clear();
      return;
    }
    const { clip } = activeVideo;
    const localTime = Math.max(0, currentTime - clip.startTime);
    const targetTime = localTime * clip.speed + clip.trimStart;
    if (video.playbackRate !== clip.speed) video.playbackRate = clip.speed;
    if (Math.abs(video.currentTime - targetTime) > 0.15) {
      video.currentTime = Math.max(0, targetTime);
    }
    if (isPlaying && video.paused) {
      void video.play().catch(() => {});
    } else if (!isPlaying && !video.paused) {
      video.pause();
    }
    renderer.renderFrame(video, clip, localTime);
  }, [activeVideo, currentTime, isPlaying]);

  const handleVideoFrameReady = () => {
    const video = videoRef.current;
    const renderer = rendererRef.current;
    if (!video || !renderer || !activeVideo) return;
    renderer.renderFrame(video, activeVideo.clip, Math.max(0, currentTime - activeVideo.clip.startTime));
  };

  const togglePlay = () => {
    if (project.duration <= 0) return;
    setPlaying(!isPlaying);
  };

  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-2 overflow-hidden bg-neutral-950 p-2">
      <div className="flex items-center gap-1 rounded-lg border border-neutral-800 bg-neutral-900 p-0.5 text-[11px]">
        {RATIOS.map((ratio) => (
          <button
            key={ratio}
            type="button"
            onClick={() => setAspectRatio(ratio)}
            className={`min-h-[32px] rounded-md px-2.5 font-semibold ${
              (project.aspectRatio ?? '9:16') === ratio
                ? 'bg-indigo-600 text-white'
                : 'text-neutral-400 active:text-white'
            }`}
          >
            {ratio}
          </button>
        ))}
      </div>

      <div className={`relative flex ${dims.aspectClass} h-full max-h-[38dvh] items-center justify-center overflow-hidden rounded-xl border border-neutral-800 bg-black`}>
        <canvas ref={canvasRef} width={dims.width} height={dims.height} className="h-full w-full object-contain" />
        <canvas
          ref={subtitleCanvasRef}
          width={dims.width}
          height={dims.height}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
        />
        {activeVideo ? (
          <video
            ref={videoRef}
            src={activeVideo.clip.sourceUrl}
            playsInline
            muted={activeVideo.muted}
            onLoadedData={handleVideoFrameReady}
            onSeeked={handleVideoFrameReady}
            className="hidden"
          />
        ) : (
          <span className="pointer-events-none absolute px-4 text-center text-xs text-neutral-500">
            Importe um vídeo para visualizar
          </span>
        )}
      </div>

      <div className="flex w-full max-w-md items-center justify-between gap-3 px-2">
        <span className="font-mono text-xs text-neutral-300">{formatTime(currentTime)}</span>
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
