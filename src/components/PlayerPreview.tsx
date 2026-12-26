import { useCallback, useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { createPreviewRenderer, type PreviewRenderer } from '../engine/previewRenderer';
import { renderSubtitles } from '../engine/subtitleRenderer';
import { evaluateTransition, findNextClip } from '../engine/transitions';
import { useTimelineStore } from '../state/useTimelineStore';
import type { AspectRatio, Clip, ColorAdjust, Track } from '../types/timeline';
import { PauseIcon, PlayIcon } from './Icons';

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

function findActiveFreeTexts(tracks: Track[], time: number): Clip[] {
  const texts: Clip[] = [];
  for (const track of tracks) {
    if (track.type !== 'text' || track.muted) continue;
    for (const clip of track.clips) {
      if (clip.freeText && time >= clip.startTime && time < clip.startTime + clip.duration) {
        texts.push(clip);
      }
    }
  }
  return texts;
}

function findActiveOverlays(tracks: Track[], time: number): Clip[] {
  const overlays: Clip[] = [];
  for (const track of tracks) {
    if (track.type !== 'overlay' || track.muted) continue;
    for (const clip of track.clips) {
      if (clip.overlay && clip.sourceUrl && time >= clip.startTime && time < clip.startTime + clip.duration) {
        overlays.push(clip);
      }
    }
  }
  return overlays;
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

function clipRequiresWebGL(clip: Clip | undefined): boolean {
  if (!clip) return false;
  return Boolean(clip.stabilized || clip.chromaKey?.enabled || clip.keyframes.length > 0);
}

function buildCssFilter(color?: ColorAdjust): string | undefined {
  if (!color) return undefined;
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
  return parts.length > 0 ? parts.join(' ') : undefined;
}

const GAIN_MAP = new WeakMap<HTMLMediaElement, { ctx: AudioContext; gain: GainNode }>();

function applyMediaVolume(el: HTMLMediaElement, rawVolume: number | undefined, muted: boolean): void {
  const vol = Math.max(0, Math.min(2, rawVolume ?? 1));
  el.muted = muted || vol === 0;
  if (muted || vol === 0) return;

  const existing = GAIN_MAP.get(el);
  if (vol <= 1 && !existing) {
    el.volume = vol;
    return;
  }

  try {
    if (existing) {
      el.volume = 1;
      if (existing.ctx.state === 'suspended') void existing.ctx.resume().catch(() => {});
      existing.gain.gain.value = vol;
      return;
    }
    const ctx = new AudioContext();
    const src = ctx.createMediaElementSource(el);
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(gain).connect(ctx.destination);
    GAIN_MAP.set(el, { ctx, gain });
    el.volume = 1;
  } catch {
    el.volume = Math.min(1, vol);
  }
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
    selectedClipId,
    selectClip,
    updateClip,
    setCurrentTime,
    publishLiveTime,
    getLiveTime,
    setPlaying,
    setAspectRatio,
  } = useTimelineStore();

  const dims = PREVIEW_DIMS[project.aspectRatio ?? '9:16'];
  const videoRef = useRef<VideoWithRVFC | null>(null);
  const prevVideoRef = useRef<HTMLVideoElement | null>(null);
  const outgoingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const outgoingSnapClipIdRef = useRef<string | null>(null);
  const prevClipObjRef = useRef<Clip | null>(null);
  const audioTrackRef = useRef<HTMLAudioElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const dragTextRef = useRef<{ clipId: string } | null>(null);
  const dragOverlayRef = useRef<{ clipId: string } | null>(null);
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

  const activeFreeTexts = useMemo(
    () => findActiveFreeTexts(project.tracks, currentTime),
    [project.tracks, currentTime],
  );

  const activeOverlays = useMemo(
    () => findActiveOverlays(project.tracks, currentTime),
    [project.tracks, currentTime],
  );

  const useWebGLPreview = clipRequiresWebGL(activeVideo?.clip);
  const videoCssFilter = useWebGLPreview ? undefined : buildCssFilter(activeVideo?.clip.colorAdjust);
  const crop = !useWebGLPreview ? activeVideo?.clip.crop : undefined;
  const videoCropTransform =
    crop && (crop.scale !== 1 || crop.x !== 0 || crop.y !== 0)
      ? `translate(${crop.x * 100}%, ${crop.y * 100}%) scale(${crop.scale})`
      : undefined;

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

  const captureOutgoingFrame = useCallback((sourceVideo: HTMLVideoElement, clip: Clip) => {
    const outCanvas = outgoingCanvasRef.current;
    if (!outCanvas || sourceVideo.readyState < 2) return;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;
    const w = outCanvas.width;
    const h = outCanvas.height;
    const vw = sourceVideo.videoWidth || w;
    const vh = sourceVideo.videoHeight || h;
    const va = vw / Math.max(1, vh);
    const ca = w / Math.max(1, h);
    const drawW = va > ca ? w : h * va;
    const drawH = va > ca ? w / va : h;

    const crop = clip.crop;
    const scale = crop ? Math.max(1, Math.min(3, crop.scale)) : 1;
    const panX = crop ? crop.x * w : 0;
    const panY = crop ? crop.y * h : 0;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    ctx.filter = buildCssFilter(clip.colorAdjust) ?? 'none';
    ctx.translate(w / 2 + panX, h / 2 + panY);
    ctx.scale(scale, scale);
    ctx.drawImage(sourceVideo, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
    outgoingSnapClipIdRef.current = clip.id;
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
        if (outEl) {
          outEl.style.opacity = '0';
          outEl.style.transform = 'translateX(0%)';
        }
        return;
      }

      if (trans.outgoingClip && prevVideo && outgoingSnapClipIdRef.current !== trans.outgoingClip.id) {
        const outClip = trans.outgoingClip;
        prevClipObjRef.current = outClip;
        const maxOut = Math.max(outClip.trimStart, outClip.trimStart + outClip.duration * outClip.speed - 0.05);
        const outTarget = Math.max(
          outClip.trimStart,
          Math.min(maxOut, (time - outClip.startTime) * outClip.speed + outClip.trimStart),
        );
        if (prevVideo.getAttribute('data-clip-id') !== outClip.id) {
          prevVideo.setAttribute('data-clip-id', outClip.id);
          prevVideo.src = outClip.sourceUrl;
          prevVideo.load();
        } else if (prevVideo.readyState >= 1 && Math.abs(prevVideo.currentTime - outTarget) > 0.08) {
          prevVideo.currentTime = outTarget;
        } else if (prevVideo.readyState >= 2) {
          captureOutgoingFrame(prevVideo, outClip);
        }
      }

      if (trans.type === 'crossfade') {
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
    },
    [project.tracks, captureOutgoingFrame],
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
      const localAudTime = Math.max(0, time - clip.startTime);
      const fadeMult = computeAudioFadeMultiplier(clip, localAudTime);
      applyMediaVolume(
        audioEl,
        (clip.volume ?? 1) * fadeMult,
        muted || Boolean(clip.muted),
      );
      if (audioEl.playbackRate !== clip.speed) {
        audioEl.playbackRate = clip.speed;
      }
      (audioEl as HTMLMediaElement & { preservesPitch?: boolean }).preservesPitch =
        clip.preservesPitch ?? true;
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
    (video as HTMLMediaElement & { preservesPitch?: boolean }).preservesPitch =
      clip.preservesPitch ?? true;
    applyMediaVolume(
      video,
      (clip.volume ?? 1) * computeAudioFadeMultiplier(clip, localTime),
      activeVideo.muted || Boolean(clip.muted || clip.audioDetached),
    );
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

  const activeSourceUrl = activeVideo?.clip.sourceUrl ?? '';

  // Keep a single persistent <video> element and update src only when sourceUrl changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const currentSrcAttr = video.getAttribute('data-source-url') ?? '';
    if (currentSrcAttr === activeSourceUrl) return;
    if (!activeSourceUrl) {
      video.pause();
      video.removeAttribute('src');
      video.removeAttribute('data-source-url');
      video.load();
      return;
    }
    console.log('[PlayerPreview] Updating video src:', activeSourceUrl);
    video.setAttribute('data-source-url', activeSourceUrl);
    video.src = activeSourceUrl;
  }, [activeSourceUrl]);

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
      if (activeClip && videoRef.current && ((activeClip.fadeIn ?? 0) > 0 || (activeClip.fadeOut ?? 0) > 0)) {
        const localT = Math.max(0, t - activeClip.startTime);
        applyMediaVolume(
          videoRef.current,
          (activeClip.volume ?? 1) * computeAudioFadeMultiplier(activeClip, localT),
          Boolean(activeClip.muted || activeClip.audioDetached),
        );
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
          if (clipEnd - liveTime <= 0.5) {
            captureOutgoingFrame(currentVideo, clip);
          }
          if (liveTime >= clipEnd - 0.02) {
            captureOutgoingFrame(currentVideo, clip);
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
  }, [isPlaying, project.tracks, project.duration, useWebGLPreview, applyTransitionVisuals, captureOutgoingFrame, syncAudioTrackAt, getLiveTime, publishLiveTime, setCurrentTime, setPlaying, syncSubtitlesAt]);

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
    applyTransitionVisuals(live, clip);
  };

  const handlePrevVideoReady = () => {
    const prevVideo = prevVideoRef.current;
    const outClip = prevClipObjRef.current;
    if (!prevVideo || !outClip) return;
    const maxOut = Math.max(outClip.trimStart, outClip.trimStart + outClip.duration * outClip.speed - 0.05);
    if (prevVideo.readyState >= 1 && Math.abs(prevVideo.currentTime - maxOut) > 0.1 && outgoingSnapClipIdRef.current !== outClip.id) {
      try {
        prevVideo.currentTime = maxOut;
      } catch {
        // ignore seek before ready
      }
    }
    if (prevVideo.readyState >= 2) {
      captureOutgoingFrame(prevVideo, outClip);
    }
  };

  const handleVideoEnded = () => {
    if (!isPlaying || !activeVideo) return;
    if (videoRef.current) {
      captureOutgoingFrame(videoRef.current, activeVideo.clip);
    }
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

  const handleTextPointerDown = (e: ReactPointerEvent<HTMLDivElement>, clip: Clip) => {
    e.stopPropagation();
    selectClip(clip.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragTextRef.current = { clipId: clip.id };
  };

  const handleTextPointerMove = (e: ReactPointerEvent<HTMLDivElement>, clip: Clip) => {
    if (dragTextRef.current?.clipId !== clip.id || !stageBoxRef.current || !clip.freeText) return;
    const rect = stageBoxRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.08, Math.min(0.92, (e.clientY - rect.top) / rect.height));
    updateClip(clip.id, { freeText: { ...clip.freeText, x: nx, y: ny } });
  };

  const handleTextPointerUp = () => {
    dragTextRef.current = null;
  };

  const handleOverlayPointerDown = (e: ReactPointerEvent<HTMLImageElement>, clip: Clip) => {
    e.stopPropagation();
    selectClip(clip.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOverlayRef.current = { clipId: clip.id };
  };

  const handleOverlayPointerMove = (e: ReactPointerEvent<HTMLImageElement>, clip: Clip) => {
    if (dragOverlayRef.current?.clipId !== clip.id || !stageBoxRef.current || !clip.overlay) return;
    const rect = stageBoxRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
    updateClip(clip.id, { overlay: { ...clip.overlay, x: nx, y: ny } });
  };

  const handleOverlayPointerUp = () => {
    dragOverlayRef.current = null;
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col items-center justify-between gap-1.5 overflow-hidden bg-[#0B0C0A] px-2 py-1.5 sm:gap-2 sm:py-2">
      <div className="flex shrink-0 items-center border border-white/[0.09] bg-[#121311] p-0.5 text-[11px]">
        {RATIOS.map((ratio) => (
          <button
            key={ratio}
            type="button"
            onClick={() => setAspectRatio(ratio)}
            aria-pressed={(project.aspectRatio ?? '9:16') === ratio}
            className={`min-h-[28px] rounded-[2px] px-2.5 font-medium tabular-nums transition-colors ${
              (project.aspectRatio ?? '9:16') === ratio
                ? 'bg-[#FFB800] font-bold text-[#0B0C0A]'
                : 'text-[#9A9E96] hover:text-[#F2F3F0]'
            }`}
          >
            {ratio}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
        <div
          ref={stageBoxRef}
          className={`relative flex ${dims.aspectClass} h-full max-h-full max-w-full items-center justify-center overflow-hidden border border-white/[0.09] bg-black`}
        >
          <div ref={outgoingLayerRef} className="pointer-events-none absolute inset-0 h-full w-full opacity-0">
            <canvas
              ref={outgoingCanvasRef}
              width={dims.width}
              height={dims.height}
              className="h-full w-full object-contain"
            />
            <video
              ref={prevVideoRef}
              playsInline
              muted
              preload="auto"
              onLoadedData={handlePrevVideoReady}
              onSeeked={handlePrevVideoReady}
              className="hidden"
            />
          </div>
          <div ref={incomingLayerRef} className="relative h-full w-full">
            <video
              ref={videoRef}
              playsInline
              preload="auto"
              muted={!activeVideo || activeVideo.muted || Boolean(activeVideo.clip.muted || activeVideo.clip.audioDetached)}
              style={{
                backgroundColor: '#000000',
                ...(videoCssFilter ? { filter: videoCssFilter } : {}),
                ...(videoCropTransform ? { transform: videoCropTransform } : {}),
              }}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                console.log('[PlayerPreview] onLoadedMetadata:', {
                  duration: v.duration,
                  width: v.videoWidth,
                  height: v.videoHeight,
                });
              }}
              onLoadedData={handleVideoFrameReady}
              onCanPlay={(e) => {
                console.log('[PlayerPreview] onCanPlay:', { readyState: e.currentTarget.readyState });
                handleVideoFrameReady();
              }}
              onSeeked={handleVideoFrameReady}
              onEnded={handleVideoEnded}
              onError={(e) => {
                const v = e.currentTarget;
                console.error('[PlayerPreview] Video playback error:', v.error, v.currentSrc);
              }}
              className={
                !activeVideo
                  ? 'pointer-events-none h-full w-full object-contain opacity-0'
                  : useWebGLPreview
                    ? 'pointer-events-none absolute inset-0 h-full w-full object-contain opacity-0'
                    : 'h-full w-full object-contain'
              }
            />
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
          {activeOverlays.map((clip) => {
            const ov = clip.overlay!;
            const isSel = clip.id === selectedClipId;
            return (
              <img
                key={clip.id}
                src={clip.sourceUrl}
                alt=""
                draggable={false}
                onPointerDown={(e) => handleOverlayPointerDown(e, clip)}
                onPointerMove={(e) => handleOverlayPointerMove(e, clip)}
                onPointerUp={handleOverlayPointerUp}
                onPointerCancel={handleOverlayPointerUp}
                style={{
                  left: `${ov.x * 100}%`,
                  top: `${ov.y * 100}%`,
                  width: `${Math.round(35 * ov.scale)}%`,
                  opacity: ov.opacity,
                  transform: 'translate(-50%, -50%)',
                }}
                className={`absolute z-[15] cursor-move touch-none select-none object-contain ${
                  isSel ? 'ring-1 ring-[#FFB800]' : ''
                }`}
              />
            );
          })}
          {activeFreeTexts.map((clip) => {
            const ft = clip.freeText!;
            const isSel = clip.id === selectedClipId;
            return (
              <div
                key={clip.id}
                onPointerDown={(e) => handleTextPointerDown(e, clip)}
                onPointerMove={(e) => handleTextPointerMove(e, clip)}
                onPointerUp={handleTextPointerUp}
                onPointerCancel={handleTextPointerUp}
                style={{
                  left: `${ft.x * 100}%`,
                  top: `${ft.y * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  color: ft.color,
                  fontSize: `${Math.max(12, Math.round(ft.fontSize * 0.55))}px`,
                  fontFamily: ft.style === 'meme' ? 'Impact, "Arial Black", sans-serif' : 'system-ui, sans-serif',
                  backgroundColor: ft.style === 'box' ? (ft.backgroundColor === 'transparent' ? '#ef4444' : ft.backgroundColor) : 'transparent',
                  textShadow:
                    ft.style === 'neon'
                      ? `0 0 10px ${ft.strokeColor}`
                      : ft.style === 'meme' || ft.style === 'default'
                        ? `-1.5px -1.5px 0 ${ft.strokeColor}, 1.5px -1.5px 0 ${ft.strokeColor}, -1.5px 1.5px 0 ${ft.strokeColor}, 1.5px 1.5px 0 ${ft.strokeColor}`
                        : undefined,
                }}
                className={`absolute z-20 max-w-[88%] cursor-move touch-none select-none rounded-[2px] px-2 py-0.5 text-center font-extrabold leading-tight ${
                  ft.style === 'meme' ? 'uppercase' : ''
                } ${isSel ? 'ring-1 ring-[#FFB800]' : ''}`}
              >
                {ft.text}
              </div>
            );
          })}
          {!activeVideo && (
            <span className="pointer-events-none absolute px-4 text-center text-[11px] text-[#9A9E96]">
              Importe uma mídia na barra inferior
            </span>
          )}
        </div>
      </div>

      <audio ref={audioTrackRef} preload="auto" className="hidden" />
      <div className="flex w-full max-w-md shrink-0 items-center justify-between gap-3 border-t border-white/[0.09] pt-1.5 px-1">
        <span ref={timeLabelRef} className="text-[11px] tabular-nums text-[#F2F3F0]">
          {formatTime(currentTime)}
        </span>
        <button
          type="button"
          onClick={togglePlay}
          disabled={project.duration <= 0}
          aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
          className="flex h-10 min-w-[96px] items-center justify-center gap-1.5 rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-4 text-[11px] font-bold text-[#F2F3F0] transition-colors hover:bg-[#242722] disabled:opacity-35 active:border-[#FFB800] active:bg-[#FFB800] active:text-[#0B0C0A]"
        >
          {isPlaying ? <PauseIcon width={13} height={13} /> : <PlayIcon width={13} height={13} />}
          <span>{isPlaying ? 'Pausar' : 'Play'}</span>
        </button>
        <span className="text-[11px] tabular-nums text-[#9A9E96]">{formatTime(project.duration)}</span>
      </div>
    </section>
  );
}
