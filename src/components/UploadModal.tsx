import { useEffect, useRef, useState } from 'react';
import {
  X,
  Upload,
  MapPin,
  CheckCircle2,
  Loader2,
  Trash2,
  Sparkles,
} from 'lucide-react';
import type { PhotoDraft, UserLocation } from '../types/photo';
import {
  createId,
  formatCoords,
  formatShortDate,
  processImagesConcurrently,
  defaultConcurrency,
  isDebugMode,
  isIOS,
  type BatchProgress,
  type ImageTimings,
} from '../utils/imageUtils';

interface DebugRow {
  name: string;
  timings: ImageTimings;
  /** 相对本批开始的完成时间 */
  finishedAtMs: number;
}

interface DebugBatch {
  startedAt: number;
  /** 从系统选图器返回页面到 change 事件触发的间隔（iOS 系统转码/准备文件的耗时），无法判断时为 null */
  pickerReturnLagMs: number | null;
  firstItemMs: number | null;
  totalMs: number | null;
  total: number;
  failed: number;
  concurrency: number;
  rows: DebugRow[];
}

interface DraftPhoto {
  tempId: string;
  title: string;
  note: string;
  thumbnail: string;
  imageBlob: Blob;
  lat: number | null;
  lng: number | null;
  takenAt: number;
  cameraModel?: string;
  hasExifGps: boolean;
}

type FallbackPlacement = 'manual' | 'gps' | 'center' | 'preset';

interface UploadModalProps {
  open: boolean;
  initialFiles: File[];
  presetCoord: { lat: number; lng: number } | null;
  userLocation: UserLocation | null;
  mapCenter: { lat: number; lng: number };
  onClose: () => void;
  onImportPhotos: (photos: PhotoDraft[], unpinnedIds: string[]) => Promise<void> | void;
}

