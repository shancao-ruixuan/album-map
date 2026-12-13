/**
 * 上传流程压力测试（仅开发用，不会被打包进生产构建）
 *
 * 对比「优化前 / 优化后」两条链路（同一批 4032×3024 JPEG，约 2MB/张，模拟 iPhone 原图）：
 *  A. 选图处理：legacy（串行 + <img> 全量解码 + 回读原图两次缩放）vs new（createImageBitmap + 单次解码 + 并发 3）
 *  B. 点「添加到地图」到弹窗可关闭：legacy（逐张 await 逆地理编码）vs new（只写库，地名后台补）
 *
 * 每个测量都应在刚刷新的页面里执行（避免 GC/缓存干扰）。
 */
import exifr from 'exifr';
import { canvasToBlob } from '../utils/blob';
import { processImageFile, processImagesConcurrently } from '../utils/imageUtils';
import { reverseGeocode } from '../utils/geocode';
import { enqueuePlaceNames } from '../utils/placeNameQueue';
import { savePhotos, clearAllPhotos } from '../utils/db';
import type { PhotoDraft } from '../types/photo';

const W = 4032;
const H = 3024;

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

async function makeSource(i: number, noise: number): Promise<Blob> {
  const rng = mulberry32(7000 + i);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const hue = Math.floor(rng() * 360);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, `hsl(${hue},60%,35%)`);
  g.addColorStop(1, `hsl(${(hue + 150) % 360},50%,25%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (let k = 0; k < 120; k++) {
    ctx.fillStyle = `hsla(${Math.floor(rng() * 360)},60%,${30 + rng() * 40}%,${0.15 + rng() * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(rng() * W, rng() * H, 30 + rng() * 500, 30 + rng() * 400, rng() * Math.PI, 0, Math.PI * 2);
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
  return canvasToBlob(canvas, 'image/jpeg', 0.9);
}

/** 生成 count 个 File（只生成 distinct 张不同内容，其余复用，解码成本与真实一致） */
async function makeFiles(count: number, noise: number, distinct = 6): Promise<File[]> {
  const sources: Blob[] = [];
  for (let i = 0; i < Math.min(distinct, count); i++) sources.push(await makeSource(i, noise));
  return Array.from({ length: count }, (_, i) => {
    const b = sources[i % sources.length];
    return new File([b], `IMG_${String(i + 1).padStart(4, '0')}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  });
}

// ───────── 优化前的选图处理（原样保留旧实现） ─────────
function loadImg(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

function legacyDraw(img: HTMLImageElement, maxSize: number, cropSquare: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  if (cropSquare) {
    const minSide = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - minSide) / 2;
    const sy = (img.naturalHeight - minSide) / 2;
    const out = Math.min(maxSize, minSide);
    canvas.width = out;
    canvas.height = out;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, out, out);
  } else {
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (w > maxSize || h > maxSize) {
      const r = Math.min(maxSize / w, maxSize / h);
      w = Math.round(w * r);
      h = Math.round(h * r);
    }
    canvas.width = w;
    canvas.height = h;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
  }
  return canvas;
}

async function legacyProcess(file: File) {
  await Promise.all([exifr.gps(file).catch(() => null), exifr.parse(file, { pick: ['Make'] }).catch(() => null)]);
  const img = await loadImg(file);
  const thumbnail = legacyDraw(img, 260, true).toDataURL('image/jpeg', 0.82);
  const imageBlob = await canvasToBlob(legacyDraw(img, 1920, false), 'image/jpeg', 0.88);
  return { thumbnail, imageBlob };
}

// ───────── 主线程卡顿监测 ─────────
interface Jank {
  longTasks: number;
  longTaskMaxMs: number;
  longTaskTotalMs: number;
  stop: () => void;
}

function startJankMonitor(): Jank {
  const j: Jank = { longTasks: 0, longTaskMaxMs: 0, longTaskTotalMs: 0, stop: () => {} };
  const po = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      j.longTasks++;
      j.longTaskTotalMs += e.duration;
      j.longTaskMaxMs = Math.max(j.longTaskMaxMs, e.duration);
    }
  });
  try {
    po.observe({ entryTypes: ['longtask'] });
  } catch {
    // longtask 不可用时指标为 0
  }
  // 只用被动的 longtask 观察器：主动探针（rAF 在后台标签页会被限流；MessageChannel 自旋会抢占事件循环）都会扭曲耗时。
  j.stop = () => po.disconnect();
  return j;
}

const round = (n: number) => Math.round(n * 10) / 10;

// ───────── 对外 API ─────────
let files: File[] = [];

const api = {
  /** 生成测试图并返回平均大小（MB） */
  async prepare(count = 40, noise = 60) {
    files = await makeFiles(count, noise);
    const avg = files.reduce((s, f) => s + f.size, 0) / files.length / 1048576;
    return { count: files.length, avgMB: round(avg), dims: `${W}x${H}` };
  },

  /** A. 选图处理：mode = 'legacy' | 'new' */
  async process(mode: 'legacy' | 'new') {
    const jank = startJankMonitor();
    const t0 = performance.now();
    let firstItemMs = -1;
    let done = 0;

    if (mode === 'legacy') {
      for (const f of files) {
        await legacyProcess(f);
        done++;
      }
      // 旧实现：全部处理完才一次性 setDrafts，列表此时才第一次出现
      firstItemMs = performance.now() - t0;
    } else {
      await processImagesConcurrently(files, {
        concurrency: 3,
        onItem: () => {
          if (firstItemMs < 0) firstItemMs = performance.now() - t0;
          done++;
        },
      });
    }
    const total = performance.now() - t0;
    await new Promise((r) => setTimeout(r, 50));
    jank.stop();
    return {
      mode,
      files: files.length,
      done,
      totalMs: round(total),
      perFileMs: round(total / files.length),
      firstItemShownMs: round(firstItemMs),
      longTasks: jank.longTasks,
      longTaskMaxMs: round(jank.longTaskMaxMs),
      longTaskTotalMs: round(jank.longTaskTotalMs),
      heapMB: round(((performance as any).memory?.usedJSHeapSize ?? 0) / 1048576),
    };
  },

  /** 单张处理结果的体积/尺寸（确认优化没有降低产物质量） */
  async outputSample(mode: 'legacy' | 'new') {
    const f = files[0];
    const r = mode === 'legacy' ? await legacyProcess(f) : await processImageFile(f);
    const bmp = await createImageBitmap(r.imageBlob);
    return {
      mode,
      imageBlobKB: round(r.imageBlob.size / 1024),
      imageSize: `${bmp.width}x${bmp.height}`,
      thumbnailKB: round((r.thumbnail.length * 0.75) / 1024),
    };
  },

  /**
   * B. 点「添加到地图」→ 弹窗可关闭：用延迟 latencyMs 的假网络模拟逆地理编码。
   * legacy：逐张 await；new：只写库（IndexedDB），地名交给后台队列。
   */
  async import(mode: 'legacy' | 'new', count = 40, latencyMs = 400) {
    const realFetch = window.fetch.bind(window);
    let requests = 0;
    window.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('tianditu') || url.includes('nominatim')) {
        requests++;
        await new Promise((r) => setTimeout(r, latencyMs));
        const body = url.includes('tianditu')
          ? { status: '0', result: { addressComponent: { city: '测试市', county: '测试区' } } }
          : { address: { city: '测试市', suburb: '测试区' } };
        return new Response(JSON.stringify(body), { status: 200 });
      }
      return realFetch(input);
    }) as typeof fetch;

    // 不同坐标（间隔 0.01°，避开 3 位小数缓存键）
    const base = mode === 'legacy' ? 10 : 30;
    const coords = Array.from({ length: count }, (_, i) => ({ lat: base + i * 0.01, lng: 100 + i * 0.01 }));
    const blob = files[0]?.slice() ?? new Blob([new Uint8Array(600 * 1024)]);
    const drafts: PhotoDraft[] = coords.map((c, i) => ({
      id: `ub-${mode}-${i}`,
      title: `t${i}`,
      thumbnail: 'data:image/jpeg;base64,/9j/',
      imageBlob: blob,
      lat: c.lat,
      lng: c.lng,
      takenAt: Date.now(),
      createdAt: Date.now(),
      source: 'upload',
    }));

    const t0 = performance.now();
    if (mode === 'legacy') {
      for (const d of drafts) d.placeName = await reverseGeocode(d.lat!, d.lng!);
      await savePhotos(drafts);
    } else {
      await savePhotos(drafts);
    }
    const modalCanCloseMs = performance.now() - t0;

    // new：统计后台补全完成耗时（不阻塞界面）
    let backgroundMs = 0;
    if (mode === 'new') {
      const b0 = performance.now();
      await new Promise<void>((resolve) => {
        let resolved = 0;
        enqueuePlaceNames(
          drafts.map((d) => ({ id: d.id, lat: d.lat!, lng: d.lng! })),
          {
            isNeeded: () => true,
            onResolved: () => {
              if (++resolved === drafts.length) resolve();
            },
          }
        );
      });
      backgroundMs = performance.now() - b0;
    }

    window.fetch = realFetch;
    await clearAllPhotos();
    return {
      mode,
      count,
      simulatedLatencyMs: latencyMs,
      modalCanCloseMs: round(modalCanCloseMs),
      geocodeRequests: requests,
      backgroundFillMs: round(backgroundMs),
    };
  },
};

declare global {
  interface Window {
    ubench: typeof api;
  }
}
window.ubench = api;
