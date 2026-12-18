import type { AspectRatio, Clip, ClipTransition, Project, Resolution, Track, TrackType } from '../types/timeline';

export interface TimelineState {
  project: Project;
  currentTime: number;
  selectedClipId: string | null;
  isPlaying: boolean;
  past: Project[];
  future: Project[];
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
  | { type: 'SET_CLIP_TRANSITION'; clipId: string; transition: ClipTransition }
  | { type: 'DETACH_AUDIO'; clipId: string; newClipId: string }
  | { type: 'UPDATE_CLIP'; clipId: string; patch: Partial<Clip> }
  | { type: 'SET_ASPECT_RATIO'; aspectRatio: AspectRatio }
  | { type: 'RESTORE_PROJECT'; project: Project }
  | { type: 'RESET_PROJECT' }
  | { type: 'UNDO' }
  | { type: 'REDO' }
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
    { id: 'track-overlay-1', type: 'overlay', clips: [], muted: false, locked: false },
    { id: 'track-audio-1', type: 'audio', clips: [], muted: false, locked: false },
    { id: 'track-text-1', type: 'text', clips: [], muted: false, locked: false },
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
    case 'SET_CLIP_TRANSITION': {
      const dur = Math.max(0.2, Math.min(1.5, action.transition.duration));
      const nextTrans: ClipTransition | undefined =
        action.transition.type === 'none' ? undefined : { type: action.transition.type, duration: dur };
      nextTracks = project.tracks.map((t) =>
        t.locked
          ? t
          : {
              ...t,
              clips: t.clips.map((c) => (c.id === action.clipId ? { ...c, transitionIn: nextTrans } : c)),
            },
      );
      break;
    }
    case 'DETACH_AUDIO': {
      const sourceTrack = project.tracks.find(
        (t) => t.type === 'video' && !t.locked && t.clips.some((c) => c.id === action.clipId),
      );
      const sourceClip = sourceTrack?.clips.find((c) => c.id === action.clipId);
      const audioTrack = project.tracks.find((t) => t.type === 'audio' && !t.locked);
      if (!sourceClip || !audioTrack || !sourceClip.sourceUrl || sourceClip.audioDetached) {
        return state;
      }
      const detachedAudioClip: Clip = {
        id: action.newClipId,
        sourceUrl: sourceClip.sourceUrl,
        startTime: sourceClip.startTime,
        duration: sourceClip.duration,
        trimStart: sourceClip.trimStart,
        speed: sourceClip.speed,
        volume: sourceClip.volume ?? 1,
        keyframes: [],
      };
      nextTracks = project.tracks.map((t) => {
        if (t.id === sourceTrack?.id) {
          return {
            ...t,
            clips: t.clips.map((c) =>
              c.id === sourceClip.id ? { ...c, muted: true, audioDetached: true } : c,
            ),
          };
        }
        if (t.id === audioTrack.id) {
          return { ...t, clips: [...t.clips, detachedAudioClip] };
        }
        return t;
      });
      break;
    }
    case 'SET_ASPECT_RATIO':
      return {
        ...state,
        past: [...state.past.slice(-29), project],
        future: [],
        project: { ...project, aspectRatio: action.aspectRatio, resolution: ASPECT_RESOLUTIONS[action.aspectRatio] },
      };
    case 'RESTORE_PROJECT': {
      revokeUnusedBlobUrls(project.tracks, action.project.tracks);
      let restoredTracks = [...action.project.tracks];
      if (!restoredTracks.some((t) => t.type === 'text')) {
        restoredTracks.push({ id: 'track-text-1', type: 'text' as const, clips: [], muted: false, locked: false });
      }
      if (!restoredTracks.some((t) => t.type === 'overlay')) {
        restoredTracks = [
          restoredTracks[0],
          { id: 'track-overlay-1', type: 'overlay' as const, clips: [], muted: false, locked: false },
          ...restoredTracks.slice(1),
        ];
      }
      return {
        project: { ...action.project, tracks: restoredTracks },
        currentTime: 0,
        selectedClipId: null,
        isPlaying: false,
        past: [],
        future: [],
      };
    }
    case 'RESET_PROJECT':
      revokeUnusedBlobUrls(project.tracks, []);
      return { project: DEFAULT_PROJECT, currentTime: 0, selectedClipId: null, isPlaying: false, past: [], future: [] };
    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        ...state,
        project: previous,
        currentTime: Math.min(state.currentTime, previous.duration),
        past: state.past.slice(0, -1),
        future: [project, ...state.future.slice(0, 24)],
      };
    }
    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        ...state,
        project: next,
        currentTime: Math.min(state.currentTime, next.duration),
        past: [...state.past.slice(-29), project],
        future: state.future.slice(1),
      };
    }
    case 'SET_CURRENT_TIME':
      return { ...state, currentTime: Math.max(0, Math.min(action.time, project.duration)) };
    case 'SELECT_CLIP':
      return { ...state, selectedClipId: action.clipId };
    case 'SET_PLAYING':
      return { ...state, isPlaying: action.isPlaying };
  }

  return {
    ...state,
    past: [...state.past.slice(-29), project],
    future: [],
    selectedClipId: action.type === 'REMOVE_CLIP' && state.selectedClipId === action.clipId ? null : state.selectedClipId,
    project: { ...project, tracks: nextTracks, duration: computeDuration(nextTracks) },
  };
}
