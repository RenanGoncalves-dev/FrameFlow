import { useEffect, useRef, type ChangeEvent } from 'react';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip, PipOverlay } from '../types/timeline';
import { CloseIcon } from './Icons';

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

const QUICK_BADGES = ['AO VIVO', 'NOVO', 'REC', 'HD'] as const;

function makeBadgeDataUrl(label: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 220;
  canvas.height = 84;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = label === 'REC' || label === 'AO VIVO' ? '#FF3B30' : '#FFB800';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = label === 'REC' || label === 'AO VIVO' ? '#FFFFFF' : '#0B0C0A';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 110, 44);
  }
  return canvas.toDataURL('image/png');
}

export function PipOverlayPanel({ selectedClip, onClose }: PipOverlayPanelProps) {
  const { project, currentTime, addClip, updateClip, selectClip } = useTimelineStore();
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
    addOverlayUrl(URL.createObjectURL(file));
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
      className="fixed inset-0 z-50 flex items-end bg-black/70 md:static md:inset-auto md:z-auto md:block md:bg-transparent"
    >
      <div
        role="dialog"
        aria-label="Imagem sobreposta"
        className="w-full max-h-[75dvh] overflow-y-auto border-t border-white/[0.09] bg-[#121311] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:max-h-[38dvh] md:pb-3"
      >
        <div className="mb-2.5 flex items-center justify-between">
          <span className="font-bold uppercase tracking-wider">Imagem / Selo</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar imagem"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]"
          >
            <CloseIcon width={14} height={14} />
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
            className="min-h-[40px] rounded-[2px] bg-[#FFB800] px-3 text-[11px] font-bold text-[#0B0C0A] disabled:opacity-35"
          >
            Importar PNG/Foto
          </button>
          {QUICK_BADGES.map((label) => (
            <button
              key={label}
              type="button"
              disabled={!overlayTrack}
              onClick={() => addOverlayUrl(makeBadgeDataUrl(label))}
              className="min-h-[40px] rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-2.5 text-[10px] font-bold text-[#F2F3F0] hover:bg-[#242722] disabled:opacity-35"
            >
              {label}
            </button>
          ))}
        </div>

        {isOverlayClip && selectedClip ? (
          <div className="flex flex-col gap-2.5 border-t border-white/[0.09] pt-2.5">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
                <span className="tabular-nums">Tamanho ({Math.round(active.scale * 100)}%)</span>
                <input
                  type="range"
                  min={0.2}
                  max={2}
                  step={0.05}
                  value={active.scale}
                  onChange={(e) => patchOverlay({ scale: Number(e.target.value) })}
                  className="accent-[#FFB800]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
                <span className="tabular-nums">Opacidade ({Math.round(active.opacity * 100)}%)</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={active.opacity}
                  onChange={(e) => patchOverlay({ opacity: Number(e.target.value) })}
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
            <p className="text-[10px] text-[#9A9E96]">
              Arraste a imagem sobre o preview para posicionar.
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-[#9A9E96]">
            Importe uma imagem ou escolha um selo para colocar sobre o vídeo.
          </p>
        )}
      </div>
    </div>
  );
}
