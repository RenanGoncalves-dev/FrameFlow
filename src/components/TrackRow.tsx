import type { Track } from '../types/timeline';

interface TrackRowProps {
  track: Track;
  pxPerSecond: number;
  selectedClipId: string | null;
  onSelectClip: (clipId: string) => void;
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
  onToggleMute,
  onToggleLock,
}: TrackRowProps) {
  return (
    <div className="flex h-14 items-center border-b border-neutral-800">
      <div className="sticky left-0 z-10 flex h-full w-24 shrink-0 items-center justify-between border-r border-neutral-800 bg-neutral-900 px-1.5">
        <span className="text-[11px] font-semibold text-neutral-300">
          {TRACK_LABELS[track.type]}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onToggleMute(track.id)}
            aria-label="Silenciar trilha"
            className={`flex min-h-[44px] min-w-[28px] items-center justify-center rounded text-[10px] font-bold ${
              track.muted ? 'text-rose-400' : 'text-neutral-400'
            }`}
          >
            M
          </button>
          <button
            type="button"
            onClick={() => onToggleLock(track.id)}
            aria-label="Bloquear trilha"
            className={`flex min-h-[44px] min-w-[28px] items-center justify-center rounded text-[10px] font-bold ${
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
          const width = Math.max(24, clip.duration * pxPerSecond);

          return (
            <button
              key={clip.id}
              type="button"
              onClick={() => onSelectClip(clip.id)}
              style={{ left: `${left}px`, width: `${width}px` }}
              className={`absolute top-1.5 bottom-1.5 flex min-h-[44px] items-center overflow-hidden rounded-md border px-2 text-left text-[11px] font-medium text-white ${
                TRACK_COLORS[track.type]
              } ${isSelected ? 'ring-2 ring-white' : 'opacity-90'}`}
            >
              <span className="truncate">
                {clip.subtitleText ?? `${clip.duration.toFixed(1)}s (${clip.speed}x)`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
