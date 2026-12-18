import { useState } from 'react';
import { sanitizeSubtitleText } from '../engine/subtitleRenderer';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip, FreeTextOverlay, TextOverlayStyle } from '../types/timeline';

interface TextOverlayPanelProps {
  selectedClip: Clip | undefined;
  onClose: () => void;
}

const STYLE_PRESETS: Record<TextOverlayStyle, { label: string; patch: Partial<FreeTextOverlay> }> = {
  default: {
    label: 'Padrão',
    patch: { style: 'default', color: '#ffffff', strokeColor: '#000000', backgroundColor: 'transparent' },
  },
  meme: {
    label: 'Meme',
    patch: { style: 'meme', color: '#ffffff', strokeColor: '#000000', backgroundColor: 'transparent', fontSize: 38 },
  },
  box: {
    label: 'Caixa/Tarja',
    patch: { style: 'box', color: '#ffffff', strokeColor: '#000000', backgroundColor: '#ef4444' },
  },
  neon: {
    label: 'Neon',
    patch: { style: 'neon', color: '#38bdf8', strokeColor: '#0ea5e9', backgroundColor: 'transparent' },
  },
};

const DEFAULT_TEXT: FreeTextOverlay = {
  text: 'TEXTO AQUI',
  style: 'meme',
  fontSize: 36,
  color: '#ffffff',
  strokeColor: '#000000',
  backgroundColor: 'transparent',
  x: 0.5,
  y: 0.2,
};

export function TextOverlayPanel({ selectedClip, onClose }: TextOverlayPanelProps) {
  const { project, currentTime, addClip, updateClip, selectClip } = useTimelineStore();
  const [draft, setDraft] = useState('TEXTO MEME');

  const textTrack = project.tracks.find((t) => t.type === 'text' && !t.locked);
  const isTextClip = Boolean(selectedClip?.freeText);
  const active: FreeTextOverlay = selectedClip?.freeText ?? { ...DEFAULT_TEXT, text: draft };

  const handleAddText = () => {
    if (!textTrack) return;
    const clean = sanitizeSubtitleText(draft).trim() || 'TEXTO';
    const id = crypto.randomUUID();
    addClip(textTrack.id, {
      id,
      sourceUrl: '',
      startTime: currentTime,
      duration: 3,
      trimStart: 0,
      speed: 1,
      keyframes: [],
      freeText: { ...DEFAULT_TEXT, text: clean },
    });
    selectClip(id);
  };

  const patchText = (patch: Partial<FreeTextOverlay>) => {
    if (!selectedClip || !isTextClip) return;
    const next: FreeTextOverlay = { ...active, ...patch };
    if (patch.text !== undefined) next.text = sanitizeSubtitleText(patch.text);
    updateClip(selectedClip.id, { freeText: next });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end bg-black/60 md:static md:inset-auto md:z-auto md:block md:bg-transparent"
    >
      <div
        role="dialog"
        aria-label="Texto Livre"
        className="w-full max-h-[75dvh] overflow-y-auto rounded-t-xl border-t border-white/[0.08] bg-[#16161a] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-neutral-100 md:max-h-[40dvh] md:rounded-none md:pb-3"
      >
        <div className="mb-2.5 flex items-center justify-between">
          <span className="font-semibold text-neutral-100">Texto Livre / Meme</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar texto livre"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] text-xs text-neutral-300"
          >
            ✕
          </button>
        </div>

        <div className="mb-2.5 flex gap-2">
          <input
            type="text"
            maxLength={160}
            value={isTextClip ? active.text : draft}
            onChange={(e) => {
              const clean = sanitizeSubtitleText(e.target.value);
              if (isTextClip) patchText({ text: clean });
              else setDraft(clean);
            }}
            placeholder="Digite seu texto..."
            className="min-h-[38px] flex-1 rounded border border-white/[0.08] bg-[#0f0f11] px-2.5 text-neutral-100"
          />
          <button
            type="button"
            disabled={!textTrack}
            onClick={handleAddText}
            className="min-h-[38px] shrink-0 rounded bg-[#3b82f6] px-3 text-[11px] font-semibold text-white disabled:opacity-35"
          >
            + Texto
          </button>
        </div>

        {isTextClip && selectedClip ? (
          <div className="flex flex-col gap-2.5 border-t border-white/[0.08] pt-2.5">
            <div className="grid grid-cols-4 gap-1.5">
              {(Object.keys(STYLE_PRESETS) as TextOverlayStyle[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => patchText(STYLE_PRESETS[key].patch)}
                  className={`min-h-[34px] rounded border text-[11px] font-medium ${
                    active.style === key
                      ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
                      : 'border-white/[0.08] bg-[#1f1f24] text-neutral-300'
                  }`}
                >
                  {STYLE_PRESETS[key].label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[11px] text-neutral-400">
                Tamanho ({active.fontSize}px)
                <input
                  type="range"
                  min={18}
                  max={64}
                  value={active.fontSize}
                  onChange={(e) => patchText({ fontSize: Number(e.target.value) })}
                  className="accent-[#3b82f6]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-neutral-400">
                Duração ({selectedClip.duration.toFixed(1)}s)
                <input
                  type="range"
                  min={0.5}
                  max={15}
                  step={0.5}
                  value={selectedClip.duration}
                  onChange={(e) => updateClip(selectedClip.id, { duration: Number(e.target.value) })}
                  className="accent-[#3b82f6]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                Cor
                <input
                  type="color"
                  value={active.color}
                  onChange={(e) => patchText({ color: e.target.value })}
                  className="h-7 w-8 cursor-pointer rounded bg-transparent"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                Borda/Fundo
                <input
                  type="color"
                  value={active.style === 'box' ? (active.backgroundColor === 'transparent' ? '#ef4444' : active.backgroundColor) : active.strokeColor}
                  onChange={(e) =>
                    active.style === 'box'
                      ? patchText({ backgroundColor: e.target.value })
                      : patchText({ strokeColor: e.target.value })
                  }
                  className="h-7 w-8 cursor-pointer rounded bg-transparent"
                />
              </label>
              <div className="ml-auto flex gap-1">
                {[
                  { label: 'Topo', y: 0.16 },
                  { label: 'Centro', y: 0.5 },
                  { label: 'Base', y: 0.84 },
                ].map((pos) => (
                  <button
                    key={pos.label}
                    type="button"
                    onClick={() => patchText({ x: 0.5, y: pos.y })}
                    className="h-7 rounded border border-white/[0.08] bg-[#1f1f24] px-2 text-[10px] text-neutral-300"
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[10px] text-neutral-500">
              Dica: arraste o texto diretamente no preview para posicionar livremente.
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-neutral-400">
            Toque em <strong>+ Texto</strong> para adicionar ou selecione um bloco de texto na trilha TXT.
          </p>
        )}
      </div>
    </div>
  );
}
