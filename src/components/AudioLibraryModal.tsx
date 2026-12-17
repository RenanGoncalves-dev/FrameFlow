import { useEffect, useRef, useState } from 'react';
import {
  MUSIC_LIBRARY,
  playSynthFallback,
  resolveTrackAudioUrl,
  type MusicTrack,
} from '../data/musicLibrary';
import { useTimelineStore } from '../state/useTimelineStore';
import { LocalAudioPicker } from './LocalAudioPicker';
import { VideoAudioExtractorTab } from './VideoAudioExtractorTab';
import { VoiceRecordButton } from './VoiceRecordButton';

interface AudioLibraryModalProps {
  onClose: () => void;
}

export function AudioLibraryModal({ onClose }: AudioLibraryModalProps) {
  const { project, currentTime, addClip } = useTimelineStore();
  const [tab, setTab] = useState<'library' | 'extract'>('library');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopPreviewRef = useRef<(() => void) | null>(null);
  const unlockedAudioTrack = project.tracks.find((t) => t.type === 'audio' && !t.locked);

  const stopPreview = () => {
    stopPreviewRef.current?.();
    stopPreviewRef.current = null;
    setPlayingId(null);
  };

  useEffect(() => () => stopPreview(), []);

  const insertAudioClip = (sourceUrl: string, duration: number): boolean => {
    if (!unlockedAudioTrack) {
      setError('Trilha de áudio bloqueada.');
      return false;
    }
    addClip(unlockedAudioTrack.id, {
      sourceUrl,
      startTime: currentTime,
      duration,
      trimStart: 0,
      speed: 1,
      keyframes: [],
    });
    return true;
  };

  const handleTogglePreview = (track: MusicTrack) => {
    if (playingId === track.id) { stopPreview(); return; }
    stopPreview();
    setPlayingId(track.id);

    const audio = new Audio(track.url);
    let fellBack = false;
    const fallback = () => {
      if (fellBack) return;
      fellBack = true;
      stopPreviewRef.current = playSynthFallback(track, () => setPlayingId(null));
    };

    audio.onended = () => setPlayingId(null);
    audio.onerror = fallback;
    stopPreviewRef.current = () => { audio.pause(); audio.removeAttribute('src'); };
    void audio.play().catch(fallback);
  };

  const handleAddTrack = async (track: MusicTrack) => {
    setBusy(true);
    setError(null);
    try {
      const url = await resolveTrackAudioUrl(track);
      if (insertAudioClip(url, track.duration)) { stopPreview(); onClose(); }
      else if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    } catch {
      setError('Falha ao adicionar faixa.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="flex max-h-[80dvh] w-full max-w-sm flex-col rounded-xl border border-neutral-800 bg-neutral-900 p-4 text-xs text-neutral-100">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Áudio &amp; Músicas</h2>
          <div className="flex items-center gap-1.5">
            <VoiceRecordButton
              busy={busy}
              hasUnlockedAudioTrack={Boolean(unlockedAudioTrack)}
              onBusyChange={setBusy}
              onBeforeStart={stopPreview}
              onError={setError}
              onRecorded={(url, dur) => {
                if (insertAudioClip(url, dur)) onClose();
                else URL.revokeObjectURL(url);
              }}
            />
            <button
              type="button"
              onClick={() => { stopPreview(); onClose(); }}
              className="min-h-[44px] min-w-[44px] rounded text-neutral-400 active:text-white"
            >
              Fechar
            </button>
          </div>
        </div>

        <div className="mb-3 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`min-h-[44px] flex-1 rounded-lg font-semibold ${tab === 'library' ? 'bg-emerald-600 text-white' : 'bg-neutral-800 text-neutral-300'}`}
          >
            Biblioteca
          </button>
          <button
            type="button"
            onClick={() => setTab('extract')}
            className={`min-h-[44px] flex-1 rounded-lg font-semibold ${tab === 'extract' ? 'bg-emerald-600 text-white' : 'bg-neutral-800 text-neutral-300'}`}
          >
            Extrair de Vídeo
          </button>
        </div>

        {tab === 'library' ? (
          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            <LocalAudioPicker
              busy={busy}
              onError={setError}
              onPicked={(url, dur) => {
                if (insertAudioClip(url, dur)) { stopPreview(); onClose(); }
                else URL.revokeObjectURL(url);
              }}
            />
            {MUSIC_LIBRARY.map((track) => (
              <div key={track.id} className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-neutral-950 p-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-neutral-100">{track.title}</p>
                  <p className="text-[11px] text-neutral-400">{track.category} · {track.bpm} BPM · {track.duration}s</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleTogglePreview(track)}
                  className="min-h-[44px] min-w-[44px] rounded-lg bg-neutral-800 px-2.5 font-medium text-neutral-200 active:bg-neutral-700"
                >
                  {playingId === track.id ? 'Stop' : 'Play'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAddTrack(track)}
                  className="min-h-[44px] rounded-lg bg-emerald-600 px-2.5 font-semibold text-white disabled:opacity-40 active:bg-emerald-500"
                >
                  + Usar
                </button>
              </div>
            ))}
          </div>
        ) : (
          <VideoAudioExtractorTab
            busy={busy}
            onBusyChange={setBusy}
            onError={setError}
            onExtracted={(url, dur) => {
              if (insertAudioClip(url, dur)) onClose();
              else URL.revokeObjectURL(url);
            }}
          />
        )}

        {error && <p className="mt-2 text-rose-400">{error}</p>}
      </div>
    </div>
  );
}
