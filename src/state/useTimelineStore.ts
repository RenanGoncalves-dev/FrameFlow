import { createContext, createElement, useCallback, useContext, useEffect, useReducer, useRef, type ReactNode } from 'react';
import type { Clip, Project, Track, TrackType } from '../types/timeline';

export interface TimelineState {
  project: Project;
  currentTime: number;
  selectedClipId: string | null;
  isPlaying: boolean;
}

type TimelineAction =
  | { type: 'ADD_TRACK'; trackType: TrackType; id: string }
  | { type: 'REMOVE_TRACK'; trackId: string }
  | { type: 'TOGGLE_TRACK_MUTE'; trackId: string }
  | { type: 'TOGGLE_TRACK_LOCK'; trackId: string }
  | { type: 'ADD_CLIP'; trackId: string; clip: Clip }
  | { type: 'REMOVE_CLIP'; clipId: string }
  | { type: 'SPLIT_CLIP'; clipId: string; splitTime: number; newClipId: string }
  | { type: 'SET_CLIP_SPEED'; clipId: string; speed: number }
  | { type: 'UPDATE_CLIP'; clipId: string; patch: Partial<Clip> }
  | { type: 'SET_CURRENT_TIME'; time: number }
  | { type: 'SELECT_CLIP'; clipId: string | null }
  | { type: 'SET_PLAYING'; isPlaying: boolean };

const DEFAULT_PROJECT: Project = {
  id: 'project-1',
  duration: 0,
  fps: 30,
  resolution: { width: 1080, height: 1920 },
  tracks: [
    { id: 'track-video-1', type: 'video', clips: [], muted: false, locked: false },
    { id: 'track-audio-1', type: 'audio', clips: [], muted: false, locked: false },
    { id: 'track-subtitle-1', type: 'subtitle', clips: [], muted: false, locked: false },
  ],
};

function computeDuration(tracks: Track[]): number {
  let maxEnd = 0;
  for (const track of tracks) {
    for (const clip of track.clips) maxEnd = Math.max(maxEnd, clip.startTime + clip.duration);
  }
  return maxEnd;
}

function revokeUnusedBlobUrls(prevTracks: Track[], nextTracks: Track[]): void {
  const active = new Set(nextTracks.flatMap((t) => t.clips.map((c) => c.sourceUrl)));
  for (const clip of prevTracks.flatMap((t) => t.clips)) {
    if (clip.sourceUrl.startsWith('blob:') && !active.has(clip.sourceUrl)) {
      URL.revokeObjectURL(clip.sourceUrl);
    }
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
    ...clip,
    id: newClipId,
    startTime: splitTime,
    duration: clip.duration - offset,
    trimStart: clip.trimStart + offset * clip.speed,
    keyframes: clip.keyframes.filter((k) => k.time > offset).map((k) => ({ ...k, time: k.time - offset })),
  };
  const clips = [...track.clips];
  clips.splice(idx, 1, left, right);
  return { ...track, clips };
}

function timelineReducer(state: TimelineState, action: TimelineAction): TimelineState {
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
      nextTracks = project.tracks.map((t) =>
        t.locked
          ? t
          : {
              ...t,
              clips: t.clips.map((c) =>
                c.id === action.clipId && c.speed !== speed ? { ...c, speed, duration: (c.duration * c.speed) / speed } : c,
              ),
            },
      );
      break;
    }
    case 'UPDATE_CLIP':
      nextTracks = project.tracks.map((t) =>
        t.locked
          ? t
          : { ...t, clips: t.clips.map((c) => (c.id === action.clipId ? { ...c, ...action.patch } : c)) },
      );
      break;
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

export interface TimelineStoreValue extends TimelineState {
  addTrack: (trackType: TrackType) => void;
  removeTrack: (trackId: string) => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackLock: (trackId: string) => void;
  addClip: (trackId: string, clip: Omit<Clip, 'id'> & { id?: string }) => void;
  removeClip: (clipId: string) => void;
  splitClipAtCurrentTime: (clipId: string) => void;
  setClipSpeed: (clipId: string, speed: number) => void;
  updateClip: (clipId: string, patch: Partial<Clip>) => void;
  setCurrentTime: (time: number) => void;
  selectClip: (clipId: string | null) => void;
  setPlaying: (isPlaying: boolean) => void;
}

const TimelineContext = createContext<TimelineStoreValue | null>(null);

export function TimelineProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(timelineReducer, {
    project: DEFAULT_PROJECT,
    currentTime: 0,
    selectedClipId: null,
    isPlaying: false,
  });

  const tracksRef = useRef(state.project.tracks);
  tracksRef.current = state.project.tracks;
  useEffect(() => () => revokeUnusedBlobUrls(tracksRef.current, []), []);

  const value: TimelineStoreValue = {
    ...state,
    addTrack: useCallback((trackType: TrackType) => dispatch({ type: 'ADD_TRACK', trackType, id: crypto.randomUUID() }), []),
    removeTrack: useCallback((trackId: string) => dispatch({ type: 'REMOVE_TRACK', trackId }), []),
    toggleTrackMute: useCallback((trackId: string) => dispatch({ type: 'TOGGLE_TRACK_MUTE', trackId }), []),
    toggleTrackLock: useCallback((trackId: string) => dispatch({ type: 'TOGGLE_TRACK_LOCK', trackId }), []),
    addClip: useCallback((trackId: string, clip: Omit<Clip, 'id'> & { id?: string }) => dispatch({ type: 'ADD_CLIP', trackId, clip: { ...clip, id: clip.id ?? crypto.randomUUID() } }), []),
    removeClip: useCallback((clipId: string) => dispatch({ type: 'REMOVE_CLIP', clipId }), []),
    splitClipAtCurrentTime: useCallback((clipId: string) => dispatch({ type: 'SPLIT_CLIP', clipId, splitTime: state.currentTime, newClipId: crypto.randomUUID() }), [state.currentTime]),
    setClipSpeed: useCallback((clipId: string, speed: number) => dispatch({ type: 'SET_CLIP_SPEED', clipId, speed }), []),
    updateClip: useCallback((clipId: string, patch: Partial<Clip>) => dispatch({ type: 'UPDATE_CLIP', clipId, patch }), []),
    setCurrentTime: useCallback((time: number) => dispatch({ type: 'SET_CURRENT_TIME', time }), []),
    selectClip: useCallback((clipId: string | null) => dispatch({ type: 'SELECT_CLIP', clipId }), []),
    setPlaying: useCallback((isPlaying: boolean) => dispatch({ type: 'SET_PLAYING', isPlaying }), []),
  };

  return createElement(TimelineContext.Provider, { value }, children);
}

export function useTimelineStore(): TimelineStoreValue {
  const ctx = useContext(TimelineContext);
  if (!ctx) throw new Error('useTimelineStore must be used within a TimelineProvider');
  return ctx;
}
