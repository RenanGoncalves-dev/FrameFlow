export interface RecordedVoice {
  blob: Blob;
  objectUrl: string;
  duration: number;
}

export interface VoiceRecorderSession {
  stop: () => Promise<RecordedVoice>;
  cancel: () => void;
}

function pickAudioMimeType(): string | undefined {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  return candidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m));
}

export async function startVoiceRecording(): Promise<VoiceRecorderSession> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Gravação de áudio não suportada neste navegador.');
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch {
    throw new Error('Permissão de microfone negada ou indisponível.');
  }

  const audioCtx = new AudioContext();
  const source = audioCtx.createMediaStreamSource(stream);

  const highpass = audioCtx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 85;

  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.knee.value = 12;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.25;

  const dest = audioCtx.createMediaStreamDestination();
  source.connect(highpass).connect(compressor).connect(dest);

  const mimeType = pickAudioMimeType();
  const recorder = new MediaRecorder(dest.stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const startedAt = performance.now();
  recorder.start(200);

  const cleanup = () => {
    stream.getTracks().forEach((t) => t.stop());
    dest.stream.getTracks().forEach((t) => t.stop());
    void audioCtx.close();
  };

  return {
    stop: () =>
      new Promise<RecordedVoice>((resolve, reject) => {
        if (recorder.state === 'inactive') {
          cleanup();
          reject(new Error('Gravação já encerrada.'));
          return;
        }
        recorder.onstop = () => {
          const duration = Math.max(0.2, (performance.now() - startedAt) / 1000);
          const blob = new Blob(chunks, { type: mimeType ?? 'audio/webm' });
          cleanup();
          resolve({ blob, objectUrl: URL.createObjectURL(blob), duration });
        };
        recorder.onerror = () => {
          cleanup();
          reject(new Error('Erro durante a gravação de voz.'));
        };
        recorder.stop();
      }),
    cancel: () => {
      if (recorder.state !== 'inactive') {
        recorder.onstop = null;
        recorder.stop();
      }
      cleanup();
    },
  };
}
