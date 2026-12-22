import { useEffect, useRef, useState } from 'react';
import {
  Search,
  X,
  Eye,
  EyeOff,
  Layers,
  Heart,
  MapPin,
  ChevronDown,
  SlidersHorizontal,
  Route,
  Sparkles,
  Trash2,
  Maximize2,
  MapPinOff,
  HardDrive,
  Loader2,
} from 'lucide-react';
import type {
  ClusterDensity,
  MapStyleId,
  PhotoItem,
  PlaceSearchResult,
} from '../types/photo';
import { getPopularPlaces, searchPlaces } from '../utils/geocode';
import { setRegionMode, useRegion, type RegionMode } from '../utils/region';

const REGION_OPTIONS: { id: RegionMode; label: string }[] = [
  { id: 'auto', label: '自动' },
  { id: 'cn', label: '国内' },
  { id: 'global', label: '海外' },
];

interface TopBarProps {
  photos: PhotoItem[];
  unpinnedCount: number;
  mapStyle: MapStyleId;
  onMapStyleChange: (style: MapStyleId) => void;
  clusterDensity: ClusterDensity;
  onClusterDensityChange: (density: ClusterDensity) => void;
  pinsVisible: boolean;
  onTogglePinsVisible: () => void;
  trajectoryEnabled: boolean;
  onToggleTrajectory: () => void;
  onlyFavorites: boolean;
  onToggleOnlyFavorites: () => void;
  onSelectPlace: (place: PlaceSearchResult) => void;
  onSelectPhoto: (photo: PhotoItem) => void;
  onStartPlaceUnpinned: () => void;
  onFitAllPhotos: () => void;
  onRestoreDemo: () => void;
  onClearAll: () => void;
  backupBusy: boolean;
  onOpenBackup: () => void;
}

const STYLE_OPTIONS: { id: MapStyleId; label: string }[] = [
  { id: 'apple', label: '标准' },
  { id: 'satellite', label: '卫星' },
  { id: 'minimal', label: '素雅' },
  { id: 'dark', label: '暗色' },
];

const DENSITY_LABELS: Record<ClusterDensity, { label: string; desc: string }> = {
  compact: { label: '紧凑折叠', desc: '更多邻近照片合并为堆叠卡片，地图更清爽' },
  standard: { label: '标准聚合', desc: '苹果相册默认风格，随缩放自然展开' },
  expanded: { label: '宽松展开', desc: '尽量展示单张照片，仅重叠时折叠' },
};

