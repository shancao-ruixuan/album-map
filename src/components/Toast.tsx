import { CheckCircle2, AlertTriangle, Info, XCircle } from 'lucide-react';
import type { ToastMessage } from '../types/photo';

interface ToastProps {
  toasts: ToastMessage[];
}

export function ToastStack({ toasts }: ToastProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed left-1/2 top-20 z-[1300] flex -translate-x-1/2 flex-col items-center gap-2 px-4">
      {toasts.map((t) => {
        const Icon =
          t.tone === 'success'
            ? CheckCircle2
            : t.tone === 'warning'
            ? AlertTriangle
            : t.tone === 'error'
            ? XCircle
            : Info;
        const iconColor =
          t.tone === 'success'
            ? 'text-emerald-400'
            : t.tone === 'warning'
            ? 'text-amber-400'
            : t.tone === 'error'
            ? 'text-rose-400'
            : 'text-sky-400';

        return (
          <div
            key={t.id}
            className="animate-scale-in flex items-center gap-2 rounded-full bg-[#1c1c1e]/90 px-4 py-2 text-[13px] font-medium text-white shadow-xl backdrop-blur-xl"
          >
            <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />
            <span>{t.text}</span>
          </div>
        );
      })}
    </div>
  );
}
