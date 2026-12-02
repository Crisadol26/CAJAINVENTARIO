import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { ProductInventorySummary, ProductMaster, ProductStatus } from '../types/erp';
import { buildCategoryOptions, buildUnitOptions } from '../utils/catalogOptions';
import { formatQuantity, formatSoles, round2 } from '../utils/format';
import { CategorySelect } from './CategorySelect';
import { ConfirmModal } from './ConfirmModal';

interface ProductsViewProps {
  inventario: ProductInventorySummary[];
  customCategories: string[];
  canEdit: boolean;
  isManager: boolean;
  onCreateProduct: (product: ProductMaster) => Promise<void>;
  onUpdateProduct: (
    originalName: string,
    updates: Partial<ProductMaster>
  ) => Promise<void>;
  onDeleteProduct: (nombre: string) => Promise<void>;
  onAddCustomCategory: (newCategory: string) => Promise<void>;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  inventario,
  customCategories,
  canEdit,
  isManager,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onAddCustomCategory,
}) => {
  const categoryOptions = useMemo(
    () => buildCategoryOptions(customCategories, inventario),
    [customCategories, inventario]
  );
  const unitOptions = useMemo(() => buildUnitOptions(inventario), [inventario]);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | ProductStatus>('Todos');

  // Standalone create product drawer
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [codigoBarras, setCodigoBarras] = useState('');
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState('Abarrotes');
  const [unidad, setUnidad] = useState('Unidad');
  const [precioVenta, setPrecioVenta] = useState('');
  const [stockMinimo, setStockMinimo] = useState('5');
  const [createError, setCreateError] = useState<string | null>(null);

  // Inline row editor
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editBarcode, setEditBarcode] = useState('');
  const [editCat, setEditCat] = useState('');
  const [editUnit, setEditUnit] = useState('Unidad');
  const [editPrice, setEditPrice] = useState('');
  const [editMinStock, setEditMinStock] = useState('');
  const [editStatus, setEditStatus] = useState<ProductStatus>('Activo');
  const [deleteTargetName, setDeleteTargetName] = useState<string | null>(null);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inventario
      .filter((p) => (statusFilter === 'Todos' ? true : p.estado === statusFilter))
      .filter((p) => {
        if (!q) return true;
        return (
          p.nombre.toLowerCase().includes(q) ||
          (p.codigoBarras || '').toLowerCase().includes(q) ||
          p.categoria.toLowerCase().includes(q) ||
          p.unidad.toLowerCase().includes(q)
        );
      });
  }, [inventario, searchQuery, statusFilter]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const cleanName = nombre.trim();
    const parsedPrice = Number(precioVenta);
    const parsedMin = Number(stockMinimo);

    if (cleanName.length < 2) {
      setCreateError('Ingresa un nombre válido para el producto.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setCreateError('Ingresa un precio de venta válido.');
      return;
    }
    if (!Number.isFinite(parsedMin) || parsedMin < 0) {
      setCreateError('Ingresa un stock mínimo válido.');
      return;
    }

    try {
      await onCreateProduct({
        nombre: cleanName,
        codigoBarras: codigoBarras.trim(),
        categoria: categoria.trim() || 'General',
        unidad,
        estado: 'Activo',
        precioVenta: round2(parsedPrice),
        stockMinimo: parsedMin,
        fechaUltimaCompra: '',
      });
      setCodigoBarras('');
      setNombre('');
      setPrecioVenta('');
      setStockMinimo('5');
      setShowCreateForm(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'No se pudo crear el producto.');
    }
  };

  const startEditing = (p: ProductInventorySummary) => {
    setEditingName(p.nombre);
    setEditBarcode(p.codigoBarras || '');
    setEditCat(p.categoria);
    setEditUnit(p.unidad);
    setEditPrice(p.precioVenta.toFixed(2));
    setEditMinStock(String(p.stockMinimo));
    setEditStatus(p.estado);
  };

  const handleSaveEdit = async (originalName: string) => {
    const pPrice = Number(editPrice);
    const pMin = Number(editMinStock);
    if (!Number.isFinite(pPrice) || pPrice < 0 || !Number.isFinite(pMin) || pMin < 0) {
      return;
    }
    await onUpdateProduct(originalName, {
      codigoBarras: editBarcode.trim(),
      categoria: editCat.trim() || 'General',
      unidad: editUnit,
      precioVenta: round2(pPrice),
      stockMinimo: pMin,
      estado: editStatus,
    });
    setEditingName(null);
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Ficha maestra de productos ({visibleProducts.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Categoría, unidad, estado Activo/Inactivo (editable aun con stock disponible), precio
              de venta y fecha de última compra.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar producto o categoría..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 w-52"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['Todos', 'Activo', 'Inactivo'] as const).map((st) => (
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

            {canEdit && (
              <button
                type="button"
                onClick={() => setShowCreateForm((v) => !v)}
                className="px-3.5 py-1.5 bg-[#0F766E] hover:bg-[#0D665F] text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showCreateForm ? 'Cerrar formulario' : 'Nuevo producto'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Optional standalone product creation form */}
        {canEdit && showCreateForm && (
          <form
            onSubmit={handleCreateSubmit}
            className="px-5 py-4 bg-slate-50 border-b border-slate-200 space-y-3"
          >
            <p className="text-xs font-semibold text-slate-800">
              Alta rápida en catálogo (para ingresar stock usa Compras a Proveedores)
            </p>
            {createError && <p className="text-xs text-red-600">{createError}</p>}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Código barras
                </label>
                <input
                  type="text"
                  value={codigoBarras}
                  onChange={(e) => setCodigoBarras(e.target.value)}
                  placeholder="Escanea..."
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nombre del producto
                </label>
                <input
                  type="text"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej. Arroz Superior 5kg"
                  required
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Categoría</label>
                <CategorySelect
                  value={categoria}
                  options={categoryOptions}
                  onChange={setCategoria}
                  onAddCustomCategory={onAddCustomCategory}
                  compact
                />
              </div>
              <div className="md:col-span-1">
                <label className="block text-xs font-medium text-slate-600 mb-1">Unidad</label>
                <select
                  value={unidad}
                  onChange={(e) => setUnidad(e.target.value)}
                  className="w-full px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {unitOptions.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Precio venta (S/)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={precioVenta}
                  onChange={(e) => setPrecioVenta(e.target.value)}
                  placeholder="0.00"
                  required
                  className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="md:col-span-1">
                <label className="block text-xs font-medium text-slate-600 mb-1">Mín.</label>
                <input
                  type="number"
                  min="0"
                  value={stockMinimo}
                  onChange={(e) => setStockMinimo(e.target.value)}
                  className="w-full px-2 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="md:col-span-1">
                <button
                  type="submit"
                  className="w-full py-2 px-2 bg-[#0F766E] hover:bg-[#0D665F] text-white text-xs font-medium rounded-lg cursor-pointer"
                >
                  Crear
                </button>
              </div>
            </div>
          </form>
        )}

        {visibleProducts.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">No hay productos registrados.</p>
            <p className="text-xs text-slate-500 mt-1">
              Puedes crear productos aquí o directamente al registrar una compra a proveedor.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4">Código barras</th>
                  <th className="py-2.5 px-3">Producto</th>
                  <th className="py-2.5 px-3">Categoría</th>
                  <th className="py-2.5 px-3">Unidad</th>
                  <th className="py-2.5 px-3 text-right">Stock / Mín.</th>
                  <th className="py-2.5 px-3 text-right">Precio Venta</th>
                  <th className="py-2.5 px-3">Fecha Compra</th>
                  <th className="py-2.5 px-3">Estado</th>
                  {canEdit && <th className="py-2.5 px-4 text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleProducts.map((p) => {
                  const isEditing = editingName === p.nombre;
                  return (
                    <tr key={p.nombre} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editBarcode}
                            onChange={(e) => setEditBarcode(e.target.value)}
                            placeholder="Sin código"
                            className="w-32 px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                          />
                        ) : (
                          p.codigoBarras || '—'
                        )}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-900">{p.nombre}</td>

                      <td className="py-3 px-3 text-xs text-slate-700 min-w-[160px]">
                        {isEditing ? (
                          <CategorySelect
                            value={editCat}
                            options={categoryOptions}
                            onChange={setEditCat}
                            onAddCustomCategory={onAddCustomCategory}
                            compact
                          />
                        ) : (
                          p.categoria
                        )}
                      </td>

                      <td className="py-3 px-3 text-xs text-slate-700">
                        {isEditing ? (
                          <select
                            value={editUnit}
                            onChange={(e) => setEditUnit(e.target.value)}
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            {unitOptions.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        ) : (
                          p.unidad
                        )}
                      </td>

                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <span>{formatQuantity(p.stockActual)} /</span>
                            <input
                              type="number"
                              min="0"
                              value={editMinStock}
                              onChange={(e) => setEditMinStock(e.target.value)}
                              className="w-14 px-1.5 py-1 text-xs font-mono border border-slate-300 rounded text-right"
                            />
                          </div>
                        ) : (
                          <>
                            <span className="font-semibold">{formatQuantity(p.stockActual)}</span>
                            <span className="text-slate-400">
                              {' '}
                              / {formatQuantity(p.stockMinimo)}
                            </span>
                          </>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={editPrice}
                            onChange={(e) => setEditPrice(e.target.value)}
                            className="w-24 px-2 py-1 text-xs font-mono border border-slate-300 rounded text-right"
                          />
                        ) : (
                          formatSoles(p.precioVenta)
                        )}
                      </td>

                      <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {p.fechaUltimaCompra || 'Sin compras'}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {isEditing ? (
                          <select
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as ProductStatus)}
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            <option value="Activo">Activo</option>
                            <option value="Inactivo">Inactivo</option>
                          </select>
                        ) : canEdit ? (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProduct(p.nombre, {
                                estado: p.estado === 'Activo' ? 'Inactivo' : 'Activo',
                              })
                            }
                            title="Haz clic para cambiar entre Activo e Inactivo"
                            className={`text-xs font-medium hover:underline cursor-pointer ${
                              p.estado === 'Activo' ? 'text-[#15803D]' : 'text-slate-500'
                            }`}
                          >
                            {p.estado}
                          </button>
                        ) : (
                          <span
                            className={`text-xs font-medium ${
                              p.estado === 'Activo' ? 'text-[#15803D]' : 'text-slate-500'
                            }`}
                          >
                            {p.estado}
                          </span>
                        )}
                      </td>

                      {canEdit && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(p.nombre)}
                                className="p-1.5 text-[#0F766E] hover:bg-[#0F766E]/10 rounded cursor-pointer"
                                aria-label="Guardar cambios"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingName(null)}
                                className="p-1.5 text-slate-400 hover:bg-slate-100 rounded cursor-pointer"
                                aria-label="Cancelar edición"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditing(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Editar</span>
                              </button>
                              {isManager && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTargetName(p.nombre)}
                                  title="Eliminar producto permanentemente (Gerencia)"
                                  aria-label={`Eliminar ${p.nombre}`}
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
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
        open={deleteTargetName !== null}
        title={`Eliminar "${deleteTargetName ?? ''}" permanentemente`}
        description="Esta acción eliminará el producto del catálogo, del inventario actual y de sus lotes FIFO de forma definitiva. Los movimientos históricos de caja no se alterarán. Esta acción no se puede deshacer."
        confirmLabel="Eliminar permanentemente"
        tone="danger"
        onCancel={() => setDeleteTargetName(null)}
        onConfirm={async () => {
          if (!deleteTargetName) return;
          const target = deleteTargetName;
          setDeleteTargetName(null);
          await onDeleteProduct(target);
        }}
      />
    </div>
  );
};
