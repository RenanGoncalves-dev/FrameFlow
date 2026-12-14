import type { Clip, Subtitle } from '../types/timeline';

export function sanitizeSubtitleText(raw: string): string {
  return raw.replace(/[<>]/g, '').replace(/[\u0000-\u001F\u007F]/g, ' ').slice(0, 160);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return `rgba(0,0,0,${alpha})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, alpha))})`;
}

export function renderSubtitles(canvas: HTMLCanvasElement, clips: Clip[]): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (const clip of clips) {
    const sub: Subtitle | undefined = clip.subtitle ?? (clip.subtitleText ? { text: clip.subtitleText } : undefined);
    if (!sub) continue;
    const text = sanitizeSubtitleText(sub.text).trim();
    if (!text) continue;

    const fontSize = Math.max(14, Math.min(72, sub.fontSize ?? 28));
    const fontFamily = sub.fontFamily ?? 'sans-serif';
    ctx.font = `600 ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxWidth = canvas.width * 0.86;
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (ctx.measureText(next).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);

    const lineHeight = fontSize * 1.25;
    const padX = 16;
    const padY = 10;
    const boxWidth = Math.min(
      canvas.width * 0.92,
      Math.max(...lines.map((l) => ctx.measureText(l).width)) + padX * 2,
    );
    const boxHeight = lines.length * lineHeight + padY * 2;
    const posY = Math.max(0.08, Math.min(0.92, sub.positionY ?? 0.82));
    const centerY = canvas.height * posY;
    const topY = centerY - boxHeight / 2;

    const bgAlpha = sub.backgroundOpacity ?? 0.7;
    if (bgAlpha > 0) {
      ctx.fillStyle = hexToRgba(sub.backgroundColor ?? '#000000', bgAlpha);
      ctx.beginPath();
      ctx.roundRect(canvas.width / 2 - boxWidth / 2, topY, boxWidth, boxHeight, 8);
      ctx.fill();
    }

    ctx.fillStyle = sub.color ?? '#ffffff';
    lines.forEach((line, idx) => {
      const y = topY + padY + lineHeight * (idx + 0.5);
      ctx.fillText(line, canvas.width / 2, y);
    });
  }
}
