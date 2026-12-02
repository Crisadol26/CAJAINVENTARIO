import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { PurchaseRecord, SupplierRecord, SupplierStatus } from '../types/erp';
import { formatSoles, round2 } from '../utils/format';
import { ConfirmModal } from './ConfirmModal';

interface SuppliersViewProps {
  proveedores: SupplierRecord[];
  compras: PurchaseRecord[];
  canEdit: boolean;
  isManager: boolean;
  onCreateSupplier: (payload: {
    rucDni: string;
    razonSocial: string;
    estado: SupplierStatus;
  }) => Promise<SupplierRecord>;
  onUpdateSupplier: (
    id: string,
    updates: Partial<Pick<SupplierRecord, 'rucDni' | 'razonSocial' | 'estado'>>
  ) => Promise<void>;
  onDeleteSupplier: (id: string) => Promise<void>;
}

export const SuppliersView: React.FC<SuppliersViewProps> = ({
  proveedores,
  compras,
  canEdit,
  isManager,
  onCreateSupplier,
  onUpdateSupplier,
  onDeleteSupplier,
}) => {
  const [rucDni, setRucDni] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [estado, setEstado] = useState<SupplierStatus>('Activo');
  const [formError, setFormError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Inline editing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRuc, setEditRuc] = useState('');
  const [editName, setEditName] = useState('');
  const [editStatus, setEditStatus] = useState<SupplierStatus>('Activo');
  const [deleteTarget, setDeleteTarget] = useState<SupplierRecord | null>(null);

  const supplierStats = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const c of compras) {
      if (c.estado === 'Anulada') continue;
      const cur = map.get(c.idProveedor) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total = round2(cur.total + c.total);
      map.set(c.idProveedor, cur);
    }
    return map;
  }, [compras]);

  const visibleSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return proveedores.filter((s) => {
      if (!q) return true;
      return (
        s.id.toLowerCase().includes(q) ||
        s.rucDni.toLowerCase().includes(q) ||
        s.razonSocial.toLowerCase().includes(q)
      );
    });
  }, [proveedores, searchQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanDoc = rucDni.trim();
    const cleanName = razonSocial.trim();

    if (!/^\d{8}$|^\d{11}$/.test(cleanDoc)) {
      setFormError('El RUC debe tener 11 dígitos o el DNI 8 dígitos numéricos.');
      return;
    }
    if (cleanName.length < 2) {
      setFormError('Ingresa la razón social o nombre completo del proveedor.');
      return;
    }

    try {
      await onCreateSupplier({
        rucDni: cleanDoc,
        razonSocial: cleanName,
        estado,
      });
      setRucDni('');
      setRazonSocial('');
      setEstado('Activo');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo registrar el proveedor.');
    }
  };

  const startEditing = (s: SupplierRecord) => {
    setEditingId(s.id);
    setEditRuc(s.rucDni);
    setEditName(s.razonSocial);
    setEditStatus(s.estado);
  };

  const handleSaveEdit = async (id: string) => {
    if (!/^\d{8}$|^\d{11}$/.test(editRuc.trim()) || editName.trim().length < 2) {
      return;
    }
    await onUpdateSupplier(id, {
      rucDni: editRuc.trim(),
      razonSocial: editName.trim(),
      estado: editStatus,
    });
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      {canEdit && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">Registrar proveedor</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Genera ID automática (<span className="font-mono">PROV-0001</span>) y fecha de
              creación en <span className="font-mono">proveedores.csv</span>.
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
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                RUC (11) o DNI (8)
              </label>
              <input
                type="text"
                maxLength={11}
                value={rucDni}
                onChange={(e) => setRucDni(e.target.value.replace(/\D/g, ''))}
                placeholder="Ej. 20548796321"
                required
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Razón Social / Nombre
              </label>
              <input
                type="text"
                value={razonSocial}
                onChange={(e) => setRazonSocial(e.target.value)}
                placeholder="Ej. Mayorista del Norte S.A.C."
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
              <select
                value={estado}
                onChange={(e) => setEstado(e.target.value as SupplierStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Activo">Activo</option>
                <option value="Inactivo">Inactivo</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full py-2 px-3 bg-[#0F766E] hover:bg-[#0D665F] text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 h-[38px] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Guardar</span>
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Directorio de proveedores ({visibleSuppliers.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Vinculados automáticamente a tus facturas y boletas de compra.
            </p>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar ID, RUC/DNI o razón social..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-60"
            />
          </div>
        </div>

        {visibleSuppliers.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">No hay proveedores registrados.</p>
            <p className="text-xs text-slate-500 mt-1">
              Registra proveedores aquí o directamente desde la pantalla de Compras.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4">ID</th>
                  <th className="py-2.5 px-3">RUC / DNI</th>
                  <th className="py-2.5 px-3">Razón Social</th>
                  <th className="py-2.5 px-3">Fecha Creación</th>
                  <th className="py-2.5 px-3 text-right">Compras</th>
                  <th className="py-2.5 px-3">Estado</th>
                  {canEdit && <th className="py-2.5 px-4 text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleSuppliers.map((sup) => {
                  const stats = supplierStats.get(sup.id) || { count: 0, total: 0 };
                  const isEditing = editingId === sup.id;

                  return (
                    <tr key={sup.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                        {sup.id}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="text"
                            maxLength={11}
                            value={editRuc}
                            onChange={(e) => setEditRuc(e.target.value.replace(/\D/g, ''))}
                            className="w-28 px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                          />
                        ) : (
                          sup.rucDni
                        )}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-900">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full max-w-xs px-2 py-1 text-xs border border-slate-300 rounded"
                          />
                        ) : (
                          sup.razonSocial
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {sup.fechaCreacion || '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {stats.count} · {formatSoles(stats.total)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {isEditing ? (
                          <select
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as SupplierStatus)}
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            <option value="Activo">Activo</option>
                            <option value="Inactivo">Inactivo</option>
                          </select>
                        ) : (
                          <span
                            className={`text-xs font-medium ${
                              sup.estado === 'Activo' ? 'text-[#15803D]' : 'text-slate-500'
                            }`}
                          >
                            {sup.estado}
                          </span>
                        )}
                      </td>
                      {canEdit && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(sup.id)}
                                className="p-1.5 text-[#0F766E] hover:bg-[#0F766E]/10 rounded cursor-pointer"
                                aria-label="Guardar proveedor"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="p-1.5 text-slate-400 hover:bg-slate-100 rounded cursor-pointer"
                                aria-label="Cancelar"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditing(sup)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Editar</span>
                              </button>
                              {isManager && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(sup)}
                                  title="Eliminar proveedor permanentemente (Gerencia)"
                                  aria-label={`Eliminar ${sup.razonSocial}`}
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
        open={deleteTarget !== null}
        title={`Eliminar proveedor ${deleteTarget?.id ?? ''}`}
        description={`Se eliminará a "${deleteTarget?.razonSocial ?? ''}" de forma permanente del directorio de proveedores (proveedores.csv). Las compras históricas conservarán su registro contable. Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar permanentemente"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onDeleteSupplier(id);
        }}
      />
    </div>
  );
};
