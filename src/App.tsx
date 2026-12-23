import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Move, Upload, X } from 'lucide-react';
import type {
  MapStyleId,
  PhotoDraft,
  PhotoItem,
  PinMode,
  PlaceSearchResult,
  ToastMessage,
  UserLocation,
} from './types/photo';
import {
  clearAllPhotos,
  deletePhoto,
  getAllPhotos,
  getMeta,
  savePhoto,
  savePhotos,
  setMeta,
  toPhotoItem,
} from './utils/db';
import { generateDemoPhotos } from './utils/demoPhotos';
import { enqueuePlaceNames } from './utils/placeNameQueue';
import { reverseGeocode, reverseGeocodePlace } from './utils/geocode';
import { collectVisitedCities, needsCityBackfill } from './utils/cityAdmin';
import { createId } from './utils/imageUtils';
import {
  downloadBackupBlob,
  exportBackupBlob,
  importBackupZip,
  peekBackupZip,
  selfTestBackupZipRoundtrip,
  type ImportBackupMode,
} from './utils/backup';
import { PhotoMap, type PhotoMapHandle } from './components/PhotoMap';
import { TopBar } from './components/TopBar';
import { FloatingActions } from './components/FloatingActions';
import { ClusterDrawer, type DrawerState } from './components/ClusterDrawer';
import { CameraModal } from './components/CameraModal';
import { UploadModal } from './components/UploadModal';
import { PhotoLightbox } from './components/PhotoLightbox';
import { ToastStack } from './components/Toast';
import { BackupModal } from './components/BackupModal';

