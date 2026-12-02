import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { ComputedErpState, ProductInventorySummary } from '../types/erp';
import { formatQuantity, formatSoles, round2 } from '../utils/format';

interface InventoryViewProps {
  computed: ComputedErpState;
}

export const InventoryView: React.FC<InventoryViewProps> = ({ computed }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'Todos' | 'ConStock' | 'Bajo' | 'Agotado'>(
    'Todos'
  );
  const [expandedProduct, setExpandedProduct] = useState<string | null>(null);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return computed.inventario
      .filter((p) => {
        if (stockFilter === 'ConStock') return p.stockActual > 0;
        if (stockFilter === 'Bajo') return p.alertaStock === 'Bajo';
        if (stockFilter === 'Agotado') return p.alertaStock === 'Agotado';
        return true;
      })
      .filter((p) => {
        if (!q) return true;
        return (
          p.nombre.toLowerCase().includes(q) ||
          (p.codigoBarras || '').toLowerCase().includes(q) ||
          p.categoria.toLowerCase().includes(q) ||
          p.unidad.toLowerCase().includes(q)
        );
      });
  }, [computed.inventario, searchQuery, stockFilter]);

  const potencialMargen = round2(
    computed.valorTotalInventarioVenta - computed.valorTotalInventarioCosto
  );

  return (
    <div className="space-y-6">
      {/* Valuation Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Stock Total Disponible</p>
          <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
            {formatQuantity(computed.stockTotalUnidades)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Unidades en {computed.inventario.length} productos
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Valor Inventario al Costo (FIFO)</p>
          <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
            {formatSoles(computed.valorTotalInventarioCosto)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Suma exacta por lotes activos</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Valor Total a Venta (Stock × Precio)</p>
          <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#0F766E]">
            {formatSoles(computed.valorTotalInventarioVenta)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Valorizado al precio de venta vigente</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Margen Bruto Potencial</p>
          <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#15803D]">
            {formatSoles(potencialMargen)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Diferencia entre valor venta y costo FIFO
          </p>
        </div>
      </section>

      {/* Main FIFO Inventory Valuation Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Inventario total y valuación por lotes FIFO ({visibleProducts.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Haz clic en un producto para desplegar el detalle exacto de sus lotes FIFO vigentes
              (cantidad restante × costo unitario).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar código, producto o categoría..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 w-56"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'Todos', label: 'Todos' },
                  { id: 'ConStock', label: 'Con stock' },
                  { id: 'Bajo', label: 'Stock bajo' },
                  { id: 'Agotado', label: 'Agotado' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStockFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    stockFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {visibleProducts.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No se encontraron productos con este criterio.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Registra una compra de mercadería para crear lotes FIFO y valorizar tu inventario.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4 w-8"></th>
                  <th className="py-2.5 px-3">Producto</th>
                  <th className="py-2.5 px-3 text-right">Stock</th>
                  <th className="py-2.5 px-3 text-right">Costo Unit. (FIFO)</th>
                  <th className="py-2.5 px-3 text-right">Precio Venta</th>
                  <th className="py-2.5 px-3 text-right">Valor al Costo</th>
                  <th className="py-2.5 px-3 text-right">Valor Total (Stock×Precio)</th>
                  <th className="py-2.5 px-4 text-right">Situación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleProducts.map((prod: ProductInventorySummary) => {
                  const isExpanded = expandedProduct === prod.nombre;
                  return (
                    <React.Fragment key={prod.nombre}>
                      <tr
                        onClick={() =>
                          setExpandedProduct(isExpanded ? null : prod.nombre)
                        }
                        className={`cursor-pointer transition-colors ${
                          isExpanded ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-3 px-4 text-slate-400">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-slate-700" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-medium text-slate-900">{prod.nombre}</p>
                          <p className="text-xs text-slate-500">
                            {prod.codigoBarras ? (
                              <span className="font-mono text-slate-600">{prod.codigoBarras} · </span>
                            ) : null}
                            {prod.categoria} · {prod.unidad} · {prod.lotesActivos.length}{' '}
                            {prod.lotesActivos.length === 1 ? 'lote activo' : 'lotes activos'}
                            {prod.estado === 'Inactivo' ? ' · Inactivo' : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {formatQuantity(prod.stockActual)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatSoles(prod.costoUnitarioPromedio)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F766E] font-medium">
                          {formatSoles(prod.precioVenta)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatSoles(prod.valorInventarioCosto)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatSoles(prod.valorInventarioVenta)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              prod.alertaStock === 'Agotado'
                                ? 'text-[#B91C1C]'
                                : prod.alertaStock === 'Bajo'
                                ? 'text-[#B45309]'
                                : 'text-[#15803D]'
                            }`}
                          >
                            {prod.alertaStock === 'Óptimo'
                              ? 'Óptimo'
                              : prod.alertaStock === 'Bajo'
                              ? `Bajo (mín ${formatQuantity(prod.stockMinimo)})`
                              : 'Agotado'}
                          </span>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={8} className="px-6 py-4 border-t border-slate-200/70">
                            <p className="text-xs font-semibold text-slate-800 mb-2.5">
                              Desglose de lotes FIFO activos · {prod.nombre}
                            </p>
                            {prod.lotesActivos.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                No hay unidades disponibles en lotes activos para este producto.
                              </p>
                            ) : (
                              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                                      <th className="py-2 px-3">ID Lote</th>
                                      <th className="py-2 px-3">ID Compra</th>
                                      <th className="py-2 px-3">Fecha Compra</th>
                                      <th className="py-2 px-3 text-right">Restante / Inicial</th>
                                      <th className="py-2 px-3 text-right">Costo Unit. Lote</th>
                                      <th className="py-2 px-3 text-right">Valor Lote (Costo)</th>
                                      <th className="py-2 px-3 text-right">Precio Venta Lote</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {prod.lotesActivos.map((lot) => (
                                      <tr key={lot.idLote}>
                                        <td className="py-2 px-3 font-mono text-slate-700">
                                          {lot.idLote}
                                        </td>
                                        <td className="py-2 px-3 font-mono text-slate-700">
                                          {lot.idCompra}
                                        </td>
                                        <td className="py-2 px-3 font-mono text-slate-600">
                                          {lot.fechaCompra || 'Base'}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                                          {formatQuantity(lot.cantidadRestante)} /{' '}
                                          {formatQuantity(lot.cantidadInicial)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800">
                                          {formatSoles(lot.costoUnitario)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                                          {formatSoles(round2(lot.cantidadRestante * lot.costoUnitario))}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[#0F766E]">
                                          {formatSoles(lot.precioVentaLote)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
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
    </div>
  );
};
