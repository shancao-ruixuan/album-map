import { useSyncExternalStore } from 'react';

/**
 * 地图数据源区域判断
 *  - cn     : 国内网络 → 天地图瓦片 + 天地图地名搜索/反查
 *  - global : 海外网络 → Esri 瓦片 + Nominatim（OpenStreetMap）
 *
 * 判断优先级：
 *  1. 手动选择（URL ?region=cn|global|auto，或设置面板，持久化到 localStorage）
 *  2. 未配置天地图 Key → 一律 global
 *  3. 系统时区属于中国大陆 → cn（同步判断，地图首屏不等待）
 *  4. 其余情况异步探测 Esri 瓦片是否可达：不可达 → 视为国内网络，切换到 cn
 */

export type Region = 'cn' | 'global';
export type RegionMode = 'auto' | Region;

export const TIANDITU_KEY: string = (import.meta.env.VITE_TIANDITU_KEY ?? '').trim();
export const hasTiandituKey = TIANDITU_KEY.length > 0;

const MODE_STORAGE_KEY = 'photo-map:region-mode';
const PROBE_STORAGE_KEY = 'photo-map:esri-probe';
const PROBE_TTL_MS = 60 * 60 * 1000;
const PROBE_TIMEOUT_MS = 3500;
const PROBE_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/0/0/0';

// 中国大陆使用的 IANA 时区（不含港澳台，它们访问 Esri 一般没问题）
const MAINLAND_TIMEZONES = new Set([
  'Asia/Shanghai',
  'Asia/Chongqing',
  'Asia/Harbin',
  'Asia/Urumqi',
  'Asia/Kashgar',
  'PRC',
]);

interface InternalState {
  mode: RegionMode;
  /** Esri 探测结果：'global' = Esri 可达；'cn' = Esri 不可达；null = 未探测 */
  probe: Region | null;
}

export interface RegionSnapshot {
  mode: RegionMode;
  /** 实际生效的区域 */
  region: Region;
  /** 是否配置了天地图 Key（未配置时无法使用国内数据源） */
  keyAvailable: boolean;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readInitialMode(): RegionMode {
  const storage = safeStorage();
  try {
    const q = new URLSearchParams(window.location.search).get('region');
    if (q === 'cn' || q === 'global' || q === 'auto') {
      if (q === 'auto') storage?.removeItem(MODE_STORAGE_KEY);
      else storage?.setItem(MODE_STORAGE_KEY, q);
      return q;
    }
    const saved = storage?.getItem(MODE_STORAGE_KEY);
    if (saved === 'cn' || saved === 'global') return saved;
  } catch {
    // ignore
  }
  return 'auto';
}

function readCachedProbe(): Region | null {
  try {
    const raw = safeStorage()?.getItem(PROBE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { value: Region; at: number };
    if (Date.now() - parsed.at > PROBE_TTL_MS) return null;
    return parsed.value === 'cn' || parsed.value === 'global' ? parsed.value : null;
  } catch {
    return null;
  }
}

function guessByTimezone(): Region {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return MAINLAND_TIMEZONES.has(tz) ? 'cn' : 'global';
  } catch {
    return 'global';
  }
}

function resolveRegion(s: InternalState): Region {
  if (!hasTiandituKey) return 'global';
  if (s.mode !== 'auto') return s.mode;
  if (guessByTimezone() === 'cn') return 'cn';
  return s.probe ?? 'global';
}

const state: InternalState = { mode: readInitialMode(), probe: readCachedProbe() };

function computeSnapshot(): RegionSnapshot {
  return { mode: state.mode, region: resolveRegion(state), keyAvailable: hasTiandituKey };
}

let snapshot: RegionSnapshot = computeSnapshot();
const listeners = new Set<() => void>();

function emit() {
  const next = computeSnapshot();
  if (next.mode === snapshot.mode && next.region === snapshot.region) return;
  snapshot = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 非 React 代码（如 geocode.ts）读取当前生效区域 */
export function getRegion(): Region {
  return snapshot.region;
}

/** React 组件读取区域状态，区域变化时自动重渲染 */
export function useRegion(): RegionSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

/** 手动切换数据源（auto / cn / global），并记住选择 */
export function setRegionMode(mode: RegionMode) {
  state.mode = mode;
  const storage = safeStorage();
  try {
    if (mode === 'auto') storage?.removeItem(MODE_STORAGE_KEY);
    else storage?.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
  emit();
  if (mode === 'auto') startRegionProbe();
}

function probeEsriReachable(): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), PROBE_TIMEOUT_MS);
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    img.src = `${PROBE_TILE_URL}?_=${Date.now()}`;
  });
}

let probing = false;

/**
 * 时区不是中国大陆、又处于自动模式时，探测 Esri 是否可达：
 * 不可达（常见于国内网络 / 时区被改）则自动切换到国内数据源。
 */
export function startRegionProbe() {
  if (probing || !hasTiandituKey) return;
  if (state.mode !== 'auto' || guessByTimezone() === 'cn') return;
  if (readCachedProbe()) {
    state.probe = readCachedProbe();
    emit();
    return;
  }
  probing = true;
  probeEsriReachable()
    .then((ok) => {
      state.probe = ok ? 'global' : 'cn';
      try {
        safeStorage()?.setItem(
          PROBE_STORAGE_KEY,
          JSON.stringify({ value: state.probe, at: Date.now() })
        );
      } catch {
        // ignore
      }
      emit();
    })
    .finally(() => {
      probing = false;
    });
}
