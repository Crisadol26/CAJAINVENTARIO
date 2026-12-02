import {
  AppConfig,
  CashMovement,
  CashMovementType,
  FifoLot,
  ProductInventorySummary,
  ProductMaster,
  PurchaseItem,
  PurchaseRecord,
  SaleItem,
  SaleRecord,
  SupplierRecord,
} from '../types/erp';
import { round2 } from './format';

const UTF8_BOM = '\uFEFF';

export function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers: string[], rows: Array<Array<string | number | boolean>>): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return UTF8_BOM + lines.join('\r\n') + '\r\n';
}

export function parseCsv(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function toNum(val: string | undefined, fallback = 0): number {
  if (!val) return fallback;
  const cleaned = val.replace(/S\/|\s|,/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function mapRowsToObjects(rows: string[][]): Array<Record<string, string>> {
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (r[idx] ?? '').trim();
    });
    return obj;
  });
}

/* ==================== 1. movimientos_YYYY-MM-DD.csv ==================== */
// Exact 9-column schema requested:
// ID, Fecha, Hora, Tipo, Producto_Concepto, Cantidad, Precio_Unitario, Total, Notas

export function serializeMovimientosCsv(movimientos: CashMovement[]): string {
  const headers = [
    'ID',
    'Fecha',
    'Hora',
    'Tipo',
    'Producto_Concepto',
    'Cantidad',
    'Precio_Unitario',
    'Total',
    'Notas',
  ];
  const rows = movimientos.map((m) => [
    m.id,
    m.fecha,
    m.hora,
    m.tipo,
    m.productoConcepto,
    m.cantidad,
    round2(m.precioUnitario).toFixed(2),
    round2(m.total).toFixed(2),
    m.notas,
  ]);
  return buildCsv(headers, rows);
}

export function parseMovimientosCsv(rawText: string, fallbackDate = ''): CashMovement[] {
  const objects = mapRowsToObjects(parseCsv(rawText));
  const validTypes: CashMovementType[] = ['Venta', 'Compra', 'Ingreso', 'Egreso'];
  return objects
    .filter((o) => o.ID || o.Producto_Concepto)
    .map((o, idx) => {
      const rawType = o.Tipo as CashMovementType;
      const tipo: CashMovementType = validTypes.includes(rawType) ? rawType : 'Ingreso';
      const notas = o.Notas || '';
      const estadoCol = (o.Estado || '').toUpperCase();
      const anulado =
        notas.toUpperCase().startsWith('[ANULADO]') ||
        notas.toUpperCase().startsWith('[DEVUELTO]') ||
        estadoCol === 'ANULADO' ||
        estadoCol === 'DEVUELTO';

      const cantidad = toNum(o.Cantidad, 1);
      const precioUnitario = round2(toNum(o.Precio_Unitario, 0));
      const total = round2(toNum(o.Total, cantidad * precioUnitario));

      return {
        id: o.ID || `MOV-IMP-${idx + 1}`,
        fecha: o.Fecha || fallbackDate,
        hora: o.Hora || '00:00:00',
        tipo,
        productoConcepto: o.Producto_Concepto || 'Sin concepto',
        cantidad,
        precioUnitario,
        total,
        notas,
        anulado,
      };
    });
}

/* ==================== 2. estado_actual.csv ==================== */

