import { useEffect, useMemo, useRef } from 'react';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip } from '../types/timeline';

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function PlayerPreview() {
  const { project, currentTime, isPlaying, setCurrentTime, setPlaying } = useTimelineStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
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
    if (!video || !activeVideo) return;
    const { clip } = activeVideo;
    const targetTime = (currentTime - clip.startTime) * clip.speed + clip.trimStart;
    if (video.playbackRate !== clip.speed) video.playbackRate = clip.speed;
    if (Math.abs(video.currentTime - targetTime) > 0.15) {
      video.currentTime = Math.max(0, targetTime);
    }
    if (isPlaying && video.paused) {
      void video.play().catch(() => {});
    } else if (!isPlaying && !video.paused) {
      video.pause();
    }
  }, [activeVideo, currentTime, isPlaying]);

  const togglePlay = () => {
    if (project.duration <= 0) return;
    setPlaying(!isPlaying);
  };

  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-2 overflow-hidden bg-neutral-950 p-3">
      <div className="relative flex aspect-[9/16] h-full max-h-[42dvh] items-center justify-center overflow-hidden rounded-xl border border-neutral-800 bg-black">
        {activeVideo ? (
          <video
            ref={videoRef}
            src={activeVideo.clip.sourceUrl}
            playsInline
            muted={activeVideo.muted}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="px-4 text-center text-xs text-neutral-500">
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
