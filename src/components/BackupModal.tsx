import { useEffect, useRef, useState } from 'react';
import { X, Download, Upload, Loader2, ShieldAlert } from 'lucide-react';
import type { ImportBackupMode } from '../utils/backup';

type BackupTab = 'export' | 'import';

interface BackupModalProps {
  open: boolean;
  photoCount: number;
  busy: boolean;
  onClose: () => void;
  onExport: (excludeDemo: boolean) => void;
  onImportFile: (file: File, mode: ImportBackupMode) => void;
}

const IMPORT_MODES: { id: ImportBackupMode; label: string; hint: string }[] = [
  { id: 'merge', label: '合并导入', hint: '与现有相册合并；相同 id 的照片跳过' },
  { id: 'copy', label: '作为副本', hint: '全部生成新 id，与现有照片并存' },
  { id: 'replace', label: '替换全部', hint: '先清空本机相册，再写入备份内容' },
];

export function BackupModal({
  open,
  photoCount,
  busy,
  onClose,
  onExport,
  onImportFile,
}: BackupModalProps) {
  const [tab, setTab] = useState<BackupTab>('export');
  const [excludeDemo, setExcludeDemo] = useState(false);
  const [importMode, setImportMode] = useState<ImportBackupMode>('merge');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const startImport = () => {
    if (busy) return;
    inputRef.current?.click();
  };

  return (
    <div
      className="animate-fade-in fixed inset-0 z-[1100] flex items-end justify-center bg-black/55 p-0 backdrop-blur-md sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="animate-scale-in apple-glass flex max-h-[min(88vh,640px)] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] text-[#1c1c1e] sm:rounded-[28px]">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-black/[0.06] px-5 py-4">
          <div>
            <h2 id="backup-modal-title" className="text-[17px] font-semibold tracking-tight">
              备份与恢复
            </h2>
            <p className="mt-0.5 text-[12px] text-[#3c3c43]/65">
              本机相册 {photoCount} 张 · ZIP 仅存于你的设备
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-full p-2 text-[#3c3c43]/70 transition hover:bg-black/[0.06] disabled:opacity-40"
            aria-label="关闭"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="shrink-0 px-5 pt-3">
          <div className="flex rounded-xl bg-black/[0.05] p-0.5">
            {(
              [
                { id: 'export' as const, label: '导出备份' },
                { id: 'import' as const, label: '从 ZIP 恢复' },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={busy}
                  onClick={() => setTab(item.id)}
                  className={`flex-1 rounded-[10px] py-2 text-[13px] font-medium transition disabled:opacity-50 ${
                    active ? 'bg-white text-[#1c1c1e] shadow-sm' : 'text-[#3c3c43]/75'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {tab === 'export' ? (
            <div className="space-y-4">
              <p className="text-[13px] leading-relaxed text-[#3c3c43]/80">
                将照片元数据与大图打包为{' '}
                <span className="font-medium text-[#1c1c1e]">photo-map-backup-日期.zip</span>
                ，可用于换设备或清浏览器数据前自行留存。
              </p>
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-black/[0.04] px-3.5 py-3">
                <input
                  type="checkbox"
                  checked={excludeDemo}
                  disabled={busy}
                  onChange={(e) => setExcludeDemo(e.target.checked)}
                  className="mt-0.5 rounded border-black/20"
                />
                <span className="text-[13px]">
                  <span className="font-medium">跳过演示照片</span>
                  <span className="mt-0.5 block text-[11px] text-[#3c3c43]/65">
                    仅导出你上传或拍摄的真实足迹
                  </span>
                </span>
              </label>
              <div className="flex gap-2 rounded-2xl bg-amber-500/10 px-3.5 py-3 text-[11px] leading-relaxed text-amber-900/90">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>备份含 GPS 与原图，请勿发送到不可信渠道。</span>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-[13px] text-[#3c3c43]/80">选择本应用导出的 ZIP 文件。</p>
              <div className="space-y-2">
                {IMPORT_MODES.map((opt) => {
                  const active = importMode === opt.id;
                  const isDanger = opt.id === 'replace';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={busy}
                      onClick={() => setImportMode(opt.id)}
                      className={`w-full rounded-2xl border px-3.5 py-3 text-left transition disabled:opacity-45 ${
                        active
                          ? isDanger
                            ? 'border-rose-400/60 bg-rose-500/10'
                            : 'border-[#007aff]/40 bg-[#007aff]/10'
                          : 'border-transparent bg-black/[0.04] hover:bg-black/[0.06]'
                      }`}
                    >
                      <div
                        className={`text-[13px] font-medium ${
                          isDanger && active ? 'text-rose-700' : 'text-[#1c1c1e]'
                        }`}
                      >
                        {opt.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#3c3c43]/65">{opt.hint}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-black/[0.06] px-5 py-4">
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                if (
                  importMode === 'replace' &&
                  !window.confirm('将清空本机全部照片后再导入备份，确定继续？')
                ) {
                  e.target.value = '';
                  return;
                }
                onImportFile(file, importMode);
              }
              e.target.value = '';
            }}
          />
          {tab === 'export' ? (
            <button
              type="button"
              disabled={busy || photoCount === 0}
              onClick={() => onExport(excludeDemo)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#007aff] px-4 py-3.5 text-[15px] font-semibold text-white shadow-sm transition hover:bg-[#0066d6] disabled:opacity-45"
            >
              {busy ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Download className="h-5 w-5" />
              )}
              <span>{busy ? '正在打包…' : '下载 ZIP 备份'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={startImport}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#007aff] px-4 py-3.5 text-[15px] font-semibold text-white shadow-sm transition hover:bg-[#0066d6] disabled:opacity-45"
            >
              {busy ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Upload className="h-5 w-5" />
              )}
              <span>{busy ? '正在恢复…' : '选择 ZIP 文件'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}