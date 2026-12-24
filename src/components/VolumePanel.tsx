import { useEffect } from 'react';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip } from '../types/timeline';
import { CloseIcon, VolumeIcon, VolumeMuteIcon } from './Icons';

interface VolumePanelProps {
  clip: Clip | undefined;
  onClose: () => void;
}

const VOLUME_PRESETS = [0, 0.5, 1, 1.5, 2] as const;

export function VolumePanel({ clip, onClose }: VolumePanelProps) {
  const { updateClip } = useTimelineStore();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
      className="fixed inset-0 z-50 flex items-end bg-black/70 md:static md:inset-auto md:z-auto md:block md:bg-transparent"
    >
      <div
        role="dialog"
        aria-label="Volume do áudio"
        className="w-full max-h-[75dvh] overflow-y-auto border-t border-white/[0.09] bg-[#121311] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:max-h-[34dvh] md:pb-3"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-bold uppercase tracking-wider">Áudio e Volume</span>
            {clip && (
              <span className="text-[11px] tabular-nums text-[#9A9E96]">
                {isMuted ? 'Mudo' : `${pct}%`}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar volume"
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
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={Boolean(clip.audioDetached)}
                onClick={() => updateClip(clip.id, { muted: !clip.muted })}
                className={`flex min-h-[40px] items-center gap-1.5 rounded-[2px] border px-3 text-[11px] font-semibold disabled:opacity-40 ${
                  isMuted
                    ? 'border-[#FF3B30]/50 bg-[#FF3B30]/15 text-[#FF3B30]'
                    : 'border-white/[0.09] bg-[#1A1C19] text-[#F2F3F0]'
                }`}
              >
                {isMuted ? <VolumeMuteIcon width={14} height={14} /> : <VolumeIcon width={14} height={14} />}
                <span>{clip.audioDetached ? 'Áudio separado' : isMuted ? 'Desmutar' : 'Mutar'}</span>
              </button>

              <div className="flex flex-1 flex-wrap gap-1">
                {VOLUME_PRESETS.map((val) => {
                  const active = Math.abs(volume - val) < 0.02 && !isMuted;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateClip(clip.id, { volume: val, muted: val === 0 })}
                      className={`min-h-[36px] flex-1 rounded-[2px] border px-1.5 text-[10px] tabular-nums ${
                        active
                          ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                          : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
                      }`}
                    >
                      {Math.round(val * 100)}%
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex flex-col gap-1.5 text-[11px] text-[#9A9E96]">
              <div className="flex items-center justify-between">
                <span>Ganho (0% a 200%)</span>
                <span className="tabular-nums text-[#F2F3F0]">{pct}%</span>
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
                className="accent-[#FFB800]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2 border-t border-white/[0.09] pt-2.5">
              <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
                <span className="tabular-nums">Fade-in ({fadeIn.toFixed(1)}s)</span>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  value={fadeIn}
                  onChange={(e) => updateClip(clip.id, { fadeIn: Number(e.target.value) })}
                  className="accent-[#FFB800]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
                <span className="tabular-nums">Fade-out ({fadeOut.toFixed(1)}s)</span>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  value={fadeOut}
                  onChange={(e) => updateClip(clip.id, { fadeOut: Number(e.target.value) })}
                  className="accent-[#FFB800]"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
