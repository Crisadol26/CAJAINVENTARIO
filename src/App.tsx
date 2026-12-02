import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  Calendar,
  Eye,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  Play,
  Power,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { CashMovementsView } from './components/CashMovementsView';
import { EntryGate } from './components/EntryGate';
import { InventoryView } from './components/InventoryView';
import { OverviewView } from './components/OverviewView';
import { ProductsView } from './components/ProductsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PurchasesView } from './components/PurchasesView';
import { SalesView } from './components/SalesView';
import { SettingsView } from './components/SettingsView';
import { CloseShiftModal, OpenShiftModal } from './components/ShiftModals';
import { SuppliersView } from './components/SuppliersView';
import { ToastStack } from './components/ToastStack';
import {
  ActiveSection,
  CashMovement,
  ErpDataset,
  PortalRole,
  ProductInventorySummary,
  ProductMaster,
  PurchasePaymentType,
  PurchaseRecord,
  SalePaymentMethod,
  SaleRecord,
  SupplierRecord,
  SupplierStatus,
  ToastNotice,
  VoucherType,
  WorkspaceConnectionMode,
} from './types/erp';
import {
  canAnnulPurchase,
  computeErpState,
  createEmptyDataset,
  generateNextId,
  generateNextSupplierId,
  getAllAvailableDates,
} from './utils/erpEngine';
import {
  formatDateHuman,
  getDateDaysAgoIso,
  getNowTime,
  getTodayIso,
  normalizeKey,
  round2,
  sha256Hex,
} from './utils/format';
import {
  buildGuidedLocalDemoDataset,
  connectLocalFolder,
  DirectoryHandleLike,
  loadLocalSessionBackup,
  loadReadOnlyCsvFiles,
  persistDatasetToFolder,
  saveLocalSessionBackup,
} from './utils/storageAdapter';

const NAV_ITEMS: Array<{
  id: ActiveSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'resumen', label: 'Resumen General', icon: LayoutDashboard },
  { id: 'ventas', label: 'Ventas', icon: ShoppingCart },
  { id: 'compras', label: 'Compras', icon: ShoppingBag },
  { id: 'inventario', label: 'Inventario Total', icon: Boxes },
  { id: 'productos', label: 'Datos de Productos', icon: Package },
  { id: 'proveedores', label: 'Proveedores', icon: Truck },
  { id: 'caja', label: 'Caja y Movimientos', icon: ArrowLeftRight },
  { id: 'configuracion', label: 'Configuración y CSV', icon: Settings },
];

