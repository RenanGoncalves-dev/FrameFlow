import { useRef, type PointerEvent } from 'react';
import { useTimelineStore } from '../state/useTimelineStore';
import { applyMagneticSnap } from '../utils/timelineSnap';
import { TrackRow } from './TrackRow';

const PX_PER_SECOND = 40;
const TRACK_HEADER_WIDTH = 96;

export function Timeline() {
  const {
    project,
    currentTime,
    selectedClipId,
    selectClip,
    updateClip,
    setCurrentTime,
    setPlaying,
    toggleTrackMute,
    toggleTrackLock,
  } = useTimelineStore();

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const totalWidth = Math.max(320, (project.duration + 4) * PX_PER_SECOND);

  const seekFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const container = scrollRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left + container.scrollLeft - TRACK_HEADER_WIDTH;
    const time = Math.max(0, Math.min(project.duration, x / PX_PER_SECOND));
    setPlaying(false);
    setCurrentTime(time);
  };

  const playheadLeft = TRACK_HEADER_WIDTH + currentTime * PX_PER_SECOND;

  return (
    <section className="flex h-48 shrink-0 flex-col border-t border-neutral-800 bg-neutral-900">
      <div ref={scrollRef} className="relative flex-1 overflow-x-auto overflow-y-auto">
        <div style={{ width: `${TRACK_HEADER_WIDTH + totalWidth}px` }} className="relative min-h-full">
          <div
            onPointerDown={seekFromPointer}
            className="sticky top-0 z-20 flex h-8 cursor-pointer items-center border-b border-neutral-800 bg-neutral-900/95"
          >
            <div className="sticky left-0 z-30 flex h-full w-24 shrink-0 items-center border-r border-neutral-800 bg-neutral-900 px-2 text-[11px] font-semibold text-neutral-400">
              Timeline
            </div>
            <div className="relative h-full flex-1">
              {Array.from({ length: Math.ceil(totalWidth / PX_PER_SECOND) + 1 }).map((_, sec) => (
                <span
                  key={sec}
                  style={{ left: `${sec * PX_PER_SECOND}px` }}
                  className="absolute bottom-1 border-l border-neutral-700 pl-1 font-mono text-[10px] text-neutral-500"
                >
                  {sec}s
                </span>
              ))}
            </div>
          </div>

          <div
            style={{ left: `${playheadLeft}px` }}
            className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-rose-500"
          />

          {project.tracks.map((track) => {
            const snapMoveStart = (clipId: string, rawStart: number, clipDuration: number) => {
              const others = project.tracks.flatMap((t) => t.clips.filter((c) => c.id !== clipId));
              return applyMagneticSnap(rawStart, currentTime, others, 0.2, clipDuration);
            };
            return (
              <TrackRow
                key={track.id}
                track={track}
                pxPerSecond={PX_PER_SECOND}
                selectedClipId={selectedClipId}
                onSelectClip={selectClip}
                onUpdateClip={updateClip}
                onSnapStart={snapMoveStart}
                onToggleMute={toggleTrackMute}
                onToggleLock={toggleTrackLock}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
