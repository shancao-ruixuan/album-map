import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import L from 'leaflet';
import Supercluster from 'supercluster';
import type {
  MapStyleId,
  PhotoItem,
  PinMode,
  UserLocation,
} from '../types/photo';
import { TIANDITU_KEY, useRegion } from '../utils/region';
import { collectTrajectoryNodes } from '../utils/trajectory';
import { collectVisitedCities } from '../utils/cityAdmin';
import { getCityBounds } from '../utils/cityBounds';
import {
  createTrajectoryCanvasLayer,
  type TrajectoryCanvasLayerHandle,
} from '../utils/trajectoryCanvasLayer';

export interface PhotoMapHandle {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  fitToPhotos: (photos: PhotoItem[]) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  getCenter: () => { lat: number; lng: number };
  getZoom: () => number;
}

interface PhotoMapProps {
  photos: PhotoItem[];
  mapStyle: MapStyleId;
  pinsVisible: boolean;
  trajectoryEnabled: boolean;
  footprintEnabled: boolean;
  dragRelocateEnabled: boolean;
  selectedPhotoId: string | null;
  userLocation: UserLocation | null;
  pinMode: PinMode;
  onSelectPhoto: (photo: PhotoItem) => void;
  onSelectCluster: (photos: PhotoItem[], title: string) => void;
  onViewportPhotosChange: (visiblePhotos: PhotoItem[]) => void;
  onMapClickForPin: (lat: number, lng: number) => void;
  onPhotoRelocated: (photoId: string, lat: number, lng: number) => void;
  onZoomChange?: (zoom: number) => void;
}

interface TileConfig {
  url: string;
  attribution: string;
  maxZoom: number;
  /** 瓦片服务实际提供的最大级别，超过后放大已有瓦片 */
  maxNativeZoom?: number;
  subdomains?: string;
  overlayUrl?: string;
  /** 给底图/注记图层加的 CSS 类（用于暗色、素雅等滤镜） */
  className?: string;
}

// ---- 国内：天地图（WGS-84 球面墨卡托，坐标可直接对应 GPS/EXIF，无需偏移转换）----
function tiandituUrl(layer: 'vec' | 'cva' | 'img' | 'cia'): string {
  return (
    `https://t{s}.tianditu.gov.cn/${layer}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0` +
    `&LAYER=${layer}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles` +
    `&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=${TIANDITU_KEY}`
  );
}

const TIANDITU_ATTRIBUTION = '&copy; <a href="https://www.tianditu.gov.cn/" target="_blank">天地图</a>';

const TIANDITU_VECTOR: TileConfig = {
  url: tiandituUrl('vec'),
  overlayUrl: tiandituUrl('cva'),
  attribution: TIANDITU_ATTRIBUTION,
  maxZoom: 19,
  maxNativeZoom: 18,
  subdomains: '01234567',
};

const TILE_CONFIGS_CN: Record<MapStyleId, TileConfig> = {
  apple: TIANDITU_VECTOR,
  minimal: { ...TIANDITU_VECTOR, className: 'tile-minimal' },
  dark: { ...TIANDITU_VECTOR, className: 'tile-dark' },
  satellite: {
    url: tiandituUrl('img'),
    overlayUrl: tiandituUrl('cia'),
    attribution: TIANDITU_ATTRIBUTION,
    maxZoom: 19,
    maxNativeZoom: 18,
    subdomains: '01234567',
  },
};

// ---- 海外：Esri ArcGIS ----
const TILE_CONFIGS_GLOBAL: Record<MapStyleId, TileConfig> = {
  apple: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 19,
  },
  minimal: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 16,
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 18,
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  },
  dark: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 16,
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  },
};

/** 固定宽松展开：尽量展示单张照片，仅重叠时折叠 */
const CLUSTER_OPTIONS = { radius: 36, maxZoom: 14 };

