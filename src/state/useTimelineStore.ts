import { createContext, createElement, useCallback, useContext, useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import type { AspectRatio, Clip, ClipTransition, TrackType } from '../types/timeline';
import { clearSavedProject, loadSavedProject, saveProjectToIdb } from './projectStorage';
import { DEFAULT_PROJECT, revokeUnusedBlobUrls, timelineReducer, type TimelineState } from './timelineReducer';

export type { TimelineState };

export type LiveTimeListener = (time: number) => void;

export interface TimelineStoreValue extends TimelineState {
  addTrack: (trackType: TrackType) => void;
  removeTrack: (trackId: string) => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackLock: (trackId: string) => void;
  addClip: (trackId: string, clip: Omit<Clip, 'id'> & { id?: string }) => void;
  removeClip: (clipId: string) => void;
  splitClipAtCurrentTime: (clipId: string) => void;
  setClipSpeed: (clipId: string, speed: number) => void;
  setClipTransition: (clipId: string, transition: ClipTransition) => void;
  detachAudio: (clipId: string) => void;
  updateClip: (clipId: string, patch: Partial<Clip>) => void;
  setAspectRatio: (aspectRatio: AspectRatio) => void;
  resetProject: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  hasRestoredDraft: boolean;
  dismissDraftBanner: () => void;
  setCurrentTime: (time: number) => void;
  publishLiveTime: (time: number) => void;
  subscribeLiveTime: (listener: LiveTimeListener) => () => void;
  getLiveTime: () => number;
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
    past: [],
    future: [],
  });
  const tracksRef = useRef(state.project.tracks);
  const hydratedRef = useRef(false);
  const liveTimeRef = useRef(state.currentTime);
  const liveListenersRef = useRef(new Set<LiveTimeListener>());
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  tracksRef.current = state.project.tracks;

  useEffect(() => {
    liveTimeRef.current = state.currentTime;
    for (const listener of liveListenersRef.current) {
      listener(state.currentTime);
    }
  }, [state.currentTime]);

  useEffect(() => {
    let active = true;
    void loadSavedProject().then((saved) => {
      if (active && saved) {
        dispatch({ type: 'RESTORE_PROJECT', project: saved });
        const clipCount = saved.tracks.reduce((sum, t) => sum + t.clips.length, 0);
        if (clipCount > 0) setHasRestoredDraft(true);
      }
    }).finally(() => { hydratedRef.current = true; });
    return () => { active = false; revokeUnusedBlobUrls(tracksRef.current, []); };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const timer = setTimeout(() => {
      void saveProjectToIdb(state.project);
      try {
        localStorage.setItem('frameflow_draft_ts', String(Date.now()));
      } catch {
        // Ignore storage quota
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [state.project]);

  const publishLiveTime = useCallback((time: number) => {
    liveTimeRef.current = time;
    for (const listener of liveListenersRef.current) {
      listener(time);
    }
  }, []);

  const subscribeLiveTime = useCallback((listener: LiveTimeListener) => {
    liveListenersRef.current.add(listener);
    return () => {
      liveListenersRef.current.delete(listener);
    };
  }, []);

  const getLiveTime = useCallback(() => liveTimeRef.current, []);

  const value: TimelineStoreValue = {
    ...state,
    addTrack: useCallback((trackType: TrackType) => dispatch({ type: 'ADD_TRACK', trackType, id: crypto.randomUUID() }), []),
    removeTrack: useCallback((trackId: string) => dispatch({ type: 'REMOVE_TRACK', trackId }), []),
    toggleTrackMute: useCallback((trackId: string) => dispatch({ type: 'TOGGLE_TRACK_MUTE', trackId }), []),
    toggleTrackLock: useCallback((trackId: string) => dispatch({ type: 'TOGGLE_TRACK_LOCK', trackId }), []),
    addClip: useCallback((trackId: string, clip: Omit<Clip, 'id'> & { id?: string }) => dispatch({ type: 'ADD_CLIP', trackId, clip: { ...clip, id: clip.id ?? crypto.randomUUID() } }), []),
    removeClip: useCallback((clipId: string) => dispatch({ type: 'REMOVE_CLIP', clipId }), []),
    splitClipAtCurrentTime: useCallback((clipId: string) => dispatch({ type: 'SPLIT_CLIP', clipId, splitTime: liveTimeRef.current, newClipId: crypto.randomUUID() }), []),
    setClipSpeed: useCallback((clipId: string, speed: number) => dispatch({ type: 'SET_CLIP_SPEED', clipId, speed }), []),
    setClipTransition: useCallback((clipId: string, transition: ClipTransition) => dispatch({ type: 'SET_CLIP_TRANSITION', clipId, transition }), []),
    detachAudio: useCallback((clipId: string) => dispatch({ type: 'DETACH_AUDIO', clipId, newClipId: crypto.randomUUID() }), []),
    updateClip: useCallback((clipId: string, patch: Partial<Clip>) => dispatch({ type: 'UPDATE_CLIP', clipId, patch }), []),
    setAspectRatio: useCallback((aspectRatio: AspectRatio) => dispatch({ type: 'SET_ASPECT_RATIO', aspectRatio }), []),
    resetProject: useCallback(() => {
      setHasRestoredDraft(false);
      void clearSavedProject();
      dispatch({ type: 'RESET_PROJECT' });
    }, []),
    undo: useCallback(() => dispatch({ type: 'UNDO' }), []),
    redo: useCallback(() => dispatch({ type: 'REDO' }), []),
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    hasRestoredDraft,
    dismissDraftBanner: useCallback(() => setHasRestoredDraft(false), []),
    setCurrentTime: useCallback((time: number) => {
      liveTimeRef.current = time;
      dispatch({ type: 'SET_CURRENT_TIME', time });
    }, []),
    publishLiveTime,
    subscribeLiveTime,
    getLiveTime,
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
