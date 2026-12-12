import {
  Camera,
  ImagePlus,
  LocateFixed,
  MapPinPlus,
  Move,
  Plus,
  Minus,
  Compass,
  Loader2,
} from 'lucide-react';
import type { MapStyleId } from '../types/photo';

interface FloatingActionsProps {
  mapStyle: MapStyleId;
  locating: boolean;
  hasUserLocation: boolean;
  pinDropActive: boolean;
  dragRelocateEnabled: boolean;
  onLocate: () => void;
  onOpenCamera: () => void;
  onOpenUpload: () => void;
  onTogglePinDrop: () => void;
  onToggleDragRelocate: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitAll: () => void;
}

export function FloatingActions({
  mapStyle,
  locating,
  hasUserLocation,
  pinDropActive,
  dragRelocateEnabled,
  onLocate,
  onOpenCamera,
  onOpenUpload,
  onTogglePinDrop,
  onToggleDragRelocate,
  onZoomIn,
  onZoomOut,
  onFitAll,
}: FloatingActionsProps) {
  const isDark = mapStyle === 'dark' || mapStyle === 'satellite';
  const glass = isDark ? 'apple-glass-dark text-white' : 'apple-glass text-[#1c1c1e]';
  const divider = isDark ? 'bg-white/15' : 'bg-black/10';
  const hoverBg = isDark ? 'hover:bg-white/12' : 'hover:bg-black/[0.05]';

  return (
    <aside className="pointer-events-none fixed right-3 top-1/2 z-[850] flex -translate-y-1/2 flex-col items-end gap-3 sm:right-4">
      {/* Primary Action Pill (Camera, Upload, Pin Drop, Drag Relocate, Locate) */}
      <div className={`pointer-events-auto flex flex-col overflow-hidden rounded-2xl ${glass}`}>
        <button
          type="button"
          onClick={onLocate}
          disabled={locating}
          title="定位当前位置"
          className={`group flex h-11 w-11 items-center justify-center transition ${hoverBg} ${
            hasUserLocation ? 'text-[#007aff]' : ''
          }`}
        >
          {locating ? (
            <Loader2 className="h-[19px] w-[19px] animate-spin text-[#007aff]" />
          ) : (
            <LocateFixed className="h-[19px] w-[19px]" />
          )}
        </button>

        <div className={`mx-2 h-px ${divider}`} />

        <button
          type="button"
          onClick={onOpenCamera}
          title="摄像头拍照并标记位置"
          className={`flex h-11 w-11 items-center justify-center transition ${hoverBg}`}
        >
          <Camera className="h-[19px] w-[19px]" />
        </button>

        <div className={`mx-2 h-px ${divider}`} />

        <button
          type="button"
          onClick={onOpenUpload}
          title="上传照片（自动识别 EXIF GPS）"
          className={`flex h-11 w-11 items-center justify-center transition ${hoverBg}`}
        >
          <ImagePlus className="h-[19px] w-[19px]" />
        </button>

        <div className={`mx-2 h-px ${divider}`} />

        <button
          type="button"
          onClick={onTogglePinDrop}
          title={pinDropActive ? '退出地图标点模式' : '在地图上点击选点标记照片'}
          className={`flex h-11 w-11 items-center justify-center transition ${
            pinDropActive ? 'bg-[#007aff] text-white' : hoverBg
          }`}
        >
          <MapPinPlus className="h-[19px] w-[19px]" />
        </button>

        <div className={`mx-2 h-px ${divider}`} />

        <button
          type="button"
          onClick={onToggleDragRelocate}
          title={dragRelocateEnabled ? '完成拖拽调整位置' : '开启拖拽单张照片调整位置'}
          className={`flex h-11 w-11 items-center justify-center transition ${
            dragRelocateEnabled ? 'bg-amber-500 text-white' : hoverBg
          }`}
        >
          <Move className="h-[18px] w-[18px]" />
        </button>
      </div>

      {/* Zoom & Fit Controls */}
      <div className={`pointer-events-auto flex flex-col overflow-hidden rounded-2xl ${glass}`}>
        <button
          type="button"
          onClick={onZoomIn}
          title="放大地图"
          className={`flex h-10 w-11 items-center justify-center transition ${hoverBg}`}
        >
          <Plus className="h-[18px] w-[18px]" />
        </button>
        <div className={`mx-2 h-px ${divider}`} />
        <button
          type="button"
          onClick={onZoomOut}
          title="缩小地图"
          className={`flex h-10 w-11 items-center justify-center transition ${hoverBg}`}
        >
          <Minus className="h-[18px] w-[18px]" />
        </button>
        <div className={`mx-2 h-px ${divider}`} />
        <button
          type="button"
          onClick={onFitAll}
          title="查看全部照片全景"
          className={`flex h-10 w-11 items-center justify-center transition ${hoverBg}`}
        >
          <Compass className="h-[18px] w-[18px]" />
        </button>
      </div>
    </aside>
  );
}
