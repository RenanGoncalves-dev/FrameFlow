import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip, TransitionType } from '../types/timeline';

interface TransitionPanelProps {
  clip: Clip | undefined;
  onClose: () => void;
}

const TRANSITION_OPTIONS: Array<{ type: TransitionType; label: string }> = [
  { type: 'none', label: 'Corte seco' },
  { type: 'fade', label: 'Fade (Preto)' },
  { type: 'crossfade', label: 'Crossfade' },
  { type: 'slide-left', label: 'Slide ◄' },
  { type: 'slide-right', label: 'Slide ►' },
];

export function TransitionPanel({ clip, onClose }: TransitionPanelProps) {
  const { setClipTransition } = useTimelineStore();

  const currentType: TransitionType = clip?.transitionIn?.type ?? 'none';
  const currentDuration = clip?.transitionIn?.duration ?? 0.5;

  const handleSelectType = (type: TransitionType) => {
    if (!clip) return;
    setClipTransition(clip.id, { type, duration: currentDuration });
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
      className="fixed inset-0 z-50 flex items-end bg-black/60 md:static md:inset-auto md:z-auto md:block md:bg-transparent"
    >
      <div
        role="dialog"
        aria-label="Transições de vídeo"
        className="w-full max-h-[75dvh] overflow-y-auto rounded-t-xl border-t border-white/[0.08] bg-[#16161a] px-3 pt-3 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-neutral-100 md:max-h-[34dvh] md:rounded-none md:pb-3"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-neutral-100">Transições</span>
            {clip && (
              <span className="font-mono text-[10px] text-neutral-400">
                Entrada em {clip.startTime.toFixed(1)}s
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar transições"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] text-xs text-neutral-300 active:bg-neutral-700"
          >
            ✕
          </button>
        </div>

        {!clip ? (
          <p className="py-2 text-[11px] text-neutral-400">
            Selecione um clipe de vídeo na timeline (ou toque no ícone de junção entre clipes) para configurar a transição.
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
                    className={`min-h-[42px] rounded border px-2 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
                        : 'border-white/[0.08] bg-[#1f1f24] text-neutral-300 hover:bg-[#27272e]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <label className="flex flex-col gap-1.5 text-[11px] text-neutral-300">
              <div className="flex items-center justify-between">
                <span>Duração da transição</span>
                <span className="font-mono text-neutral-200">{currentDuration.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1.5}
                step={0.1}
                disabled={currentType === 'none'}
                value={currentDuration}
                onChange={(e) => handleDurationChange(Number(e.target.value))}
                className="accent-[#3b82f6] disabled:opacity-40"
              />
            </label>

            <button
              type="button"
              onClick={onClose}
              className="mt-1 flex min-h-[42px] w-full items-center justify-center rounded bg-[#3b82f6] text-xs font-semibold text-white active:bg-[#2563eb] md:hidden"
            >
              Aplicar e Fechar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
