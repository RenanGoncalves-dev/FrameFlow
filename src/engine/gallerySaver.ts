export interface GallerySaveResult {
  saved: boolean;
  location: string;
  error?: string;
}

declare global {
  interface Window {
    AndroidMediaGallery?: {
      saveVideoToGallery: (
        base64Data: string,
        fileName: string,
        mimeType: string,
        callbackId: string,
      ) => void;
    };
    __onGallerySaveResult?: (callbackId: string, rawPayload: unknown) => void;
  }
}

const pending = new Map<string, (res: GallerySaveResult) => void>();

function ensureHandler(): void {
  if (typeof window === 'undefined' || window.__onGallerySaveResult) return;
  window.__onGallerySaveResult = (callbackId: string, rawPayload: unknown) => {
    const resolve = pending.get(callbackId);
    if (!resolve) return;
    pending.delete(callbackId);
    try {
      const data = (typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload) as {
        success?: boolean;
        location?: string;
        error?: string;
      };
      resolve({
        saved: Boolean(data?.success),
        location: data?.location || '',
        error: data?.error,
      });
    } catch {
      resolve({ saved: false, location: '', error: 'Resposta inválida da ponte da Galeria.' });
    }
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      resolve(res.split(',')[1] ?? '');
    };
    reader.onerror = () => reject(new Error('Falha ao converter vídeo para Base64.'));
    reader.readAsDataURL(blob);
  });
}

export function hasAndroidGalleryBridge(): boolean {
  return typeof window !== 'undefined' && typeof window.AndroidMediaGallery?.saveVideoToGallery === 'function';
}

export async function saveVideoToAndroidGallery(
  blob: Blob,
  filename: string,
): Promise<GallerySaveResult> {
  if (!hasAndroidGalleryBridge()) {
    return { saved: false, location: '' };
  }
  ensureHandler();
  const base64 = await blobToBase64(blob);
  return new Promise<GallerySaveResult>((resolve) => {
    const callbackId = crypto.randomUUID();
    const timer = setTimeout(() => {
      pending.delete(callbackId);
      resolve({ saved: false, location: '', error: 'Tempo esgotado ao salvar na Galeria.' });
    }, 30_000);
    pending.set(callbackId, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
    window.AndroidMediaGallery!.saveVideoToGallery(
      base64,
      filename,
      blob.type || 'video/mp4',
      callbackId,
    );
  });
}
