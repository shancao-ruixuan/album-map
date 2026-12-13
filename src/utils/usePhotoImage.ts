import { useEffect, useState } from 'react';
import { getPhotoImage } from './db';

/**
 * 按需读取某张照片的大图：从 IndexedDB 取出 Blob → createObjectURL。
 * 切换照片或卸载时 revokeObjectURL，避免内存泄漏。
 * 读取期间 url 为 null，调用方可以先用缩略图占位。
 */
export function usePhotoImage(photoId: string | null): { url: string | null; loading: boolean } {
  const [state, setState] = useState<{ id: string | null; url: string | null }>({
    id: null,
    url: null,
  });

  useEffect(() => {
    if (!photoId) {
      setState({ id: null, url: null });
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setState({ id: photoId, url: null });

    getPhotoImage(photoId).then((blob) => {
      if (cancelled || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setState({ id: photoId, url: objectUrl });
    });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoId]);

  // 切换照片的瞬间，旧 url 属于上一张，不能显示
  const url = state.id === photoId ? state.url : null;
  return { url, loading: photoId !== null && url === null };
}
