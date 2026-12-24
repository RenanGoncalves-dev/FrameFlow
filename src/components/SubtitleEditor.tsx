import { useEffect, useState } from 'react';
import { sanitizeSubtitleText } from '../engine/subtitleRenderer';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip, Subtitle } from '../types/timeline';
import { AutoSubtitlePanel } from './AutoSubtitlePanel';
import { CloseIcon } from './Icons';

interface SubtitleEditorProps {
  selectedClip: Clip | undefined;
  onClose: () => void;
}

const DEFAULT_SUB: Required<Subtitle> = {
  text: 'Nova legenda',
  fontFamily: 'sans-serif',
  fontSize: 28,
  color: '#ffffff',
  backgroundColor: '#000000',
  backgroundOpacity: 0.7,
  positionY: 0.82,
};

export function SubtitleEditor({ selectedClip, onClose }: SubtitleEditorProps) {
  const { project, currentTime, addClip, updateClip, selectClip } = useTimelineStore();
  const [draftText, setDraftText] = useState('Nova legenda');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const subtitleTrack = project.tracks.find((t) => t.type === 'subtitle' && !t.locked);
  const isSubtitleClip = Boolean(selectedClip?.subtitle || selectedClip?.subtitleText !== undefined);
  const activeSub: Required<Subtitle> = {
    ...DEFAULT_SUB,
    ...(isSubtitleClip ? selectedClip?.subtitle : undefined),
    text: isSubtitleClip ? (selectedClip?.subtitle?.text ?? selectedClip?.subtitleText ?? '') : draftText,
  };

  const handleAddSubtitle = () => {
    if (!subtitleTrack) return;
    const clean = sanitizeSubtitleText(draftText).trim() || 'Legenda';
    const id = crypto.randomUUID();
    addClip(subtitleTrack.id, {
      id,
      sourceUrl: '',
      startTime: currentTime,
      duration: 3,
      trimStart: 0,
      speed: 1,
      keyframes: [],
      subtitleText: clean,
      subtitle: { ...DEFAULT_SUB, text: clean },
    });
    selectClip(id);
  };

  const patchSubtitle = (patch: Partial<Subtitle>) => {
    if (!selectedClip || !isSubtitleClip) return;
    const next: Subtitle = { ...activeSub, ...patch };
    if (patch.text !== undefined) next.text = sanitizeSubtitleText(patch.text);
    updateClip(selectedClip.id, { subtitle: next, subtitleText: next.text });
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
        aria-label="Legendas"
        className="w-full max-h-[75dvh] overflow-y-auto border-t border-white/[0.09] bg-[#121311] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:max-h-[38dvh] md:pb-3"
      >
        <div className="mb-2.5 flex items-center justify-between">
          <span className="font-bold uppercase tracking-wider">Legendas</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar legendas"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]"
          >
            <CloseIcon width={14} height={14} />
          </button>
        </div>

        <AutoSubtitlePanel selectedClip={selectedClip} />

        <div className="mb-2.5 flex gap-2">
          <input
            type="text"
            maxLength={160}
            value={isSubtitleClip ? activeSub.text : draftText}
            onChange={(e) => {
              const clean = sanitizeSubtitleText(e.target.value);
              if (isSubtitleClip) patchSubtitle({ text: clean });
              else setDraftText(clean);
            }}
            placeholder="Texto da legenda"
            aria-label="Texto da legenda"
            className="min-h-[40px] flex-1 rounded-[2px] border border-white/[0.09] bg-[#0B0C0A] px-2.5 text-[#F2F3F0]"
          />
          <button
            type="button"
            disabled={!subtitleTrack}
            onClick={handleAddSubtitle}
            className="min-h-[40px] rounded-[2px] bg-[#FFB800] px-3 text-[11px] font-bold text-[#0B0C0A] disabled:opacity-35"
          >
            Adicionar
          </button>
        </div>

        {isSubtitleClip && selectedClip && (
          <div className="grid grid-cols-2 gap-2 border-t border-white/[0.09] pt-2.5">
            <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
              Fonte
              <select
                value={activeSub.fontFamily}
                onChange={(e) => patchSubtitle({ fontFamily: e.target.value })}
                className="min-h-[40px] rounded-[2px] border border-white/[0.09] bg-[#0B0C0A] px-2 text-[#F2F3F0]"
              >
                <option value="sans-serif">Sans</option>
                <option value="serif">Serif</option>
                <option value="monospace">Mono</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
              <span className="tabular-nums">Tamanho ({activeSub.fontSize}px)</span>
              <input
                type="range"
                min={16}
                max={56}
                value={activeSub.fontSize}
                onChange={(e) => patchSubtitle({ fontSize: Number(e.target.value) })}
                className="accent-[#FFB800]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-[11px] text-[#9A9E96]">
              Texto
              <input
                type="color"
                value={activeSub.color}
                onChange={(e) => patchSubtitle({ color: e.target.value })}
                className="h-9 w-9 rounded-[2px] bg-transparent"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-[11px] text-[#9A9E96]">
              Fundo
              <input
                type="color"
                value={activeSub.backgroundColor}
                onChange={(e) => patchSubtitle({ backgroundColor: e.target.value })}
                className="h-9 w-9 rounded-[2px] bg-transparent"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
              Opacidade fundo
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={activeSub.backgroundOpacity}
                onChange={(e) => patchSubtitle({ backgroundOpacity: Number(e.target.value) })}
                className="accent-[#FFB800]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
              Posição Y
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.02}
                value={activeSub.positionY}
                onChange={(e) => patchSubtitle({ positionY: Number(e.target.value) })}
                className="accent-[#FFB800]"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
