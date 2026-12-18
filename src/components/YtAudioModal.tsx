import { useState, type FormEvent } from 'react';
import {
  DownloadError,
  detectPlatform,
  downloadFromUrl,
  hasAndroidDownloaderBridge,
  isTauriDesktop,
  platformLabel,
  type DownloadMode,
  type DownloadedMediaResult,
} from '../engine/urlDownloader';
import { useTimelineStore } from '../state/useTimelineStore';

interface YtAudioModalProps {
  onClose: () => void;
}

function probeMediaDuration(url: string, mode: DownloadMode): Promise<number> {
  return new Promise((resolve) => {
    const el = mode === 'video' ? document.createElement('video') : new Audio();
    el.preload = 'metadata';
    el.src = url;
    el.onloadedmetadata = () => {
      resolve(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 15);
    };
    el.onerror = () => resolve(15);
  });
}

export function YtAudioModal({ onClose }: YtAudioModalProps) {
  const { project, currentTime, addClip } = useTimelineStore();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<DownloadMode>('video');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [cookiesText, setCookiesText] = useState('');
  const [backendUrl, setBackendUrl] = useState('http://localhost:5000');
  const [status, setStatus] = useState<'idle' | 'downloading' | 'inserting' | 'done'>('idle');
  const [result, setResult] = useState<DownloadedMediaResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);

  const hasNative = hasAndroidDownloaderBridge() || isTauriDesktop();
  const platform = detectPlatform(query);
  const busy = status === 'downloading' || status === 'inserting';

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setQuery(text.trim());
    } catch {
      setError('Não foi possível acessar a área de transferência.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const targetTrackType = mode === 'video' ? 'video' : 'audio';
    const targetTrack = project.tracks.find((t) => t.type === targetTrackType && !t.locked);
    if (!targetTrack) {
      setError(mode === 'video' ? 'Trilha de vídeo bloqueada.' : 'Trilha de áudio bloqueada.');
      return;
    }

    setError(null);
    setErrorDetails(null);
    setResult(null);
    setStatus('downloading');

    try {
      const downloaded = await downloadFromUrl({
        queryOrUrl: query,
        mode,
        cookiesText,
        backendUrl: showAdvanced || !hasNative ? backendUrl : undefined,
      });
      setResult(downloaded);
      setStatus('inserting');
      const duration = await probeMediaDuration(downloaded.mediaUrl, mode);
      const trackEnd =
        mode === 'video'
          ? targetTrack.clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0)
          : currentTime;

      addClip(targetTrack.id, {
        sourceUrl: downloaded.mediaUrl,
        startTime: trackEnd,
        duration,
        trimStart: 0,
        speed: 1,
        keyframes: [],
      });
      setStatus('done');
    } catch (err) {
      console.error('[ImportarLink] Download failed:', err);
      setStatus('idle');
      const friendly = err instanceof Error ? err.message : 'Falha ao importar mídia do link.';
      setError(friendly);
      if (friendly.includes('403') || friendly.includes('Cookies') || friendly.includes('Cobalt')) {
        setShowAdvanced(true);
      }
      setErrorDetails(
        err instanceof DownloadError && err.technicalDetails
          ? err.technicalDetails
          : err instanceof Error
            ? err.stack ?? err.message
            : String(err),
      );
    }
  };

  return (
    <div
      onClick={(e) => {
        if (!busy && e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center md:p-4"
    >
      <div
        role="dialog"
        aria-label="Importar de Link"
        className="w-full max-w-md max-h-[82dvh] overflow-y-auto rounded-t-xl border border-white/[0.08] bg-[#16161a] px-4 pt-4 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-neutral-100 md:rounded-lg md:pb-4"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">Importar de Link</h2>
            {query.trim() && (
              <span className="rounded border border-white/[0.08] bg-[#1f1f24] px-1.5 py-0.5 text-[10px] font-medium text-[#3b82f6]">
                {platformLabel(platform)}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] text-neutral-300 disabled:opacity-40"
          >
            ✕
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-2.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cole link do YouTube, Instagram, TikTok..."
              className="min-h-[42px] flex-1 rounded border border-white/[0.08] bg-[#0f0f11] px-3 text-neutral-100 placeholder:text-neutral-500"
            />
            <button
              type="button"
              onClick={() => void handlePaste()}
              className="min-h-[42px] shrink-0 rounded border border-white/[0.08] bg-[#1f1f24] px-3 font-medium text-neutral-200 active:bg-neutral-700"
            >
              Colar
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode('video')}
              className={`min-h-[38px] rounded border font-medium ${
                mode === 'video'
                  ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
                  : 'border-white/[0.08] bg-[#1f1f24] text-neutral-300'
              }`}
            >
              Vídeo (MP4)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode('audio')}
              className={`min-h-[38px] rounded border font-medium ${
                mode === 'audio'
                  ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
                  : 'border-white/[0.08] bg-[#1f1f24] text-neutral-300'
              }`}
            >
              Áudio (M4A/MP3)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="self-start text-[11px] text-neutral-400 hover:text-neutral-200"
          >
            {showAdvanced ? '▾ Ocultar opções avançadas' : '▸ Opções avançadas (Cookies / API Cobalt)'}
          </button>

          {showAdvanced && (
            <div className="flex flex-col gap-2 rounded border border-white/[0.08] bg-[#0f0f11] p-2.5">
              <label className="flex flex-col gap-1 text-[11px] text-neutral-400">
                API Cobalt ou Backend yt-dlp (opcional)
                <input
                  type="url"
                  value={backendUrl}
                  onChange={(e) => setBackendUrl(e.target.value)}
                  placeholder="https://api.cobalt.tools ou http://localhost:5000"
                  className="min-h-[36px] rounded border border-white/[0.08] bg-[#16161a] px-2.5 text-neutral-200"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-neutral-400">
                Cookies Netscape (opcional, para vídeos com login)
                <textarea
                  rows={2}
                  value={cookiesText}
                  onChange={(e) => setCookiesText(e.target.value)}
                  placeholder="# Netscape HTTP Cookie File..."
                  className="rounded border border-white/[0.08] bg-[#16161a] p-2 font-mono text-[10px] text-neutral-200"
                />
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={!query.trim() || busy}
            className="min-h-[42px] rounded bg-[#3b82f6] px-3 font-semibold text-white disabled:opacity-40 active:bg-[#2563eb]"
          >
            {status === 'downloading'
              ? 'Baixando mídia...'
              : status === 'inserting'
                ? 'Adicionando à timeline...'
                : 'Buscar e Adicionar à Timeline'}
          </button>
        </form>

        {result && status === 'done' && (
          <div className="mt-3 rounded border border-white/[0.08] bg-[#0f0f11] p-2.5">
            <p className="truncate font-semibold text-neutral-100">{result.title}</p>
            <p className="text-[11px] text-emerald-400">
              Adicionado à trilha de {result.mode === 'video' ? 'vídeo' : 'áudio'} ({platformLabel(result.platform)})
            </p>
          </div>
        )}

        {error && (
          <div className="mt-2.5 rounded border border-rose-500/30 bg-rose-950/40 px-2.5 py-2 text-[11px] text-rose-200">
            <p>{error}</p>
            {errorDetails && (
              <details className="mt-1.5">
                <summary className="cursor-pointer text-[10px] font-medium text-rose-300 underline">
                  Ver detalhes técnicos
                </summary>
                <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap break-all rounded bg-black/40 p-1.5 font-mono text-[10px] text-rose-100">
                  {errorDetails}
                </pre>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
