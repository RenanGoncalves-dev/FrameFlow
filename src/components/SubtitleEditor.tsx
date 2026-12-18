import { useState } from 'react';
import { sanitizeSubtitleText } from '../engine/subtitleRenderer';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip, Subtitle } from '../types/timeline';
import { AutoSubtitlePanel } from './AutoSubtitlePanel';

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
      className="fixed inset-0 z-50 flex items-end bg-black/60 md:static md:inset-auto md:z-auto md:block md:bg-transparent"
    >
      <div className="w-full max-h-[75dvh] overflow-y-auto rounded-t-xl border-t border-white/[0.08] bg-[#16161a] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs md:max-h-[38dvh] md:rounded-none md:pb-3">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="font-semibold text-neutral-100">Legendas</span>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] px-2.5 text-[11px] text-neutral-300 active:bg-neutral-700"
          >
            Fechar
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
            placeholder="Texto da legenda..."
            className="min-h-[38px] flex-1 rounded border border-white/[0.08] bg-[#0f0f11] px-2.5 text-neutral-100"
          />
          <button
            type="button"
            disabled={!subtitleTrack}
            onClick={handleAddSubtitle}
            className="min-h-[38px] rounded bg-[#3b82f6] px-3 text-[11px] font-semibold text-white disabled:opacity-35 active:bg-[#2563eb]"
          >
            + Legenda
          </button>
        </div>

      {isSubtitleClip && selectedClip && (
        <div className="grid grid-cols-2 gap-2 border-t border-neutral-800 pt-2">
          <label className="flex flex-col gap-1 text-neutral-400">
            Fonte
            <select
              value={activeSub.fontFamily}
              onChange={(e) => patchSubtitle({ fontFamily: e.target.value })}
              className="min-h-[44px] rounded border border-neutral-700 bg-neutral-950 px-2 text-neutral-100"
            >
              <option value="sans-serif">Sans</option>
              <option value="serif">Serif</option>
              <option value="monospace">Mono</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-neutral-400">
            Tamanho ({activeSub.fontSize}px)
            <input
              type="range"
              min={16}
              max={56}
              value={activeSub.fontSize}
              onChange={(e) => patchSubtitle({ fontSize: Number(e.target.value) })}
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-neutral-400">
            Texto
            <input
              type="color"
              value={activeSub.color}
              onChange={(e) => patchSubtitle({ color: e.target.value })}
              className="h-11 w-11 rounded bg-transparent"
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-neutral-400">
            Fundo
            <input
              type="color"
              value={activeSub.backgroundColor}
              onChange={(e) => patchSubtitle({ backgroundColor: e.target.value })}
              className="h-11 w-11 rounded bg-transparent"
            />
          </label>
          <label className="flex flex-col gap-1 text-neutral-400">
            Opacidade fundo
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={activeSub.backgroundOpacity}
              onChange={(e) => patchSubtitle({ backgroundOpacity: Number(e.target.value) })}
            />
          </label>
          <label className="flex flex-col gap-1 text-neutral-400">
            Posição Y
            <input
              type="range"
              min={0.1}
              max={0.9}
              step={0.02}
              value={activeSub.positionY}
              onChange={(e) => patchSubtitle({ positionY: Number(e.target.value) })}
            />
          </label>
        </div>
      )}
    </div>
    </div>
  );
}
