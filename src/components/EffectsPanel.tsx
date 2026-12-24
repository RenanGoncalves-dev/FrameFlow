import { useEffect } from 'react';
import { COLOR_PRESETS } from '../engine/previewRenderer';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip, KeyframeProperty } from '../types/timeline';
import { CloseIcon } from './Icons';

interface EffectsPanelProps {
  clip: Clip;
  onClose: () => void;
}

const DEFAULT_CK = { enabled: false, color: '#00ff00', similarity: 0.28, smoothness: 0.12, spill: 0.1 };

export function EffectsPanel({ clip, onClose }: EffectsPanelProps) {
  const { currentTime, updateClip } = useTimelineStore();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const ck = clip.chromaKey ?? DEFAULT_CK;
  const color = clip.colorAdjust ?? COLOR_PRESETS.Original;
  const localTime = Math.max(0, Math.min(clip.duration, currentTime - clip.startTime));

  const updateChroma = (patch: Partial<typeof ck>) => {
    updateClip(clip.id, { chromaKey: { ...ck, ...patch } });
  };

  const updateColor = (patch: Partial<typeof color>) => {
    updateClip(clip.id, { colorAdjust: { ...color, ...patch, preset: undefined } });
  };

  const addKeyframeAtPlayhead = (property: KeyframeProperty, value: number) => {
    const filtered = clip.keyframes.filter(
      (k) => !(k.property === property && Math.abs(k.time - localTime) < 0.05),
    );
    updateClip(clip.id, { keyframes: [...filtered, { time: localTime, property, value }] });
  };

  const crop = clip.crop ?? { scale: 1, x: 0, y: 0 };
  const updateCrop = (patch: Partial<typeof crop>) => {
    updateClip(clip.id, { crop: { ...crop, ...patch } });
  };

  const applyZoomKeyframePreset = (startScale: number, endScale: number, endX = 0, endY = 0) => {
    updateClip(clip.id, {
      keyframes: [
        { time: 0, property: 'scale', value: startScale },
        { time: clip.duration, property: 'scale', value: endScale },
        { time: 0, property: 'x', value: 0 },
        { time: clip.duration, property: 'x', value: endX },
        { time: 0, property: 'y', value: 0 },
        { time: clip.duration, property: 'y', value: endY },
      ],
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end bg-black/70 md:static md:inset-auto md:z-auto md:block md:bg-transparent"
    >
      <div
        role="dialog"
        aria-label="Filtros e ajustes de imagem"
        className="w-full max-h-[75dvh] overflow-y-auto border-t border-white/[0.09] bg-[#121311] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:max-h-[38dvh] md:pb-3"
      >
        <div className="mb-2.5 flex items-center justify-between">
          <span className="font-bold uppercase tracking-wider">Filtros e Ajustes</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar filtros"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]"
          >
            <CloseIcon width={14} height={14} />
          </button>
        </div>

        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {Object.entries(COLOR_PRESETS).map(([name, preset]) => (
            <button
              key={name}
              type="button"
              onClick={() => updateClip(clip.id, { colorAdjust: { ...preset } })}
              className={`min-h-[36px] rounded-[2px] border px-2.5 text-[11px] ${
                color.preset === name
                  ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                  : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
              }`}
            >
              {name}
            </button>
          ))}
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
            Brilho
            <input
              type="range"
              min={-0.5}
              max={0.5}
              step={0.02}
              value={color.brightness}
              onChange={(e) => updateColor({ brightness: Number(e.target.value) })}
              className="accent-[#FFB800]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
            Contraste
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.05}
              value={color.contrast}
              onChange={(e) => updateColor({ contrast: Number(e.target.value) })}
              className="accent-[#FFB800]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
            Saturação
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={color.saturation}
              onChange={(e) => updateColor({ saturation: Number(e.target.value) })}
              className="accent-[#FFB800]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
            Temperatura
            <input
              type="range"
              min={-0.5}
              max={0.5}
              step={0.02}
              value={color.temperature}
              onChange={(e) => updateColor({ temperature: Number(e.target.value) })}
              className="accent-[#FFB800]"
            />
          </label>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2 border-t border-white/[0.09] pt-2.5">
          <button
            type="button"
            onClick={() => updateChroma({ enabled: !ck.enabled })}
            aria-pressed={ck.enabled}
            className={`min-h-[38px] rounded-[2px] border px-3 text-[11px] font-medium ${
              ck.enabled
                ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
            }`}
          >
            Chroma {ck.enabled ? 'ON' : 'OFF'}
          </button>
          <input
            type="color"
            value={ck.color}
            onChange={(e) => updateChroma({ color: e.target.value })}
            aria-label="Cor do Chroma Key"
            className="h-9 w-9 rounded-[2px] bg-transparent"
          />
          <label className="flex flex-1 flex-col text-[11px] text-[#9A9E96]">
            Tolerância
            <input
              type="range"
              min={0.05}
              max={0.7}
              step={0.01}
              value={ck.similarity}
              onChange={(e) => updateChroma({ similarity: Number(e.target.value) })}
              className="accent-[#FFB800]"
            />
          </label>
          <label className="flex flex-1 flex-col text-[11px] text-[#9A9E96]">
            Suavização
            <input
              type="range"
              min={0.01}
              max={0.4}
              step={0.01}
              value={ck.smoothness}
              onChange={(e) => updateChroma({ smoothness: Number(e.target.value) })}
              className="accent-[#FFB800]"
            />
          </label>
        </div>

        <div className="mb-3 flex flex-col gap-2 border-t border-white/[0.09] pt-2.5">
          <div className="flex items-center justify-between">
            <span className="font-bold uppercase tracking-wider text-[10px] text-[#F2F3F0]">
              Enquadramento
            </span>
            <button
              type="button"
              onClick={() => updateClip(clip.id, { crop: { scale: 1, x: 0, y: 0 } })}
              className="rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-2 py-0.5 text-[10px] text-[#9A9E96] hover:text-[#F2F3F0]"
            >
              Resetar
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
              <span className="tabular-nums">Zoom ({crop.scale.toFixed(1)}x)</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={crop.scale}
                onChange={(e) => updateCrop({ scale: Number(e.target.value) })}
                className="accent-[#FFB800]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
              Pan X
              <input
                type="range"
                min={-0.5}
                max={0.5}
                step={0.02}
                value={crop.x}
                onChange={(e) => updateCrop({ x: Number(e.target.value) })}
                className="accent-[#FFB800]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
              Pan Y
              <input
                type="range"
                min={-0.5}
                max={0.5}
                step={0.02}
                value={crop.y}
                onChange={(e) => updateCrop({ y: Number(e.target.value) })}
                className="accent-[#FFB800]"
              />
            </label>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.09] pt-2.5">
          <span className="w-full font-bold uppercase tracking-wider text-[10px] text-[#F2F3F0]">
            Keyframes
          </span>
          <button
            type="button"
            onClick={() => applyZoomKeyframePreset(1, 1.25)}
            className="min-h-[34px] rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-2.5 text-[10px] text-[#F2F3F0] hover:bg-[#242722]"
          >
            Zoom In (1x → 1.25x)
          </button>
          <button
            type="button"
            onClick={() => applyZoomKeyframePreset(1.25, 1)}
            className="min-h-[34px] rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-2.5 text-[10px] text-[#F2F3F0] hover:bg-[#242722]"
          >
            Zoom Out (1.25x → 1x)
          </button>
          <button
            type="button"
            onClick={() => updateClip(clip.id, { keyframes: [] })}
            className="min-h-[34px] rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-2.5 text-[10px] tabular-nums text-[#9A9E96] hover:text-[#F2F3F0]"
          >
            Limpar ({clip.keyframes.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.09] pt-2.5">
          <button
            type="button"
            onClick={() => updateClip(clip.id, { stabilized: !clip.stabilized })}
            aria-pressed={Boolean(clip.stabilized)}
            className={`min-h-[38px] rounded-[2px] border px-3 text-[11px] font-medium ${
              clip.stabilized
                ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
            }`}
          >
            Estabilizar {clip.stabilized ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={() => addKeyframeAtPlayhead('scale', 1.2)}
            className="min-h-[38px] rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-3 text-[11px] tabular-nums text-[#F2F3F0] hover:bg-[#242722]"
          >
            +KF Zoom ({localTime.toFixed(1)}s)
          </button>
          <button
            type="button"
            onClick={() => addKeyframeAtPlayhead('opacity', 0.5)}
            className="min-h-[38px] rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-3 text-[11px] text-[#F2F3F0] hover:bg-[#242722]"
          >
            +KF Opacidade
          </button>
        </div>
      </div>
    </div>
  );
}
