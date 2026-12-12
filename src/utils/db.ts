import { openDB, type IDBPDatabase } from 'idb';
import type { PhotoItem } from '../types/photo';

const DB_NAME = 'apple-photos-map-db';
const DB_VERSION = 1;
const PHOTO_STORE = 'photos';
const META_STORE = 'meta';

let dbPromise: Promise<IDBPDatabase> | null = null;
let memoryFallback: PhotoItem[] | null = null;

function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(PHOTO_STORE)) {
          const store = db.createObjectStore(PHOTO_STORE, { keyPath: 'id' });
          store.createIndex('takenAt', 'takenAt');
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE);
        }
      },
    });
  }
  return dbPromise;
}

export async function getAllPhotos(): Promise<PhotoItem[]> {
  if (memoryFallback) return [...memoryFallback];
  try {
    const db = await getDB();
    const items = (await db.getAll(PHOTO_STORE)) as PhotoItem[];
    return items.sort((a, b) => b.takenAt - a.takenAt);
  } catch {
    memoryFallback = [];
    return [];
  }
}

export async function savePhoto(photo: PhotoItem): Promise<void> {
  if (memoryFallback) {
    const idx = memoryFallback.findIndex((p) => p.id === photo.id);
    if (idx >= 0) memoryFallback[idx] = photo;
    else memoryFallback.unshift(photo);
    return;
  }
  try {
    const db = await getDB();
    await db.put(PHOTO_STORE, photo);
  } catch {
    memoryFallback = [photo];
  }
}

export async function savePhotos(photos: PhotoItem[]): Promise<void> {
  if (memoryFallback) {
    for (const p of photos) {
      const idx = memoryFallback.findIndex((x) => x.id === p.id);
      if (idx >= 0) memoryFallback[idx] = p;
      else memoryFallback.unshift(p);
    }
    return;
  }
  try {
    const db = await getDB();
    const tx = db.transaction(PHOTO_STORE, 'readwrite');
    await Promise.all([...photos.map((p) => tx.store.put(p)), tx.done]);
  } catch {
    memoryFallback = [...photos];
  }
}

export async function deletePhoto(id: string): Promise<void> {
  if (memoryFallback) {
    memoryFallback = memoryFallback.filter((p) => p.id !== id);
    return;
  }
  try {
    const db = await getDB();
    await db.delete(PHOTO_STORE, id);
  } catch {
    // ignore
  }
}

export async function clearAllPhotos(): Promise<void> {
  if (memoryFallback) {
    memoryFallback = [];
    return;
  }
  try {
    const db = await getDB();
    await db.clear(PHOTO_STORE);
  } catch {
    // ignore
  }
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  try {
    const db = await getDB();
    return (await db.get(META_STORE, key)) as T | undefined;
  } catch {
    return undefined;
  }
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  try {
    const db = await getDB();
    await db.put(META_STORE, value, key);
  } catch {
    // ignore
  }
}
