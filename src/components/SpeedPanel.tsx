import { useEffect } from 'react';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip } from '../types/timeline';
import { CloseIcon } from './Icons';

interface SpeedPanelProps {
  clip: Clip | undefined;
  onClose: () => void;
}

const SPEED_PRESETS = [0.25, 0.5, 1, 1.5, 2, 4] as const;

export function SpeedPanel({ clip, onClose }: SpeedPanelProps) {
  const { setClipSpeed, updateClip } = useTimelineStore();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const speed = clip?.speed ?? 1;
  const preservesPitch = clip?.preservesPitch ?? true;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end bg-black/70 md:static md:inset-auto md:z-auto md:block md:bg-transparent"
    >
      <div
        role="dialog"
        aria-label="Velocidade do clipe"
        className="w-full max-h-[75dvh] overflow-y-auto border-t border-white/[0.09] bg-[#121311] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:max-h-[34dvh] md:pb-3"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-bold uppercase tracking-wider">Velocidade</span>
            {clip && (
              <span className="text-[11px] tabular-nums text-[#9A9E96]">
                {speed.toFixed(2)}x · {clip.duration.toFixed(1)}s
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar velocidade"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]"
          >
            <CloseIcon width={14} height={14} />
          </button>
        </div>

        {!clip || !clip.sourceUrl ? (
          <p className="py-2 text-[11px] text-[#9A9E96]">
            Selecione um clipe de vídeo ou áudio na timeline.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-6 gap-1">
              {SPEED_PRESETS.map((val) => {
                const active = Math.abs(speed - val) < 0.02;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setClipSpeed(clip.id, val)}
                    className={`min-h-[36px] rounded-[2px] border text-[10px] tabular-nums ${
                      active
                        ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                        : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
                    }`}
                  >
                    {val}x
                  </button>
                );
              })}
            </div>

            <label className="flex flex-col gap-1.5 text-[11px] text-[#9A9E96]">
              <div className="flex items-center justify-between">
                <span>Fator (0.25x a 4.0x)</span>
                <span className="tabular-nums text-[#F2F3F0]">{speed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={4}
                step={0.05}
                value={speed}
                onChange={(e) => setClipSpeed(clip.id, Number(e.target.value))}
                className="accent-[#FFB800]"
              />
            </label>

            <label className="flex items-center justify-between rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-3 py-2 text-[11px] text-[#F2F3F0]">
              <span>Manter tom do áudio</span>
              <input
                type="checkbox"
                checked={preservesPitch}
                onChange={(e) => updateClip(clip.id, { preservesPitch: e.target.checked })}
                className="h-4 w-4 accent-[#FFB800]"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
