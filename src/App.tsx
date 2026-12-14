import { useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { PlayerPreview } from './components/PlayerPreview';
import { Timeline } from './components/Timeline';
import { Toolbar } from './components/Toolbar';
import { TimelineProvider } from './state/useTimelineStore';

export function App() {
  const [showExport, setShowExport] = useState(false);

  return (
    <TimelineProvider>
      <main className="flex h-dvh flex-col overflow-hidden bg-neutral-950 text-neutral-100">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-neutral-800 px-4">
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-semibold tracking-wide">FrameFlow</h1>
            <span className="rounded bg-neutral-800 px-2 py-0.5 text-xs text-neutral-400">
              MVP
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowExport(true)}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white active:bg-indigo-500"
          >
            Exportar
          </button>
        </header>
        <PlayerPreview />
        <Timeline />
        <Toolbar />
        {showExport && <ExportModal onClose={() => setShowExport(false)} />}
      </main>
    </TimelineProvider>
  );
}

export default App
