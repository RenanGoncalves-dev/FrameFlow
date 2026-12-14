import { Capacitor } from '@capacitor/core';

export interface YtAudioResult {
  title: string;
  author: string;
  audioUrl: string;
  coverUrl?: string;
}

interface NativeYtDlpPayload {
  success: boolean;
  title?: string;
  filePath?: string;
  error?: string;
}

interface PendingCallback {
  resolve: (result: YtAudioResult) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

declare global {
  interface Window {
    AndroidYtDlp?: {
      downloadAudio: (queryOrUrl: string, callbackId: string) => void;
    };
    __onYtDlpResult?: (callbackId: string, payload: unknown) => void;
  }
}

const DEFAULT_BACKEND_URL = 'http://localhost:5000';
const pendingCallbacks = new Map<string, PendingCallback>();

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
        entry.reject(new Error(data?.error || 'Falha ao baixar áudio no Android.'));
        return;
      }
      entry.resolve({
        title: data.title || 'Áudio do YouTube',
        author: 'YouTube',
        audioUrl: Capacitor.convertFileSrc(data.filePath),
      });
    } catch {
      entry.reject(new Error('Resposta inválida da ponte nativa Android.'));
    }
  };
}

export function hasAndroidYtBridge(): boolean {
  return typeof window !== 'undefined' && typeof window.AndroidYtDlp?.downloadAudio === 'function';
}

export async function searchAndDownloadAudio(
  queryOrUrl: string,
  backendUrl = DEFAULT_BACKEND_URL,
): Promise<YtAudioResult> {
  const trimmed = queryOrUrl.trim();
  if (!trimmed) throw new Error('Informe um termo de busca ou URL.');

  if (hasAndroidYtBridge()) {
    ensureNativeCallbackHandler();
    return new Promise<YtAudioResult>((resolve, reject) => {
      const callbackId = crypto.randomUUID();
      const timer = setTimeout(() => {
        pendingCallbacks.delete(callbackId);
        reject(new Error('Tempo esgotado no download nativo Android.'));
      }, 120_000);
      pendingCallbacks.set(callbackId, { resolve, reject, timer });
      window.AndroidYtDlp!.downloadAudio(trimmed, callbackId);
    });
  }

  const base = backendUrl.trim().replace(/\/+$/, '') || DEFAULT_BACKEND_URL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetch(`${base}/api/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: trimmed, url: trimmed }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Backend local retornou erro ${res.status}.`);
    const obj = (await res.json()) as Record<string, unknown>;
    const rawUrl = typeof obj.audioUrl === 'string' ? obj.audioUrl : typeof obj.url === 'string' ? obj.url : '';
    if (!rawUrl) throw new Error('URL de áudio não retornada.');
    return {
      title: typeof obj.title === 'string' && obj.title ? obj.title : 'Áudio baixado',
      author: typeof obj.author === 'string' && obj.author ? obj.author : 'Desconhecido',
      audioUrl: rawUrl.startsWith('/') ? `${base}${rawUrl}` : rawUrl,
      coverUrl: typeof obj.coverUrl === 'string' ? obj.coverUrl : undefined,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Tempo esgotado ao aguardar o backend local.');
    }
    if (err instanceof TypeError) {
      throw new Error(
        `Backend Python local não detectado em ${base}. Inicie o servidor local na porta 5000 (ou use o app Android).`,
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
