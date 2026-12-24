import { useEffect, useState } from 'react';
import { sanitizeSubtitleText } from '../engine/subtitleRenderer';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip, FreeTextOverlay, TextOverlayStyle } from '../types/timeline';
import { CloseIcon } from './Icons';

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
    label: 'Tarja',
    patch: { style: 'box', color: '#ffffff', strokeColor: '#000000', backgroundColor: '#FF3B30' },
  },
  neon: {
    label: 'Destaque',
    patch: { style: 'neon', color: '#FFB800', strokeColor: '#FFB800', backgroundColor: 'transparent' },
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
      className="fixed inset-0 z-50 flex items-end bg-black/70 md:static md:inset-auto md:z-auto md:block md:bg-transparent"
    >
      <div
        role="dialog"
        aria-label="Texto livre"
        className="w-full max-h-[75dvh] overflow-y-auto border-t border-white/[0.09] bg-[#121311] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:max-h-[40dvh] md:pb-3"
      >
        <div className="mb-2.5 flex items-center justify-between">
          <span className="font-bold uppercase tracking-wider">Texto / Meme</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar texto"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]"
          >
            <CloseIcon width={14} height={14} />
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
            placeholder="Digite o texto"
            aria-label="Conteúdo do texto"
            className="min-h-[40px] flex-1 rounded-[2px] border border-white/[0.09] bg-[#0B0C0A] px-2.5 text-[#F2F3F0]"
          />
          <button
            type="button"
            disabled={!textTrack}
            onClick={handleAddText}
            className="min-h-[40px] shrink-0 rounded-[2px] bg-[#FFB800] px-3 text-[11px] font-bold text-[#0B0C0A] disabled:opacity-35"
          >
            Adicionar
          </button>
        </div>

        {isTextClip && selectedClip ? (
          <div className="flex flex-col gap-2.5 border-t border-white/[0.09] pt-2.5">
            <div className="grid grid-cols-4 gap-1.5">
              {(Object.keys(STYLE_PRESETS) as TextOverlayStyle[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => patchText(STYLE_PRESETS[key].patch)}
                  className={`min-h-[36px] rounded-[2px] border text-[11px] ${
                    active.style === key
                      ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                      : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
                  }`}
                >
                  {STYLE_PRESETS[key].label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
                <span className="tabular-nums">Tamanho ({active.fontSize}px)</span>
                <input
                  type="range"
                  min={18}
                  max={64}
                  value={active.fontSize}
                  onChange={(e) => patchText({ fontSize: Number(e.target.value) })}
                  className="accent-[#FFB800]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
                <span className="tabular-nums">Duração ({selectedClip.duration.toFixed(1)}s)</span>
                <input
                  type="range"
                  min={0.5}
                  max={15}
                  step={0.5}
                  value={selectedClip.duration}
                  onChange={(e) => updateClip(selectedClip.id, { duration: Number(e.target.value) })}
                  className="accent-[#FFB800]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-[#9A9E96]">
                Cor
                <input
                  type="color"
                  value={active.color}
                  onChange={(e) => patchText({ color: e.target.value })}
                  className="h-8 w-8 rounded-[2px] bg-transparent"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#9A9E96]">
                {active.style === 'box' ? 'Fundo' : 'Borda'}
                <input
                  type="color"
                  value={
                    active.style === 'box'
                      ? (active.backgroundColor === 'transparent' ? '#FF3B30' : active.backgroundColor)
                      : active.strokeColor
                  }
                  onChange={(e) =>
                    active.style === 'box'
                      ? patchText({ backgroundColor: e.target.value })
                      : patchText({ strokeColor: e.target.value })
                  }
                  className="h-8 w-8 rounded-[2px] bg-transparent"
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
                    className="h-8 rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-2.5 text-[10px] text-[#F2F3F0] hover:bg-[#242722]"
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[10px] text-[#9A9E96]">
              Arraste o texto sobre o preview para reposicionar.
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-[#9A9E96]">
            Clique em Adicionar ou selecione um bloco na faixa TXT.
          </p>
        )}
      </div>
    </div>
  );
}
