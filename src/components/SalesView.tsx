import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  ChevronDown,
  ChevronRight,
  Minus,
  Plus,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AppConfig,
  ProductInventorySummary,
  SalePaymentMethod,
  SaleRecord,
  SaleStatus,
} from '../types/erp';
import { formatDateHuman, formatQuantity, formatSoles, normalizeKey, round2 } from '../utils/format';
import { ConfirmModal } from './ConfirmModal';

interface CartLine {
  producto: string;
  codigoBarras: string;
  unidad: string;
  stockMax: number;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

interface SalesViewProps {
  inventario: ProductInventorySummary[];
  sales: SaleRecord[];
  config: AppConfig;
  activeDate: string;
  canEdit: boolean;
  onCreateSale: (payload: {
    fecha: string;
    metodoPago: SalePaymentMethod;
    items: Array<{ producto: string; cantidad: number; precioUnitario: number }>;
    notas: string;
  }) => Promise<void>;
  onUpdateSaleStatus: (
    idVenta: string,
    newStatus: 'Devuelta' | 'Anulada',
    motivo: string
  ) => Promise<void>;
}

const PAYMENT_METHODS: SalePaymentMethod[] = ['Efectivo', 'Yape', 'Plin', 'Tarjeta'];

export const SalesView: React.FC<SalesViewProps> = ({
  inventario,
  sales,
  config,
  activeDate,
  canEdit,
  onCreateSale,
  onUpdateSaleStatus,
}) => {
  const activeProducts = useMemo(
    () => inventario.filter((p) => p.estado === 'Activo'),
    [inventario]
  );

  // Barcode scanner & quick add state
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [selectedProdName, setSelectedProdName] = useState('');

  // Cart & checkout state
  const [cart, setCart] = useState<CartLine[]>([]);
  const [metodoPago, setMetodoPago] = useState<SalePaymentMethod>('Efectivo');
  const [notas, setNotas] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Sales history filters & expanded detail
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todas' | SaleStatus>('Todas');
  const [expandedSaleId, setExpandedSaleId] = useState<string | null>(null);

  // Confirm modal state
  const [pendingAction, setPendingAction] = useState<{
    idVenta: string;
    action: 'Devuelta' | 'Anulada';
  } | null>(null);

  useEffect(() => {
    if (canEdit) {
      barcodeInputRef.current?.focus();
    }
  }, [canEdit]);

  const addProductToCart = (product: ProductInventorySummary, qtyToAdd = 1) => {
    setFormError(null);
    setScanFeedback(null);

    if (product.estado !== 'Activo') {
      setFormError(`"${product.nombre}" está marcado como Inactivo y no se puede vender.`);
      return;
    }
    if (product.stockActual <= 0) {
      setFormError(`"${product.nombre}" está agotado (Stock: 0).`);
      return;
    }

    const key = normalizeKey(product.nombre);
    const existingIdx = cart.findIndex((line) => normalizeKey(line.producto) === key);

    if (existingIdx >= 0) {
      const currentLine = cart[existingIdx];
      const nextQty = round2(currentLine.cantidad + qtyToAdd);
      if (nextQty > product.stockActual) {
        setFormError(
          `Stock insuficiente para "${product.nombre}". Máximo disponible: ${formatQuantity(
            product.stockActual
          )} ${product.unidad}.`
        );
        return;
      }
      const updated = [...cart];
      updated[existingIdx] = {
        ...currentLine,
        stockMax: product.stockActual,
        cantidad: nextQty,
        subtotal: round2(nextQty * currentLine.precioUnitario),
      };
      setCart(updated);
      setScanFeedback(`+1 ${product.nombre} (Total en canasta: ${formatQuantity(nextQty)})`);
    } else {
      if (qtyToAdd > product.stockActual) {
        setFormError(
          `Stock insuficiente para "${product.nombre}". Máximo disponible: ${formatQuantity(
            product.stockActual
          )} ${product.unidad}.`
        );
        return;
      }
      setCart((prev) => [
        ...prev,
        {
          producto: product.nombre,
          codigoBarras: product.codigoBarras || '',
          unidad: product.unidad,
          stockMax: product.stockActual,
          cantidad: round2(qtyToAdd),
          precioUnitario: round2(product.precioVenta),
          subtotal: round2(qtyToAdd * product.precioVenta),
        },
      ]);
      setScanFeedback(`Agregado: ${product.nombre} (${formatSoles(product.precioVenta)})`);
    }
  };

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = barcodeInput.trim();
    if (!code) return;

    const found = inventario.find(
      (p) => p.codigoBarras && p.codigoBarras.trim().toLowerCase() === code.toLowerCase()
    );

    if (!found) {
      setFormError(`No se encontró ningún producto registrado con el código "${code}".`);
      setScanFeedback(null);
      setBarcodeInput('');
      return;
    }

    addProductToCart(found, 1);
    setBarcodeInput('');
    barcodeInputRef.current?.focus();
  };

