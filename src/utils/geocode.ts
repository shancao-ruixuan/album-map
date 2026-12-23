import type { PlaceSearchResult } from '../types/photo';
import { formatCoords } from './imageUtils';
import { TIANDITU_KEY, getRegion } from './region';
import { cityFromPlaceName, cityFromTiandituComponent, type ReversePlaceResult } from './cityAdmin';

const reverseCache = new Map<string, ReversePlaceResult>();

const TIANDITU_TIMEOUT_MS = 4000;

async function fetchJson(url: string, timeoutMs: number): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** 天地图逆地理编码：地名 + 地级市 adcode。境外或失败返回 null */
async function reverseGeocodeTianditu(lat: number, lng: number): Promise<ReversePlaceResult | null> {
  try {
    const postStr = encodeURIComponent(JSON.stringify({ lon: lng, lat, ver: 1 }));
    const data = await fetchJson(
      `https://api.tianditu.gov.cn/geocoder?postStr=${postStr}&type=geocode&tk=${TIANDITU_KEY}`,
      TIANDITU_TIMEOUT_MS
    );
    if (String(data?.status) !== '0') return null;
    const comp = data?.result?.addressComponent;
    if (!comp) return null;
    // 直辖市 city 为空，此时用 province（如“上海市”）
    const city = comp.city || comp.province || '';
    const sub = comp.county || comp.town || comp.road || '';
    const formatted = [city, sub].filter(Boolean).slice(0, 2).join(' · ');
    if (!formatted) return null;
    const admin = cityFromTiandituComponent(comp);
    const fromName = cityFromPlaceName(formatted);
    return {
      placeName: formatted,
      adminCityAdcode: admin?.adcode || fromName?.adcode || '',
      adminCityName: admin?.name || fromName?.name || '',
    };
  } catch {
    return null;
  }
}

/** 天地图地名搜索（全球范围，queryType 7）；失败返回 [] */
async function searchTianditu(query: string): Promise<PlaceSearchResult[]> {
  try {
    const postStr = encodeURIComponent(
      JSON.stringify({
        keyWord: query,
        level: 11,
        mapBound: '-180,-90,180,90',
        queryType: 7,
        start: 0,
        count: 8,
      })
    );
    const data = await fetchJson(
      `https://api.tianditu.gov.cn/v2/search?postStr=${postStr}&type=query&tk=${TIANDITU_KEY}`,
      TIANDITU_TIMEOUT_MS
    );
    const results: PlaceSearchResult[] = [];

    const push = (name: unknown, address: unknown, lonlat: unknown, zoom: number) => {
      if (typeof lonlat !== 'string') return;
      const [lngStr, latStr] = lonlat.split(',');
      const lng = Number(lngStr);
      const lat = Number(latStr);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const shortName = String(name || query);
      const addr = typeof address === 'string' && address.trim() ? address.trim() : shortName;
      results.push({ name: shortName, displayName: addr, lat, lng, zoom });
    };

    if (Array.isArray(data?.pois)) {
      for (const p of data.pois) push(p?.name, p?.address, p?.lonlat, 15);
    }
    if (data?.area) {
      for (const a of [].concat(data.area)) push((a as any)?.name, (a as any)?.name, (a as any)?.lonlat, 11);
    }
    return results;
  } catch {
    return [];
  }
}

