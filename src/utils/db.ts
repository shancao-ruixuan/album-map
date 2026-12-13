import { openDB, type IDBPDatabase } from 'idb';
import type { PhotoDraft, PhotoItem } from '../types/photo';
import { dataUrlToBlob } from './blob';

/**
 * 存储结构（v2）
 * - photos：元数据 + 260px 缩略图（DataURL，体积小，启动时整表读取）
 * - images：大图 Blob（key = 照片 id），仅在查看/下载大图时按需读取
 * - meta：键值
 *
 * v1 → v2：photos 记录里的 imageUrl（DataURL 大图）在升级事务里迁移到 images 表。
 */
const DB_NAME = 'apple-photos-map-db';
const DB_VERSION = 2;
const PHOTO_STORE = 'photos';
const IMAGE_STORE = 'images';
const META_STORE = 'meta';

interface ImageRecord {
  id: string;
  blob: Blob;
}

let dbPromise: Promise<IDBPDatabase> | null = null;
let memoryFallback: PhotoItem[] | null = null;
const memoryImages = new Map<string, Blob>();

function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      async upgrade(db, oldVersion, _newVersion, tx) {
        if (!db.objectStoreNames.contains(PHOTO_STORE)) {
          const store = db.createObjectStore(PHOTO_STORE, { keyPath: 'id' });
          store.createIndex('takenAt', 'takenAt');
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE);
        }
        if (!db.objectStoreNames.contains(IMAGE_STORE)) {
          db.createObjectStore(IMAGE_STORE, { keyPath: 'id' });
        }

        // v1 → v2：把内联的 imageUrl(DataURL) 拆到 images 表（只 await IDB 请求，避免事务提前结束）
        if (oldVersion >= 1 && oldVersion < 2) {
          const photos = tx.objectStore(PHOTO_STORE);
          const images = tx.objectStore(IMAGE_STORE);
          let cursor = await photos.openCursor();
          while (cursor) {
            const rec = cursor.value as PhotoItem & { imageUrl?: string };
            if (typeof rec.imageUrl === 'string') {
              if (rec.imageUrl) {
                await images.put({ id: rec.id, blob: dataUrlToBlob(rec.imageUrl) } satisfies ImageRecord);
              }
              delete rec.imageUrl;
              await cursor.update(rec);
            }
            cursor = await cursor.continue();
          }
        }
      },
    });
  }
  return dbPromise;
}

function splitDraft(draft: PhotoDraft): { meta: PhotoItem; blob?: Blob } {
  const { imageBlob, ...meta } = draft;
  return { meta, blob: imageBlob };
}

/** 读取全部照片元数据（含缩略图，不含大图），按拍摄时间倒序 */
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

/** 按需读取某张照片的大图 Blob */
export async function getPhotoImage(id: string): Promise<Blob | undefined> {
  if (memoryFallback) return memoryImages.get(id);
  try {
    const db = await getDB();
    const rec = (await db.get(IMAGE_STORE, id)) as ImageRecord | undefined;
    return rec?.blob;
  } catch {
    return undefined;
  }
}

/**
 * 保存单张照片。
 * 传入 imageBlob 时同时写入大图；仅更新元数据（标题/收藏/位置）时不带 imageBlob，
 * 只重写体积很小的元数据记录，不会重写大图。
 */
export async function savePhoto(photo: PhotoDraft): Promise<void> {
  const { meta, blob } = splitDraft(photo);
  if (memoryFallback) {
    const idx = memoryFallback.findIndex((p) => p.id === meta.id);
    if (idx >= 0) memoryFallback[idx] = meta;
    else memoryFallback.unshift(meta);
    if (blob) memoryImages.set(meta.id, blob);
    return;
  }
  try {
    const db = await getDB();
    const tx = db.transaction([PHOTO_STORE, IMAGE_STORE], 'readwrite');
    const ops: Promise<unknown>[] = [tx.objectStore(PHOTO_STORE).put(meta), tx.done];
    if (blob) ops.push(tx.objectStore(IMAGE_STORE).put({ id: meta.id, blob } satisfies ImageRecord));
    await Promise.all(ops);
  } catch {
    memoryFallback = [meta];
    if (blob) memoryImages.set(meta.id, blob);
  }
}

export async function savePhotos(photos: PhotoDraft[]): Promise<void> {
  const parts = photos.map(splitDraft);
  if (memoryFallback) {
    for (const { meta, blob } of parts) {
      const idx = memoryFallback.findIndex((x) => x.id === meta.id);
      if (idx >= 0) memoryFallback[idx] = meta;
      else memoryFallback.unshift(meta);
      if (blob) memoryImages.set(meta.id, blob);
    }
    return;
  }
  try {
    const db = await getDB();
    const tx = db.transaction([PHOTO_STORE, IMAGE_STORE], 'readwrite');
    const photoStore = tx.objectStore(PHOTO_STORE);
    const imageStore = tx.objectStore(IMAGE_STORE);
    const ops: Promise<unknown>[] = [tx.done];
    for (const { meta, blob } of parts) {
      ops.push(photoStore.put(meta));
      if (blob) ops.push(imageStore.put({ id: meta.id, blob } satisfies ImageRecord));
    }
    await Promise.all(ops);
  } catch {
    memoryFallback = parts.map((p) => p.meta);
    for (const { meta, blob } of parts) {
      if (blob) memoryImages.set(meta.id, blob);
    }
  }
}

export async function deletePhoto(id: string): Promise<void> {
  if (memoryFallback) {
    memoryFallback = memoryFallback.filter((p) => p.id !== id);
    memoryImages.delete(id);
    return;
  }
  try {
    const db = await getDB();
    const tx = db.transaction([PHOTO_STORE, IMAGE_STORE], 'readwrite');
    await Promise.all([
      tx.objectStore(PHOTO_STORE).delete(id),
      tx.objectStore(IMAGE_STORE).delete(id),
      tx.done,
    ]);
  } catch {
    // ignore
  }
}

export async function clearAllPhotos(): Promise<void> {
  if (memoryFallback) {
    memoryFallback = [];
    memoryImages.clear();
    return;
  }
  try {
    const db = await getDB();
    const tx = db.transaction([PHOTO_STORE, IMAGE_STORE], 'readwrite');
    await Promise.all([
      tx.objectStore(PHOTO_STORE).clear(),
      tx.objectStore(IMAGE_STORE).clear(),
      tx.done,
    ]);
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

/** 去掉草稿里的大图 Blob，得到可放进 React 状态的元数据 */
export function toPhotoItem(draft: PhotoDraft): PhotoItem {
  return splitDraft(draft).meta;
}
