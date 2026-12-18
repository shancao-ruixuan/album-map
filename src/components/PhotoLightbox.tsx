import { useEffect, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Heart,
  Info,
  MapPin,
  Trash2,
  Download,
  Camera,
  Calendar,
  Navigation,
  Check,
  Edit3,
} from 'lucide-react';
import type { PhotoItem } from '../types/photo';
import { formatCoords, formatDateTime } from '../utils/imageUtils';
import { usePhotoImage } from '../utils/usePhotoImage';

interface PhotoLightboxProps {
  photo: PhotoItem | null;
  photos: PhotoItem[];
  onClose: () => void;
  onSelectPhoto: (photo: PhotoItem) => void;
  onUpdatePhoto: (photo: PhotoItem) => void;
  onDeletePhoto: (id: string) => void;
  onRelocatePhoto: (photo: PhotoItem) => void;
  onLocateOnMap: (photo: PhotoItem) => void;
}

export function PhotoLightbox({
  photo,
  photos,
  onClose,
  onSelectPhoto,
  onUpdatePhoto,
  onDeletePhoto,
  onRelocatePhoto,
  onLocateOnMap,
}: PhotoLightboxProps) {
  const [showInfo, setShowInfo] = useState(false);
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [zoomed, setZoomed] = useState(false);
  // 大图按需从 IndexedDB 读取；读取完成前先用缩略图占位
  const { url: fullImageUrl, loading: imageLoading } = usePhotoImage(photo?.id ?? null);

  useEffect(() => {
    if (photo) {
      setTitleDraft(photo.title);
      setNoteDraft(photo.note || '');
      setEditing(false);
      setZoomed(false);
    }
  }, [photo]);

  const currentIndex = photo ? photos.findIndex((p) => p.id === photo.id) : -1;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < photos.length - 1;

  useEffect(() => {
    if (!photo) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (showInfo) setShowInfo(false);
        else onClose();
      }
      if (e.key === 'ArrowLeft' && hasPrev) onSelectPhoto(photos[currentIndex - 1]);
      if (e.key === 'ArrowRight' && hasNext) onSelectPhoto(photos[currentIndex + 1]);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [photo, photos, currentIndex, hasPrev, hasNext, onClose, onSelectPhoto, showInfo]);

  if (!photo) return null;

  const hasCoords = photo.lat !== null && photo.lng !== null;

  const handleSaveMeta = () => {
    onUpdatePhoto({
      ...photo,
      title: titleDraft.trim() || '未命名照片',
      note: noteDraft.trim() || undefined,
    });
    setEditing(false);
  };

  const handleDownload = () => {
    if (!fullImageUrl) return;
    const a = document.createElement('a');
    a.href = fullImageUrl;
    a.download = `${photo.title || 'photo'}.jpg`;
    a.click();
  };

  const handleLocate = () => {
    onLocateOnMap(photo);
    onClose();
  };

  return (
    <div className="animate-fade-in fixed inset-0 z-[1200] flex flex-col bg-black/92 text-white backdrop-blur-2xl">
      {/* Top Toolbar */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold">{photo.title}</div>
          <div className="truncate text-[12px] text-white/60">
            {photo.placeName || (hasCoords ? '正在解析地名…' : '未标记地图位置')} ·{' '}
            {formatDateTime(photo.takenAt)}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onUpdatePhoto({ ...photo, isFavorite: !photo.isFavorite })}
            title={photo.isFavorite ? '取消收藏' : '收藏'}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
              photo.isFavorite
                ? 'bg-[#ff375f]/25 text-[#ff375f]'
                : 'bg-white/10 text-white/85 hover:bg-white/20'
            }`}
          >
            <Heart className={`h-4 w-4 ${photo.isFavorite ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => onRelocatePhoto(photo)}
            title="在地图上重新标记此照片位置"
            className="flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[12px] font-medium text-white/90 transition hover:bg-[#007aff]"
          >
            <MapPin className="h-4 w-4" />
            <span className="hidden sm:inline">修改位置</span>
          </button>

          {hasCoords && (
            <button
              type="button"
              onClick={handleLocate}
              title="在地图中聚焦此位置"
              aria-label="在地图中聚焦此位置"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/85 transition hover:bg-white/20"
            >
              <Navigation className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            title={showInfo ? '收起照片信息' : '查看照片信息'}
            aria-label={showInfo ? '收起照片信息' : '查看照片信息'}
            aria-pressed={showInfo}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
              showInfo ? 'bg-[#007aff] text-white' : 'bg-white/10 text-white/85 hover:bg-white/20'
            }`}
          >
            <Info className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!fullImageUrl}
            title="下载原图"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/85 transition hover:bg-white/20 disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              onDeletePhoto(photo.id);
              onClose();
            }}
            title="删除照片"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-rose-400 transition hover:bg-rose-500/25"
          >
            <Trash2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            title="关闭预览"
            className="ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 图片始终占满剩余区域；信息改为按需浮层，不再压缩图片 */}
      <div className="relative flex min-h-0 flex-1">
        <div
          className="relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-8"
          onClick={() => setZoomed((z) => !z)}
        >
          <img
            src={fullImageUrl ?? photo.thumbnail}
            alt={photo.title}
            className={`max-h-full max-w-full rounded-xl object-contain shadow-2xl transition-transform duration-300 ${
              zoomed ? 'scale-150 cursor-zoom-out' : 'cursor-zoom-in'
            } ${imageLoading ? 'opacity-90 blur-[2px]' : ''}`}
          />

          {hasPrev && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPhoto(photos[currentIndex - 1]);
              }}
              aria-label="上一张"
              className="absolute left-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition hover:bg-white/25"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}
          {hasNext && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPhoto(photos[currentIndex + 1]);
              }}
              aria-label="下一张"
              className="absolute right-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition hover:bg-white/25"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}

          {photos.length > 1 && (
            <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-3 py-1 text-[12px] font-medium tabular-nums text-white/80 backdrop-blur-md">
              {currentIndex + 1} / {photos.length}
            </div>
          )}
        </div>

        {showInfo && (
          <>
            <button
              type="button"
              aria-label="关闭照片信息"
              className="absolute inset-0 z-10 bg-black/35 md:bg-transparent"
              onClick={() => setShowInfo(false)}
            />
            <aside className="apple-scroll absolute inset-x-0 bottom-0 z-20 max-h-[72%] overflow-y-auto rounded-t-[24px] border-t border-white/10 bg-[#1c1c1e] p-5 shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-80 md:rounded-none md:border-l md:border-t-0">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-[13px] font-semibold text-white/90">照片信息</span>
                <div className="flex items-center gap-1.5">
                  {!editing ? (
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-white/80 hover:bg-white/20"
                    >
                      <Edit3 className="h-3 w-3" />
                      <span>编辑</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSaveMeta}
                      className="flex items-center gap-1 rounded-full bg-[#007aff] px-2.5 py-1 text-[11px] font-medium text-white"
                    >
                      <Check className="h-3 w-3" />
                      <span>保存</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowInfo(false)}
                    aria-label="关闭照片信息"
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {editing ? (
                <div className="mb-5 space-y-2.5">
                  <input
                    type="text"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    className="w-full rounded-xl bg-white/10 px-3 py-2 text-[13px] outline-none ring-1 ring-white/15 focus:ring-[#007aff]"
                    placeholder="照片标题"
                  />
                  <textarea
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    className="w-full resize-none rounded-xl bg-white/10 px-3 py-2 text-[13px] outline-none ring-1 ring-white/15 focus:ring-[#007aff]"
                    placeholder="添加拍摄笔记或故事..."
                  />
                </div>
              ) : (
                <div className="mb-5">
                  <h3 className="text-[16px] font-semibold">{photo.title}</h3>
                  {photo.note ? (
                    <p className="mt-1.5 text-[13px] leading-relaxed text-white/75">{photo.note}</p>
                  ) : (
                    <p className="mt-1 text-[12px] text-white/40">点击「编辑」添加说明</p>
                  )}
                </div>
              )}

              <div className="space-y-3 rounded-2xl bg-white/[0.06] p-3.5 text-[12px]">
                <div className="flex items-start gap-2.5">
                  <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-white/55" />
                  <div>
                    <div className="text-white/50">拍摄时间</div>
                    <div className="mt-0.5 font-medium text-white/90">
                      {formatDateTime(photo.takenAt)}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Camera className="mt-0.5 h-4 w-4 shrink-0 text-white/55" />
                  <div>
                    <div className="text-white/50">来源与设备</div>
                    <div className="mt-0.5 font-medium text-white/90">
                      {photo.cameraModel ||
                        (photo.source === 'camera'
                          ? '摄像头拍摄'
                          : photo.source === 'upload'
                            ? '本地上传'
                            : '内置演示')}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#4da3ff]" />
                  <div className="min-w-0 flex-1">
                    <div className="text-white/50">拍摄地点</div>
                    <div className="mt-0.5 font-medium text-white/90">
                      {photo.placeName || (hasCoords ? '正在解析地名…' : '尚未标记位置')}
                    </div>
                    {hasCoords && (
                      <div className="mt-0.5 font-mono text-[11px] text-white/55">
                        {formatCoords(photo.lat!, photo.lng!)}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onRelocatePhoto(photo)}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#007aff] py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#006be6]"
              >
                <MapPin className="h-4 w-4" />
                <span>{hasCoords ? '在地图上重新标点' : '在地图上标记位置'}</span>
              </button>
            </aside>
          </>
        )}
      </div>
    </div>
  );
}
