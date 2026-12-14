import type { Clip } from '../types/timeline';

export function applyMagneticSnap(
  targetTime: number,
  playheadTime: number,
  otherClips: Clip[],
  thresholdSec = 0.2,
  clipDuration = 0,
): number {
  const anchors: number[] = [0, playheadTime];
  for (const clip of otherClips) {
    anchors.push(clip.startTime, clip.startTime + clip.duration);
  }

  let bestStart = targetTime;
  let minDist = thresholdSec;

  for (const anchor of anchors) {
    const startDist = Math.abs(targetTime - anchor);
    if (startDist < minDist) {
      minDist = startDist;
      bestStart = anchor;
    }

    if (clipDuration > 0) {
      const endDist = Math.abs(targetTime + clipDuration - anchor);
      if (endDist < minDist && anchor - clipDuration >= 0) {
        minDist = endDist;
        bestStart = anchor - clipDuration;
      }
    }
  }

  return Math.max(0, Number(bestStart.toFixed(2)));
}
