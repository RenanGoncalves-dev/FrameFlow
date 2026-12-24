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
      <p className="text-[#9A9E96]">
        Puxe o áudio de um vídeo MP4 ou WebM direto para a faixa AUD.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => videoInputRef.current?.click()}
        className="min-h-[44px] w-full rounded-[2px] bg-[#FFB800] px-4 font-bold text-[#0B0C0A] disabled:opacity-35"
      >
        {busy ? 'Extraindo áudio...' : 'Selecionar vídeo'}
      </button>
    </div>
  );
}
