import React, { useMemo, useState } from 'react';
import { Plus, Search, XCircle } from 'lucide-react';
import { CashMovement, CashMovementType } from '../types/erp';
import { formatDateHuman, formatQuantity, formatSoles, round2 } from '../utils/format';
import { ConfirmModal } from './ConfirmModal';

interface CashMovementsViewProps {
  movimientos: CashMovement[];
  activeDate: string;
  canEdit: boolean;
  onCreateDirectMovement: (payload: {
    fecha: string;
    tipo: 'Ingreso' | 'Egreso';
    productoConcepto: string;
    monto: number;
    notas: string;
  }) => Promise<void>;
  onAnnulMovement: (id: string, motivo: string) => Promise<void>;
}

export const CashMovementsView: React.FC<CashMovementsViewProps> = ({
  movimientos,
  activeDate,
  canEdit,
  onCreateDirectMovement,
  onAnnulMovement,
}) => {
  const [tipo, setTipo] = useState<'Ingreso' | 'Egreso'>('Ingreso');
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState('');
  const [notas, setNotas] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Filters
  const [typeFilter, setTypeFilter] = useState<'Todos' | CashMovementType>('Todos');
  const [showVoided, setShowVoided] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [annulTarget, setAnnulTarget] = useState<CashMovement | null>(null);

  const visibleMovements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...movimientos]
      .filter((m) => (typeFilter === 'Todos' ? true : m.tipo === typeFilter))
      .filter((m) => (showVoided ? true : !m.anulado))
      .filter((m) => {
        if (!q) return true;
        return (
          m.id.toLowerCase().includes(q) ||
          m.productoConcepto.toLowerCase().includes(q) ||
          m.notas.toLowerCase().includes(q) ||
          m.tipo.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => `${b.fecha} ${b.hora} ${b.id}`.localeCompare(`${a.fecha} ${a.hora} ${a.id}`));
  }, [movimientos, typeFilter, showVoided, searchQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanConcept = concepto.trim();
    const parsedAmount = Number(monto);

    if (cleanConcept.length < 2) {
      setFormError('Describe el concepto del ingreso o egreso.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Ingresa un monto mayor a S/ 0.00.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateDirectMovement({
        fecha: activeDate,
        tipo,
        productoConcepto: cleanConcept,
        monto: round2(parsedAmount),
        notas: notas.trim(),
      });
      setConcepto('');
      setMonto('');
      setNotas('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar el movimiento.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Direct Cash In/Out Registration */}
      {canEdit && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              Registrar movimiento directo de caja (Ingreso / Egreso)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Para aportes, pagos de servicios, alquiler o retiros que no modifican inventario · Se
              guarda en <span className="font-mono">movimientos_{activeDate}.csv</span> ({formatDateHuman(activeDate)}).
            </p>
          </div>

          {formError && (
            <div className="mt-4 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
              {formError}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Tipo</label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg h-[38px]">
                {(['Ingreso', 'Egreso'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTipo(t)}
                    className={`text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      tipo === t
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Concepto / Descripción
              </label>
              <input
                type="text"
                value={concepto}
                onChange={(e) => setConcepto(e.target.value)}
                placeholder={
                  tipo === 'Ingreso'
                    ? 'Ej. Aporte sencillo en caja, cobranza crédito...'
                    : 'Ej. Recibo de luz, pasajes, limpieza...'
                }
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Monto (S/)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                placeholder="0.00"
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Notas (opcional)
              </label>
              <input
                type="text"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Referencia..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2 px-3 bg-[#0F766E] hover:bg-[#0D665F] disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 h-[38px] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{submitting ? 'Guardando...' : 'Registrar'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Full 9-Column Movements Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Libro diario de movimientos ({visibleMovements.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Esquema exacto de <span className="font-mono">movimientos_YYYY-MM-DD.csv</span> · Los
              registros anulados conservan la marca <span className="font-mono">[ANULADO]</span> en
              Notas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar ID, concepto o notas..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-52"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['Todos', 'Venta', 'Compra', 'Ingreso', 'Egreso'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    typeFilter === t
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showVoided}
                onChange={(e) => setShowVoided(e.target.checked)}
                className="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
              <span>Ver anulados</span>
            </label>
          </div>
        </div>

        {visibleMovements.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No hay movimientos de caja registrados para esta selección.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Las ventas, compras al contado e ingresos/egresos directos aparecen aquí
              automáticamente.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4">ID</th>
                  <th className="py-2.5 px-3">Fecha / Hora</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3">Producto / Concepto</th>
                  <th className="py-2.5 px-3 text-right">Cant.</th>
                  <th className="py-2.5 px-3 text-right">P. Unit.</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3">Notas</th>
                  {canEdit && <th className="py-2.5 px-4 text-right">Acción</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleMovements.map((mov) => {
                  const isPositive = mov.tipo === 'Venta' || mov.tipo === 'Ingreso';
                  return (
                    <tr
                      key={mov.id}
                      className={`hover:bg-slate-50/70 ${mov.anulado ? 'opacity-60' : ''}`}
                    >
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                        <span className={mov.anulado ? 'line-through' : ''}>{mov.id}</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {mov.fecha} · {mov.hora}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            mov.anulado
                              ? 'text-[#B91C1C]'
                              : isPositive
                              ? 'text-[#15803D]'
                              : 'text-[#B91C1C]'
                          }
                        >
                          {mov.tipo}
                          {mov.anulado ? ' · Anulado' : ''}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs font-medium text-slate-900">
                        <span className={mov.anulado ? 'line-through text-slate-500' : ''}>
                          {mov.productoConcepto}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                        {formatQuantity(mov.cantidad)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                        {formatSoles(mov.precioUnitario)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          mov.anulado
                            ? 'line-through text-slate-500'
                            : isPositive
                            ? 'text-[#15803D]'
                            : 'text-[#B91C1C]'
                        }`}
                      >
                        {isPositive ? '+' : '-'}
                        {formatSoles(mov.total)}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 max-w-xs truncate">
                        {mov.notas || '—'}
                      </td>
                      {canEdit && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {!mov.anulado ? (
                            <button
                              type="button"
                              onClick={() => setAnnulTarget(mov)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Anular</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Anulado</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        open={annulTarget !== null}
        title={`Anular movimiento ${annulTarget?.id ?? ''}`}
        description="El registro permanecerá en el archivo CSV diario con la marca [ANULADO] en Notas y se recalcularán automáticamente el saldo en caja y el archivo estado_actual.csv."
        confirmLabel="Confirmar anulación"
        tone="danger"
        askReason
        onCancel={() => setAnnulTarget(null)}
        onConfirm={async (reason) => {
          if (!annulTarget) return;
          const id = annulTarget.id;
          setAnnulTarget(null);
          await onAnnulMovement(id, reason);
        }}
      />
    </div>
  );
};
