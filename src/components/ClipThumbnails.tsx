import { useEffect, useState } from 'react';

interface ClipThumbnailsProps {
  clipId: string;
  sourceUrl: string;
  duration: number;
}

const THUMB_CACHE = new Map<string, string[]>();

async function extractLightThumbs(sourceUrl: string, duration: number): Promise<string[]> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.crossOrigin = 'anonymous';
    video.src = sourceUrl;

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 36;
    const ctx = canvas.getContext('2d');

    const times = [0.1, Math.max(0.2, duration * 0.5)];
    const out: string[] = [];
    let idx = 0;
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeAttribute('src');
      video.load();
      resolve(out);
    };

    const timer = setTimeout(finish, 4000);

    video.onloadedmetadata = () => {
      video.currentTime = Math.min(times[0], Math.max(0, (video.duration || duration) - 0.1));
    };

    video.onseeked = () => {
      if (ctx && video.videoWidth > 0) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        out.push(canvas.toDataURL('image/jpeg', 0.5));
      }
      idx += 1;
      if (idx >= times.length) {
        clearTimeout(timer);
        finish();
      } else {
        video.currentTime = Math.min(times[idx], Math.max(0, (video.duration || duration) - 0.1));
      }
    };

    video.onerror = () => {
      clearTimeout(timer);
      finish();
    };
  });
}

export function ClipThumbnails({ clipId, sourceUrl, duration }: ClipThumbnailsProps) {
  const [thumbs, setThumbs] = useState<string[]>(() => THUMB_CACHE.get(clipId) ?? []);

  useEffect(() => {
    if (!sourceUrl || THUMB_CACHE.has(clipId)) {
      setThumbs(THUMB_CACHE.get(clipId) ?? []);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void extractLightThumbs(sourceUrl, duration).then((list) => {
        THUMB_CACHE.set(clipId, list);
        if (active) setThumbs(list);
      });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [clipId, sourceUrl, duration]);

  if (thumbs.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 flex overflow-hidden opacity-35">
      {thumbs.map((src, i) => (
        <img key={i} src={src} alt="" className="h-full flex-1 object-cover" />
      ))}
    </div>
  );
}
