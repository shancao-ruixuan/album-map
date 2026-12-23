import { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  SwitchCamera,
  Grid3X3,
  MapPin,
  RotateCcw,
  Check,
  Camera,
  Upload,
  AlertCircle,
} from 'lucide-react';
import type { PhotoDraft, UserLocation } from '../types/photo';
import {
  createId,
  formatCoords,
  processCanvasCapture,
  processImageFile,
} from '../utils/imageUtils';
import { reverseGeocodePlace } from '../utils/geocode';

interface CameraModalProps {
  open: boolean;
  userLocation: UserLocation | null;
  mapCenter: { lat: number; lng: number };
  onClose: () => void;
  onRequestLocate: () => void;
  onSavePhoto: (photo: PhotoDraft, needManualPin: boolean) => void;
}

type LocationTarget = 'gps' | 'center' | 'manual';

export function CameraModal({
  open,
  userLocation,
  mapCenter,
  onClose,
  onRequestLocate,
  onSavePhoto,
}: CameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [showGrid, setShowGrid] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [flashing, setFlashing] = useState(false);

  const [captured, setCaptured] = useState<{
    thumbnail: string;
    imageBlob: Blob;
  } | null>(null);
  // 预览用的 object URL，随 captured 变化创建/释放
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [locTarget, setLocTarget] = useState<LocationTarget>(userLocation ? 'gps' : 'center');
  const [saving, setSaving] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('当前浏览器环境不支持直接调用摄像头（请使用 HTTPS 或 localhost），可使用下方按钮调用系统相机/相册。');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraReady(true);
      }
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? '摄像头访问权限被拒绝，请在浏览器地址栏允许相机权限，或使用系统相机上传。'
          : '未检测到可用摄像头或设备正被占用，可使用下方按钮直接从设备拍照/选图。';
      setCameraError(msg);
    }
  }, [facingMode, stopStream]);

  useEffect(() => {
    if (open && !captured) {
      startCamera();
    }
    return () => {
      stopStream();
    };
  }, [open, captured, startCamera, stopStream]);

  useEffect(() => {
    if (open) {
      setLocTarget(userLocation ? 'gps' : 'center');
      setTitle('');
      setNote('');
      setCaptured(null);
    }
  }, [open, userLocation]);

  useEffect(() => {
    if (!captured) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(captured.imageBlob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [captured]);

  if (!open) return null;

  const handleSnap = async () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;

    setFlashing(true);
    setTimeout(() => setFlashing(false), 320);

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const result = await processCanvasCapture(canvas);
    stopStream();
    setCaptured(result);
    const now = new Date();
    setTitle(
      `现场拍摄 ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(
        2,
        '0'
      )}`
    );
  };

  const handleFallbackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const processed = await processImageFile(file);
    stopStream();
    setCaptured({ thumbnail: processed.thumbnail, imageBlob: processed.imageBlob });
    setTitle(file.name.replace(/\.[^.]+$/, '') || '相机拍摄');
  };

  const handleConfirmSave = async () => {
    if (!captured || saving) return;
    setSaving(true);

    let lat: number | null = null;
    let lng: number | null = null;
    if (locTarget === 'gps' && userLocation) {
      lat = userLocation.lat;
      lng = userLocation.lng;
    } else if (locTarget === 'center') {
      lat = mapCenter.lat;
      lng = mapCenter.lng;
    }

    let placeName: string | undefined;
    let adminCityAdcode: string | undefined;
    let adminCityName: string | undefined;
    if (lat !== null && lng !== null) {
      const place = await reverseGeocodePlace(lat, lng);
      placeName = place?.placeName;
      adminCityAdcode = place?.adminCityAdcode;
      adminCityName = place?.adminCityName;
    }

    const now = Date.now();
    const photo: PhotoDraft = {
      id: createId(),
      title: title.trim() || '现场拍摄',
      note: note.trim() || undefined,
      thumbnail: captured.thumbnail,
      imageBlob: captured.imageBlob,
      lat,
      lng,
      placeName,
      adminCityAdcode,
      adminCityName,
      takenAt: now,
      createdAt: now,
      source: 'camera',
      cameraModel: 'Web 相机',
    };

    setSaving(false);
    onSavePhoto(photo, locTarget === 'manual');
    onClose();
  };

  return (
    <div className="animate-fade-in fixed inset-0 z-[1100] flex items-center justify-center bg-black/80 p-3 backdrop-blur-xl sm:p-6">
      <div className="animate-scale-in relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] bg-[#141416] text-white shadow-2xl ring-1 ring-white/15">
        {/* Top Controls */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-[#007aff]" />
            <span className="text-[14px] font-semibold">
              {captured ? '确认照片与位置' : '实时拍照'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {!captured && (
              <>
                <button
                  type="button"
                  onClick={() => setShowGrid((v) => !v)}
                  title="构图参考线"
                  className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                    showGrid ? 'bg-amber-400/20 text-amber-300' : 'bg-white/10 text-white/70'
                  }`}
                >
                  <Grid3X3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                  }
                  title="切换前后摄像头"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/85 transition hover:bg-white/20"
                >
                  <SwitchCamera className="h-4 w-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/85 transition hover:bg-white/20"
              aria-label="关闭相机"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Viewfinder or Preview */}
        {!captured ? (
          <div className="flex flex-col">
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
              {cameraError ? (
                <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10 text-amber-400">
                    <AlertCircle className="h-7 w-7" />
                  </div>
                  <p className="max-w-md text-[13px] leading-relaxed text-white/80">
                    {cameraError}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => startCamera()}
                      className="rounded-full bg-white/15 px-4 py-2 text-[13px] font-medium hover:bg-white/25"
                    >
                      重试摄像头
                    </button>
                    <button
                      type="button"
                      onClick={() => fallbackInputRef.current?.click()}
                      className="flex items-center gap-1.5 rounded-full bg-[#007aff] px-4 py-2 text-[13px] font-medium hover:bg-[#006be6]"
                    >
                      <Upload className="h-4 w-4" />
                      <span>调用系统相机 / 选图</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className={`h-full w-full object-cover ${
                      facingMode === 'user' ? 'scale-x-[-1]' : ''
                    }`}
                  />
                  {/* Rule of thirds grid */}
                  {showGrid && (
                    <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                      {Array.from({ length: 9 }).map((_, idx) => (
                        <div key={idx} className="border border-white/15" />
                      ))}
                    </div>
                  )}
                  {/* GPS pill overlay */}
                  <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-[11px] backdrop-blur-md">
                    <MapPin
                      className={`h-3.5 w-3.5 ${
                        userLocation ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    />
                    <span>
                      {userLocation
                        ? `已锁定 GPS · ${formatCoords(userLocation.lat, userLocation.lng)}`
                        : '未获取定位 · 将默认标记到地图中心或手动选点'}
                    </span>
                    {!userLocation && (
                      <button
                        type="button"
                        onClick={onRequestLocate}
                        className="ml-1 font-semibold text-[#4da3ff] underline"
                      >
                        去定位
                      </button>
                    )}
                  </div>
                  {flashing && <div className="animate-shutter absolute inset-0 bg-white" />}
                </>
              )}
            </div>

            {/* iOS Camera Shutter Bar */}
            <div className="flex items-center justify-between px-6 py-5">
              <button
                type="button"
                onClick={() => fallbackInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-[12px] text-white/85 transition hover:bg-white/20"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>系统相机</span>
              </button>

              <button
                type="button"
                onClick={handleSnap}
                disabled={!cameraReady}
                aria-label="拍照"
                className="group relative flex h-[70px] w-[70px] items-center justify-center rounded-full border-4 border-white transition active:scale-90 disabled:opacity-35"
              >
                <span className="h-[54px] w-[54px] rounded-full bg-white transition group-hover:scale-95" />
              </button>

              <div className="w-[86px] text-right text-[11px] text-white/50">
                {facingMode === 'environment' ? '后置镜头' : '前置镜头'}
              </div>
            </div>

            <input
              ref={fallbackInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFallbackFile}
              className="hidden"
            />
          </div>
        ) : (
          /* Captured Photo Review & Location Tagging */
          <div className="apple-scroll flex flex-col gap-4 overflow-y-auto p-4 sm:p-5">
            <div className="overflow-hidden rounded-2xl bg-black">
              <img
                src={previewUrl ?? captured.thumbnail}
                alt="已拍摄照片"
                className="max-h-[38vh] w-full object-contain"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12px] text-white/65">照片标题</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="给这张照片起个名字..."
                  className="w-full rounded-xl bg-white/10 px-3 py-2 text-[13px] text-white outline-none ring-1 ring-white/10 focus:ring-[#007aff]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-white/65">备注（可选）</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="记录此刻的心情或故事..."
                  className="w-full rounded-xl bg-white/10 px-3 py-2 text-[13px] text-white outline-none ring-1 ring-white/10 focus:ring-[#007aff]"
                />
              </div>
            </div>

            {/* Location binding options */}
            <div>
              <label className="mb-1.5 block text-[12px] text-white/65">地图位置标记方式</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={!userLocation}
                  onClick={() => setLocTarget('gps')}
                  className={`rounded-xl px-3 py-2.5 text-left text-[12px] transition disabled:opacity-40 ${
                    locTarget === 'gps'
                      ? 'bg-[#007aff] text-white'
                      : 'bg-white/10 text-white/80 hover:bg-white/15'
                  }`}
                >
                  <div className="font-semibold">当前定位</div>
                  <div className="mt-0.5 truncate text-[10px] opacity-80">
                    {userLocation ? '已获取 GPS' : '尚未定位'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setLocTarget('center')}
                  className={`rounded-xl px-3 py-2.5 text-left text-[12px] transition ${
                    locTarget === 'center'
                      ? 'bg-[#007aff] text-white'
                      : 'bg-white/10 text-white/80 hover:bg-white/15'
                  }`}
                >
                  <div className="font-semibold">地图中心</div>
                  <div className="mt-0.5 truncate text-[10px] opacity-80">
                    {formatCoords(mapCenter.lat, mapCenter.lng)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setLocTarget('manual')}
                  className={`rounded-xl px-3 py-2.5 text-left text-[12px] transition ${
                    locTarget === 'manual'
                      ? 'bg-[#007aff] text-white'
                      : 'bg-white/10 text-white/80 hover:bg-white/15'
                  }`}
                >
                  <div className="font-semibold">地图点选</div>
                  <div className="mt-0.5 truncate text-[10px] opacity-80">保存后点击地图标记</div>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setCaptured(null)}
                className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-[13px] font-medium hover:bg-white/20"
              >
                <RotateCcw className="h-4 w-4" />
                <span>重拍</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmSave}
                className="flex items-center gap-1.5 rounded-full bg-[#007aff] px-5 py-2 text-[13px] font-semibold text-white shadow-lg transition hover:bg-[#006be6] disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>{saving ? '保存中...' : '保存到地图'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
