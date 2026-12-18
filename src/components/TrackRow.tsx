import { useRef, type PointerEvent } from 'react';
import type { Clip, Track } from '../types/timeline';
import { AudioWaveform } from './AudioWaveform';
import { ClipThumbnails } from './ClipThumbnails';

interface TrackRowProps {
  track: Track;
  pxPerSecond: number;
  selectedClipId: string | null;
  onSelectClip: (clipId: string) => void;
  onUpdateClip: (clipId: string, patch: Partial<Clip>) => void;
  onSnapStart: (clipId: string, rawStart: number, duration: number) => number;
  onToggleMute: (trackId: string) => void;
  onToggleLock: (trackId: string) => void;
  onOpenTransition?: () => void;
}

const TRACK_COLORS: Record<Track['type'], string> = {
  video: 'bg-[#1f2937] border-[#3b82f6]/50',
  overlay: 'bg-[#1b2838] border-sky-500/40',
  audio: 'bg-[#162822] border-emerald-500/40',
  text: 'bg-[#2a1f33] border-purple-500/40',
  subtitle: 'bg-[#292218] border-amber-500/40',
};

const TRACK_LABELS: Record<Track['type'], string> = {
  video: 'VID',
  overlay: 'IMG',
  audio: 'AUD',
  text: 'TXT',
  subtitle: 'SUB',
};

export function TrackRow({
  track,
  pxPerSecond,
  selectedClipId,
  onSelectClip,
  onUpdateClip,
  onSnapStart,
  onToggleMute,
  onToggleLock,
  onOpenTransition,
}: TrackRowProps) {
  const dragRef = useRef<{ clipId: string; mode: 'move' | 'resize'; startX: number; origStart: number; origDur: number } | null>(null);

  const startDrag = (e: PointerEvent<HTMLElement>, clip: Clip, mode: 'move' | 'resize') => {
    e.stopPropagation();
    onSelectClip(clip.id);
    if (track.locked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { clipId: clip.id, mode, startX: e.clientX, origStart: clip.startTime, origDur: clip.duration };
  };

  const onMoveDrag = (e: PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || track.locked) return;
    const dxSec = (e.clientX - d.startX) / pxPerSecond;
    if (d.mode === 'move') {
      const rawStart = Math.max(0, Number((d.origStart + dxSec).toFixed(2)));
      onUpdateClip(d.clipId, { startTime: onSnapStart(d.clipId, rawStart, d.origDur) });
    } else {
      onUpdateClip(d.clipId, { duration: Math.max(0.4, Number((d.origDur + dxSec).toFixed(2))) });
    }
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  return (
    <div className="flex h-12 items-center border-b border-white/[0.08] bg-[#0f0f11] sm:h-14">
      <div className="sticky left-0 z-10 flex h-full w-20 shrink-0 items-center justify-between border-r border-white/[0.08] bg-[#16161a] px-1.5 sm:w-24">
        <span className="text-[10px] font-semibold tracking-wider text-neutral-400">{TRACK_LABELS[track.type]}</span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onToggleMute(track.id)}
            aria-label="Silenciar trilha"
            className={`flex min-h-[38px] min-w-[26px] items-center justify-center rounded text-[10px] font-bold sm:min-h-[44px] sm:min-w-[28px] ${
              track.muted ? 'text-rose-400' : 'text-neutral-400'
            }`}
          >
            M
          </button>
          <button
            type="button"
            onClick={() => onToggleLock(track.id)}
            aria-label="Bloquear trilha"
            className={`flex min-h-[38px] min-w-[26px] items-center justify-center rounded text-[10px] font-bold sm:min-h-[44px] sm:min-w-[28px] ${
              track.locked ? 'text-amber-400' : 'text-neutral-400'
            }`}
          >
            L
          </button>
        </div>
      </div>

      <div className="relative h-full flex-1">
        {track.clips.map((clip, idx) => {
          const isSelected = clip.id === selectedClipId;
          const left = clip.startTime * pxPerSecond;
          const width = Math.max(36, clip.duration * pxPerSecond);
          const hasTransition = Boolean(clip.transitionIn && clip.transitionIn.type !== 'none');

          return (
            <div key={clip.id}>
              <div
                role="button"
                tabIndex={0}
                onPointerDown={(e) => startDrag(e, clip, 'move')}
                onPointerMove={onMoveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{ left: `${left}px`, width: `${width}px` }}
                className={`absolute top-1 bottom-1 flex min-h-[38px] touch-none select-none items-center overflow-hidden rounded border pl-2 pr-3 text-left text-[11px] font-medium text-neutral-100 sm:top-1.5 sm:bottom-1.5 sm:min-h-[42px] ${
                  TRACK_COLORS[track.type]
                } ${isSelected ? 'ring-1 ring-[#3b82f6] border-[#3b82f6]' : 'opacity-95'}`}
              >
                {track.type === 'video' && clip.sourceUrl && (
                  <ClipThumbnails clipId={clip.id} sourceUrl={clip.sourceUrl} duration={clip.duration} />
                )}
                {track.type === 'audio' && clip.sourceUrl && (
                  <AudioWaveform clipId={clip.id} sourceUrl={clip.sourceUrl} width={width} />
                )}
                <span className="relative z-10 truncate font-mono text-[10px]">
                  {clip.overlay
                    ? `Imagem (${clip.duration.toFixed(1)}s)`
                    : (clip.freeText?.text ?? clip.subtitleText ?? `${clip.duration.toFixed(1)}s (${clip.speed}x)`)}
                </span>
                {(track.type === 'video' || track.type === 'audio') &&
                  (clip.muted || clip.audioDetached || (clip.volume ?? 1) !== 1) && (
                    <span className="relative z-10 ml-1.5 shrink-0 rounded bg-black/40 px-1 py-0.5 font-mono text-[9px] text-neutral-200">
                      {clip.muted || clip.audioDetached || (clip.volume ?? 1) === 0
                        ? '🔇'
                        : `${Math.round((clip.volume ?? 1) * 100)}%`}
                    </span>
                  )}
                {(track.type === 'subtitle' || track.type === 'text' || track.type === 'overlay') && !track.locked && (
                  <span
                    onPointerDown={(e) => startDrag(e, clip, 'resize')}
                    onPointerMove={onMoveDrag}
                    onPointerUp={endDrag}
                    className="absolute top-0 right-0 bottom-0 w-5 cursor-ew-resize bg-white/20 sm:w-3"
                  />
                )}
              </div>
              {track.type === 'video' && idx > 0 && onOpenTransition && (
                <button
                  type="button"
                  title="Configurar transição"
                  aria-label="Configurar transição"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectClip(clip.id);
                    onOpenTransition();
                  }}
                  style={{ left: `${Math.max(0, left - 10)}px` }}
                  className={`absolute top-1/2 z-20 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded border text-[9px] font-bold transition-colors ${
                    hasTransition
                      ? 'border-[#3b82f6] bg-[#3b82f6] text-white'
                      : 'border-white/20 bg-[#1f1f24] text-neutral-300 hover:border-white/40'
                  }`}
                >
                  ⇄
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
