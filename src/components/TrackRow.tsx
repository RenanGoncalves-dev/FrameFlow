import { useRef, type PointerEvent } from 'react';
import type { Clip, Track } from '../types/timeline';
import { AudioWaveform } from './AudioWaveform';
import { ClipThumbnails } from './ClipThumbnails';
import { TransitionIcon, VolumeMuteIcon } from './Icons';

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
  video: 'bg-[#1D201B] border-[#FFB800]/45',
  overlay: 'bg-[#181B18] border-white/25',
  audio: 'bg-[#161915] border-[#9A9E96]/45',
  text: 'bg-[#1A1C19] border-white/30',
  subtitle: 'bg-[#151614] border-white/20',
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
    <div className="flex h-12 items-center border-b border-white/[0.09] bg-[#0B0C0A] sm:h-14">
      <div className="sticky left-0 z-10 flex h-full w-20 shrink-0 items-center justify-between border-r border-white/[0.09] bg-[#121311] px-1.5 sm:w-24">
        <span className="text-[10px] font-bold tracking-wider text-[#F2F3F0]">{TRACK_LABELS[track.type]}</span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onToggleMute(track.id)}
            aria-label={`Silenciar trilha ${TRACK_LABELS[track.type]}`}
            aria-pressed={track.muted}
            className={`flex min-h-[38px] min-w-[26px] items-center justify-center rounded-[2px] text-[10px] font-bold transition-colors sm:min-h-[44px] sm:min-w-[28px] ${
              track.muted ? 'bg-[#FF3B30]/20 text-[#FF3B30]' : 'text-[#9A9E96] hover:text-[#F2F3F0]'
            }`}
          >
            M
          </button>
          <button
            type="button"
            onClick={() => onToggleLock(track.id)}
            aria-label={`Bloquear trilha ${TRACK_LABELS[track.type]}`}
            aria-pressed={track.locked}
            className={`flex min-h-[38px] min-w-[26px] items-center justify-center rounded-[2px] text-[10px] font-bold transition-colors sm:min-h-[44px] sm:min-w-[28px] ${
              track.locked ? 'bg-[#FFB800]/20 text-[#FFB800]' : 'text-[#9A9E96] hover:text-[#F2F3F0]'
            }`}
          >
            L
          </button>
        </div>
      </div>

      <div className="relative h-full flex-1">
        {(track.type === 'video' ? [...track.clips].sort((a, b) => a.startTime - b.startTime) : track.clips).map((clip, idx) => {
          const isSelected = clip.id === selectedClipId;
          const left = clip.startTime * pxPerSecond;
          const width = Math.max(36, clip.duration * pxPerSecond);
          const hasTransition = Boolean(clip.transitionIn && clip.transitionIn.type !== 'none');
          const isMutedOrDetached = Boolean(clip.muted || clip.audioDetached || (clip.volume ?? 1) === 0);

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
                className={`absolute top-1 bottom-1 flex min-h-[38px] touch-none select-none items-center overflow-hidden rounded-[2px] border pl-2 pr-3 text-left text-[10px] font-medium text-[#F2F3F0] sm:top-1.5 sm:bottom-1.5 sm:min-h-[42px] ${
                  TRACK_COLORS[track.type]
                } ${isSelected ? 'border-[#FFB800] ring-1 ring-[#FFB800]' : ''}`}
              >
                {track.type === 'video' && clip.sourceUrl && (
                  <ClipThumbnails clipId={clip.id} sourceUrl={clip.sourceUrl} duration={clip.duration} />
                )}
                {track.type === 'audio' && clip.sourceUrl && (
                  <AudioWaveform clipId={clip.id} sourceUrl={clip.sourceUrl} width={width} />
                )}
                <span className="relative z-10 truncate tabular-nums">
                  {clip.overlay
                    ? `IMG ${clip.duration.toFixed(1)}s`
                    : (clip.freeText?.text ?? clip.subtitleText ?? `${clip.duration.toFixed(1)}s · ${clip.speed}x`)}
                </span>
                {(track.type === 'video' || track.type === 'audio') &&
                  (isMutedOrDetached || (clip.volume ?? 1) !== 1) && (
                    <span className="relative z-10 ml-1.5 inline-flex shrink-0 items-center rounded-[2px] border border-white/[0.09] bg-[#0B0C0A]/80 px-1 py-0.5 text-[9px] tabular-nums text-[#F2F3F0]">
                      {isMutedOrDetached ? (
                        <VolumeMuteIcon width={10} height={10} />
                      ) : (
                        `${Math.round((clip.volume ?? 1) * 100)}%`
                      )}
                    </span>
                  )}
                {(track.type === 'subtitle' || track.type === 'text' || track.type === 'overlay') && !track.locked && (
                  <span
                    onPointerDown={(e) => startDrag(e, clip, 'resize')}
                    onPointerMove={onMoveDrag}
                    onPointerUp={endDrag}
                    className="absolute top-0 right-0 bottom-0 w-5 cursor-ew-resize border-l border-white/20 bg-white/10 sm:w-2.5"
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
                  style={{ left: `${Math.max(0, left - 11)}px` }}
                  className={`absolute top-1/2 z-20 flex h-[22px] w-[22px] -translate-y-1/2 items-center justify-center rounded-[2px] border transition-colors ${
                    hasTransition
                      ? 'border-[#FFB800] bg-[#FFB800] text-[#0B0C0A]'
                      : 'border-white/20 bg-[#1A1C19] text-[#F2F3F0] hover:border-[#FFB800]'
                  }`}
                >
                  <TransitionIcon width={12} height={12} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