  const handleManualAdd = () => {
    if (!selectedProdName) {
      setFormError('Selecciona un producto o escanea un código de barras.');
      return;
    }
    const found = activeProducts.find((p) => p.nombre === selectedProdName);
    if (!found) return;
    addProductToCart(found, 1);
    setSelectedProdName('');
    barcodeInputRef.current?.focus();
  };

  const handleUpdateCartQuantity = (index: number, rawVal: number) => {
    setFormError(null);
    const line = cart[index];
    if (!line) return;
    const prod = inventario.find((p) => normalizeKey(p.nombre) === normalizeKey(line.producto));
    const maxStock = prod ? prod.stockActual : line.stockMax;

    if (!Number.isFinite(rawVal) || rawVal <= 0) {
      return;
    }
    if (rawVal > maxStock) {
      setFormError(
        `Stock máximo disponible para "${line.producto}": ${formatQuantity(maxStock)} ${line.unidad}.`
      );
      return;
    }
    const qty = round2(rawVal);
    setCart((prev) =>
      prev.map((item, i) =>
        i === index
          ? {
              ...item,
              stockMax: maxStock,
              cantidad: qty,
              subtotal: round2(qty * item.precioUnitario),
            }
          : item
      )
    );
  };

  const handleUpdateCartPrice = (index: number, rawPrice: number) => {
    setFormError(null);
    if (!Number.isFinite(rawPrice) || rawPrice < 0) return;
    const price = round2(rawPrice);
    setCart((prev) =>
      prev.map((item, i) =>
        i === index
          ? {
              ...item,
              precioUnitario: price,
              subtotal: round2(item.cantidad * price),
            }
          : item
      )
    );
  };

