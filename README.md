<div align="center">
  <img src="public/icon-192.png" alt="FrameFlow Logo" width="120" height="120" />
  <h1>FrameFlow</h1>
  <p><strong>Editor de vídeo mobile-first e desktop 100% local</strong></p>
  <p>
    Edite vídeos, áudios, legendas e efeitos diretamente no navegador, Desktop (Linux/Windows) ou Android — sem depender de nuvem.
  </p>
</div>

---

## Recursos

- **Timeline Multi-Track**: faixas independentes de vídeo, áudio e legendas com corte (*split*), ajuste de velocidade e *keyframes* (`x`, `y`, `scale`, `rotation`, `opacity`).
- **Preview em Tempo Real (WebGL)**: renderização local via HTML5 Canvas / WebGL com *Chroma Key* e ajustes de cor.
- **Áudio & Narração**: gravação de voz (*voice-over*) via Web Audio API, biblioteca de áudio local, extração de áudio de vídeos, visualização de *waveform* e suporte nativo a download de áudio via `youtubedl-android` + FFmpeg no Android.
- **Legendas Automáticas**: geração local de legendas em Web Worker com `@huggingface/transformers` e editor integrado.
- **Templates & Exportação Local**: modelos prontos e exportação local via Web Worker.

---

## Downloads (Releases)

Os builds compilados para **Windows (`.exe`)**, **Linux (`.AppImage`)** e **Android (`.apk`)** são gerados automaticamente pelo GitHub Actions a cada tag `v*` e publicados na aba [**Releases**](https://github.com/RenanGoncalves-dev/FrameFlow/releases).

---

## Stack Tecnológica

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS 4
- **Desktop**: Tauri v2 (Linux `.AppImage` e Windows `.exe`)
- **Mobile**: Capacitor 9 (Android `.apk` com `youtubedl-android` e FFmpeg)
- **IA / Processamento Local**: `@huggingface/transformers`, WebGL Shaders, Web Workers

---

## Como Rodar Localmente

### Pré-requisitos
- Node.js 20+
- *(Opcional para Desktop)* Rust + dependências do sistema do Tauri v2
- *(Opcional para Android)* Java 21 + Android SDK

### Instalação e Desenvolvimento (Web)

```bash
npm install
npm run dev
```

### Build de Produção (Web)

```bash
npm run build
```

### Desktop (Tauri)

```bash
npm run desktop:dev
npm run desktop:build
```

### Android (Capacitor)

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

---

## Publicação Automática de Releases

O workflow [`.github/workflows/release-desktop.yml`](.github/workflows/release-desktop.yml) compila automaticamente todas as 3 plataformas (**Linux**, **Windows** e **Android**) sempre que uma tag `v*` é enviada ao GitHub:

```bash
git tag -a v1.0.0 -m "Release v1.0.0"
git push origin v1.0.0
```
