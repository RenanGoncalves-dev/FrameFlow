import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';

export type MediaPlatform = 'youtube' | 'instagram' | 'tiktok' | 'search';
export type DownloadMode = 'video' | 'audio';

export interface DownloadedMediaResult {
  title: string;
  platform: MediaPlatform;
  mode: DownloadMode;
  mediaUrl: string;
}

export class DownloadError extends Error {
  technicalDetails?: string;
  constructor(message: string, technicalDetails?: string) {
    super(message);
    this.name = 'DownloadError';
    this.technicalDetails = technicalDetails;
  }
}

interface NativeYtDlpPayload {
  success: boolean;
  title?: string;
  filePath?: string;
  mode?: string;
  error?: string;
  rawError?: string;
}

interface PendingCallback {
  resolve: (result: DownloadedMediaResult) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  platform: MediaPlatform;
  mode: DownloadMode;
}

declare global {
  interface Window {
    AndroidYtDlp?: {
      downloadAudio: (queryOrUrl: string, callbackId: string) => void;
      downloadMedia?: (queryOrUrl: string, mode: string, cookiesText: string, callbackId: string) => void;
    };
    __onYtDlpResult?: (callbackId: string, payload: unknown) => void;
    __TAURI_INTERNALS__?: unknown;
  }
}

const DEFAULT_BACKEND_URL = 'http://localhost:5000';
const pendingCallbacks = new Map<string, PendingCallback>();

export function detectPlatform(input: string): MediaPlatform {
  const lower = input.trim().toLowerCase();
  if (
    lower.includes('youtube.com/') ||
    lower.includes('youtu.be/') ||
    lower.includes('youtube.com/shorts')
  ) {
    return 'youtube';
  }
  if (
    lower.includes('instagram.com/reel') ||
    lower.includes('instagram.com/p/') ||
    lower.includes('instagram.com/stories') ||
    lower.includes('instagram.com/')
  ) {
    return 'instagram';
  }
  if (
    lower.includes('tiktok.com/') ||
    lower.includes('vm.tiktok.com/') ||
    lower.includes('vt.tiktok.com/')
  ) {
    return 'tiktok';
  }
  return 'search';
}

export function platformLabel(platform: MediaPlatform): string {
  switch (platform) {
    case 'youtube':
      return 'YouTube';
    case 'instagram':
      return 'Instagram';
    case 'tiktok':
      return 'TikTok';
    default:
      return 'Busca YouTube';
  }
}

export function toFriendlyDownloadError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('http error 403') || lower.includes('signature solving') || lower.includes('po token')) {
    return 'O YouTube bloqueou o download direto (403 / exige runtime JS ou PO Token). Informe Cookies ou configure uma API Cobalt/Backend.';
  }
  if (lower.includes('precondition') || lower.includes('http error 400')) {
    return 'YouTube bloqueou a requisição (Erro 400). Tente atualizar o yt-dlp ou informar cookies.';
  }
  if (lower.includes('please sign in') || lower.includes('sign in to confirm')) {
    return 'Este vídeo exige login/verificação. Adicione cookies Netscape nas opções avançadas.';
  }
  if (lower.includes('unsupported url')) {
    return 'Link não suportado. Use links do YouTube, Instagram ou TikTok.';
  }
  if (lower.includes('private') || lower.includes('unavailable')) {
    return 'Conteúdo privado ou indisponível.';
  }
  return raw || 'Falha ao baixar mídia. Verifique o link e sua conexão.';
}

function ensureNativeCallbackHandler(): void {
  if (typeof window === 'undefined' || window.__onYtDlpResult) return;
  window.__onYtDlpResult = (callbackId: string, rawPayload: unknown) => {
    const entry = pendingCallbacks.get(callbackId);
    if (!entry) return;
    clearTimeout(entry.timer);
    pendingCallbacks.delete(callbackId);

    try {
      const data = (typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload) as NativeYtDlpPayload;
      if (!data?.success || !data.filePath) {
        const raw = data?.rawError || data?.error || 'Falha ao baixar mídia no Android.';
        console.error('[urlDownloader][Android] Native download error:', { error: data?.error, rawError: data?.rawError });
        entry.reject(new DownloadError(toFriendlyDownloadError(data?.error || raw), raw));
        return;
      }
      entry.resolve({
        title: data.title || platformLabel(entry.platform),
        platform: entry.platform,
        mode: entry.mode,
        mediaUrl: Capacitor.convertFileSrc(data.filePath),
      });
    } catch (parseErr) {
      console.error('[urlDownloader][Android] Invalid bridge payload:', rawPayload, parseErr);
      entry.reject(new DownloadError('Resposta inválida da ponte nativa Android.', String(rawPayload)));
    }
  };
}

export function hasAndroidDownloaderBridge(): boolean {
  return (
    typeof window !== 'undefined' &&
    (typeof window.AndroidYtDlp?.downloadMedia === 'function' ||
      typeof window.AndroidYtDlp?.downloadAudio === 'function')
  );
}

export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      resolve(res.split(',')[1] ?? '');
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo baixado.'));
    reader.readAsDataURL(blob);
  });
}

