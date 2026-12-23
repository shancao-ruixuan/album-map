import { reverseGeocodePlace } from './geocode';
import { getRegion } from './region';
import type { ReversePlaceResult } from './cityAdmin';

/**
 * 后台地名补全队列。
 *
 * 上传照片时只保存坐标，地名（placeName）稍后在后台逐张解析并回填，
 * 这样「添加到地图」不必等待几十次网络请求。
 *
 * - 国内（天地图）并发 4；海外（Nominatim 限制约 1 次/秒）并发 1，且请求间隔 ≥ 1.1s
 * - 同一个任务只入队一次；失败的任务本次会话内不再重试（下次加载页面会重新尝试）
 */
export interface PlaceNameTask {
  id: string;
  lat: number;
  lng: number;
}

interface QueueOptions {
  /** 出队时再确认一次是否仍需要解析（照片可能已被删除/已有地名） */
  isNeeded: (id: string) => boolean;
  /** 解析成功后回调（含城市 adcode，海外城市码为空字符串） */
  onResolved: (id: string, place: ReversePlaceResult) => void | Promise<void>;
}

const queued = new Set<string>();
const attempted = new Set<string>();
const pending: PlaceNameTask[] = [];
let running = 0;
let lastGlobalRequestAt = 0;
let options: QueueOptions | null = null;

function concurrency(): number {
  return getRegion() === 'cn' ? 4 : 1;
}

async function runWorker(): Promise<void> {
  running++;
  try {
    while (pending.length > 0 && options) {
      const task = pending.shift()!;
      queued.delete(task.id);
      if (!options.isNeeded(task.id)) continue;

      if (getRegion() !== 'cn') {
        const wait = lastGlobalRequestAt + 1100 - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        lastGlobalRequestAt = Date.now();
      }

      const place = await reverseGeocodePlace(task.lat, task.lng);
      if (place && options && options.isNeeded(task.id)) {
        await options.onResolved(task.id, place);
      }
    }
  } finally {
    running--;
  }
}

function pump(): void {
  while (running < concurrency() && pending.length > running) {
    void runWorker();
  }
  if (running === 0 && pending.length > 0) void runWorker();
}

export function enqueuePlaceNames(tasks: PlaceNameTask[], opts: QueueOptions): void {
  options = opts;
  for (const t of tasks) {
    if (queued.has(t.id) || attempted.has(t.id)) continue;
    queued.add(t.id);
    attempted.add(t.id);
    pending.push(t);
  }
  pump();
}
