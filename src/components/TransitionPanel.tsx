import { useEffect } from 'react';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip, TransitionType } from '../types/timeline';
import { CloseIcon } from './Icons';

interface TransitionPanelProps {
  clip: Clip | undefined;
  onClose: () => void;
}

const TRANSITION_OPTIONS: Array<{ type: TransitionType; label: string }> = [
  { type: 'none', label: 'Corte seco' },
  { type: 'fade', label: 'Fade preto' },
  { type: 'crossfade', label: 'Crossfade' },
  { type: 'slide-left', label: 'Deslizar esq.' },
  { type: 'slide-right', label: 'Deslizar dir.' },
];

export function TransitionPanel({ clip, onClose }: TransitionPanelProps) {
  const { setClipTransition, setCurrentTime, setPlaying } = useTimelineStore();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const currentType: TransitionType = clip?.transitionIn?.type ?? 'none';
  const currentDuration = clip?.transitionIn?.duration ?? 0.5;

  const handleSelectType = (type: TransitionType) => {
    if (!clip) return;
    setClipTransition(clip.id, { type, duration: currentDuration });
    if (type !== 'none') {
      setCurrentTime(Math.max(0, clip.startTime - 0.35));
      setPlaying(true);
    }
  };

  const handlePreviewTransition = () => {
    if (!clip) return;
    setCurrentTime(Math.max(0, clip.startTime - 0.45));
    setPlaying(true);
  };

  const handleDurationChange = (duration: number) => {
    if (!clip || currentType === 'none') return;
    setClipTransition(clip.id, { type: currentType, duration });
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
        aria-label="Transições de vídeo"
        className="w-full max-h-[75dvh] overflow-y-auto border-t border-white/[0.09] bg-[#121311] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:max-h-[34dvh] md:pb-3"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-bold uppercase tracking-wider">Transições</span>
            {clip && (
              <span className="text-[11px] tabular-nums text-[#9A9E96]">
                {clip.startTime.toFixed(1)}s
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar transições"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]"
          >
            <CloseIcon width={14} height={14} />
          </button>
        </div>

        {!clip ? (
          <p className="py-2 text-[11px] text-[#9A9E96]">
            Selecione um clipe de vídeo ou toque na junção entre dois clipes.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {TRANSITION_OPTIONS.map((opt) => {
                const active = currentType === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => handleSelectType(opt.type)}
                    className={`min-h-[40px] rounded-[2px] border px-2 text-[11px] transition-colors ${
                      active
                        ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                        : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <label className="flex flex-col gap-1.5 text-[11px] text-[#9A9E96]">
              <div className="flex items-center justify-between">
                <span>Duração</span>
                <span className="tabular-nums text-[#F2F3F0]">{currentDuration.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1.5}
                step={0.1}
                disabled={currentType === 'none'}
                value={currentDuration}
                onChange={(e) => handleDurationChange(Number(e.target.value))}
                className="accent-[#FFB800] disabled:opacity-40"
              />
            </label>

            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={currentType === 'none'}
                onClick={handlePreviewTransition}
                className="flex min-h-[40px] flex-1 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-3 text-xs font-medium text-[#F2F3F0] hover:border-[#FFB800] disabled:opacity-40"
              >
                Testar transição
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex min-h-[40px] flex-1 items-center justify-center rounded-[2px] bg-[#FFB800] text-xs font-bold text-[#0B0C0A] md:hidden"
              >
                Aplicar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