/** Nominatim 地名搜索（海外 / 天地图无结果时的兜底）；失败返回 [] */
async function searchNominatim(query: string): Promise<PlaceSearchResult[]> {
  try {
    const items = await fetchJson(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
        query
      )}&limit=6&accept-language=zh-CN`,
      3500
    );
    if (!Array.isArray(items)) return [];
    return items.map((item) => {
      const display = String(item.display_name || item.name || query);
      const shortName = String(item.name || display.split(',')[0]);
      return {
        name: shortName,
        displayName: display,
        lat: Number(item.lat),
        lng: Number(item.lon),
        zoom: 13,
      };
    });
  } catch {
    return [];
  }
}

const LOCAL_PLACES: PlaceSearchResult[] = [
  { name: '上海 · 外滩', displayName: '中国上海市黄浦区外滩', lat: 31.2400, lng: 121.4906, zoom: 14 },
  { name: '上海 · 陆家嘴', displayName: '中国上海市浦东新区陆家嘴', lat: 31.2397, lng: 121.4998, zoom: 14 },
  { name: '上海 · 武康路', displayName: '中国上海市徐汇区武康路', lat: 31.2063, lng: 121.4368, zoom: 15 },
  { name: '北京 · 故宫', displayName: '中国北京市东城区故宫博物院', lat: 39.9163, lng: 116.3972, zoom: 14 },
  { name: '北京 · 颐和园', displayName: '中国北京市海淀区颐和园', lat: 39.9999, lng: 116.2755, zoom: 14 },
  { name: '杭州 · 西湖', displayName: '中国浙江省杭州市西湖风景名胜区', lat: 30.2489, lng: 120.1489, zoom: 13 },
  { name: '成都 · 太古里', displayName: '中国四川省成都市锦江区远洋太古里', lat: 30.6531, lng: 104.0815, zoom: 14 },
  { name: '深圳 · 深圳湾', displayName: '中国广东省深圳市南山区深圳湾公园', lat: 22.5210, lng: 113.9430, zoom: 13 },
  { name: '广州 · 广州塔', displayName: '中国广东省广州市海珠区广州塔', lat: 23.1064, lng: 113.3245, zoom: 14 },
  { name: '三亚 · 亚龙湾', displayName: '中国海南省三亚市亚龙湾', lat: 18.2022, lng: 109.6442, zoom: 13 },
  { name: '西安 · 大雁塔', displayName: '中国陕西省西安市雁塔区大雁塔', lat: 34.2191, lng: 108.9641, zoom: 14 },
  { name: '厦门 · 鼓浪屿', displayName: '中国福建省厦门市思明区鼓浪屿', lat: 24.4472, lng: 118.0672, zoom: 14 },
  { name: '重庆 · 洪崖洞', displayName: '中国重庆市渝中区洪崖洞', lat: 29.5628, lng: 106.5789, zoom: 15 },
  { name: '香港 · 维多利亚港', displayName: '中国香港特别行政区维多利亚港', lat: 22.2930, lng: 114.1722, zoom: 13 },
  { name: '东京 · 涩谷', displayName: '日本东京都涩谷区', lat: 35.6595, lng: 139.7004, zoom: 13 },
  { name: '巴黎 · 埃菲尔铁塔', displayName: '法国巴黎埃菲尔铁塔', lat: 48.8584, lng: 2.2945, zoom: 13 },
  { name: '纽约 · 中央公园', displayName: '美国纽约曼哈顿中央公园', lat: 40.7829, lng: -73.9654, zoom: 13 },
  { name: '旧金山 · 金门大桥', displayName: '美国加州旧金山金门大桥', lat: 37.8199, lng: -122.4783, zoom: 13 },
];

function withNameFallback(result: ReversePlaceResult): ReversePlaceResult {
  if (result.adminCityAdcode) return result;
  const fromName = cityFromPlaceName(result.placeName);
  if (!fromName) return result;
  return {
    ...result,
    adminCityAdcode: fromName.adcode,
    adminCityName: fromName.name,
  };
}

/** 逆地理：地名 + 可选城市码。失败返回 null（失败结果不缓存，可稍后重试） */
export async function reverseGeocodePlace(lat: number, lng: number): Promise<ReversePlaceResult | null> {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = reverseCache.get(key);
  if (cached) return cached;

  // 国内网络：优先天地图（快、中文准确）；境外坐标或失败时继续走下面的 Nominatim
  if (getRegion() === 'cn') {
    const place = await reverseGeocodeTianditu(lat, lng);
    if (place) {
      const resolved = withNameFallback(place);
      reverseCache.set(key, resolved);
      return resolved;
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=14&accept-language=zh-CN`,
      {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
        },
      }
    );
    clearTimeout(timer);
    if (!res.ok) throw new Error('reverse failed');
    const data = await res.json();
    const addr = data?.address;
    if (addr) {
      const city = addr.city || addr.town || addr.municipality || addr.state || addr.county || '';
      const sub =
        addr.suburb ||
        addr.district ||
        addr.neighbourhood ||
        addr.village ||
        addr.tourism ||
        addr.road ||
        '';
      const formatted = [city, sub].filter(Boolean).slice(0, 2).join(' · ');
      if (formatted) {
        const resolved = withNameFallback({
          placeName: formatted,
          adminCityAdcode: '',
          adminCityName: '',
        });
        reverseCache.set(key, resolved);
        return resolved;
      }
    }
    if (typeof data?.name === 'string' && data.name.trim()) {
      const resolved = withNameFallback({
        placeName: data.name.trim(),
        adminCityAdcode: '',
        adminCityName: '',
      });
      reverseCache.set(key, resolved);
      return resolved;
    }
  } catch {
    // 网络失败：交给调用方决定如何兜底
  }

  return null;
}

/** 逆地理编码：成功返回地名，所有来源都失败返回 null */
export async function reverseGeocodeStrict(lat: number, lng: number): Promise<string | null> {
  const place = await reverseGeocodePlace(lat, lng);
  return place?.placeName ?? null;
}

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const place = await reverseGeocodePlace(lat, lng);
  if (place) return place.placeName;
  const fallback = formatCoords(lat, lng);
  reverseCache.set(`${lat.toFixed(3)},${lng.toFixed(3)}`, {
    placeName: fallback,
    adminCityAdcode: '',
    adminCityName: '',
  });
  return fallback;
}

export async function searchPlaces(query: string): Promise<PlaceSearchResult[]> {
  const q = query.trim();
  if (!q) return LOCAL_PLACES.slice(0, 6);

  const localMatches = LOCAL_PLACES.filter(
    (p) =>
      p.name.toLowerCase().includes(q.toLowerCase()) ||
      p.displayName.toLowerCase().includes(q.toLowerCase())
  );

  // 国内：天地图优先；无结果（如搜索境外地名）再兜底 Nominatim。海外：直接 Nominatim
  let remote: PlaceSearchResult[] = [];
  if (getRegion() === 'cn') {
    remote = await searchTianditu(q);
    if (remote.length === 0) remote = await searchNominatim(q);
  } else {
    remote = await searchNominatim(q);
  }

  const combined = [...localMatches];
  for (const r of remote) {
    const duplicate = combined.some(
      (c) => Math.abs(c.lat - r.lat) < 0.02 && Math.abs(c.lng - r.lng) < 0.02
    );
    if (!duplicate) combined.push(r);
  }
  return combined.slice(0, 8);
}

export function getPopularPlaces(): PlaceSearchResult[] {
  return LOCAL_PLACES.slice(0, 8);
}
