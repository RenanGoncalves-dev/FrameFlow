import { useRef, useState, type ChangeEvent } from 'react';
import { ensureMediaPermission } from '../engine/androidPermissions';

interface LocalAudioPickerProps {
  busy: boolean;
  onPicked: (objectUrl: string, duration: number) => void;
  onError: (msg: string | null) => void;
}

export function LocalAudioPicker({ busy, onPicked, onError }: LocalAudioPickerProps) {
  const [permissionDenied, setPermissionDenied] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleOpenPicker = async () => {
    onError(null);
    const granted = await ensureMediaPermission();
    if (!granted) {
      setPermissionDenied(true);
      return;
    }
    setPermissionDenied(false);
    inputRef.current?.click();
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio(objectUrl);
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 10;
      onPicked(objectUrl, dur);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      onError('Formato de áudio não suportado.');
    };
  };

  return (
    <>
      <input ref={inputRef} type="file" accept="audio/*" onChange={handleFileChange} className="hidden" />
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleOpenPicker()}
        className="min-h-[44px] w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 font-semibold text-neutral-100 disabled:opacity-40 active:bg-neutral-700"
      >
        Minha Biblioteca (Selecionar Áudio)
      </button>
      {permissionDenied && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-700/50 bg-amber-950/40 px-2.5 py-2 text-[11px] text-amber-200">
          <span>Acesso aos arquivos de mídia é necessário para importar áudios.</span>
          <button
            type="button"
            onClick={() => void handleOpenPicker()}
            className="min-h-[36px] shrink-0 rounded bg-amber-600 px-2.5 font-semibold text-white active:bg-amber-500"
          >
            Permitir Acesso
          </button>
        </div>
      )}
    </>
  );
}
