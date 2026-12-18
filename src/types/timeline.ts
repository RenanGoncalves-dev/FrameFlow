export type TrackType = 'video' | 'audio' | 'subtitle' | 'text' | 'overlay';

export type AspectRatio = '9:16' | '16:9' | '1:1';

export type TransitionType = 'none' | 'fade' | 'crossfade' | 'slide-left' | 'slide-right';

export type TextOverlayStyle = 'default' | 'meme' | 'box' | 'neon';

export interface FreeTextOverlay {
  text: string;
  style: TextOverlayStyle;
  fontSize: number;
  color: string;
  strokeColor: string;
  backgroundColor: string;
  x: number;
  y: number;
}

export interface ClipTransition {
  type: TransitionType;
  duration: number;
}

export type KeyframeProperty = 'x' | 'y' | 'scale' | 'rotation' | 'opacity';

export interface Resolution {
  width: number;
  height: number;
}

export interface Keyframe {
  time: number;
  property: KeyframeProperty;
  value: number;
}

export interface ChromaKeyConfig {
  enabled: boolean;
  color: string;
  similarity: number;
  smoothness: number;
  spill: number;
}

export interface ColorAdjust {
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  preset?: string;
}

export interface Subtitle {
  text: string;
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  backgroundOpacity?: number;
  positionY?: number;
}

export interface CropPan {
  scale: number;
  x: number;
  y: number;
}

export interface PipOverlay {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

export interface Clip {
  id: string;
  sourceUrl: string;
  startTime: number;
  duration: number;
  trimStart: number;
  speed: number;
  preservesPitch?: boolean;
  volume?: number;
  muted?: boolean;
  audioDetached?: boolean;
  fadeIn?: number;
  fadeOut?: number;
  crop?: CropPan;
  keyframes: Keyframe[];
  chromaKey?: ChromaKeyConfig;
  colorAdjust?: ColorAdjust;
  stabilized?: boolean;
  transitionIn?: ClipTransition;
  subtitleText?: string;
  subtitle?: Subtitle;
  freeText?: FreeTextOverlay;
  overlay?: PipOverlay;
}

export interface Track {
  id: string;
  type: TrackType;
  clips: Clip[];
  muted: boolean;
  locked: boolean;
}

export interface Project {
  id: string;
  duration: number;
  fps: number;
  aspectRatio: AspectRatio;
  resolution: Resolution;
  tracks: Track[];
}
