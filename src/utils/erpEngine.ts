import {
  AppConfig,
  ComputedErpState,
  ErpDataset,
  FifoLot,
  ProductInventorySummary,
  ProductMaster,
  PurchaseRecord,
  SaleRecord,
} from '../types/erp';
import { normalizeKey, round2 } from './format';

export function createEmptyConfig(): AppConfig {
  return {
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
}

export function createEmptyDataset(): ErpDataset {
  return {
    config: createEmptyConfig(),
    productos: [],
    proveedores: [],
    compras: [],
    ventas: [],
    movimientos: [],
    lotes: [],
  };
}

/**
 * Deterministic FIFO accounting replay:
 * 1. Builds lots from all confirmed purchases in chronological order (plus any imported base stock when no purchase history exists).
 * 2. Consumes lots strictly oldest-first (FIFO) for all confirmed sales in chronological order.
 * 3. Computes exact remaining lot quantities, inventory valuation at FIFO cost and at sale price,
 *    sale COGS/gross margin, and global cash balance.
 */
export function computeErpState(dataset: ErpDataset): ComputedErpState {
  // Map of normalized product name -> ProductMaster
  const productMap = new Map<string, ProductMaster>();
  for (const p of dataset.productos) {
    productMap.set(normalizeKey(p.nombre), { ...p });
  }

  // Ensure any product referenced in confirmed purchases exists in productMap
  const sortedCompras = [...dataset.compras].sort((a, b) =>
    `${a.fecha} ${a.hora} ${a.idCompra}`.localeCompare(`${b.fecha} ${b.hora} ${b.idCompra}`)
  );

  for (const c of sortedCompras) {
    if (c.estado === 'Anulada') continue;
    for (const item of c.items) {
      const key = normalizeKey(item.producto);
      const existing = productMap.get(key);
      if (!existing) {
        productMap.set(key, {
          nombre: item.producto,
          codigoBarras: item.codigoBarras || '',
          categoria: item.categoria || 'General',
          unidad: item.unidad || 'Und',
          estado: 'Activo',
          precioVenta: item.precioVentaAsignado,
          stockMinimo: item.stockMinimo ?? 5,
          fechaUltimaCompra: c.fecha,
        });
      } else {
        if (item.codigoBarras && !existing.codigoBarras) {
          existing.codigoBarras = item.codigoBarras;
        }
        if (!existing.fechaUltimaCompra || c.fecha >= existing.fechaUltimaCompra) {
          existing.fechaUltimaCompra = c.fecha;
        }
      }
    }
  }

  // Build chronological FIFO lots from confirmed purchases
  const lotsByProduct = new Map<string, FifoLot[]>();
  let lotCounter = 1;

  // If a dataset was imported only from estado_actual.csv or lotes_inventario.csv with BASE lots
  const hasAnyPurchase = sortedCompras.some((c) => c.estado !== 'Anulada' && c.items.length > 0);

  if (!hasAnyPurchase && dataset.lotes.length > 0) {
    for (const lot of dataset.lotes) {
      const key = normalizeKey(lot.producto);
      const list = lotsByProduct.get(key) || [];
      list.push({ ...lot });
      lotsByProduct.set(key, list);
    }
  } else {
    // Include explicit BASE imported lots if present
    for (const lot of dataset.lotes) {
      if (lot.idCompra === 'BASE') {
        const key = normalizeKey(lot.producto);
        const list = lotsByProduct.get(key) || [];
        list.push({ ...lot, cantidadRestante: lot.cantidadInicial });
        lotsByProduct.set(key, list);
      }
    }

    // Also create BASE lot if product has stockBaseImportado and no purchase/lot exists for it
    if (!hasAnyPurchase) {
      for (const [key, prod] of productMap.entries()) {
        if ((prod.stockBaseImportado ?? 0) > 0 && !lotsByProduct.has(key)) {
          lotsByProduct.set(key, [
            {
              idLote: `LOT-BASE-${String(lotCounter++).padStart(4, '0')}`,
              idCompra: 'BASE',
              producto: prod.nombre,
              fechaCompra: prod.fechaUltimaCompra || '',
              cantidadInicial: prod.stockBaseImportado!,
              cantidadRestante: prod.stockBaseImportado!,
              costoUnitario: prod.costoBaseImportado ?? 0,
              precioVentaLote: prod.precioVenta,
            },
          ]);
        }
      }
    }

    // Add lots from confirmed purchases
    for (const compra of sortedCompras) {
      if (compra.estado === 'Anulada') continue;
      for (const item of compra.items) {
        const key = normalizeKey(item.producto);
        const list = lotsByProduct.get(key) || [];
        list.push({
          idLote: `LOT-${compra.fecha.replace(/-/g, '')}-${String(lotCounter++).padStart(4, '0')}`,
          idCompra: compra.idCompra,
          producto: item.producto,
          fechaCompra: compra.fecha,
          cantidadInicial: item.cantidad,
          cantidadRestante: item.cantidad,
          costoUnitario: round2(item.costoUnitario),
          precioVentaLote: round2(item.precioVentaAsignado),
        });
        lotsByProduct.set(key, list);
      }
    }
  }

  // Also handle standalone legacy movimientos_YYYY-MM-DD.csv if imported without compras/ventas tables
  const hasStructuredSalesOrPurchases = dataset.compras.length > 0 || dataset.ventas.length > 0;
  if (!hasStructuredSalesOrPurchases && dataset.movimientos.length > 0) {
    const sortedMovs = [...dataset.movimientos].sort((a, b) =>
      `${a.fecha} ${a.hora} ${a.id}`.localeCompare(`${b.fecha} ${b.hora} ${b.id}`)
    );
    for (const m of sortedMovs) {
      if (m.anulado) continue;
      if (m.tipo === 'Compra') {
        const key = normalizeKey(m.productoConcepto);
        if (!productMap.has(key)) {
          productMap.set(key, {
            nombre: m.productoConcepto,
            codigoBarras: '',
            categoria: 'General',
            unidad: 'Und',
            estado: 'Activo',
            precioVenta: round2(m.precioUnitario * (1 + dataset.config.margenSugeridoPct / 100)),
            stockMinimo: 5,
            fechaUltimaCompra: m.fecha,
          });
        }
        const list = lotsByProduct.get(key) || [];
        list.push({
          idLote: `LOT-MOV-${String(lotCounter++).padStart(4, '0')}`,
          idCompra: m.id,
          producto: m.productoConcepto,
          fechaCompra: m.fecha,
          cantidadInicial: m.cantidad,
          cantidadRestante: m.cantidad,
          costoUnitario: round2(m.precioUnitario),
          precioVentaLote: round2(m.precioUnitario * (1 + dataset.config.margenSugeridoPct / 100)),
        });
        lotsByProduct.set(key, list);
      } else if (m.tipo === 'Venta') {
        const key = normalizeKey(m.productoConcepto);
        const list = lotsByProduct.get(key) || [];
        let remainingToDeduct = m.cantidad;
        for (const lot of list) {
          if (remainingToDeduct <= 0) break;
          const take = Math.min(lot.cantidadRestante, remainingToDeduct);
          lot.cantidadRestante = round2(lot.cantidadRestante - take);
          remainingToDeduct = round2(remainingToDeduct - take);
        }
      }
    }
  }

  // Consume FIFO lots chronologically for all Confirmed sales
  const sortedVentas = [...dataset.ventas].sort((a, b) =>
    `${a.fecha} ${a.hora} ${a.idVenta}`.localeCompare(`${b.fecha} ${b.hora} ${b.idVenta}`)
  );

  const ventasConFifo: SaleRecord[] = sortedVentas.map((venta) => {
    if (venta.estado !== 'Confirmada') {
      return { ...venta };
    }

    let ventaCostoFifo = 0;
    const updatedItems = venta.items.map((item) => {
      const key = normalizeKey(item.producto);
      const list = lotsByProduct.get(key) || [];
      let toConsume = item.cantidad;
      let itemCostTotal = 0;

      for (const lot of list) {
        if (toConsume <= 0) break;
        if (lot.cantidadRestante <= 0) continue;
        const take = Math.min(lot.cantidadRestante, toConsume);
        lot.cantidadRestante = round2(lot.cantidadRestante - take);
        itemCostTotal += take * lot.costoUnitario;
        toConsume = round2(toConsume - take);
      }

      const costoTotalRounded = round2(itemCostTotal);
      const costoUnitarioRounded =
        item.cantidad > 0 ? round2(costoTotalRounded / item.cantidad) : 0;
      ventaCostoFifo += costoTotalRounded;

      return {
        ...item,
        costoUnitarioFifo: costoUnitarioRounded,
        costoTotalFifo: costoTotalRounded,
      };
    });

    const costoFifoTotal = round2(ventaCostoFifo);
    const utilidadBruta = round2(venta.subtotal - costoFifoTotal);

    return {
      ...venta,
      items: updatedItems,
      costoFifoTotal,
      utilidadBruta,
    };
  });

  // Collect all lots and compute per-product inventory summaries
  const lotesActuales: FifoLot[] = [];
  const inventario: ProductInventorySummary[] = [];

  for (const [key, prod] of productMap.entries()) {
    const productLots = lotsByProduct.get(key) || [];
    lotesActuales.push(...productLots);

    const activeLots = productLots.filter((l) => l.cantidadRestante > 0);
    const stockActual = round2(
      activeLots.reduce((acc, l) => acc + l.cantidadRestante, 0)
    );
    const valorInventarioCosto = round2(
      activeLots.reduce((acc, l) => acc + l.cantidadRestante * l.costoUnitario, 0)
    );
    const costoUnitarioPromedio =
      stockActual > 0 ? round2(valorInventarioCosto / stockActual) : 0;
    const ultimoLote = productLots[productLots.length - 1];
    const ultimoCostoCompra = ultimoLote ? ultimoLote.costoUnitario : prod.costoBaseImportado ?? 0;
    const valorInventarioVenta = round2(stockActual * prod.precioVenta);

    const alertaStock: 'Agotado' | 'Bajo' | 'Óptimo' =
      stockActual <= 0 ? 'Agotado' : stockActual <= prod.stockMinimo ? 'Bajo' : 'Óptimo';

    inventario.push({
      ...prod,
      stockActual,
      costoUnitarioPromedio,
      ultimoCostoCompra,
      valorInventarioCosto,
      valorInventarioVenta,
      lotesActivos: activeLots,
      alertaStock,
    });
  }

  inventario.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  // Compute global cash balance from base + opening cash (earliest declared) + all active cash movements
  const activeMovs = dataset.movimientos.filter((m) => !m.anulado);
  const netMovs = activeMovs.reduce((sum, m) => {
    if (m.tipo === 'Venta' || m.tipo === 'Ingreso') return sum + m.total;
    if (m.tipo === 'Compra' || m.tipo === 'Egreso') return sum - m.total;
    return sum;
  }, 0);

  const aperturaEntries = Object.entries(dataset.config.aperturasPorFecha).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  const aperturaBase = aperturaEntries.length > 0 ? aperturaEntries[0][1] : 0;
  const saldoCajaGlobal = round2(dataset.config.saldoCajaBaseImportado + aperturaBase + netMovs);

  const valorTotalInventarioCosto = round2(
    inventario.reduce((acc, p) => acc + p.valorInventarioCosto, 0)
  );
  const valorTotalInventarioVenta = round2(
    inventario.reduce((acc, p) => acc + p.valorInventarioVenta, 0)
  );
  const stockTotalUnidades = round2(
    inventario.reduce((acc, p) => acc + p.stockActual, 0)
  );

  return {
    inventario,
    lotesActuales,
    ventasConFifo,
    saldoCajaGlobal,
    valorTotalInventarioCosto,
    valorTotalInventarioVenta,
    stockTotalUnidades,
    productosActivos: inventario.filter((p) => p.estado === 'Activo').length,
    productosInactivos: inventario.filter((p) => p.estado === 'Inactivo').length,
    productosStockBajo: inventario.filter((p) => p.alertaStock === 'Bajo').length,
    productosAgotados: inventario.filter((p) => p.alertaStock === 'Agotado').length,
  };
}

/**
 * Validates whether annulling a specific purchase would cause any product's stock to go negative.
 */
export function canAnnulPurchase(
  dataset: ErpDataset,
  idCompra: string
): { allowed: boolean; reason?: string } {
  const target = dataset.compras.find((c) => c.idCompra === idCompra);
  if (!target) return { allowed: false, reason: 'No se encontró la compra.' };
  if (target.estado === 'Anulada') return { allowed: false, reason: 'La compra ya está anulada.' };

  const current = computeErpState(dataset);
  const currentStockMap = new Map(
    current.inventario.map((p) => [normalizeKey(p.nombre), p.stockActual])
  );

  for (const item of target.items) {
    const avail = currentStockMap.get(normalizeKey(item.producto)) ?? 0;
    if (avail < item.cantidad) {
      return {
        allowed: false,
        reason: `No se puede anular: "${item.producto}" tiene solo ${avail} en stock y esta compra ingresó ${item.cantidad} unidades (ya hubo ventas de ese stock).`,
      };
    }
  }

  return { allowed: true };
}

export function generateNextId(prefix: string, fecha: string, existingIds: string[]): string {
  const datePart = fecha.replace(/-/g, '');
  const fullPrefix = `${prefix}-${datePart}-`;
  let maxSeq = 0;
  for (const id of existingIds) {
    if (id.startsWith(fullPrefix)) {
      const seq = parseInt(id.slice(fullPrefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${fullPrefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function generateNextSupplierId(existingIds: string[]): string {
  let maxSeq = 0;
  for (const id of existingIds) {
    const match = /^PROV-(\d+)$/i.exec(id);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `PROV-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function getAllAvailableDates(dataset: ErpDataset, todayIso: string): string[] {
  const dateSet = new Set<string>([todayIso]);
  dataset.movimientos.forEach((m) => m.fecha && dateSet.add(m.fecha));
  dataset.compras.forEach((c) => c.fecha && dateSet.add(c.fecha));
  dataset.ventas.forEach((v) => v.fecha && dateSet.add(v.fecha));
  Object.keys(dataset.config.aperturasPorFecha).forEach((d) => dateSet.add(d));
  return Array.from(dateSet).sort((a, b) => b.localeCompare(a));
}

export function computeCashForDate(
  dataset: ErpDataset,
  fecha: string
): {
  apertura: number;
  ingresos: number;
  egresos: number;
  saldoDia: number;
} {
  const apertura = dataset.config.aperturasPorFecha[fecha] ?? 0;
  const dayMovs = dataset.movimientos.filter((m) => m.fecha === fecha && !m.anulado);
  let ingresos = 0;
  let egresos = 0;
  for (const m of dayMovs) {
    if (m.tipo === 'Venta' || m.tipo === 'Ingreso') ingresos += m.total;
    if (m.tipo === 'Compra' || m.tipo === 'Egreso') egresos += m.total;
  }
  return {
    apertura: round2(apertura),
    ingresos: round2(ingresos),
    egresos: round2(egresos),
    saldoDia: round2(apertura + ingresos - egresos),
  };
}

export function findPurchaseById(
  compras: PurchaseRecord[],
  idCompra: string
): PurchaseRecord | undefined {
  return compras.find((c) => c.idCompra === idCompra);
}
