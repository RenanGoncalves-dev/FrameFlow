import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ensureMediaPermission } from '../engine/androidPermissions';
import { isTauriDesktop } from '../engine/urlDownloader';
import { useTimelineStore } from '../state/useTimelineStore';
import { AudioLibraryModal } from './AudioLibraryModal';
import { EffectsPanel } from './EffectsPanel';
import {
  AudioDetachIcon,
  GaugeIcon,
  LinkIcon,
  MusicIcon,
  PlusIcon,
  ScissorsIcon,
  SlidersIcon,
  StickerIcon,
  SubtitlesIcon,
  TextIcon,
  TransitionIcon,
  TrashIcon,
  VolumeIcon,
} from './Icons';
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

function guessVideoMime(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.avi')) return 'video/x-msvideo';
  return 'video/mp4';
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

  const probeAndAddVideoUrl = (
    sourceUrl: string,
    label: string,
    revokeOnFail = false,
    desktopFilePath?: string,
  ) => {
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
      console.log('[Toolbar] Video metadata loaded:', {
        label,
        sourceUrl,
        duration,
        width: probe.videoWidth,
        height: probe.videoHeight,
      });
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

      if (desktopFilePath) {
        console.warn('[Toolbar][Desktop] Asset protocol failed, trying plugin:fs|read_file Blob fallback:', desktopFilePath);
        void invoke<number[]>('plugin:fs|read_file', { path: desktopFilePath })
          .then((bytes) => {
            const u8 = new Uint8Array(bytes);
            const blob = new Blob([u8], { type: guessVideoMime(desktopFilePath) });
            const blobUrl = URL.createObjectURL(blob);
            probeAndAddVideoUrl(blobUrl, label, true, undefined);
          })
          .catch((fsErr) => {
            console.error('[Toolbar][Desktop] plugin:fs|read_file fallback failed:', fsErr);
            setImportError(
              `Não foi possível carregar este vídeo${code ? ` (código ${code}${msg ? `: ${msg}` : ''})` : ''}.`,
            );
          });
        return;
      }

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
        probeAndAddVideoUrl(assetUrl, filePath, false, filePath);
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
      setImportError('Erro ao importar o vídeo.');
    }
  };

  const btnBase =
    'flex h-12 min-w-[56px] shrink-0 flex-col items-center justify-center gap-1 rounded-[2px] border px-2 text-[10px] font-medium transition-colors disabled:opacity-35';
  const btnIdle = 'border-white/[0.09] bg-[#1A1C19] text-[#F2F3F0] hover:bg-[#242722]';
  const btnActive = 'border-[#FFB800] bg-[#FFB800]/15 text-[#FFB800]';

  return (
    <>
      {importError && (
        <div className="flex items-center justify-between gap-2 border-t border-[#FF3B30]/40 bg-[#FF3B30]/15 px-3 py-1.5 text-[11px] text-[#F2F3F0]">
          <span className="truncate">{importError}</span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="shrink-0 rounded-[2px] border border-[#FF3B30]/40 bg-[#121311] px-2 py-0.5 text-[10px] font-bold text-[#F2F3F0]"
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

      <footer className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-t border-white/[0.09] bg-[#121311] px-2 py-1.5 md:justify-center md:gap-1.5">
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
          className="flex h-12 min-w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-[2px] border border-[#FFB800] bg-[#FFB800] px-2.5 text-[10px] font-bold text-[#0B0C0A] transition-opacity hover:opacity-90 active:opacity-80"
        >
          <PlusIcon width={15} height={15} />
          <span className="whitespace-nowrap">Mídia</span>
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => selectedClip && splitClipAtCurrentTime(selectedClip.id)}
          className={`${btnBase} ${btnIdle}`}
        >
          <ScissorsIcon width={15} height={15} />
          <span className="whitespace-nowrap">Corte</span>
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => setActivePanel((prev) => (prev === 'speed' ? null : 'speed'))}
          aria-pressed={activePanel === 'speed'}
          className={`${btnBase} ${activePanel === 'speed' ? btnActive : btnIdle}`}
        >
          <GaugeIcon width={15} height={15} />
          <span className="whitespace-nowrap tabular-nums">
            {selectedClip ? `${selectedClip.speed}x` : 'Vel.'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'volume' ? null : 'volume'))}
          aria-pressed={activePanel === 'volume'}
          className={`${btnBase} ${activePanel === 'volume' ? btnActive : btnIdle}`}
        >
          <VolumeIcon width={15} height={15} />
          <span className="whitespace-nowrap">Volume</span>
        </button>

        <button
          type="button"
          disabled={!canDetachAudio}
          onClick={() => selectedClip && detachAudio(selectedClip.id)}
          title="Separar áudio do vídeo"
          className={`${btnBase} min-w-[62px] ${btnIdle}`}
        >
          <AudioDetachIcon width={15} height={15} />
          <span className="whitespace-nowrap">Separar</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'text' ? null : 'text'))}
          aria-pressed={activePanel === 'text'}
          className={`${btnBase} ${activePanel === 'text' ? btnActive : btnIdle}`}
        >
          <TextIcon width={15} height={15} />
          <span className="whitespace-nowrap">Texto</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'pip' ? null : 'pip'))}
          aria-pressed={activePanel === 'pip'}
          className={`${btnBase} ${activePanel === 'pip' ? btnActive : btnIdle}`}
        >
          <StickerIcon width={15} height={15} />
          <span className="whitespace-nowrap">Imagem</span>
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => setActivePanel((prev) => (prev === 'effects' ? null : 'effects'))}
          aria-pressed={activePanel === 'effects' && Boolean(selectedClip)}
          className={`${btnBase} ${activePanel === 'effects' && selectedClip ? btnActive : btnIdle}`}
        >
          <SlidersIcon width={15} height={15} />
          <span className="whitespace-nowrap">Filtros</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'transitions' ? null : 'transitions'))}
          aria-pressed={activePanel === 'transitions'}
          className={`${btnBase} min-w-[64px] ${activePanel === 'transitions' ? btnActive : btnIdle}`}
        >
          <TransitionIcon width={15} height={15} />
          <span className="whitespace-nowrap">Transições</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'subtitles' ? null : 'subtitles'))}
          aria-pressed={activePanel === 'subtitles'}
          className={`${btnBase} min-w-[60px] ${activePanel === 'subtitles' ? btnActive : btnIdle}`}
        >
          <SubtitlesIcon width={15} height={15} />
          <span className="whitespace-nowrap">Legendas</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'audio' ? null : 'audio'))}
          aria-pressed={activePanel === 'audio'}
          className={`${btnBase} ${activePanel === 'audio' ? btnActive : btnIdle}`}
        >
          <MusicIcon width={15} height={15} />
          <span className="whitespace-nowrap">Música</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel((prev) => (prev === 'yt' ? null : 'yt'))}
          aria-pressed={activePanel === 'yt'}
          className={`${btnBase} ${activePanel === 'yt' ? btnActive : btnIdle}`}
        >
          <LinkIcon width={15} height={15} />
          <span className="whitespace-nowrap">Link</span>
        </button>

        <button
          type="button"
          disabled={!selectedClip}
          onClick={() => selectedClip && removeClip(selectedClip.id)}
          className="flex h-12 min-w-[56px] shrink-0 flex-col items-center justify-center gap-1 rounded-[2px] border border-[#FF3B30]/40 bg-[#FF3B30]/10 px-2 text-[10px] font-medium text-[#FF3B30] transition-colors hover:bg-[#FF3B30]/20 disabled:opacity-35"
        >
          <TrashIcon width={15} height={15} />
          <span className="whitespace-nowrap">Excluir</span>
        </button>
      </footer>
    </>
  );
}
