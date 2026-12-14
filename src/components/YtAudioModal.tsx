import { useState, type FormEvent } from 'react';
import {
  hasAndroidYtBridge,
  searchAndDownloadAudio,
  type YtAudioResult,
} from '../engine/ytDownloaderBridge';
import { useTimelineStore } from '../state/useTimelineStore';

interface YtAudioModalProps {
  onClose: () => void;
}

function probeAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.src = url;
    audio.onloadedmetadata = () => {
      resolve(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 15);
    };
    audio.onerror = () => resolve(15);
  });
}

export function YtAudioModal({ onClose }: YtAudioModalProps) {
  const { project, currentTime, addClip } = useTimelineStore();
  const [query, setQuery] = useState('');
  const [backendUrl, setBackendUrl] = useState('http://localhost:5000');
  const [status, setStatus] = useState<'idle' | 'searching' | 'inserting' | 'done'>('idle');
  const [result, setResult] = useState<YtAudioResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAndroid = hasAndroidYtBridge();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const audioTrack = project.tracks.find((t) => t.type === 'audio' && !t.locked);
    if (!audioTrack) {
      setError('Trilha de áudio bloqueada.');
      return;
    }

    setError(null);
    setResult(null);
    setStatus('searching');

    try {
      const downloaded = await searchAndDownloadAudio(query, backendUrl);
      setResult(downloaded);
      setStatus('inserting');
      const duration = await probeAudioDuration(downloaded.audioUrl);
      addClip(audioTrack.id, {
        sourceUrl: downloaded.audioUrl,
        startTime: currentTime,
        duration,
        trimStart: 0,
        speed: 1,
        keyframes: [],
      });
      setStatus('done');
    } catch (err) {
      setStatus('idle');
      setError(err instanceof Error ? err.message : 'Falha ao buscar/baixar áudio.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-sm rounded-xl border border-neutral-800 bg-neutral-900 p-4 text-xs text-neutral-100">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Baixar Áudio (.m4a)</h2>
          <button
            type="button"
            disabled={status === 'searching' || status === 'inserting'}
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded text-neutral-400 disabled:opacity-40"
          >
            Fechar
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nome da música ou link..."
            className="min-h-[44px] rounded-lg border border-neutral-700 bg-neutral-950 px-3 text-neutral-100"
          />

          {!isAndroid && (
            <input
              type="url"
              value={backendUrl}
              onChange={(e) => setBackendUrl(e.target.value)}
              placeholder="Backend local (ex: http://localhost:5000)"
              className="min-h-[44px] rounded-lg border border-neutral-800 bg-neutral-950 px-3 text-[11px] text-neutral-400"
            />
          )}

          <button
            type="submit"
            disabled={!query.trim() || status === 'searching' || status === 'inserting'}
            className="min-h-[44px] rounded-lg bg-emerald-600 px-3 font-semibold text-white disabled:opacity-40 active:bg-emerald-500"
          >
            {status === 'searching'
              ? 'Buscando e baixando...'
              : status === 'inserting'
                ? 'Inserindo na timeline...'
                : 'Buscar e Adicionar à Timeline'}
          </button>
        </form>

        {result && (
          <div className="mt-3 flex items-center gap-2.5 rounded-lg border border-neutral-800 bg-neutral-950 p-2">
            {result.coverUrl && (
              <img
                src={result.coverUrl}
                alt={result.title}
                className="h-12 w-12 shrink-0 rounded object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-neutral-100">{result.title}</p>
              <p className="truncate text-[11px] text-neutral-400">{result.author}</p>
              {status === 'done' && (
                <p className="text-[11px] text-emerald-400">Adicionado à trilha de áudio</p>
              )}
            </div>
          </div>
        )}

        {error && <p className="mt-2 text-rose-400">{error}</p>}
      </div>
    </div>
  );
}
