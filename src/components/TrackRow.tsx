import { useRef, type PointerEvent } from 'react';
import type { Clip, Track } from '../types/timeline';
import { AudioWaveform } from './AudioWaveform';

interface TrackRowProps {
  track: Track;
  pxPerSecond: number;
  selectedClipId: string | null;
  onSelectClip: (clipId: string) => void;
  onUpdateClip: (clipId: string, patch: Partial<Clip>) => void;
  onSnapStart: (clipId: string, rawStart: number, duration: number) => number;
  onToggleMute: (trackId: string) => void;
  onToggleLock: (trackId: string) => void;
}

const TRACK_COLORS: Record<Track['type'], string> = {
  video: 'bg-indigo-600/80 border-indigo-400',
  audio: 'bg-emerald-600/80 border-emerald-400',
  subtitle: 'bg-amber-600/80 border-amber-400',
};

const TRACK_LABELS: Record<Track['type'], string> = {
  video: 'VID',
  audio: 'AUD',
  subtitle: 'TXT',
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
    <div className="flex h-12 items-center border-b border-neutral-800 sm:h-14">
      <div className="sticky left-0 z-10 flex h-full w-20 shrink-0 items-center justify-between border-r border-neutral-800 bg-neutral-900 px-1.5 sm:w-24">
        <span className="text-[11px] font-semibold text-neutral-300">{TRACK_LABELS[track.type]}</span>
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
        {track.clips.map((clip) => {
          const isSelected = clip.id === selectedClipId;
          const left = clip.startTime * pxPerSecond;
          const width = Math.max(36, clip.duration * pxPerSecond);

          return (
            <div
              key={clip.id}
              role="button"
              tabIndex={0}
              onPointerDown={(e) => startDrag(e, clip, 'move')}
              onPointerMove={onMoveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              style={{ left: `${left}px`, width: `${width}px` }}
              className={`absolute top-1 bottom-1 flex min-h-[40px] touch-none select-none items-center overflow-hidden rounded-md border pl-2 pr-3 text-left text-[11px] font-medium text-white sm:top-1.5 sm:bottom-1.5 sm:min-h-[44px] ${
                TRACK_COLORS[track.type]
              } ${isSelected ? 'ring-2 ring-white' : 'opacity-90'}`}
            >
              {track.type === 'audio' && clip.sourceUrl && (
                <AudioWaveform clipId={clip.id} sourceUrl={clip.sourceUrl} width={width} />
              )}
              <span className="relative z-10 truncate">
                {clip.subtitleText ?? `${clip.duration.toFixed(1)}s (${clip.speed}x)`}
              </span>
              {track.type === 'subtitle' && !track.locked && (
                <span
                  onPointerDown={(e) => startDrag(e, clip, 'resize')}
                  onPointerMove={onMoveDrag}
                  onPointerUp={endDrag}
                  className="absolute top-0 right-0 bottom-0 w-5 cursor-ew-resize bg-white/25 sm:w-3"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
