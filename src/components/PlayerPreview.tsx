import { useCallback, useEffect, useMemo, useRef } from 'react';
import { createPreviewRenderer, type PreviewRenderer } from '../engine/previewRenderer';
import { renderSubtitles } from '../engine/subtitleRenderer';
import { evaluateTransition, findNextClip } from '../engine/transitions';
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

function findActiveAudio(tracks: Track[], time: number): { clip: Clip; muted: boolean } | null {
  for (const track of tracks) {
    if (track.type !== 'audio' || track.muted) continue;
    const clip = track.clips.find(
      (c: Clip) => Boolean(c.sourceUrl) && time >= c.startTime && time < c.startTime + c.duration,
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
  const prevVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioTrackRef = useRef<HTMLAudioElement | null>(null);
  const incomingLayerRef = useRef<HTMLDivElement | null>(null);
  const outgoingLayerRef = useRef<HTMLDivElement | null>(null);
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

  const applyTransitionVisuals = useCallback(
    (time: number, activeClip: Clip | undefined) => {
      const inEl = incomingLayerRef.current;
      const outEl = outgoingLayerRef.current;
      const prevVideo = prevVideoRef.current;
      if (!inEl) return;

      const trans = activeClip ? evaluateTransition(project.tracks, activeClip, time) : null;
      if (!trans) {
        inEl.style.opacity = '1';
        inEl.style.transform = 'translateX(0%)';
        if (outEl) {
          outEl.style.opacity = '0';
          outEl.style.transform = 'translateX(0%)';
        }
        return;
      }

      const p = trans.progress;
      if (trans.type === 'fade') {
        inEl.style.opacity = String(trans.incomingOpacity ?? p);
        inEl.style.transform = 'translateX(0%)';
        if (outEl) outEl.style.opacity = '0';
      } else if (trans.type === 'crossfade') {
        inEl.style.opacity = String(p);
        inEl.style.transform = 'translateX(0%)';
        if (outEl) {
          outEl.style.opacity = trans.outgoingClip ? String(1 - p) : '0';
          outEl.style.transform = 'translateX(0%)';
        }
      } else if (trans.type === 'slide-left') {
        inEl.style.opacity = '1';
        inEl.style.transform = `translateX(${(1 - p) * 100}%)`;
        if (outEl) {
          outEl.style.opacity = trans.outgoingClip ? '1' : '0';
          outEl.style.transform = `translateX(${-p * 100}%)`;
        }
      } else if (trans.type === 'slide-right') {
        inEl.style.opacity = '1';
        inEl.style.transform = `translateX(${-(1 - p) * 100}%)`;
        if (outEl) {
          outEl.style.opacity = trans.outgoingClip ? '1' : '0';
          outEl.style.transform = `translateX(${p * 100}%)`;
        }
      }

      if (trans.outgoingClip && prevVideo) {
        const outClip = trans.outgoingClip;
        if (prevVideo.getAttribute('data-clip-id') !== outClip.id) {
          prevVideo.setAttribute('data-clip-id', outClip.id);
          prevVideo.src = outClip.sourceUrl;
        }
        const outTarget = Math.max(0, (time - outClip.startTime) * outClip.speed + outClip.trimStart);
        if (prevVideo.readyState >= 1 && Math.abs(prevVideo.currentTime - outTarget) > 0.2) {
          prevVideo.currentTime = outTarget;
        }
      }
    },
    [project.tracks],
  );

  const syncAudioTrackAt = useCallback(
    (time: number, playing: boolean) => {
      const audioEl = audioTrackRef.current;
      if (!audioEl) return;
      const activeAud = findActiveAudio(project.tracks, time);
      if (!activeAud || !playing) {
        if (!audioEl.paused) audioEl.pause();
        return;
      }
      const { clip, muted } = activeAud;
      if (audioEl.getAttribute('data-clip-id') !== clip.id) {
        audioEl.setAttribute('data-clip-id', clip.id);
        audioEl.src = clip.sourceUrl;
      }
      audioEl.muted = muted || Boolean(clip.muted);
      audioEl.volume = Math.max(0, Math.min(1, clip.volume ?? 1));
      if (audioEl.playbackRate !== clip.speed) {
        audioEl.playbackRate = clip.speed;
      }
      const target = Math.max(0, (time - clip.startTime) * clip.speed + clip.trimStart);
      if (audioEl.readyState >= 1 && Math.abs(audioEl.currentTime - target) > 0.2) {
        audioEl.currentTime = target;
      }
      if (audioEl.paused) {
        void audioEl.play().catch(() => {});
      }
    },
    [project.tracks],
  );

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
    syncAudioTrackAt(currentTime, false);
    if (video.readyState >= 1 && Math.abs(video.currentTime - targetTime) > 0.05) {
      video.currentTime = targetTime;
    }
    if (useWebGLPreview && renderer) {
      renderer.renderFrame(video, clip, localTime);
    }
    applyTransitionVisuals(currentTime, clip);
    syncSubtitlesAt(currentTime, false);
  }, [isPlaying, currentTime, activeVideo, useWebGLPreview, applyTransitionVisuals, syncSubtitlesAt]);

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

    const updateUI = (t: number, activeClip: Clip | undefined) => {
      if (timeLabelRef.current) {
        timeLabelRef.current.textContent = formatTime(t);
      }
      applyTransitionVisuals(t, activeClip);
      syncAudioTrackAt(t, true);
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

      if (active) {
        const { clip } = active;
        if (activeClipIdRef.current !== clip.id) {
          activeClipIdRef.current = clip.id;
          setCurrentTime(liveTime);
          lastPerf = now;
        } else if (currentVideo && !currentVideo.paused && !currentVideo.ended && currentVideo.readyState >= 2) {
          const speed = Math.max(0.25, clip.speed);
          liveTime = clip.startTime + Math.max(0, currentVideo.currentTime - clip.trimStart) / speed;
          const clipEnd = clip.startTime + clip.duration;
          if (liveTime >= clipEnd - 0.02) {
            const nextClip = findNextClip(project.tracks, clip);
            if (nextClip && nextClip.startTime <= clipEnd + 0.05) {
              liveTime = Math.max(liveTime, nextClip.startTime);
              activeClipIdRef.current = nextClip.id;
            } else {
              liveTime = clipEnd;
              activeClipIdRef.current = null;
            }
            setCurrentTime(liveTime);
          } else if (useWebGLPreview && rendererRef.current) {
            rendererRef.current.renderFrame(currentVideo, clip, Math.max(0, liveTime - clip.startTime));
          }
          lastPerf = now;
        } else {
          lastPerf = now;
        }
      } else {
        const dt = Math.min(0.1, (now - lastPerf) / 1000);
        lastPerf = now;
        liveTime += dt;
        const nextActive = findActiveVideo(project.tracks, liveTime);
        if (nextActive && nextActive.clip.id !== activeClipIdRef.current) {
          activeClipIdRef.current = nextActive.clip.id;
          setCurrentTime(liveTime);
        }
      }

      if (liveTime >= project.duration) {
        stopAtEnd();
        return;
      }

      updateUI(liveTime, active?.clip);

      if (
        active &&
        currentVideo &&
        !currentVideo.paused &&
        !currentVideo.ended &&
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
      audioTrackRef.current?.pause();
      setCurrentTime(getLiveTime());
    };
  }, [isPlaying, project.tracks, project.duration, useWebGLPreview, applyTransitionVisuals, syncAudioTrackAt, getLiveTime, publishLiveTime, setCurrentTime, setPlaying, syncSubtitlesAt]);

  const handleVideoFrameReady = () => {
    const video = videoRef.current;
    const renderer = rendererRef.current;
    if (!video || !activeVideo) return;
    const { clip } = activeVideo;
    const live = getLiveTime();
    const localTime = Math.max(0, live - clip.startTime);
    if (isPlaying) {
      const targetTime = Math.max(0, localTime * clip.speed + clip.trimStart);
      if (video.playbackRate !== clip.speed) video.playbackRate = clip.speed;
      if (video.readyState >= 1 && Math.abs(video.currentTime - targetTime) > 0.15) {
        video.currentTime = targetTime;
      }
      if (video.paused) {
        void video.play().catch(() => {});
      }
    } else if (useWebGLPreview && renderer) {
      renderer.renderFrame(video, clip, localTime);
    }
  };

  const handleVideoEnded = () => {
    if (!isPlaying || !activeVideo) return;
    const nextClip = findNextClip(project.tracks, activeVideo.clip);
    if (nextClip) {
      const nextTime = Math.max(getLiveTime(), nextClip.startTime);
      activeClipIdRef.current = nextClip.id;
      publishLiveTime(nextTime);
      setCurrentTime(nextTime);
      return;
    }
    const endTime = activeVideo.clip.startTime + activeVideo.clip.duration;
    if (endTime >= project.duration) {
      publishLiveTime(0);
      setCurrentTime(0);
      setPlaying(false);
    } else {
      activeClipIdRef.current = null;
      publishLiveTime(endTime);
      setCurrentTime(endTime);
    }
  };

  const togglePlay = () => {
    if (project.duration <= 0) return;
    setPlaying(!isPlaying);
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col items-center justify-between gap-1.5 overflow-hidden bg-[#0f0f11] px-2 py-1.5 sm:gap-2 sm:py-2">
      <div className="flex shrink-0 items-center gap-0.5 rounded border border-white/[0.08] bg-[#16161a] p-0.5 text-[11px]">
        {RATIOS.map((ratio) => (
          <button
            key={ratio}
            type="button"
            onClick={() => setAspectRatio(ratio)}
            className={`min-h-[28px] rounded-[3px] px-2.5 font-medium transition-colors ${
              (project.aspectRatio ?? '9:16') === ratio
                ? 'bg-[#3b82f6] text-white'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            {ratio}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
        <div className={`relative flex ${dims.aspectClass} h-full max-h-full max-w-full items-center justify-center overflow-hidden rounded border border-white/[0.08] bg-black`}>
          <div ref={outgoingLayerRef} className="pointer-events-none absolute inset-0 h-full w-full opacity-0">
            <video
              ref={prevVideoRef}
              playsInline
              muted
              preload="auto"
              className="h-full w-full object-contain"
            />
          </div>
          <div ref={incomingLayerRef} className="relative h-full w-full">
            {activeVideo && (
              <video
                key={activeVideo.clip.id}
                ref={videoRef}
                src={activeVideo.clip.sourceUrl}
                playsInline
                preload="auto"
                muted={activeVideo.muted || Boolean(activeVideo.clip.muted || activeVideo.clip.audioDetached)}
                onLoadedData={handleVideoFrameReady}
                onCanPlay={handleVideoFrameReady}
                onSeeked={handleVideoFrameReady}
                onEnded={handleVideoEnded}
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
          </div>
          <canvas
            ref={subtitleCanvasRef}
            width={dims.width}
            height={dims.height}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          />
          {!activeVideo && (
            <span className="pointer-events-none absolute px-4 text-center text-[11px] text-neutral-500">
              Importe uma mídia na barra inferior
            </span>
          )}
        </div>
      </div>

      <audio ref={audioTrackRef} preload="auto" className="hidden" />
      <div className="flex w-full max-w-md shrink-0 items-center justify-between gap-3 px-1">
        <span ref={timeLabelRef} className="font-mono text-[11px] tabular-nums text-neutral-300">
          {formatTime(currentTime)}
        </span>
        <button
          type="button"
          onClick={togglePlay}
          disabled={project.duration <= 0}
          aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
          className="flex h-9 min-w-[76px] items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] px-4 text-[11px] font-semibold text-neutral-100 transition-colors hover:bg-[#2a2a31] disabled:opacity-35 active:bg-[#3b82f6] active:text-white"
        >
          {isPlaying ? '❚❚ Pausar' : '▶ Play'}
        </button>
        <span className="font-mono text-[11px] tabular-nums text-neutral-500">{formatTime(project.duration)}</span>
      </div>
    </section>
  );
}
