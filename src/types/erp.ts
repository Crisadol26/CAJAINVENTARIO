export type WorkspaceConnectionMode =
  | 'disconnected'
  | 'folder'
  | 'readonly'
  | 'local-session';

export type PortalRole = 'none' | 'daily' | 'history';

export type ActiveSection =
  | 'resumen'
  | 'ventas'
  | 'compras'
  | 'inventario'
  | 'productos'
  | 'proveedores'
  | 'caja'
  | 'configuracion';

export type ProductStatus = 'Activo' | 'Inactivo';
export type SupplierStatus = 'Activo' | 'Inactivo';
export type VoucherType = 'Factura' | 'Boleta' | 'Nota';
export type PurchasePaymentType = 'Contado' | 'Crédito';
export type SalePaymentMethod = 'Efectivo' | 'Yape' | 'Plin' | 'Tarjeta';
export type PurchaseStatus = 'Confirmada' | 'Anulada';
export type SaleStatus = 'Confirmada' | 'Devuelta' | 'Anulada';
export type CashMovementType = 'Venta' | 'Compra' | 'Ingreso' | 'Egreso';

export interface ProductMaster {
  nombre: string;
  codigoBarras: string;
  categoria: string;
  unidad: string;
  estado: ProductStatus;
  precioVenta: number;
  stockMinimo: number;
  fechaUltimaCompra: string;
  /** Solo usado si se importa estado_actual.csv sin historial de lotes */
  stockBaseImportado?: number;
  costoBaseImportado?: number;
}

export interface FifoLot {
  idLote: string;
  idCompra: string;
  producto: string;
  fechaCompra: string;
  cantidadInicial: number;
  cantidadRestante: number;
  costoUnitario: number;
  precioVentaLote: number;
}

export interface ProductInventorySummary extends ProductMaster {
  stockActual: number;
  costoUnitarioPromedio: number;
  ultimoCostoCompra: number;
  valorInventarioCosto: number;
  valorInventarioVenta: number;
  lotesActivos: FifoLot[];
  alertaStock: 'Agotado' | 'Bajo' | 'Óptimo';
}

export interface SupplierRecord {
  id: string;
  rucDni: string;
  razonSocial: string;
  estado: SupplierStatus;
  fechaCreacion: string;
}

export interface PurchaseItem {
  idCompra: string;
  producto: string;
  codigoBarras: string;
  categoria: string;
  unidad: string;
  cantidad: number;
  costoUnitario: number;
  subtotalCosto: number;
  precioVentaAsignado: number;
  stockMinimo: number;
}

export interface PurchaseRecord {
  idCompra: string;
  fecha: string;
  hora: string;
  tipoComprobante: VoucherType;
  serie: string;
  numero: string;
  idProveedor: string;
  proveedorNombre: string;
  tipoCompra: PurchasePaymentType;
  incluyeIgv: boolean;
  subtotal: number;
  igv: number;
  total: number;
  estado: PurchaseStatus;
  notas: string;
  items: PurchaseItem[];
}

export interface SaleItem {
  idVenta: string;
  producto: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
  costoUnitarioFifo: number;
  costoTotalFifo: number;
}

export interface SaleRecord {
  idVenta: string;
  fecha: string;
  hora: string;
  metodoPago: SalePaymentMethod;
  subtotal: number;
  recargoTarjeta: number;
  total: number;
  costoFifoTotal: number;
  utilidadBruta: number;
  estado: SaleStatus;
  notas: string;
  items: SaleItem[];
}

export interface CashMovement {
  id: string;
  fecha: string;
  hora: string;
  tipo: CashMovementType;
  productoConcepto: string;
  cantidad: number;
  precioUnitario: number;
  total: number;
  notas: string;
  anulado: boolean;
}

export interface AppConfig {
  hashClaveDiaria: string;
  hashClaveGerencia: string;
  margenSugeridoPct: number;
  recargoTarjetaPct: number;
  umbralRecargoTarjeta: number;
  aperturasPorFecha: Record<string, number>;
  saldoCajaBaseImportado: number;
  categoriasPersonalizadas?: string[];
  /** Fecha YYYY-MM-DD del turno abierto en Operación Diaria (vacío si está cerrado) */
  turnoActivoFecha?: string;
  /** Marca de tiempo YYYY-MM-DD HH:mm:ss de cuándo se abrió el turno actual */
  turnoActivoAbiertoEn?: string;
}

export interface ErpDataset {
  config: AppConfig;
  productos: ProductMaster[];
  proveedores: SupplierRecord[];
  compras: PurchaseRecord[];
  ventas: SaleRecord[];
  movimientos: CashMovement[];
  lotes: FifoLot[];
}

export interface ComputedErpState {
  inventario: ProductInventorySummary[];
  lotesActuales: FifoLot[];
  ventasConFifo: SaleRecord[];
  saldoCajaGlobal: number;
  valorTotalInventarioCosto: number;
  valorTotalInventarioVenta: number;
  stockTotalUnidades: number;
  productosActivos: number;
  productosInactivos: number;
  productosStockBajo: number;
  productosAgotados: number;
}

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}