interface PhotoPointProps {
  photoId: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildSinglePinHtml(
  photo: PhotoItem,
  isSelected: boolean,
  draggable: boolean
): string {
  return `
    <div class="apple-photo-pin ${isSelected ? 'apple-photo-pin--selected' : ''}" title="${escapeHtml(
    photo.title
  )}">
      ${draggable ? '<div class="apple-photo-pin__drag-hint" title="拖动调整位置">✥</div>' : ''}
      <div class="apple-photo-pin__card">
        <img src="${photo.thumbnail}" alt="${escapeHtml(photo.title)}" loading="lazy" />
        ${photo.isFavorite ? '<div class="apple-photo-pin__fav">♥</div>' : ''}
      </div>
      <div class="apple-photo-pin__pointer"></div>
    </div>
  `;
}

function buildClusterPinHtml(coverPhotos: PhotoItem[], count: number): string {
  const main = coverPhotos[0];
  const back1 = coverPhotos[1];
  const back2 = coverPhotos[2];
  const countText = count > 999 ? '999+' : String(count);

  return `
    <div class="apple-photo-pin apple-photo-pin--cluster" title="包含 ${count} 张照片，点击展开查看">
      ${
        back2
          ? `<div class="apple-photo-pin__stack-back-2"><img src="${back2.thumbnail}" alt="" /></div>`
          : count >= 3
          ? `<div class="apple-photo-pin__stack-back-2"></div>`
          : ''
      }
      ${
        back1
          ? `<div class="apple-photo-pin__stack-back-1"><img src="${back1.thumbnail}" alt="" /></div>`
          : `<div class="apple-photo-pin__stack-back-1"></div>`
      }
      <div class="apple-photo-pin__card">
        <img src="${main.thumbnail}" alt="${escapeHtml(main.title)}" loading="lazy" />
      </div>
      <div class="apple-photo-pin__badge">${countText}</div>
      <div class="apple-photo-pin__pointer"></div>
    </div>
  `;
}

export const PhotoMap = forwardRef<PhotoMapHandle, PhotoMapProps>(function PhotoMap(
  {
    photos,
    mapStyle,
    pinsVisible,
    trajectoryEnabled,
    footprintEnabled,
    dragRelocateEnabled,
    selectedPhotoId,
    userLocation,
    pinMode,
    onSelectPhoto,
    onSelectCluster,
    onViewportPhotosChange,
    onMapClickForPin,
    onPhotoRelocated,
    onZoomChange,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const trajectoryLayerRef = useRef<(L.Layer & TrajectoryCanvasLayerHandle) | null>(null);
  const footprintLayerRef = useRef<L.LayerGroup | null>(null);

  const [viewTick, setViewTick] = useState(0);
  // 国内网络用天地图瓦片，海外用 Esri（见 utils/region.ts）
  const { region } = useRegion();

  // Keep latest callbacks in refs so Leaflet listeners never go stale
  const callbacksRef = useRef({
    onSelectPhoto,
    onSelectCluster,
    onViewportPhotosChange,
    onMapClickForPin,
    onPhotoRelocated,
    onZoomChange,
  });
  callbacksRef.current = {
    onSelectPhoto,
    onSelectCluster,
    onViewportPhotosChange,
    onMapClickForPin,
    onPhotoRelocated,
    onZoomChange,
  };

  const pinModeRef = useRef<PinMode>(pinMode);
  pinModeRef.current = pinMode;

  const pinnedPhotos = useMemo(
    () =>
      photos.filter(
        (p): p is PhotoItem & { lat: number; lng: number } =>
          typeof p.lat === 'number' && typeof p.lng === 'number'
      ),
    [photos]
  );

  const photoMapById = useMemo(() => {
    const m = new Map<string, PhotoItem>();
    for (const p of pinnedPhotos) m.set(p.id, p);
    return m;
  }, [pinnedPhotos]);

  const supercluster = useMemo(() => {
    const index = new Supercluster<PhotoPointProps>({
      radius: CLUSTER_OPTIONS.radius,
      maxZoom: CLUSTER_OPTIONS.maxZoom,
      minZoom: 1,
    });
    index.load(
      pinnedPhotos.map((p) => ({
        type: 'Feature',
        properties: { photoId: p.id },
        geometry: {
          type: 'Point',
          coordinates: [p.lng, p.lat],
        },
      }))
    );
    return index;
  }, [pinnedPhotos]);

  useImperativeHandle(ref, () => ({
    flyTo(lat: number, lng: number, zoom = 14) {
      mapRef.current?.flyTo([lat, lng], zoom, { duration: 0.9, easeLinearity: 0.25 });
    },
    fitToPhotos(targetPhotos: PhotoItem[]) {
      const map = mapRef.current;
      if (!map) return;
      const valid = targetPhotos.filter(
        (p): p is PhotoItem & { lat: number; lng: number } =>
          typeof p.lat === 'number' && typeof p.lng === 'number'
      );
      if (valid.length === 0) return;
      if (valid.length === 1) {
        map.flyTo([valid[0].lat, valid[0].lng], 14, { duration: 0.8 });
        return;
      }
      const bounds = L.latLngBounds(valid.map((p) => [p.lat, p.lng] as [number, number]));
      map.flyToBounds(bounds, { padding: [90, 90], maxZoom: 14, duration: 0.9 });
    },
    zoomIn() {
      mapRef.current?.zoomIn();
    },
    zoomOut() {
      mapRef.current?.zoomOut();
    },
    getCenter() {
      const c = mapRef.current?.getCenter();
      return c ? { lat: c.lat, lng: c.lng } : { lat: 31.2304, lng: 121.4737 };
    },
    getZoom() {
      return mapRef.current?.getZoom() ?? 5;
    },
  }));

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [31.5, 114.2],
      zoom: 5,
      minZoom: 2,
      maxZoom: 19,
      zoomControl: false,
      preferCanvas: false,
      worldCopyJump: true,
    });

    markersLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);

