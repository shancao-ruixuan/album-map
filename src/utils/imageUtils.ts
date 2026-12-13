import exifr from 'exifr';
import { canvasToBlob } from './blob';

/** 单张处理的分段耗时（毫秒），用于 ?debug=1 面板定位瓶颈 */
export interface ImageTimings {
  exifMs: number;
  decodeMs: number;
  drawMs: number;
  encodeMs: number;
  totalMs: number;
  srcWidth: number;
  srcHeight: number;
  srcKB: number;
  outKB: number;
}

/** 是否 iOS / iPadOS（含 iOS 上的 Chrome / Safari，它们都使用系统 WebKit） */
export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    // iPadOS 13+ 的 UA 伪装成 Mac
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/** 批处理默认并发：iOS 内存/CPU 紧张，降为 2；其它设备 3 */
export function defaultConcurrency(): number {
  return isIOS() ? 2 : 3;
}

/** 是否开启调试面板（URL 带 ?debug=1） */
export function isDebugMode(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('debug') === '1';
  } catch {
    return false;
  }
}

export interface ProcessedImageResult {
  /** 分段耗时 */
  timings: ImageTimings;
  thumbnail: string;
  /** 最长边 ≤1920 的 JPEG 大图，存入 IndexedDB images 表 */
  imageBlob: Blob;
  lat: number | null;
  lng: number | null;
  takenAt: number;
  cameraModel?: string;
  hasExifGps: boolean;
}

/** 已解码的图片：bitmap 路径在浏览器后台线程解码，不阻塞主线程 */
interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * 解码图片。优先 createImageBitmap（异步、在后台线程解码），
 * 不支持或失败时（如部分浏览器的 HEIC）回退到 <img>。
 */
async function decodeImage(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
    } catch {
      // fall through to <img>
    }
  }
  const img = await loadImageFromBlob(blob);
  return {
    source: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    release: () => {},
  };
}

/** 按最长边缩放到 maxSize（不放大）并绘制到新 canvas */
function drawFitted(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxSize: number
): HTMLCanvasElement {
  let w = srcW;
  let h = srcH;
  if (w > maxSize || h > maxSize) {
    const ratio = Math.min(maxSize / w, maxSize / h);
    w = Math.round(w * ratio);
    h = Math.round(h * ratio);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建 canvas');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return canvas;
}

/** 从（已缩小的）canvas 居中裁剪出方形缩略图 DataURL */
function squareThumbnail(src: HTMLCanvasElement, size: number, quality: number): string {
  const minSide = Math.min(src.width, src.height);
  const sx = (src.width - minSide) / 2;
  const sy = (src.height - minSide) / 2;
  const out = Math.min(size, minSide);
  const canvas = document.createElement('canvas');
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, sx, sy, minSide, minSide, 0, 0, out, out);
  const url = canvas.toDataURL('image/jpeg', quality);
  canvas.width = 0;
  canvas.height = 0;
  return url;
}

export async function processImageFile(file: File | Blob): Promise<ProcessedImageResult> {
  const tStart = performance.now();
  let lat: number | null = null;
  let lng: number | null = null;
  let takenAt = file instanceof File && file.lastModified ? file.lastModified : Date.now();
  let cameraModel: string | undefined;
  let hasExifGps = false;

  const tExif0 = performance.now();
  try {
    const [gps, exif] = await Promise.all([
      exifr.gps(file).catch(() => null),
      exifr
        .parse(file, {
          pick: ['DateTimeOriginal', 'CreateDate', 'Make', 'Model'],
        })
        .catch(() => null),
    ]);

    if (
      gps &&
      typeof gps.latitude === 'number' &&
      typeof gps.longitude === 'number' &&
      !Number.isNaN(gps.latitude) &&
      !Number.isNaN(gps.longitude)
    ) {
      lat = gps.latitude;
      lng = gps.longitude;
      hasExifGps = true;
    }

    if (exif) {
      const dt = exif.DateTimeOriginal || exif.CreateDate;
      if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
        takenAt = dt.getTime();
      }
      const make = typeof exif.Make === 'string' ? exif.Make.trim() : '';
      const model = typeof exif.Model === 'string' ? exif.Model.trim() : '';
      if (model) {
        cameraModel =
          make && !model.toLowerCase().startsWith(make.toLowerCase())
            ? `${make} ${model}`
            : model;
      }
    }
  } catch {
    // EXIF parsing is optional; silently continue for screenshots/PNGs
  }

  const exifMs = performance.now() - tExif0;

  // 只解码一次原图：先缩到 1920 → 编码大图；缩略图直接从 1920 画布裁剪（不再回读原图）
  const tDecode0 = performance.now();
  const decoded = await decodeImage(file);
  const decodeMs = performance.now() - tDecode0;
  let thumbnail: string;
  let imageBlob: Blob;
  let drawMs = 0;
  let encodeMs = 0;
  try {
    const tDraw0 = performance.now();
    const big = drawFitted(decoded.source, decoded.width, decoded.height, 1920);
    thumbnail = squareThumbnail(big, 260, 0.82);
    drawMs = performance.now() - tDraw0;

    const tEnc0 = performance.now();
    imageBlob = await canvasToBlob(big, 'image/jpeg', 0.88);
    encodeMs = performance.now() - tEnc0;
    // iOS WebKit 不会及时回收 canvas 后备内存，显式清零尺寸让它立即释放
    big.width = 0;
    big.height = 0;
  } finally {
    decoded.release();
  }

  return {
    timings: {
      exifMs,
      decodeMs,
      drawMs,
      encodeMs,
      totalMs: performance.now() - tStart,
      srcWidth: decoded.width,
      srcHeight: decoded.height,
      srcKB: file.size / 1024,
      outKB: imageBlob.size / 1024,
    },
    thumbnail,
    imageBlob,
    lat,
    lng,
    takenAt,
    cameraModel,
    hasExifGps,
  };
}

