import React, { useMemo, useState } from 'react';
import { ArrowRight, BarChart3, Flame, Layers, TrendingUp } from 'lucide-react';
import { ActiveSection, ProductInventorySummary, SaleRecord } from '../types/erp';
import { formatDateHuman, formatQuantity, formatSoles, normalizeKey, round2 } from '../utils/format';

interface ManagerAnalyticsSectionProps {
  sales: SaleRecord[];
  inventario: ProductInventorySummary[];
  canEdit: boolean;
  onNavigate: (section: ActiveSection) => void;
}

interface DailyPoint {
  fecha: string;
  labelShort: string;
  ventasNetas: number;
  utilidadBruta: number;
  cantidadVentas: number;
  unidades: number;
}

type AbcClass = 'A' | 'B' | 'C';

interface AbcProductRow {
  nombre: string;
  categoria: string;
  unidad: string;
  estado: string;
  ingresos: number;
  utilidad: number;
  unidadesVendidas: number;
  velocidadDiaria: number;
  costoUnitario: number;
  precioVenta: number;
  stockActual: number;
  stockMinimo: number;
  valorStockCosto: number;
  diasCobertura: number | null;
  participacionPct: number;
  acumuladoPct: number;
  clase: AbcClass;
  recomendacion: string;
  recomendacionTone: 'danger' | 'warn' | 'good' | 'neutral';
}

const MONTHS_SHORT = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

function formatShortAxisDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const m = Number(parts[1]) - 1;
  return `${parts[2]} ${MONTHS_SHORT[m] ?? parts[1]}`;
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function daysBetweenIso(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split('-').map(Number);
  const [y2, m2, d2] = endIso.split('-').map(Number);
  const ms = new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime();
  return Math.max(0, Math.round(ms / 86400000));
}

