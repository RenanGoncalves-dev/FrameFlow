export interface YtAudioResult {
  title: string;
  author: string;
  audioUrl: string;
  coverUrl?: string;
}

interface AndroidYtDlpBridge {
  downloadAudio: (queryOrUrl: string) => Promise<string | YtAudioResult> | string | YtAudioResult;
}

declare global {
  interface Window {
    AndroidYtDlp?: AndroidYtDlpBridge;
  }
}

const DEFAULT_BACKEND_URL = 'http://localhost:5000';

function normalizeResult(raw: unknown, fallbackOrigin?: string): YtAudioResult {
  const data = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
  if (typeof data !== 'object' || data === null) {
    throw new Error('Resposta inválida do downloader.');
  }
  const obj = data as Record<string, unknown>;
  const audioUrlRaw = typeof obj.audioUrl === 'string' ? obj.audioUrl : typeof obj.url === 'string' ? obj.url : '';
  if (!audioUrlRaw) {
    throw new Error('URL de áudio não retornada.');
  }
  const audioUrl =
    fallbackOrigin && audioUrlRaw.startsWith('/') ? `${fallbackOrigin}${audioUrlRaw}` : audioUrlRaw;

  return {
    title: typeof obj.title === 'string' && obj.title ? obj.title : 'Áudio baixado',
    author: typeof obj.author === 'string' && obj.author ? obj.author : 'Desconhecido',
    audioUrl,
    coverUrl: typeof obj.coverUrl === 'string' ? obj.coverUrl : undefined,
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

  if (typeof window !== 'undefined' && window.AndroidYtDlp?.downloadAudio) {
    const nativeRes = await window.AndroidYtDlp.downloadAudio(trimmed);
    return normalizeResult(nativeRes);
  }

  const base = backendUrl.trim().replace(/\/+$/, '') || DEFAULT_BACKEND_URL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch(`${base}/api/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: trimmed, url: trimmed }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Backend local retornou erro ${res.status}.`);
    }
    const json: unknown = await res.json();
    return normalizeResult(json, base);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Tempo esgotado ao aguardar o backend local.');
    }
    if (err instanceof TypeError) {
      throw new Error(`Nenhum backend local ativo em ${base}. Inicie o app.py ou use no Android.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
