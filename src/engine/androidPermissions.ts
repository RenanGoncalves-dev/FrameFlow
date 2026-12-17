import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';

export async function ensureMediaPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return true;
  }

  try {
    const status = await Filesystem.checkPermissions();
    if (status.publicStorage === 'granted') {
      return true;
    }
    const requested = await Filesystem.requestPermissions();
    return requested.publicStorage === 'granted';
  } catch {
    return false;
  }
}
