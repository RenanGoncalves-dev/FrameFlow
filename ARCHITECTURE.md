# Architecture: Mobile Video Editor MVP

## 1. Directory Structure
src/
├── types/
│   └── timeline.ts        # Core JSON schema (Tracks, Clips, Keyframes, Filters, Subtitles)
├── state/
│   └── useTimelineStore.ts # State management for timeline operations (cut, speed, tracks)
├── engine/
│   ├── previewRenderer.ts # HTML5 Canvas / WebGL shader preview (Chroma Key, color grading)
│   ├── audioRecorder.ts   # Web Audio API voice-over recording & basic noise gate
│   └── exportWorker.ts    # Web Worker for local rendering/exporting
├── components/
│   ├── PlayerPreview.tsx  # Responsive mobile video canvas & playback controls
│   ├── Timeline.tsx       # Multi-track touch timeline container
│   ├── TrackRow.tsx       # Individual video/audio/subtitle track
│   └── Toolbar.tsx        # Bottom mobile tool dock (Cut, Speed, Keyframe, Chroma, Audio, Text)
└── App.tsx                # Main mobile-first layout shell

## 2. Core Data Model (JSON)
- **Project:** `{ id, duration, fps, resolution, tracks[] }`
- **Track:** `{ id, type: 'video' | 'audio' | 'subtitle', clips[], muted, locked }`
- **Clip:** `{ id, sourceUrl, startTime, duration, trimStart, speed, keyframes[], chromaKey?, colorAdjust?, subtitleText? }`
- **Keyframe:** `{ time, property: 'x' | 'y' | 'scale' | 'rotation' | 'opacity', value }`

## 3. Build Order (One Session per Step)
1. Scaffold Vite + React + TypeScript + Tailwind CSS.
2. Define `src/types/timeline.ts` and `src/state/useTimelineStore.ts`.
3. Build `PlayerPreview.tsx` + `Timeline.tsx` (import video, play/pause, basic cut & speed).
4. Add multi-track audio + voice-over recorder (`audioRecorder.ts`).
5. Add WebGL Chroma Key, color presets, and keyframe interpolation.
6. Add subtitles editor and local export (`exportWorker.ts`).
