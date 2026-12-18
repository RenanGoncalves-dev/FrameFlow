import { useRef, useState, type ChangeEvent } from 'react';
import { ensureMediaPermission } from '../engine/androidPermissions';
import { useTimelineStore } from '../state/useTimelineStore';
import { AudioLibraryModal } from './AudioLibraryModal';
import { EffectsPanel } from './EffectsPanel';
import { SubtitleEditor } from './SubtitleEditor';
import { YtAudioModal } from './YtAudioModal';

const SPEED_PRESETS = [0.5, 1, 1.5, 2] as const;

export function Toolbar() {
  const {
    project,
    selectedClipId,
    addClip,
    removeClip,
    splitClipAtCurrentTime,
    setClipSpeed,
  } = useTimelineStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activePanel, setActivePanel] = useState<'effects' | 'subtitles' | 'audio' | 'yt' | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const selectedClip = project.tracks
    .flatMap((t) => t.clips)
    .find((c) => c.id === selectedClipId);

  const handleOpenVideoPicker = async () => {
    setImportError(null);
    await ensureMediaPermission();
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const targetTrack = project.tracks.find((t) => t.type === 'video' && !t.locked);
    if (!targetTrack) {
      setImportError('A trilha de vídeo está bloqueada.');
      return;
    }

    try {
      console.info('[Toolbar] Loading video file:', file.name, file.type, file.size);
      const objectUrl = URL.createObjectURL(file);
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.src = objectUrl;

      probe.onloadedmetadata = () => {
        const duration = Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : 5;
        console.info('[Toolbar] Video metadata loaded, duration:', duration);
        const trackEnd = targetTrack.clips.reduce(
          (max, clip) => Math.max(max, clip.startTime + clip.duration),
          0,
        );
        addClip(targetTrack.id, {
          sourceUrl: objectUrl,
          startTime: trackEnd,
          duration,
          trimStart: 0,
          speed: 1,
          keyframes: [],
        });
      };

      probe.onerror = () => {
        console.error('[Toolbar] Failed to load video metadata:', file.name, file.type);
        URL.revokeObjectURL(objectUrl);
        setImportError('Não foi possível carregar este vídeo. Verifique o formato.');
      };
    } catch (err) {
      console.error('[Toolbar] Video import error:', err);
      setImportError('Erro inesperado ao importar o vídeo.');
    }
  };

  const handleCycleSpeed = () => {
    if (!selectedClip) return;
    const idx = SPEED_PRESETS.indexOf(selectedClip.speed as (typeof SPEED_PRESETS)[number]);
    const nextSpeed = SPEED_PRESETS[(idx + 1) % SPEED_PRESETS.length];
    setClipSpeed(selectedClip.id, nextSpeed);
  };

  return (
    <>
      {importError && (
        <div className="flex items-center justify-between gap-2 border-t border-rose-800/60 bg-rose-950/70 px-3 py-1.5 text-xs text-rose-200">
          <span className="truncate">{importError}</span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="shrink-0 rounded px-2 py-1 font-semibold text-rose-100 active:bg-rose-800"
          >
            OK
          </button>
        </div>
      )}
      {activePanel === 'effects' && selectedClip && (
        <EffectsPanel clip={selectedClip} onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'subtitles' && (
        <SubtitleEditor selectedClip={selectedClip} onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'audio' && (
        <AudioLibraryModal onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'yt' && (
        <YtAudioModal onClose={() => setActivePanel(null)} />
      )}
      <footer className="no-scrollbar flex shrink-0 snap-x items-center gap-1.5 overflow-x-auto border-t border-neutral-800 bg-neutral-950 px-2.5 py-2 md:justify-center md:gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => void handleOpenVideoPicker()}
          className="flex min-h-[44px] shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white active:bg-indigo-500"
        >
          Importar
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => selectedClip && splitClipAtCurrentTime(selectedClip.id)}
          className="flex min-h-[44px] shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-lg bg-neutral-800 px-3.5 text-xs font-medium text-neutral-100 disabled:opacity-40 active:bg-neutral-700"
        >
          Dividir
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={handleCycleSpeed}
          className="flex min-h-[44px] shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-lg bg-neutral-800 px-3.5 text-xs font-medium text-neutral-100 disabled:opacity-40 active:bg-neutral-700"
        >
          {selectedClip ? `${selectedClip.speed}x` : 'Velocidade'}
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => setActivePanel((prev) => (prev === 'effects' ? null : 'effects'))}
          className={`flex min-h-[44px] shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-lg px-3 text-xs font-medium disabled:opacity-40 ${
            activePanel === 'effects' && selectedClip ? 'bg-indigo-600 text-white' : 'bg-neutral-800 text-neutral-100'
          }`}
        >
          Visual
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'subtitles' ? null : 'subtitles'))}
          className={`flex min-h-[44px] shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-lg px-3 text-xs font-medium ${
            activePanel === 'subtitles' ? 'bg-amber-600 text-white' : 'bg-neutral-800 text-neutral-100'
          }`}
        >
          Legendas
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'audio' ? null : 'audio'))}
          className={`flex min-h-[44px] shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-lg px-3 text-xs font-medium ${
            activePanel === 'audio' ? 'bg-emerald-600 text-white' : 'bg-neutral-800 text-neutral-100'
          }`}
        >
          Música
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'yt' ? null : 'yt'))}
          className={`flex min-h-[44px] shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-lg px-3 text-xs font-medium ${
            activePanel === 'yt' ? 'bg-emerald-600 text-white' : 'bg-neutral-800 text-neutral-100'
          }`}
        >
          YT Áudio
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => selectedClip && removeClip(selectedClip.id)}
          className="flex min-h-[44px] shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-lg bg-rose-900/60 px-3.5 text-xs font-medium text-rose-200 disabled:opacity-40 active:bg-rose-800"
        >
          Excluir
        </button>
      </footer>
    </>
  );
}
