# FrameFlow — Memória do Projeto

## Arquitetura e Stack
- Frontend: React 19 + Vite 6 + Tailwind v4 + TypeScript (`src/`).
- Desktop: Tauri v2 (`src-tauri/`) com `assetProtocol` habilitado e `dialog:default` / `fs:default`.
- Mobile: Capacitor 9 Android (`android/`), `base.archivesName = "FrameFlow-v${version}-b${versionCode}"` no AGP 9.
- Faixas da timeline (`TrackType`): `video` (`VID`), `overlay` (`IMG`), `audio` (`AUD`), `text` (`TXT`), `subtitle` (`SUB`).
- Estado central: `src/state/timelineReducer.ts` + `src/state/useTimelineStore.ts` (histórico Undo/Redo de 30 estados, autosave em IndexedDB com debounce de 800ms, canal `subscribeLiveTime` fora do estado React para evitar re-renders a 60fps).

## Design System (Anchor: Industrial)
- Tokens em `src/index.css`:
  - `--ff-bg: #0B0C0A` | `--ff-surface: #121311` | `--ff-control: #1A1C19` | `--ff-control-hover: #242722`
  - `--ff-border: rgba(255,255,255,0.09)` | `--ff-text: #F2F3F0` | `--ff-text-muted: #9A9E96`
  - `--ff-signal: #FFB800` (tinta sobre sinal: `#0B0C0A`) | `--ff-danger: #FF3B30`
- Tipografia: monospace com `font-variant-numeric: tabular-nums`.
- Ícones: apenas SVGs 1.5px/1.75px em `src/components/Icons.tsx` (sem emojis/glifos Unicode).
- Safe area mobile: `.app-safe-shell` com `100dvh` e `--safe-*` alimentados por `env(safe-area-inset-*)` + `WindowInsetsCompat` em `MainActivity.java`.

## Correções Críticas e Gotchas
- **Linux AppImage (WebKitGTK 2.52 + Wayland + GStreamer):** `src-tauri/src/main.rs` precisa manter `WEBKIT_DISABLE_DMABUF_RENDERER=1`, `GDK_BACKEND=x11`, desabilitar `vaapi*` em `GST_PLUGIN_FEATURE_RANK`, **não** desabilitar `WEBKIT_DISABLE_COMPOSITING_MODE` (causa crash do WebProcess em `<video>`/`<canvas>`), e expor `GST_PLUGIN_SYSTEM_PATH_1_0` + `GST_PLUGIN_SCANNER_1_0` do host.
- **MP4 Desktop Fallback:** `src/components/Toolbar.tsx` tenta `convertFileSrc` (`asset:`) primeiro e faz fallback para `plugin:fs|read_file` → `Blob` se o elemento `<video>` disparar `onerror`.
- **Android `<video>` contínuo:** manter um único `<video>` persistente sem `key={clip.id}` em `PlayerPreview.tsx`, com `backgroundColor: '#000000'`. Usar `requestVideoFrameCallback` + `onCanPlay` + `onEnded`.
- **Downloader Android (`YtDlpBridge.kt`):** tecnologia portada de `POD-para-TODOS-` — binário `yt-dlp 2026.10.26` em `android/app/src/main/res/raw/ytdlp`, extraído para `noBackupFilesDir/youtubedl-android/yt-dlp/yt-dlp` antes do `init`. 1ª tentativa usa clientes JS-less (`visionos,android_vr,android,ios`) sem cookies.
- **Galeria Android:** `MediaGalleryBridge.java` (`AndroidMediaGallery`) grava MP4 em `Movies/FrameFlow` via `MediaStore` (Android 10+) ou `MediaScannerConnection` (<=9).
- **WebGL Crop:** `src/engine/previewRenderer.ts` aplica `clip.crop` para manter paridade com o CSS crop e exportação 2D direta (`videoExporter.ts`).

## Comandos Verificados
- Validação web/sync: `npx tsc --noEmit && npm run build && npx cap sync android`
- APK versionado: `cd android && ./gradlew clean assembleDebug && cd .. && mkdir -p releases && cp android/app/build/outputs/apk/debug/*.apk releases/`
- AppImage Linux: `export PATH="$HOME/.cargo/bin:$PATH" && npm run desktop:build -- --bundles appimage`
- Cuidado: não deixar o terminal dentro de `android/app/build/outputs/apk/debug/` durante `./gradlew clean`.
