import { useRef, type ChangeEvent } from 'react';
import { extractAudioFromVideo } from '../engine/audioExtractor';

interface VideoAudioExtractorTabProps {
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: (msg: string | null) => void;
  onExtracted: (objectUrl: string, duration: number) => void;
}

export function VideoAudioExtractorTab({
  busy,
  onBusyChange,
  onError,
  onExtracted,
}: VideoAudioExtractorTabProps) {
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const handleExtractFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    onBusyChange(true);
    onError(null);
    try {
      const { objectUrl, duration } = await extractAudioFromVideo(file);
      onExtracted(objectUrl, duration);
    } catch {
      onError('Não foi possível extrair áudio deste vídeo.');
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 py-4 text-center">
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        onChange={(e) => void handleExtractFile(e)}
        className="hidden"
      />
      <p className="text-neutral-400">
        Extraia a faixa de áudio de qualquer vídeo MP4/WebM direto para a trilha de áudio.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => videoInputRef.current?.click()}
        className="min-h-[44px] w-full rounded-lg bg-emerald-600 px-4 font-semibold text-white disabled:opacity-40 active:bg-emerald-500"
      >
        {busy ? 'Decodificando áudio...' : 'Selecionar Vídeo da Galeria'}
      </button>
    </div>
  );
}