export function serializeEstadoActualCsv(
  saldoCaja: number,
  inventario: ProductInventorySummary[],
  timestamp: string
): string {
  const headers = [
    'Tipo_Registro',
    'Codigo_Barras',
    'Producto_Concepto',
    'Categoria',
    'Unidad',
    'Estado',
    'Stock_Disponible',
    'Costo_Unitario_FIFO',
    'Precio_Venta',
    'Valor_Inventario_Costo',
    'Valor_Inventario_Venta',
    'Stock_Minimo',
    'Fecha_Ultima_Compra',
    'Ultima_Actualizacion',
  ];

  const rows: Array<Array<string | number>> = [
    [
      'CAJA',
      '',
      'Saldo Total en Caja (S/)',
      'Tesorería',
      'S/',
      'Activo',
      round2(saldoCaja).toFixed(2),
      '0.00',
      '0.00',
      round2(saldoCaja).toFixed(2),
      '0.00',
      '0',
      '',
      timestamp,
    ],
    ...inventario.map((p) => [
      'PRODUCTO',
      p.codigoBarras || '',
      p.nombre,
      p.categoria,
      p.unidad,
      p.estado,
      p.stockActual,
      round2(p.costoUnitarioPromedio).toFixed(2),
      round2(p.precioVenta).toFixed(2),
      round2(p.valorInventarioCosto).toFixed(2),
      round2(p.valorInventarioVenta).toFixed(2),
      p.stockMinimo,
      p.fechaUltimaCompra,
      timestamp,
    ]),
  ];

  return buildCsv(headers, rows);
}

export function parseEstadoActualCsv(rawText: string): {
  saldoCaja: number | null;
  productos: ProductMaster[];
} {
  const objects = mapRowsToObjects(parseCsv(rawText));
  let saldoCaja: number | null = null;
  const productos: ProductMaster[] = [];

  for (const o of objects) {
    const tipo = (o.Tipo_Registro || '').toUpperCase();
    const nombre = o.Producto_Concepto || o.Producto || '';
    if (tipo === 'CAJA' || nombre.toUpperCase().includes('SALDO TOTAL EN CAJA')) {
      saldoCaja = round2(toNum(o.Stock_Disponible || o.Valor_Inventario_Costo || o.Saldo, 0));
      continue;
    }
    if (!nombre) continue;

    productos.push({
      nombre,
      codigoBarras: o.Codigo_Barras || '',
      categoria: o.Categoria || 'General',
      unidad: o.Unidad || 'Und',
      estado: o.Estado === 'Inactivo' ? 'Inactivo' : 'Activo',
      precioVenta: round2(toNum(o.Precio_Venta || o.Precio_Sugerido, 0)),
      stockMinimo: Math.max(0, toNum(o.Stock_Minimo, 5)),
      fechaUltimaCompra: o.Fecha_Ultima_Compra || '',
      stockBaseImportado: Math.max(0, toNum(o.Stock_Disponible, 0)),
      costoBaseImportado: round2(toNum(o.Costo_Unitario_FIFO, 0)),
    });
  }

  return { saldoCaja, productos };
}

/* ==================== 3. lotes_inventario.csv ==================== */

export function serializeLotesCsv(lotes: FifoLot[]): string {
  const headers = [
    'ID_Lote',
    'ID_Compra',
    'Producto',
    'Fecha_Compra',
    'Cantidad_Inicial',
    'Cantidad_Restante',
    'Costo_Unitario',
    'Precio_Venta_Lote',
  ];
  const rows = lotes.map((l) => [
    l.idLote,
    l.idCompra,
    l.producto,
    l.fechaCompra,
    l.cantidadInicial,
    l.cantidadRestante,
    round2(l.costoUnitario).toFixed(2),
    round2(l.precioVentaLote).toFixed(2),
  ]);
  return buildCsv(headers, rows);
}

export function parseLotesCsv(rawText: string): FifoLot[] {
  const objects = mapRowsToObjects(parseCsv(rawText));
  return objects
    .filter((o) => o.Producto)
    .map((o, idx) => ({
      idLote: o.ID_Lote || `LOT-IMP-${idx + 1}`,
      idCompra: o.ID_Compra || 'BASE',
      producto: o.Producto,
      fechaCompra: o.Fecha_Compra || '',
      cantidadInicial: toNum(o.Cantidad_Inicial, 0),
      cantidadRestante: toNum(o.Cantidad_Restante, 0),
      costoUnitario: round2(toNum(o.Costo_Unitario, 0)),
      precioVentaLote: round2(toNum(o.Precio_Venta_Lote, 0)),
    }));
}

/* ==================== 4. proveedores.csv ==================== */

