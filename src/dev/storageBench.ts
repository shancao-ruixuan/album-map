/**
 * 存储结构压力测试（仅开发用，不会被打包进生产构建）
 *
 * 对比两种存储结构（同一批、种子固定的 1920px JPEG）：
 *  - legacy：v1 结构。photos 表每条记录内联 imageUrl(DataURL 大图) + thumbnail
 *  - new   ：v2 结构（真实的 utils/db.ts）。photos 表只有元数据 + 缩略图，大图 Blob 在 images 表
 *
 * 用法见 bench/storage-bench.html 与 docs/STORAGE_BENCHMARK.md。
 * 每个测量动作都应在「刚刷新的新页面」里执行，避免上一次测量的内存干扰。
 */
import { openDB } from 'idb';
import { getAllPhotos, getPhotoImage, savePhoto, savePhotos } from '../utils/db';
import type { PhotoDraft, PhotoItem } from '../types/photo';
import { canvasToBlob } from '../utils/blob';

const LEGACY_DB = 'bench-legacy-db';
const NEW_DB = 'apple-photos-map-db';
const W = 1920;
const H = 1280;

type Mode = 'legacy' | 'new';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 生成一张带细节噪点的 1920×1280 JPEG（噪点幅度决定文件大小，使其接近真实照片） */
async function makeImage(i: number, noise: number): Promise<{ blob: Blob; thumb: string }> {
  const rng = mulberry32(1000 + i);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  const hue = Math.floor(rng() * 360);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, `hsl(${hue},60%,35%)`);
  g.addColorStop(0.5, `hsl(${(hue + 60) % 360},55%,55%)`);
  g.addColorStop(1, `hsl(${(hue + 150) % 360},50%,25%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  for (let k = 0; k < 90; k++) {
    ctx.fillStyle = `hsla(${Math.floor(rng() * 360)},60%,${30 + rng() * 40}%,${0.15 + rng() * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(rng() * W, rng() * H, 20 + rng() * 260, 20 + rng() * 200, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  if (noise > 0) {
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    let s = (i * 2654435761) >>> 0 || 1;
    for (let p = 0; p < d.length; p += 4) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const n = (((s >>> 0) % 1000) / 1000 - 0.5) * noise;
      d[p] += n;
      d[p + 1] += n;
      d[p + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
  }

  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.88);

  const t = document.createElement('canvas');
  t.width = 260;
  t.height = 260;
  t.getContext('2d')!.drawImage(canvas, (W - H) / 2, 0, H, H, 0, 0, 260, 260);
  return { blob, thumb: t.toDataURL('image/jpeg', 0.82) };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function meta(i: number, thumbnail: string): PhotoItem {
  const rng = mulberry32(i + 77);
  const now = Date.now();
  return {
    id: `bench-${String(i).padStart(4, '0')}`,
    title: `压测照片 ${i}`,
    note: i % 5 === 0 ? '带备注的照片' : undefined,
    thumbnail,
    lat: 22 + rng() * 20,
    lng: 100 + rng() * 20,
    placeName: '压测地点',
    takenAt: now - i * 3600_000,
    createdAt: now - i * 3600_000,
    source: 'upload',
    cameraModel: 'Bench Camera',
    hasExifGps: true,
  };
}

async function legacyDb() {
  return openDB(LEGACY_DB, 1, {
    upgrade(db) {
      const s = db.createObjectStore('photos', { keyPath: 'id' });
      s.createIndex('takenAt', 'takenAt');
    },
  });
}

function deleteDb(name: string): Promise<string> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve('deleted');
    req.onerror = () => resolve('error');
    req.onblocked = () => resolve('blocked');
  });
}

const bench = {
  /** 先试几个噪点幅度，看 JPEG 大小，用来把测试图调到接近真实照片（400KB–1MB） */
  async calibrate() {
    const out: Record<string, number> = {};
    for (const n of [0, 8, 16, 24, 40]) {
      const { blob } = await makeImage(0, n);
      out[`noise${n}`] = Math.round(blob.size / 1024);
    }
    return out; // KB
  },

  async reset() {
    return { legacy: await deleteDb(LEGACY_DB), new: await deleteDb(NEW_DB) };
  },

  /** 写入 [start, start+count) 张照片，返回纯写入耗时（不含图片生成） */
  async populate(mode: Mode, start: number, count: number, noise = 16) {
    const BATCH = 25;
    let writeMs = 0;
    let imgBytes = 0;
    let dataUrlChars = 0;
    let thumbChars = 0;
    for (let b = start; b < start + count; b += BATCH) {
      const n = Math.min(BATCH, start + count - b);
      const records: unknown[] = [];
      for (let k = 0; k < n; k++) {
        const i = b + k;
        const { blob, thumb } = await makeImage(i, noise);
        imgBytes += blob.size;
        thumbChars += thumb.length;
        if (mode === 'legacy') {
          const imageUrl = await blobToDataUrl(blob);
          dataUrlChars += imageUrl.length;
          records.push({ ...meta(i, thumb), imageUrl });
        } else {
          records.push({ ...meta(i, thumb), imageBlob: blob } satisfies PhotoDraft);
        }
      }
      const t0 = performance.now();
      if (mode === 'legacy') {
        const db = await legacyDb();
        const tx = db.transaction('photos', 'readwrite');
        await Promise.all([...records.map((r) => tx.store.put(r)), tx.done]);
        db.close();
      } else {
        await savePhotos(records as PhotoDraft[]);
      }
      writeMs += performance.now() - t0;
    }
    return {
      mode,
      count,
      writeMs: Math.round(writeMs),
      avgImageKB: Math.round(imgBytes / count / 1024),
      avgThumbKB: Math.round(thumbChars / count / 1024),
      avgDataUrlKB: dataUrlChars ? Math.round(dataUrlChars / count / 1024) : 0,
    };
  },

  async storage() {
    const e = await navigator.storage.estimate();
    return { usageMB: +((e.usage ?? 0) / 1048576).toFixed(1) };
  },

  /** 模拟 App 启动：读出全部照片放进内存并保持引用（便于测堆） */
  async coldLoad(mode: Mode) {
    const t0 = performance.now();
    let list: PhotoItem[];
    if (mode === 'legacy') {
      const db = await legacyDb();
      list = ((await db.getAll('photos')) as PhotoItem[]).sort((a, b) => b.takenAt - a.takenAt);
    } else {
      list = await getAllPhotos();
    }
    const ms = performance.now() - t0;
    (window as unknown as { __held: PhotoItem[] }).__held = list;
    return { mode, count: list.length, loadMs: Math.round(ms) };
  },

  /** 模拟点开 n 张照片：取得可显示的大图并解码完成的平均耗时 */
  async openPhotos(mode: Mode, n = 10) {
    const held = (window as unknown as { __held: (PhotoItem & { imageUrl?: string })[] }).__held;
    const step = Math.floor(held.length / n);
    const times: number[] = [];
    for (let k = 0; k < n; k++) {
      const p = held[k * step];
      const t0 = performance.now();
      const img = new Image();
      let url: string;
      if (mode === 'legacy') {
        url = p.imageUrl!;
      } else {
        const blob = await getPhotoImage(p.id);
        url = URL.createObjectURL(blob!);
      }
      img.src = url;
      await img.decode();
      times.push(performance.now() - t0);
      if (mode === 'new') URL.revokeObjectURL(url);
    }
    return {
      mode,
      n,
      avgMs: +(times.reduce((a, b) => a + b, 0) / n).toFixed(1),
      maxMs: +Math.max(...times).toFixed(1),
    };
  },

  /** 模拟改标题/收藏/移动位置：只改元数据但要重写记录，测平均耗时 */
  async updateMeta(mode: Mode, n = 30) {
    const held = (window as unknown as { __held: PhotoItem[] }).__held;
    const times: number[] = [];
    const db = mode === 'legacy' ? await legacyDb() : null;
    for (let k = 0; k < n; k++) {
      const p = held[(k * 7) % held.length];
      p.isFavorite = !p.isFavorite;
      const t0 = performance.now();
      if (db) await db.put('photos', p);
      else await savePhoto(p);
      times.push(performance.now() - t0);
    }
    db?.close();
    return {
      mode,
      n,
      avgMs: +(times.reduce((a, b) => a + b, 0) / n).toFixed(1),
      maxMs: +Math.max(...times).toFixed(1),
    };
  },

  /** 不依赖 CDP 的粗略堆大小（Chrome 专有，单位 MB） */
  heapMB() {
    const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    return m ? +(m.usedJSHeapSize / 1048576).toFixed(1) : null;
  },

  /** 造一份 v1 结构数据库（真实的 apple-photos-map-db v1），用于验证 v1→v2 迁移 */
  async seedV1(count = 5) {
    await deleteDb(NEW_DB);
    const db = await openDB(NEW_DB, 1, {
      upgrade(d) {
        const s = d.createObjectStore('photos', { keyPath: 'id' });
        s.createIndex('takenAt', 'takenAt');
        d.createObjectStore('meta');
      },
    });
    for (let i = 0; i < count; i++) {
      const { blob, thumb } = await makeImage(i, 8);
      const imageUrl = await blobToDataUrl(blob);
      await db.put('photos', { ...meta(i, thumb), imageUrl });
    }
    await db.put('meta', true, 'demoInitialized');
    db.close();
    return { seeded: count };
  },
};

(window as unknown as { bench: typeof bench }).bench = bench;
export type StorageBench = typeof bench;
