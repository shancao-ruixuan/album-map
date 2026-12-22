import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { PhotoDraft, PhotoItem } from '../types/photo';
import {
  clearAllPhotos,
  getAllPhotos,
  getPhotoImage,
  savePhotos,
} from './db';
import { createId } from './imageUtils';

export const BACKUP_FORMAT_ID = 'apple-photos-map-backup';
export const BACKUP_VERSION = 1;

const MANIFEST_PATH = 'manifest.json';
const IMAGES_PREFIX = 'images/';

export type ImportBackupMode = 'merge' | 'replace' | 'copy';

export interface BackupExportOptions {
  /** 不包含 source === 'demo' 的照片 */
  excludeDemo?: boolean;
  onProgress?: (done: number, total: number, phase: 'read' | 'zip') => void;
}

export interface BackupExportSummary {
  photoCount: number;
  skippedNoImage: number;
  bytes: number;
}

export interface BackupImportResult {
  imported: number;
  skipped: number;
  missingImages: number;
  failed: number;
}

export interface BackupManifest {
  format: typeof BACKUP_FORMAT_ID;
  version: typeof BACKUP_VERSION;
  exportedAt: number;
  photoCount: number;
  photos: PhotoItem[];
}

function safeImagePath(photoId: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(photoId)) {
    throw new Error(`无效的照片 id：${photoId}`);
  }
  return `${IMAGES_PREFIX}${photoId}.jpg`;
}

function formatBackupFilename(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `photo-map-backup-${y}-${m}-${d}.zip`;
}

function parseManifest(raw: string): BackupManifest {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('备份包中的 manifest.json 不是合法 JSON');
  }
  if (!data || typeof data !== 'object') throw new Error('manifest 格式错误');
  const m = data as Partial<BackupManifest>;
  if (m.format !== BACKUP_FORMAT_ID) {
    throw new Error('不是本应用的备份包（format 不匹配）');
  }
  if (m.version !== BACKUP_VERSION) {
    throw new Error(`不支持的备份版本：${m.version}`);
  }
  if (!Array.isArray(m.photos)) throw new Error('manifest 缺少 photos 数组');
  return m as BackupManifest;
}

/** 将当前 IndexedDB 相册导出为 ZIP Blob */
export async function exportBackupBlob(
  options: BackupExportOptions = {}
): Promise<{ blob: Blob; summary: BackupExportSummary }> {
  const { excludeDemo = false, onProgress } = options;
  let photos = await getAllPhotos();
  if (excludeDemo) photos = photos.filter((p) => p.source !== 'demo');
  photos = [...photos].sort((a, b) => a.takenAt - b.takenAt);

  const total = photos.length;
  const zipEntries: Record<string, Uint8Array> = {};
  let skippedNoImage = 0;
  let imageBytes = 0;

  const packed: PhotoItem[] = [];
  for (let i = 0; i < photos.length; i++) {
    const meta = photos[i];
    onProgress?.(i, total, 'read');
    const imageBlob = await getPhotoImage(meta.id);
    if (!imageBlob) {
      skippedNoImage++;
      continue;
    }
    const buf = new Uint8Array(await imageBlob.arrayBuffer());
    zipEntries[safeImagePath(meta.id)] = buf;
    imageBytes += buf.byteLength;
    packed.push(meta);
  }

  const manifest: BackupManifest = {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_VERSION,
    exportedAt: Date.now(),
    photoCount: packed.length,
    photos: packed,
  };
  zipEntries[MANIFEST_PATH] = strToU8(JSON.stringify(manifest, null, 0));

  onProgress?.(total, total, 'zip');
  const zipped = zipSync(zipEntries, { level: 6 });
  const blob = new Blob([zipped], { type: 'application/zip' });
  return {
    blob,
    summary: {
      photoCount: packed.length,
      skippedNoImage,
      bytes: blob.size,
    },
  };
}

export function downloadBackupBlob(blob: Blob, filename = formatBackupFilename()): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function unzipToMap(data: Uint8Array): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  const files = unzipSync(data);
  for (const [path, bytes] of Object.entries(files)) {
    out.set(path.replace(/\\/g, '/'), bytes);
  }
  return out;
}

