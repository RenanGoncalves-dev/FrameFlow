import { useEffect, useState } from 'react';
import { hasAndroidGalleryBridge, saveVideoToAndroidGallery } from '../engine/gallerySaver';
import {
  EXPORT_PRESETS,
  estimateExportSizeBytes,
  exportTimeline,
  type ExportPresetId,
} from '../engine/videoExporter';
import { useTimelineStore } from '../state/useTimelineStore';
import { CloseIcon } from './Icons';

interface ExportModalProps {
  onClose: () => void;
}

interface CompletedExport {
  blob: Blob;
  url: string;
  filename: string;
  sizeLabel: string;
  galleryLocation?: string;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function playCompletionFeedback(filename: string, sizeLabel: string): void {
  try {
    navigator.vibrate?.([80, 40, 80]);
  } catch {
    // Ignore unsupported vibrate
  }
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
    setTimeout(() => void ctx.close().catch(() => {}), 400);
  } catch {
    // Ignore audio context restriction
  }
  try {
    if (typeof Notification !== 'undefined') {
      const body = `${filename} (${sizeLabel}) pronto.`;
      if (Notification.permission === 'granted') {
        new Notification('FrameFlow', { body });
      } else if (Notification.permission === 'default') {
        void Notification.requestPermission().then((perm) => {
          if (perm === 'granted') new Notification('FrameFlow', { body });
        });
      }
    }
  } catch {
    // Ignore unsupported OS notification
  }
}

export function ExportModal({ onClose }: ExportModalProps) {
  const { project, setPlaying } = useTimelineStore();
  const [presetId, setPresetId] = useState<ExportPresetId>('fast');
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [etaSec, setEtaSec] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<CompletedExport | null>(null);

  const estimatedBytes = estimateExportSizeBytes(project.duration, presetId);

  const triggerDownload = (item: CompletedExport) => {
    const link = document.createElement('a');
    link.href = item.url;
    link.download = item.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleShare = async () => {
    if (!completed) return;
    try {
      const file = new File([completed.blob], completed.filename, { type: completed.blob.type || 'video/mp4' });
      if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: completed.filename });
        return;
      }
    } catch {
      // Fallback to standard download
    }
    triggerDownload(completed);
  };

  const handleClose = () => {
    if (completed) URL.revokeObjectURL(completed.url);
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleExport = async () => {
    setError(null);
    setPlaying(false);
    setIsExporting(true);
    setProgress(0);
    setElapsedSec(0);
    setEtaSec(null);
    try {
      const { blob, filename } = await exportTimeline({
        project,
        presetId,
        onProgress: (pct, elapsed, eta) => {
          setProgress(pct);
          setElapsedSec(elapsed);
          setEtaSec(eta);
        },
      });
      const url = URL.createObjectURL(blob);
      const sizeLabel = formatBytes(blob.size);
      let galleryLocation: string | undefined;

      if (hasAndroidGalleryBridge()) {
        const res = await saveVideoToAndroidGallery(blob, filename);
        if (res.saved) {
          galleryLocation = res.location;
        }
      } else {
        triggerDownload({ blob, url, filename, sizeLabel });
      }

      const item: CompletedExport = { blob, url, filename, sizeLabel, galleryLocation };
      setCompleted(item);
      playCompletionFeedback(filename, sizeLabel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao exportar vídeo.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (!isExporting && e.target === e.currentTarget) handleClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 md:items-center md:p-4"
    >
      <div
        role="dialog"
        aria-label="Exportar vídeo"
        className="w-full max-w-sm border border-white/[0.09] bg-[#121311] p-4 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:pb-4"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider">Exportar vídeo</h2>
          <button
            type="button"
            disabled={isExporting}
            onClick={handleClose}
            aria-label="Fechar exportação"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0] disabled:opacity-40"
          >
            <CloseIcon width={14} height={14} />
          </button>
        </div>

        {completed ? (
          <div className="flex flex-col gap-3">
            <div className="rounded-[2px] border border-[#FFB800]/40 bg-[#1A1C19] p-3">
              <p className="font-bold text-[#FFB800]">Exportação concluída</p>
              <p className="mt-1 truncate text-[11px] text-[#F2F3F0]">{completed.filename}</p>
              <p className="text-[11px] tabular-nums text-[#9A9E96]">{completed.sizeLabel}</p>
              {completed.galleryLocation && (
                <p className="mt-1 text-[11px] text-[#F2F3F0]">
                  Salvo em: {completed.galleryLocation}
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleShare()}
                className="min-h-[44px] flex-1 rounded-[2px] bg-[#FFB800] px-3 font-bold text-[#0B0C0A] hover:opacity-90"
              >
                Compartilhar
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-4 font-medium text-[#F2F3F0]"
              >
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-col gap-1.5">
              {(Object.keys(EXPORT_PRESETS) as ExportPresetId[]).map((id) => {
                const p = EXPORT_PRESETS[id];
                const active = presetId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setPresetId(id)}
                    className={`flex min-h-[44px] items-center justify-between rounded-[2px] border px-3 text-left disabled:opacity-50 ${
                      active
                        ? 'border-[#FFB800] bg-[#FFB800] font-bold text-[#0B0C0A]'
                        : 'border-white/[0.09] bg-[#1A1C19] text-[#F2F3F0] hover:bg-[#242722]'
                    }`}
                  >
                    <span>{p.label}</span>
                    <span className={`text-[10px] tabular-nums ${active ? 'text-[#0B0C0A]/80' : 'text-[#9A9E96]'}`}>
                      {p.description}
                    </span>
                  </button>
                );
              })}
            </div>

            {project.duration > 0 && !isExporting && (
              <p className="mb-3 text-[11px] tabular-nums text-[#9A9E96]">
                Tamanho estimado: ~{formatBytes(estimatedBytes)} ({project.duration.toFixed(1)}s)
              </p>
            )}

            {isExporting && (
              <div className="mb-4">
                <div className="mb-1 flex justify-between tabular-nums text-[#9A9E96]">
                  <span>
                    Renderizando ({elapsedSec.toFixed(0)}s
                    {etaSec !== null ? ` · ~${Math.ceil(etaSec)}s rest.` : ''})
                  </span>
                  <span className="text-[#FFB800]">{progress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden bg-[#1A1C19]">
                  <div
                    style={{ width: `${progress}%` }}
                    className="h-full bg-[#FFB800] transition-all"
                  />
                </div>
              </div>
            )}

            {error && <p className="mb-3 text-[#FF3B30]">{error}</p>}

            <button
              type="button"
              disabled={isExporting || project.duration <= 0}
              onClick={() => void handleExport()}
              className="min-h-[44px] w-full rounded-[2px] bg-[#FFB800] font-bold text-[#0B0C0A] hover:opacity-90 disabled:opacity-35"
            >
              {isExporting ? `Exportando (${progress}%)` : 'Exportar'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
