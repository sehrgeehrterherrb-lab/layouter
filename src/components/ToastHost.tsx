import React from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { useToastStore } from '../store/useToastStore';

/**
 * Globale Toast-Benachrichtigungen (per Portal direkt im body, damit sie nie von Panels
 * oder Modals überdeckt werden). Zeigt u. a. Speicher-/Export-Bestätigungen und Ebenensperren.
 */
export const ToastHost: React.FC = () => {
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return createPortal(
    <div
      className="fixed bottom-4 right-4 z-[120] flex flex-col gap-2 max-w-sm pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const styles =
          t.tone === 'error'
            ? 'bg-rose-700 border-rose-900 text-white'
            : t.tone === 'info'
              ? 'bg-slate-800 border-slate-950 text-white'
              : 'bg-emerald-700 border-emerald-900 text-white';

        const Icon =
          t.tone === 'error' ? AlertTriangle : t.tone === 'info' ? Info : CheckCircle2;

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border shadow-xl text-xs leading-snug ${styles}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="font-semibold">{t.message}</div>
              {t.detail && <div className="text-[11px] opacity-90 truncate mt-0.5">{t.detail}</div>}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="p-0.5 rounded hover:bg-white/15 shrink-0"
              title="Schließen"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
};
