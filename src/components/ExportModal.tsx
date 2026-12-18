import { useState } from 'react';
import { hasAndroidGalleryBridge, saveVideoToAndroidGallery } from '../engine/gallerySaver';
import {
  EXPORT_PRESETS,
  estimateExportSizeBytes,
  exportTimeline,
  type ExportPresetId,
} from '../engine/videoExporter';
import { useTimelineStore } from '../state/useTimelineStore';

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
        new Notification('FrameFlow — Exportação concluída!', { body });
      } else if (Notification.permission === 'default') {
        void Notification.requestPermission().then((perm) => {
          if (perm === 'granted') new Notification('FrameFlow — Exportação concluída!', { body });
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-sm rounded-lg border border-white/[0.08] bg-[#16161a] p-4 pb-[max(1rem,var(--safe-bottom))] text-xs text-neutral-100">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Exportar Vídeo</h2>
          <button
            type="button"
            disabled={isExporting}
            onClick={handleClose}
            className="h-8 rounded border border-white/[0.08] bg-[#1f1f24] px-2.5 text-[11px] text-neutral-300 disabled:opacity-40"
          >
            Fechar
          </button>
        </div>

        {completed ? (
          <div className="flex flex-col gap-3">
            <div className="rounded border border-emerald-500/30 bg-emerald-950/30 p-3">
              <p className="font-semibold text-emerald-300">Exportação concluída!</p>
              <p className="mt-1 truncate font-mono text-[11px] text-neutral-200">{completed.filename}</p>
              <p className="text-[11px] text-neutral-400">Tamanho: {completed.sizeLabel}</p>
              {completed.galleryLocation && (
                <p className="mt-1 text-[11px] text-emerald-400">
                  Salvo em: {completed.galleryLocation}
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleShare()}
                className="min-h-[40px] flex-1 rounded bg-[#3b82f6] px-3 font-semibold text-white active:bg-[#2563eb]"
              >
                Compartilhar / Salvar em...
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[40px] rounded border border-white/[0.08] bg-[#1f1f24] px-4 font-medium text-neutral-200"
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
                    className={`flex min-h-[42px] items-center justify-between rounded border px-3 text-left disabled:opacity-50 ${
                      active
                        ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
                        : 'border-white/[0.08] bg-[#1f1f24] text-neutral-300'
                    }`}
                  >
                    <span className="font-semibold">{p.label}</span>
                    <span className="font-mono text-[10px] text-neutral-400">{p.description}</span>
                  </button>
                );
              })}
            </div>

            {project.duration > 0 && !isExporting && (
              <p className="mb-3 font-mono text-[11px] text-neutral-400">
                Estimativa: ~{formatBytes(estimatedBytes)} ({project.duration.toFixed(1)}s)
              </p>
            )}

            {isExporting && (
              <div className="mb-4">
                <div className="mb-1 flex justify-between text-neutral-300">
                  <span>
                    Renderizando... ({elapsedSec.toFixed(0)}s
                    {etaSec !== null ? ` · ~${Math.ceil(etaSec)}s rest.` : ''})
                  </span>
                  <span className="font-mono">{progress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1f1f24]">
                  <div
                    style={{ width: `${progress}%` }}
                    className="h-full bg-[#3b82f6] transition-all"
                  />
                </div>
              </div>
            )}

            {error && <p className="mb-3 text-rose-400">{error}</p>}

            <button
              type="button"
              disabled={isExporting || project.duration <= 0}
              onClick={() => void handleExport()}
              className="min-h-[42px] w-full rounded bg-[#3b82f6] font-semibold text-white disabled:opacity-40 active:bg-[#2563eb]"
            >
              {isExporting ? `Exportando (${progress}%)...` : 'Iniciar Exportação'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