    map.createPane('footprintPane');
    const footprintPane = map.getPane('footprintPane');
    if (footprintPane) {
      footprintPane.style.zIndex = '350';
      footprintPane.style.pointerEvents = 'none';
    }
    footprintLayerRef.current = L.layerGroup([], { pane: 'footprintPane' }).addTo(map);

    map.createPane('trajectoryPane');
    const trajectoryPane = map.getPane('trajectoryPane');
    if (trajectoryPane) {
      trajectoryPane.style.zIndex = '450';
      trajectoryPane.style.pointerEvents = 'none';
    }
    const trajectoryLayer = createTrajectoryCanvasLayer('trajectoryPane');
    trajectoryLayer.addTo(map);
    trajectoryLayerRef.current = trajectoryLayer;

    const handleViewChange = () => {
      callbacksRef.current.onZoomChange?.(map.getZoom());
      setViewTick((t) => t + 1);
    };

    map.on('moveend', handleViewChange);
    map.on('zoomend', handleViewChange);
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (pinModeRef.current) {
        callbacksRef.current.onMapClickForPin(e.latlng.lat, e.latlng.lng);
      }
    });

    mapRef.current = map;
    callbacksRef.current.onZoomChange?.(map.getZoom());
    setViewTick((t) => t + 1);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch tile layers when mapStyle changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (overlayLayerRef.current) {
      map.removeLayer(overlayLayerRef.current);
      overlayLayerRef.current = null;
    }

    const cfg = (region === 'cn' ? TILE_CONFIGS_CN : TILE_CONFIGS_GLOBAL)[mapStyle];
    const base = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      maxNativeZoom: cfg.maxNativeZoom,
      subdomains: cfg.subdomains ?? 'abc',
      className: cfg.className,
      crossOrigin: true,
    }).addTo(map);
    tileLayerRef.current = base;

    if (cfg.overlayUrl) {
      overlayLayerRef.current = L.tileLayer(cfg.overlayUrl, {
        maxZoom: cfg.maxZoom,
        maxNativeZoom: cfg.maxNativeZoom,
        subdomains: cfg.subdomains ?? 'abcd',
        className: cfg.className,
        opacity: 0.9,
        crossOrigin: true,
      }).addTo(map);
    }
  }, [mapStyle, region]);

  // Toggle crosshair cursor class for pin-drop mode
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (pinMode) {
      el.classList.add('pin-drop-cursor');
    } else {
      el.classList.remove('pin-drop-cursor');
    }
  }, [pinMode]);

  // Render user location blue pulsing dot + accuracy circle
  useEffect(() => {
    const layer = userLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!userLocation) return;

    if (userLocation.accuracy && userLocation.accuracy < 5000) {
      L.circle([userLocation.lat, userLocation.lng], {
        radius: Math.max(userLocation.accuracy, 20),
        color: '#007AFF',
        weight: 1,
        opacity: 0.35,
        fillColor: '#007AFF',
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(layer);
    }

    const dotIcon = L.divIcon({
      className: 'apple-user-dot-wrapper',
      html: `<div class="apple-user-dot"><div class="apple-user-dot__pulse"></div><div class="apple-user-dot__core"></div></div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });

    L.marker([userLocation.lat, userLocation.lng], {
      icon: dotIcon,
      zIndexOffset: 2000,
      interactive: false,
    }).addTo(layer);
  }, [userLocation]);

  // Render Apple Photos clustered markers + compute viewport photos
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const bounds = map.getBounds();
    const zoom = Math.round(map.getZoom());

    // Compute visible photos in current viewport
    const visible = pinnedPhotos.filter((p) => bounds.contains([p.lat, p.lng]));
    callbacksRef.current.onViewportPhotosChange(visible);

    if (!pinsVisible || pinnedPhotos.length === 0) {
      return;
    }

    // Expand query bbox slightly so edge pins don't pop abruptly
    const padBounds = bounds.pad(0.18);
    const bbox: [number, number, number, number] = [
      Math.max(-180, padBounds.getWest()),
      Math.max(-85, padBounds.getSouth()),
      Math.min(180, padBounds.getEast()),
      Math.min(85, padBounds.getNorth()),
    ];

    const clusters = supercluster.getClusters(bbox, zoom);

    for (const feature of clusters) {
      const [lng, lat] = feature.geometry.coordinates;
      const props = feature.properties as
        | (Supercluster.ClusterProperties & { cluster: true })
        | (PhotoPointProps & { cluster?: false });

      if ('cluster' in props && props.cluster) {
        const clusterId = props.cluster_id;
        const pointCount = props.point_count;
        const leafFeatures = supercluster.getLeaves(clusterId, 3);
        const coverPhotos = leafFeatures
          .map((lf) => photoMapById.get(lf.properties.photoId))
          .filter((p): p is PhotoItem => Boolean(p))
          .sort((a, b) => b.takenAt - a.takenAt);

        if (coverPhotos.length === 0) continue;

        const icon = L.divIcon({
          className: 'apple-pin-container',
          html: buildClusterPinHtml(coverPhotos, pointCount),
          iconSize: [66, 74],
          iconAnchor: [33, 72],
        });

        const marker = L.marker([lat, lng], {
          icon,
          zIndexOffset: 300 + Math.min(pointCount, 500),
        });

        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (pinModeRef.current) {
            callbacksRef.current.onMapClickForPin(lat, lng);
            return;
          }

          const allLeaves = supercluster.getLeaves(clusterId, Infinity);
          const clusterPhotos = allLeaves
            .map((lf) => photoMapById.get(lf.properties.photoId))
            .filter((p): p is PhotoItem => Boolean(p))
            .sort((a, b) => b.takenAt - a.takenAt);

          // Check geographic spread of photos inside cluster
          let minLat = Infinity,
            maxLat = -Infinity,
            minLng = Infinity,
            maxLng = -Infinity;
          for (const cp of clusterPhotos) {
            if (cp.lat !== null && cp.lng !== null) {
              minLat = Math.min(minLat, cp.lat);
              maxLat = Math.max(maxLat, cp.lat);
              minLng = Math.min(minLng, cp.lng);
              maxLng = Math.max(maxLng, cp.lng);
            }
          }
          const span = Math.max(maxLat - minLat, maxLng - minLng);
          const expansionZoom = Math.min(
            supercluster.getClusterExpansionZoom(clusterId),
            17
          );

          // Derive concise area label
          const firstPlace = clusterPhotos.find((p) => p.placeName)?.placeName;
          const areaLabel = firstPlace
            ? firstPlace.split('·')[0].trim()
            : `此区域`;

          if (span > 0.002 && map.getZoom() < expansionZoom) {
            map.flyTo([lat, lng], Math.min(expansionZoom, 16), {
              duration: 0.85,
            });
          }
          callbacksRef.current.onSelectCluster(
            clusterPhotos,
            `${areaLabel} · ${clusterPhotos.length} 张照片`
          );
        });

        marker.addTo(layer);
      } else {
        const photo = photoMapById.get(props.photoId);
        if (!photo || photo.lat === null || photo.lng === null) continue;

        const isSelected = selectedPhotoId === photo.id;
        const icon = L.divIcon({
          className: 'apple-pin-container',
          html: buildSinglePinHtml(photo, isSelected, dragRelocateEnabled),
          iconSize: [62, 70],
          iconAnchor: [31, 68],
        });

        const marker = L.marker([lat, lng], {
          icon,
          draggable: dragRelocateEnabled && !pinModeRef.current,
          zIndexOffset: isSelected ? 1200 : 100,
        });

        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (pinModeRef.current) {
            callbacksRef.current.onMapClickForPin(lat, lng);
            return;
          }
          callbacksRef.current.onSelectPhoto(photo);
        });

        if (dragRelocateEnabled) {
          marker.on('dragend', () => {
            const pos = marker.getLatLng();
            callbacksRef.current.onPhotoRelocated(photo.id, pos.lat, pos.lng);
          });
        }

        marker.addTo(layer);
      }
    }

  }, [
    supercluster,
    pinnedPhotos,
    photoMapById,
    pinsVisible,
    dragRelocateEnabled,
    selectedPhotoId,
    viewTick,
  ]);

  // 足迹：按照片所在地级市 / 直辖市高亮行政区
  useEffect(() => {
    const layer = footprintLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!footprintEnabled) return;

    const cities = collectVisitedCities(photos);
    if (cities.length === 0) return;

    let cancelled = false;
    const dark = mapStyle === 'dark' || mapStyle === 'satellite';
    void getCityBounds(cities.map((c) => c.adcode)).then((bounds) => {
      if (cancelled) return;
      layer.clearLayers();
      bounds.forEach((geo) => {
        L.geoJSON(geo, {
          interactive: false,
          pane: 'footprintPane',
          style: {
            color: dark ? '#5eead4' : '#0f766e',
            weight: 2,
            opacity: 0.95,
            fillColor: dark ? '#2dd4bf' : '#0d9488',
            fillOpacity: dark ? 0.42 : 0.38,
          },
        }).addTo(layer);
      });
    });

    return () => {
      cancelled = true;
    };
  }, [footprintEnabled, photos, mapStyle]);

  // 轨迹：全库按当前缩放展开后的图钉，Canvas 贝塞尔迁徙动画
  useEffect(() => {
    const layer = trajectoryLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    if (!trajectoryEnabled || pinnedPhotos.length === 0) {
      layer.setTrajectory([], false);
      return;
    }

    const zoom = Math.round(map.getZoom());
    const nodes = collectTrajectoryNodes(supercluster, photoMapById, undefined, zoom);
    layer.setTrajectory(nodes, nodes.length >= 2);
  }, [supercluster, photoMapById, pinnedPhotos.length, trajectoryEnabled, viewTick]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      aria-label="照片交互地图"
    />
  );
});
