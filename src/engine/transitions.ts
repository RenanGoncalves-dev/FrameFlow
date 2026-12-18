import type { Clip, Track, TransitionType } from '../types/timeline';

export interface ActiveTransition {
  type: TransitionType;
  progress: number; // 0 -> 1 for incoming/fade-in, or 1 -> 0 for fade-out (via incomingOpacity)
  incomingOpacity?: number;
  outgoingClip: Clip | null;
}

function getSortedVideoClips(tracks: Track[]): Clip[] {
  for (const track of tracks) {
    if (track.type !== 'video' || track.muted) continue;
    return [...track.clips].sort((a, b) => a.startTime - b.startTime);
  }
  return [];
}

export function findPreviousAdjacentClip(tracks: Track[], incomingClip: Clip): Clip | null {
  const sorted = getSortedVideoClips(tracks);
  const idx = sorted.findIndex((c) => c.id === incomingClip.id);
  return idx > 0 ? sorted[idx - 1] : null;
}

export function findNextClip(tracks: Track[], currentClip: Clip): Clip | null {
  const sorted = getSortedVideoClips(tracks);
  const idx = sorted.findIndex((c) => c.id === currentClip.id);
  return idx >= 0 && idx < sorted.length - 1 ? sorted[idx + 1] : null;
}

export function evaluateTransition(
  tracks: Track[],
  activeClip: Clip,
  timelineTime: number,
): ActiveTransition | null {
  const trans = activeClip.transitionIn;

  // 1. Incoming transition at the start of activeClip
  if (trans && trans.type !== 'none') {
    if (trans.type === 'fade') {
      const prevClip = findPreviousAdjacentClip(tracks, activeClip);
      const half = prevClip
        ? Math.max(0.1, Math.min(0.75, trans.duration / 2, activeClip.duration * 0.45))
        : Math.max(0.2, Math.min(1.5, trans.duration, activeClip.duration * 0.8));
      const local = timelineTime - activeClip.startTime;
      if (local >= 0 && local < half) {
        const p = Math.max(0, Math.min(1, local / half));
        return { type: 'fade', progress: p, incomingOpacity: p, outgoingClip: null };
      }
    } else {
      const dur = Math.max(0.2, Math.min(1.5, trans.duration, activeClip.duration * 0.8));
      const local = timelineTime - activeClip.startTime;
      if (local >= 0 && local < dur) {
        const progress = Math.max(0, Math.min(1, local / dur));
        const outgoingClip = findPreviousAdjacentClip(tracks, activeClip);
        return { type: trans.type, progress, outgoingClip };
      }
    }
  }

  // 2. Outgoing fade-to-black at the end of activeClip when the next clip uses 'fade'
  const nextClip = findNextClip(tracks, activeClip);
  if (nextClip?.transitionIn?.type === 'fade') {
    const clipEnd = activeClip.startTime + activeClip.duration;
    const half = Math.max(0.1, Math.min(0.75, nextClip.transitionIn.duration / 2, activeClip.duration * 0.45));
    const remaining = clipEnd - timelineTime;
    if (remaining > 0 && remaining <= half) {
      const opacity = Math.max(0, Math.min(1, remaining / half));
      return { type: 'fade', progress: opacity, incomingOpacity: opacity, outgoingClip: null };
    }
  }

  return null;
}
