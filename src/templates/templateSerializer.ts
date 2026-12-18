import { sanitizeSubtitleText } from '../engine/subtitleRenderer';
import type {
  ChromaKeyConfig,
  ColorAdjust,
  Keyframe,
  Project,
  Resolution,
  Subtitle,
} from '../types/timeline';

export interface TemplateSlot {
  trackType: 'video' | 'audio';
  startTime: number;
  duration: number;
  speed: number;
  keyframes: Keyframe[];
  chromaKey?: ChromaKeyConfig;
  colorAdjust?: ColorAdjust;
  stabilized?: boolean;
}

export interface TemplateSubtitle {
  startTime: number;
  duration: number;
  subtitle: Subtitle;
}

export interface EditTemplate {
  version: 1;
  name: string;
  fps: number;
  resolution: Resolution;
  slots: TemplateSlot[];
  subtitles: TemplateSubtitle[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function validateKeyframes(raw: unknown): Keyframe[] {
  if (!Array.isArray(raw)) return [];
  const validProps = new Set(['x', 'y', 'scale', 'rotation', 'opacity']);
  const out: Keyframe[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (isFiniteNum(item.time) && typeof item.property === 'string' && validProps.has(item.property) && isFiniteNum(item.value)) {
      out.push({ time: Math.max(0, item.time), property: item.property as Keyframe['property'], value: item.value });
    }
  }
  return out;
}

export function exportTimelineAsTemplate(project: Project, templateName: string): void {
  const safeName = templateName.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'frameflow-template';
  const slots: TemplateSlot[] = [];
  const subtitles: TemplateSubtitle[] = [];

  for (const track of project.tracks) {
    if (track.type === 'subtitle') {
      for (const clip of track.clips) {
        const text = sanitizeSubtitleText(clip.subtitle?.text ?? clip.subtitleText ?? '');
        subtitles.push({
          startTime: clip.startTime,
          duration: clip.duration,
          subtitle: { ...clip.subtitle, text },
        });
      }
      continue;
    }
    if (track.type !== 'video' && track.type !== 'audio') continue;
    for (const clip of track.clips) {
      slots.push({
        trackType: track.type,
        startTime: clip.startTime,
        duration: clip.duration,
        speed: clip.speed,
        keyframes: clip.keyframes,
        chromaKey: clip.chromaKey,
        colorAdjust: clip.colorAdjust,
        stabilized: clip.stabilized,
      });
    }
  }

  const template: EditTemplate = {
    version: 1,
    name: safeName,
    fps: project.fps,
    resolution: project.resolution,
    slots,
    subtitles,
  };

  const blob = new Blob([JSON.stringify(template, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.frameflow.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function parseTemplateFile(file: File): Promise<EditTemplate> {
  if (file.size > 512 * 1024) throw new Error('Arquivo de template excede 512 KB.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('JSON inválido ou corrompido.');
  }

  if (!isRecord(parsed) || parsed.version !== 1 || typeof parsed.name !== 'string') {
    throw new Error('Schema de template inválido.');
  }
  if (!isFiniteNum(parsed.fps) || parsed.fps <= 0 || !isRecord(parsed.resolution) || !isFiniteNum(parsed.resolution.width) || !isFiniteNum(parsed.resolution.height)) {
    throw new Error('Metadados de vídeo inválidos no template.');
  }
  if (!Array.isArray(parsed.slots) || !Array.isArray(parsed.subtitles)) {
    throw new Error('Listas de slots ou legendas ausentes.');
  }

  const slots: TemplateSlot[] = [];
  for (const s of parsed.slots) {
    if (!isRecord(s)) throw new Error('Slot inválido no template.');
    if ((s.trackType !== 'video' && s.trackType !== 'audio') || !isFiniteNum(s.startTime) || s.startTime < 0 || !isFiniteNum(s.duration) || s.duration <= 0) {
      throw new Error('Dados de tempo inválidos em slot.');
    }
    const speed = isFiniteNum(s.speed) ? Math.max(0.25, Math.min(4, s.speed)) : 1;
    slots.push({
      trackType: s.trackType,
      startTime: s.startTime,
      duration: s.duration,
      speed,
      keyframes: validateKeyframes(s.keyframes),
      chromaKey: isRecord(s.chromaKey) ? (s.chromaKey as unknown as ChromaKeyConfig) : undefined,
      colorAdjust: isRecord(s.colorAdjust) ? (s.colorAdjust as unknown as ColorAdjust) : undefined,
      stabilized: typeof s.stabilized === 'boolean' ? s.stabilized : undefined,
    });
  }

  const subtitles: TemplateSubtitle[] = [];
  for (const sub of parsed.subtitles) {
    if (!isRecord(sub) || !isFiniteNum(sub.startTime) || sub.startTime < 0 || !isFiniteNum(sub.duration) || sub.duration <= 0 || !isRecord(sub.subtitle) || typeof sub.subtitle.text !== 'string') {
      throw new Error('Legenda inválida no template.');
    }
    subtitles.push({
      startTime: sub.startTime,
      duration: sub.duration,
      subtitle: {
        ...(sub.subtitle as unknown as Subtitle),
        text: sanitizeSubtitleText(sub.subtitle.text),
      },
    });
  }

  return {
    version: 1,
    name: parsed.name.slice(0, 64),
    fps: parsed.fps,
    resolution: { width: parsed.resolution.width, height: parsed.resolution.height },
    slots,
    subtitles,
  };
}
