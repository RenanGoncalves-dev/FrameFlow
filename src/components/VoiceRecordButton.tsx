import { useEffect, useRef, useState } from 'react';
import { startVoiceRecording, type VoiceRecorderSession } from '../engine/audioRecorder';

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
      className={`flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 font-semibold text-white disabled:opacity-40 ${
        recording ? 'bg-rose-600 active:bg-rose-500' : 'bg-indigo-600 active:bg-indigo-500'
      }`}
    >
      <span className={`h-2 w-2 rounded-full ${recording ? 'animate-pulse bg-white' : 'bg-rose-300'}`} />
      {recording ? 'Parar' : 'Gravar Voz'}
    </button>
  );
}
