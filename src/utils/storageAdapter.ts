import {
  CashMovement,
  ErpDataset,
  FifoLot,
  ProductMaster,
  PurchaseItem,
  PurchaseRecord,
  SaleItem,
  SaleRecord,
  SupplierRecord,
} from '../types/erp';
import {
  parseComprasCsv,
  parseComprasDetalleCsv,
  parseConfigCsv,
  parseEstadoActualCsv,
  parseLotesCsv,
  parseMovimientosCsv,
  parseProveedoresCsv,
  parseVentasCsv,
  parseVentasDetalleCsv,
  serializeComprasCsv,
  serializeComprasDetalleCsv,
  serializeConfigCsv,
  serializeEstadoActualCsv,
  serializeLotesCsv,
  serializeMovimientosCsv,
  serializeProveedoresCsv,
  serializeVentasCsv,
  serializeVentasDetalleCsv,
} from './csv';
import { computeErpState, createEmptyConfig, createEmptyDataset } from './erpEngine';
import { getDateDaysAgoIso, getNowTime, getTodayIso, normalizeKey, round2 } from './format';

export interface DirectoryHandleLike {
  name: string;
  values(): AsyncIterableIterator<FileSystemHandleLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
}

interface FileSystemHandleLike {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
}

interface FileHandleLike {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<WritableStreamLike>;
}

interface WritableStreamLike {
  write(data: string | Blob): Promise<void>;
  close(): Promise<void>;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      mode?: 'read' | 'readwrite';
    }) => Promise<DirectoryHandleLike>;
  }
}

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

function parseRawFileMap(fileMap: Map<string, string>): {
  dataset: ErpDataset;
  hasConfig: boolean;
  filesLoaded: number;
} {
  const dataset = createEmptyDataset();
  let hasConfig = false;
  let filesLoaded = 0;

  let importedCajaFromEstado: number | null = null;
  let productosFromEstado: ProductMaster[] = [];
  const comprasMap = new Map<string, PurchaseRecord>();
  const comprasItems: PurchaseItem[] = [];
  const ventasMap = new Map<string, SaleRecord>();
  const ventasItems: SaleItem[] = [];
  const movimientosList: CashMovement[] = [];
  let proveedores: SupplierRecord[] = [];
  let lotes: FifoLot[] = [];

  for (const [rawName, content] of fileMap.entries()) {
    const name = rawName.toLowerCase();
    if (!name.endsWith('.csv')) continue;
    filesLoaded++;

    if (name === 'configuracion.csv') {
      dataset.config = parseConfigCsv(content);
      hasConfig = Boolean(dataset.config.hashClaveDiaria && dataset.config.hashClaveGerencia);
    } else if (name === 'estado_actual.csv') {
      const parsed = parseEstadoActualCsv(content);
      importedCajaFromEstado = parsed.saldoCaja;
      productosFromEstado = parsed.productos;
    } else if (name === 'lotes_inventario.csv') {
      lotes = parseLotesCsv(content);
    } else if (name === 'proveedores.csv') {
      proveedores = parseProveedoresCsv(content);
    } else if (/^movimientos_(\d{4}-\d{2}-\d{2})\.csv$/.test(name)) {
      const match = /^movimientos_(\d{4}-\d{2}-\d{2})\.csv$/.exec(name);
      const fallbackDate = match?.[1] || '';
      movimientosList.push(...parseMovimientosCsv(content, fallbackDate));
    } else if (/^compras_detalle_(\d{4}-\d{2}-\d{2})\.csv$/.test(name)) {
      comprasItems.push(...parseComprasDetalleCsv(content));
    } else if (/^compras_(\d{4}-\d{2}-\d{2})\.csv$/.test(name)) {
      const match = /^compras_(\d{4}-\d{2}-\d{2})\.csv$/.exec(name);
      const parsed = parseComprasCsv(content, match?.[1] || '');
      parsed.forEach((c) => comprasMap.set(c.idCompra, c));
    } else if (/^ventas_detalle_(\d{4}-\d{2}-\d{2})\.csv$/.test(name)) {
      ventasItems.push(...parseVentasDetalleCsv(content));
    } else if (/^ventas_(\d{4}-\d{2}-\d{2})\.csv$/.test(name)) {
      const match = /^ventas_(\d{4}-\d{2}-\d{2})\.csv$/.exec(name);
      const parsed = parseVentasCsv(content, match?.[1] || '');
      parsed.forEach((v) => ventasMap.set(v.idVenta, v));
    }
  }

  // Attach detail items to purchases and sales
  for (const item of comprasItems) {
    const parent = comprasMap.get(item.idCompra);
    if (parent) parent.items.push(item);
  }
  for (const item of ventasItems) {
    const parent = ventasMap.get(item.idVenta);
    if (parent) parent.items.push(item);
  }

  // Merge products from estado_actual.csv and purchase items
  const prodMap = new Map<string, ProductMaster>();
  for (const p of productosFromEstado) {
    prodMap.set(normalizeKey(p.nombre), p);
  }
  for (const c of comprasMap.values()) {
    for (const item of c.items) {
      const k = normalizeKey(item.producto);
      if (!prodMap.has(k)) {
        prodMap.set(k, {
          nombre: item.producto,
          codigoBarras: item.codigoBarras || '',
          categoria: item.categoria || 'General',
          unidad: item.unidad || 'Und',
          estado: 'Activo',
          precioVenta: item.precioVentaAsignado,
          stockMinimo: item.stockMinimo,
          fechaUltimaCompra: c.fecha,
        });
      }
    }
  }

  dataset.productos = Array.from(prodMap.values());
  dataset.proveedores = proveedores;
  dataset.compras = Array.from(comprasMap.values());
  dataset.ventas = Array.from(ventasMap.values());
  dataset.movimientos = movimientosList;
  dataset.lotes = lotes;

  // If estado_actual.csv had a cash balance but there are no movements or configuracion.csv base, preserve it
  if (
    importedCajaFromEstado !== null &&
    dataset.movimientos.length === 0 &&
    dataset.config.saldoCajaBaseImportado === 0 &&
    Object.keys(dataset.config.aperturasPorFecha).length === 0
  ) {
    dataset.config.saldoCajaBaseImportado = importedCajaFromEstado;
  }

  return { dataset, hasConfig, filesLoaded };
}

