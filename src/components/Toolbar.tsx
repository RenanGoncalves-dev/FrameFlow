import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ensureMediaPermission } from '../engine/androidPermissions';
import { isTauriDesktop } from '../engine/urlDownloader';
import { useTimelineStore } from '../state/useTimelineStore';
import { AudioLibraryModal } from './AudioLibraryModal';
import { EffectsPanel } from './EffectsPanel';
import { PipOverlayPanel } from './PipOverlayPanel';
import { SpeedPanel } from './SpeedPanel';
import { SubtitleEditor } from './SubtitleEditor';
import { TextOverlayPanel } from './TextOverlayPanel';
import { TransitionPanel } from './TransitionPanel';
import { VolumePanel } from './VolumePanel';
import { YtAudioModal } from './YtAudioModal';

interface ToolbarProps {
  openTransitionSignal?: number;
}

export function Toolbar({ openTransitionSignal = 0 }: ToolbarProps) {
  const {
    project,
    selectedClipId,
    addClip,
    removeClip,
    splitClipAtCurrentTime,
    detachAudio,
  } = useTimelineStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activePanel, setActivePanel] = useState<
    'effects' | 'subtitles' | 'text' | 'pip' | 'speed' | 'volume' | 'transitions' | 'audio' | 'yt' | null
  >(null);
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    if (openTransitionSignal > 0) {
      setActivePanel('transitions');
    }
  }, [openTransitionSignal]);

  const selectedClip = project.tracks
    .flatMap((t) => t.clips)
    .find((c) => c.id === selectedClipId);

  const canDetachAudio = Boolean(
    selectedClip &&
      !selectedClip.audioDetached &&
      selectedClip.sourceUrl &&
      project.tracks.some((t) => t.type === 'video' && !t.locked && t.clips.some((c) => c.id === selectedClip.id)),
  );

  const probeAndAddVideoUrl = (sourceUrl: string, label: string, revokeOnFail = false) => {
    const targetTrack = project.tracks.find((t) => t.type === 'video' && !t.locked);
    if (!targetTrack) {
      if (revokeOnFail) URL.revokeObjectURL(sourceUrl);
      setImportError('A trilha de vídeo está bloqueada.');
      return;
    }

    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.src = sourceUrl;

    probe.onloadedmetadata = () => {
      const duration = Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : 5;
      console.log('[Toolbar] Video metadata loaded:', { label, sourceUrl, duration, width: probe.videoWidth, height: probe.videoHeight });
      probe.removeAttribute('src');
      probe.load();
      const trackEnd = targetTrack.clips.reduce(
        (max, clip) => Math.max(max, clip.startTime + clip.duration),
        0,
      );
      addClip(targetTrack.id, {
        sourceUrl,
        startTime: trackEnd,
        duration,
        trimStart: 0,
        speed: 1,
        keyframes: [],
      });
    };

    probe.onerror = () => {
      const code = probe.error?.code;
      const msg = probe.error?.message;
      console.error('[Toolbar] Failed to load video metadata:', { label, sourceUrl, code, msg });
      probe.removeAttribute('src');
      probe.load();
      if (revokeOnFail) URL.revokeObjectURL(sourceUrl);
      setImportError(
        `Não foi possível carregar este vídeo${code ? ` (código ${code}${msg ? `: ${msg}` : ''})` : ''}.`,
      );
    };
  };

  const handleOpenVideoPicker = async () => {
    setImportError(null);
    if (isTauriDesktop()) {
      try {
        const selected = await invoke<string | string[] | null>('plugin:dialog|open', {
          options: {
            multiple: false,
            title: 'Importar vídeo',
            filters: [{ name: 'Vídeos', extensions: ['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v'] }],
          },
        });
        const filePath = Array.isArray(selected) ? selected[0] : selected;
        if (!filePath) return;
        const assetUrl = convertFileSrc(filePath);
        console.log('[Toolbar][Desktop] Video selected via Tauri dialog:', { filePath, assetUrl });
        probeAndAddVideoUrl(assetUrl, filePath, false);
        return;
      } catch (err) {
        console.warn('[Toolbar][Desktop] Tauri dialog failed, falling back to file input:', err);
      }
    }
    await ensureMediaPermission();
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      console.log('[Toolbar] Loading video file:', { name: file.name, type: file.type, size: file.size });
      const objectUrl = URL.createObjectURL(file);
      probeAndAddVideoUrl(objectUrl, file.name, true);
    } catch (err) {
      console.error('[Toolbar] Video import error:', err);
      setImportError('Erro inesperado ao importar o vídeo.');
    }
  };

  return (
    <>
      {importError && (
        <div className="flex items-center justify-between gap-2 border-t border-rose-800/60 bg-rose-950/70 px-3 py-1.5 text-xs text-rose-200">
          <span className="truncate">{importError}</span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="shrink-0 rounded px-2 py-1 font-semibold text-rose-100 active:bg-rose-800"
          >
            OK
          </button>
        </div>
      )}
      {activePanel === 'effects' && selectedClip && (
        <EffectsPanel clip={selectedClip} onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'speed' && (
        <SpeedPanel clip={selectedClip} onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'volume' && (
        <VolumePanel clip={selectedClip} onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'text' && (
        <TextOverlayPanel selectedClip={selectedClip} onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'pip' && (
        <PipOverlayPanel selectedClip={selectedClip} onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'subtitles' && (
        <SubtitleEditor selectedClip={selectedClip} onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'transitions' && (
        <TransitionPanel clip={selectedClip} onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'audio' && (
        <AudioLibraryModal onClose={() => setActivePanel(null)} />
      )}
      {activePanel === 'yt' && (
        <YtAudioModal onClose={() => setActivePanel(null)} />
      )}
      <footer className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-t border-white/[0.08] bg-[#16161a] px-2 py-1.5 md:justify-center md:gap-1.5">
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => void handleOpenVideoPicker()}
          className="flex h-11 min-w-[54px] shrink-0 flex-col items-center justify-center rounded border border-[#3b82f6]/40 bg-[#3b82f6] px-2.5 text-[10px] font-semibold text-white transition-colors hover:bg-[#2563eb] active:bg-[#1d4ed8]"
        >
          <span className="text-xs leading-none">+</span>
          <span className="mt-0.5 whitespace-nowrap">Mídia</span>
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => selectedClip && splitClipAtCurrentTime(selectedClip.id)}
          className="flex h-11 min-w-[52px] shrink-0 flex-col items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] px-2 text-[10px] font-medium text-neutral-200 disabled:opacity-35 active:bg-[#2a2a31]"
        >
          <span className="text-xs leading-none">✂</span>
          <span className="mt-0.5 whitespace-nowrap">Corte</span>
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => setActivePanel((prev) => (prev === 'speed' ? null : 'speed'))}
          className={`flex h-11 min-w-[52px] shrink-0 flex-col items-center justify-center rounded border px-2 text-[10px] font-medium disabled:opacity-35 ${
            activePanel === 'speed'
              ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
              : 'border-white/[0.08] bg-[#1f1f24] text-neutral-200'
          }`}
        >
          <span className="font-mono text-[11px] leading-none">{selectedClip ? `${selectedClip.speed}x` : '1x'}</span>
          <span className="mt-0.5 whitespace-nowrap">Vel.</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'volume' ? null : 'volume'))}
          className={`flex h-11 min-w-[54px] shrink-0 flex-col items-center justify-center rounded border px-2 text-[10px] font-medium ${
            activePanel === 'volume'
              ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
              : 'border-white/[0.08] bg-[#1f1f24] text-neutral-200'
          }`}
        >
          <span className="text-xs leading-none">🔊</span>
          <span className="mt-0.5 whitespace-nowrap">Volume</span>
        </button>

        <button
          type="button"
          disabled={!canDetachAudio}
          onClick={() => selectedClip && detachAudio(selectedClip.id)}
          title="Separar áudio do vídeo"
          className="flex h-11 min-w-[58px] shrink-0 flex-col items-center justify-center rounded border border-white/[0.08] bg-[#1f1f24] px-2 text-[10px] font-medium text-neutral-200 disabled:opacity-35 active:bg-[#2a2a31]"
        >
          <span className="text-xs leading-none">♫</span>
          <span className="mt-0.5 whitespace-nowrap">Sep. Áudio</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'text' ? null : 'text'))}
          className={`flex h-11 min-w-[52px] shrink-0 flex-col items-center justify-center rounded border px-2 text-[10px] font-medium ${
            activePanel === 'text'
              ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
              : 'border-white/[0.08] bg-[#1f1f24] text-neutral-200'
          }`}
        >
          <span className="text-xs font-bold leading-none">T</span>
          <span className="mt-0.5 whitespace-nowrap">Texto</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'pip' ? null : 'pip'))}
          className={`flex h-11 min-w-[52px] shrink-0 flex-col items-center justify-center rounded border px-2 text-[10px] font-medium ${
            activePanel === 'pip'
              ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
              : 'border-white/[0.08] bg-[#1f1f24] text-neutral-200'
          }`}
        >
          <span className="text-xs leading-none">🖼</span>
          <span className="mt-0.5 whitespace-nowrap">Sticker</span>
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => setActivePanel((prev) => (prev === 'effects' ? null : 'effects'))}
          className={`flex h-11 min-w-[52px] shrink-0 flex-col items-center justify-center rounded border px-2 text-[10px] font-medium disabled:opacity-35 ${
            activePanel === 'effects' && selectedClip
              ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
              : 'border-white/[0.08] bg-[#1f1f24] text-neutral-200'
          }`}
        >
          <span className="text-xs leading-none">◐</span>
          <span className="mt-0.5 whitespace-nowrap">Filtros</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'transitions' ? null : 'transitions'))}
          className={`flex h-11 min-w-[56px] shrink-0 flex-col items-center justify-center rounded border px-2 text-[10px] font-medium ${
            activePanel === 'transitions'
              ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
              : 'border-white/[0.08] bg-[#1f1f24] text-neutral-200'
          }`}
        >
          <span className="text-xs leading-none">⇄</span>
          <span className="mt-0.5 whitespace-nowrap">Transições</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'subtitles' ? null : 'subtitles'))}
          className={`flex h-11 min-w-[56px] shrink-0 flex-col items-center justify-center rounded border px-2 text-[10px] font-medium ${
            activePanel === 'subtitles'
              ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
              : 'border-white/[0.08] bg-[#1f1f24] text-neutral-200'
          }`}
        >
          <span className="text-xs leading-none">💬</span>
          <span className="mt-0.5 whitespace-nowrap">Legendas</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'audio' ? null : 'audio'))}
          className={`flex h-11 min-w-[52px] shrink-0 flex-col items-center justify-center rounded border px-2 text-[10px] font-medium ${
            activePanel === 'audio'
              ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
              : 'border-white/[0.08] bg-[#1f1f24] text-neutral-200'
          }`}
        >
          <span className="text-xs leading-none">♪</span>
          <span className="mt-0.5 whitespace-nowrap">Música</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'yt' ? null : 'yt'))}
          className={`flex h-11 min-w-[52px] shrink-0 flex-col items-center justify-center rounded border px-2 text-[10px] font-medium ${
            activePanel === 'yt'
              ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
              : 'border-white/[0.08] bg-[#1f1f24] text-neutral-200'
          }`}
        >
          <span className="text-xs leading-none">⇣</span>
          <span className="mt-0.5 whitespace-nowrap">Link</span>
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => selectedClip && removeClip(selectedClip.id)}
          className="flex h-11 min-w-[52px] shrink-0 flex-col items-center justify-center rounded border border-rose-500/30 bg-rose-950/40 px-2 text-[10px] font-medium text-rose-300 disabled:opacity-35 active:bg-rose-900/60"
        >
          <span className="text-xs leading-none">✕</span>
          <span className="mt-0.5 whitespace-nowrap">Excluir</span>
        </button>
      </footer>
    </>
  );
}
