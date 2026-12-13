/**
 * 同步把 DataURL（base64）转成 Blob。
 * 用于：演示照片生成、IndexedDB v1 → v2 迁移（升级事务内不能 await 非 IDB 的异步操作，所以必须同步）。
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return new Blob([], { type: 'application/octet-stream' });
  const header = dataUrl.slice(0, comma);
  const mime = /data:([^;,]+)/.exec(header)?.[1] ?? 'application/octet-stream';
  const body = dataUrl.slice(comma + 1);

  if (!header.includes(';base64')) {
    return new Blob([decodeURIComponent(body)], { type: mime });
  }

  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  type = 'image/jpeg',
  quality = 0.88
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('canvas.toBlob 返回空'))),
      type,
      quality
    );
  });
}
