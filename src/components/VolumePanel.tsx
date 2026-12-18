import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip } from '../types/timeline';

interface VolumePanelProps {
  clip: Clip | undefined;
  onClose: () => void;
}

const VOLUME_PRESETS = [0, 0.5, 1, 1.5, 2] as const;

export function VolumePanel({ clip, onClose }: VolumePanelProps) {
  const { updateClip } = useTimelineStore();

  const volume = clip?.volume ?? 1;
  const isMuted = Boolean(clip?.muted || clip?.audioDetached);
  const pct = Math.round(volume * 100);
  const fadeIn = clip?.fadeIn ?? 0;
  const fadeOut = clip?.fadeOut ?? 0;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end bg-black/60 md:static md:inset-auto md:z-auto md:block md:bg-transparent"
    >
      <div
        role="dialog"
        aria-label="Volume do áudio"
        className="w-full max-h-[75dvh] overflow-y-auto rounded-t-xl border-t border-white/[0.08] bg-[#16161a] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-neutral-100 md:max-h-[34dvh] md:rounded-none md:pb-3"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-neutral-100">Áudio &amp; Volume</span>
            {clip && (
              <span className="font-mono text-[10px] text-neutral-400">
                {isMuted ? 'Mudo' : `${pct}%`}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar volume"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] text-xs text-neutral-300"
          >
            ✕
          </button>
        </div>

        {!clip || !clip.sourceUrl ? (
          <p className="py-2 text-[11px] text-neutral-400">
            Selecione um clipe de vídeo ou áudio na timeline para ajustar o volume.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={Boolean(clip.audioDetached)}
                onClick={() => updateClip(clip.id, { muted: !clip.muted })}
                className={`min-h-[38px] rounded border px-3 text-[11px] font-semibold disabled:opacity-40 ${
                  isMuted
                    ? 'border-rose-500/40 bg-rose-950/50 text-rose-200'
                    : 'border-white/[0.08] bg-[#1f1f24] text-neutral-200'
                }`}
              >
                {clip.audioDetached ? 'Áudio separado (mudo)' : isMuted ? '🔇 Desmutar' : '🔊 Mutar'}
              </button>

              <div className="flex flex-1 flex-wrap gap-1">
                {VOLUME_PRESETS.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => updateClip(clip.id, { volume: val, muted: val === 0 ? true : false })}
                    className={`min-h-[34px] flex-1 rounded border px-1.5 font-mono text-[10px] ${
                      Math.abs(volume - val) < 0.02 && !isMuted
                        ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
                        : 'border-white/[0.08] bg-[#1f1f24] text-neutral-300'
                    }`}
                  >
                    {Math.round(val * 100)}%
                  </button>
                ))}
              </div>
            </div>

            <label className="flex flex-col gap-1.5 text-[11px] text-neutral-300">
              <div className="flex items-center justify-between">
                <span>Ganho de volume (0% a 200%)</span>
                <span className="font-mono text-neutral-200">{pct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                step={5}
                value={pct}
                onChange={(e) => {
                  const nextVol = Number(e.target.value) / 100;
                  updateClip(clip.id, { volume: nextVol, muted: nextVol === 0 });
                }}
                className="accent-[#3b82f6]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2 border-t border-white/[0.08] pt-2.5">
              <label className="flex flex-col gap-1 text-[11px] text-neutral-400">
                Fade-in ({fadeIn.toFixed(1)}s)
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  value={fadeIn}
                  onChange={(e) => updateClip(clip.id, { fadeIn: Number(e.target.value) })}
                  className="accent-[#3b82f6]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-neutral-400">
                Fade-out ({fadeOut.toFixed(1)}s)
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  value={fadeOut}
                  onChange={(e) => updateClip(clip.id, { fadeOut: Number(e.target.value) })}
                  className="accent-[#3b82f6]"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
