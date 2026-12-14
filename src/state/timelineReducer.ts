import type { AspectRatio, Clip, Project, Resolution, Track, TrackType } from '../types/timeline';

export interface TimelineState {
  project: Project;
  currentTime: number;
  selectedClipId: string | null;
  isPlaying: boolean;
}

export type TimelineAction =
  | { type: 'ADD_TRACK'; trackType: TrackType; id: string }
  | { type: 'REMOVE_TRACK'; trackId: string }
  | { type: 'TOGGLE_TRACK_MUTE'; trackId: string }
  | { type: 'TOGGLE_TRACK_LOCK'; trackId: string }
  | { type: 'ADD_CLIP'; trackId: string; clip: Clip }
  | { type: 'REMOVE_CLIP'; clipId: string }
  | { type: 'SPLIT_CLIP'; clipId: string; splitTime: number; newClipId: string }
  | { type: 'SET_CLIP_SPEED'; clipId: string; speed: number }
  | { type: 'UPDATE_CLIP'; clipId: string; patch: Partial<Clip> }
  | { type: 'SET_ASPECT_RATIO'; aspectRatio: AspectRatio }
  | { type: 'RESTORE_PROJECT'; project: Project }
  | { type: 'RESET_PROJECT' }
  | { type: 'SET_CURRENT_TIME'; time: number }
  | { type: 'SELECT_CLIP'; clipId: string | null }
  | { type: 'SET_PLAYING'; isPlaying: boolean };

const ASPECT_RESOLUTIONS: Record<AspectRatio, Resolution> = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
};

export const DEFAULT_PROJECT: Project = {
  id: 'project-1',
  duration: 0,
  fps: 30,
  aspectRatio: '9:16',
  resolution: ASPECT_RESOLUTIONS['9:16'],
  tracks: [
    { id: 'track-video-1', type: 'video', clips: [], muted: false, locked: false },
    { id: 'track-audio-1', type: 'audio', clips: [], muted: false, locked: false },
    { id: 'track-subtitle-1', type: 'subtitle', clips: [], muted: false, locked: false },
  ],
};

function computeDuration(tracks: Track[]): number {
  let maxEnd = 0;
  for (const track of tracks) for (const clip of track.clips) maxEnd = Math.max(maxEnd, clip.startTime + clip.duration);
  return maxEnd;
}

export function revokeUnusedBlobUrls(prevTracks: Track[], nextTracks: Track[]): void {
  const active = new Set(nextTracks.flatMap((t) => t.clips.map((c) => c.sourceUrl)));
  for (const clip of prevTracks.flatMap((t) => t.clips)) {
    if (clip.sourceUrl.startsWith('blob:') && !active.has(clip.sourceUrl)) URL.revokeObjectURL(clip.sourceUrl);
  }
}

function splitClipInTrack(track: Track, clipId: string, splitTime: number, newClipId: string): Track {
  if (track.locked) return track;
  const idx = track.clips.findIndex((c) => c.id === clipId);
  if (idx === -1) return track;
  const clip = track.clips[idx];
  const offset = splitTime - clip.startTime;
  if (offset <= 0.05 || offset >= clip.duration - 0.05) return track;
  const left: Clip = { ...clip, duration: offset, keyframes: clip.keyframes.filter((k) => k.time <= offset) };
  const right: Clip = {
    ...clip, id: newClipId, startTime: splitTime, duration: clip.duration - offset,
    trimStart: clip.trimStart + offset * clip.speed,
    keyframes: clip.keyframes.filter((k) => k.time > offset).map((k) => ({ ...k, time: k.time - offset })),
  };
  const clips = [...track.clips];
  clips.splice(idx, 1, left, right);
  return { ...track, clips };
}

export function timelineReducer(state: TimelineState, action: TimelineAction): TimelineState {
  const { project } = state;
  let nextTracks = project.tracks;

  switch (action.type) {
    case 'ADD_TRACK':
      nextTracks = [...project.tracks, { id: action.id, type: action.trackType, clips: [], muted: false, locked: false }];
      break;
    case 'REMOVE_TRACK':
      nextTracks = project.tracks.filter((t) => t.id !== action.trackId);
      revokeUnusedBlobUrls(project.tracks, nextTracks);
      break;
    case 'TOGGLE_TRACK_MUTE':
      nextTracks = project.tracks.map((t) => (t.id === action.trackId ? { ...t, muted: !t.muted } : t));
      break;
    case 'TOGGLE_TRACK_LOCK':
      nextTracks = project.tracks.map((t) => (t.id === action.trackId ? { ...t, locked: !t.locked } : t));
      break;
    case 'ADD_CLIP':
      nextTracks = project.tracks.map((t) => (t.id === action.trackId && !t.locked ? { ...t, clips: [...t.clips, action.clip] } : t));
      break;
    case 'REMOVE_CLIP':
      nextTracks = project.tracks.map((t) => (t.locked ? t : { ...t, clips: t.clips.filter((c) => c.id !== action.clipId) }));
      revokeUnusedBlobUrls(project.tracks, nextTracks);
      break;
    case 'SPLIT_CLIP':
      nextTracks = project.tracks.map((t) => splitClipInTrack(t, action.clipId, action.splitTime, action.newClipId));
      break;
    case 'SET_CLIP_SPEED': {
      const speed = Math.max(0.25, Math.min(4, action.speed));
      nextTracks = project.tracks.map((t) => (t.locked ? t : {
        ...t, clips: t.clips.map((c) => (c.id === action.clipId && c.speed !== speed ? { ...c, speed, duration: (c.duration * c.speed) / speed } : c)),
      }));
      break;
    }
    case 'UPDATE_CLIP':
      nextTracks = project.tracks.map((t) => (t.locked ? t : { ...t, clips: t.clips.map((c) => (c.id === action.clipId ? { ...c, ...action.patch } : c)) }));
      break;
    case 'SET_ASPECT_RATIO':
      return { ...state, project: { ...project, aspectRatio: action.aspectRatio, resolution: ASPECT_RESOLUTIONS[action.aspectRatio] } };
    case 'RESTORE_PROJECT':
      revokeUnusedBlobUrls(project.tracks, action.project.tracks);
      return { project: action.project, currentTime: 0, selectedClipId: null, isPlaying: false };
    case 'RESET_PROJECT':
      revokeUnusedBlobUrls(project.tracks, []);
      return { project: DEFAULT_PROJECT, currentTime: 0, selectedClipId: null, isPlaying: false };
    case 'SET_CURRENT_TIME':
      return { ...state, currentTime: Math.max(0, Math.min(action.time, project.duration)) };
    case 'SELECT_CLIP':
      return { ...state, selectedClipId: action.clipId };
    case 'SET_PLAYING':
      return { ...state, isPlaying: action.isPlaying };
  }

  return {
    ...state,
    selectedClipId: action.type === 'REMOVE_CLIP' && state.selectedClipId === action.clipId ? null : state.selectedClipId,
    project: { ...project, tracks: nextTracks, duration: computeDuration(nextTracks) },
  };
}
