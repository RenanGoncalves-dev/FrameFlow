import { useEffect, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { RedoIcon, UndoIcon } from './components/Icons';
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
    <main className="app-safe-shell flex flex-col overflow-hidden overscroll-none bg-[#0B0C0A] text-[#F2F3F0]">
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/[0.09] bg-[#121311] px-2.5 sm:px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 bg-[#FFB800]"
          />
          <span className="truncate text-xs font-bold tracking-wider uppercase text-[#F2F3F0]">
            FrameFlow
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            title="Desfazer (Ctrl+Z)"
            aria-label="Desfazer"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#F2F3F0] transition-colors hover:bg-[#242722] disabled:opacity-35"
          >
            <UndoIcon width={14} height={14} />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            title="Refazer (Ctrl+Y)"
            aria-label="Refazer"
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] text-[#F2F3F0] transition-colors hover:bg-[#242722] disabled:opacity-35"
          >
            <RedoIcon width={14} height={14} />
          </button>
          <button
            type="button"
            onClick={() => setShowTemplates(true)}
            className="hidden h-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-2.5 text-[11px] font-medium text-[#F2F3F0] transition-colors hover:bg-[#242722] sm:flex"
          >
            Templates
          </button>
          <button
            type="button"
            onClick={resetProject}
            title="Novo projeto"
            className="flex h-8 items-center justify-center rounded-[2px] border border-white/[0.09] bg-[#1A1C19] px-2 text-[11px] font-medium text-[#9A9E96] transition-colors hover:bg-[#242722] hover:text-[#F2F3F0]"
          >
            Novo
          </button>
          <button
            type="button"
            onClick={() => setShowExport(true)}
            className="flex h-8 items-center justify-center rounded-[2px] bg-[#FFB800] px-3 text-[11px] font-bold text-[#0B0C0A] transition-opacity hover:opacity-90 active:opacity-80"
          >
            Exportar
          </button>
        </div>
      </header>

      {hasRestoredDraft && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.09] bg-[#1A1C19] px-3 py-1.5 text-[11px] text-[#F2F3F0]">
          <span className="truncate">Rascunho anterior carregado</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={dismissDraftBanner}
              className="rounded-[2px] bg-[#FFB800] px-2.5 py-0.5 text-[10px] font-bold text-[#0B0C0A]"
            >
              Continuar
            </button>
            <button
              type="button"
              onClick={resetProject}
              className="rounded-[2px] border border-white/[0.09] bg-[#121311] px-2.5 py-0.5 text-[10px] text-[#9A9E96] hover:text-[#F2F3F0]"
            >
              Descartar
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
