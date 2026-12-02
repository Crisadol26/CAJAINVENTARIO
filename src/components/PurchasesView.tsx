import React, { useMemo, useRef, useState } from 'react';
import {
  Barcode,
  Check,
  ChevronDown,
  ChevronRight,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import {
  AppConfig,
  ProductInventorySummary,
  PurchasePaymentType,
  PurchaseRecord,
  SupplierRecord,
  VoucherType,
} from '../types/erp';
import { buildCategoryOptions, buildUnitOptions } from '../utils/catalogOptions';
import { formatDateHuman, formatQuantity, formatSoles, normalizeKey, round2 } from '../utils/format';
import { CategorySelect } from './CategorySelect';
import { ConfirmModal } from './ConfirmModal';

export interface DraftPurchaseLine {
  isNewProduct: boolean;
  producto: string;
  codigoBarras: string;
  categoria: string;
  unidad: string;
  stockMinimo: number;
  cantidad: number;
  costoUnitario: number;
  subtotalCosto: number;
  precioVentaAsignado: number;
}

interface PurchasesViewProps {
  inventario: ProductInventorySummary[];
  proveedores: SupplierRecord[];
  compras: PurchaseRecord[];
  config: AppConfig;
  activeDate: string;
  canEdit: boolean;
  isManager: boolean;
  onQuickCreateSupplier: (payload: {
    rucDni: string;
    razonSocial: string;
  }) => Promise<SupplierRecord>;
  onCreatePurchase: (payload: {
    fecha: string;
    tipoComprobante: VoucherType;
    serie: string;
    numero: string;
    idProveedor: string;
    proveedorNombre: string;
    tipoCompra: PurchasePaymentType;
    incluyeIgv: boolean;
    igvMode: 'included' | 'added';
    notas: string;
    items: DraftPurchaseLine[];
  }) => Promise<void>;
  onUpdatePurchaseMeta: (
    idCompra: string,
    updates: {
      idProveedor: string;
      proveedorNombre: string;
      tipoComprobante: VoucherType;
      serie: string;
      numero: string;
    }
  ) => Promise<void>;
  onAnnulPurchase: (idCompra: string, motivo: string) => Promise<void>;
  onAddCustomCategory: (newCategory: string) => Promise<void>;
}

const VOUCHER_TYPES: VoucherType[] = ['Factura', 'Boleta', 'Nota'];

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  inventario,
  proveedores,
  compras,
  config,
  activeDate,
  canEdit,
  isManager,
  onQuickCreateSupplier,
  onCreatePurchase,
  onUpdatePurchaseMeta,
  onAnnulPurchase,
  onAddCustomCategory,
}) => {
  const activeSuppliers = useMemo(
    () => proveedores.filter((p) => p.estado === 'Activo'),
    [proveedores]
  );
  const categoryOptions = useMemo(
    () => buildCategoryOptions(config.categoriasPersonalizadas, inventario),
    [config.categoriasPersonalizadas, inventario]
  );
  const unitOptions = useMemo(() => buildUnitOptions(inventario), [inventario]);

  // Barcode scanner refs
  const barcodeScannerRef = useRef<HTMLInputElement>(null);
  const newProdNameRef = useRef<HTMLInputElement>(null);
  const [scanCode, setScanCode] = useState('');
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  // Invoice header state
  const [tipoComprobante, setTipoComprobante] = useState<VoucherType>('Factura');
  const [serie, setSerie] = useState('F001');
  const [numero, setNumero] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [tipoCompra, setTipoCompra] = useState<PurchasePaymentType>('Contado');
  const [incluyeIgv, setIncluyeIgv] = useState(true);
  const [igvMode, setIgvMode] = useState<'included' | 'added'>('included');
  const [notas, setNotas] = useState('');

  // Inline quick supplier creation
  const [showNewSupplier, setShowNewSupplier] = useState(false);
  const [newSupRuc, setNewSupRuc] = useState('');
  const [newSupName, setNewSupName] = useState('');
  const [supplierFormErr, setSupplierFormErr] = useState<string | null>(null);

  // Line item adder
  const [itemMode, setItemMode] = useState<'existing' | 'new'>('existing');
  const [existingProdName, setExistingProdName] = useState('');
  const [newProdBarcode, setNewProdBarcode] = useState('');
  const [newProdName, setNewProdName] = useState('');
  const [newProdCategory, setNewProdCategory] = useState('Abarrotes');
  const [newProdUnit, setNewProdUnit] = useState('Unidad');
  const [newProdMinStock, setNewProdMinStock] = useState('5');
  const [qtyInput, setQtyInput] = useState('1');
  const [costInput, setCostInput] = useState('');
  const [salePriceInput, setSalePriceInput] = useState('');

  const [draftLines, setDraftLines] = useState<DraftPurchaseLine[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // History state
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedPurchaseId, setExpandedPurchaseId] = useState<string | null>(null);
  const [annulTargetId, setAnnulTargetId] = useState<string | null>(null);

  // Warning modal when saving purchase without a supplier
  const [showNoSupplierAlarm, setShowNoSupplierAlarm] = useState(false);

  // Manager inline editing of supplier/voucher on an existing purchase
  const [editingMetaId, setEditingMetaId] = useState<string | null>(null);
  const [editMetaSupplierId, setEditMetaSupplierId] = useState('');
  const [editMetaVoucher, setEditMetaVoucher] = useState<VoucherType>('Factura');
  const [editMetaSerie, setEditMetaSerie] = useState('');
  const [editMetaNumero, setEditMetaNumero] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  const parsedCost = Number(costInput);
  const suggestedSalePrice =
    Number.isFinite(parsedCost) && parsedCost > 0
      ? round2(parsedCost * (1 + config.margenSugeridoPct / 100))
      : 0;

  const pushExistingProductToDraft = (prod: ProductInventorySummary) => {
    const key = normalizeKey(prod.nombre);
    const existingIdx = draftLines.findIndex((l) => normalizeKey(l.producto) === key);

    if (existingIdx >= 0) {
      const updated = [...draftLines];
      const nextQty = round2(updated[existingIdx].cantidad + 1);
      updated[existingIdx] = {
        ...updated[existingIdx],
        cantidad: nextQty,
        subtotalCosto: round2(nextQty * updated[existingIdx].costoUnitario),
      };
      setDraftLines(updated);
      setScanMessage(`+1 ${prod.nombre} en la lista de compra (Total: ${formatQuantity(nextQty)})`);
    } else {
      const defaultCost = round2(prod.ultimoCostoCompra > 0 ? prod.ultimoCostoCompra : 1);
      const defaultSale = round2(
        prod.precioVenta > 0
          ? prod.precioVenta
          : defaultCost * (1 + config.margenSugeridoPct / 100)
      );
      setDraftLines((prev) => [
        ...prev,
        {
          isNewProduct: false,
          producto: prod.nombre,
          codigoBarras: prod.codigoBarras || '',
          categoria: prod.categoria,
          unidad: prod.unidad,
          stockMinimo: prod.stockMinimo,
          cantidad: 1,
          costoUnitario: defaultCost,
          subtotalCosto: defaultCost,
          precioVentaAsignado: defaultSale,
        },
      ]);
      setScanMessage(
        `Producto reconocido y añadido: "${prod.nombre}". Ajusta cantidad, costo y precio de venta directo en la tabla.`
      );
    }
  };

  const handleBarcodeScanKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    setFormError(null);
    const code = scanCode.trim();
    if (!code) return;

    // 1. Check existing catalog
    const foundCatalog = inventario.find(
      (p) => p.codigoBarras && p.codigoBarras.trim().toLowerCase() === code.toLowerCase()
    );
    if (foundCatalog) {
      pushExistingProductToDraft(foundCatalog);
      setScanCode('');
      barcodeScannerRef.current?.focus();
      return;
    }

    // 2. Check if already added as a new draft item in this same purchase
    const draftIdx = draftLines.findIndex(
      (l) => l.codigoBarras && l.codigoBarras.trim().toLowerCase() === code.toLowerCase()
    );
    if (draftIdx >= 0) {
      const updated = [...draftLines];
      const nextQty = round2(updated[draftIdx].cantidad + 1);
      updated[draftIdx] = {
        ...updated[draftIdx],
        cantidad: nextQty,
        subtotalCosto: round2(nextQty * updated[draftIdx].costoUnitario),
      };
      setDraftLines(updated);
      setScanMessage(
        `+1 ${updated[draftIdx].producto} en la lista de compra (Total: ${formatQuantity(nextQty)})`
      );
      setScanCode('');
      barcodeScannerRef.current?.focus();
      return;
    }

    // 3. Not registered yet -> redirect automatically to "Crear producto nuevo" with barcode prefilled!
    setItemMode('new');
    setNewProdBarcode(code);
    setScanCode('');
    setScanMessage(
      `Código "${code}" no registrado todavía. Completa el nombre, costo y precio abajo para crearlo en esta compra.`
    );
    window.setTimeout(() => newProdNameRef.current?.focus(), 40);
  };

  const handleSelectExistingProduct = (name: string) => {
    setExistingProdName(name);
    const found = inventario.find((p) => p.nombre === name);
    if (found) {
      if (found.ultimoCostoCompra > 0) setCostInput(found.ultimoCostoCompra.toFixed(2));
      if (found.precioVenta > 0) setSalePriceInput(found.precioVenta.toFixed(2));
    }
  };

  const handleCostChange = (val: string) => {
    setCostInput(val);
    const num = Number(val);
    if (Number.isFinite(num) && num > 0 && !salePriceInput) {
      setSalePriceInput(round2(num * (1 + config.margenSugeridoPct / 100)).toFixed(2));
    }
  };

  const handleQuickSupplierSubmit = async () => {
    setSupplierFormErr(null);
    const ruc = newSupRuc.trim();
    const name = newSupName.trim();
    if (!/^\d{8}$|^\d{11}$/.test(ruc)) {
      setSupplierFormErr('Ingresa un DNI (8 dígitos) o RUC (11 dígitos) válido.');
      return;
    }
    if (name.length < 2) {
      setSupplierFormErr('Ingresa la razón social o nombre del proveedor.');
      return;
    }
    try {
      const created = await onQuickCreateSupplier({ rucDni: ruc, razonSocial: name });
      setSelectedSupplierId(created.id);
      setNewSupRuc('');
      setNewSupName('');
      setShowNewSupplier(false);
    } catch (err) {
      setSupplierFormErr(err instanceof Error ? err.message : 'Error al registrar proveedor.');
    }
  };

  const handleAddLine = () => {
    setFormError(null);
    setScanMessage(null);
    const qty = Number(qtyInput);
    const cost = Number(costInput);
    const salePrice = Number(salePriceInput);

    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Ingresa una cantidad comprada mayor a 0.');
      return;
    }
    if (!Number.isFinite(cost) || cost <= 0) {
      setFormError('Ingresa un costo unitario de compra mayor a S/ 0.00.');
      return;
    }
    if (!Number.isFinite(salePrice) || salePrice <= 0) {
      setFormError('Fija el precio de venta manual para este lote (mayor a S/ 0.00).');
      return;
    }

    if (itemMode === 'existing') {
      const found = inventario.find((p) => p.nombre === existingProdName);
      if (!found) {
        setFormError('Selecciona un producto existente o cambia a "Crear producto nuevo".');
        return;
      }
      setDraftLines((prev) => [
        ...prev,
        {
          isNewProduct: false,
          producto: found.nombre,
          codigoBarras: found.codigoBarras || '',
          categoria: found.categoria,
          unidad: found.unidad,
          stockMinimo: found.stockMinimo,
          cantidad: round2(qty),
          costoUnitario: round2(cost),
          subtotalCosto: round2(qty * cost),
          precioVentaAsignado: round2(salePrice),
        },
      ]);
      setExistingProdName('');
    } else {
      const cleanName = newProdName.trim();
      if (cleanName.length < 2) {
        setFormError('Ingresa el nombre del nuevo producto.');
        return;
      }
      const minStock = Number(newProdMinStock);
      setDraftLines((prev) => [
        ...prev,
        {
          isNewProduct: true,
          producto: cleanName,
          codigoBarras: newProdBarcode.trim(),
          categoria: newProdCategory.trim() || 'Otros',
          unidad: newProdUnit || 'Unidad',
          stockMinimo: Number.isFinite(minStock) && minStock >= 0 ? minStock : 5,
          cantidad: round2(qty),
          costoUnitario: round2(cost),
          subtotalCosto: round2(qty * cost),
          precioVentaAsignado: round2(salePrice),
        },
      ]);
      setNewProdName('');
      setNewProdBarcode('');
    }

    setQtyInput('1');
    setCostInput('');
    setSalePriceInput('');
    barcodeScannerRef.current?.focus();
  };

  // Inline editing of any draft purchase line without deleting it!
  const handleEditDraftLine = (
    index: number,
    field: 'cantidad' | 'costoUnitario' | 'precioVentaAsignado',
    rawVal: number
  ) => {
    if (!Number.isFinite(rawVal) || rawVal < 0) return;
    setDraftLines((prev) =>
      prev.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, [field]: round2(rawVal) };
        next.subtotalCosto = round2(next.cantidad * next.costoUnitario);
        return next;
      })
    );
  };

  const rawItemsSum = useMemo(
    () => round2(draftLines.reduce((acc, l) => acc + l.subtotalCosto, 0)),
    [draftLines]
  );

  const totals = useMemo(() => {
    if (!incluyeIgv) {
      return { subtotal: rawItemsSum, igv: 0, total: rawItemsSum };
    }
    if (igvMode === 'included') {
      const sub = round2(rawItemsSum / 1.18);
      const igv = round2(rawItemsSum - sub);
      return { subtotal: sub, igv, total: rawItemsSum };
    }
    const igv = round2(rawItemsSum * 0.18);
    return { subtotal: rawItemsSum, igv, total: round2(rawItemsSum + igv) };
  }, [rawItemsSum, incluyeIgv, igvMode]);

  const commitPurchaseSubmission = async (allowWithoutSupplier: boolean) => {
    const supplier = proveedores.find((p) => p.id === selectedSupplierId);
    if (!supplier && !allowWithoutSupplier) {
      setShowNoSupplierAlarm(true);
      return;
    }

    const finalSerie =
      serie.trim().toUpperCase() || (!supplier || tipoComprobante === 'Nota' ? 'SR' : 'S/N');
    const finalNumero =
      numero.trim() ||
      String(Math.floor((Date.now() % 1000000))).padStart(6, '0');

    setSubmitting(true);
    try {
      await onCreatePurchase({
        fecha: activeDate,
        tipoComprobante: !supplier && !numero.trim() ? 'Nota' : tipoComprobante,
        serie: finalSerie,
        numero: finalNumero,
        idProveedor: supplier ? supplier.id : 'SIN-PROVEEDOR',
        proveedorNombre: supplier ? supplier.razonSocial : 'Sin proveedor',
        tipoCompra,
        incluyeIgv,
        igvMode,
        notas: notas.trim(),
        items: draftLines,
      });
      setNumero('');
      setNotas('');
      setScanMessage(null);
      setDraftLines([]);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo registrar la compra.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const supplier = proveedores.find((p) => p.id === selectedSupplierId);
    if (supplier && (!serie.trim() || !numero.trim())) {
      setFormError('Ingresa la Serie y el Número del comprobante de compra.');
      return;
    }
    if (draftLines.length === 0) {
      setFormError('Escanea o agrega al menos un producto a la compra.');
      return;
    }
    if (draftLines.some((l) => l.cantidad <= 0 || l.costoUnitario <= 0 || l.precioVentaAsignado <= 0)) {
      setFormError('Verifica que todos los productos tengan cantidad, costo y precio de venta mayores a 0.');
      return;
    }

    if (!supplier) {
      // Trigger unmistakable warning alarm before allowing a supplierless purchase
      setShowNoSupplierAlarm(true);
      return;
    }

    await commitPurchaseSubmission(false);
  };

  const startEditingMeta = (compra: PurchaseRecord) => {
    setEditingMetaId(compra.idCompra);
    setEditMetaSupplierId(
      compra.idProveedor && compra.idProveedor !== 'SIN-PROVEEDOR' ? compra.idProveedor : ''
    );
    setEditMetaVoucher(compra.tipoComprobante);
    setEditMetaSerie(compra.serie);
    setEditMetaNumero(compra.numero);
  };

  const handleSaveMetaEdit = async (idCompra: string) => {
    const sup = proveedores.find((p) => p.id === editMetaSupplierId);
    setSavingMeta(true);
    try {
      await onUpdatePurchaseMeta(idCompra, {
        idProveedor: sup ? sup.id : 'SIN-PROVEEDOR',
        proveedorNombre: sup ? sup.razonSocial : 'Sin proveedor',
        tipoComprobante: editMetaVoucher,
        serie: editMetaSerie.trim().toUpperCase() || 'SR',
        numero: editMetaNumero.trim() || 'S/N',
      });
      setEditingMetaId(null);
    } finally {
      setSavingMeta(false);
    }
  };

  const visiblePurchases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...compras]
      .filter((c) => {
        if (!q) return true;
        return (
          c.idCompra.toLowerCase().includes(q) ||
          `${c.serie}-${c.numero}`.toLowerCase().includes(q) ||
          c.proveedorNombre.toLowerCase().includes(q) ||
          c.items.some(
            (i) =>
              i.producto.toLowerCase().includes(q) ||
              (i.codigoBarras || '').toLowerCase().includes(q)
          )
        );
      })
      .sort((a, b) =>
        `${b.fecha} ${b.hora} ${b.idCompra}`.localeCompare(`${a.fecha} ${a.hora} ${a.idCompra}`)
      );
  }, [compras, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Unified Purchase + Barcode Scanner + Inline Product/Supplier Creation */}
      {canEdit && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Registrar compra a proveedor (escáner + alta rápida en lote FIFO)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Escanea cualquier código: si ya existe se añade al instante; si es nuevo te lleva a
                crearlo con el código precargado · Fecha: {formatDateHuman(activeDate)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewSupplier((v) => !v)}
              className="px-3 py-1.5 text-xs font-medium text-[#0F766E] bg-[#0F766E]/10 hover:bg-[#0F766E]/15 rounded-lg transition-colors flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{showNewSupplier ? 'Ocultar alta de proveedor' : '+ Nuevo proveedor'}</span>
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="mt-4 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5"
            >
              {formError}
            </div>
          )}

          {/* Inline quick supplier creation */}
          {showNewSupplier && (
            <div className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <p className="text-xs font-semibold text-slate-800">
                Registro rápido de proveedor (genera ID automática)
              </p>
              {supplierFormErr && <p className="text-xs text-red-600">{supplierFormErr}</p>}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    RUC o DNI
                  </label>
                  <input
                    type="text"
                    maxLength={11}
                    value={newSupRuc}
                    onChange={(e) => setNewSupRuc(e.target.value.replace(/\D/g, ''))}
                    placeholder="11 o 8 dígitos"
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Razón Social / Nombre
                  </label>
                  <input
                    type="text"
                    value={newSupName}
                    onChange={(e) => setNewSupName(e.target.value)}
                    placeholder="Ej. Distribuidora Comercial S.A.C."
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="md:col-span-3">
                  <button
                    type="button"
                    onClick={handleQuickSupplierSubmit}
                    className="w-full py-2 px-3 bg-[#0F766E] hover:bg-[#0D665F] text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
                  >
                    Guardar y seleccionar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Voucher & Supplier Header Fields */}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Comprobante
              </label>
              <select
                value={tipoComprobante}
                onChange={(e) => {
                  const val = e.target.value as VoucherType;
                  setTipoComprobante(val);
                  if (val === 'Factura' && serie.startsWith('B')) setSerie('F001');
                  if (val === 'Boleta' && serie.startsWith('F')) setSerie('B001');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {VOUCHER_TYPES.map((vt) => (
                  <option key={vt} value={vt}>
                    {vt}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Serie</label>
              <input
                type="text"
                value={serie}
                onChange={(e) => setSerie(e.target.value.toUpperCase())}
                placeholder="F001"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Número</label>
              <input
                type="text"
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                placeholder="004822"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Proveedor (opcional)
              </label>
              <select
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                <option value="">Sin proveedor (compra informal / sin boleta)</option>
                {activeSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} · {s.razonSocial} ({s.rucDni})
                  </option>
                ))}
              </select>
              {!selectedSupplierId && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Sin proveedor elegido: te saldrá una alarma de confirmación antes de guardar.
                </p>
              )}
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Modalidad</label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg h-[38px]">
                {(['Contado', 'Crédito'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTipoCompra(mode)}
                    className={`text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      tipoCompra === mode
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* IGV Configuration Row */}
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={incluyeIgv}
                onChange={(e) => setIncluyeIgv(e.target.checked)}
                className="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
              <span className="font-medium">Separar IGV (18%) en el comprobante</span>
            </label>

            {incluyeIgv && (
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setIgvMode('included')}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                    igvMode === 'included'
                      ? 'bg-white text-slate-900 font-medium shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Costo ya incluye IGV
                </button>
                <button
                  type="button"
                  onClick={() => setIgvMode('added')}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                    igvMode === 'added'
                      ? 'bg-white text-slate-900 font-medium shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Sumar +18% al subtotal
                </button>
              </div>
            )}
          </div>

          {/* Barcode Quick Scanner + Product Item Adder */}
          <div className="mt-5 pt-5 border-t border-slate-200 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
              <div className="flex-1 max-w-md">
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Escanear código de barras del producto (Enter)
                </label>
                <div className="relative">
                  <Barcode className="w-4 h-4 text-[#0F766E] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={barcodeScannerRef}
                    type="text"
                    value={scanCode}
                    onChange={(e) => setScanCode(e.target.value)}
                    onKeyDown={handleBarcodeScanKeyDown}
                    placeholder="Escanea para añadir o crear producto nuevo..."
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-[#0F766E]/40 rounded-lg bg-[#0F766E]/[0.03] text-slate-900 focus:bg-white focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-end">
                <button
                  type="button"
                  onClick={() => setItemMode('existing')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    itemMode === 'existing'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Producto existente
                </button>
                <button
                  type="button"
                  onClick={() => setItemMode('new')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1 cursor-pointer ${
                    itemMode === 'new'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>Crear producto nuevo</span>
                </button>
              </div>
            </div>

            {scanMessage && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-lg px-3.5 py-2">
                {scanMessage}
              </div>
            )}

            {itemMode === 'existing' ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Producto del catálogo
                  </label>
                  <select
                    value={existingProdName}
                    onChange={(e) => handleSelectExistingProduct(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    <option value="">Selecciona producto...</option>
                    {inventario.map((p) => (
                      <option key={p.nombre} value={p.nombre}>
                        {p.codigoBarras ? `[${p.codigoBarras}] ` : ''}
                        {p.nombre} · Stock: {formatQuantity(p.stockActual)} {p.unidad}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Cantidad</label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Costo compra (S/)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={costInput}
                    onChange={(e) => handleCostChange(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="md:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700">Precio venta (S/)</label>
                    {suggestedSalePrice > 0 && (
                      <button
                        type="button"
                        onClick={() => setSalePriceInput(suggestedSalePrice.toFixed(2))}
                        className="text-[11px] text-[#0F766E] hover:underline font-mono cursor-pointer"
                      >
                        +{config.margenSugeridoPct}%: {suggestedSalePrice.toFixed(2)}
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={salePriceInput}
                    onChange={(e) => setSalePriceInput(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="md:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 h-[38px] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Añadir lote</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-3">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Código de barras
                    </label>
                    <input
                      type="text"
                      value={newProdBarcode}
                      onChange={(e) => setNewProdBarcode(e.target.value)}
                      placeholder="Escanea o escribe código"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nombre del nuevo producto
                    </label>
                    <input
                      ref={newProdNameRef}
                      type="text"
                      value={newProdName}
                      onChange={(e) => setNewProdName(e.target.value)}
                      placeholder="Ej. Detergente Líquido 1.8L"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Categoría
                    </label>
                    <CategorySelect
                      value={newProdCategory}
                      options={categoryOptions}
                      onChange={setNewProdCategory}
                      onAddCustomCategory={onAddCustomCategory}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Unidad</label>
                    <select
                      value={newProdUnit}
                      onChange={(e) => setNewProdUnit(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {unitOptions.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Mín.</label>
                    <input
                      type="number"
                      min="0"
                      value={newProdMinStock}
                      onChange={(e) => setNewProdMinStock(e.target.value)}
                      className="w-full px-2 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-3">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Cantidad comprada
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      value={qtyInput}
                      onChange={(e) => setQtyInput(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Costo unitario compra (S/)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={costInput}
                      onChange={(e) => handleCostChange(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-slate-700">
                        Precio de venta manual (S/)
                      </label>
                      {suggestedSalePrice > 0 && (
                        <button
                          type="button"
                          onClick={() => setSalePriceInput(suggestedSalePrice.toFixed(2))}
                          className="text-[11px] text-[#0F766E] hover:underline font-mono cursor-pointer"
                        >
                          Sugerido +{config.margenSugeridoPct}%: S/ {suggestedSalePrice.toFixed(2)}
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={salePriceInput}
                      onChange={(e) => setSalePriceInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      onClick={handleAddLine}
                      className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 h-[38px] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Añadir lote</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Inline Editable Draft Purchase Lines Table */}
          {draftLines.length > 0 && (
            <div className="mt-4 border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-2.5 px-3">Producto / Código</th>
                    <th className="py-2.5 px-3 text-right w-28">Cantidad (edit.)</th>
                    <th className="py-2.5 px-3 text-right w-32">Costo Unit. (edit.)</th>
                    <th className="py-2.5 px-3 text-right w-28">Subtotal Costo</th>
                    <th className="py-2.5 px-3 text-right w-40">Precio Venta (edit.)</th>
                    <th className="py-2.5 px-3 text-right w-12">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draftLines.map((line, idx) => {
                    const rowSuggested = round2(
                      line.costoUnitario * (1 + config.margenSugeridoPct / 100)
                    );
                    return (
                      <tr key={`${line.producto}-${idx}`}>
                        <td className="py-2.5 px-3">
                          <p className="font-medium text-slate-900">
                            {line.producto}
                            {line.isNewProduct && (
                              <span className="ml-2 text-[11px] font-normal text-[#0F766E]">
                                Nuevo
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {line.codigoBarras || 'Sin código'} · {line.categoria} · {line.unidad}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={line.cantidad}
                            onChange={(e) =>
                              handleEditDraftLine(idx, 'cantidad', Number(e.target.value))
                            }
                            aria-label={`Cantidad de ${line.producto}`}
                            className="w-20 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded bg-white text-slate-900"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={line.costoUnitario}
                            onChange={(e) =>
                              handleEditDraftLine(idx, 'costoUnitario', Number(e.target.value))
                            }
                            aria-label={`Costo de ${line.producto}`}
                            className="w-24 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded bg-white text-slate-900"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatSoles(line.subtotalCosto)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="flex flex-col items-end gap-0.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={line.precioVentaAsignado}
                              onChange={(e) =>
                                handleEditDraftLine(
                                  idx,
                                  'precioVentaAsignado',
                                  Number(e.target.value)
                                )
                              }
                              aria-label={`Precio de venta de ${line.producto}`}
                              className="w-24 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded bg-white text-[#0F766E] font-medium"
                            />
                            {rowSuggested > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleEditDraftLine(idx, 'precioVentaAsignado', rowSuggested)
                                }
                                className="text-[10px] font-mono text-slate-500 hover:text-[#0F766E] hover:underline cursor-pointer"
                              >
                                +{config.margenSugeridoPct}%: S/ {rowSuggested.toFixed(2)}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftLines((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label={`Quitar ${line.producto}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Save Purchase Footer */}
          <form
            onSubmit={handleSavePurchase}
            className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end"
          >
            <div className="lg:col-span-6">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Notas de compra (opcional)
              </label>
              <input
                type="text"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej. Reposición quincenal, crédito a 15 días..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="lg:col-span-3 text-right text-xs font-mono tabular-nums text-slate-600 space-y-0.5">
              <p>Subtotal: {formatSoles(totals.subtotal)}</p>
              <p>IGV (18%): {formatSoles(totals.igv)}</p>
              <p className="text-sm font-semibold text-slate-900">
                Total: {formatSoles(totals.total)}
              </p>
            </div>

            <div className="lg:col-span-3">
              <button
                type="submit"
                disabled={submitting || draftLines.length === 0}
                className="w-full py-2.5 px-4 bg-[#0F766E] hover:bg-[#0D665F] disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {submitting ? 'Guardando...' : 'Guardar compra y lotes FIFO'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Purchase History Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Compras registradas ({visiblePurchases.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Haz clic sobre cualquier compra para ver el detalle de ítems comprados, costos y
              precios asignados.
            </p>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar factura, código, proveedor..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 w-64"
            />
          </div>
        </div>

        {visiblePurchases.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No hay compras registradas en este periodo.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Registra una factura o boleta arriba para ingresar mercadería y generar lotes FIFO.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4 w-8"></th>
                  <th className="py-2.5 px-3">ID Compra</th>
                  <th className="py-2.5 px-3">Comprobante</th>
                  <th className="py-2.5 px-3">Fecha y hora</th>
                  <th className="py-2.5 px-3">Proveedor</th>
                  <th className="py-2.5 px-3">Modalidad</th>
                  <th className="py-2.5 px-3 text-right">Subtotal</th>
                  <th className="py-2.5 px-3 text-right">IGV</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-4 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visiblePurchases.map((compra) => {
                  const isExpanded = expandedPurchaseId === compra.idCompra;
                  const isVoid = compra.estado === 'Anulada';

                  return (
                    <React.Fragment key={compra.idCompra}>
                      <tr
                        onClick={() =>
                          setExpandedPurchaseId(isExpanded ? null : compra.idCompra)
                        }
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
                          <span className={isVoid ? 'line-through' : ''}>{compra.idCompra}</span>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-800 whitespace-nowrap">
                          {compra.tipoComprobante}{' '}
                          <span className="font-mono text-slate-600">
                            {compra.serie}-{compra.numero}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {compra.fecha} · {compra.hora}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-800 max-w-[200px] truncate">
                          {compra.proveedorNombre}
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap">
                          <span
                            className={
                              compra.tipoCompra === 'Crédito'
                                ? 'text-[#B45309] font-medium'
                                : 'text-slate-700'
                            }
                          >
                            {compra.tipoCompra}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                          {formatSoles(compra.subtotal)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                          {compra.incluyeIgv ? formatSoles(compra.igv) : 'Exonerado'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                          <span className={isVoid ? 'line-through text-slate-500' : ''}>
                            {formatSoles(compra.total)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              isVoid ? 'text-[#B91C1C]' : 'text-[#15803D]'
                            }`}
                          >
                            {compra.estado}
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
                                    Qué se compró en {compra.idCompra}
                                  </span>
                                  <span className="mx-1.5" aria-hidden="true">·</span>
                                  <span>
                                    Proveedor: {compra.idProveedor} ({compra.proveedorNombre})
                                  </span>
                                  {compra.notas && (
                                    <>
                                      <span className="mx-1.5" aria-hidden="true">·</span>
                                      <span>Notas: {compra.notas}</span>
                                    </>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {isManager && compra.estado === 'Confirmada' && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (editingMetaId === compra.idCompra) {
                                          setEditingMetaId(null);
                                        } else {
                                          startEditingMeta(compra);
                                        }
                                      }}
                                      className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                      <span>
                                        {editingMetaId === compra.idCompra
                                          ? 'Cerrar editor'
                                          : 'Editar proveedor / comprobante'}
                                      </span>
                                    </button>
                                  )}

                                  {canEdit && compra.estado === 'Confirmada' && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setAnnulTargetId(compra.idCompra);
                                      }}
                                      className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>Anular compra</span>
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Manager inline editor to assign/fix supplier and voucher info */}
                              {isManager && editingMetaId === compra.idCompra && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="p-3.5 bg-white border border-slate-300 rounded-lg grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                                >
                                  <div className="md:col-span-4">
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Proveedor (Gerencia)
                                    </label>
                                    <select
                                      value={editMetaSupplierId}
                                      onChange={(e) => setEditMetaSupplierId(e.target.value)}
                                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                                    >
                                      <option value="">Sin proveedor</option>
                                      {proveedores.map((s) => (
                                        <option key={s.id} value={s.id}>
                                          {s.id} · {s.razonSocial} ({s.rucDni})
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="md:col-span-2">
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Comprobante
                                    </label>
                                    <select
                                      value={editMetaVoucher}
                                      onChange={(e) =>
                                        setEditMetaVoucher(e.target.value as VoucherType)
                                      }
                                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                                    >
                                      {VOUCHER_TYPES.map((vt) => (
                                        <option key={vt} value={vt}>
                                          {vt}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="md:col-span-2">
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Serie
                                    </label>
                                    <input
                                      type="text"
                                      value={editMetaSerie}
                                      onChange={(e) =>
                                        setEditMetaSerie(e.target.value.toUpperCase())
                                      }
                                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                                    />
                                  </div>
                                  <div className="md:col-span-2">
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Número
                                    </label>
                                    <input
                                      type="text"
                                      value={editMetaNumero}
                                      onChange={(e) => setEditMetaNumero(e.target.value)}
                                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                                    />
                                  </div>
                                  <div className="md:col-span-2 flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={savingMeta}
                                      onClick={() => void handleSaveMetaEdit(compra.idCompra)}
                                      className="flex-1 py-1.5 px-2.5 bg-[#0F766E] hover:bg-[#0D665F] text-white text-xs font-medium rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      <span>Guardar</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingMetaId(null)}
                                      className="p-1.5 text-slate-500 hover:text-slate-800 border border-slate-200 rounded-lg cursor-pointer"
                                      aria-label="Cancelar"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              )}

                              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                                      <th className="py-2 px-3">Código</th>
                                      <th className="py-2 px-3">Producto comprado</th>
                                      <th className="py-2 px-3">Cat. / Und.</th>
                                      <th className="py-2 px-3 text-right">Cantidad</th>
                                      <th className="py-2 px-3 text-right">Costo compra</th>
                                      <th className="py-2 px-3 text-right">Subtotal costo</th>
                                      <th className="py-2 px-3 text-right">Precio venta</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {compra.items.map((item, idx) => (
                                      <tr key={`${item.producto}-${idx}`}>
                                        <td className="py-2 px-3 font-mono text-slate-500">
                                          {item.codigoBarras || '—'}
                                        </td>
                                        <td className="py-2 px-3 font-medium text-slate-900">
                                          {item.producto}
                                        </td>
                                        <td className="py-2 px-3 text-slate-600">
                                          {item.categoria} · {item.unidad}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800">
                                          {formatQuantity(item.cantidad)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800">
                                          {formatSoles(item.costoUnitario)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                                          {formatSoles(item.subtotalCosto)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[#0F766E] font-medium">
                                          {formatSoles(item.precioVentaAsignado)}
                                        </td>
                                      </tr>
                                    ))}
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
        open={showNoSupplierAlarm}
        title="Alarma: Compra sin proveedor"
        description="Estás por guardar esta compra SIN asignar un proveedor. Si tienes una factura o boleta, cancela y elige el proveedor ahora para no perder el control. (Si continúas, Gerencia podrá asignar o corregir el proveedor más adelante)."
        confirmLabel="Sí, guardar sin proveedor"
        cancelLabel="Volver y elegir proveedor"
        tone="warning"
        onCancel={() => setShowNoSupplierAlarm(false)}
        onConfirm={async () => {
          setShowNoSupplierAlarm(false);
          await commitPurchaseSubmission(true);
        }}
      />

      <ConfirmModal
        open={annulTargetId !== null}
        title={`Anular compra ${annulTargetId ?? ''}`}
        description="Se marcará la compra como Anulada (manteniendo trazabilidad en CSV), se retirarán sus lotes FIFO del inventario y, si fue al contado, se revertirá el egreso en caja."
        confirmLabel="Confirmar anulación"
        tone="danger"
        askReason
        onCancel={() => setAnnulTargetId(null)}
        onConfirm={async (reason) => {
          if (!annulTargetId) return;
          const id = annulTargetId;
          setAnnulTargetId(null);
          await onAnnulPurchase(id, reason);
        }}
      />
    </div>
  );
};
