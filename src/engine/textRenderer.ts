import type { Clip } from '../types/timeline';
import { sanitizeSubtitleText } from './subtitleRenderer';

export function renderFreeTexts(canvas: HTMLCanvasElement, clips: Clip[]): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (const clip of clips) {
    const ft = clip.freeText;
    if (!ft) continue;
    const raw = sanitizeSubtitleText(ft.text).trim();
    if (!raw) continue;
    const text = ft.style === 'meme' ? raw.toUpperCase() : raw;

    const scale = canvas.width / 540;
    const fontSize = Math.round(Math.max(14, Math.min(84, ft.fontSize)) * scale);
    const fontFamily =
      ft.style === 'meme' ? 'Impact, "Arial Black", sans-serif' : 'system-ui, sans-serif';

    ctx.save();
    ctx.font = `800 ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const cx = Math.max(0.08, Math.min(0.92, ft.x)) * canvas.width;
    const cy = Math.max(0.08, Math.min(0.92, ft.y)) * canvas.height;

    const maxWidth = canvas.width * 0.88;
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const next = current ? `${current} ${w}` : w;
      if (ctx.measureText(next).width > maxWidth && current) {
        lines.push(current);
        current = w;
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);

    const lineHeight = fontSize * 1.18;
    const totalHeight = lines.length * lineHeight;
    const startY = cy - totalHeight / 2 + lineHeight / 2;

    if (ft.style === 'box') {
      const padX = 14 * scale;
      const padY = 8 * scale;
      const boxW = Math.min(
        canvas.width * 0.92,
        Math.max(...lines.map((l) => ctx.measureText(l).width)) + padX * 2,
      );
      const boxH = totalHeight + padY * 2;
      ctx.fillStyle = ft.backgroundColor === 'transparent' ? '#ef4444' : ft.backgroundColor;
      ctx.beginPath();
      ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 6 * scale);
      ctx.fill();
    }

    if (ft.style === 'neon') {
      ctx.shadowColor = ft.strokeColor || '#38bdf8';
      ctx.shadowBlur = 16 * scale;
    }

    lines.forEach((line, idx) => {
      const y = startY + idx * lineHeight;
      if (ft.style === 'meme' || ft.style === 'default') {
        ctx.lineJoin = 'round';
        ctx.lineWidth = (ft.style === 'meme' ? 6 : 3) * scale;
        ctx.strokeStyle = ft.strokeColor || '#000000';
        ctx.strokeText(line, cx, y);
      }
      ctx.fillStyle = ft.color || '#ffffff';
      ctx.fillText(line, cx, y);
    });
    ctx.restore();
  }
}
