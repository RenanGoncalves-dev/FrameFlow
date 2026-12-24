import { useEffect, useRef, useState } from 'react';
import { startVoiceRecording, type VoiceRecorderSession } from '../engine/audioRecorder';
import { MicIcon } from './Icons';

interface VoiceRecordButtonProps {
  busy: boolean;
  hasUnlockedAudioTrack: boolean;
  onBusyChange: (busy: boolean) => void;
  onBeforeStart: () => void;
  onError: (msg: string | null) => void;
  onRecorded: (objectUrl: string, duration: number) => void;
}

export function VoiceRecordButton({
  busy,
  hasUnlockedAudioTrack,
  onBusyChange,
  onBeforeStart,
  onError,
  onRecorded,
}: VoiceRecordButtonProps) {
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<VoiceRecorderSession | null>(null);

  useEffect(() => () => recorderRef.current?.cancel(), []);

  const handleToggle = async () => {
    onError(null);
    if (recording && recorderRef.current) {
      onBusyChange(true);
      try {
        const { objectUrl, duration } = await recorderRef.current.stop();
        recorderRef.current = null;
        setRecording(false);
        onRecorded(objectUrl, duration);
      } catch (err) {
        setRecording(false);
        onError(err instanceof Error ? err.message : 'Falha ao finalizar gravação.');
      } finally {
        onBusyChange(false);
      }
      return;
    }

    if (!hasUnlockedAudioTrack) {
      onError('Trilha de áudio bloqueada.');
      return;
    }

    onBeforeStart();
    try {
      recorderRef.current = await startVoiceRecording();
      setRecording(true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Microfone indisponível.');
    }
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void handleToggle()}
      aria-pressed={recording}
      className={`flex min-h-[34px] items-center gap-1.5 rounded-[2px] border px-2.5 text-[11px] font-semibold disabled:opacity-35 ${
        recording
          ? 'border-[#FF3B30] bg-[#FF3B30] text-white'
          : 'border-white/[0.09] bg-[#1A1C19] text-[#F2F3F0] hover:bg-[#242722]'
      }`}
    >
      <MicIcon width={13} height={13} />
      <span>{recording ? 'Parar' : 'Gravar'}</span>
    </button>
  );
}
