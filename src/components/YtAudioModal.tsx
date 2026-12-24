import { useEffect, useState, type FormEvent } from 'react';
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
import { CloseIcon } from './Icons';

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setQuery(text.trim());
    } catch {
      setError('Não foi possível ler a área de transferência.');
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 md:items-center md:p-4"
    >
      <div
        role="dialog"
        aria-label="Importar de link"
        className="w-full max-w-md max-h-[82dvh] overflow-y-auto border border-white/[0.09] bg-[#121311] px-4 pt-4 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:pb-4"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider">Importar de link</h2>
            {query.trim() && (
              <span className="rounded-[2px] border border-[#FFB800]/50 bg-[#1A1C19] px-1.5 py-0.5 text-[10px] font-medium text-[#FFB800]">
                {platformLabel(platform)}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Fechar importar link"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0] disabled:opacity-40"
          >
            <CloseIcon width={14} height={14} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-2.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="YouTube, Instagram ou TikTok"
              aria-label="Link ou termo de busca"
              className="min-h-[42px] flex-1 rounded-[2px] border border-white/[0.09] bg-[#0B0C0A] px-3 text-[#F2F3F0] placeholder:text-[#9A9E96]"
            />
            <button
              type="button"
              onClick={() => void handlePaste()}
              className="min-h-[42px] shrink-0 rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-3 font-medium text-[#F2F3F0] hover:bg-[#242722]"
            >
              Colar
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode('video')}
              className={`min-h-[40px] rounded-[2px] border font-medium ${
                mode === 'video'
                  ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                  : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
              }`}
            >
              Vídeo (MP4)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode('audio')}
              className={`min-h-[40px] rounded-[2px] border font-medium ${
                mode === 'audio'
                  ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                  : 'border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]'
              }`}
            >
              Áudio (M4A)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="self-start text-[11px] text-[#9A9E96] hover:text-[#F2F3F0]"
          >
            {showAdvanced ? 'Ocultar opções avançadas' : 'Opções avançadas (cookies / servidor)'}
          </button>

          {showAdvanced && (
            <div className="flex flex-col gap-2 rounded-[2px] border border-white/[0.09] bg-[#0B0C0A] p-2.5">
              <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
                Servidor Cobalt ou yt-dlp (opcional)
                <input
                  type="url"
                  value={backendUrl}
                  onChange={(e) => setBackendUrl(e.target.value)}
                  placeholder="https://api.cobalt.tools"
                  className="min-h-[38px] rounded-[2px] border border-white/[0.09] bg-[#121311] px-2.5 text-[#F2F3F0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#9A9E96]">
                Cookies Netscape (opcional)
                <textarea
                  rows={2}
                  value={cookiesText}
                  onChange={(e) => setCookiesText(e.target.value)}
                  placeholder="# Netscape HTTP Cookie File..."
                  className="rounded-[2px] border border-white/[0.09] bg-[#121311] p-2 text-[10px] text-[#F2F3F0]"
                />
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={!query.trim() || busy}
            className="min-h-[44px] rounded-[2px] bg-[#FFB800] px-3 font-bold text-[#0B0C0A] hover:opacity-90 disabled:opacity-35"
          >
            {status === 'downloading'
              ? 'Baixando mídia...'
              : status === 'inserting'
                ? 'Adicionando à timeline...'
                : 'Baixar e adicionar'}
          </button>
        </form>

        {result && status === 'done' && (
          <div className="mt-3 rounded-[2px] border border-[#FFB800]/40 bg-[#0B0C0A] p-2.5">
            <p className="truncate font-bold text-[#F2F3F0]">{result.title}</p>
            <p className="text-[11px] text-[#FFB800]">
              Adicionado à trilha de {result.mode === 'video' ? 'vídeo' : 'áudio'} ({platformLabel(result.platform)})
            </p>
          </div>
        )}

        {error && (
          <div className="mt-2.5 rounded-[2px] border border-[#FF3B30]/40 bg-[#FF3B30]/10 px-2.5 py-2 text-[11px] text-[#F2F3F0]">
            <p>{error}</p>
            {errorDetails && (
              <details className="mt-1.5">
                <summary className="cursor-pointer text-[10px] font-medium text-[#9A9E96] underline">
                  Detalhes técnicos
                </summary>
                <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap break-all bg-[#0B0C0A] p-1.5 text-[10px] text-[#F2F3F0]">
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
