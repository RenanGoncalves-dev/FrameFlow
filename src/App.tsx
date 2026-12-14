import { PlayerPreview } from './components/PlayerPreview';
import { Timeline } from './components/Timeline';
import { Toolbar } from './components/Toolbar';
import { TimelineProvider } from './state/useTimelineStore';

export function App() {
  return (
    <TimelineProvider>
      <main className="flex h-dvh flex-col overflow-hidden bg-neutral-950 text-neutral-100">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-neutral-800 px-4">
          <h1 className="text-sm font-semibold tracking-wide">Mobile Video Editor</h1>
          <span className="rounded bg-neutral-800 px-2 py-0.5 text-xs text-neutral-400">
            MVP
          </span>
        </header>
        <PlayerPreview />
        <Timeline />
        <Toolbar />
      </main>
    </TimelineProvider>
  );
}

export default App
