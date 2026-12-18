import { useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { PlayerPreview } from './components/PlayerPreview';
import { TemplateModal } from './components/TemplateModal';
import { Timeline } from './components/Timeline';
import { Toolbar } from './components/Toolbar';
import { TimelineProvider, useTimelineStore } from './state/useTimelineStore';

function AppShell() {
  const { resetProject } = useTimelineStore();
  const [showExport, setShowExport] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);

  return (
    <main className="app-safe-shell flex flex-col overflow-hidden overscroll-none bg-neutral-950 text-neutral-100">
      <header className="flex min-h-[3rem] shrink-0 items-center justify-between gap-2 border-b border-neutral-800 px-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate text-sm font-semibold tracking-wide">FrameFlow</h1>
          <span className="hidden rounded bg-neutral-800 px-2 py-0.5 text-xs text-neutral-400 sm:inline-block">
            MVP
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={resetProject}
            className="flex min-h-[40px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-neutral-800 px-2.5 text-xs font-medium text-neutral-300 active:bg-neutral-700 sm:min-h-[44px] sm:px-3"
          >
            <span className="sm:hidden">Novo</span>
            <span className="hidden sm:inline">Novo Projeto</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTemplates(true)}
            className="flex min-h-[40px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-neutral-800 px-2.5 text-xs font-medium text-neutral-100 active:bg-neutral-700 sm:min-h-[44px] sm:px-3"
          >
            Templates
          </button>
          <button
            type="button"
            onClick={() => setShowExport(true)}
            className="flex min-h-[40px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white active:bg-indigo-500 sm:min-h-[44px]"
          >
            Exportar
          </button>
        </div>
      </header>
      <PlayerPreview />
      <Timeline />
      <Toolbar />
      {showTemplates && <TemplateModal onClose={() => setShowTemplates(false)} />}
      {showExport && <ExportModal onClose={() => setShowExport(false)} />}
    </main>
  );
}

export function App() {
  return (
    <TimelineProvider>
      <AppShell />
    </TimelineProvider>
  );
}

export default App
