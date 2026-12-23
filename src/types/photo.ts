export interface PhotoItem {
  id: string;
  title: string;
  note?: string;
  /** 260px 方形缩略图 DataURL，随元数据一起常驻内存（用于地图 Pin / 列表） */
  thumbnail: string;
  lat: number | null;
  lng: number | null;
  placeName?: string;
  /** 去过城市的国标 adcode（地级市 / 直辖市）。空字符串表示已解析但不是国内城市 */
  adminCityAdcode?: string;
  adminCityName?: string;
  takenAt: number;
  createdAt: number;
  source: 'camera' | 'upload' | 'demo';
  cameraModel?: string;
  hasExifGps?: boolean;
  isFavorite?: boolean;
}

/**
 * 待保存的照片：元数据 + 大图 Blob。
 * 大图（最长边 ≤1920）单独存在 IndexedDB 的 images 表，不进入 App 的 photos 状态；
 * 查看大图时通过 getPhotoImage(id) 按需读取。
 */
export type PhotoDraft = PhotoItem & { imageBlob?: Blob };

export type MapStyleId = 'apple' | 'satellite' | 'dark' | 'minimal';

export type ClusterDensity = 'compact' | 'standard' | 'expanded';

export interface UserLocation {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
}

export interface PlaceSearchResult {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  zoom?: number;
}

export type PinMode =
  | null
  | { type: 'relocate'; photoId: string; photoTitle: string }
  | { type: 'place-unpinned'; photoIds: string[] }
  | { type: 'drop-new' };

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
}