  const handleRemoveCartLine = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index));
  };

  const cartSubtotal = useMemo(
    () => round2(cart.reduce((acc, line) => acc + line.subtotal, 0)),
    [cart]
  );

  const appliesCardSurcharge =
    metodoPago === 'Tarjeta' &&
    cartSubtotal > 0 &&
    cartSubtotal < config.umbralRecargoTarjeta &&
    config.recargoTarjetaPct > 0;

  const comisionBanco = appliesCardSurcharge
    ? round2(cartSubtotal * (config.recargoTarjetaPct / 100))
    : 0;
  const cartTotalCliente = round2(cartSubtotal + comisionBanco);

  const handleSubmitSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (cart.length === 0) {
      setFormError('Escanea o agrega al menos un producto a la canasta antes de confirmar.');
      return;
    }
    if (cart.some((c) => c.cantidad <= 0 || c.precioUnitario <= 0)) {
      setFormError('Todos los ítems en la canasta deben tener cantidad y precio mayores a 0.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateSale({
        fecha: activeDate,
        metodoPago,
        items: cart.map((c) => ({
          producto: c.producto,
          cantidad: c.cantidad,
          precioUnitario: c.precioUnitario,
        })),
        notas: notas.trim(),
      });
      setCart([]);
      setNotas('');
      setScanFeedback(null);
      setMetodoPago('Efectivo');
      barcodeInputRef.current?.focus();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo registrar la venta.');
    } finally {
      setSubmitting(false);
    }
  };

  const visibleSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...sales]
      .filter((s) => (statusFilter === 'Todas' ? true : s.estado === statusFilter))
      .filter((s) => {
        if (!q) return true;
        return (
          s.idVenta.toLowerCase().includes(q) ||
          s.metodoPago.toLowerCase().includes(q) ||
          s.notas.toLowerCase().includes(q) ||
          s.items.some((i) => i.producto.toLowerCase().includes(q))
        );
      })
      .sort((a, b) =>
        `${b.fecha} ${b.hora} ${b.idVenta}`.localeCompare(`${a.fecha} ${a.hora} ${a.idVenta}`)
      );
  }, [sales, searchQuery, statusFilter]);

  return (
    <div className="space-y-6">
      {/* POS Multi-Item Sale Registration */}
      {canEdit && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Punto de venta rápido (escáner o selección manual)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Escanea repetidamente para sumar +1 o edita cantidad y precio directo en la
                canasta · Fecha: {formatDateHuman(activeDate)}
              </p>
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              Comisión banco Tarjeta &lt; {formatSoles(config.umbralRecargoTarjeta)}: +
              {config.recargoTarjetaPct}%
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="mt-4 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5"
            >
              {formError}
            </div>
          )}

          {scanFeedback && !formError && (
            <div className="mt-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-lg px-3.5 py-2">
              {scanFeedback}
            </div>
          )}

          {/* Barcode Scanner + Manual Selector Bar */}
          <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-5">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Escanear código de barras (Enter agrega +1 a la canasta)
              </label>
              <div className="relative">
                <Barcode className="w-4 h-4 text-[#0F766E] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={barcodeInputRef}
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  onKeyDown={handleBarcodeKeyDown}
                  placeholder="Escanea aquí con tu lector USB..."
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-[#0F766E]/40 rounded-lg bg-[#0F766E]/[0.03] text-slate-900 focus:bg-white focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
                />
              </div>
            </div>

            <div className="lg:col-span-5">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                O buscar producto manualmente
              </label>
              <select
                value={selectedProdName}
                onChange={(e) => setSelectedProdName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
              >
                <option value="">Selecciona un producto activo...</option>
                {activeProducts.map((p) => (
                  <option key={p.nombre} value={p.nombre} disabled={p.stockActual <= 0}>
                    {p.codigoBarras ? `[${p.codigoBarras}] ` : ''}
                    {p.nombre} — Stock: {formatQuantity(p.stockActual)} {p.unidad} (
                    {formatSoles(p.precioVenta)})
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <button
                type="button"
                onClick={handleManualAdd}
                className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Añadir</span>
              </button>
            </div>
          </div>

          {/* Inline Editable Cart Table */}
          {cart.length > 0 && (
            <div className="mt-5 border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-3">Producto en canasta</th>
                    <th className="py-2.5 px-3 text-center w-44">Cantidad (editable)</th>
                    <th className="py-2.5 px-3 text-right w-40">Precio Unit. S/ (editable)</th>
                    <th className="py-2.5 px-3 text-right w-32">Subtotal</th>
                    <th className="py-2.5 px-3 text-right w-14">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cart.map((line, idx) => (
                    <tr key={`${line.producto}-${idx}`} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3">
                        <p className="font-medium text-slate-900">{line.producto}</p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {line.codigoBarras ? `${line.codigoBarras} · ` : ''}
                          Stock máx: {formatQuantity(line.stockMax)} {line.unidad}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              line.cantidad > 1
                                ? handleUpdateCartQuantity(idx, line.cantidad - 1)
                                : handleRemoveCartLine(idx)
                            }
                            className="p-1.5 text-slate-600 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                            aria-label="Restar 1"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            max={line.stockMax}
                            value={line.cantidad}
                            onChange={(e) =>
                              handleUpdateCartQuantity(idx, Number(e.target.value))
                            }
                            aria-label={`Cantidad de ${line.producto}`}
                            className="w-16 px-2 py-1 text-center text-sm font-mono tabular-nums border border-slate-300 rounded bg-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateCartQuantity(idx, line.cantidad + 1)
                            }
                            className="p-1.5 text-slate-600 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                            aria-label="Sumar 1"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={line.precioUnitario}
                          onChange={(e) =>
                            handleUpdateCartPrice(idx, Number(e.target.value))
                          }
                          aria-label={`Precio de venta de ${line.producto}`}
                          className="w-28 px-2.5 py-1 text-right text-sm font-mono tabular-nums border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatSoles(line.subtotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveCartLine(idx)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                          aria-label={`Quitar ${line.producto}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Checkout Footer */}
          <form
            onSubmit={handleSubmitSale}
            className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end"
          >
            <div className="lg:col-span-5">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Método de pago
              </label>
              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
                {PAYMENT_METHODS.map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setMetodoPago(method)}
                    className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      metodoPago === method
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Notas (opcional)
              </label>
              <input
                type="text"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej. Nro operación Yape..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>

            <div className="lg:col-span-4 flex flex-col items-stretch lg:items-end gap-2">
              <div className="text-right text-xs text-slate-600 space-y-0.5">
                <p className="font-mono tabular-nums text-sm">
                  Venta neta negocio:{' '}
                  <span className="font-semibold text-slate-900">{formatSoles(cartSubtotal)}</span>
                </p>
                {appliesCardSurcharge && (
                  <p className="font-mono tabular-nums text-amber-800">
                    Comisión banco (+{config.recargoTarjetaPct}% · no es ganancia):{' '}
                    <span className="font-semibold">+{formatSoles(comisionBanco)}</span>
                  </p>
                )}
              </div>
              <button
                type="submit"
                disabled={submitting || cart.length === 0}
                className="w-full py-4 px-5 bg-[#0F766E] hover:bg-[#0D665F] disabled:opacity-50 text-white text-base font-bold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2.5 whitespace-nowrap cursor-pointer"
              >
                <ShoppingCart className="w-5 h-5 shrink-0" />
                <span>
                  {submitting
                    ? 'Guardando venta...'
                    : `Cobrar al cliente · ${formatSoles(cartTotalCliente)}`}
                </span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Sales History Table (Master-Detail) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Ventas registradas ({visibleSales.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Haz clic en cualquier venta para inspeccionar productos, costo FIFO, comisión
              bancaria y acciones.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar ID, producto o pago..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 w-52"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['Todas', 'Confirmada', 'Devuelta', 'Anulada'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {visibleSales.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No hay ventas registradas para este filtro o fecha.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {canEdit
                ? 'Escanea un producto arriba para registrar la primera venta del día.'
                : 'Selecciona otra fecha o el Consolidado de 30 días.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4 w-8"></th>
                  <th className="py-2.5 px-3">ID Venta</th>
                  <th className="py-2.5 px-3">Fecha y hora</th>
                  <th className="py-2.5 px-3">Pago</th>
                  <th className="py-2.5 px-3 text-right">Ítems</th>
                  <th className="py-2.5 px-3 text-right">Venta neta</th>
                  <th className="py-2.5 px-3 text-right">Comisión banco</th>
                  <th className="py-2.5 px-3 text-right">Cobrado cliente</th>
                  <th className="py-2.5 px-3 text-right">Utilidad FIFO</th>
                  <th className="py-2.5 px-4 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleSales.map((sale) => {
                  const isExpanded = expandedSaleId === sale.idVenta;
                  const isVoid = sale.estado !== 'Confirmada';
                  const totalUnits = sale.items.reduce((acc, i) => acc + i.cantidad, 0);

                  return (
                    <React.Fragment key={sale.idVenta}>
                      <tr
                        onClick={() => setExpandedSaleId(isExpanded ? null : sale.idVenta)}
                        className={`cursor-pointer transition-colors ${
                          isExpanded ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                        } ${isVoid ? 'opacity-65' : ''}`}
                      >
                        <td className="py-3 px-4 text-slate-400">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-slate-700" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                          <span className={isVoid ? 'line-through' : ''}>{sale.idVenta}</span>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {sale.fecha} · {sale.hora}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                          {sale.metodoPago}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                          {sale.items.length} ({formatQuantity(totalUnits)} uds)
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                          <span className={isVoid ? 'line-through text-slate-500' : ''}>
                            {formatSoles(sale.subtotal)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-amber-800">
                          {sale.recargoTarjeta > 0 ? formatSoles(sale.recargoTarjeta) : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                          <span className={isVoid ? 'line-through text-slate-500' : ''}>
                            {formatSoles(sale.total)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#15803D]">
                          {isVoid ? '—' : formatSoles(sale.utilidadBruta)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              sale.estado === 'Confirmada'
                                ? 'text-[#15803D]'
                                : sale.estado === 'Devuelta'
                                ? 'text-[#B45309]'
                                : 'text-[#B91C1C]'
                            }`}
                          >
                            {sale.estado}
                          </span>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={10} className="px-6 py-4 border-t border-slate-200/70">
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-xs text-slate-600">
                                  <span className="font-semibold text-slate-900">
                                    Detalle de venta {sale.idVenta}
                                  </span>
                                  {sale.recargoTarjeta > 0 && (
                                    <>
                                      <span className="mx-1.5" aria-hidden="true">·</span>
                                      <span className="text-amber-800">
                                        Comisión banco: {formatSoles(sale.recargoTarjeta)} (no
                                        suma a caja ni utilidad)
                                      </span>
                                    </>
                                  )}
                                  {sale.notas && (
                                    <>
                                      <span className="mx-1.5" aria-hidden="true">·</span>
                                      <span>Notas: {sale.notas}</span>
                                    </>
                                  )}
                                </div>

                                {canEdit && sale.estado === 'Confirmada' && (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPendingAction({
                                          idVenta: sale.idVenta,
                                          action: 'Devuelta',
                                        });
                                      }}
                                      className="px-3 py-1.5 text-xs font-medium text-amber-800 bg-white border border-amber-300 hover:bg-amber-50 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      <span>Registrar devolución</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPendingAction({
                                          idVenta: sale.idVenta,
                                          action: 'Anulada',
                                        });
                                      }}
                                      className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>Anular venta</span>
                                    </button>
                                  </div>
                                )}
                              </div>

                              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                                      <th className="py-2 px-3">Producto vendido</th>
                                      <th className="py-2 px-3 text-right">Cantidad</th>
                                      <th className="py-2 px-3 text-right">Precio Unit.</th>
                                      <th className="py-2 px-3 text-right">Subtotal</th>
                                      <th className="py-2 px-3 text-right">Costo FIFO Unit.</th>
                                      <th className="py-2 px-3 text-right">Costo FIFO Total</th>
                                      <th className="py-2 px-3 text-right">Margen ítem</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {sale.items.map((item, idx) => {
                                      const itemMargin = round2(
                                        item.subtotal - item.costoTotalFifo
                                      );
                                      return (
                                        <tr key={`${item.producto}-${idx}`}>
                                          <td className="py-2 px-3 font-medium text-slate-900">
                                            {item.producto}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                                            {formatQuantity(item.cantidad)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                                            {formatSoles(item.precioUnitario)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                                            {formatSoles(item.subtotal)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                                            {formatSoles(item.costoUnitarioFifo)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                                            {formatSoles(item.costoTotalFifo)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#15803D]">
                                            {formatSoles(itemMargin)}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        open={pendingAction !== null}
        title={
          pendingAction?.action === 'Devuelta'
            ? `Registrar devolución de ${pendingAction.idVenta}`
            : `Anular venta ${pendingAction?.idVenta ?? ''}`
        }
        description="El registro se conservará en los archivos CSV marcado para trazabilidad. El stock de todos los productos se reintegrará automáticamente a sus lotes FIFO y se recalculará el saldo de caja."
        confirmLabel={
          pendingAction?.action === 'Devuelta' ? 'Confirmar devolución' : 'Confirmar anulación'
        }
        tone="danger"
        askReason
        onCancel={() => setPendingAction(null)}
        onConfirm={async (reason) => {
          if (!pendingAction) return;
          const { idVenta, action } = pendingAction;
          setPendingAction(null);
          await onUpdateSaleStatus(idVenta, action, reason);
        }}
      />
    </div>
  );
};
