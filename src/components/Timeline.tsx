import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useTimelineStore } from '../state/useTimelineStore';
import { applyMagneticSnap } from '../utils/timelineSnap';
import { TrackRow } from './TrackRow';

const PX_PER_SECOND = 40;

interface TimelineProps {
  onOpenTransition?: () => void;
}

export function Timeline({ onOpenTransition }: TimelineProps) {
  const {
    project,
    currentTime,
    selectedClipId,
    selectClip,
    updateClip,
    setCurrentTime,
    subscribeLiveTime,
    setPlaying,
    toggleTrackMute,
    toggleTrackLock,
  } = useTimelineStore();

  const [headerWidth, setHeaderWidth] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth >= 640 ? 96 : 80,
  );
  const playheadRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)');
    const update = () => setHeaderWidth(mq.matches ? 96 : 80);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    return subscribeLiveTime((time) => {
      if (playheadRef.current) {
        playheadRef.current.style.left = `${headerWidth + time * PX_PER_SECOND}px`;
      }
    });
  }, [headerWidth, subscribeLiveTime]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const totalWidth = Math.max(280, (project.duration + 4) * PX_PER_SECOND);

  const seekFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const container = scrollRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left + container.scrollLeft - headerWidth;
    const time = Math.max(0, Math.min(project.duration, x / PX_PER_SECOND));
    setPlaying(false);
    setCurrentTime(time);
  };

  const playheadLeft = headerWidth + currentTime * PX_PER_SECOND;

  return (
    <section className="flex h-32 shrink-0 flex-col border-t border-white/[0.08] bg-[#16161a] sm:h-44 md:h-52">
      <div ref={scrollRef} className="relative flex-1 touch-pan-x touch-pan-y overflow-x-auto overflow-y-auto">
        <div style={{ width: `${headerWidth + totalWidth}px` }} className="relative min-h-full">
          <div
            onPointerDown={seekFromPointer}
            className="sticky top-0 z-20 flex h-7 touch-none cursor-pointer items-center border-b border-white/[0.08] bg-[#16161a]"
          >
            <div className="sticky left-0 z-30 flex h-full w-20 shrink-0 items-center border-r border-white/[0.08] bg-[#16161a] px-2 text-[10px] font-semibold uppercase tracking-wider text-neutral-400 sm:w-24">
              Tracks
            </div>
            <div className="relative h-full flex-1">
              {Array.from({ length: Math.ceil(totalWidth / PX_PER_SECOND) + 1 }).map((_, sec) => (
                <span
                  key={sec}
                  style={{ left: `${sec * PX_PER_SECOND}px` }}
                  className="absolute bottom-1 border-l border-white/[0.08] pl-1 font-mono text-[10px] text-neutral-500"
                >
                  {sec}s
                </span>
              ))}
            </div>
          </div>

          <div
            ref={playheadRef}
            style={{ left: `${playheadLeft}px` }}
            className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-[#3b82f6]"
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
                onOpenTransition={onOpenTransition}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