/**
 * 让出主线程一次（等价于 scheduler.yield）。
 * 用 MessageChannel 而不是 setTimeout(0)：后者在后台标签页会被限流到 ≥1s，会把批处理拖慢几十倍。
 */
function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      resolve();
    };
    ch.port2.postMessage(null);
  });
}

export interface BatchProgress {
  done: number;
  total: number;
  failed: number;
}

/**
 * 并发处理一批图片：处理完一张就通过 onItem 回调一张（列表可以边处理边显示）。
 * - concurrency 限制同时解码的张数，避免几十张 12MP 原图同时占满内存
 * - 每张之间让出主线程，保证滚动/点击/动画不被卡死
 * - isCancelled 返回 true 时，剩余文件不再处理
 */
export async function processImagesConcurrently(
  files: File[],
  opts: {
    concurrency?: number;
    onItem: (file: File, result: ProcessedImageResult) => void;
    onProgress?: (p: BatchProgress) => void;
    onFail?: (file: File, err: unknown) => void;
    isCancelled?: () => boolean;
  }
): Promise<BatchProgress> {
  const { concurrency = defaultConcurrency(), onItem, onProgress, onFail, isCancelled } = opts;
  const progress: BatchProgress = { done: 0, total: files.length, failed: 0 };
  let next = 0;
  onProgress?.({ ...progress });

  const worker = async () => {
    while (!isCancelled?.()) {
      const index = next++;
      if (index >= files.length) return;
      const file = files[index];
      try {
        const res = await processImageFile(file);
        if (isCancelled?.()) return;
        onItem(file, res);
      } catch (err) {
        progress.failed++;
        onFail?.(file, err);
      }
      progress.done++;
      onProgress?.({ ...progress });
      await yieldToMain();
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
  return progress;
}

export async function processCanvasCapture(canvas: HTMLCanvasElement): Promise<{
  thumbnail: string;
  imageBlob: Blob;
}> {
  const imageBlob = await canvasToBlob(canvas, 'image/jpeg', 0.9);

  // Create square thumbnail
  const minSide = Math.min(canvas.width, canvas.height);
  const sx = (canvas.width - minSide) / 2;
  const sy = (canvas.height - minSide) / 2;
  const thumbCanvas = document.createElement('canvas');
  const size = Math.min(260, minSide);
  thumbCanvas.width = size;
  thumbCanvas.height = size;
  const tctx = thumbCanvas.getContext('2d');
  if (tctx) {
    tctx.drawImage(canvas, sx, sy, minSide, minSide, 0, 0, size, size);
  }
  const thumbnail = thumbCanvas.toDataURL('image/jpeg', 0.84);
  return { thumbnail, imageBlob };
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `photo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function formatCoords(lat: number, lng: number): string {
  const latStr = `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? 'N' : 'S'}`;
  const lngStr = `${Math.abs(lng).toFixed(4)}°${lng >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lngStr}`;
}

export function formatDateTime(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}年${m}月${day}日 ${hh}:${mm}`;
}

export function formatShortDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(
    d.getDate()
  ).padStart(2, '0')}`;
}
