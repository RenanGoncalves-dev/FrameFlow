import { useEffect, useRef, useState } from 'react';

interface AudioWaveformProps {
  clipId: string;
  sourceUrl: string;
  width: number;
}

const PEAK_CACHE = new Map<string, number[]>();
const BUCKET_COUNT = 48;

function extractPeaks(buffer: AudioBuffer): number[] {
  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / BUCKET_COUNT));
  const peaks: number[] = [];
  for (let i = 0; i < BUCKET_COUNT; i++) {
    const start = i * step;
    const end = Math.min(data.length, start + step);
    let max = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(data[j]);
      if (abs > max) max = abs;
    }
    peaks.push(max);
  }
  const top = Math.max(0.01, ...peaks);
  return peaks.map((p) => p / top);
}

export function AudioWaveform({ clipId, sourceUrl, width }: AudioWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [peaks, setPeaks] = useState<number[] | null>(() => PEAK_CACHE.get(clipId) ?? null);

  useEffect(() => {
    if (!sourceUrl || PEAK_CACHE.has(clipId)) {
      setPeaks(PEAK_CACHE.get(clipId) ?? null);
      return;
    }

    let cancelled = false;
    const audioCtx = new AudioContext();
    void fetch(sourceUrl)
      .then((res) => res.arrayBuffer())
      .then((buf) => audioCtx.decodeAudioData(buf))
      .then((decoded) => {
        const computed = extractPeaks(decoded);
        PEAK_CACHE.set(clipId, computed);
        if (!cancelled) setPeaks(computed);
      })
      .catch(() => {})
      .finally(() => void audioCtx.close());

    return () => {
      cancelled = true;
    };
  }, [clipId, sourceUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const h = canvas.height;
    const w = canvas.width;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';

    const barW = Math.max(1, w / peaks.length - 1);
    peaks.forEach((amp, i) => {
      const barH = Math.max(2, amp * (h - 6));
      const x = (i / peaks.length) * w;
      const y = (h - barH) / 2;
      ctx.fillRect(x, y, barW, barH);
    });
  }, [peaks, width]);

  return (
    <canvas
      ref={canvasRef}
      width={Math.max(32, Math.round(width))}
      height={40}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
