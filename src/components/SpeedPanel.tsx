import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip } from '../types/timeline';

interface SpeedPanelProps {
  clip: Clip | undefined;
  onClose: () => void;
}

const SPEED_PRESETS = [0.25, 0.5, 1, 1.5, 2, 4] as const;

export function SpeedPanel({ clip, onClose }: SpeedPanelProps) {
  const { setClipSpeed, updateClip } = useTimelineStore();

  const speed = clip?.speed ?? 1;
  const preservesPitch = clip?.preservesPitch ?? true;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end bg-black/60 md:static md:inset-auto md:z-auto md:block md:bg-transparent"
    >
      <div
        role="dialog"
        aria-label="Velocidade do clipe"
        className="w-full max-h-[75dvh] overflow-y-auto rounded-t-xl border-t border-white/[0.08] bg-[#16161a] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-neutral-100 md:max-h-[34dvh] md:rounded-none md:pb-3"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-neutral-100">Velocidade</span>
            {clip && (
              <span className="font-mono text-[10px] text-neutral-400">
                {speed.toFixed(2)}x · {clip.duration.toFixed(1)}s
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar velocidade"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] text-xs text-neutral-300"
          >
            ✕
          </button>
        </div>

        {!clip || !clip.sourceUrl ? (
          <p className="py-2 text-[11px] text-neutral-400">
            Selecione um clipe de vídeo ou áudio na timeline para ajustar a velocidade.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-6 gap-1">
              {SPEED_PRESETS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setClipSpeed(clip.id, val)}
                  className={`min-h-[34px] rounded border font-mono text-[10px] ${
                    Math.abs(speed - val) < 0.02
                      ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
                      : 'border-white/[0.08] bg-[#1f1f24] text-neutral-300'
                  }`}
                >
                  {val}x
                </button>
              ))}
            </div>

            <label className="flex flex-col gap-1.5 text-[11px] text-neutral-300">
              <div className="flex items-center justify-between">
                <span>Fator de velocidade (0.25x – 4.0x)</span>
                <span className="font-mono text-neutral-200">{speed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={4}
                step={0.05}
                value={speed}
                onChange={(e) => setClipSpeed(clip.id, Number(e.target.value))}
                className="accent-[#3b82f6]"
              />
            </label>

            <label className="flex items-center justify-between rounded border border-white/[0.08] bg-[#1f1f24] px-3 py-2 text-[11px] text-neutral-200">
              <span>Manter tom do áudio (preservesPitch)</span>
              <input
                type="checkbox"
                checked={preservesPitch}
                onChange={(e) => updateClip(clip.id, { preservesPitch: e.target.checked })}
                className="h-4 w-4 accent-[#3b82f6]"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
