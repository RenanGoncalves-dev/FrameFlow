import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';

/**
 * Requests storage permissions on older Android versions when needed.
 * Always resolves to true for system file pickers (<input type="file">),
 * since Android 13+ (API 33+) uses scoped URI grants and Filesystem.publicStorage
 * only maps to legacy READ_EXTERNAL_STORAGE (maxSdkVersion="32").
 */
export async function ensureMediaPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return true;
  }

  try {
    const status = await Filesystem.checkPermissions();
    if (status.publicStorage !== 'granted') {
      await Filesystem.requestPermissions();
    }
  } catch (err) {
    console.warn('[androidPermissions] Filesystem permission check skipped:', err);
  }

  return true;
}
