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
        className="min-h-[42px] w-full rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-3 font-semibold text-[#F2F3F0] hover:bg-[#242722] disabled:opacity-35"
      >
        Selecionar áudio do dispositivo
      </button>
      {permissionDenied && (
        <div className="flex items-center justify-between gap-2 rounded-[2px] border border-[#FFB800]/50 bg-[#1A1C19] px-2.5 py-2 text-[11px] text-[#F2F3F0]">
          <span>Libere o acesso aos arquivos para importar áudios.</span>
          <button
            type="button"
            onClick={() => void handleOpenPicker()}
            className="min-h-[34px] shrink-0 rounded-[2px] bg-[#FFB800] px-2.5 font-bold text-[#0B0C0A]"
          >
            Permitir
          </button>
        </div>
      )}
    </>
  );
}
