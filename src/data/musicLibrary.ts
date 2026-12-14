import { encodeWavBlob } from '../engine/audioExtractor';

export type MusicCategory = 'Beats' | 'Lo-Fi' | 'SFX';

export interface MusicTrack {
  id: string;
  title: string;
  category: MusicCategory;
  duration: number;
  url: string;
  bpm: number;
}

export const MUSIC_LIBRARY: MusicTrack[] = [
  { id: 'beat-1', title: 'Urban Pulse', category: 'Beats', duration: 8, url: '/audio/urban-pulse.mp3', bpm: 120 },
  { id: 'beat-2', title: 'Night Drive', category: 'Beats', duration: 8, url: '/audio/night-drive.mp3', bpm: 128 },
  { id: 'lofi-1', title: 'Rainy Coffee', category: 'Lo-Fi', duration: 10, url: '/audio/rainy-coffee.mp3', bpm: 78 },
  { id: 'lofi-2', title: 'Warm Tape', category: 'Lo-Fi', duration: 10, url: '/audio/warm-tape.mp3', bpm: 84 },
  { id: 'sfx-1', title: 'Whoosh Impact', category: 'SFX', duration: 2, url: '/audio/whoosh-impact.mp3', bpm: 100 },
  { id: 'sfx-2', title: 'Pop Transition', category: 'SFX', duration: 1.5, url: '/audio/pop-transition.mp3', bpm: 110 },
];

export async function resolveTrackAudioUrl(track: MusicTrack): Promise<string> {
  try {
    const res = await fetch(track.url, { method: 'HEAD' });
    const ct = res.headers.get('content-type') ?? '';
    if (res.ok && ct.startsWith('audio/')) return track.url;
  } catch {
    // Fallback to synthesized local WAV
  }

  const sampleRate = 22050;
  const length = Math.floor(sampleRate * track.duration);
  const offline = new OfflineAudioContext(1, length, sampleRate);
  const osc = offline.createOscillator();
  const gain = offline.createGain();

  const baseFreq = track.category === 'Beats' ? 110 : track.category === 'Lo-Fi' ? 220 : 440;
  osc.type = track.category === 'SFX' ? 'sine' : 'triangle';
  osc.frequency.setValueAtTime(baseFreq, 0);

  const beatInterval = 60 / Math.max(60, track.bpm);
  for (let t = 0; t < track.duration; t += beatInterval) {
    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.02, Math.min(track.duration, t + beatInterval * 0.8));
    if (track.category === 'SFX') {
      osc.frequency.exponentialRampToValueAtTime(120, Math.min(track.duration, t + 0.4));
    }
  }

  osc.connect(gain).connect(offline.destination);
  osc.start(0);
  osc.stop(track.duration);

  const rendered = await offline.startRendering();
  return URL.createObjectURL(encodeWavBlob(rendered));
}

export function playSynthFallback(track: MusicTrack, onEnded: () => void): () => void {
  const ctx = new AudioContext();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const previewDur = Math.min(4, track.duration);

  osc.type = track.category === 'SFX' ? 'sine' : 'triangle';
  osc.frequency.setValueAtTime(track.category === 'Beats' ? 110 : track.category === 'Lo-Fi' ? 220 : 440, ctx.currentTime);
  gain.gain.setValueAtTime(0.18, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + previewDur);

  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + previewDur);
  osc.onended = () => {
    void ctx.close();
    onEnded();
  };

  return () => {
    try { osc.stop(); } catch { /* already stopped */ }
    void ctx.close();
  };
}
