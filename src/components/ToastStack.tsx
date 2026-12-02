import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { ToastNotice } from '../types/erp';

interface ToastStackProps {
  toasts: ToastNotice[];
  onDismiss: (id: string) => void;
}

export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto bg-white border rounded-xl px-4 py-3 shadow-lg flex items-start gap-3 ${
            t.tone === 'error'
              ? 'border-red-200'
              : t.tone === 'success'
              ? 'border-emerald-200'
              : 'border-slate-200'
          }`}
        >
          {t.tone === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
          )}
          {t.tone === 'error' && (
            <AlertCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
          )}
          {t.tone === 'info' && (
            <Info className="w-4 h-4 text-[#0F766E] mt-0.5 shrink-0" />
          )}

          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-slate-900">{t.title}</p>
            {t.detail && <p className="text-xs text-slate-600 mt-0.5 leading-snug">{t.detail}</p>}
          </div>

          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
            aria-label="Descartar notificación"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