export default function App() {
  const todayIso = getTodayIso();
  const cutoff30Iso = getDateDaysAgoIso(29);

  // Connection & portal state
  const [connectionMode, setConnectionMode] = useState<WorkspaceConnectionMode>('disconnected');
  const [dirHandle, setDirHandle] = useState<DirectoryHandleLike | null>(null);
  const [workspaceLabel, setWorkspaceLabel] = useState('');
  const [dataset, setDataset] = useState<ErpDataset>(() => createEmptyDataset());
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [portalRole, setPortalRole] = useState<PortalRole>('none');
  const [managerUnlocked, setManagerUnlocked] = useState(false);

  // Navigation & filtering
  const [activeSection, setActiveSection] = useState<ActiveSection>('resumen');
  const [historyScope, setHistoryScope] = useState<string>('CONSOLIDADO_30D');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [duplicateTabDetected, setDuplicateTabDetected] = useState(false);

  // Unlock Gerencia modal (inside history view)
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [unlockPwdInput, setUnlockPwdInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);

  // Daily shift open/close modals
  const [showOpenShiftModal, setShowOpenShiftModal] = useState(false);
  const [showCloseShiftModal, setShowCloseShiftModal] = useState(false);

  // UI feedback state
  const [isLoading, setIsLoading] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const readOnlyReuploadRef = useRef<HTMLInputElement>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);

  const collapseSidebarNow = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setSidebarHovered(false);
  }, []);

  const handleSidebarMouseEnter = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setSidebarHovered(true);
  }, []);

  const handleSidebarMouseLeave = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
    }
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setSidebarHovered(false);
      hoverCloseTimerRef.current = null;
    }, 100);
  }, []);

  // Always keep sidebar collapsed when switching portals, sections, or browser tabs
  useEffect(() => {
    collapseSidebarNow();
  }, [portalRole, connectionMode, activeSection, collapseSidebarNow]);

  useEffect(() => {
    const handleTabChange = () => collapseSidebarNow();
    window.addEventListener('blur', handleTabChange);
    document.addEventListener('visibilitychange', handleTabChange);
    return () => {
      window.removeEventListener('blur', handleTabChange);
      document.removeEventListener('visibilitychange', handleTabChange);
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
      }
    };
  }, [collapseSidebarNow]);

  // Offline multi-tab detector to warn before concurrent CSV writes overwrite each other
  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return;
    }
    const tabId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const peers = new Set<string>();
    const channel = new BroadcastChannel('cajalocal-tab-guard');

    const handleMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; tabId?: string } | null;
      if (!data || !data.tabId || data.tabId === tabId) return;

      if (data.type === 'hello') {
        peers.add(data.tabId);
        setDuplicateTabDetected(peers.size > 0);
        channel.postMessage({ type: 'present', tabId });
      } else if (data.type === 'present') {
        peers.add(data.tabId);
        setDuplicateTabDetected(peers.size > 0);
      } else if (data.type === 'bye') {
        peers.delete(data.tabId);
        setDuplicateTabDetected(peers.size > 0);
      }
    };

    channel.addEventListener('message', handleMessage);
    channel.postMessage({ type: 'hello', tabId });

    const announceBye = () => {
      try {
        channel.postMessage({ type: 'bye', tabId });
      } catch {
        // Channel already closed
      }
    };
    window.addEventListener('beforeunload', announceBye);

    return () => {
      announceBye();
      window.removeEventListener('beforeunload', announceBye);
      channel.removeEventListener('message', handleMessage);
      channel.close();
    };
  }, []);

  const pushToast = useCallback(
    (tone: ToastNotice['tone'], title: string, detail?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, title, detail }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const hasLocalBackup = useMemo(() => loadLocalSessionBackup() !== null, []);

  // Deterministic FIFO & cash computation
  const computed = useMemo(() => computeErpState(dataset), [dataset]);

  // Unified persistence helper
  const commitDataset = useCallback(
    async (nextDataset: ErpDataset, changedDates?: string[], successMsg?: string) => {
      setDataset(nextDataset);
      if (connectionMode === 'folder' && dirHandle) {
        try {
          await persistDatasetToFolder(dirHandle, nextDataset, changedDates);
          if (successMsg) {
            pushToast('success', successMsg, 'Archivos CSV actualizados automáticamente en tu carpeta.');
          }
        } catch (err) {
          pushToast(
            'error',
            'Error al escribir en la carpeta local',
            err instanceof Error
              ? err.message
              : 'Verifica los permisos de escritura de la carpeta vinculada.'
          );
          throw err;
        }
      } else if (connectionMode === 'local-session') {
        saveLocalSessionBackup(nextDataset);
        if (successMsg) {
          pushToast(
            'success',
            successMsg,
            'Guardado en sesión local. Puedes descargar los CSV en Configuración.'
          );
        }
      }
    },
    [connectionMode, dirHandle, pushToast]
  );

  /* ==================== CONNECTION & PORTAL HANDLERS ==================== */

  const handleConnectFolder = async () => {
    setEntryError(null);
    setIsLoading(true);
    try {
      const res = await connectLocalFolder();
      setDirHandle(res.handle);
      setConnectionMode('folder');
      setWorkspaceLabel(`Carpeta: ${res.folderName}`);
      setDataset(res.dataset);
      setNeedsInitialSetup(!res.hasConfig);
      setPortalRole('none');
      setManagerUnlocked(false);
      pushToast(
        'info',
        `Carpeta "${res.folderName}" conectada`,
        res.filesLoaded > 0
          ? `${res.filesLoaded} archivos CSV cargados correctamente.`
          : 'Carpeta vacía lista para iniciar.'
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // User cancelled directory picker quietly
      } else {
        setEntryError(
          err instanceof Error
            ? err.message
            : 'No se pudo acceder a la carpeta local. Si estás en un entorno restringido, usa Modo Solo Lectura o Sesión Local.'
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadReadOnlyFiles = async (files: FileList) => {
    setEntryError(null);
    setIsLoading(true);
    try {
      const res = await loadReadOnlyCsvFiles(files);
      if (res.filesLoaded === 0) {
        setEntryError('No se seleccionaron archivos .csv válidos.');
        return;
      }
      setDirHandle(null);
      setConnectionMode('readonly');
      setWorkspaceLabel(`Solo Lectura (${res.filesLoaded} CSV)`);
      setDataset(res.dataset);
      setNeedsInitialSetup(false);
      setPortalRole('history');
      setManagerUnlocked(false);
      setHistoryScope('CONSOLIDADO_TODO');
      setActiveSection('resumen');
      pushToast(
        'info',
        'Modo Solo Lectura activado',
        `${res.filesLoaded} archivos CSV cargados para visualización.`
      );
    } catch (err) {
      setEntryError(
        err instanceof Error ? err.message : 'No se pudieron leer los archivos CSV seleccionados.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleStartLocalSession = (withDemoData: boolean) => {
    setEntryError(null);
    setDirHandle(null);
    setConnectionMode('local-session');
    setWorkspaceLabel(withDemoData ? 'Sesión Local (Demo FIFO)' : 'Sesión Local');
    const initial = withDemoData ? buildGuidedLocalDemoDataset('', '') : createEmptyDataset();
    setDataset(initial);
    setNeedsInitialSetup(true);
    setPortalRole('none');
    setManagerUnlocked(false);
  };

  const handleResumeLocalBackup = () => {
    const saved = loadLocalSessionBackup();
    if (!saved) return;
    setEntryError(null);
    setDirHandle(null);
    setConnectionMode('local-session');
    setWorkspaceLabel('Sesión Local guardada');
    setDataset(saved);
    const hasKeys = Boolean(saved.config.hashClaveDiaria && saved.config.hashClaveGerencia);
    setNeedsInitialSetup(!hasKeys);
    setPortalRole('none');
    setManagerUnlocked(false);
  };

  const handleCompleteInitialSetup = async (params: {
    claveDiaria: string;
    claveGerencia: string;
    margenSugeridoPct: number;
    recargoTarjetaPct: number;
    umbralRecargoTarjeta: number;
  }) => {
    const hashClaveDiaria = await sha256Hex(params.claveDiaria);
    const hashClaveGerencia = await sha256Hex(params.claveGerencia);

    const nextDataset: ErpDataset = {
      ...dataset,
      config: {
        ...dataset.config,
        hashClaveDiaria,
        hashClaveGerencia,
        margenSugeridoPct: params.margenSugeridoPct,
        recargoTarjetaPct: params.recargoTarjetaPct,
        umbralRecargoTarjeta: params.umbralRecargoTarjeta,
      },
    };

    const allDates = getAllAvailableDates(nextDataset, todayIso);
    await commitDataset(nextDataset, allDates, 'Configuración inicial guardada');
    setNeedsInitialSetup(false);
  };

  const handleDisconnect = () => {
    setConnectionMode('disconnected');
    setDirHandle(null);
    setWorkspaceLabel('');
    setDataset(createEmptyDataset());
    setNeedsInitialSetup(false);
    setPortalRole('none');
    setManagerUnlocked(false);
    setActiveSection('resumen');
    setEntryError(null);
  };

  const handleSwitchPortal = () => {
    if (connectionMode === 'readonly') {
      handleDisconnect();
      return;
    }
    setPortalRole('none');
    setManagerUnlocked(false);
    setActiveSection('resumen');
  };

  const handleUnlockManager = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    const hash = await sha256Hex(unlockPwdInput);
    if (hash === dataset.config.hashClaveGerencia) {
      setManagerUnlocked(true);
      setUnlockPwdInput('');
      setShowUnlockModal(false);
      pushToast(
        'success',
        'Permisos de Gerencia desbloqueados',
        'Ahora puedes editar, anular registros históricos y modificar la configuración.'
      );
    } else {
      setUnlockError('Contraseña de Gerencia incorrecta.');
    }
  };

  /* ==================== PERMISSIONS & DATE SCOPING ==================== */

  const isDailyPortal = portalRole === 'daily';
  const activeShiftDate = dataset.config.turnoActivoFecha || '';
  const hasOpenShift = Boolean(activeShiftDate);
  const dailyWorkDate = hasOpenShift ? activeShiftDate : todayIso;
  const isOvernightShift = hasOpenShift && activeShiftDate !== todayIso;

  const canEdit =
    connectionMode !== 'readonly' &&
    (isDailyPortal || (portalRole === 'history' && managerUnlocked));
  const canManageConfig =
    connectionMode !== 'readonly' && portalRole === 'history' && managerUnlocked;

  const availableDates = useMemo(
    () => getAllAvailableDates(dataset, todayIso),
    [dataset, todayIso]
  );

  const last30Dates = useMemo(
    () => availableDates.filter((d) => d >= cutoff30Iso && d <= todayIso),
    [availableDates, cutoff30Iso, todayIso]
  );

  // Active scope date used for display & form registration
  const effectiveScopeDate = isDailyPortal
    ? dailyWorkDate
    : historyScope === 'CONSOLIDADO_30D' || historyScope === 'CONSOLIDADO_TODO'
    ? 'CONSOLIDADO'
    : historyScope;

  const formActionDate = isDailyPortal
    ? dailyWorkDate
    : effectiveScopeDate !== 'CONSOLIDADO'
    ? effectiveScopeDate
    : todayIso;

  const matchesScope = useCallback(
    (fecha: string): boolean => {
      if (isDailyPortal) return fecha === dailyWorkDate;
      if (historyScope === 'CONSOLIDADO_30D') return fecha >= cutoff30Iso && fecha <= todayIso;
      if (historyScope === 'CONSOLIDADO_TODO') return true;
      return fecha === historyScope;
    },
    [isDailyPortal, dailyWorkDate, todayIso, historyScope, cutoff30Iso]
  );

  const filteredSales = useMemo(
    () => computed.ventasConFifo.filter((v) => matchesScope(v.fecha)),
    [computed.ventasConFifo, matchesScope]
  );

  const filteredPurchases = useMemo(
    () => dataset.compras.filter((c) => matchesScope(c.fecha)),
    [dataset.compras, matchesScope]
  );

  const filteredMovements = useMemo(
    () => dataset.movimientos.filter((m) => matchesScope(m.fecha)),
    [dataset.movimientos, matchesScope]
  );

  /* ==================== ERP DOMAIN MUTATION HANDLERS ==================== */

  const handleSaveOpeningCash = async (fecha: string, monto: number) => {
    const nextDataset: ErpDataset = {
      ...dataset,
      config: {
        ...dataset.config,
        aperturasPorFecha: {
          ...dataset.config.aperturasPorFecha,
          [fecha]: round2(monto),
        },
      },
    };
    await commitDataset(nextDataset, [fecha], `Apertura de caja (${fecha}) actualizada`);
  };

  const handleOpenShift = async (fechaTurno: string, montoApertura: number) => {
    const openedStamp = `${getTodayIso()} ${getNowTime()}`;
    const nextDataset: ErpDataset = {
      ...dataset,
      config: {
        ...dataset.config,
        turnoActivoFecha: fechaTurno,
        turnoActivoAbiertoEn: openedStamp,
        aperturasPorFecha: {
          ...dataset.config.aperturasPorFecha,
          [fechaTurno]: round2(montoApertura),
        },
      },
    };
    await commitDataset(
      nextDataset,
      [fechaTurno],
      `Turno abierto (${formatDateHuman(fechaTurno)})`
    );
    setShowOpenShiftModal(false);
  };

  const handleCloseShift = async () => {
    const closedDate = activeShiftDate;
    const nextDataset: ErpDataset = {
      ...dataset,
      config: {
        ...dataset.config,
        turnoActivoFecha: '',
        turnoActivoAbiertoEn: '',
      },
    };
    await commitDataset(
      nextDataset,
      closedDate ? [closedDate] : [],
      closedDate
        ? `Turno del ${formatDateHuman(closedDate)} cerrado correctamente`
        : 'Turno cerrado correctamente'
    );
    setShowCloseShiftModal(false);
  };

  const handleCreateSupplier = async (payload: {
    rucDni: string;
    razonSocial: string;
    estado?: SupplierStatus;
  }): Promise<SupplierRecord> => {
    const duplicate = dataset.proveedores.find((p) => p.rucDni === payload.rucDni);
    if (duplicate) {
      throw new Error(`Ya existe un proveedor con RUC/DNI ${payload.rucDni} (${duplicate.razonSocial}).`);
    }
    const created: SupplierRecord = {
      id: generateNextSupplierId(dataset.proveedores.map((p) => p.id)),
      rucDni: payload.rucDni,
      razonSocial: payload.razonSocial,
      estado: payload.estado ?? 'Activo',
      fechaCreacion: todayIso,
    };
    const nextDataset: ErpDataset = {
      ...dataset,
      proveedores: [...dataset.proveedores, created],
    };
    await commitDataset(nextDataset, [], `Proveedor ${created.id} registrado`);
    return created;
  };

  const handleUpdateSupplier = async (
    id: string,
    updates: Partial<Pick<SupplierRecord, 'rucDni' | 'razonSocial' | 'estado'>>
  ) => {
    const nextDataset: ErpDataset = {
      ...dataset,
      proveedores: dataset.proveedores.map((p) => (p.id === id ? { ...p, ...updates } : p)),
    };
    await commitDataset(nextDataset, [], `Proveedor ${id} actualizado`);
  };

  const handleCreateProduct = async (product: ProductMaster) => {
    const key = normalizeKey(product.nombre);
    if (dataset.productos.some((p) => normalizeKey(p.nombre) === key)) {
      throw new Error(`Ya existe un producto registrado con el nombre "${product.nombre}".`);
    }
    const trimmedBarcode = product.codigoBarras.trim();
    if (
      trimmedBarcode &&
      dataset.productos.some((p) => p.codigoBarras.trim() === trimmedBarcode)
    ) {
      throw new Error(`El código de barras "${trimmedBarcode}" ya está asignado a otro producto.`);
    }
    const nextDataset: ErpDataset = {
      ...dataset,
      productos: [...dataset.productos, { ...product, codigoBarras: trimmedBarcode }],
    };
    await commitDataset(nextDataset, [], `Producto "${product.nombre}" creado`);
  };

  const handleUpdateProduct = async (
    originalName: string,
    updates: Partial<ProductMaster>
  ) => {
    const key = normalizeKey(originalName);
    const exists = dataset.productos.some((p) => normalizeKey(p.nombre) === key);
    let nextProducts: ProductMaster[];
    if (exists) {
      nextProducts = dataset.productos.map((p) =>
        normalizeKey(p.nombre) === key ? { ...p, ...updates } : p
      );
    } else {
      const inv = computed.inventario.find((p) => normalizeKey(p.nombre) === key);
      nextProducts = [
        ...dataset.productos,
        {
          nombre: originalName,
          codigoBarras: updates.codigoBarras ?? inv?.codigoBarras ?? '',
          categoria: updates.categoria ?? inv?.categoria ?? 'General',
          unidad: updates.unidad ?? inv?.unidad ?? 'Und',
          estado: updates.estado ?? inv?.estado ?? 'Activo',
          precioVenta: updates.precioVenta ?? inv?.precioVenta ?? 0,
          stockMinimo: updates.stockMinimo ?? inv?.stockMinimo ?? 5,
          fechaUltimaCompra: inv?.fechaUltimaCompra ?? '',
        },
      ];
    }
    const nextDataset: ErpDataset = { ...dataset, productos: nextProducts };
    await commitDataset(nextDataset, [], `Producto "${originalName}" actualizado`);
  };

  const handleCreatePurchase = async (payload: {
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
    items: Array<{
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
    }>;
  }) => {
    const idCompra = generateNextId(
      'COMP',
      payload.fecha,
      dataset.compras.map((c) => c.idCompra)
    );
    const hora = getNowTime();

    // If IGV is added on top, adjust unit lot cost proportionally so FIFO inventory matches real landed cost
    const factor = payload.incluyeIgv && payload.igvMode === 'added' ? 1.18 : 1;
    const rawItemsSum = round2(payload.items.reduce((acc, i) => acc + i.subtotalCosto, 0));

    let subtotal = rawItemsSum;
    let igv = 0;
    let total = rawItemsSum;
    if (payload.incluyeIgv) {
      if (payload.igvMode === 'included') {
        subtotal = round2(rawItemsSum / 1.18);
        igv = round2(rawItemsSum - subtotal);
        total = rawItemsSum;
      } else {
        subtotal = rawItemsSum;
        igv = round2(rawItemsSum * 0.18);
        total = round2(subtotal + igv);
      }
    }

    const purchaseItems = payload.items.map((item) => {
      const landedUnitCost = round2(item.costoUnitario * factor);
      return {
        idCompra,
        producto: item.producto,
        codigoBarras: item.codigoBarras.trim(),
        categoria: item.categoria,
        unidad: item.unidad,
        cantidad: item.cantidad,
        costoUnitario: landedUnitCost,
        subtotalCosto: round2(item.cantidad * landedUnitCost),
        precioVentaAsignado: item.precioVentaAsignado,
        stockMinimo: item.stockMinimo,
      };
    });

    const newPurchase: PurchaseRecord = {
      idCompra,
      fecha: payload.fecha,
      hora,
      tipoComprobante: payload.tipoComprobante,
      serie: payload.serie,
      numero: payload.numero,
      idProveedor: payload.idProveedor,
      proveedorNombre: payload.proveedorNombre,
      tipoCompra: payload.tipoCompra,
      incluyeIgv: payload.incluyeIgv,
      subtotal,
      igv,
      total,
      estado: 'Confirmada',
      notas: payload.notas,
      items: purchaseItems,
    };

    // Upsert catalog products with new manual sale price, barcode & last purchase date
    const productMap = new Map<string, ProductMaster>();
    dataset.productos.forEach((p) => productMap.set(normalizeKey(p.nombre), { ...p }));

    for (const item of purchaseItems) {
      const key = normalizeKey(item.producto);
      const existing = productMap.get(key);
      if (existing) {
        productMap.set(key, {
          ...existing,
          codigoBarras: item.codigoBarras || existing.codigoBarras,
          precioVenta: item.precioVentaAsignado,
          fechaUltimaCompra: payload.fecha,
        });
      } else {
        productMap.set(key, {
          nombre: item.producto,
          codigoBarras: item.codigoBarras,
          categoria: item.categoria,
          unidad: item.unidad,
          estado: 'Activo',
          precioVenta: item.precioVentaAsignado,
          stockMinimo: item.stockMinimo,
          fechaUltimaCompra: payload.fecha,
        });
      }
    }

    // Add cash movement ONLY when purchase is Contado (Crédito updates inventory without touching today's drawer)
    const nextMovements = [...dataset.movimientos];
    if (payload.tipoCompra === 'Contado') {
      const totalUnits = round2(purchaseItems.reduce((acc, i) => acc + i.cantidad, 0));
      const movId = generateNextId(
        'MOV',
        payload.fecha,
        nextMovements.map((m) => m.id)
      );
      nextMovements.push({
        id: movId,
        fecha: payload.fecha,
        hora,
        tipo: 'Compra',
        productoConcepto: `Compra ${payload.serie}-${payload.numero} (${payload.proveedorNombre})`,
        cantidad: totalUnits,
        precioUnitario: totalUnits > 0 ? round2(total / totalUnits) : total,
        total,
        notas: `Ref: ${idCompra} | Contado${payload.notas ? ` | ${payload.notas}` : ''}`,
        anulado: false,
      });
    }

    const nextDataset: ErpDataset = {
      ...dataset,
      productos: Array.from(productMap.values()),
      compras: [...dataset.compras, newPurchase],
      movimientos: nextMovements,
    };

    await commitDataset(
      nextDataset,
      [payload.fecha],
      `Compra ${idCompra} guardada (${payload.tipoCompra})`
    );
  };

  const handleAnnulPurchase = async (idCompra: string, motivo: string) => {
    const check = canAnnulPurchase(dataset, idCompra);
    if (!check.allowed) {
      pushToast('error', 'No se puede anular la compra', check.reason);
      return;
    }
    const target = dataset.compras.find((c) => c.idCompra === idCompra);
    if (!target) return;

    const tag = `[ANULADO]${motivo ? ` ${motivo}` : ''}`;
    const nextCompras = dataset.compras.map((c) =>
      c.idCompra === idCompra
        ? { ...c, estado: 'Anulada' as const, notas: `${tag}${c.notas ? ` | ${c.notas}` : ''}` }
        : c
    );
    const nextMovements = dataset.movimientos.map((m) =>
      m.notas.includes(`Ref: ${idCompra}`)
        ? { ...m, anulado: true, notas: `${tag} | ${m.notas}` }
        : m
    );

    const nextDataset: ErpDataset = {
      ...dataset,
      compras: nextCompras,
      movimientos: nextMovements,
    };
    await commitDataset(nextDataset, [target.fecha], `Compra ${idCompra} anulada`);
  };

  const handleCreateSale = async (payload: {
    fecha: string;
    metodoPago: SalePaymentMethod;
    items: Array<{ producto: string; cantidad: number; precioUnitario: number }>;
    notas: string;
  }) => {
    // Re-validate strict stock availability right before commit
    const stockByKey = new Map(
      computed.inventario.map((p) => [normalizeKey(p.nombre), p.stockActual])
    );
    const requestedByKey = new Map<string, number>();
    for (const item of payload.items) {
      const k = normalizeKey(item.producto);
      requestedByKey.set(k, round2((requestedByKey.get(k) ?? 0) + item.cantidad));
    }
    for (const [k, reqQty] of requestedByKey.entries()) {
      const avail = stockByKey.get(k) ?? 0;
      if (reqQty > avail) {
        throw new Error(`Stock insuficiente para completar la venta (disponible: ${avail}).`);
      }
    }

    const idVenta = generateNextId(
      'VENT',
      payload.fecha,
      dataset.ventas.map((v) => v.idVenta)
    );
    const hora = getNowTime();

    const saleItems = payload.items.map((item) => ({
      idVenta,
      producto: item.producto,
      cantidad: item.cantidad,
      precioUnitario: item.precioUnitario,
      subtotal: round2(item.cantidad * item.precioUnitario),
      costoUnitarioFifo: 0,
      costoTotalFifo: 0,
    }));

    const subtotal = round2(saleItems.reduce((acc, i) => acc + i.subtotal, 0));
    const recargoTarjeta =
      payload.metodoPago === 'Tarjeta' &&
      subtotal > 0 &&
      subtotal < dataset.config.umbralRecargoTarjeta &&
      dataset.config.recargoTarjetaPct > 0
        ? round2(subtotal * (dataset.config.recargoTarjetaPct / 100))
        : 0;
    const total = round2(subtotal + recargoTarjeta);

    const newSale: SaleRecord = {
      idVenta,
      fecha: payload.fecha,
      hora,
      metodoPago: payload.metodoPago,
      subtotal,
      recargoTarjeta,
      total,
      costoFifoTotal: 0,
      utilidadBruta: 0,
      estado: 'Confirmada',
      notas: payload.notas,
      items: saleItems,
    };

    const totalUnits = round2(saleItems.reduce((acc, i) => acc + i.cantidad, 0));
    const movId = generateNextId(
      'MOV',
      payload.fecha,
      dataset.movimientos.map((m) => m.id)
    );
    // Record ONLY net business revenue (subtotal) in cash ledger; the 8% card fee belongs to the bank
    const newMovement: CashMovement = {
      id: movId,
      fecha: payload.fecha,
      hora,
      tipo: 'Venta',
      productoConcepto:
        saleItems.length === 1
          ? `${saleItems[0].producto} (${idVenta})`
          : `Venta ${idVenta} (${saleItems.length} productos)`,
      cantidad: totalUnits,
      precioUnitario: totalUnits > 0 ? round2(subtotal / totalUnits) : subtotal,
      total: subtotal,
      notas: `Ref: ${idVenta} | ${payload.metodoPago}${
        recargoTarjeta > 0
          ? ` | Cobrado cliente S/ ${total.toFixed(2)} (Comisión banco S/ ${recargoTarjeta.toFixed(2)})`
          : ''
      }${payload.notas ? ` | ${payload.notas}` : ''}`,
      anulado: false,
    };

    const nextDataset: ErpDataset = {
      ...dataset,
      ventas: [...dataset.ventas, newSale],
      movimientos: [...dataset.movimientos, newMovement],
    };

    await commitDataset(nextDataset, [payload.fecha], `Venta ${idVenta} confirmada`);
  };

  const handleUpdateSaleStatus = async (
    idVenta: string,
    newStatus: 'Devuelta' | 'Anulada',
    motivo: string
  ) => {
    const target = dataset.ventas.find((v) => v.idVenta === idVenta);
    if (!target) return;

    const prefix = newStatus === 'Devuelta' ? '[DEVUELTO]' : '[ANULADO]';
    const noteStamp = `${prefix}${motivo ? ` ${motivo}` : ''}`;

    const nextVentas = dataset.ventas.map((v) =>
      v.idVenta === idVenta
        ? {
            ...v,
            estado: newStatus,
            notas: `${noteStamp}${v.notas ? ` | ${v.notas}` : ''}`,
          }
        : v
    );
    const nextMovements = dataset.movimientos.map((m) =>
      m.notas.includes(`Ref: ${idVenta}`) || m.productoConcepto.includes(idVenta)
        ? { ...m, anulado: true, notas: `${noteStamp} | ${m.notas}` }
        : m
    );

    const nextDataset: ErpDataset = {
      ...dataset,
      ventas: nextVentas,
      movimientos: nextMovements,
    };
    await commitDataset(
      nextDataset,
      [target.fecha],
      newStatus === 'Devuelta'
        ? `Devolución registrada (${idVenta})`
        : `Venta ${idVenta} anulada`
    );
  };

  const handleCreateDirectMovement = async (payload: {
    fecha: string;
    tipo: 'Ingreso' | 'Egreso';
    productoConcepto: string;
    monto: number;
    notas: string;
  }) => {
    const id = generateNextId(
      'MOV',
      payload.fecha,
      dataset.movimientos.map((m) => m.id)
    );
    const created: CashMovement = {
      id,
      fecha: payload.fecha,
      hora: getNowTime(),
      tipo: payload.tipo,
      productoConcepto: payload.productoConcepto,
      cantidad: 1,
      precioUnitario: payload.monto,
      total: payload.monto,
      notas: payload.notas,
      anulado: false,
    };
    const nextDataset: ErpDataset = {
      ...dataset,
      movimientos: [...dataset.movimientos, created],
    };
    await commitDataset(nextDataset, [payload.fecha], `${payload.tipo} ${id} guardado`);
  };

  const handleAnnulMovement = async (id: string, motivo: string) => {
    const target = dataset.movimientos.find((m) => m.id === id);
    if (!target || target.anulado) return;

    // If linked to a Purchase or Sale, cascade cleanly so FIFO inventory stays synchronized
    const compraMatch = /Ref:\s*(COMP-[\w-]+)/.exec(target.notas);
    if (compraMatch) {
      await handleAnnulPurchase(compraMatch[1], motivo);
      return;
    }
    const ventaMatch = /Ref:\s*(VENT-[\w-]+)/.exec(target.notas);
    if (ventaMatch) {
      await handleUpdateSaleStatus(ventaMatch[1], 'Anulada', motivo);
      return;
    }

    const stamp = `[ANULADO]${motivo ? ` ${motivo}` : ''}`;
    const nextMovements = dataset.movimientos.map((m) =>
      m.id === id
        ? { ...m, anulado: true, notas: `${stamp}${m.notas ? ` | ${m.notas}` : ''}` }
        : m
    );
    const nextDataset: ErpDataset = { ...dataset, movimientos: nextMovements };
    await commitDataset(nextDataset, [target.fecha], `Movimiento ${id} anulado`);
  };

  const handleUpdateFinancialRules = async (rules: {
    margenSugeridoPct: number;
    recargoTarjetaPct: number;
    umbralRecargoTarjeta: number;
  }) => {
    const nextDataset: ErpDataset = {
      ...dataset,
      config: {
        ...dataset.config,
        ...rules,
      },
    };
    await commitDataset(nextDataset, [], 'Reglas financieras actualizadas');
  };

  const handleUpdatePasswords = async (payload: {
    newDailyPassword?: string;
    newManagerPassword?: string;
  }) => {
    const hashClaveDiaria = payload.newDailyPassword
      ? await sha256Hex(payload.newDailyPassword)
      : dataset.config.hashClaveDiaria;
    const hashClaveGerencia = payload.newManagerPassword
      ? await sha256Hex(payload.newManagerPassword)
      : dataset.config.hashClaveGerencia;

    const nextDataset: ErpDataset = {
      ...dataset,
      config: {
        ...dataset.config,
        hashClaveDiaria,
        hashClaveGerencia,
      },
    };
    await commitDataset(nextDataset, [], 'Contraseñas actualizadas');
  };

  const handleAddCustomCategory = async (rawCategory: string) => {
    const clean = rawCategory.trim();
    if (clean.length < 2) return;
    const existing = dataset.config.categoriasPersonalizadas ?? [];
    if (existing.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      return;
    }
    const nextDataset: ErpDataset = {
      ...dataset,
      config: {
        ...dataset.config,
        categoriasPersonalizadas: [...existing, clean],
      },
    };
    await commitDataset(nextDataset, [], `Categoría "${clean}" agregada`);
  };

  const handleQuickRegisterProductFromSale = async (payload: {
    fecha: string;
    codigoBarras: string;
    nombre: string;
    categoria: string;
    unidad: string;
    cantidadComprada: number;
    costoUnitario: number;
    precioVenta: number;
    descontarDeCaja: boolean;
  }): Promise<ProductInventorySummary> => {
    const cleanName = payload.nombre.trim();
    const key = normalizeKey(cleanName);
    if (dataset.productos.some((p) => normalizeKey(p.nombre) === key)) {
      throw new Error(`Ya existe un producto con el nombre "${cleanName}".`);
    }
    const cleanBarcode = payload.codigoBarras.trim();
    if (
      cleanBarcode &&
      dataset.productos.some((p) => p.codigoBarras.trim().toLowerCase() === cleanBarcode.toLowerCase())
    ) {
      throw new Error(`El código de barras "${cleanBarcode}" ya pertenece a otro producto.`);
    }

    const idCompra = generateNextId(
      'COMP',
      payload.fecha,
      dataset.compras.map((c) => c.idCompra)
    );
    const hora = getNowTime();
    const subtotalCosto = round2(payload.cantidadComprada * payload.costoUnitario);

    const newProduct: ProductMaster = {
      nombre: cleanName,
      codigoBarras: cleanBarcode,
      categoria: payload.categoria || 'Otros',
      unidad: payload.unidad || 'Unidad',
      estado: 'Activo',
      precioVenta: payload.precioVenta,
      stockMinimo: 5,
      fechaUltimaCompra: payload.fecha,
    };

    const newPurchase: PurchaseRecord = {
      idCompra,
      fecha: payload.fecha,
      hora,
      tipoComprobante: 'Nota',
      serie: 'SR',
      numero: String(Math.floor(Date.now() % 1000000)).padStart(6, '0'),
      idProveedor: 'SIN-PROVEEDOR',
      proveedorNombre: 'Sin proveedor',
      tipoCompra: payload.descontarDeCaja ? 'Contado' : 'Crédito',
      incluyeIgv: false,
      subtotal: subtotalCosto,
      igv: 0,
      total: subtotalCosto,
      estado: 'Confirmada',
      notas: 'Alta rápida desde Ventas (sin proveedor)',
      items: [
        {
          idCompra,
          producto: cleanName,
          codigoBarras: cleanBarcode,
          categoria: newProduct.categoria,
          unidad: newProduct.unidad,
          cantidad: payload.cantidadComprada,
          costoUnitario: payload.costoUnitario,
          subtotalCosto,
          precioVentaAsignado: payload.precioVenta,
          stockMinimo: 5,
        },
      ],
    };

    const nextMovements = [...dataset.movimientos];
    if (payload.descontarDeCaja && subtotalCosto > 0) {
      const movId = generateNextId(
        'MOV',
        payload.fecha,
        nextMovements.map((m) => m.id)
      );
      nextMovements.push({
        id: movId,
        fecha: payload.fecha,
        hora,
        tipo: 'Compra',
        productoConcepto: `Compra rápida ${cleanName} (Sin proveedor)`,
        cantidad: payload.cantidadComprada,
        precioUnitario: payload.costoUnitario,
        total: subtotalCosto,
        notas: `Ref: ${idCompra} | Contado | Alta rápida desde Ventas`,
        anulado: false,
      });
    }

    const nextDataset: ErpDataset = {
      ...dataset,
      productos: [...dataset.productos, newProduct],
      compras: [...dataset.compras, newPurchase],
      movimientos: nextMovements,
    };

    await commitDataset(
      nextDataset,
      [payload.fecha],
      `Producto "${cleanName}" registrado sin proveedor`
    );

    const nextComputed = computeErpState(nextDataset);
    const createdSummary = nextComputed.inventario.find((p) => normalizeKey(p.nombre) === key);
    if (!createdSummary) {
      return {
        ...newProduct,
        stockActual: payload.cantidadComprada,
        costoUnitarioPromedio: payload.costoUnitario,
        ultimoCostoCompra: payload.costoUnitario,
        valorInventarioCosto: subtotalCosto,
        valorInventarioVenta: round2(payload.cantidadComprada * payload.precioVenta),
        lotesActivos: [],
        alertaStock: payload.cantidadComprada <= 5 ? 'Bajo' : 'Óptimo',
      };
    }
    return createdSummary;
  };

  const handleUpdatePurchaseMeta = async (
    idCompra: string,
    updates: {
      idProveedor: string;
      proveedorNombre: string;
      tipoComprobante: VoucherType;
      serie: string;
      numero: string;
    }
  ) => {
    const target = dataset.compras.find((c) => c.idCompra === idCompra);
    if (!target) return;

    const nextCompras = dataset.compras.map((c) =>
      c.idCompra === idCompra
        ? {
            ...c,
            idProveedor: updates.idProveedor,
            proveedorNombre: updates.proveedorNombre,
            tipoComprobante: updates.tipoComprobante,
            serie: updates.serie,
            numero: updates.numero,
          }
        : c
    );

    const nextMovements = dataset.movimientos.map((m) =>
      m.notas.includes(`Ref: ${idCompra}`)
        ? {
            ...m,
            productoConcepto: `Compra ${updates.serie}-${updates.numero} (${updates.proveedorNombre})`,
          }
        : m
    );

    const nextDataset: ErpDataset = {
      ...dataset,
      compras: nextCompras,
      movimientos: nextMovements,
    };

    await commitDataset(
      nextDataset,
      [target.fecha],
      `Proveedor/comprobante actualizado en ${idCompra}`
    );
  };

  const handleDeleteProductPermanent = async (nombre: string) => {
    const targetKey = normalizeKey(nombre);
    const affectedDates = new Set<string>();

    const nextCompras = dataset.compras.map((c) => {
      const hasProd = c.items.some((i) => normalizeKey(i.producto) === targetKey);
      if (!hasProd) return c;
      affectedDates.add(c.fecha);
      return {
        ...c,
        items: c.items.filter((i) => normalizeKey(i.producto) !== targetKey),
      };
    });

    const nextDataset: ErpDataset = {
      ...dataset,
      productos: dataset.productos.filter((p) => normalizeKey(p.nombre) !== targetKey),
      lotes: dataset.lotes.filter((l) => normalizeKey(l.producto) !== targetKey),
      compras: nextCompras,
    };

    await commitDataset(
      nextDataset,
      Array.from(affectedDates),
      `Producto "${nombre}" eliminado permanentemente`
    );
  };

  const handleDeleteSupplierPermanent = async (id: string) => {
    const target = dataset.proveedores.find((p) => p.id === id);
    const nextDataset: ErpDataset = {
      ...dataset,
      proveedores: dataset.proveedores.filter((p) => p.id !== id),
    };
    await commitDataset(
      nextDataset,
      [],
      `Proveedor "${target?.razonSocial ?? id}" eliminado permanentemente`
    );
  };

  /* ==================== RENDER ENTRY GATE IF NOT IN WORKSPACE ==================== */

  if (connectionMode === 'disconnected' || needsInitialSetup || portalRole === 'none') {
    return (
      <>
        <EntryGate
          connectionMode={connectionMode}
          workspaceLabel={workspaceLabel}
          needsInitialSetup={needsInitialSetup}
          config={dataset.config}
          hasLocalBackup={hasLocalBackup}
          isLoading={isLoading}
          errorBanner={entryError}
          onConnectFolder={handleConnectFolder}
          onLoadReadOnlyFiles={handleLoadReadOnlyFiles}
          onStartLocalSession={handleStartLocalSession}
          onResumeLocalBackup={handleResumeLocalBackup}
          onCompleteInitialSetup={handleCompleteInitialSetup}
          onEnterDailyPortal={() => {
            setPortalRole('daily');
            setManagerUnlocked(false);
            setActiveSection('resumen');
          }}
          onEnterHistoryPortal={(asManager) => {
            setPortalRole('history');
            setManagerUnlocked(asManager);
            setHistoryScope('CONSOLIDADO_30D');
            setActiveSection('resumen');
          }}
          onDisconnect={handleDisconnect}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  /* ==================== MAIN WORKSPACE SHELL ==================== */

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0];

  const portalLabel =
    connectionMode === 'readonly'
      ? 'Modo Solo Lectura'
      : isDailyPortal
      ? hasOpenShift
        ? `Operación Diaria · Turno ${formatDateHuman(dailyWorkDate)}`
        : `Operación Diaria · ${formatDateHuman(dailyWorkDate)}`
      : managerUnlocked
      ? 'Gerencia · Histórico 30 días (Edición activa)'
      : 'Histórico 30 días (Solo lectura)';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Hidden re-upload input for Read-Only Mode */}
      <input
        ref={readOnlyReuploadRef}
        type="file"
        multiple
        accept=".csv"
        onChange={async (e) => {
          if (e.target.files && e.target.files.length > 0) {
            await handleLoadReadOnlyFiles(e.target.files);
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* Mobile sidebar backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Desktop Slim Rail Spacer (keeps content stable while sidebar expands smoothly on hover) */}
      <div className="hidden lg:block w-[60px] shrink-0" aria-hidden="true" />

      {/* Auto-Expand Hover Sidebar Navigation (always collapsed at 60px until pointer hovers) */}
      <aside
        onMouseEnter={handleSidebarMouseEnter}
        onMouseLeave={handleSidebarMouseLeave}
        className={`fixed inset-y-0 left-0 z-40 w-[248px] bg-[#F1F5F9] border-r border-slate-200 flex flex-col justify-between overflow-hidden transition-[width,transform,box-shadow] duration-200 ease-out lg:translate-x-0 ${
          sidebarHovered ? 'lg:w-[248px] lg:shadow-xl' : 'lg:w-[60px]'
        } ${mobileMenuOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'}`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          <div className="h-16 px-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#0F766E] text-white font-bold text-xs flex items-center justify-center shrink-0">
                CL
              </div>
              <span
                className={`text-base font-bold tracking-tight text-slate-900 whitespace-nowrap transition-opacity duration-150 ${
                  sidebarHovered || mobileMenuOpen ? 'opacity-100' : 'lg:opacity-0'
                }`}
              >
                CajaLocal
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
              aria-label="Cerrar menú"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav
            className="px-2.5 py-3 space-y-0.5 overflow-y-auto overflow-x-hidden flex-1"
            aria-label="Secciones principales"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => {
                    setActiveSection(item.id);
                    setMobileMenuOpen(false);
                    collapseSidebarNow();
                  }}
                  className={`w-full px-3 py-2.5 rounded-lg text-xs font-medium flex items-center gap-3 transition-colors text-left whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-white text-[#0F766E] shadow-xs border border-slate-200/80'
                      : 'text-slate-700 hover:bg-white/60 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#0F766E]' : 'text-slate-500'
                    }`}
                  />
                  <span
                    className={`truncate transition-opacity duration-150 ${
                      sidebarHovered || mobileMenuOpen ? 'opacity-100' : 'lg:opacity-0'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer: Compact icon when collapsed, full controls when expanded */}
        <div className="p-2.5 border-t border-slate-200 shrink-0">
          {sidebarHovered || mobileMenuOpen ? (
            <div className="p-1.5 space-y-2.5">
              <div className="text-xs text-slate-600 space-y-0.5">
                <p className="font-semibold text-slate-900 truncate">{workspaceLabel}</p>
                <p className="text-[11px] text-slate-500 leading-snug">{portalLabel}</p>
              </div>

              <PWAInstallButton fullWidth />

              {connectionMode === 'readonly' ? (
                <button
                  type="button"
                  onClick={() => readOnlyReuploadRef.current?.click()}
                  className="w-full py-2 px-3 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>Cargar otros CSV</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={handleSwitchPortal}
                className="w-full py-2 px-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {connectionMode === 'readonly' ? 'Salir de Solo Lectura' : 'Cambiar portal'}
                </span>
              </button>
            </div>
          ) : (
            <div className="hidden lg:flex flex-col items-center gap-1.5 py-1">
              <button
                type="button"
                onClick={handleSwitchPortal}
                title={connectionMode === 'readonly' ? 'Salir de Solo Lectura' : 'Cambiar portal'}
                aria-label={
                  connectionMode === 'readonly' ? 'Salir de Solo Lectura' : 'Cambiar portal'
                }
                className="w-10 h-10 bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-slate-900 rounded-lg transition-colors flex items-center justify-center cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean 1-Row Top Bar (Breadcrumb left, 1 primary contextual CTA right) */}
        <header className="h-16 bg-white border-b border-slate-200 px-5 lg:px-8 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              aria-label="Abrir navegación"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                {isDailyPortal ? 'Operación Diaria' : 'Histórico 30 días'}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{activeNavMeta.label}</h1>
            </div>
          </div>

          <div className="shrink-0">
            {portalRole === 'history' && connectionMode !== 'readonly' ? (
              managerUnlocked ? (
                <button
                  type="button"
                  onClick={() => {
                    setManagerUnlocked(false);
                    pushToast('info', 'Edición bloqueada', 'Volviste a consulta de solo lectura.');
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Bloquear edición</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setUnlockError(null);
                    setUnlockPwdInput('');
                    setShowUnlockModal(true);
                  }}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Desbloquear Gerencia</span>
                </button>
              )
            ) : canEdit && activeSection !== 'ventas' ? (
              <button
                type="button"
                onClick={() => setActiveSection('ventas')}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D665F] rounded-lg shadow-xs transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>Nueva venta</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSwitchPortal}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {connectionMode === 'readonly' ? 'Cerrar reportes' : 'Cambiar portal'}
              </button>
            )}
          </div>
        </header>

        {/* Multi-tab warning banner (offline BroadcastChannel guard) */}
        {duplicateTabDetected && (
          <div
            role="alert"
            className="bg-amber-50 border-b border-amber-200 px-5 lg:px-8 py-2.5 flex items-center gap-2.5 text-xs text-amber-900"
          >
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>CajaLocal está abierta en otra pestaña.</strong> Trabaja solo en una pestaña a
              la vez para evitar que los archivos CSV se sobrescriban entre sí.
            </span>
          </div>
        )}

        {/* Workspace Toolbar: Portal Scope & Date Selector (below header, never crowding top bar) */}
        <div className="bg-white/70 border-b border-slate-200 px-5 lg:px-8 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            {connectionMode === 'readonly' ? (
              <>
                <Eye className="w-3.5 h-3.5 text-slate-500" />
                <span className="font-medium text-slate-800">Modo Solo Lectura</span>
                <span aria-hidden="true">·</span>
                <span>Los formularios de registro y anulación están deshabilitados.</span>
              </>
            ) : isDailyPortal ? (
              hasOpenShift ? (
                <>
                  <Calendar className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  <span className="font-semibold text-slate-900">
                    Turno abierto: {formatDateHuman(activeShiftDate)}
                  </span>
                  <span aria-hidden="true">·</span>
                  {isOvernightShift ? (
                    <span className="font-medium text-amber-800">
                      Continuando tras medianoche · no cambia de fecha hasta cerrar turno
                    </span>
                  ) : (
                    <span>
                      {dataset.config.turnoActivoAbiertoEn
                        ? `Abierto ${dataset.config.turnoActivoAbiertoEn} · `
                        : ''}
                      protegido ante cambio de medianoche o reinicio
                    </span>
                  )}
                </>
              ) : (
                <>
                  <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="font-medium text-slate-800">
                    Turno cerrado · {formatDateHuman(todayIso)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Abre un turno para fijar la jornada aunque pase la medianoche o se apague el equipo.
                  </span>
                </>
              )
            ) : managerUnlocked ? (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E]" />
                <span className="font-medium text-slate-800">Gerencia desbloqueada</span>
                <span aria-hidden="true">·</span>
                <span>Consulta y edición habilitadas sobre el historial.</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 text-slate-500" />
                <span className="font-medium text-slate-800">
                  Consulta histórica (Solo lectura)
                </span>
                <span aria-hidden="true">·</span>
                <span>Desbloquea con clave de Gerencia para editar o anular registros.</span>
              </>
            )}
          </div>

          {/* Shift Open / Close Actions (Daily Portal) */}
          {isDailyPortal && canEdit && (
            <div className="flex items-center gap-2 shrink-0">
              {hasOpenShift ? (
                <button
                  type="button"
                  onClick={() => setShowCloseShiftModal(true)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>Cerrar turno</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowOpenShiftModal(true)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D665F] rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Abrir turno</span>
                </button>
              )}
            </div>
          )}

          {/* Date Selector (ONLY available in History / Read-Only portal — blocked in Daily portal!) */}
          {!isDailyPortal && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setHistoryScope('CONSOLIDADO_30D')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    historyScope === 'CONSOLIDADO_30D'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Últimos 30 días
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryScope('CONSOLIDADO_TODO')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    historyScope === 'CONSOLIDADO_TODO'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todo histórico
                </button>
              </div>

              <select
                value={
                  historyScope === 'CONSOLIDADO_30D' || historyScope === 'CONSOLIDADO_TODO'
                    ? ''
                    : historyScope
                }
                onChange={(e) => {
                  if (e.target.value) setHistoryScope(e.target.value);
                }}
                aria-label="Seleccionar día específico"
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                <option value="">Ver día específico...</option>
                {(historyScope === 'CONSOLIDADO_TODO' ? availableDates : last30Dates).map(
                  (dateStr) => (
                    <option key={dateStr} value={dateStr}>
                      {dateStr} ({formatDateHuman(dateStr)})
                    </option>
                  )
                )}
              </select>
            </div>
          )}
        </div>

        {/* Section Viewport */}
        <main className="flex-1 p-5 lg:p-8 max-w-[1600px] w-full mx-auto">
          {activeSection === 'resumen' && (
            <OverviewView
              dataset={dataset}
              computed={computed}
              scopeDate={effectiveScopeDate}
              isDailyPortal={isDailyPortal}
              canEdit={canEdit}
              filteredSales={filteredSales}
              filteredPurchases={filteredPurchases}
              filteredMovements={filteredMovements}
              onSaveOpeningCash={handleSaveOpeningCash}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'ventas' && (
            <SalesView
              inventario={computed.inventario}
              sales={filteredSales}
              config={dataset.config}
              activeDate={formActionDate}
              canEdit={canEdit}
              onCreateSale={handleCreateSale}
              onUpdateSaleStatus={handleUpdateSaleStatus}
              onAddCustomCategory={handleAddCustomCategory}
              onQuickRegisterProductFromSale={handleQuickRegisterProductFromSale}
            />
          )}

          {activeSection === 'compras' && (
            <PurchasesView
              inventario={computed.inventario}
              proveedores={dataset.proveedores}
              compras={filteredPurchases}
              config={dataset.config}
              activeDate={formActionDate}
              canEdit={canEdit}
              isManager={canManageConfig}
              onQuickCreateSupplier={handleCreateSupplier}
              onCreatePurchase={handleCreatePurchase}
              onUpdatePurchaseMeta={handleUpdatePurchaseMeta}
              onAnnulPurchase={handleAnnulPurchase}
              onAddCustomCategory={handleAddCustomCategory}
            />
          )}

          {activeSection === 'inventario' && <InventoryView computed={computed} />}

          {activeSection === 'productos' && (
            <ProductsView
              inventario={computed.inventario}
              customCategories={dataset.config.categoriasPersonalizadas ?? []}
              canEdit={canEdit}
              isManager={canManageConfig}
              onCreateProduct={handleCreateProduct}
              onUpdateProduct={handleUpdateProduct}
              onDeleteProduct={handleDeleteProductPermanent}
              onAddCustomCategory={handleAddCustomCategory}
            />
          )}

          {activeSection === 'proveedores' && (
            <SuppliersView
              proveedores={dataset.proveedores}
              compras={dataset.compras}
              canEdit={canEdit}
              isManager={canManageConfig}
              onCreateSupplier={handleCreateSupplier}
              onUpdateSupplier={handleUpdateSupplier}
              onDeleteSupplier={handleDeleteSupplierPermanent}
            />
          )}

          {activeSection === 'caja' && (
            <CashMovementsView
              movimientos={filteredMovements}
              activeDate={formActionDate}
              canEdit={canEdit}
              onCreateDirectMovement={handleCreateDirectMovement}
              onAnnulMovement={handleAnnulMovement}
            />
          )}

          {activeSection === 'configuracion' && (
            <SettingsView
              dataset={dataset}
              connectionMode={connectionMode}
              canManageConfig={canManageConfig}
              onUpdateFinancialRules={handleUpdateFinancialRules}
              onUpdatePasswords={handleUpdatePasswords}
            />
          )}
        </main>
      </div>

      {/* Manager Unlock Modal inside History Portal */}
      {showUnlockModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unlock-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="unlock-modal-title" className="text-base font-semibold text-slate-900">
                Desbloquear permisos de Gerencia
              </h3>
              <button
                type="button"
                onClick={() => setShowUnlockModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUnlockManager} className="p-5 space-y-4">
              <p className="text-sm text-slate-600">
                Ingresa la contraseña de Gerencia para habilitar ediciones, anulaciones en fechas
                anteriores y configuración de reglas financieras.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Contraseña de Gerencia
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    autoFocus
                    value={unlockPwdInput}
                    onChange={(e) => {
                      setUnlockPwdInput(e.target.value);
                      setUnlockError(null);
                    }}
                    placeholder="Ingresa la clave de Gerencia"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
                  />
                </div>
                {unlockError && <p className="mt-1.5 text-xs text-red-600">{unlockError}</p>}
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUnlockModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Desbloquear edición
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <OpenShiftModal
        open={showOpenShiftModal}
        todayIso={todayIso}
        aperturasPorFecha={dataset.config.aperturasPorFecha}
        onCancel={() => setShowOpenShiftModal(false)}
        onConfirmOpen={handleOpenShift}
      />

      <CloseShiftModal
        open={showCloseShiftModal}
        shiftDate={activeShiftDate}
        openedAt={dataset.config.turnoActivoAbiertoEn}
        dataset={dataset}
        shiftSales={filteredSales}
        shiftMovements={filteredMovements}
        onCancel={() => setShowCloseShiftModal(false)}
        onConfirmClose={handleCloseShift}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