export function serializeProveedoresCsv(proveedores: SupplierRecord[]): string {
  const headers = ['ID_Proveedor', 'RUC_DNI', 'Razon_Social', 'Estado', 'Fecha_Creacion'];
  const rows = proveedores.map((p) => [
    p.id,
    p.rucDni,
    p.razonSocial,
    p.estado,
    p.fechaCreacion,
  ]);
  return buildCsv(headers, rows);
}

export function parseProveedoresCsv(rawText: string): SupplierRecord[] {
  const objects = mapRowsToObjects(parseCsv(rawText));
  return objects
    .filter((o) => o.Razon_Social || o.ID_Proveedor)
    .map((o, idx) => ({
      id: o.ID_Proveedor || `PROV-${String(idx + 1).padStart(4, '0')}`,
      rucDni: o.RUC_DNI || '',
      razonSocial: o.Razon_Social || 'Sin razón social',
      estado: o.Estado === 'Inactivo' ? 'Inactivo' : 'Activo',
      fechaCreacion: o.Fecha_Creacion || '',
    }));
}

/* ==================== 5. compras_YYYY-MM-DD.csv & compras_detalle_YYYY-MM-DD.csv ==================== */

export function serializeComprasCsv(compras: PurchaseRecord[]): string {
  const headers = [
    'ID_Compra',
    'Fecha',
    'Hora',
    'Tipo_Comprobante',
    'Serie',
    'Numero',
    'ID_Proveedor',
    'Proveedor',
    'Tipo_Compra',
    'Incluye_IGV',
    'Subtotal',
    'IGV',
    'Total',
    'Estado',
    'Notas',
  ];
  const rows = compras.map((c) => [
    c.idCompra,
    c.fecha,
    c.hora,
    c.tipoComprobante,
    c.serie,
    c.numero,
    c.idProveedor,
    c.proveedorNombre,
    c.tipoCompra,
    c.incluyeIgv ? 'SI' : 'NO',
    round2(c.subtotal).toFixed(2),
    round2(c.igv).toFixed(2),
    round2(c.total).toFixed(2),
    c.estado,
    c.notas,
  ]);
  return buildCsv(headers, rows);
}

export function parseComprasCsv(rawText: string, fallbackDate = ''): PurchaseRecord[] {
  const objects = mapRowsToObjects(parseCsv(rawText));
  return objects
    .filter((o) => o.ID_Compra)
    .map((o) => ({
      idCompra: o.ID_Compra,
      fecha: o.Fecha || fallbackDate,
      hora: o.Hora || '00:00:00',
      tipoComprobante:
        o.Tipo_Comprobante === 'Boleta' || o.Tipo_Comprobante === 'Nota'
          ? o.Tipo_Comprobante
          : 'Factura',
      serie: o.Serie || '',
      numero: o.Numero || '',
      idProveedor: o.ID_Proveedor || '',
      proveedorNombre: o.Proveedor || '',
      tipoCompra: o.Tipo_Compra === 'Crédito' ? 'Crédito' : 'Contado',
      incluyeIgv: o.Incluye_IGV === 'SI' || o.Incluye_IGV === 'true',
      subtotal: round2(toNum(o.Subtotal, 0)),
      igv: round2(toNum(o.IGV, 0)),
      total: round2(toNum(o.Total, 0)),
      estado: o.Estado === 'Anulada' ? 'Anulada' : 'Confirmada',
      notas: o.Notas || '',
      items: [],
    }));
}

export function serializeComprasDetalleCsv(items: PurchaseItem[]): string {
  const headers = [
    'ID_Compra',
    'Codigo_Barras',
    'Producto',
    'Categoria',
    'Unidad',
    'Cantidad',
    'Costo_Unitario',
    'Subtotal_Costo',
    'Precio_Venta_Asignado',
    'Stock_Minimo',
  ];
  const rows = items.map((i) => [
    i.idCompra,
    i.codigoBarras || '',
    i.producto,
    i.categoria,
    i.unidad,
    i.cantidad,
    round2(i.costoUnitario).toFixed(2),
    round2(i.subtotalCosto).toFixed(2),
    round2(i.precioVentaAsignado).toFixed(2),
    i.stockMinimo,
  ]);
  return buildCsv(headers, rows);
}