/** 解析 ZIP，校验 manifest（不写入数据库） */
export function peekBackupZip(buffer: ArrayBuffer | Uint8Array): {
  manifest: BackupManifest;
  imageIds: string[];
} {
  const map = unzipToMap(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer));
  const manifestBytes = map.get(MANIFEST_PATH);
  if (!manifestBytes) throw new Error('备份包缺少 manifest.json');
  const manifest = parseManifest(strFromU8(manifestBytes));
  const imageIds: string[] = [];
  for (const key of map.keys()) {
    if (!key.startsWith(IMAGES_PREFIX) || !key.endsWith('.jpg')) continue;
    const id = key.slice(IMAGES_PREFIX.length, -4);
    if (id) imageIds.push(id);
  }
  return { manifest, imageIds };
}

function blobFromBytes(bytes: Uint8Array, type = 'image/jpeg'): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type });
}

/** 从 ZIP 导入相册 */
export async function importBackupZip(
  buffer: ArrayBuffer,
  mode: ImportBackupMode,
  onProgress?: (done: number, total: number) => void
): Promise<BackupImportResult> {
  const map = unzipToMap(new Uint8Array(buffer));
  const manifestBytes = map.get(MANIFEST_PATH);
  if (!manifestBytes) throw new Error('备份包缺少 manifest.json');
  const manifest = parseManifest(strFromU8(manifestBytes));

  if (mode === 'replace') {
    await clearAllPhotos();
  }

  const existing =
    mode === 'merge' ? new Set((await getAllPhotos()).map((p) => p.id)) : new Set<string>();

  const drafts: PhotoDraft[] = [];
  let skipped = 0;
  let missingImages = 0;
  let failed = 0;
  const total = manifest.photos.length;

  for (let i = 0; i < manifest.photos.length; i++) {
    const item = manifest.photos[i];
    onProgress?.(i, total);
    try {
      if (!item?.id) {
        failed++;
        continue;
      }
      if (mode === 'merge' && existing.has(item.id)) {
        skipped++;
        continue;
      }

      const imageBytes = map.get(safeImagePath(item.id));
      if (!imageBytes) {
        missingImages++;
        failed++;
        continue;
      }

      const meta: PhotoItem =
        mode === 'copy'
          ? { ...item, id: createId(), createdAt: Date.now() }
          : item;

      drafts.push({
        ...meta,
        imageBlob: blobFromBytes(imageBytes),
      });
    } catch {
      failed++;
    }
  }

  if (drafts.length > 0) {
    await savePhotos(drafts);
  }
  onProgress?.(total, total);

  return {
    imported: drafts.length,
    skipped,
    missingImages,
    failed,
  };
}

/** 开发/自测：内存中往返 ZIP 结构（不触碰 IndexedDB） */
export function selfTestBackupZipRoundtrip(): { ok: boolean; message: string } {
  const sample: PhotoItem = {
    id: 'test_photo_1',
    title: '自测',
    thumbnail: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAA//2Q==',
    lat: 30.2,
    lng: 120.1,
    takenAt: 1_700_000_000_000,
    createdAt: 1_700_000_000_000,
    source: 'upload',
  };
  const tinyJpeg = new Uint8Array([
    0xff, 0xd8, 0xff, 0xd9,
  ]);
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_VERSION,
    exportedAt: Date.now(),
    photoCount: 1,
    photos: [sample],
  };
  const zipped = zipSync(
    {
      [MANIFEST_PATH]: strToU8(JSON.stringify(manifest)),
      [safeImagePath(sample.id)]: tinyJpeg,
    },
    { level: 6 }
  );
  const { manifest: parsed, imageIds } = peekBackupZip(zipped);
  if (parsed.photoCount !== 1 || parsed.photos[0]?.id !== sample.id) {
    return { ok: false, message: 'manifest 往返不一致' };
  }
  if (!imageIds.includes(sample.id)) {
    return { ok: false, message: '未找到 images 条目' };
  }
  return { ok: true, message: 'ZIP 结构往返校验通过' };
}