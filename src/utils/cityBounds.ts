import type { GeoJsonObject } from 'geojson';
import { getMeta, setMeta } from './db';

const memory = new Map<string, GeoJsonObject>();
const inflight = new Map<string, Promise<GeoJsonObject | null>>();

function cacheKey(adcode: string): string {
  return `cityBound:${adcode}`;
}

function isGeoJson(value: unknown): value is GeoJsonObject {
  if (!value || typeof value !== 'object') return false;
  const t = (value as { type?: string }).type;
  return t === 'FeatureCollection' || t === 'Feature' || t === 'Polygon' || t === 'MultiPolygon';
}

async function fetchBound(adcode: string): Promise<GeoJsonObject | null> {
  const url = `https://geo.datav.aliyun.com/areas_v3/bound/${adcode}.json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    // DataV CDN 对非 datav.aliyun.com 的 Referer 返回 403；生产站点需不带 Referer
    const res = await fetch(url, {
      signal: controller.signal,
      referrerPolicy: 'no-referrer',
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return isGeoJson(data) ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 按需拉取城市边界；内存 + IndexedDB meta 缓存 */
export async function getCityBound(adcode: string): Promise<GeoJsonObject | null> {
  if (!/^\d{6}$/.test(adcode)) return null;
  const hit = memory.get(adcode);
  if (hit) return hit;

  const pending = inflight.get(adcode);
  if (pending) return pending;

  const task = (async () => {
    const stored = await getMeta<unknown>(cacheKey(adcode));
    if (isGeoJson(stored)) {
      memory.set(adcode, stored);
      return stored;
    }
    const fetched = await fetchBound(adcode);
    if (fetched) {
      memory.set(adcode, fetched);
      await setMeta(cacheKey(adcode), fetched);
    }
    return fetched;
  })();

  inflight.set(adcode, task);
  try {
    return await task;
  } finally {
    inflight.delete(adcode);
  }
}

export async function getCityBounds(adcodes: string[]): Promise<Map<string, GeoJsonObject>> {
  const unique = [...new Set(adcodes)];
  const entries = await Promise.all(
    unique.map(async (code) => [code, await getCityBound(code)] as const)
  );
  const out = new Map<string, GeoJsonObject>();
  for (const [code, geo] of entries) {
    if (geo) out.set(code, geo);
  }
  return out;
}