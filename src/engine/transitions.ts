import type { Clip, Track, TransitionType } from '../types/timeline';

export interface ActiveTransition {
  type: TransitionType;
  progress: number; // 0 (start of incoming clip) -> 1 (transition complete)
  outgoingClip: Clip | null;
}

export function findPreviousAdjacentClip(tracks: Track[], incomingClip: Clip): Clip | null {
  for (const track of tracks) {
    if (track.type !== 'video' || track.muted) continue;
    const idx = track.clips.findIndex((c) => c.id === incomingClip.id);
    if (idx > 0) {
      return track.clips[idx - 1];
    }
    const sorted = [...track.clips].sort((a, b) => a.startTime - b.startTime);
    const sIdx = sorted.findIndex((c) => c.id === incomingClip.id);
    if (sIdx > 0) {
      return sorted[sIdx - 1];
    }
  }
  return null;
}

export function evaluateTransition(
  tracks: Track[],
  incomingClip: Clip,
  timelineTime: number,
): ActiveTransition | null {
  const trans = incomingClip.transitionIn;
  if (!trans || trans.type === 'none') return null;

  const dur = Math.max(0.2, Math.min(1.5, trans.duration, incomingClip.duration * 0.8));
  const local = timelineTime - incomingClip.startTime;
  if (local < 0 || local >= dur) return null;

  const progress = Math.max(0, Math.min(1, local / dur));
  const outgoingClip =
    trans.type === 'fade' ? null : findPreviousAdjacentClip(tracks, incomingClip);

  return { type: trans.type, progress, outgoingClip };
}
