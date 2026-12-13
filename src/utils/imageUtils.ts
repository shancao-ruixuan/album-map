import exifr from 'exifr';
import { canvasToBlob } from './blob';

export interface ProcessedImageResult {
  thumbnail: string;
  /** 最长边 ≤1920 的 JPEG 大图，存入 IndexedDB images 表 */
  imageBlob: Blob;
  lat: number | null;
  lng: number | null;
  takenAt: number;
  cameraModel?: string;
  hasExifGps: boolean;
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

function drawResized(
  img: HTMLImageElement,
  maxSize: number,
  cropSquare: boolean
): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (cropSquare) {
    const minSide = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - minSide) / 2;
    const sy = (img.naturalHeight - minSide) / 2;
    const out = Math.min(maxSize, minSide);
    canvas.width = out;
    canvas.height = out;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, out, out);
  } else {
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (w > maxSize || h > maxSize) {
      const ratio = Math.min(maxSize / w, maxSize / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }
    canvas.width = w;
    canvas.height = h;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
  }

  return canvas;
}

function resizeToDataUrl(
  img: HTMLImageElement,
  maxSize: number,
  quality: number,
  cropSquare = false
): string {
  return drawResized(img, maxSize, cropSquare)?.toDataURL('image/jpeg', quality) ?? '';
}

async function resizeToBlob(
  img: HTMLImageElement,
  maxSize: number,
  quality: number
): Promise<Blob> {
  const canvas = drawResized(img, maxSize, false);
  if (!canvas) throw new Error('无法创建 canvas');
  return canvasToBlob(canvas, 'image/jpeg', quality);
}

export async function processImageFile(file: File | Blob): Promise<ProcessedImageResult> {
  let lat: number | null = null;
  let lng: number | null = null;
  let takenAt = file instanceof File && file.lastModified ? file.lastModified : Date.now();
  let cameraModel: string | undefined;
  let hasExifGps = false;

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

  const img = await loadImageFromBlob(file);
  const thumbnail = resizeToDataUrl(img, 260, 0.82, true);
  const imageBlob = await resizeToBlob(img, 1920, 0.88);

  return {
    thumbnail,
    imageBlob,
    lat,
    lng,
    takenAt,
    cameraModel,
    hasExifGps,
  };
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