export function UploadModal({
  open,
  initialFiles,
  presetCoord,
  userLocation,
  mapCenter,
  onClose,
  onImportPhotos,
}: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [drafts, setDrafts] = useState<DraftPhoto[]>([]);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [failedNames, setFailedNames] = useState<string[]>([]);
  const debug = isDebugMode();
  const [debugBatch, setDebugBatch] = useState<DebugBatch | null>(null);
  const returnedAtRef = useRef<number>(0);

  // 调试：记录页面从系统选图器返回（可见/获得焦点）的时间点
  useEffect(() => {
    if (!debug) return;
    const mark = () => {
      if (document.visibilityState === 'visible') returnedAtRef.current = performance.now();
    };
    document.addEventListener('visibilitychange', mark);
    window.addEventListener('focus', mark);
    window.addEventListener('pageshow', mark);
    return () => {
      document.removeEventListener('visibilitychange', mark);
      window.removeEventListener('focus', mark);
      window.removeEventListener('pageshow', mark);
    };
  }, [debug]);
  const [dragOver, setDragOver] = useState(false);
  const [fallbackMode, setFallbackMode] = useState<FallbackPlacement>(
    presetCoord ? 'preset' : 'manual'
  );

  // 每次打开/关闭都会递增，用来丢弃已关闭弹窗里仍在进行的处理结果
  const sessionRef = useRef(0);
  const savingRef = useRef(false);

  const handleFiles = async (files: FileList | File[]) => {
    const all = Array.from(files);
    const arr = all.filter((f) => f.type.startsWith('image/'));
    const notImages = all.filter((f) => !f.type.startsWith('image/')).map((f) => f.name);
    if (notImages.length > 0) setFailedNames((prev) => [...prev, ...notImages]);
    if (arr.length === 0) return;

    const session = sessionRef.current;
    // 先同步更新界面，用户点完「完成」回到页面就能立刻看到反馈
    setProcessing(true);
    setProgress({ done: 0, total: arr.length, failed: 0 });

    const batchStart = performance.now();
    const concurrency = defaultConcurrency();
    if (debug) {
      const lag = returnedAtRef.current > 0 ? batchStart - returnedAtRef.current : null;
      setDebugBatch({
        startedAt: batchStart,
        pickerReturnLagMs: lag !== null && lag < 15000 ? lag : null,
        firstItemMs: null,
        totalMs: null,
        total: arr.length,
        failed: 0,
        concurrency,
        rows: [],
      });
    }

    const result = await processImagesConcurrently(arr, {
      concurrency,
      isCancelled: () => sessionRef.current !== session,
      onItem: (file, res) => {
        const draft: DraftPhoto = {
          tempId: createId(),
          title: file.name.replace(/\.[^.]+$/, '') || '未命名照片',
          note: '',
          thumbnail: res.thumbnail,
          imageBlob: res.imageBlob,
          lat: res.lat,
          lng: res.lng,
          takenAt: res.takenAt,
          cameraModel: res.cameraModel,
          hasExifGps: res.hasExifGps,
        };
        // 处理完一张就显示一张
        setDrafts((prev) => [...prev, draft]);
        if (debug) {
          const finishedAtMs = performance.now() - batchStart;
          setDebugBatch((prev) =>
            prev
              ? {
                  ...prev,
                  firstItemMs: prev.firstItemMs ?? finishedAtMs,
                  rows: [...prev.rows, { name: file.name, timings: res.timings, finishedAtMs }],
                }
              : prev
          );
        }
      },
      onFail: (file) => setFailedNames((prev) => [...prev, file.name]),
      onProgress: (p) => {
        if (sessionRef.current === session) setProgress(p);
      },
    });

    if (debug) {
      setDebugBatch((prev) =>
        prev ? { ...prev, totalMs: performance.now() - batchStart, failed: result.failed } : prev
      );
    }
    if (sessionRef.current === session) setProcessing(false);
  };

  useEffect(() => {
    sessionRef.current++;
    if (open) {
      setDrafts([]);
      setFailedNames([]);
      setProgress(null);
      setProcessing(false);
      setFallbackMode(presetCoord ? 'preset' : userLocation ? 'gps' : 'manual');
      if (initialFiles.length > 0) {
        handleFiles(initialFiles);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFiles, presetCoord]);

  if (!open) return null;

  const missingGpsCount = drafts.filter((d) => d.lat === null || d.lng === null).length;
  const exifGpsCount = drafts.length - missingGpsCount;

  const handleClose = () => {
    // 保存过程中不允许关闭，避免用户误以为取消而重复操作
    if (savingRef.current) return;
    onClose();
  };

  const handleImport = async () => {
    if (drafts.length === 0 || savingRef.current || processing) return;
    savingRef.current = true;
    setSaving(true);

    const results: PhotoDraft[] = [];
    const unpinnedIds: string[] = [];

    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      let lat = d.lat;
      let lng = d.lng;

      // Apply fallback placement when no EXIF GPS (or when presetCoord explicitly picked!)
      if (presetCoord && fallbackMode === 'preset' && (lat === null || lng === null)) {
        // Add tiny jitter when dropping multiple photos on same click so they stay distinguishable
        const jitter = drafts.length > 1 ? (i - drafts.length / 2) * 0.00018 : 0;
        lat = presetCoord.lat + jitter;
        lng = presetCoord.lng + jitter;
      } else if (lat === null || lng === null) {
        if (fallbackMode === 'gps' && userLocation) {
          lat = userLocation.lat;
          lng = userLocation.lng;
        } else if (fallbackMode === 'center') {
          const jitter = drafts.length > 1 ? (i - drafts.length / 2) * 0.00025 : 0;
          lat = mapCenter.lat + jitter;
          lng = mapCenter.lng + jitter;
        }
      }

      const id = createId();
      if (lat === null || lng === null) unpinnedIds.push(id);

      results.push({
        id,
        title: d.title.trim() || '未命名照片',
        note: d.note.trim() || undefined,
        thumbnail: d.thumbnail,
        imageBlob: d.imageBlob,
        lat,
        lng,
        // 地名不在这里同步解析：保存后由 App 在后台补全（见 placeNameQueue）
        placeName: undefined,
        takenAt: d.takenAt,
        createdAt: Date.now(),
        source: 'upload',
        cameraModel: d.cameraModel,
        hasExifGps: d.hasExifGps,
      });
    }

    try {
      await onImportPhotos(results, unpinnedIds);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    onClose();
  };

  return (
    <div className="animate-fade-in fixed inset-0 z-[1100] flex items-center justify-center bg-black/55 p-3 backdrop-blur-md sm:p-6">
      <div className="animate-scale-in apple-glass flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] text-[#1c1c1e]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/10 px-5 py-4">
          <div>
            <h2 className="text-[16px] font-semibold">上传照片到地图</h2>
            <p className="mt-0.5 text-[12px] text-[#3c3c43]/70">
              {presetCoord
                ? `将在选定坐标 (${formatCoords(presetCoord.lat, presetCoord.lng)}) 标记位置`
                : '支持多图批量上传，自动读取照片 EXIF GPS 坐标与拍摄时间'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] transition hover:bg-black/[0.12] disabled:opacity-40"
            aria-label="关闭上传弹窗"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="apple-scroll flex-1 space-y-4 overflow-y-auto p-5">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition ${
              dragOver
                ? 'border-[#007aff] bg-[#007aff]/10'
                : 'border-black/15 bg-white/50 hover:border-[#007aff]/60 hover:bg-white/75'
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#007aff]/12 text-[#007aff]">
              {processing ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <Upload className="h-6 w-6" />
              )}
            </div>
            <div className="text-[14px] font-medium">
              {processing && progress
                ? progress.done === 0
                  ? `正在读取所选的 ${progress.total} 张照片…`
                  : `正在处理照片 ${progress.done} / ${progress.total}`
                : '点击选择照片，或将图片拖放到此处'}
            </div>
            {processing && progress && (
              <div className="h-1.5 w-48 overflow-hidden rounded-full bg-black/10">
                <div
                  className="h-full rounded-full bg-[#007aff] transition-[width] duration-200"
                  style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }}
                />
              </div>
            )}
            <div className="text-[12px] text-[#3c3c43]/60">
              支持 JPG / PNG / WebP / HEIC 等格式，可一次选择多张
            </div>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                if (e.target.files?.length) handleFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>

          {debug && debugBatch && <DebugPanel batch={debugBatch} />}

          {failedNames.length > 0 && (
            <div className="rounded-2xl bg-rose-500/10 px-3.5 py-2.5 text-[12px] text-rose-700">
              有 {failedNames.length} 个文件无法读取，已跳过
              <span className="opacity-80">
                （可能是当前浏览器不支持的格式，如 HEIC，请改用 Safari 或先转为 JPG）：
                {failedNames.slice(0, 3).join('、')}
                {failedNames.length > 3 ? ' 等' : ''}
              </span>
            </div>
          )}

          {/* Summary Pills */}
          {drafts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="rounded-full bg-black/[0.06] px-3 py-1 font-medium">
                已选 {drafts.length} 张照片
              </span>
              {exifGpsCount > 0 && (
                <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 font-medium text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  已自动识别 {exifGpsCount} 张照片的 GPS 位置
                </span>
              )}
              {missingGpsCount > 0 && (
                <span className="rounded-full bg-amber-500/15 px-3 py-1 font-medium text-amber-700">
                  {missingGpsCount} 张不含 GPS，请选择标记方式
                </span>
              )}
            </div>
          )}

          {/* Fallback placement selector for photos without EXIF GPS */}
          {missingGpsCount > 0 && (
            <div className="rounded-2xl bg-white/60 p-3.5 ring-1 ring-black/[0.06]">
              <div className="mb-2 text-[12px] font-semibold text-[#1c1c1e]">
                无 GPS 信息照片的位置处理：
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {presetCoord && (
                  <button
                    type="button"
                    onClick={() => setFallbackMode('preset')}
                    className={`rounded-xl px-3 py-2 text-left text-[12px] transition ${
                      fallbackMode === 'preset'
                        ? 'bg-[#007aff] text-white shadow-sm'
                        : 'bg-black/[0.04] hover:bg-black/[0.08]'
                    }`}
                  >
                    <div className="font-semibold">使用刚才点选的位置</div>
                    <div className="mt-0.5 truncate text-[10px] opacity-80">
                      {formatCoords(presetCoord.lat, presetCoord.lng)}
                    </div>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFallbackMode('manual')}
                  className={`rounded-xl px-3 py-2 text-left text-[12px] transition ${
                    fallbackMode === 'manual'
                      ? 'bg-[#007aff] text-white shadow-sm'
                      : 'bg-black/[0.04] hover:bg-black/[0.08]'
                  }`}
                >
                  <div className="font-semibold">导入后在地图点选</div>
                  <div className="mt-0.5 text-[10px] opacity-80">点击地图任意处精准标点</div>
                </button>
                <button
                  type="button"
                  disabled={!userLocation}
                  onClick={() => setFallbackMode('gps')}
                  className={`rounded-xl px-3 py-2 text-left text-[12px] transition disabled:opacity-40 ${
                    fallbackMode === 'gps'
                      ? 'bg-[#007aff] text-white shadow-sm'
                      : 'bg-black/[0.04] hover:bg-black/[0.08]'
                  }`}
                >
                  <div className="font-semibold">标记到当前定位</div>
                  <div className="mt-0.5 text-[10px] opacity-80">
                    {userLocation ? '已获取当前位置' : '请先点击右侧定位按钮'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setFallbackMode('center')}
                  className={`rounded-xl px-3 py-2 text-left text-[12px] transition ${
                    fallbackMode === 'center'
                      ? 'bg-[#007aff] text-white shadow-sm'
                      : 'bg-black/[0.04] hover:bg-black/[0.08]'
                  }`}
                >
                  <div className="font-semibold">标记到当前地图中心</div>
                  <div className="mt-0.5 truncate text-[10px] opacity-80">
                    {formatCoords(mapCenter.lat, mapCenter.lng)}
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Draft Photo List */}
          {drafts.length > 0 && (
            <div className="space-y-2.5">
              {drafts.map((d) => (
                <div
                  key={d.tempId}
                  className="flex items-center gap-3 rounded-2xl bg-white/75 p-2.5 ring-1 ring-black/[0.06]"
                >
                  <img
                    src={d.thumbnail}
                    alt={d.title}
                    className="h-16 w-16 shrink-0 rounded-xl object-cover shadow-sm"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <input
                      type="text"
                      value={d.title}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((item) =>
                            item.tempId === d.tempId ? { ...item, title: e.target.value } : item
                          )
                        )
                      }
                      className="w-full rounded-lg bg-black/[0.04] px-2.5 py-1 text-[13px] font-medium outline-none focus:bg-white focus:ring-2 focus:ring-[#007aff]/40"
                    />
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#3c3c43]/70">
                      <span>{formatShortDate(d.takenAt)}</span>
                      {d.cameraModel && <span>· {d.cameraModel}</span>}
                      {d.hasExifGps && d.lat !== null && d.lng !== null ? (
                        <span className="inline-flex items-center gap-0.5 font-medium text-emerald-600">
                          <CheckCircle2 className="h-3 w-3" />
                          GPS {formatCoords(d.lat, d.lng)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-amber-600">
                          <MapPin className="h-3 w-3" />
                          无 EXIF GPS
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDrafts((prev) => prev.filter((item) => item.tempId !== d.tempId))
                    }
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-rose-500 transition hover:bg-rose-50"
                    aria-label="移除照片"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-black/10 px-5 py-3.5">
          <div className="text-[12px] text-[#3c3c43]/70">
            照片仅保存在您的本地浏览器 IndexedDB 中
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={saving}
              className="rounded-full bg-black/[0.06] px-4 py-2 text-[13px] font-medium transition hover:bg-black/[0.12] disabled:opacity-40"
            >
              取消
            </button>
            <button
              type="button"
              disabled={drafts.length === 0 || saving || processing}
              onClick={handleImport}
              className="flex items-center gap-1.5 rounded-full bg-[#007aff] px-5 py-2 text-[13px] font-semibold text-white shadow-md transition hover:bg-[#006be6] disabled:opacity-40"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {saving
                  ? `正在保存 ${drafts.length} 张照片...`
                  : processing && progress
                    ? `处理中 ${progress.done}/${progress.total}`
                    : `添加到地图 (${drafts.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


const fmt = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined ? '-' : n.toFixed(digits);

function avg(rows: DebugRow[], pick: (t: ImageTimings) => number): number {
  if (rows.length === 0) return 0;
  return rows.reduce((s, r) => s + pick(r.timings), 0) / rows.length;
}

/** ?debug=1 时显示：本批每个阶段的耗时，方便在手机上直接截图/复制发回来定位瓶颈 */
function DebugPanel({ batch }: { batch: DebugBatch }) {
  const rows = batch.rows;
  const slowest = [...rows].sort((a, b) => b.timings.totalMs - a.timings.totalMs)[0];
  const summary = {
    ua: navigator.userAgent,
    ios: isIOS(),
    concurrency: batch.concurrency,
    files: batch.total,
    ok: rows.length,
    failed: batch.failed,
    pickerReturnLagMs: batch.pickerReturnLagMs === null ? null : Math.round(batch.pickerReturnLagMs),
    firstItemMs: batch.firstItemMs === null ? null : Math.round(batch.firstItemMs),
    totalMs: batch.totalMs === null ? null : Math.round(batch.totalMs),
    avgMs: {
      exif: Math.round(avg(rows, (t) => t.exifMs)),
      decode: Math.round(avg(rows, (t) => t.decodeMs)),
      draw: Math.round(avg(rows, (t) => t.drawMs)),
      encode: Math.round(avg(rows, (t) => t.encodeMs)),
      total: Math.round(avg(rows, (t) => t.totalMs)),
    },
    avgSrcKB: Math.round(avg(rows, (t) => t.srcKB)),
    srcSize: rows[0] ? `${rows[0].timings.srcWidth}x${rows[0].timings.srcHeight}` : '-',
    slowest: slowest
      ? { name: slowest.name, totalMs: Math.round(slowest.timings.totalMs), decodeMs: Math.round(slowest.timings.decodeMs) }
      : null,
  };

  const copy = () => {
    const text = JSON.stringify(summary, null, 2);
    void navigator.clipboard?.writeText(text).catch(() => {});
  };

  return (
    <div className="rounded-2xl bg-black/80 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
      <div className="mb-1 flex items-center justify-between">
        <span className="font-semibold text-white">上传调试（?debug=1）</span>
        <button type="button" onClick={copy} className="rounded bg-white/15 px-2 py-0.5 text-white">
          复制
        </button>
      </div>
      <div>
        设备 {summary.ios ? 'iOS' : '非 iOS'} · 并发 {summary.concurrency} · 文件 {summary.ok}/{summary.files}
        {summary.failed > 0 ? `（失败 ${summary.failed}）` : ''}
      </div>
      <div>
        选图器返回→开始处理 {fmt(summary.pickerReturnLagMs)} ms · 首张出现 {fmt(summary.firstItemMs)} ms · 总计{' '}
        {fmt(summary.totalMs)} ms
      </div>
      <div>
        单张均耗时 {summary.avgMs.total} ms = EXIF {summary.avgMs.exif} + 解码 {summary.avgMs.decode} + 缩放{' '}
        {summary.avgMs.draw} + 编码 {summary.avgMs.encode}
      </div>
      <div>
        原图 {summary.srcSize} · 均 {summary.avgSrcKB} KB
        {summary.slowest ? ` · 最慢 ${summary.slowest.name} ${summary.slowest.totalMs} ms` : ''}
      </div>
    </div>
  );
}
