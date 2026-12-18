import { useState } from 'react';
import { exportTimeline, type ExportResolution } from '../engine/videoExporter';
import { useTimelineStore } from '../state/useTimelineStore';

interface ExportModalProps {
  onClose: () => void;
}

export function ExportModal({ onClose }: ExportModalProps) {
  const { project, setPlaying } = useTimelineStore();
  const [resolution, setResolution] = useState<ExportResolution>('720p');
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async () => {
    setError(null);
    setPlaying(false);
    setIsExporting(true);
    setProgress(0);
    try {
      const { blob, filename } = await exportTimeline({
        project,
        resolution,
        onProgress: setProgress,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao exportar vídeo.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-sm rounded-lg border border-white/[0.08] bg-[#16161a] p-4 text-xs text-neutral-100">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Exportar Vídeo</h2>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="h-8 rounded border border-white/[0.08] bg-[#1f1f24] px-2.5 text-[11px] text-neutral-300 disabled:opacity-40"
          >
            Fechar
          </button>
        </div>

        <div className="mb-4 flex gap-2">
          {(['720p', '1080p'] as const).map((res) => (
            <button
              key={res}
              type="button"
              disabled={isExporting}
              onClick={() => setResolution(res)}
              className={`min-h-[40px] flex-1 rounded border font-semibold disabled:opacity-50 ${
                resolution === res
                  ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
                  : 'border-white/[0.08] bg-[#1f1f24] text-neutral-300'
              }`}
            >
              {res}
            </button>
          ))}
        </div>

        {isExporting && (
          <div className="mb-4">
            <div className="mb-1 flex justify-between text-neutral-300">
              <span>Renderizando localmente...</span>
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
      </div>
    </div>
  );
}