export const ManagerAnalyticsSection: React.FC<ManagerAnalyticsSectionProps> = ({
  sales,
  inventario,
  canEdit,
  onNavigate,
}) => {
  const [showProfitSeries, setShowProfitSeries] = useState(true);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [costRankingMode, setCostRankingMode] = useState<'unitario' | 'capital'>('unitario');
  const [abcFilter, setAbcFilter] = useState<'Todos' | AbcClass>('Todos');

  const confirmedSales = useMemo(
    () => sales.filter((s) => s.estado === 'Confirmada'),
    [sales]
  );

  // 1. Build chronological daily sales series
  const dailySeries = useMemo<DailyPoint[]>(() => {
    const byDate = new Map<
      string,
      { ventasNetas: number; utilidadBruta: number; cantidadVentas: number; unidades: number }
    >();

    for (const s of confirmedSales) {
      if (!s.fecha) continue;
      const cur = byDate.get(s.fecha) ?? {
        ventasNetas: 0,
        utilidadBruta: 0,
        cantidadVentas: 0,
        unidades: 0,
      };
      const saleUnits = s.items.reduce((acc, i) => acc + i.cantidad, 0);
      cur.ventasNetas = round2(cur.ventasNetas + s.subtotal);
      cur.utilidadBruta = round2(cur.utilidadBruta + s.utilidadBruta);
      cur.cantidadVentas += 1;
      cur.unidades = round2(cur.unidades + saleUnits);
      byDate.set(s.fecha, cur);
    }

    const activeDates = Array.from(byDate.keys()).sort();
    if (activeDates.length === 0) return [];

    const firstDate = activeDates[0];
    const lastDate = activeDates[activeDates.length - 1];
    const span = daysBetweenIso(firstDate, lastDate);

    // Fill intermediate calendar days when range is <= 45 days for an honest continuous timeline
    const finalDates: string[] = [];
    if (span > 0 && span <= 45) {
      for (let i = 0; i <= span; i++) {
        finalDates.push(addDaysIso(firstDate, i));
      }
    } else {
      finalDates.push(...activeDates);
    }

    return finalDates.map((fecha) => {
      const entry = byDate.get(fecha);
      return {
        fecha,
        labelShort: formatShortAxisDate(fecha),
        ventasNetas: entry?.ventasNetas ?? 0,
        utilidadBruta: entry?.utilidadBruta ?? 0,
        cantidadVentas: entry?.cantidadVentas ?? 0,
        unidades: entry?.unidades ?? 0,
      };
    });
  }, [confirmedSales]);

  const activeSalesDays = useMemo(
    () => Math.max(1, dailySeries.length),
    [dailySeries.length]
  );

  const chartStats = useMemo(() => {
    if (dailySeries.length === 0) {
      return { promedioDiario: 0, mejorDia: null as DailyPoint | null, diasConVenta: 0 };
    }
    const totalNeto = dailySeries.reduce((acc, d) => acc + d.ventasNetas, 0);
    const diasConVenta = dailySeries.filter((d) => d.cantidadVentas > 0).length;
    const mejorDia = dailySeries.reduce(
      (best, cur) => (cur.ventasNetas > best.ventasNetas ? cur : best),
      dailySeries[0]
    );
    return {
      promedioDiario: round2(totalNeto / dailySeries.length),
      mejorDia,
      diasConVenta,
    };
  }, [dailySeries]);

  // 2. ABC Inventory Classification & Product Performance Metrics
  const abcData = useMemo(() => {
    const salesByProduct = new Map<
      string,
      { ingresos: number; utilidad: number; unidades: number; nombre: string }
    >();

    for (const s of confirmedSales) {
      for (const item of s.items) {
        const key = normalizeKey(item.producto);
        const cur = salesByProduct.get(key) ?? {
          ingresos: 0,
          utilidad: 0,
          unidades: 0,
          nombre: item.producto,
        };
        cur.ingresos = round2(cur.ingresos + item.subtotal);
        cur.utilidad = round2(cur.utilidad + (item.subtotal - item.costoTotalFifo));
        cur.unidades = round2(cur.unidades + item.cantidad);
        salesByProduct.set(key, cur);
      }
    }

    // Merge catalog inventory + any product sold
    const allKeys = new Set<string>();
    const invMap = new Map<string, ProductInventorySummary>();
    for (const p of inventario) {
      const k = normalizeKey(p.nombre);
      invMap.set(k, p);
      allKeys.add(k);
    }
    for (const k of salesByProduct.keys()) {
      allKeys.add(k);
    }

    const totalRevenue = Array.from(salesByProduct.values()).reduce(
      (acc, v) => acc + v.ingresos,
      0
    );
    const basedOnSales = totalRevenue > 0;
    const totalStockValue = inventario.reduce((acc, p) => acc + p.valorInventarioCosto, 0);
    const baseTotal = basedOnSales ? totalRevenue : totalStockValue;

    const rawRows = Array.from(allKeys).map((k) => {
      const inv = invMap.get(k);
      const perf = salesByProduct.get(k);
      const ingresos = perf?.ingresos ?? 0;
      const utilidad = perf?.utilidad ?? 0;
      const unidadesVendidas = perf?.unidades ?? 0;
      const velocidadDiaria = round2(unidadesVendidas / activeSalesDays);
      const stockActual = inv?.stockActual ?? 0;
      const stockMinimo = inv?.stockMinimo ?? 5;
      const costoUnitario =
        inv && inv.ultimoCostoCompra > 0
          ? inv.ultimoCostoCompra
          : inv?.costoUnitarioPromedio ?? 0;
      const valorStockCosto = inv?.valorInventarioCosto ?? 0;
      const diasCobertura =
        velocidadDiaria > 0 ? Math.floor(stockActual / velocidadDiaria) : null;

      return {
        nombre: inv?.nombre ?? perf?.nombre ?? k,
        categoria: inv?.categoria ?? 'Otros',
        unidad: inv?.unidad ?? 'Unidad',
        estado: inv?.estado ?? 'Activo',
        ingresos,
        utilidad,
        unidadesVendidas,
        velocidadDiaria,
        costoUnitario,
        precioVenta: inv?.precioVenta ?? 0,
        stockActual,
        stockMinimo,
        valorStockCosto,
        diasCobertura,
        metricValue: basedOnSales ? ingresos : valorStockCosto,
      };
    });

    rawRows.sort((a, b) => b.metricValue - a.metricValue || b.unidadesVendidas - a.unidadesVendidas);

    let cumulative = 0;
    const rows: AbcProductRow[] = rawRows.map((row, idx) => {
      const participacionPct = baseTotal > 0 ? (row.metricValue / baseTotal) * 100 : 0;
      const prevCumulative = cumulative;
      cumulative = Math.min(100, cumulative + participacionPct);

      let clase: AbcClass = 'C';
      if (row.metricValue <= 0) {
        clase = 'C';
      } else if (idx === 0 || prevCumulative < 80) {
        clase = 'A';
      } else if (prevCumulative < 95) {
        clase = 'B';
      } else {
        clase = 'C';
      }

      let recomendacion = 'Mantener control';
      let recomendacionTone: AbcProductRow['recomendacionTone'] = 'neutral';

      if (row.estado === 'Inactivo') {
        recomendacion = 'Producto inactivo';
        recomendacionTone = 'neutral';
      } else if (row.stockActual <= 0 && (clase === 'A' || clase === 'B' || row.unidadesVendidas > 0)) {
        recomendacion = 'Reponer urgente (agotado)';
        recomendacionTone = 'danger';
      } else if (
        row.stockActual <= row.stockMinimo ||
        (row.diasCobertura !== null && row.diasCobertura <= 5 && clase !== 'C')
      ) {
        recomendacion =
          clase === 'A' ? 'Priorizar compra (Clase A)' : 'Programar reposición';
        recomendacionTone = 'warn';
      } else if (clase === 'A') {
        recomendacion = 'Estrella · proteger stock';
        recomendacionTone = 'good';
      } else if (clase === 'C' && row.unidadesVendidas === 0 && row.valorStockCosto > 0) {
        recomendacion = 'Sin rotación · no sobrecomprar';
        recomendacionTone = 'neutral';
      }

      return {
        nombre: row.nombre,
        categoria: row.categoria,
        unidad: row.unidad,
        estado: row.estado,
        ingresos: row.ingresos,
        utilidad: row.utilidad,
        unidadesVendidas: row.unidadesVendidas,
        velocidadDiaria: row.velocidadDiaria,
        costoUnitario: row.costoUnitario,
        precioVenta: row.precioVenta,
        stockActual: row.stockActual,
        stockMinimo: row.stockMinimo,
        valorStockCosto: row.valorStockCosto,
        diasCobertura: row.diasCobertura,
        participacionPct: round2(participacionPct),
        acumuladoPct: round2(cumulative),
        clase,
        recomendacion,
        recomendacionTone,
      };
    });

    const summary = (['A', 'B', 'C'] as const).map((cls) => {
      const items = rows.filter((r) => r.clase === cls);
      return {
        clase: cls,
        count: items.length,
        ingresos: round2(items.reduce((acc, i) => acc + i.ingresos, 0)),
        pctBase: round2(items.reduce((acc, i) => acc + i.participacionPct, 0)),
        valorStock: round2(items.reduce((acc, i) => acc + i.valorStockCosto, 0)),
      };
    });

    return { rows, summary, basedOnSales };
  }, [confirmedSales, inventario, activeSalesDays]);

  // Decision Rankings
  const fastestMoving = useMemo(
    () =>
      [...abcData.rows]
        .filter((r) => r.unidadesVendidas > 0)
        .sort((a, b) => b.unidadesVendidas - a.unidadesVendidas)
        .slice(0, 5),
    [abcData.rows]
  );

  const highestCost = useMemo(
    () =>
      [...abcData.rows]
        .filter((r) =>
          costRankingMode === 'unitario' ? r.costoUnitario > 0 : r.valorStockCosto > 0
        )
        .sort((a, b) =>
          costRankingMode === 'unitario'
            ? b.costoUnitario - a.costoUnitario
            : b.valorStockCosto - a.valorStockCosto
        )
        .slice(0, 5),
    [abcData.rows, costRankingMode]
  );

  const buyPriorities = useMemo(
    () =>
      [...abcData.rows]
        .filter(
          (r) =>
            r.estado === 'Activo' &&
            (r.stockActual <= r.stockMinimo ||
              (r.diasCobertura !== null && r.diasCobertura <= 7) ||
              (r.clase === 'A' && r.stockActual <= r.stockMinimo * 1.5))
        )
        .sort((a, b) => {
          const score = (x: AbcProductRow) =>
            (x.stockActual <= 0 ? 100 : 0) +
            (x.clase === 'A' ? 50 : x.clase === 'B' ? 25 : 5) +
            (x.diasCobertura !== null ? Math.max(0, 15 - x.diasCobertura) * 3 : 0);
          return score(b) - score(a);
        })
        .slice(0, 5),
    [abcData.rows]
  );

  const filteredAbcRows = useMemo(
    () =>
      abcFilter === 'Todos'
        ? abcData.rows
        : abcData.rows.filter((r) => r.clase === abcFilter),
    [abcData.rows, abcFilter]
  );

  // SVG Chart Geometry
  const chartW = 860;
  const chartH = 240;
  const padL = 68;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const maxY = useMemo(() => {
    const peak = dailySeries.reduce(
      (m, p) => Math.max(m, p.ventasNetas, showProfitSeries ? p.utilidadBruta : 0),
      0
    );
    if (peak <= 0) return 100;
    // Nice clean upper ceiling
    const magnitude = Math.pow(10, Math.floor(Math.log10(peak)));
    return Math.ceil((peak * 1.15) / magnitude) * magnitude;
  }, [dailySeries, showProfitSeries]);

  const getX = (idx: number) => {
    if (dailySeries.length <= 1) return padL + innerW / 2;
    return padL + (idx / (dailySeries.length - 1)) * innerW;
  };
  const getY = (val: number) => padT + innerH - (Math.max(0, val) / maxY) * innerH;

  const salesLinePoints = dailySeries.map((p, i) => `${getX(i)},${getY(p.ventasNetas)}`).join(' ');
  const profitLinePoints = dailySeries
    .map((p, i) => `${getX(i)},${getY(p.utilidadBruta)}`)
    .join(' ');
  const areaPolygonPoints =
    dailySeries.length > 0
      ? `${getX(0)},${padT + innerH} ${salesLinePoints} ${getX(dailySeries.length - 1)},${
          padT + innerH
        }`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => ({
    val: round2(maxY * frac),
    y: padT + innerH - frac * innerH,
  }));

  const xLabelStep = Math.max(1, Math.ceil(dailySeries.length / 8));
  const activeHoverPoint =
    hoveredIdx !== null && dailySeries[hoveredIdx] ? dailySeries[hoveredIdx] : null;

  return (
    <div className="space-y-6">
      {/* 1. Daily Sales Line Chart */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0 mt-0.5">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Evolución diaria de ventas (Vista de Gerencia)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tendencia de ventas netas del negocio y utilidad bruta FIFO por día para proyectar
                compras y demanda.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                <span className="w-3 h-0.5 bg-[#0F766E] inline-block" />
                Ventas netas
              </span>
              <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showProfitSeries}
                  onChange={(e) => setShowProfitSeries(e.target.checked)}
                  className="rounded border-slate-300 text-[#15803D] focus:ring-[#15803D]"
                />
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 border-t-2 border-dashed border-[#15803D] inline-block" />
                  Utilidad FIFO
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Summary KPI Strip for the Chart */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="px-4 py-3 bg-slate-50 border border-slate-200/70 rounded-lg">
            <p className="text-[11px] font-medium text-slate-500">Promedio de venta diaria</p>
            <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-slate-900">
              {formatSoles(chartStats.promedioDiario)}
            </p>
          </div>
          <div className="px-4 py-3 bg-slate-50 border border-slate-200/70 rounded-lg">
            <p className="text-[11px] font-medium text-slate-500">Día de mayor venta</p>
            <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-[#0F766E]">
              {chartStats.mejorDia
                ? `${formatSoles(chartStats.mejorDia.ventasNetas)}`
                : 'S/ 0.00'}
            </p>
            {chartStats.mejorDia && (
              <p className="text-[11px] text-slate-500">
                {formatDateHuman(chartStats.mejorDia.fecha)} ({chartStats.mejorDia.cantidadVentas}{' '}
                {chartStats.mejorDia.cantidadVentas === 1 ? 'venta' : 'ventas'})
              </p>
            )}
          </div>
          <div className="px-4 py-3 bg-slate-50 border border-slate-200/70 rounded-lg">
            <p className="text-[11px] font-medium text-slate-500">Días con ventas en periodo</p>
            <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-slate-900">
              {chartStats.diasConVenta} / {dailySeries.length} días
            </p>
          </div>
        </div>

        {/* Interactive Hover Readout */}
        <div className="mt-4 min-h-[34px] flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-slate-50/80 border border-slate-200/70 text-xs">
          {activeHoverPoint ? (
            <>
              <span className="font-semibold text-slate-900">
                {formatDateHuman(activeHoverPoint.fecha)} ({activeHoverPoint.fecha})
              </span>
              <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                <span className="text-[#0F766E] font-semibold">
                  Ventas: {formatSoles(activeHoverPoint.ventasNetas)}
                </span>
                <span className="text-[#15803D] font-semibold">
                  Utilidad: {formatSoles(activeHoverPoint.utilidadBruta)}
                </span>
                <span className="text-slate-600">
                  {activeHoverPoint.cantidadVentas}{' '}
                  {activeHoverPoint.cantidadVentas === 1 ? 'operación' : 'operaciones'} ·{' '}
                  {formatQuantity(activeHoverPoint.unidades)} uds
                </span>
              </div>
            </>
          ) : (
            <span className="text-slate-500">
              Pasa el cursor sobre cualquier día de la gráfica para inspeccionar ventas netas,
              utilidad FIFO y unidades vendidas.
            </span>
          )}
        </div>

        {dailySeries.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              Aún no hay ventas confirmadas en este rango para graficar.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Cuando registres ventas en distintos días, la curva de tendencia diaria aparecerá aquí
              automáticamente.
            </p>
          </div>
        ) : (
          <div className="mt-3 w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full min-w-[540px] h-auto select-none"
              role="img"
              aria-label="Gráfica lineal de ventas diarias"
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <defs>
                <linearGradient id="cajalocalSalesArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0F766E" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#0F766E" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines & Y Labels */}
              {yTicks.map((t, i) => (
                <g key={i}>
                  <line
                    x1={padL}
                    x2={chartW - padR}
                    y1={t.y}
                    y2={t.y}
                    stroke="#E2E8F0"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={t.y + 4}
                    textAnchor="end"
                    className="fill-slate-500 text-[10px] font-mono"
                  >
                    S/ {t.val.toFixed(0)}
                  </text>
                </g>
              ))}

              {/* Area Fill */}
              {dailySeries.length > 1 && (
                <polygon points={areaPolygonPoints} fill="url(#cajalocalSalesArea)" />
              )}

              {/* Profit Dashed Line */}
              {showProfitSeries && dailySeries.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#15803D"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={profitLinePoints}
                />
              )}

              {/* Net Sales Main Line */}
              {dailySeries.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#0F766E"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={salesLinePoints}
                />
              )}

              {/* Active Vertical Guide Line */}
              {hoveredIdx !== null && dailySeries[hoveredIdx] && (
                <line
                  x1={getX(hoveredIdx)}
                  x2={getX(hoveredIdx)}
                  y1={padT}
                  y2={padT + innerH}
                  stroke="#94A3B8"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              )}

              {/* Data Points + X Labels + Hover Hit Columns */}
              {dailySeries.map((pt, idx) => {
                const cx = getX(idx);
                const cySales = getY(pt.ventasNetas);
                const cyProfit = getY(pt.utilidadBruta);
                const isHovered = hoveredIdx === idx;
                const colWidth =
                  dailySeries.length > 1 ? innerW / (dailySeries.length - 1) : innerW;

                return (
                  <g key={pt.fecha}>
                    {/* Hover hit zone */}
                    <rect
                      x={Math.max(padL, cx - colWidth / 2)}
                      y={padT}
                      width={colWidth}
                      height={innerH + padB}
                      fill="transparent"
                      className="cursor-crosshair"
                      onMouseEnter={() => setHoveredIdx(idx)}
                    />

                    {/* Profit dot */}
                    {showProfitSeries && (
                      <circle
                        cx={cx}
                        cy={cyProfit}
                        r={isHovered ? 4.5 : 2.5}
                        fill="#FFFFFF"
                        stroke="#15803D"
                        strokeWidth="2"
                      />
                    )}

                    {/* Sales dot */}
                    <circle
                      cx={cx}
                      cy={cySales}
                      r={isHovered ? 5.5 : dailySeries.length <= 15 ? 3.5 : 2.5}
                      fill={isHovered ? '#0F766E' : '#FFFFFF'}
                      stroke="#0F766E"
                      strokeWidth="2.2"
                    />

                    {/* X Axis label */}
                    {(idx % xLabelStep === 0 || idx === dailySeries.length - 1) && (
                      <text
                        x={cx}
                        y={chartH - 10}
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px] font-mono"
                      >
                        {pt.labelShort}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </section>

      {/* 2. Three Decision Panels: Fastest Moving, Highest Cost, Buy Priorities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {/* Panel A: Lo que sale más rápido */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <Flame className="w-4 h-4 text-[#0F766E]" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Lo que sale más rápido</h3>
                <p className="text-[11px] text-slate-500">Top productos por unidades vendidas</p>
              </div>
            </div>

            {fastestMoving.length === 0 ? (
              <p className="py-8 text-xs text-slate-500 text-center">
                Sin ventas confirmadas en este periodo.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {fastestMoving.map((item, idx) => (
                  <div key={item.nombre} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {idx + 1}. {item.nombre}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Stock: {formatQuantity(item.stockActual)} {item.unidad} · Clase {item.clase}
                      </p>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <p className="text-xs font-semibold text-[#0F766E]">
                        {formatQuantity(item.unidadesVendidas)} {item.unidad}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.velocidadDiaria.toFixed(1)}/día
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Panel B: Lo que cuesta más / Mayor capital */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <BarChart3 className="w-4 h-4 text-slate-700 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 truncate">
                    Lo que cuesta más
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    {costRankingMode === 'unitario'
                      ? 'Mayor costo de compra unitario'
                      : 'Mayor capital en almacén FIFO'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setCostRankingMode('unitario')}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                    costRankingMode === 'unitario'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Unit.
                </button>
                <button
                  type="button"
                  onClick={() => setCostRankingMode('capital')}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                    costRankingMode === 'capital'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Stock
                </button>
              </div>
            </div>

            {highestCost.length === 0 ? (
              <p className="py-8 text-xs text-slate-500 text-center">
                Registra compras para analizar costos unitarios y capital en almacén.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {highestCost.map((item, idx) => (
                  <div key={item.nombre} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {idx + 1}. {item.nombre}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.categoria} · Stock {formatQuantity(item.stockActual)} {item.unidad}
                      </p>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <p className="text-xs font-semibold text-slate-900">
                        {costRankingMode === 'unitario'
                          ? formatSoles(item.costoUnitario)
                          : formatSoles(item.valorStockCosto)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {costRankingMode === 'unitario'
                          ? `Venta ${formatSoles(item.precioVenta)}`
                          : `Costo u. ${formatSoles(item.costoUnitario)}`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Panel C: Proyección de qué comprar más */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <Layers className="w-4 h-4 text-[#B45309] shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 truncate">
                    Qué se debe comprar más
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    Prioridad según Clase ABC y cobertura
                  </p>
                </div>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onNavigate('compras')}
                  className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <span>Comprar</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>

            {buyPriorities.length === 0 ? (
              <p className="py-8 text-xs text-slate-500 text-center">
                Sin urgencias de compra: todos los productos de alta rotación tienen cobertura
                saludable.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {buyPriorities.map((item) => (
                  <div key={item.nombre} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{item.nombre}</p>
                      <p className="text-[11px] text-slate-500">
                        Clase {item.clase} · Mín {formatQuantity(item.stockMinimo)} {item.unidad}
                      </p>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <p
                        className={`text-xs font-semibold ${
                          item.stockActual <= 0 ? 'text-[#B91C1C]' : 'text-[#B45309]'
                        }`}
                      >
                        Stock: {formatQuantity(item.stockActual)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.diasCobertura !== null
                          ? `~${item.diasCobertura} días cob.`
                          : 'Bajo mínimo'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 3. ABC Inventory Analysis Table (Pareto 80 / 15 / 5) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Análisis de Inventario ABC (Regla de Pareto 80 / 15 / 5)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {abcData.basedOnSales
                ? 'Clasificación automática según participación en los ingresos por ventas del periodo.'
                : 'Sin ventas en el periodo: clasificación preliminar basada en el valor actual del stock FIFO.'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto">
            {(['Todos', 'A', 'B', 'C'] as const).map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setAbcFilter(cls)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  abcFilter === cls
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cls === 'Todos' ? `Todos (${abcData.rows.length})` : `Clase ${cls}`}
              </button>
            ))}
          </div>
        </div>

        {/* ABC 3-Tier Summary Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/50">
          {abcData.summary.map((tier) => {
            const desc =
              tier.clase === 'A'
                ? 'Hasta 80% de ingresos · Nunca quedar sin stock'
                : tier.clase === 'B'
                ? 'Siguiente 15% · Reposición regular controlada'
                : 'Último 5% o sin venta · Evitar sobreinversión';
            const badgeStyle =
              tier.clase === 'A'
                ? 'bg-[#0F766E]/10 text-[#0F766E]'
                : tier.clase === 'B'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-slate-200/80 text-slate-700';

            return (
              <div key={tier.clase} className="p-4 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-bold ${badgeStyle}`}
                    >
                      {tier.clase}
                    </span>
                    <span className="text-xs font-semibold text-slate-900">
                      {tier.count} {tier.count === 1 ? 'producto' : 'productos'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5">{desc}</p>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <p className="text-sm font-semibold text-slate-900">{tier.pctBase.toFixed(1)}%</p>
                  <p className="text-[11px] text-slate-500">
                    Stock {formatSoles(tier.valorStock)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {filteredAbcRows.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            No hay productos en esta clasificación ABC.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2.5 px-4">Producto</th>
                  <th className="py-2.5 px-3 text-center w-16">Clase</th>
                  <th className="py-2.5 px-3 text-right">Ingresos (% acum.)</th>
                  <th className="py-2.5 px-3 text-right">Rotación</th>
                  <th className="py-2.5 px-3 text-right">Costo Unit.</th>
                  <th className="py-2.5 px-3 text-right">Stock / Capital FIFO</th>
                  <th className="py-2.5 px-4 text-right">Decisión sugerida</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAbcRows.map((row) => {
                  const classBadge =
                    row.clase === 'A'
                      ? 'bg-[#0F766E]/10 text-[#0F766E]'
                      : row.clase === 'B'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-600';

                  const recColor =
                    row.recomendacionTone === 'danger'
                      ? 'text-[#B91C1C] font-semibold'
                      : row.recomendacionTone === 'warn'
                      ? 'text-[#B45309] font-semibold'
                      : row.recomendacionTone === 'good'
                      ? 'text-[#15803D] font-medium'
                      : 'text-slate-500';

                  return (
                    <tr key={row.nombre} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-slate-900">{row.nombre}</p>
                        <p className="text-[11px] text-slate-500">{row.categoria}</p>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-md font-bold ${classBadge}`}
                        >
                          {row.clase}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <p className="font-semibold text-slate-900">{formatSoles(row.ingresos)}</p>
                        <p className="text-[11px] text-slate-500">
                          {row.participacionPct.toFixed(1)}% · acum. {row.acumuladoPct.toFixed(1)}%
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        <p>
                          {formatQuantity(row.unidadesVendidas)} {row.unidad}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {row.velocidadDiaria > 0
                            ? `${row.velocidadDiaria.toFixed(1)}/día`
                            : 'Sin venta'}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatSoles(row.costoUnitario)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <p className="font-medium text-slate-900">
                          {formatQuantity(row.stockActual)} {row.unidad}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatSoles(row.valorStockCosto)}
                        </p>
                      </td>
                      <td className={`py-2.5 px-4 text-right whitespace-nowrap ${recColor}`}>
                        {row.recomendacion}
                      </td>
                    </tr>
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
