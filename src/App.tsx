import { useEffect, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { PlayerPreview } from './components/PlayerPreview';
import { TemplateModal } from './components/TemplateModal';
import { Timeline } from './components/Timeline';
import { Toolbar } from './components/Toolbar';
import { TimelineProvider, useTimelineStore } from './state/useTimelineStore';

function AppShell() {
  const { resetProject, undo, redo, canUndo, canRedo, hasRestoredDraft, dismissDraftBanner } =
    useTimelineStore();
  const [showExport, setShowExport] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [openTransitionSignal, setOpenTransitionSignal] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  return (
    <main className="app-safe-shell flex flex-col overflow-hidden overscroll-none bg-[#0f0f11] text-neutral-100">
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#16161a] px-2.5 sm:px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-xs font-semibold tracking-tight text-neutral-100 sm:text-sm">
            FrameFlow
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            title="Desfazer"
            aria-label="Desfazer"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] text-xs text-neutral-200 transition-colors hover:bg-[#2a2a31] disabled:opacity-35"
          >
            ↶
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            title="Refazer"
            aria-label="Refazer"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] text-xs text-neutral-200 transition-colors hover:bg-[#2a2a31] disabled:opacity-35"
          >
            ↷
          </button>
          <button
            type="button"
            onClick={() => setShowTemplates(true)}
            className="hidden h-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] px-2.5 text-[11px] font-medium text-neutral-200 hover:bg-[#2a2a31] sm:flex"
          >
            Templates
          </button>
          <button
            type="button"
            onClick={resetProject}
            title="Novo projeto"
            className="flex h-8 items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] px-2 text-[11px] font-medium text-neutral-300 hover:bg-[#2a2a31]"
          >
            Novo
          </button>
          <button
            type="button"
            onClick={() => setShowExport(true)}
            className="flex h-8 items-center justify-center rounded bg-[#3b82f6] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#2563eb] active:bg-[#1d4ed8]"
          >
            Exportar
          </button>
        </div>
      </header>

      {hasRestoredDraft && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#1f1f24] px-3 py-1 text-[11px] text-neutral-200">
          <span className="truncate">Rascunho anterior restaurado</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={dismissDraftBanner}
              className="rounded bg-[#3b82f6] px-2 py-0.5 text-[10px] font-semibold text-white"
            >
              Continuar
            </button>
            <button
              type="button"
              onClick={resetProject}
              className="rounded border border-white/[0.08] bg-[#16161a] px-2 py-0.5 text-[10px] text-neutral-300"
            >
              Novo projeto
            </button>
          </div>
        </div>
      )}

      <PlayerPreview />
      <Timeline onOpenTransition={() => setOpenTransitionSignal((n) => n + 1)} />
      <Toolbar openTransitionSignal={openTransitionSignal} />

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

export default App;