export function parseComprasDetalleCsv(rawText: string): PurchaseItem[] {
  const objects = mapRowsToObjects(parseCsv(rawText));
  return objects
    .filter((o) => o.ID_Compra && o.Producto)
    .map((o) => {
      const cantidad = toNum(o.Cantidad, 0);
      const costoUnitario = round2(toNum(o.Costo_Unitario, 0));
      return {
        idCompra: o.ID_Compra,
        codigoBarras: o.Codigo_Barras || '',
        producto: o.Producto,
        categoria: o.Categoria || 'General',
        unidad: o.Unidad || 'Und',
        cantidad,
        costoUnitario,
        subtotalCosto: round2(toNum(o.Subtotal_Costo, cantidad * costoUnitario)),
        precioVentaAsignado: round2(toNum(o.Precio_Venta_Asignado, 0)),
        stockMinimo: Math.max(0, toNum(o.Stock_Minimo, 5)),
      };
    });
}

/* ==================== 6. ventas_YYYY-MM-DD.csv & ventas_detalle_YYYY-MM-DD.csv ==================== */

export function serializeVentasCsv(ventas: SaleRecord[]): string {
  const headers = [
    'ID_Venta',
    'Fecha',
    'Hora',
    'Metodo_Pago',
    'Subtotal',
    'Recargo_Tarjeta',
    'Total',
    'Costo_FIFO_Total',
    'Utilidad_Bruta',
    'Estado',
    'Notas',
  ];
  const rows = ventas.map((v) => [
    v.idVenta,
    v.fecha,
    v.hora,
    v.metodoPago,
    round2(v.subtotal).toFixed(2),
    round2(v.recargoTarjeta).toFixed(2),
    round2(v.total).toFixed(2),
    round2(v.costoFifoTotal).toFixed(2),
    round2(v.utilidadBruta).toFixed(2),
    v.estado,
    v.notas,
  ]);
  return buildCsv(headers, rows);
}

export function parseVentasCsv(rawText: string, fallbackDate = ''): SaleRecord[] {
  const objects = mapRowsToObjects(parseCsv(rawText));
  return objects
    .filter((o) => o.ID_Venta)
    .map((o) => ({
      idVenta: o.ID_Venta,
      fecha: o.Fecha || fallbackDate,
      hora: o.Hora || '00:00:00',
      metodoPago:
        o.Metodo_Pago === 'Yape' || o.Metodo_Pago === 'Plin' || o.Metodo_Pago === 'Tarjeta'
          ? o.Metodo_Pago
          : 'Efectivo',
      subtotal: round2(toNum(o.Subtotal, 0)),
      recargoTarjeta: round2(toNum(o.Recargo_Tarjeta, 0)),
      total: round2(toNum(o.Total, 0)),
      costoFifoTotal: round2(toNum(o.Costo_FIFO_Total, 0)),
      utilidadBruta: round2(toNum(o.Utilidad_Bruta, 0)),
      estado:
        o.Estado === 'Devuelta' || o.Estado === 'Anulada' ? o.Estado : 'Confirmada',
      notas: o.Notas || '',
      items: [],
    }));
}

export function serializeVentasDetalleCsv(items: SaleItem[]): string {
  const headers = [
    'ID_Venta',
    'Producto',
    'Cantidad',
    'Precio_Unitario',
    'Subtotal',
    'Costo_Unitario_FIFO',
    'Costo_Total_FIFO',
  ];
  const rows = items.map((i) => [
    i.idVenta,
    i.producto,
    i.cantidad,
    round2(i.precioUnitario).toFixed(2),
    round2(i.subtotal).toFixed(2),
    round2(i.costoUnitarioFifo).toFixed(2),
    round2(i.costoTotalFifo).toFixed(2),
  ]);
  return buildCsv(headers, rows);
}

