import { useEffect, useRef, useState } from 'react';
import {
  MUSIC_LIBRARY,
  playSynthFallback,
  resolveTrackAudioUrl,
  type MusicTrack,
} from '../data/musicLibrary';
import { useTimelineStore } from '../state/useTimelineStore';
import { CloseIcon } from './Icons';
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopPreview();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
    setBusy(true);
    setError(null);
    try {
      const url = await resolveTrackAudioUrl(track);
      if (insertAudioClip(url, track.duration)) {
        stopPreview();
        onClose();
      } else if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    } catch {
      setError('Falha ao adicionar faixa.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopPreview();
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 md:items-center md:p-4"
    >
      <div
        role="dialog"
        aria-label="Áudio e músicas"
        className="flex max-h-[82dvh] w-full max-w-sm flex-col border border-white/[0.09] bg-[#121311] p-4 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:pb-4"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider">Áudio e músicas</h2>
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
              onClick={() => {
                stopPreview();
                onClose();
              }}
              aria-label="Fechar áudio"
              className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]"
            >
              <CloseIcon width={14} height={14} />
            </button>
          </div>
        </div>

        <div className="mb-3 flex gap-1.5">
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`min-h-[40px] flex-1 rounded-[2px] border font-semibold ${
              tab === 'library'
                ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
            }`}
          >
            Biblioteca
          </button>
          <button
            type="button"
            onClick={() => setTab('extract')}
            className={`min-h-[40px] flex-1 rounded-[2px] border font-semibold ${
              tab === 'extract'
                ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
            }`}
          >
            Extrair de vídeo
          </button>
        </div>

        {tab === 'library' ? (
          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            <LocalAudioPicker
              busy={busy}
              onError={setError}
              onPicked={(url, dur) => {
                if (insertAudioClip(url, dur)) {
                  stopPreview();
                  onClose();
                } else {
                  URL.revokeObjectURL(url);
                }
              }}
            />
            {MUSIC_LIBRARY.map((track) => (
              <div
                key={track.id}
                className="flex items-center justify-between gap-2 rounded-[2px] border border-white/[0.09] bg-[#0B0C0A] p-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-[#F2F3F0]">{track.title}</p>
                  <p className="text-[11px] tabular-nums text-[#9A9E96]">
                    {track.category} · {track.bpm} BPM · {track.duration}s
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleTogglePreview(track)}
                  className="min-h-[38px] min-w-[44px] rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-2.5 font-medium text-[#F2F3F0] hover:bg-[#242722]"
                >
                  {playingId === track.id ? 'Parar' : 'Ouvir'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAddTrack(track)}
                  className="min-h-[38px] rounded-[2px] bg-[#FFB800] px-2.5 font-bold text-[#0B0C0A] disabled:opacity-35"
                >
                  Usar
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

        {error && <p className="mt-2 text-[#FF3B30]">{error}</p>}
      </div>
    </div>
  );
}
