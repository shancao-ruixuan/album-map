import type { PhotoItem } from '../types/photo';

/** 直辖市：足迹按省级（全市）高亮，不用下辖区 */
const MUNICIPALITY_PREFIX = new Set(['11', '12', '31', '50']);

export interface VisitedCity {
  adcode: string;
  name: string;
  photoCount: number;
}

export interface ReversePlaceResult {
  placeName: string;
  /** 地级市 / 直辖市 adcode；空字符串表示已解析但不是国内城市 */
  adminCityAdcode: string;
  adminCityName: string;
}

/** 演示数据与地名兜底：placeName 首段 → 城市 */
const CITY_BY_NAME: Record<string, { adcode: string; name: string }> = {
  北京市: { adcode: '110000', name: '北京市' },
  北京: { adcode: '110000', name: '北京市' },
  天津市: { adcode: '120000', name: '天津市' },
  天津: { adcode: '120000', name: '天津市' },
  上海市: { adcode: '310000', name: '上海市' },
  上海: { adcode: '310000', name: '上海市' },
  重庆市: { adcode: '500000', name: '重庆市' },
  重庆: { adcode: '500000', name: '重庆市' },
  杭州市: { adcode: '330100', name: '杭州市' },
  杭州: { adcode: '330100', name: '杭州市' },
  成都市: { adcode: '510100', name: '成都市' },
  成都: { adcode: '510100', name: '成都市' },
  三亚市: { adcode: '460200', name: '三亚市' },
  三亚: { adcode: '460200', name: '三亚市' },
};

/** 天地图 156xxxxxx 或 6 位国标码 → 6 位 adcode */
export function toGbAdcode(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length >= 9 && digits.startsWith('156')) return digits.slice(3, 9);
  if (digits.length === 6) return digits;
  return null;
}

/**
 * 把区县/市级码收成足迹用的「城市」码：
 * 直辖市 → xx0000；其余 → 前 4 位 + 00（地级市）。
 */
export function toPrefectureAdcode(raw: unknown): string | null {
  const code = toGbAdcode(raw);
  if (!code) return null;
  const prefix = code.slice(0, 2);
  if (MUNICIPALITY_PREFIX.has(prefix)) return `${prefix}0000`;
  if (code.endsWith('0000')) return null;
  return `${code.slice(0, 4)}00`;
}

export function cityFromTiandituComponent(comp: Record<string, unknown> | null | undefined): {
  adcode: string;
  name: string;
} | null {
  if (!comp) return null;
  const cityCode = toPrefectureAdcode(comp.city_code);
  const provinceCode = toGbAdcode(comp.province_code);
  const countyCity = toPrefectureAdcode(comp.county_code);

  let adcode = cityCode;
  if (!adcode && provinceCode && MUNICIPALITY_PREFIX.has(provinceCode.slice(0, 2))) {
    adcode = `${provinceCode.slice(0, 2)}0000`;
  }
  if (!adcode) adcode = countyCity;
  if (!adcode) return null;

  const cityName = typeof comp.city === 'string' ? comp.city.trim() : '';
  const provinceName = typeof comp.province === 'string' ? comp.province.trim() : '';
  const name =
    cityName ||
    (MUNICIPALITY_PREFIX.has(adcode.slice(0, 2)) ? provinceName : '') ||
    provinceName ||
    adcode;
  return { adcode, name };
}

export function cityFromPlaceName(placeName: string | undefined): { adcode: string; name: string } | null {
  if (!placeName) return null;
  const head = placeName.split(/[·,，]/)[0]?.trim();
  if (!head) return null;
  return CITY_BY_NAME[head] ?? null;
}

export function demoCityFields(placeName: string): Pick<PhotoItem, 'adminCityAdcode' | 'adminCityName'> {
  const city = cityFromPlaceName(placeName);
  if (!city) return {};
  return { adminCityAdcode: city.adcode, adminCityName: city.name };
}

/** 从照片列表去重得到去过的国内城市 */
export function collectVisitedCities(photos: PhotoItem[]): VisitedCity[] {
  const map = new Map<string, VisitedCity>();
  for (const p of photos) {
    if (p.lat === null || p.lng === null) continue;
    let adcode = p.adminCityAdcode?.trim() || '';
    let name = p.adminCityName?.trim() || '';
    if (!adcode) {
      const fallback = cityFromPlaceName(p.placeName);
      if (!fallback) continue;
      adcode = fallback.adcode;
      name = fallback.name;
    }
    if (!/^\d{6}$/.test(adcode)) continue;
    const prev = map.get(adcode);
    if (prev) {
      prev.photoCount += 1;
      if (!prev.name && name) prev.name = name;
    } else {
      map.set(adcode, { adcode, name: name || adcode, photoCount: 1 });
    }
  }
  return [...map.values()].sort((a, b) => b.photoCount - a.photoCount || a.name.localeCompare(b.name, 'zh'));
}

export function needsCityBackfill(photo: PhotoItem): boolean {
  if (photo.lat === null || photo.lng === null) return false;
  if (!photo.placeName) return true;
  return photo.adminCityAdcode === undefined;
}