export async function connectLocalFolder(): Promise<{
  handle: DirectoryHandleLike;
  folderName: string;
  dataset: ErpDataset;
  hasConfig: boolean;
  filesLoaded: number;
}> {
  if (!window.showDirectoryPicker) {
    throw new Error(
      'Tu navegador no soporta File System Access API (showDirectoryPicker). Usa Chrome o Edge de escritorio, o accede mediante Modo Solo Lectura / Sesión Local.'
    );
  }

  const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
  const fileMap = new Map<string, string>();

  for await (const entry of handle.values()) {
    if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.csv') && entry.getFile) {
      const file = await entry.getFile();
      const text = await file.text();
      fileMap.set(entry.name, text);
    }
  }

  const parsed = parseRawFileMap(fileMap);
  return {
    handle,
    folderName: handle.name,
    ...parsed,
  };
}

export async function loadReadOnlyCsvFiles(fileList: FileList | File[]): Promise<{
  dataset: ErpDataset;
  filesLoaded: number;
  fileNames: string[];
}> {
  const files = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith('.csv'));
  const fileMap = new Map<string, string>();

  for (const file of files) {
    const text = await file.text();
    fileMap.set(file.name, text);
  }

  const parsed = parseRawFileMap(fileMap);
  return {
    dataset: parsed.dataset,
    filesLoaded: parsed.filesLoaded,
    fileNames: files.map((f) => f.name),
  };
}

