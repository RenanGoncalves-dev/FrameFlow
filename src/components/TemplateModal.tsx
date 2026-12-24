import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTimelineStore } from '../state/useTimelineStore';
import {
  exportTimelineAsTemplate,
  parseTemplateFile,
  type EditTemplate,
} from '../templates/templateSerializer';
import { CloseIcon } from './Icons';

interface TemplateModalProps {
  onClose: () => void;
}

export function TemplateModal({ onClose }: TemplateModalProps) {
  const { project, addClip } = useTimelineStore();
  const [templateName, setTemplateName] = useState('meu-template');
  const [pendingTemplate, setPendingTemplate] = useState<EditTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);

  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSaveTemplate = () => {
    setError(null);
    exportTimelineAsTemplate(project, templateName);
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const tpl = await parseTemplateFile(file);
      setPendingTemplate(tpl);
      videoInputRef.current?.click();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao ler template.');
    }
  };

  const handleFillVideos = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!pendingTemplate || files.length === 0) return;

    const videoTrack = project.tracks.find((t) => t.type === 'video' && !t.locked);
    const subTrack = project.tracks.find((t) => t.type === 'subtitle' && !t.locked);
    const videoSlots = pendingTemplate.slots.filter((s) => s.trackType === 'video');

    if (videoTrack) {
      videoSlots.forEach((slot, idx) => {
        const file = files[idx % files.length];
        const objectUrl = URL.createObjectURL(file);
        addClip(videoTrack.id, {
          sourceUrl: objectUrl,
          startTime: slot.startTime,
          duration: slot.duration,
          trimStart: 0,
          speed: slot.speed,
          keyframes: slot.keyframes,
          chromaKey: slot.chromaKey,
          colorAdjust: slot.colorAdjust,
          stabilized: slot.stabilized,
        });
      });
    }

    if (subTrack) {
      pendingTemplate.subtitles.forEach((sub) => {
        addClip(subTrack.id, {
          sourceUrl: '',
          startTime: sub.startTime,
          duration: sub.duration,
          trimStart: 0,
          speed: 1,
          keyframes: [],
          subtitleText: sub.subtitle.text,
          subtitle: sub.subtitle,
        });
      });
    }

    setPendingTemplate(null);
    onClose();
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 md:items-center md:p-4"
    >
      <div
        role="dialog"
        aria-label="Templates JSON"
        className="w-full max-w-sm border border-white/[0.09] bg-[#121311] p-4 pb-[max(1.25rem,var(--safe-bottom))] text-xs text-[#F2F3F0] md:pb-4"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider">Templates (.json)</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar templates"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#9A9E96] hover:text-[#F2F3F0]"
          >
            <CloseIcon width={14} height={14} />
          </button>
        </div>

        <input
          ref={jsonInputRef}
          type="file"
          accept=".json,application/json"
          onChange={(e) => void handleImportJson(e)}
          className="hidden"
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/*"
          multiple
          onChange={handleFillVideos}
          className="hidden"
        />

        <div className="mb-3 flex flex-col gap-2">
          <input
            type="text"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            placeholder="Nome do template"
            aria-label="Nome do template"
            className="min-h-[42px] rounded-[2px] border border-white/[0.09] bg-[#0B0C0A] px-3 text-[#F2F3F0]"
          />
          <button
            type="button"
            disabled={project.duration <= 0}
            onClick={handleSaveTemplate}
            className="min-h-[44px] rounded-[2px] bg-[#FFB800] px-3 font-bold text-[#0B0C0A] disabled:opacity-35"
          >
            Salvar timeline como JSON
          </button>
        </div>

        <div className="border-t border-white/[0.09] pt-3">
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="min-h-[44px] w-full rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-3 font-semibold text-[#F2F3F0] hover:bg-[#242722]"
          >
            Importar template (.json)
          </button>
          {pendingTemplate && (
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className="mt-2 min-h-[44px] w-full rounded-[2px] bg-[#FFB800] px-3 font-bold text-[#0B0C0A]"
            >
              Selecionar vídeos para &quot;{pendingTemplate.name}&quot;
            </button>
          )}
        </div>

        {error && <p className="mt-2 text-[#FF3B30]">{error}</p>}
      </div>
    </div>
  );
}
