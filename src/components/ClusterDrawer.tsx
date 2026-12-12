import { useMemo, useState } from 'react';
import {
  ChevronUp,
  ChevronDown,
  Grid2X2,
  MapPin,
  Heart,
  X,
  ArrowDownUp,
  Images,
} from 'lucide-react';
import type { MapStyleId, PhotoItem } from '../types/photo';
import { formatShortDate } from '../utils/imageUtils';

export type DrawerState = 'collapsed' | 'peek' | 'expanded';

interface ClusterDrawerProps {
  drawerState: DrawerState;
  onDrawerStateChange: (state: DrawerState) => void;
  title: string;
  isClusterFiltered: boolean;
  onClearClusterFilter: () => void;
  photos: PhotoItem[];
  mapStyle: MapStyleId;
  selectedPhotoId: string | null;
  onSelectPhoto: (photo: PhotoItem) => void;
  onLocatePhoto: (photo: PhotoItem) => void;
}

export function ClusterDrawer({
  drawerState,
  onDrawerStateChange,
  title,
  isClusterFiltered,
  onClearClusterFilter,
  photos,
  mapStyle,
  selectedPhotoId,
  onSelectPhoto,
  onLocatePhoto,
}: ClusterDrawerProps) {
  const [sortDesc, setSortDesc] = useState(true);

  const sortedPhotos = useMemo(() => {
    const arr = [...photos];
    arr.sort((a, b) => (sortDesc ? b.takenAt - a.takenAt : a.takenAt - b.takenAt));
    return arr;
  }, [photos, sortDesc]);

  const isDark = mapStyle === 'dark' || mapStyle === 'satellite';
  const glass = isDark ? 'apple-glass-dark text-white' : 'apple-glass text-[#1c1c1e]';
  const subtle = isDark ? 'text-white/65' : 'text-[#3c3c43]/70';

  // State 1: Fully Collapsed Floating Pill (minimal footprint on map!)
  if (drawerState === 'collapsed') {
    const previewThumbs = sortedPhotos.slice(0, 3);
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[880] flex justify-center px-4">
        <button
          type="button"
          onClick={() => onDrawerStateChange('peek')}
          className={`pointer-events-auto animate-slide-up flex items-center gap-3 rounded-full py-2 pl-2.5 pr-4 transition hover:scale-[1.02] active:scale-[0.98] ${glass}`}
        >
          {previewThumbs.length > 0 ? (
            <div className="flex -space-x-2">
              {previewThumbs.map((p) => (
                <img
                  key={p.id}
                  src={p.thumbnail}
                  alt={p.title}
                  className="h-7 w-7 rounded-lg border-2 border-white object-cover shadow-sm"
                />
              ))}
            </div>
          ) : (
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#007aff]/15 text-[#007aff]">
              <Images className="h-4 w-4" />
            </div>
          )}
          <div className="text-left">
            <div className="text-[13px] font-semibold leading-tight">{title}</div>
          </div>
          <ChevronUp className={`h-4 w-4 ${subtle}`} />
        </button>
      </div>
    );
  }

  // State 2 & 3: Peek Strip or Expanded Apple Photos Grid Sheet
  const isExpanded = drawerState === 'expanded';

  return (
    <section
      className={`pointer-events-auto animate-slide-up fixed inset-x-3 bottom-3 z-[890] mx-auto flex max-w-5xl flex-col overflow-hidden rounded-[26px] transition-all duration-300 sm:inset-x-6 ${glass} ${
        isExpanded ? 'max-h-[62vh]' : 'max-h-[192px]'
      }`}
    >
      {/* Drag Handle & Header */}
      <div className="flex shrink-0 flex-col px-4 pb-2 pt-2.5">
        <button
          type="button"
          onClick={() => onDrawerStateChange(isExpanded ? 'peek' : 'expanded')}
          className="mx-auto mb-2 h-1 w-10 rounded-full bg-current opacity-25 transition hover:opacity-45"
          aria-label={isExpanded ? '收起抽屉' : '展开抽屉'}
        />

        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-[15px] font-semibold tracking-tight">{title}</h2>
            {isClusterFiltered && (
              <button
                type="button"
                onClick={onClearClusterFilter}
                className="flex shrink-0 items-center gap-1 rounded-full bg-[#007aff]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#007aff] transition hover:bg-[#007aff]/25"
              >
                <span>返回视野全部</span>
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {sortedPhotos.length > 1 && (
              <button
                type="button"
                onClick={() => setSortDesc((v) => !v)}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  isDark ? 'bg-white/10 hover:bg-white/18' : 'bg-black/[0.05] hover:bg-black/[0.09]'
                }`}
                title="切换时间排序"
              >
                <ArrowDownUp className="h-3 w-3" />
                <span>{sortDesc ? '最新优先' : '最早优先'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onDrawerStateChange(isExpanded ? 'peek' : 'expanded')}
              className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                isDark ? 'bg-white/10 hover:bg-white/18' : 'bg-black/[0.05] hover:bg-black/[0.09]'
              }`}
            >
              <Grid2X2 className="h-3.5 w-3.5" />
              <span>{isExpanded ? '紧凑条' : '展开网格'}</span>
            </button>

            <button
              type="button"
              onClick={() => onDrawerStateChange('collapsed')}
              className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
                isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-black/[0.06] hover:bg-black/[0.12]'
              }`}
              title="折叠隐藏相册栏"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Body */}
      {sortedPhotos.length === 0 ? (
        <div className={`px-4 pb-5 pt-2 text-center text-[13px] ${subtle}`}>
          当前地图视野内暂无照片，缩小地图、拍照或上传照片试试吧
        </div>
      ) : isExpanded ? (
        /* Expanded Responsive Apple Photos Grid */
        <div className="apple-scroll overflow-y-auto px-4 pb-4 pt-1">
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
            {sortedPhotos.map((photo) => {
              const selected = photo.id === selectedPhotoId;
              return (
                <div
                  key={photo.id}
                  onClick={() => onSelectPhoto(photo)}
                  className={`group relative aspect-square cursor-pointer overflow-hidden rounded-2xl bg-black/10 transition duration-200 hover:scale-[1.02] ${
                    selected ? 'ring-2 ring-[#007aff] ring-offset-2' : ''
                  }`}
                >
                  <img
                    src={photo.thumbnail}
                    alt={photo.title}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    loading="lazy"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-2 pt-6 text-white">
                    <div className="truncate text-[12px] font-medium leading-tight">
                      {photo.title}
                    </div>
                    <div className="truncate text-[10px] text-white/75">
                      {photo.placeName || formatShortDate(photo.takenAt)}
                    </div>
                  </div>
                  {photo.isFavorite && (
                    <div className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/40 text-[#ff375f] backdrop-blur-md">
                      <Heart className="h-3.5 w-3.5 fill-current" />
                    </div>
                  )}
                  {photo.lat !== null && photo.lng !== null && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onLocatePhoto(photo);
                      }}
                      title="在地图上定位此照片"
                      className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur-md transition hover:bg-[#007aff] group-hover:opacity-100"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Peek Horizontal Scrollable Strip */
        <div className="apple-scroll flex gap-2.5 overflow-x-auto px-4 pb-3.5 pt-1">
          {sortedPhotos.map((photo) => {
            const selected = photo.id === selectedPhotoId;
            return (
              <div
                key={photo.id}
                onClick={() => onSelectPhoto(photo)}
                className={`group relative h-[108px] w-[108px] shrink-0 cursor-pointer overflow-hidden rounded-2xl bg-black/10 transition hover:scale-[1.03] ${
                  selected ? 'ring-2 ring-[#007aff]' : ''
                }`}
              >
                <img
                  src={photo.thumbnail}
                  alt={photo.title}
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-5 text-white">
                  <div className="truncate text-[11px] font-medium">{photo.title}</div>
                </div>
                {photo.lat !== null && photo.lng !== null && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onLocatePhoto(photo);
                    }}
                    title="在地图上定位"
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur-md transition hover:bg-[#007aff] group-hover:opacity-100"
                  >
                    <MapPin className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