export default function App() {
  const mapRef = useRef<PhotoMapHandle | null>(null);

  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  // 始终指向最新的 photos，供后台任务（地名补全）读取，避免闭包过期
  const photosRef = useRef<PhotoItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Map & visual states
  const [mapStyle, setMapStyle] = useState<MapStyleId>('apple');
  const [pinsVisible, setPinsVisible] = useState(true);
  const [trajectoryEnabled, setTrajectoryEnabled] = useState(false);
  const [footprintEnabled, setFootprintEnabled] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [dragRelocateEnabled, setDragRelocateEnabled] = useState(false);

  // Geolocation
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [locating, setLocating] = useState(false);

  // Drawer & selection states
  const [drawerState, setDrawerState] = useState<DrawerState>('collapsed');
  const [viewportPhotos, setViewportPhotos] = useState<PhotoItem[]>([]);
  const [activeCluster, setActiveCluster] = useState<{
    photos: PhotoItem[];
    title: string;
  } | null>(null);
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);

  // Modals & pin-drop workflows
  const [cameraOpen, setCameraOpen] = useState(false);
  const [uploadState, setUploadState] = useState<{
    open: boolean;
    initialFiles: File[];
    presetCoord: { lat: number; lng: number } | null;
  }>({ open: false, initialFiles: [], presetCoord: null });
  const [pinMode, setPinMode] = useState<PinMode>(null);
  const [windowDragOver, setWindowDragOver] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = createId();
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  // Load persisted photos or initialize demo travel footprints on first visit
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const existing = await getAllPhotos();
      const initialized = await getMeta<boolean>('demoInitialized');
      if (cancelled) return;

      if (existing.length === 0 && !initialized) {
        const demoDrafts = generateDemoPhotos();
        await savePhotos(demoDrafts);
        await setMeta('demoInitialized', true);
        const demos = demoDrafts.map(toPhotoItem);
        if (!cancelled) {
          setPhotos(demos);
          setLoaded(true);
          setTimeout(() => mapRef.current?.fitToPhotos(demos), 350);
        }
      } else {
        setPhotos(existing);
        setLoaded(true);
        if (existing.length > 0) {
          setTimeout(() => mapRef.current?.fitToPhotos(existing), 350);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Derived collections
  const displayedPhotos = useMemo(
    () => (onlyFavorites ? photos.filter((p) => p.isFavorite) : photos),
    [photos, onlyFavorites]
  );

  const unpinnedPhotos = useMemo(
    () => photos.filter((p) => p.lat === null || p.lng === null),
    [photos]
  );

  const visitedCities = useMemo(() => collectVisitedCities(displayedPhotos), [displayedPhotos]);

  const drawerPhotos = activeCluster ? activeCluster.photos : viewportPhotos;
  const drawerTitle = activeCluster
    ? activeCluster.title
    : `当前视野 · ${viewportPhotos.length} 张照片`;

  const activeLightboxPhoto = useMemo(
    () => (lightboxPhotoId ? photos.find((p) => p.id === lightboxPhotoId) ?? null : null),
    [photos, lightboxPhotoId]
  );

  const lightboxList = useMemo(() => {
    if (!activeLightboxPhoto) return [];
    if (drawerPhotos.some((p) => p.id === activeLightboxPhoto.id)) {
      return drawerPhotos;
    }
    return displayedPhotos;
  }, [activeLightboxPhoto, drawerPhotos, displayedPhotos]);

  // Keep activeCluster synchronized if photos get edited/deleted
  useEffect(() => {
    if (!activeCluster) return;
    const byId = new Map(photos.map((p) => [p.id, p]));
    const refreshed = activeCluster.photos
      .map((p) => byId.get(p.id))
      .filter((p): p is PhotoItem => Boolean(p));
    if (refreshed.length === 0) {
      setActiveCluster(null);
    } else if (refreshed.length !== activeCluster.photos.length) {
      setActiveCluster({
        photos: refreshed,
        title: activeCluster.title.replace(/\d+ 张照片/, `${refreshed.length} 张照片`),
      });
    }
  }, [photos, activeCluster]);

  // Geolocation handler
  const handleLocateMe = useCallback(() => {
    if (!navigator.geolocation) {
      pushToast('当前浏览器不支持地理位置定位', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const loc: UserLocation = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: Date.now(),
        };
        setUserLocation(loc);
        setLocating(false);
        mapRef.current?.flyTo(loc.lat, loc.lng, 14);
        const place = await reverseGeocode(loc.lat, loc.lng);
        pushToast(`已定位到：${place}`, 'success');
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          pushToast('定位权限被拒绝，请在浏览器地址栏开启定位权限，或直接搜索地点', 'warning');
        } else if (err.code === err.TIMEOUT) {
          pushToast('获取定位超时，请检查系统定位服务后重试', 'warning');
        } else {
          pushToast('暂无法获取当前位置，您可使用搜索栏或地图点击标点', 'warning');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, [pushToast]);

  // Save camera photo
  const handleSaveCameraPhoto = useCallback(
    async (draft: PhotoDraft, needManualPin: boolean) => {
      await savePhoto(draft);
      const photo = toPhotoItem(draft);
      setPhotos((prev) => [photo, ...prev]);

      if (needManualPin) {
        setPinMode({ type: 'place-unpinned', photoIds: [photo.id] });
        pushToast('照片已拍摄，请在地图上点击想要标记的位置', 'info');
      } else if (photo.lat !== null && photo.lng !== null) {
        setPinsVisible(true);
        mapRef.current?.flyTo(photo.lat, photo.lng, 15);
        pushToast(`已保存并标记到 ${photo.placeName || '地图'}`, 'success');
      }
    },
    [pushToast]
  );

  // 后台补全地名：只依赖 ref，回调引用稳定
  const startPlaceNameBackfill = useCallback((items: PhotoItem[]) => {
    const tasks = items
      .filter(needsCityBackfill)
      .map((p) => ({ id: p.id, lat: p.lat as number, lng: p.lng as number }));
    if (tasks.length === 0) return;

    enqueuePlaceNames(tasks, {
      isNeeded: (id) => {
        const p = photosRef.current.find((x) => x.id === id);
        return !!p && needsCityBackfill(p);
      },
      onResolved: async (id, place) => {
        const target = photosRef.current.find((x) => x.id === id);
        if (!target || !needsCityBackfill(target)) return;
        const updated: PhotoItem = {
          ...target,
          placeName: target.placeName || place.placeName,
          adminCityAdcode: place.adminCityAdcode,
          adminCityName: place.adminCityName,
        };
        photosRef.current = photosRef.current.map((x) => (x.id === id ? updated : x));
        setPhotos((prev) => prev.map((x) => (x.id === id ? updated : x)));
        await savePhoto(updated);
      },
    });
  }, []);

  // 页面加载后，补全历史上缺少地名的照片（例如上次后台补全未完成就关闭了页面）
  useEffect(() => {
    if (loaded) startPlaceNameBackfill(photosRef.current);
  }, [loaded, startPlaceNameBackfill]);

  // Import uploaded photos
  const handleImportPhotos = useCallback(
    async (drafts: PhotoDraft[], unpinnedIds: string[]) => {
      await savePhotos(drafts);
      const newPhotos = drafts.map(toPhotoItem);
      photosRef.current = [...newPhotos, ...photosRef.current];
      setPhotos((prev) => [...newPhotos, ...prev]);
      setPinsVisible(true);
      startPlaceNameBackfill(newPhotos);

      const pinned = newPhotos.filter((p) => p.lat !== null && p.lng !== null);
      if (pinned.length > 0 && unpinnedIds.length === 0) {
        mapRef.current?.fitToPhotos(pinned);
        pushToast(`成功添加 ${newPhotos.length} 张照片到地图，地名将在后台补全`, 'success');
      } else if (unpinnedIds.length > 0) {
        setPinMode({ type: 'place-unpinned', photoIds: unpinnedIds });
        pushToast(
          `已导入 ${newPhotos.length} 张照片，点击地图为剩余 ${unpinnedIds.length} 张标记位置`,
          'info'
        );
      }
    },
    [pushToast, startPlaceNameBackfill]
  );

  // Update photo metadata or location
  const handleUpdatePhoto = useCallback(
    async (updated: PhotoItem) => {
      await savePhoto(updated);
      setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    },
    []
  );

  // Delete photo
  const handleDeletePhoto = useCallback(
    async (id: string) => {
      await deletePhoto(id);
      setPhotos((prev) => prev.filter((p) => p.id !== id));
      pushToast('已删除照片', 'info');
    },
    [pushToast]
  );

  // Drag-relocate existing photo pin
  const handlePhotoRelocated = useCallback(
    async (photoId: string, lat: number, lng: number) => {
      const target = photos.find((p) => p.id === photoId);
      if (!target) return;
      const place = await reverseGeocodePlace(lat, lng);
      const placeName = place?.placeName ?? (await reverseGeocode(lat, lng));
      const updated: PhotoItem = {
        ...target,
        lat,
        lng,
        placeName,
        adminCityAdcode: place?.adminCityAdcode ?? '',
        adminCityName: place?.adminCityName ?? '',
      };
      await savePhoto(updated);
      setPhotos((prev) => prev.map((p) => (p.id === photoId ? updated : p)));
      pushToast(`已移动「${target.title}」至 ${placeName}`, 'success');
    },
    [photos, pushToast]
  );

  // Handle map click while in Pin Drop / Relocate / Place-Unpinned mode
  const handleMapClickForPin = useCallback(
    async (lat: number, lng: number) => {
      if (!pinMode) return;

      if (pinMode.type === 'drop-new') {
        setPinMode(null);
        setUploadState({ open: true, initialFiles: [], presetCoord: { lat, lng } });
        return;
      }

      if (pinMode.type === 'relocate') {
        const target = photos.find((p) => p.id === pinMode.photoId);
        setPinMode(null);
        if (!target) return;
        const place = await reverseGeocodePlace(lat, lng);
        const placeName = place?.placeName ?? (await reverseGeocode(lat, lng));
        const updated: PhotoItem = {
          ...target,
          lat,
          lng,
          placeName,
          adminCityAdcode: place?.adminCityAdcode ?? '',
          adminCityName: place?.adminCityName ?? '',
        };
        await savePhoto(updated);
        setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        setPinsVisible(true);
        pushToast(`已更新「${target.title}」位置至 ${placeName}`, 'success');
        return;
      }

      if (pinMode.type === 'place-unpinned') {
        const [currentId, ...rest] = pinMode.photoIds;
        const target = photos.find((p) => p.id === currentId);
        if (target) {
          const place = await reverseGeocodePlace(lat, lng);
          const placeName = place?.placeName ?? (await reverseGeocode(lat, lng));
          const updated: PhotoItem = {
            ...target,
            lat,
            lng,
            placeName,
            adminCityAdcode: place?.adminCityAdcode ?? '',
            adminCityName: place?.adminCityName ?? '',
          };
          await savePhoto(updated);
          setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          setPinsVisible(true);
          pushToast(`已标记「${target.title}」到 ${placeName}`, 'success');
        }
        if (rest.length > 0) {
          setPinMode({ type: 'place-unpinned', photoIds: rest });
        } else {
          setPinMode(null);
        }
      }
    },
    [pinMode, photos, pushToast]
  );

  const handleSelectPlace = useCallback((place: PlaceSearchResult) => {
    setActiveCluster(null);
    mapRef.current?.flyTo(place.lat, place.lng, place.zoom ?? 13);
  }, []);

  const handleLocatePhotoOnMap = useCallback((photo: PhotoItem) => {
    if (photo.lat === null || photo.lng === null) return;
    setPinsVisible(true);
    mapRef.current?.flyTo(photo.lat, photo.lng, 16);
  }, []);

  const handleRestoreDemo = useCallback(async () => {
    const demos = generateDemoPhotos();
    await savePhotos(demos);
    const all = await getAllPhotos();
    setPhotos(all);
    setPinsVisible(true);
    setOnlyFavorites(false);
    setActiveCluster(null);
    mapRef.current?.fitToPhotos(all);
    pushToast('已加载 18 张演示足迹照片', 'success');
  }, [pushToast]);

  const handleClearAll = useCallback(async () => {
    await clearAllPhotos();
    await setMeta('demoInitialized', true);
    setPhotos([]);
    setActiveCluster(null);
    setLightboxPhotoId(null);
    pushToast('已清空全部照片，随时可拍照、上传或重新加载演示', 'info');
  }, [pushToast]);

  const reloadPhotosFromDb = useCallback(async () => {
    const all = await getAllPhotos();
    setPhotos(all);
    setPinsVisible(true);
    setActiveCluster(null);
    if (all.length > 0) {
      mapRef.current?.fitToPhotos(all);
    }
    return all;
  }, []);

  const handleExportBackup = useCallback(
    async (excludeDemo: boolean) => {
      if (backupBusy) return;
      setBackupBusy(true);
      try {
        const { blob, summary } = await exportBackupBlob({
          excludeDemo,
          onProgress: () => {},
        });
        if (summary.photoCount === 0) {
          pushToast('没有可导出的照片', 'warning');
          return;
        }
        downloadBackupBlob(blob);
        const mb = (summary.bytes / (1024 * 1024)).toFixed(1);
        const skip =
          summary.skippedNoImage > 0 ? `，${summary.skippedNoImage} 张因缺少大图已跳过` : '';
        pushToast(`已导出 ${summary.photoCount} 张（约 ${mb} MB）${skip}`, 'success');
      } catch (e) {
        pushToast(e instanceof Error ? e.message : '导出失败', 'error');
      } finally {
        setBackupBusy(false);
      }
    },
    [backupBusy, pushToast]
  );

  const handleImportBackup = useCallback(
    async (file: File, mode: ImportBackupMode) => {
      if (backupBusy) return;
      setBackupBusy(true);
      try {
        const buffer = await file.arrayBuffer();
        const { manifest } = peekBackupZip(buffer);
        const result = await importBackupZip(buffer, mode);
        await reloadPhotosFromDb();
        const parts = [
          `已导入 ${result.imported} 张`,
          result.skipped > 0 ? `跳过 ${result.skipped} 张` : '',
          result.failed > 0 ? `${result.failed} 张失败` : '',
        ].filter(Boolean);
        pushToast(`${parts.join('，')}（备份共 ${manifest.photoCount} 张）`, 'success');
        setBackupModalOpen(false);
      } catch (e) {
        pushToast(e instanceof Error ? e.message : '导入失败', 'error');
      } finally {
        setBackupBusy(false);
      }
    },
    [backupBusy, pushToast, reloadPhotosFromDb]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (new URLSearchParams(window.location.search).get('backupTest') !== '1') return;
    const r = selfTestBackupZipRoundtrip();
    console.info('[backup self-test]', r.message);
  }, []);

  // Global drag-and-drop image upload onto the map
  useEffect(() => {
    let dragCounter = 0;
    const onDragEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        dragCounter++;
        setWindowDragOver(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
      }
    };
    const onDragLeave = () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) setWindowDragOver(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCounter = 0;
      setWindowDragOver(false);
      const files = Array.from(e.dataTransfer?.files ?? []).filter((f) =>
        f.type.startsWith('image/')
      );
      if (files.length > 0) {
        setUploadState({ open: true, initialFiles: files, presetCoord: null });
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  // Compute current Pin Mode helper banner text
  const pinBannerText = useMemo(() => {
    if (!pinMode) return null;
    if (pinMode.type === 'drop-new') {
      return '选点模式：点击地图任意位置上传并标记照片';
    }
    if (pinMode.type === 'relocate') {
      return `点击地图任意位置重新标记「${pinMode.photoTitle}」`;
    }
    if (pinMode.type === 'place-unpinned') {
      const current = photos.find((p) => p.id === pinMode.photoIds[0]);
      return `点击地图标记「${current?.title || '照片'}」（待标记 ${pinMode.photoIds.length} 张）`;
    }
    return null;
  }, [pinMode, photos]);

  return (
    <main className="relative h-full w-full overflow-hidden">
      {/* Full-Bleed Interactive Apple Photos Map */}
      <PhotoMap
        ref={mapRef}
        photos={displayedPhotos}
        mapStyle={mapStyle}
        pinsVisible={pinsVisible}
        trajectoryEnabled={trajectoryEnabled}
        footprintEnabled={footprintEnabled}
        dragRelocateEnabled={dragRelocateEnabled}
        selectedPhotoId={lightboxPhotoId}
        userLocation={userLocation}
        pinMode={pinMode}
        onSelectPhoto={(photo) => setLightboxPhotoId(photo.id)}
        onSelectCluster={(clusterPhotos, title) => {
          setActiveCluster({ photos: clusterPhotos, title });
          setDrawerState((prev) => (prev === 'collapsed' ? 'peek' : prev));
        }}
        onViewportPhotosChange={setViewportPhotos}
        onMapClickForPin={handleMapClickForPin}
        onPhotoRelocated={handlePhotoRelocated}
      />

      {/* Top Glass Header: Search, Map Style, Hide/Fold Controls */}
      <TopBar
        photos={photos}
        unpinnedCount={unpinnedPhotos.length}
        mapStyle={mapStyle}
        onMapStyleChange={setMapStyle}
        pinsVisible={pinsVisible}
        trajectoryEnabled={trajectoryEnabled}
        onToggleTrajectory={() => {
          const next = !trajectoryEnabled;
          setTrajectoryEnabled(next);
          pushToast(
            next ? '已按拍摄时间绘制全库迁徙弯曲线' : '已关闭拍摄轨迹',
            'info'
          );
        }}
        footprintEnabled={footprintEnabled}
        visitedCityCount={visitedCities.length}
        onToggleFootprint={() => {
          const next = !footprintEnabled;
          setFootprintEnabled(next);
          pushToast(
            next
              ? visitedCities.length > 0
                ? `已高亮 ${visitedCities.length} 个去过的城市（按拍照位置估算）`
                : '已开启足迹，正在根据照片位置识别城市'
              : '已关闭城市足迹高亮',
            'info'
          );
        }}
        onTogglePinsVisible={() => {
          pushToast(
            pinsVisible ? '已折叠隐藏地图上的全部照片标记' : '已重新显示地图照片标记',
            'info'
          );
          setPinsVisible((v) => !v);
        }}
        onlyFavorites={onlyFavorites}
        onToggleOnlyFavorites={() => setOnlyFavorites((v) => !v)}
        onSelectPlace={handleSelectPlace}
        onSelectPhoto={(photo) => {
          if (photo.lat !== null && photo.lng !== null) {
            handleLocatePhotoOnMap(photo);
          }
          setLightboxPhotoId(photo.id);
        }}
        onStartPlaceUnpinned={() => {
          if (unpinnedPhotos.length > 0) {
            setPinMode({
              type: 'place-unpinned',
              photoIds: unpinnedPhotos.map((p) => p.id),
            });
          }
        }}
        onFitAllPhotos={() => mapRef.current?.fitToPhotos(displayedPhotos)}
        onRestoreDemo={handleRestoreDemo}
        onClearAll={handleClearAll}
        backupBusy={backupBusy}
        onOpenBackup={() => setBackupModalOpen(true)}
      />

      {/* Floating Active Mode Banner (Pin Drop / Drag Relocate) */}
      {(pinBannerText || dragRelocateEnabled) && (
        <div className="pointer-events-none fixed left-1/2 top-[72px] z-[920] flex -translate-x-1/2 flex-col items-center gap-2 px-4 sm:top-20">
          {pinBannerText && (
            <div className="pointer-events-auto animate-scale-in flex items-center gap-2.5 rounded-full bg-[#007aff] py-2 pl-4 pr-2.5 text-[13px] font-medium text-white shadow-xl">
              <MapPin className="h-4 w-4 shrink-0 animate-bounce" />
              <span>{pinBannerText}</span>
              <button
                type="button"
                onClick={() => setPinMode(null)}
                className="ml-1 flex items-center gap-0.5 rounded-full bg-white/20 px-2.5 py-0.5 text-[12px] transition hover:bg-white/30"
              >
                <X className="h-3.5 w-3.5" />
                <span>取消</span>
              </button>
            </div>
          )}

          {dragRelocateEnabled && !pinMode && (
            <div className="pointer-events-auto animate-scale-in flex items-center gap-2.5 rounded-full bg-amber-500 py-2 pl-4 pr-2.5 text-[13px] font-medium text-white shadow-xl">
              <Move className="h-4 w-4 shrink-0" />
              <span>拖拽调整模式：放大后按住任意单张照片拖动即可修改位置</span>
              <button
                type="button"
                onClick={() => setDragRelocateEnabled(false)}
                className="ml-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[12px] transition hover:bg-white/30"
              >
                完成
              </button>
            </div>
          )}
        </div>
      )}

      {/* Right Floating Apple Maps Controls */}
      <FloatingActions
        mapStyle={mapStyle}
        locating={locating}
        hasUserLocation={Boolean(userLocation)}
        pinDropActive={pinMode?.type === 'drop-new'}
        dragRelocateEnabled={dragRelocateEnabled}
        onLocate={handleLocateMe}
        onOpenCamera={() => {
          setPinMode(null);
          setCameraOpen(true);
        }}
        onOpenUpload={() => {
          setPinMode(null);
          setUploadState({ open: true, initialFiles: [], presetCoord: null });
        }}
        onTogglePinDrop={() => {
          setDragRelocateEnabled(false);
          setPinMode((prev) => (prev?.type === 'drop-new' ? null : { type: 'drop-new' }));
        }}
        onToggleDragRelocate={() => {
          setPinMode(null);
          if (!dragRelocateEnabled) {
            pushToast('已开启拖拽调整，单张照片卡片可直接拖动改位置', 'info');
          }
          setDragRelocateEnabled((v) => !v);
        }}
        onZoomIn={() => mapRef.current?.zoomIn()}
        onZoomOut={() => mapRef.current?.zoomOut()}
        onFitAll={() => mapRef.current?.fitToPhotos(displayedPhotos)}
      />

      {/* Collapsible Bottom Apple Photos Sheet / Pill */}
      {loaded && (
        <ClusterDrawer
          drawerState={drawerState}
          onDrawerStateChange={setDrawerState}
          title={drawerTitle}
          isClusterFiltered={Boolean(activeCluster)}
          onClearClusterFilter={() => setActiveCluster(null)}
          photos={drawerPhotos}
          mapStyle={mapStyle}
          selectedPhotoId={lightboxPhotoId}
          onSelectPhoto={(photo) => setLightboxPhotoId(photo.id)}
          onLocatePhoto={handleLocatePhotoOnMap}
        />
      )}

      {/* iOS Camera Modal */}
      <CameraModal
        open={cameraOpen}
        userLocation={userLocation}
        mapCenter={mapRef.current?.getCenter() ?? { lat: 31.2304, lng: 121.4737 }}
        onClose={() => setCameraOpen(false)}
        onRequestLocate={handleLocateMe}
        onSavePhoto={handleSaveCameraPhoto}
      />

      {/* Multi-Photo Upload & EXIF GPS Modal */}
      <UploadModal
        open={uploadState.open}
        initialFiles={uploadState.initialFiles}
        presetCoord={uploadState.presetCoord}
        userLocation={userLocation}
        mapCenter={mapRef.current?.getCenter() ?? { lat: 31.2304, lng: 121.4737 }}
        onClose={() => setUploadState({ open: false, initialFiles: [], presetCoord: null })}
        onImportPhotos={handleImportPhotos}
      />

      <BackupModal
        open={backupModalOpen}
        photoCount={photos.length}
        busy={backupBusy}
        onClose={() => {
          if (!backupBusy) setBackupModalOpen(false);
        }}
        onExport={handleExportBackup}
        onImportFile={handleImportBackup}
      />

      {/* Full-Screen Apple Photos Lightbox */}
      <PhotoLightbox
        photo={activeLightboxPhoto}
        photos={lightboxList}
        onClose={() => setLightboxPhotoId(null)}
        onSelectPhoto={(p) => setLightboxPhotoId(p.id)}
        onUpdatePhoto={handleUpdatePhoto}
        onDeletePhoto={handleDeletePhoto}
        onRelocatePhoto={(p) => {
          setLightboxPhotoId(null);
          setDragRelocateEnabled(false);
          setPinMode({ type: 'relocate', photoId: p.id, photoTitle: p.title });
        }}
        onLocateOnMap={handleLocatePhotoOnMap}
      />

      {/* Window Drag & Drop Overlay */}
      {windowDragOver && (
        <div className="pointer-events-none fixed inset-0 z-[1400] flex items-center justify-center bg-[#007aff]/20 p-6 backdrop-blur-md">
          <div className="apple-glass animate-scale-in flex flex-col items-center gap-3 rounded-[32px] px-10 py-8 text-center text-[#1c1c1e]">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#007aff] text-white shadow-lg">
              <Upload className="h-8 w-8" />
            </div>
            <div className="text-[18px] font-semibold">松开鼠标上传照片到地图</div>
            <div className="text-[13px] text-[#3c3c43]/75">
              支持自动识别 EXIF GPS 位置与多张批量标记
            </div>
          </div>
        </div>
      )}

      {/* Floating Apple Pill Toasts */}
      <ToastStack toasts={toasts} />
    </main>
  );
}