async function writeCsvToDirectory(
  handle: DirectoryHandleLike,
  filename: string,
  content: string
): Promise<void> {
  const fileHandle = await handle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

export function buildAllCsvOutputs(
  dataset: ErpDataset,
  specificDates?: string[]
): Map<string, string> {
  const computed = computeErpState(dataset);
  const nowStamp = `${getTodayIso()} ${getNowTime()}`;
  const outputs = new Map<string, string>();

  // Always serialize master files
  outputs.set(
    'estado_actual.csv',
    serializeEstadoActualCsv(computed.saldoCajaGlobal, computed.inventario, nowStamp)
  );
  outputs.set('lotes_inventario.csv', serializeLotesCsv(computed.lotesActuales));
  outputs.set('proveedores.csv', serializeProveedoresCsv(dataset.proveedores));
  outputs.set('configuracion.csv', serializeConfigCsv(dataset.config));

  // Determine which dates need daily files written
  const dateSet = new Set<string>(specificDates ?? []);
  if (!specificDates || specificDates.length === 0) {
    dataset.movimientos.forEach((m) => m.fecha && dateSet.add(m.fecha));
    dataset.compras.forEach((c) => c.fecha && dateSet.add(c.fecha));
    dataset.ventas.forEach((v) => v.fecha && dateSet.add(v.fecha));
  }

  for (const date of dateSet) {
    const dayMovs = dataset.movimientos.filter((m) => m.fecha === date);
    if (dayMovs.length > 0 || specificDates?.includes(date)) {
      outputs.set(`movimientos_${date}.csv`, serializeMovimientosCsv(dayMovs));
    }

    const dayCompras = dataset.compras.filter((c) => c.fecha === date);
    if (dayCompras.length > 0 || specificDates?.includes(date)) {
      outputs.set(`compras_${date}.csv`, serializeComprasCsv(dayCompras));
      const allCompraItems = dayCompras.flatMap((c) => c.items);
      outputs.set(`compras_detalle_${date}.csv`, serializeComprasDetalleCsv(allCompraItems));
    }

    const dayVentas = computed.ventasConFifo.filter((v) => v.fecha === date);
    if (dayVentas.length > 0 || specificDates?.includes(date)) {
      outputs.set(`ventas_${date}.csv`, serializeVentasCsv(dayVentas));
      const allVentaItems = dayVentas.flatMap((v) => v.items);
      outputs.set(`ventas_detalle_${date}.csv`, serializeVentasDetalleCsv(allVentaItems));
    }
  }

  return outputs;
}

export async function persistDatasetToFolder(
  handle: DirectoryHandleLike,
  dataset: ErpDataset,
  changedDates?: string[]
): Promise<string[]> {
  const outputs = buildAllCsvOutputs(dataset, changedDates);
  const writtenFiles: string[] = [];
  for (const [filename, content] of outputs.entries()) {
    await writeCsvToDirectory(handle, filename, content);
    writtenFiles.push(filename);
  }
  return writtenFiles;
}

export function triggerCsvDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const LOCAL_SESSION_STORAGE_KEY = 'cajalocal_offline_session_v1';

export function saveLocalSessionBackup(dataset: ErpDataset): void {
  try {
    localStorage.setItem(LOCAL_SESSION_STORAGE_KEY, JSON.stringify(dataset));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadLocalSessionBackup(): ErpDataset | null {
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ErpDataset;
    if (!parsed || !parsed.config) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Creates a realistic Peruvian retail dataset demonstrating the exact FIFO scenario
 * (e.g. initial lot at S/ 2.00, sale of 8 units, restock lot at S/ 3.50 -> inventory value S/ 32.00)
 * when the user explicitly chooses to start a guided demo in local session mode.
 */
export function buildGuidedLocalDemoDataset(
  hashClaveDiaria: string,
  hashClaveGerencia: string
): ErpDataset {
  const today = getTodayIso();
  const yesterday = getDateDaysAgoIso(1);
  const threeDaysAgo = getDateDaysAgoIso(3);

  const config = {
    ...createEmptyConfig(),
    hashClaveDiaria,
    hashClaveGerencia,
    margenSugeridoPct: 30,
    recargoTarjetaPct: 8,
    umbralRecargoTarjeta: 20,
    aperturasPorFecha: {
      [threeDaysAgo]: 350,
      [today]: 420,
    },
  };

  const proveedores: SupplierRecord[] = [
    {
      id: 'PROV-0001',
      rucDni: '20548796321',
      razonSocial: 'Distribuidora Andina Mayorista S.A.C.',
      estado: 'Activo',
      fechaCreacion: threeDaysAgo,
    },
    {
      id: 'PROV-0002',
      rucDni: '20601234987',
      razonSocial: 'Importaciones Pacífico Sur E.I.R.L.',
      estado: 'Activo',
      fechaCreacion: yesterday,
    },
  ];

  const compras: PurchaseRecord[] = [
    {
      idCompra: `COMP-${threeDaysAgo.replace(/-/g, '')}-001`,
      fecha: threeDaysAgo,
      hora: '09:15:00',
      tipoComprobante: 'Factura',
      serie: 'F001',
      numero: '004821',
      idProveedor: 'PROV-0001',
      proveedorNombre: 'Distribuidora Andina Mayorista S.A.C.',
      tipoCompra: 'Contado',
      incluyeIgv: true,
      subtotal: round2(132 / 1.18),
      igv: round2(132 - 132 / 1.18),
      total: 132,
      estado: 'Confirmada',
      notas: 'Primer abastecimiento semanal',
      items: [
        {
          idCompra: `COMP-${threeDaysAgo.replace(/-/g, '')}-001`,
          codigoBarras: '7750182001014',
          producto: 'Agua Mineral 625ml',
          categoria: 'Bebidas',
          unidad: 'Und',
          cantidad: 10,
          costoUnitario: 2.0,
          subtotalCosto: 20.0,
          precioVentaAsignado: 2.8,
          stockMinimo: 6,
        },
        {
          idCompra: `COMP-${threeDaysAgo.replace(/-/g, '')}-001`,
          codigoBarras: '7750243002059',
          producto: 'Aceite Vegetal 1L',
          categoria: 'Abarrotes',
          unidad: 'Botella',
          cantidad: 14,
          costoUnitario: 8.0,
          subtotalCosto: 112.0,
          precioVentaAsignado: 10.5,
          stockMinimo: 5,
        },
      ],
    },
    {
      idCompra: `COMP-${today.replace(/-/g, '')}-001`,
      fecha: today,
      hora: '08:40:00',
      tipoComprobante: 'Factura',
      serie: 'F002',
      numero: '001109',
      idProveedor: 'PROV-0002',
      proveedorNombre: 'Importaciones Pacífico Sur E.I.R.L.',
      tipoCompra: 'Contado',
      incluyeIgv: true,
      subtotal: round2(28 / 1.18),
      igv: round2(28 - 28 / 1.18),
      total: 28,
      estado: 'Confirmada',
      notas: 'Reposición con nuevo precio de proveedor',
      items: [
        {
          idCompra: `COMP-${today.replace(/-/g, '')}-001`,
          codigoBarras: '7750182001014',
          producto: 'Agua Mineral 625ml',
          categoria: 'Bebidas',
          unidad: 'Und',
          cantidad: 8,
          costoUnitario: 3.5,
          subtotalCosto: 28.0,
          precioVentaAsignado: 4.6,
          stockMinimo: 6,
        },
      ],
    },
  ];

  const ventas: SaleRecord[] = [
    {
      idVenta: `VENT-${yesterday.replace(/-/g, '')}-001`,
      fecha: yesterday,
      hora: '15:20:00',
      metodoPago: 'Yape',
      subtotal: 43.4,
      recargoTarjeta: 0,
      total: 43.4,
      costoFifoTotal: 32.0,
      utilidadBruta: 11.4,
      estado: 'Confirmada',
      notas: 'Venta mostrador',
      items: [
        {
          idVenta: `VENT-${yesterday.replace(/-/g, '')}-001`,
          producto: 'Agua Mineral 625ml',
          cantidad: 8,
          precioUnitario: 2.8,
          subtotal: 22.4,
          costoUnitarioFifo: 2.0,
          costoTotalFifo: 16.0,
        },
        {
          idVenta: `VENT-${yesterday.replace(/-/g, '')}-001`,
          producto: 'Aceite Vegetal 1L',
          cantidad: 2,
          precioUnitario: 10.5,
          subtotal: 21.0,
          costoUnitarioFifo: 8.0,
          costoTotalFifo: 16.0,
        },
      ],
    },
    {
      idVenta: `VENT-${today.replace(/-/g, '')}-001`,
      fecha: today,
      hora: '10:05:00',
      metodoPago: 'Tarjeta',
      subtotal: 10.5,
      recargoTarjeta: 0.84,
      total: 11.34,
      costoFifoTotal: 8.0,
      utilidadBruta: 2.5,
      estado: 'Confirmada',
      notas: 'Pago con tarjeta (recargo 8% < S/ 20)',
      items: [
        {
          idVenta: `VENT-${today.replace(/-/g, '')}-001`,
          producto: 'Aceite Vegetal 1L',
          cantidad: 1,
          precioUnitario: 10.5,
          subtotal: 10.5,
          costoUnitarioFifo: 8.0,
          costoTotalFifo: 8.0,
        },
      ],
    },
  ];

  const productos: ProductMaster[] = [
    {
      nombre: 'Agua Mineral 625ml',
      codigoBarras: '7750182001014',
      categoria: 'Bebidas',
      unidad: 'Und',
      estado: 'Activo',
      precioVenta: 4.6,
      stockMinimo: 6,
      fechaUltimaCompra: today,
    },
    {
      nombre: 'Aceite Vegetal 1L',
      codigoBarras: '7750243002059',
      categoria: 'Abarrotes',
      unidad: 'Botella',
      estado: 'Activo',
      precioVenta: 10.5,
      stockMinimo: 5,
      fechaUltimaCompra: threeDaysAgo,
    },
  ];

  const movimientos: CashMovement[] = [
    {
      id: `MOV-${threeDaysAgo.replace(/-/g, '')}-001`,
      fecha: threeDaysAgo,
      hora: '09:15:00',
      tipo: 'Compra',
      productoConcepto: `Compra F001-004821 (${proveedores[0].razonSocial})`,
      cantidad: 24,
      precioUnitario: 5.5,
      total: 132.0,
      notas: `Ref: COMP-${threeDaysAgo.replace(/-/g, '')}-001 | Contado`,
      anulado: false,
    },
    {
      id: `MOV-${yesterday.replace(/-/g, '')}-001`,
      fecha: yesterday,
      hora: '15:20:00',
      tipo: 'Venta',
      productoConcepto: `Venta VENT-${yesterday.replace(/-/g, '')}-001 (2 productos)`,
      cantidad: 10,
      precioUnitario: 4.34,
      total: 43.4,
      notas: 'Yape | Venta mostrador',
      anulado: false,
    },
    {
      id: `MOV-${today.replace(/-/g, '')}-001`,
      fecha: today,
      hora: '08:40:00',
      tipo: 'Compra',
      productoConcepto: `Compra F002-001109 (${proveedores[1].razonSocial})`,
      cantidad: 8,
      precioUnitario: 3.5,
      total: 28.0,
      notas: `Ref: COMP-${today.replace(/-/g, '')}-001 | Contado`,
      anulado: false,
    },
    {
      id: `MOV-${today.replace(/-/g, '')}-002`,
      fecha: today,
      hora: '10:05:00',
      tipo: 'Venta',
      productoConcepto: `Venta VENT-${today.replace(/-/g, '')}-001 (1 producto)`,
      cantidad: 1,
      precioUnitario: 10.5,
      total: 10.5,
      notas: `Ref: VENT-${today.replace(/-/g, '')}-001 | Tarjeta | Cobrado cliente S/ 11.34 (Comisión banco S/ 0.84)`,
      anulado: false,
    },
  ];

  return {
    config,
    productos,
    proveedores,
    compras,
    ventas,
    movimientos,
    lotes: [],
  };
}
