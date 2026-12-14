import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  MUSIC_LIBRARY,
  playSynthFallback,
  resolveTrackAudioUrl,
  type MusicTrack,
} from '../data/musicLibrary';
import { extractAudioFromVideo } from '../engine/audioExtractor';
import { useTimelineStore } from '../state/useTimelineStore';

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
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const stopPreview = () => {
    stopPreviewRef.current?.();
    stopPreviewRef.current = null;
    setPlayingId(null);
  };

  useEffect(() => () => stopPreview(), []);

  const handleTogglePreview = (track: MusicTrack) => {
    if (playingId === track.id) {
      stopPreview();
      return;
    }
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
    stopPreviewRef.current = () => {
      audio.pause();
      audio.removeAttribute('src');
    };
    void audio.play().catch(fallback);
  };

  const handleAddTrack = async (track: MusicTrack) => {
    const audioTrack = project.tracks.find((t) => t.type === 'audio' && !t.locked);
    if (!audioTrack) { setError('Trilha de áudio bloqueada.'); return; }
    setBusy(true);
    setError(null);
    try {
      const url = await resolveTrackAudioUrl(track);
      addClip(audioTrack.id, {
        sourceUrl: url,
        startTime: currentTime,
        duration: track.duration,
        trimStart: 0,
        speed: 1,
        keyframes: [],
      });
      stopPreview();
      onClose();
    } catch {
      setError('Falha ao adicionar faixa.');
    } finally {
      setBusy(false);
    }
  };

  const handleExtractFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const audioTrack = project.tracks.find((t) => t.type === 'audio' && !t.locked);
    if (!audioTrack) { setError('Trilha de áudio bloqueada.'); return; }

    setBusy(true);
    setError(null);
    try {
      const { objectUrl, duration } = await extractAudioFromVideo(file);
      addClip(audioTrack.id, {
        sourceUrl: objectUrl,
        startTime: currentTime,
        duration,
        trimStart: 0,
        speed: 1,
        keyframes: [],
      });
      onClose();
    } catch {
      setError('Não foi possível extrair áudio deste vídeo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="flex max-h-[80dvh] w-full max-w-sm flex-col rounded-xl border border-neutral-800 bg-neutral-900 p-4 text-xs text-neutral-100">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Áudio &amp; Músicas</h2>
          <button
            type="button"
            onClick={() => { stopPreview(); onClose(); }}
            className="min-h-[44px] min-w-[44px] rounded text-neutral-400 active:text-white"
          >
            Fechar
          </button>
        </div>

        <div className="mb-3 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`min-h-[44px] flex-1 rounded-lg font-semibold ${
              tab === 'library' ? 'bg-emerald-600 text-white' : 'bg-neutral-800 text-neutral-300'
            }`}
          >
            Biblioteca
          </button>
          <button
            type="button"
            onClick={() => setTab('extract')}
            className={`min-h-[44px] flex-1 rounded-lg font-semibold ${
              tab === 'extract' ? 'bg-emerald-600 text-white' : 'bg-neutral-800 text-neutral-300'
            }`}
          >
            Extrair de Vídeo
          </button>
        </div>

        {tab === 'library' ? (
          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            {MUSIC_LIBRARY.map((track) => (
              <div key={track.id} className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-neutral-950 p-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-neutral-100">{track.title}</p>
                  <p className="text-[11px] text-neutral-400">
                    {track.category} · {track.bpm} BPM · {track.duration}s
                  </p>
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
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              onChange={(e) => void handleExtractFile(e)}
              className="hidden"
            />
            <p className="text-neutral-400">
              Extraia a faixa de áudio de qualquer vídeo MP4/WebM direto para a trilha de áudio.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => videoInputRef.current?.click()}
              className="min-h-[44px] w-full rounded-lg bg-emerald-600 px-4 font-semibold text-white disabled:opacity-40 active:bg-emerald-500"
            >
              {busy ? 'Decodificando áudio...' : 'Selecionar Vídeo da Galeria'}
            </button>
          </div>
        )}

        {error && <p className="mt-2 text-rose-400">{error}</p>}
      </div>
    </div>
  );
}
