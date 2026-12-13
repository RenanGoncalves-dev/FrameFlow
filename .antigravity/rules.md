# Project Rules: Mobile Video Editor MVP

## 1. Token Economy & Context Management (CRITICAL)
- **Strict File Size Limit:** No file may exceed 200 lines of code. Separate UI timeline components, media state management, and FFmpeg/Canvas processing workers into distinct small files.
- **Targeted File Reading:** Never scan or read the entire workspace. Read only the exact files referenced in `ARCHITECTURE.md` for the active task.
- **Minimal Output:** Do not write long explanations or boilerplate commentary. Apply changes and list what was done in at most 3 short bullet points.
- **One Feature Per Session:** Build and verify one module at a time (e.g., Timeline UI first, then Audio Track, then Chroma Key).

## 2. Architecture & Media Processing Rules
- **Timeline State Model:** Represent the video project as a declarative JSON timeline (`Tracks -> Clips -> Keyframes -> Filters/Subtitles`). Keep rendering/export logic decoupled from timeline UI state.
- **Local Client-Side Media Engine:** Video trimming, speed control, audio mixing, and exports must execute locally on the client device (using WebCodecs, HTML5 Canvas/WebGL shaders for real-time preview/Chroma Key, or `@ffmpeg/ffmpeg` Wasm). Never send user video/audio files to external servers.
- **Memory Management:** Always revoke object URLs (`URL.revokeObjectURL`) and dispose of WebGL textures/buffers when clips are removed or unmounted to prevent mobile browser crashes.

## 3. Security & Dependency Guardrails
- **Zero Unapproved Packages:** Never install new npm packages without asking for explicit approval first, especially heavy media/Wasm libraries.
- **Terminal & Git Safety:** Never run destructive shell commands (`rm -rf`, `git reset --hard`, `git push --force`) or alter Git remotes/credentials.
- **Permissions Handling:** Request microphone access (`navigator.mediaDevices.getUserMedia`) strictly when the user triggers the voice-over recorder, with proper error handling if denied.

## 4. Code Standards
- TypeScript strict mode (`noImplicitAny: true`).
- Isolate heavy media processing inside Web Workers whenever possible to keep the mobile UI thread responsive.
- Tailwind CSS with touch-friendly hit targets (minimum 44x44px) for mobile timeline controls.