export function TopBar({
  photos,
  unpinnedCount,
  mapStyle,
  onMapStyleChange,
  clusterDensity,
  onClusterDensityChange,
  pinsVisible,
  onTogglePinsVisible,
  trajectoryEnabled,
  onToggleTrajectory,
  onlyFavorites,
  onToggleOnlyFavorites,
  onSelectPlace,
  onSelectPhoto,
  onStartPlaceUnpinned,
  onFitAllPhotos,
  onRestoreDemo,
  onClearAll,
  backupBusy,
  onOpenBackup,
}: TopBarProps) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [placeResults, setPlaceResults] = useState<PlaceSearchResult[]>(() => getPopularPlaces());
  const [searching, setSearching] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const regionState = useRegion();

  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const styleMenuRef = useRef<HTMLDivElement | null>(null);
  const currentStyle = STYLE_OPTIONS.find((opt) => opt.id === mapStyle) ?? STYLE_OPTIONS[0];

  const isDarkSurface = mapStyle === 'dark' || mapStyle === 'satellite';
  const glassClass = isDarkSurface ? 'apple-glass-dark text-white' : 'apple-glass text-[#1c1c1e]';
  const subtleText = isDarkSurface ? 'text-white/65' : 'text-[#3c3c43]/70';

  // Close popovers on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
      if (styleMenuRef.current && !styleMenuRef.current.contains(e.target as Node)) {
        setStyleMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStyleMenuOpen(false);
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  // Debounced place search
  useEffect(() => {
    if (!searchOpen) return;
    if (!query.trim()) {
      setPlaceResults(getPopularPlaces());
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const results = await searchPlaces(query);
      setPlaceResults(results);
      setSearching(false);
    }, 280);
    return () => clearTimeout(timer);
  }, [query, searchOpen]);

  const matchingPhotos = query.trim()
    ? photos
        .filter((p) => {
          const q = query.trim().toLowerCase();
          return (
            p.title.toLowerCase().includes(q) ||
            (p.placeName && p.placeName.toLowerCase().includes(q)) ||
            (p.note && p.note.toLowerCase().includes(q))
          );
        })
        .slice(0, 5)
    : [];

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-[900] flex flex-wrap items-start justify-between gap-2.5 p-3 sm:p-4">
      {/* Left: Brand + Search Capsule */}
      <div ref={searchBoxRef} className="pointer-events-auto relative w-full max-w-[360px]">
        <div
          className={`flex h-11 items-center gap-2.5 rounded-2xl px-3.5 transition-all ${glassClass}`}
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#007aff] text-white shadow-sm">
            <MapPin className="h-4 w-4" />
          </div>
          <div className="relative flex flex-1 items-center">
            <Search className={`mr-1.5 h-4 w-4 shrink-0 ${subtleText}`} />
            <input
              type="text"
              value={query}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索地点、城市或照片..."
              className={`w-full bg-transparent text-[14px] outline-none placeholder:text-current placeholder:opacity-50`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="ml-1 rounded-full p-0.5 opacity-60 hover:opacity-100"
                aria-label="清空搜索"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
              isDarkSurface ? 'bg-white/15 text-white/90' : 'bg-black/[0.06] text-[#3c3c43]'
            }`}
          >
            {photos.length} 张
          </span>
        </div>

        {/* Unpinned notice pill */}
        {unpinnedCount > 0 && (
          <button
            type="button"
            onClick={onStartPlaceUnpinned}
            className="animate-scale-in mt-2 flex items-center gap-2 rounded-full bg-amber-500/95 px-3.5 py-1.5 text-[12px] font-medium text-white shadow-lg backdrop-blur-md transition hover:bg-amber-500"
          >
            <MapPinOff className="h-3.5 w-3.5" />
            <span>{unpinnedCount} 张照片未标记位置 · 点击去地图标点</span>
          </button>
        )}

        {/* Search Dropdown */}
        {searchOpen && (
          <div
            className={`animate-scale-in apple-scroll absolute left-0 right-0 top-[52px] max-h-[65vh] overflow-y-auto rounded-2xl p-2 ${glassClass}`}
          >
            {matchingPhotos.length > 0 && (
              <div className="mb-2">
                <div className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${subtleText}`}>
                  匹配的照片
                </div>
                {matchingPhotos.map((photo) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => {
                      onSelectPhoto(photo);
                      setSearchOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      isDarkSurface ? 'hover:bg-white/10' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <img
                      src={photo.thumbnail}
                      alt={photo.title}
                      className="h-10 w-10 shrink-0 rounded-lg object-cover shadow-sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium">{photo.title}</div>
                      <div className={`truncate text-[11px] ${subtleText}`}>
                        {photo.placeName || '未标记位置'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            <div>
              <div className={`flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${subtleText}`}>
                <span>{query.trim() ? '地点搜索结果' : '热门地点快捷跳转'}</span>
                {searching && <span className="text-[#007aff]">搜索中...</span>}
              </div>
              {placeResults.length === 0 && !searching ? (
                <div className={`px-3 py-4 text-center text-[13px] ${subtleText}`}>
                  未找到相关地点，试试输入城市或景点名
                </div>
              ) : (
                placeResults.map((place, idx) => (
                  <button
                    key={`${place.name}-${idx}`}
                    type="button"
                    onClick={() => {
                      onSelectPlace(place);
                      setSearchOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      isDarkSurface ? 'hover:bg-white/10' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#007aff]/15 text-[#007aff]">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium">{place.name}</div>
                      <div className={`truncate text-[11px] ${subtleText}`}>
                        {place.displayName}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right: Apple Segmented Map Style + Fold/Visibility Controls */}
      <div className="pointer-events-auto flex flex-wrap items-center gap-2">
        {/* Map style dropdown: one button so the control row fits narrow screens */}
        <div ref={styleMenuRef} className="relative">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={styleMenuOpen}
            aria-label={`地图风格，当前${currentStyle.label}`}
            onClick={() => {
              setStyleMenuOpen((v) => !v);
              setSettingsOpen(false);
            }}
            className={`flex h-10 items-center gap-1 rounded-2xl px-3 text-[12px] font-medium transition ${glassClass}`}
          >
            <Layers className="h-4 w-4" />
            <span>{currentStyle.label}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition ${styleMenuOpen ? 'rotate-180' : ''} ${
                isDarkSurface ? 'text-white/70' : 'text-[#3c3c43]/70'
              }`}
            />
          </button>

          {styleMenuOpen && (
            <div
              role="listbox"
              aria-label="地图风格"
              className={`animate-scale-in absolute left-0 top-12 z-20 w-36 rounded-2xl p-1.5 ${glassClass}`}
            >
              {STYLE_OPTIONS.map((opt) => {
                const active = mapStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onMapStyleChange(opt.id);
                      setStyleMenuOpen(false);
                    }}
                    className={`flex w-full items-center rounded-xl px-3 py-2 text-left text-[13px] font-medium transition ${
                      active
                        ? 'bg-[#007aff] text-white shadow-sm'
                        : isDarkSurface
                        ? 'hover:bg-white/10'
                        : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Favorite Filter Button */}
        <button
          type="button"
          onClick={onToggleOnlyFavorites}
          title={onlyFavorites ? '显示全部照片' : '仅看收藏照片'}
          className={`flex h-10 items-center gap-1.5 rounded-2xl px-3 text-[12px] font-medium transition ${
            onlyFavorites
              ? 'bg-[#ff375f] text-white shadow-lg'
              : glassClass
          }`}
        >
          <Heart className={`h-4 w-4 ${onlyFavorites ? 'fill-current' : ''}`} />
          <span className="hidden md:inline">收藏</span>
        </button>

        <button
          type="button"
          onClick={onToggleTrajectory}
          title={
            trajectoryEnabled
              ? '关闭按拍摄时间连接的迁徙轨迹'
              : '按拍摄时间连接全库已展开的照片轨迹'
          }
          className={`flex h-10 items-center gap-1.5 rounded-2xl px-3 text-[12px] font-medium transition ${
            trajectoryEnabled ? 'bg-[#007aff] text-white shadow-lg' : glassClass
          }`}
        >
          <Route className="h-4 w-4" />
          <span className="hidden sm:inline">轨迹</span>
        </button>

        {/* Hide / Show All Pins Button */}
        <button
          type="button"
          onClick={onTogglePinsVisible}
          title={pinsVisible ? '隐藏地图上的照片标记' : '显示地图上的照片标记'}
          className={`flex h-10 items-center gap-1.5 rounded-2xl px-3 text-[12px] font-medium transition ${
            !pinsVisible
              ? 'bg-[#007aff] text-white shadow-lg'
              : glassClass
          }`}
        >
          {pinsVisible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          <span className="hidden sm:inline">{pinsVisible ? '显示照片' : '已隐藏照片'}</span>
        </button>

        {/* Cluster Folding & Options Popover */}
        <div ref={settingsRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setSettingsOpen((v) => !v);
              setStyleMenuOpen(false);
            }}
            title="聚合折叠与更多选项"
            className={`flex h-10 items-center gap-1.5 rounded-2xl px-3 text-[12px] font-medium transition ${glassClass}`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden lg:inline">{DENSITY_LABELS[clusterDensity].label}</span>
          </button>

          {settingsOpen && (
            <div
              className={`animate-scale-in absolute right-0 top-12 max-h-[min(calc(100vh-5.5rem),26rem)] w-72 overflow-y-auto overscroll-contain rounded-2xl p-3 ${glassClass}`}
            >
              <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold">
                <Layers className="h-3.5 w-3.5 text-[#007aff]" />
                <span>照片聚合折叠程度</span>
              </div>
              <div className="space-y-1.5">
                {(['compact', 'standard', 'expanded'] as ClusterDensity[]).map((d) => {
                  const active = clusterDensity === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onClusterDensityChange(d)}
                      className={`w-full rounded-xl px-3 py-2 text-left transition ${
                        active
                          ? 'bg-[#007aff] text-white shadow-sm'
                          : isDarkSurface
                          ? 'bg-white/5 hover:bg-white/10'
                          : 'bg-black/[0.04] hover:bg-black/[0.07]'
                      }`}
                    >
                      <div className="text-[13px] font-medium">{DENSITY_LABELS[d].label}</div>
                      <div
                        className={`text-[11px] ${
                          active ? 'text-white/85' : subtleText
                        }`}
                      >
                        {DENSITY_LABELS[d].desc}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                className={`my-2.5 h-px ${
                  isDarkSurface ? 'bg-white/15' : 'bg-black/10'
                }`}
              />

              {/* Map data source: auto-detected China / overseas */}
              <div className="mb-1">
                <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold">
                  <span>地图数据源</span>
                  <span className={`text-[11px] font-normal ${subtleText}`}>
                    当前：{regionState.region === 'cn' ? '天地图（国内）' : 'Esri / OSM（海外）'}
                  </span>
                </div>
                <div
                  className={`flex rounded-xl p-0.5 ${
                    isDarkSurface ? 'bg-white/10' : 'bg-black/[0.05]'
                  }`}
                >
                  {REGION_OPTIONS.map((opt) => {
                    const active = regionState.mode === opt.id;
                    const disabled = opt.id === 'cn' && !regionState.keyAvailable;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setRegionMode(opt.id)}
                        className={`flex-1 rounded-[10px] py-1 text-[12px] font-medium transition disabled:opacity-40 ${
                          active
                            ? isDarkSurface
                              ? 'bg-white/25 text-white shadow-sm'
                              : 'bg-white text-[#1c1c1e] shadow-sm'
                            : subtleText
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {!regionState.keyAvailable && (
                  <div className="mt-1.5 text-[11px] text-amber-500">
                    未配置 VITE_TIANDITU_KEY，已使用海外数据源
                  </div>
                )}
              </div>

              <div
                className={`my-2.5 h-px ${
                  isDarkSurface ? 'bg-white/15' : 'bg-black/10'
                }`}
              />

              <div className="space-y-1">
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => {
                    setSettingsOpen(false);
                    onOpenBackup();
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left transition disabled:opacity-50 ${
                    isDarkSurface ? 'hover:bg-white/10' : 'hover:bg-black/[0.05]'
                  }`}
                >
                  {backupBusy ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#007aff]" />
                  ) : (
                    <HardDrive className="h-4 w-4 shrink-0 text-[#007aff]" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">备份与恢复</span>
                    <span className={`block text-[11px] ${subtleText}`}>ZIP 导出 · 换机恢复</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onFitAllPhotos();
                    setSettingsOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[13px] transition ${
                    isDarkSurface ? 'hover:bg-white/10' : 'hover:bg-black/[0.05]'
                  }`}
                >
                  <Maximize2 className="h-4 w-4 text-[#007aff]" />
                  <span>缩放到全部照片范围</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRestoreDemo();
                    setSettingsOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[13px] transition ${
                    isDarkSurface ? 'hover:bg-white/10' : 'hover:bg-black/[0.05]'
                  }`}
                >
                  <Sparkles className="h-4 w-4 text-amber-500" />
                  <span>加载内置演示足迹（18张）</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setSettingsOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[13px] text-rose-500 transition ${
                    isDarkSurface ? 'hover:bg-white/10' : 'hover:bg-rose-50'
                  }`}
                >
                  <Trash2 className="h-4 w-4" />
                  <span>清空全部照片</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
