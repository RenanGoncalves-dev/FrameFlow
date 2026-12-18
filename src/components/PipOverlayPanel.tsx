import { useRef, type ChangeEvent } from 'react';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip, PipOverlay } from '../types/timeline';

interface PipOverlayPanelProps {
  selectedClip: Clip | undefined;
  onClose: () => void;
}

const DEFAULT_OVERLAY: PipOverlay = {
  x: 0.5,
  y: 0.35,
  scale: 0.8,
  opacity: 1,
};

function makeStickerDataUrl(emoji: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.font = '112px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 80, 88);
  }
  return canvas.toDataURL('image/png');
}

const QUICK_STICKERS = ['🔥', '😂', '❤️', '⭐', '👍', '🎬'] as const;

export function PipOverlayPanel({ selectedClip, onClose }: PipOverlayPanelProps) {
  const { project, currentTime, addClip, updateClip, selectClip } = useTimelineStore();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const overlayTrack = project.tracks.find((t) => t.type === 'overlay' && !t.locked);
  const isOverlayClip = Boolean(selectedClip?.overlay);
  const active = selectedClip?.overlay ?? DEFAULT_OVERLAY;

  const addOverlayUrl = (url: string) => {
    if (!overlayTrack) return;
    const id = crypto.randomUUID();
    addClip(overlayTrack.id, {
      id,
      sourceUrl: url,
      startTime: currentTime,
      duration: 4,
      trimStart: 0,
      speed: 1,
      keyframes: [],
      overlay: { ...DEFAULT_OVERLAY },
    });
    selectClip(id);
  };

  const handleImagePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    addOverlayUrl(url);
  };

  const patchOverlay = (patch: Partial<PipOverlay>) => {
    if (!selectedClip || !isOverlayClip) return;
    updateClip(selectedClip.id, { overlay: { ...active, ...patch } });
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
        aria-label="Imagem e Sticker sobreposto"
        className="w-full max-h-[75dvh] overflow-y-auto rounded-t-xl border-t border-white/[0.08] bg-[#16161a] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-neutral-100 md:max-h-[38dvh] md:rounded-none md:pb-3"
      >
        <div className="mb-2.5 flex items-center justify-between">
          <span className="font-semibold text-neutral-100">Imagem / Sticker (PiP)</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar PiP"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] text-xs text-neutral-300"
          >
            ✕
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={handleImagePick}
          className="hidden"
        />

        <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!overlayTrack}
            onClick={() => fileRef.current?.click()}
            className="min-h-[38px] rounded bg-[#3b82f6] px-3 text-[11px] font-semibold text-white disabled:opacity-35"
          >
            + Importar PNG/Foto
          </button>
          {QUICK_STICKERS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              disabled={!overlayTrack}
              onClick={() => addOverlayUrl(makeStickerDataUrl(emoji))}
              className="flex h-[38px] w-[38px] items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] text-base disabled:opacity-35"
            >
              {emoji}
            </button>
          ))}
        </div>

        {isOverlayClip && selectedClip ? (
          <div className="flex flex-col gap-2.5 border-t border-white/[0.08] pt-2.5">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-[11px] text-neutral-400">
                Tamanho ({Math.round(active.scale * 100)}%)
                <input
                  type="range"
                  min={0.2}
                  max={2}
                  step={0.05}
                  value={active.scale}
                  onChange={(e) => patchOverlay({ scale: Number(e.target.value) })}
                  className="accent-[#3b82f6]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-neutral-400">
                Opacidade ({Math.round(active.opacity * 100)}%)
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={active.opacity}
                  onChange={(e) => patchOverlay({ opacity: Number(e.target.value) })}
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
            <p className="text-[10px] text-neutral-500">
              Dica: arraste a imagem/sticker diretamente sobre o preview para posicionar.
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-neutral-400">
            Importe um logo/PNG ou toque em um sticker para posicionar sobre o vídeo.
          </p>
        )}
      </div>
    </div>
  );
}
