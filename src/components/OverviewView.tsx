import React, { useState } from 'react';
import { ArrowRight, Check, Pencil, Wallet } from 'lucide-react';
import {
  ActiveSection,
  CashMovement,
  ComputedErpState,
  ErpDataset,
  PurchaseRecord,
  SalePaymentMethod,
  SaleRecord,
} from '../types/erp';
import { computeCashForDate } from '../utils/erpEngine';
import { formatDateHuman, formatQuantity, formatSoles, round2 } from '../utils/format';
import { ManagerAnalyticsSection } from './ManagerAnalyticsSection';

interface OverviewViewProps {
  dataset: ErpDataset;
  computed: ComputedErpState;
  scopeDate: string; // 'CONSOLIDADO' or 'YYYY-MM-DD'
  isDailyPortal: boolean;
  canEdit: boolean;
  filteredSales: SaleRecord[];
  filteredPurchases: PurchaseRecord[];
  filteredMovements: CashMovement[];
  onSaveOpeningCash: (fecha: string, monto: number) => Promise<void>;
  onNavigate: (section: ActiveSection) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  dataset,
  computed,
  scopeDate,
  isDailyPortal,
  canEdit,
  filteredSales,
  filteredPurchases,
  filteredMovements,
  onSaveOpeningCash,
  onNavigate,
}) => {
  const isSpecificDate = scopeDate !== 'CONSOLIDADO';
  const currentOpening = isSpecificDate
    ? dataset.config.aperturasPorFecha[scopeDate]
    : undefined;

  const [editingOpening, setEditingOpening] = useState(
    isSpecificDate && currentOpening === undefined && canEdit
  );
  const [openingInput, setOpeningInput] = useState(
    currentOpening !== undefined ? String(currentOpening) : ''
  );
  const [openingError, setOpeningError] = useState<string | null>(null);

  const dayCash = isSpecificDate ? computeCashForDate(dataset, scopeDate) : null;

  // Cash incomes / expenses in scope
  const activeMovs = filteredMovements.filter((m) => !m.anulado);
  const ingresosPeriodo = round2(
    activeMovs
      .filter((m) => m.tipo === 'Venta' || m.tipo === 'Ingreso')
      .reduce((acc, m) => acc + m.total, 0)
  );
  const egresosPeriodo = round2(
    activeMovs
      .filter((m) => m.tipo === 'Compra' || m.tipo === 'Egreso')
      .reduce((acc, m) => acc + m.total, 0)
  );

  // Sales metrics (separando venta neta del negocio de la comisión bancaria del 8%)
  const confirmedSales = filteredSales.filter((s) => s.estado === 'Confirmada');
  const returnedSales = filteredSales.filter(
    (s) => s.estado === 'Devuelta' || s.estado === 'Anulada'
  );
  const ventasNetasNegocio = round2(confirmedSales.reduce((acc, s) => acc + s.subtotal, 0));
  const comisionBancoTotal = round2(confirmedSales.reduce((acc, s) => acc + s.recargoTarjeta, 0));
  const ventasConComisionCount = confirmedSales.filter((s) => s.recargoTarjeta > 0).length;
  const totalCobradoClientes = round2(confirmedSales.reduce((acc, s) => acc + s.total, 0));
  const utilidadTotal = round2(confirmedSales.reduce((acc, s) => acc + s.utilidadBruta, 0));
  const devolucionesTotal = round2(returnedSales.reduce((acc, s) => acc + s.subtotal, 0));

  // Purchases metrics
  const confirmedPurchases = filteredPurchases.filter((p) => p.estado === 'Confirmada');
  const comprasTotal = round2(confirmedPurchases.reduce((acc, p) => acc + p.total, 0));
  const comprasContado = round2(
    confirmedPurchases
      .filter((p) => p.tipoCompra === 'Contado')
      .reduce((acc, p) => acc + p.total, 0)
  );
  const comprasCredito = round2(
    confirmedPurchases
      .filter((p) => p.tipoCompra === 'Crédito')
      .reduce((acc, p) => acc + p.total, 0)
  );

  // Payment breakdown (neto negocio + comisión bancaria aparte)
  const methods: SalePaymentMethod[] = ['Efectivo', 'Yape', 'Plin', 'Tarjeta'];
  const paymentSummary = methods.map((method) => {
    const matching = confirmedSales.filter((s) => s.metodoPago === method);
    return {
      method,
      count: matching.length,
      neto: round2(matching.reduce((acc, s) => acc + s.subtotal, 0)),
      surcharge: round2(matching.reduce((acc, s) => acc + s.recargoTarjeta, 0)),
      totalCliente: round2(matching.reduce((acc, s) => acc + s.total, 0)),
    };
  });

  // Low stock alerts
  const alertProducts = computed.inventario
    .filter((p) => p.estado === 'Activo' && (p.alertaStock === 'Agotado' || p.alertaStock === 'Bajo'))
    .sort((a, b) => a.stockActual - b.stockActual);

  const handleOpeningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOpeningError(null);
    if (!isSpecificDate) return;
    const val = Number(openingInput);
    if (!Number.isFinite(val) || val < 0) {
      setOpeningError('Ingresa un monto de apertura válido mayor o igual a S/ 0.00.');
      return;
    }
    await onSaveOpeningCash(scopeDate, round2(val));
    setEditingOpening(false);
  };

  const displayCashBalance = isSpecificDate && dayCash ? dayCash.saldoDia : computed.saldoCajaGlobal;
  const scopeLabel = isSpecificDate ? formatDateHuman(scopeDate) : 'Consolidado 30 días';

  return (
    <div className="space-y-6">
      {/* Daily Opening Cash Bar */}
      {isSpecificDate && (
        <section className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0 mt-0.5">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Apertura de caja · {formatDateHuman(scopeDate)}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {currentOpening !== undefined
                  ? `Efectivo inicial declarado para la jornada: ${formatSoles(currentOpening)}`
                  : 'Define con cuánto dinero en efectivo comienzas la caja del día.'}
              </p>
            </div>
          </div>

          {canEdit && (editingOpening || currentOpening === undefined) ? (
            <form
              onSubmit={handleOpeningSubmit}
              className="flex flex-wrap items-center gap-2.5 shrink-0"
            >
              <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden focus-within:border-[#0F766E] focus-within:ring-1 focus-within:ring-[#0F766E]">
                <span className="px-2.5 text-xs font-mono text-slate-500 bg-slate-50 border-r border-slate-200 py-2">
                  S/
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={openingInput}
                  onChange={(e) => {
                    setOpeningInput(e.target.value);
                    setOpeningError(null);
                  }}
                  placeholder="0.00"
                  aria-label="Monto inicial de caja en Soles"
                  className="w-32 px-2.5 py-1.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 bg-[#0F766E] hover:bg-[#0D665F] text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Guardar apertura</span>
              </button>
              {currentOpening !== undefined && (
                <button
                  type="button"
                  onClick={() => setEditingOpening(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
              )}
              {openingError && <p className="w-full text-xs text-red-600">{openingError}</p>}
            </form>
          ) : (
            <div className="flex items-center gap-4 shrink-0">
              <span className="text-base font-mono font-semibold tabular-nums text-slate-900">
                {formatSoles(currentOpening ?? 0)}
              </span>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setOpeningInput(String(currentOpening ?? 0));
                    setEditingOpening(true);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Ajustar apertura</span>
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Primary KPI Grid (Row 1: Cash & Inventory Core) */}
      <section aria-label="Indicadores principales de caja e inventario">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">
              {isSpecificDate ? 'Saldo en Caja del Día' : 'Saldo Total en Caja'}
            </p>
            <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {formatSoles(displayCashBalance)}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <span>{scopeLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Global {formatSoles(computed.saldoCajaGlobal)}
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">
              {isSpecificDate ? 'Ingresos del Día' : 'Ingresos del Periodo'}
            </p>
            <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#15803D]">
              {formatSoles(ingresosPeriodo)}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <span>Ventas + ingresos directos</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">
              {isSpecificDate ? 'Egresos del Día' : 'Egresos del Periodo'}
            </p>
            <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#B91C1C]">
              {formatSoles(egresosPeriodo)}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <span>Compras contado + gastos</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Saldo del Inventario Total (FIFO)</p>
            <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {formatSoles(computed.valorTotalInventarioCosto)}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <span className="font-mono tabular-nums">
                {formatQuantity(computed.stockTotalUnidades)} uds
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                A venta {formatSoles(computed.valorTotalInventarioVenta)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Secondary KPI Grid (Row 2: Commercial Operations Summary) */}
      <section aria-label="Resumen operativo comercial">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('productos')}
            className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">Productos Registrados</p>
            <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {computed.inventario.length}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <span>{computed.productosActivos} activos</span>
              <span aria-hidden="true">·</span>
              <span>{computed.productosInactivos} inactivos</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('ventas')}
            className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">Ventas Confirmadas</p>
            <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {confirmedSales.length}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <span className="font-mono tabular-nums text-[#15803D] font-medium">
                Neto {formatSoles(ventasNetasNegocio)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Margen {formatSoles(utilidadTotal)}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('ventas')}
            className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">Devoluciones / Anuladas</p>
            <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {returnedSales.length}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <span className="font-mono tabular-nums text-[#B91C1C]">
                {formatSoles(devolucionesTotal)}
              </span>
              <span aria-hidden="true">·</span>
              <span>Stock reintegrado</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('compras')}
            className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">Compras de Productos</p>
            <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {confirmedPurchases.length}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <span className="font-mono tabular-nums">{formatSoles(comprasTotal)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Créd. {formatSoles(comprasCredito)}
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* Two-Column Breakdown: Payment Methods & Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Payment Method Breakdown */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Cobros por método de pago
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ventas confirmadas · {scopeLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('ventas')}
                className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Ver ventas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="mt-3 divide-y divide-slate-100">
              {paymentSummary.map((row) => (
                <div
                  key={row.method}
                  className="py-2.5 flex items-center justify-between text-sm"
                >
                  <div>
                    <span className="font-medium text-slate-800">{row.method}</span>
                    <span className="ml-2 text-xs text-slate-500">
                      {row.count} {row.count === 1 ? 'venta' : 'ventas'}
                      {row.surcharge > 0
                        ? ` · Banco ${formatSoles(row.surcharge)}`
                        : ''}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {formatSoles(row.neto)}
                  </span>
                </div>
              ))}
            </div>

            {/* Dedicated Bank Commission Section (8% POS card fee, not business profit) */}
            <div className="mt-4 pt-4 border-t border-slate-200">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Comisión Bancaria por Tarjeta ({dataset.config.recargoTarjetaPct}% · No es
                    ganancia)
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {ventasConComisionCount}{' '}
                    {ventasConComisionCount === 1 ? 'operación' : 'operaciones'} con recargo ·
                    Cobrado total al cliente:{' '}
                    <span className="font-mono tabular-nums text-slate-700">
                      {formatSoles(totalCobradoClientes)}
                    </span>
                  </p>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-[#B45309] shrink-0">
                  {formatSoles(comisionBancoTotal)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              Compras al contado: <strong className="font-mono text-slate-700">{formatSoles(comprasContado)}</strong>
            </span>
            <span>
              {isDailyPortal ? 'Vista restringida al día en curso' : 'Vista histórica de 30 días'}
            </span>
          </div>
        </section>

        {/* Stock Replenishment Alerts */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Alertas de reposición de inventario
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {computed.productosAgotados} agotados · {computed.productosStockBajo} con stock bajo
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('inventario')}
                className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Ver inventario</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {alertProducts.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm font-medium text-slate-700">
                  Todos los productos activos están sobre el stock mínimo.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Cuando algún artículo llegue al mínimo configurado aparecerá aquí.
                </p>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {alertProducts.slice(0, 8).map((prod) => (
                  <div
                    key={prod.nombre}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{prod.nombre}</p>
                      <p className="text-xs text-slate-500">
                        {prod.categoria} · Mínimo {formatQuantity(prod.stockMinimo)} {prod.unidad}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          prod.alertaStock === 'Agotado' ? 'text-[#B91C1C]' : 'text-[#B45309]'
                        }`}
                      >
                        {formatQuantity(prod.stockActual)} {prod.unidad} · {prod.alertaStock}
                      </p>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        Últ. costo {formatSoles(prod.ultimoCostoCompra)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {canEdit && (
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end">
              <button
                type="button"
                onClick={() => onNavigate('compras')}
                className="px-3.5 py-1.5 text-xs font-medium text-[#0F766E] bg-[#0F766E]/10 hover:bg-[#0F766E]/15 rounded-lg transition-colors cursor-pointer"
              >
                Registrar compra de reposición
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Manager / History Portal Decision Suite: Daily Line Chart, Rankings & ABC Inventory */}
      {!isDailyPortal && (
        <ManagerAnalyticsSection
          sales={filteredSales}
          inventario={computed.inventario}
          canEdit={canEdit}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
};
