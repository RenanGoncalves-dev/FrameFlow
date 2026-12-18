import { useRef, useState, type ChangeEvent } from 'react';
import { useTimelineStore } from '../state/useTimelineStore';
import {
  exportTimelineAsTemplate,
  parseTemplateFile,
  type EditTemplate,
} from '../templates/templateSerializer';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-sm rounded-lg border border-white/[0.08] bg-[#16161a] p-4 text-xs text-neutral-100">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Templates (.json)</h2>
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded border border-white/[0.08] bg-[#1f1f24] px-2.5 text-[11px] text-neutral-300 active:text-white"
          >
            Fechar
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
            className="min-h-[44px] rounded-lg border border-neutral-700 bg-neutral-950 px-3 text-neutral-100"
          />
          <button
            type="button"
            disabled={project.duration <= 0}
            onClick={handleSaveTemplate}
            className="min-h-[44px] rounded-lg bg-indigo-600 px-3 font-semibold text-white disabled:opacity-40 active:bg-indigo-500"
          >
            Salvar Timeline como Template (.json)
          </button>
        </div>

        <div className="border-t border-neutral-800 pt-3">
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="min-h-[44px] w-full rounded-lg bg-neutral-800 px-3 font-semibold text-neutral-100 active:bg-neutral-700"
          >
            Importar Template (.json)
          </button>
          {pendingTemplate && (
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className="mt-2 min-h-[44px] w-full rounded-lg bg-amber-600 px-3 font-semibold text-white active:bg-amber-500"
            >
              Selecionar vídeos para &quot;{pendingTemplate.name}&quot;
            </button>
          )}
        </div>

        {error && <p className="mt-2 text-rose-400">{error}</p>}
      </div>
    </div>
  );
}
