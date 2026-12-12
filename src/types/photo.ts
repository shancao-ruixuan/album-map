export interface PhotoItem {
  id: string;
  title: string;
  note?: string;
  thumbnail: string;
  imageUrl: string;
  lat: number | null;
  lng: number | null;
  placeName?: string;
  takenAt: number;
  createdAt: number;
  source: 'camera' | 'upload' | 'demo';
  cameraModel?: string;
  hasExifGps?: boolean;
  isFavorite?: boolean;
}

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
