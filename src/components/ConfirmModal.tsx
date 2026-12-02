import React, { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary' | 'warning';
  askReason?: boolean;
  reasonPlaceholder?: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancelar',
  tone = 'danger',
  askReason = false,
  reasonPlaceholder = 'Motivo opcional (se registrará para trazabilidad)',
  onCancel,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(reason.trim());
    setReason('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-2 ${
            tone === 'warning'
              ? 'bg-amber-50 border-amber-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {tone === 'warning' && (
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            )}
            <h3
              id="confirm-modal-title"
              className={`text-base font-semibold truncate ${
                tone === 'warning' ? 'text-amber-950' : 'text-slate-900'
              }`}
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setReason('');
              onCancel();
            }}
            className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">{description}</p>

          {askReason && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Motivo / Observación
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={reasonPlaceholder}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setReason('');
                onCancel();
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              {cancelLabel}
            </button>
            <button
              type="submit"
              className={`px-4 py-2 text-xs font-medium text-white rounded-lg transition-colors cursor-pointer ${
                tone === 'danger'
                  ? 'bg-red-700 hover:bg-red-800'
                  : tone === 'warning'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-[#0F766E] hover:bg-[#0D665F]'
              }`}
            >
              {confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
