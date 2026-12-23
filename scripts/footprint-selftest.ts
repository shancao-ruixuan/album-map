/**
 * 足迹城市码归一化自测。
 * 运行：pnpm test:footprint
 */
import {
  cityFromPlaceName,
  cityFromTiandituComponent,
  collectVisitedCities,
  toPrefectureAdcode,
} from '../src/utils/cityAdmin';
import type { PhotoItem } from '../src/types/photo';

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
}

assert(toPrefectureAdcode('156330100') === '330100', '杭州 city_code');
assert(toPrefectureAdcode('156330106') === '330100', '西湖区收到杭州市');
assert(toPrefectureAdcode('156310115') === '310000', '浦东收到上海市');
assert(toPrefectureAdcode('156110101') === '110000', '东城收到北京市');

const hangzhou = cityFromTiandituComponent({
  city: '杭州市',
  city_code: '156330100',
  county_code: '156330106',
  province: '浙江省',
  province_code: '156330000',
});
assert(hangzhou?.adcode === '330100' && hangzhou.name === '杭州市', '天地图杭州');

const shanghai = cityFromTiandituComponent({
  city: '',
  city_code: '',
  county: '浦东新区',
  county_code: '156310115',
  province: '上海市',
  province_code: '156310000',
});
assert(shanghai?.adcode === '310000' && shanghai.name === '上海市', '天地图上海直辖市');

assert(cityFromPlaceName('杭州市 · 西湖')?.adcode === '330100', '地名兜底杭州');
assert(cityFromPlaceName('上海市 · 外滩')?.adcode === '310000', '地名兜底上海');

const photos: PhotoItem[] = [
  {
    id: '1',
    title: 'a',
    thumbnail: '',
    lat: 30.2,
    lng: 120.1,
    placeName: '杭州市 · 西湖',
    takenAt: 1,
    createdAt: 1,
    source: 'demo',
    adminCityAdcode: '330100',
    adminCityName: '杭州市',
  },
  {
    id: '2',
    title: 'b',
    thumbnail: '',
    lat: 30.3,
    lng: 120.2,
    placeName: '杭州市 · 灵隐',
    takenAt: 1,
    createdAt: 1,
    source: 'demo',
  },
  {
    id: '3',
    title: 'c',
    thumbnail: '',
    lat: 31.2,
    lng: 121.5,
    placeName: '上海市 · 外滩',
    takenAt: 1,
    createdAt: 1,
    source: 'demo',
    adminCityAdcode: '310000',
    adminCityName: '上海市',
  },
];
const cities = collectVisitedCities(photos);
assert(cities.length === 2, `去重后应为 2 城，实际 ${cities.length}`);
assert(cities.find((c) => c.adcode === '330100')?.photoCount === 2, '杭州 2 张');

console.log('PASS: 足迹城市码与去重校验通过');