export function parseVentasDetalleCsv(rawText: string): SaleItem[] {
  const objects = mapRowsToObjects(parseCsv(rawText));
  return objects
    .filter((o) => o.ID_Venta && o.Producto)
    .map((o) => {
      const cantidad = toNum(o.Cantidad, 0);
      const precioUnitario = round2(toNum(o.Precio_Unitario, 0));
      const costoUnitarioFifo = round2(toNum(o.Costo_Unitario_FIFO, 0));
      return {
        idVenta: o.ID_Venta,
        producto: o.Producto,
        cantidad,
        precioUnitario,
        subtotal: round2(toNum(o.Subtotal, cantidad * precioUnitario)),
        costoUnitarioFifo,
        costoTotalFifo: round2(toNum(o.Costo_Total_FIFO, cantidad * costoUnitarioFifo)),
      };
    });
}

/* ==================== 7. configuracion.csv ==================== */

export function serializeConfigCsv(config: AppConfig): string {
  const headers = ['Clave', 'Valor'];
  const rows: Array<Array<string | number>> = [
    ['HASH_CLAVE_DIARIA', config.hashClaveDiaria],
    ['HASH_CLAVE_GERENCIA', config.hashClaveGerencia],
    ['MARGEN_SUGERIDO_PCT', config.margenSugeridoPct],
    ['RECARGO_TARJETA_PCT', config.recargoTarjetaPct],
    ['UMBRAL_RECARGO_TARJETA', round2(config.umbralRecargoTarjeta).toFixed(2)],
    ['SALDO_CAJA_BASE', round2(config.saldoCajaBaseImportado).toFixed(2)],
    ['CATEGORIAS_PERSONALIZADAS', (config.categoriasPersonalizadas ?? []).join('|')],
    ['TURNO_ACTIVO_FECHA', config.turnoActivoFecha ?? ''],
    ['TURNO_ACTIVO_ABIERTO_EN', config.turnoActivoAbiertoEn ?? ''],
  ];

  Object.entries(config.aperturasPorFecha)
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([fecha, monto]) => {
      rows.push([`APERTURA_${fecha}`, round2(monto).toFixed(2)]);
    });

  return buildCsv(headers, rows);
}

export function parseConfigCsv(rawText: string): AppConfig {
  const objects = mapRowsToObjects(parseCsv(rawText));
  const config: AppConfig = {
    hashClaveDiaria: '',
    hashClaveGerencia: '',
    margenSugeridoPct: 30,
    recargoTarjetaPct: 8,
    umbralRecargoTarjeta: 20,
    aperturasPorFecha: {},
    saldoCajaBaseImportado: 0,
    categoriasPersonalizadas: [],
    turnoActivoFecha: '',
    turnoActivoAbiertoEn: '',
  };

  for (const o of objects) {
    const k = o.Clave || '';
    const v = o.Valor || '';
    if (k === 'HASH_CLAVE_DIARIA') config.hashClaveDiaria = v;
    else if (k === 'HASH_CLAVE_GERENCIA') config.hashClaveGerencia = v;
    else if (k === 'MARGEN_SUGERIDO_PCT') config.margenSugeridoPct = toNum(v, 30);
    else if (k === 'RECARGO_TARJETA_PCT') config.recargoTarjetaPct = toNum(v, 8);
    else if (k === 'UMBRAL_RECARGO_TARJETA') config.umbralRecargoTarjeta = round2(toNum(v, 20));
    else if (k === 'SALDO_CAJA_BASE') config.saldoCajaBaseImportado = round2(toNum(v, 0));
    else if (k === 'CATEGORIAS_PERSONALIZADAS') {
      config.categoriasPersonalizadas = v
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
    } else if (k === 'TURNO_ACTIVO_FECHA') {
      config.turnoActivoFecha = v.trim();
    } else if (k === 'TURNO_ACTIVO_ABIERTO_EN') {
      config.turnoActivoAbiertoEn = v.trim();
    } else if (k.startsWith('APERTURA_')) {
      const dateStr = k.replace('APERTURA_', '');
      config.aperturasPorFecha[dateStr] = round2(toNum(v, 0));
    }
  }

  return config;
}
