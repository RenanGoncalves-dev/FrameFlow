import type { Project } from '../types/timeline';

const DB_NAME = 'frameflow_db';
const DB_VERSION = 1;
const STORE_PROJECT = 'project';
const STORE_BLOBS = 'blobs';
const PROJECT_KEY = 'current';
const IDB_PREFIX = 'idb://';

const urlToBlobKey = new Map<string, string>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECT)) db.createObjectStore(STORE_PROJECT);
      if (!db.objectStoreNames.contains(STORE_BLOBS)) db.createObjectStore(STORE_BLOBS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGet<T>(db: IDBDatabase, store: string, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db: IDBDatabase, store: string, key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveProjectToIdb(project: Project): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDb();
  try {
    const tracks = await Promise.all(
      project.tracks.map(async (track) => ({
        ...track,
        clips: await Promise.all(
          track.clips.map(async (clip) => {
            if (!clip.sourceUrl.startsWith('blob:')) return clip;
            let key = urlToBlobKey.get(clip.sourceUrl);
            if (!key) {
              key = clip.id;
              const blob = await fetch(clip.sourceUrl).then((r) => r.blob());
              await idbPut(db, STORE_BLOBS, key, blob);
              urlToBlobKey.set(clip.sourceUrl, key);
            }
            return { ...clip, sourceUrl: `${IDB_PREFIX}${key}` };
          }),
        ),
      })),
    );
    await idbPut(db, STORE_PROJECT, PROJECT_KEY, { ...project, tracks });
  } finally {
    db.close();
  }
}

export async function loadSavedProject(): Promise<Project | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openDb();
  try {
    const saved = await idbGet<Project>(db, STORE_PROJECT, PROJECT_KEY);
    if (!saved) return null;
    const keyToUrl = new Map<string, string>();
    const tracks = await Promise.all(
      saved.tracks.map(async (track) => ({
        ...track,
        clips: await Promise.all(
          track.clips.map(async (clip) => {
            if (!clip.sourceUrl.startsWith(IDB_PREFIX)) return clip;
            const key = clip.sourceUrl.slice(IDB_PREFIX.length);
            let objectUrl = keyToUrl.get(key);
            if (!objectUrl) {
              const blob = await idbGet<Blob>(db, STORE_BLOBS, key);
              if (!blob) return { ...clip, sourceUrl: '' };
              objectUrl = URL.createObjectURL(blob);
              keyToUrl.set(key, objectUrl);
              urlToBlobKey.set(objectUrl, key);
            }
            return { ...clip, sourceUrl: objectUrl };
          }),
        ),
      })),
    );
    return {
      ...saved,
      aspectRatio: saved.aspectRatio ?? '9:16',
      tracks,
    };
  } finally {
    db.close();
  }
}

export async function clearSavedProject(): Promise<void> {
  urlToBlobKey.clear();
  if (typeof indexedDB === 'undefined') return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECT, STORE_BLOBS], 'readwrite');
      tx.objectStore(STORE_PROJECT).clear();
      tx.objectStore(STORE_BLOBS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
