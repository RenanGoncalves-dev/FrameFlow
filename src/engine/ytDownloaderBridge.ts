import {
  downloadFromUrl,
  hasAndroidDownloaderBridge,
} from './urlDownloader';

export interface YtAudioResult {
  title: string;
  author: string;
  audioUrl: string;
  coverUrl?: string;
}

export function hasAndroidYtBridge(): boolean {
  return hasAndroidDownloaderBridge();
}

export async function searchAndDownloadAudio(
  queryOrUrl: string,
  backendUrl?: string,
): Promise<YtAudioResult> {
  const res = await downloadFromUrl({
    queryOrUrl,
    mode: 'audio',
    backendUrl,
  });
  return {
    title: res.title,
    author: res.platform,
    audioUrl: res.mediaUrl,
  };
}
