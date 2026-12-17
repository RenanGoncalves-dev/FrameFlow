import { useState } from 'react';
import { generateSubtitlesForClip, type AutoSubtitleProgress } from '../engine/autoSubtitle';
import { useTimelineStore } from '../state/useTimelineStore';
import type { Clip } from '../types/timeline';

interface AutoSubtitlePanelProps {
  selectedClip: Clip | undefined;
}

const STAGE_LABEL: Record<AutoSubtitleProgress['stage'], string> = {
  idle: '',
  extracting: 'Extraindo áudio 16kHz...',
  downloading: 'Baixando modelo Whisper...',
  transcribing: 'Transcrevendo fala...',
  done: 'Legendas geradas!',
  error: 'Erro na transcrição',
};

export function AutoSubtitlePanel({ selectedClip }: AutoSubtitlePanelProps) {
  const { project, currentTime, addClip, selectClip } = useTimelineStore();
  const [language, setLanguage] = useState<'pt' | 'en'>('pt');
  const [progress, setProgress] = useState<AutoSubtitleProgress>({ stage: 'idle', percent: 0 });
  const [error, setError] = useState<string | null>(null);

  const subtitleTrack = project.tracks.find((t) => t.type === 'subtitle' && !t.locked);
  const busy = progress.stage === 'extracting' || progress.stage === 'downloading' || progress.stage === 'transcribing';

  const resolveTargetClip = (): Clip | undefined => {
    if (selectedClip?.sourceUrl) return selectedClip;
    for (const track of project.tracks) {
      if (track.type === 'subtitle') continue;
      const atPlayhead = track.clips.find(
        (c) => c.sourceUrl && currentTime >= c.startTime && currentTime < c.startTime + c.duration,
      );
      if (atPlayhead) return atPlayhead;
    }
    return project.tracks
      .filter((t) => t.type !== 'subtitle')
      .flatMap((t) => t.clips)
      .find((c) => Boolean(c.sourceUrl));
  };

  const handleGenerate = async () => {
    if (!subtitleTrack) {
      setError('Trilha de legendas bloqueada.');
      return;
    }
    const target = resolveTargetClip();
    if (!target) {
      setError('Adicione um clipe de vídeo ou áudio primeiro.');
      return;
    }

    setError(null);
    try {
      const clips = await generateSubtitlesForClip(target, language, setProgress);
      if (clips.length === 0) {
        setError('Nenhuma fala detectada no trecho.');
        setProgress({ stage: 'idle', percent: 0 });
        return;
      }
      let firstId: string | null = null;
      for (const c of clips) {
        const id = crypto.randomUUID();
        if (!firstId) firstId = id;
        addClip(subtitleTrack.id, { ...c, id });
      }
      if (firstId) selectClip(firstId);
    } catch (err) {
      setProgress({ stage: 'error', percent: 0 });
      setError(err instanceof Error ? err.message : 'Falha ao gerar legendas.');
    }
  };

  return (
    <div className="mb-2.5 flex flex-col gap-1.5 rounded-lg border border-neutral-800 bg-neutral-950 p-2">
      <div className="flex items-center gap-2">
        <select
          value={language}
          disabled={busy}
          onChange={(e) => setLanguage(e.target.value as 'pt' | 'en')}
          aria-label="Idioma da transcrição"
          className="min-h-[44px] rounded-md border border-neutral-700 bg-neutral-900 px-2 text-neutral-100"
        >
          <option value="pt">PT</option>
          <option value="en">EN</option>
        </select>
        <button
          type="button"
          disabled={busy || !subtitleTrack}
          onClick={() => void handleGenerate()}
          className="min-h-[44px] flex-1 rounded-md bg-indigo-600 px-3 font-semibold text-white disabled:opacity-40 active:bg-indigo-500"
        >
          {busy ? STAGE_LABEL[progress.stage] : 'Gerar Legendas (IA Local)'}
        </button>
      </div>

      {busy && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
          <div
            className="h-full bg-indigo-500 transition-all duration-200"
            style={{ width: `${Math.max(5, progress.percent)}%` }}
          />
        </div>
      )}
      {progress.stage === 'done' && !error && (
        <p className="text-[11px] text-emerald-400">{STAGE_LABEL.done}</p>
      )}
      {error && <p className="text-[11px] text-rose-400">{error}</p>}
    </div>
  );
}
