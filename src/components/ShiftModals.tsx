import React, { useEffect, useState } from 'react';
import { Clock, Play, Power, X } from 'lucide-react';
import { CashMovement, ErpDataset, SalePaymentMethod, SaleRecord } from '../types/erp';
import { computeCashForDate } from '../utils/erpEngine';
import { formatDateHuman, formatSoles, getDateDaysAgoIso, round2 } from '../utils/format';

interface OpenShiftModalProps {
  open: boolean;
  todayIso: string;
  aperturasPorFecha: Record<string, number>;
  onCancel: () => void;
  onConfirmOpen: (fechaTurno: string, montoApertura: number) => Promise<void>;
}

export const OpenShiftModal: React.FC<OpenShiftModalProps> = ({
  open,
  todayIso,
  aperturasPorFecha,
  onCancel,
  onConfirmOpen,
}) => {
  const yesterdayIso = getDateDaysAgoIso(1);
  const currentHour = new Date().getHours();
  const isEarlyMorning = currentHour >= 0 && currentHour < 6;

  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [montoInput, setMontoInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedDate(todayIso);
      const existing = aperturasPorFecha[todayIso];
      setMontoInput(existing !== undefined ? String(existing) : '0');
      setError(null);
    }
  }, [open, todayIso, aperturasPorFecha]);

  if (!open) return null;

  const handleChooseDate = (d: string) => {
    setSelectedDate(d);
    const existing = aperturasPorFecha[d];
    setMontoInput(existing !== undefined ? String(existing) : '0');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const num = Number(montoInput);
    if (!Number.isFinite(num) || num < 0) {
      setError('Ingresa un monto inicial válido (S/ 0.00 o mayor).');
      return;
    }
    setSaving(true);
    try {
      await onConfirmOpen(selectedDate, round2(num));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo abrir el turno.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-shift-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Play className="w-4 h-4 text-[#0F766E]" />
            <h3 id="open-shift-title" className="text-base font-semibold text-slate-900">
              Apertura de turno
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Al abrir el turno, todas tus ventas, compras y caja quedarán fijadas en esta jornada{' '}
            <strong>aunque pase la medianoche (00:00) o se apague tu laptop</strong>, hasta que
            hagas clic en <strong>Cerrar turno</strong>.
          </p>

          {isEarlyMorning ? (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                ¿A qué jornada corresponde este turno? (Madrugada detectada)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleChooseDate(todayIso)}
                  className={`p-2.5 text-left rounded-lg border text-xs transition-colors cursor-pointer ${
                    selectedDate === todayIso
                      ? 'border-[#0F766E] bg-[#0F766E]/5 text-slate-900 font-semibold'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                  }`}
                >
                  <p>Hoy</p>
                  <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                    {formatDateHuman(todayIso)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleChooseDate(yesterdayIso)}
                  className={`p-2.5 text-left rounded-lg border text-xs transition-colors cursor-pointer ${
                    selectedDate === yesterdayIso
                      ? 'border-[#0F766E] bg-[#0F766E]/5 text-slate-900 font-semibold'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                  }`}
                >
                  <p>Continuar ayer</p>
                  <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                    {formatDateHuman(yesterdayIso)}
                  </p>
                </button>
              </div>
            </div>
          ) : (
            <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
              <span className="text-slate-600">Fecha de jornada:</span>
              <span className="font-semibold text-slate-900">
                {formatDateHuman(selectedDate)}{' '}
                <span className="font-mono text-slate-500">({selectedDate})</span>
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Efectivo inicial de apertura en caja (S/)
            </label>
            <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden focus-within:border-[#0F766E] focus-within:ring-1 focus-within:ring-[#0F766E]">
              <span className="px-3 py-2 text-xs font-mono text-slate-500 bg-slate-50 border-r border-slate-200">
                S/
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={montoInput}
                onChange={(e) => setMontoInput(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:outline-none"
              />
            </div>
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D665F] disabled:opacity-50 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{saving ? 'Abriendo...' : 'Abrir turno ahora'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface CloseShiftModalProps {
  open: boolean;
  shiftDate: string;
  openedAt?: string;
  dataset: ErpDataset;
  shiftSales: SaleRecord[];
  shiftMovements: CashMovement[];
  onCancel: () => void;
  onConfirmClose: () => Promise<void>;
}

export const CloseShiftModal: React.FC<CloseShiftModalProps> = ({
  open,
  shiftDate,
  openedAt,
  dataset,
  shiftSales,
  shiftMovements,
  onCancel,
  onConfirmClose,
}) => {
  const [closing, setClosing] = useState(false);

  if (!open || !shiftDate) return null;

  const dayCash = computeCashForDate(dataset, shiftDate);
  const confirmedSales = shiftSales.filter((s) => s.estado === 'Confirmada');
  const ventasNetas = round2(confirmedSales.reduce((acc, s) => acc + s.subtotal, 0));
  const comisionBanco = round2(confirmedSales.reduce((acc, s) => acc + s.recargoTarjeta, 0));
  const utilidadTotal = round2(confirmedSales.reduce((acc, s) => acc + s.utilidadBruta, 0));

  const activeMovs = shiftMovements.filter((m) => !m.anulado);
  const ingresosDirectos = round2(
    activeMovs.filter((m) => m.tipo === 'Ingreso').reduce((acc, m) => acc + m.total, 0)
  );
  const egresosTotal = round2(
    activeMovs
      .filter((m) => m.tipo === 'Compra' || m.tipo === 'Egreso')
      .reduce((acc, m) => acc + m.total, 0)
  );

  const methods: SalePaymentMethod[] = ['Efectivo', 'Yape', 'Plin', 'Tarjeta'];
  const byMethod = methods.map((m) => ({
    method: m,
    total: round2(
      confirmedSales.filter((s) => s.metodoPago === m).reduce((acc, s) => acc + s.subtotal, 0)
    ),
  }));

  const handleConfirm = async () => {
    setClosing(true);
    try {
      await onConfirmClose();
    } finally {
      setClosing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-shift-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Power className="w-4 h-4 text-slate-900" />
            <h3 id="close-shift-title" className="text-base font-semibold text-slate-900">
              Cierre de turno · {formatDateHuman(shiftDate)}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {openedAt && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Clock className="w-3.5 h-3.5" />
              <span>
                Turno iniciado el <span className="font-mono text-slate-700">{openedAt}</span>
              </span>
            </div>
          )}

          {/* Cash & Sales Reconciliation Box */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Apertura inicial de caja</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {formatSoles(dayCash.apertura)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">
                Ventas netas del turno ({confirmedSales.length}{' '}
                {confirmedSales.length === 1 ? 'venta' : 'ventas'})
              </span>
              <span className="font-mono tabular-nums font-semibold text-[#15803D]">
                +{formatSoles(ventasNetas)}
              </span>
            </div>
            {ingresosDirectos > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Otros ingresos a caja</span>
                <span className="font-mono tabular-nums text-[#15803D]">
                  +{formatSoles(ingresosDirectos)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Compras contado y egresos</span>
              <span className="font-mono tabular-nums text-[#B91C1C]">
                -{formatSoles(egresosTotal)}
              </span>
            </div>

            <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-900">Saldo final de caja del turno</span>
              <span className="font-mono tabular-nums text-base font-bold text-slate-900">
                {formatSoles(dayCash.saldoDia)}
              </span>
            </div>
          </div>

          {/* Payment Method Summary + Bank Fee */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {byMethod.map((item) => (
              <div
                key={item.method}
                className="px-3 py-2 bg-white border border-slate-200 rounded-lg"
              >
                <p className="text-[11px] text-slate-500">{item.method}</p>
                <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatSoles(item.total)}
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
            <span>
              Utilidad bruta FIFO:{' '}
              <strong className="font-mono text-[#15803D]">{formatSoles(utilidadTotal)}</strong>
            </span>
            <span>
              Comisión banco (no es caja):{' '}
              <strong className="font-mono text-[#B45309]">{formatSoles(comisionBanco)}</strong>
            </span>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Al confirmar el cierre, todos los registros quedan guardados en los archivos CSV del{' '}
            <strong className="text-slate-700">{shiftDate}</strong> y la caja quedará lista para
            abrir el siguiente turno cuando lo decidas.
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Seguir vendiendo
            </button>
            <button
              type="button"
              disabled={closing}
              onClick={() => void handleConfirm()}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" />
              <span>{closing ? 'Cerrando turno...' : 'Confirmar cierre de turno'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