async function downloadViaHttpApi(
  queryOrUrl: string,
  mode: DownloadMode,
  platform: MediaPlatform,
  apiBaseUrl: string,
): Promise<DownloadedMediaResult> {
  const base = apiBaseUrl.trim().replace(/\/+$/, '') || DEFAULT_BACKEND_URL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);

  try {
    const isCobalt = !base.includes('localhost') && !base.includes('127.0.0.1');
    const endpoint = isCobalt ? `${base}/` : `${base}/api/download`;
    const body = isCobalt
      ? {
          url: queryOrUrl,
          downloadMode: mode === 'audio' ? 'audio' : 'auto',
          audioFormat: 'mp3',
          videoQuality: '1080',
          tiktokH265: false,
        }
      : { query: queryOrUrl, url: queryOrUrl, mode };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const textBody = await res.text().catch(() => '');
      const detail = `HTTP ${res.status} ${res.statusText} (${endpoint}) ${textBody.slice(0, 400)}`;
      console.error('[urlDownloader][HTTP] Request failed:', detail);
      throw new DownloadError(`Servidor retornou erro ${res.status}.`, detail);
    }

    const obj = (await res.json()) as Record<string, unknown>;
    const rawUrl =
      typeof obj.url === 'string'
        ? obj.url
        : typeof obj.audioUrl === 'string'
          ? obj.audioUrl
          : '';
    if (!rawUrl) {
      const errText = typeof obj.error === 'string' ? obj.error : 'URL de mídia não retornada.';
      const detail = `Endpoint: ${endpoint} | Payload: ${JSON.stringify(obj).slice(0, 400)}`;
      console.error('[urlDownloader][HTTP] Missing media URL:', detail);
      throw new DownloadError(toFriendlyDownloadError(errText), detail);
    }

    const resolvedUrl = rawUrl.startsWith('/') ? `${base}${rawUrl}` : rawUrl;
    let finalMediaUrl = resolvedUrl;

    if (Capacitor.isNativePlatform()) {
      const mediaRes = await fetch(resolvedUrl);
      if (!mediaRes.ok) throw new Error('Falha ao baixar arquivo da API.');
      const blob = await mediaRes.blob();
      const base64 = await blobToBase64(blob);
      const ext = mode === 'audio' ? 'm4a' : 'mp4';
      const fileName = `frameflow_${Date.now()}.${ext}`;
      const saved = await Filesystem.writeFile({
        path: fileName,
        data: base64,
        directory: Directory.Cache,
      });
      finalMediaUrl = Capacitor.convertFileSrc(saved.uri);
    }

    return {
      title: typeof obj.title === 'string' && obj.title ? obj.title : platformLabel(platform),
      platform,
      mode,
      mediaUrl: finalMediaUrl,
    };
  } catch (err) {
    console.error('[urlDownloader][HTTP] Fetch exception:', err);
    if (err instanceof DownloadError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new DownloadError('Tempo esgotado ao aguardar o servidor de download.', `Timeout 45s em ${base}`);
    }
    if (err instanceof TypeError) {
      throw new DownloadError(
        `Backend de download indisponível em ${base}. Verifique a URL ou use o app nativo.`,
        `Network/CORS TypeError em ${base}: ${err.message}`,
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new DownloadError(toFriendlyDownloadError(msg), msg);
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadFromUrl(options: {
  queryOrUrl: string;
  mode: DownloadMode;
  cookiesText?: string;
  backendUrl?: string;
}): Promise<DownloadedMediaResult> {
  const trimmed = options.queryOrUrl.trim();
  if (!trimmed) throw new Error('Informe um link ou termo de busca.');

  const platform = detectPlatform(trimmed);
  const mode = options.mode;
  const cookiesText = options.cookiesText?.trim() ?? '';

  const customBackendUrl =
    options.backendUrl && options.backendUrl.trim() && options.backendUrl.trim() !== DEFAULT_BACKEND_URL
      ? options.backendUrl.trim()
      : undefined;

  // 1. Desktop Tauri (yt-dlp + ffmpeg nativo + fallback Piped/Invidious)
  if (isTauriDesktop()) {
    try {
      const res = await invoke<{ title: string; file_path: string }>('download_media', {
        url: trimmed,
        mode,
        cookies: cookiesText || null,
      });
      return {
        title: res.title || platformLabel(platform),
        platform,
        mode,
        mediaUrl: convertFileSrc(res.file_path),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const [friendlyPart, rawPart] = msg.includes('|||') ? msg.split('|||', 2) : [toFriendlyDownloadError(msg), msg];
      console.error('[urlDownloader][Tauri] download_media failed:', msg);
      if (!customBackendUrl) {
        throw new DownloadError(friendlyPart, rawPart);
      }
    }
  }

  // 2. Android nativo (youtubedl-android + ffmpeg + fallback Piped/Invidious)
  if (hasAndroidDownloaderBridge() && !customBackendUrl) {
    ensureNativeCallbackHandler();
    return new Promise<DownloadedMediaResult>((resolve, reject) => {
      const callbackId = crypto.randomUUID();
      const timer = setTimeout(() => {
        pendingCallbacks.delete(callbackId);
        reject(new Error('Tempo esgotado no download nativo Android.'));
      }, 150_000);
      pendingCallbacks.set(callbackId, { resolve, reject, timer, platform, mode });

      if (typeof window.AndroidYtDlp?.downloadMedia === 'function') {
        window.AndroidYtDlp.downloadMedia(trimmed, mode, cookiesText, callbackId);
      } else {
        window.AndroidYtDlp!.downloadAudio(trimmed, callbackId);
      }
    });
  }

  // 3. HTTP Backend / Cobalt API
  return downloadViaHttpApi(trimmed, mode, platform, options.backendUrl || DEFAULT_BACKEND_URL);
}
