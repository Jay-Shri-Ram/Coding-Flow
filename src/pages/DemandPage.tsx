import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Search } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { exportDemandToExcel } from '../lib/exports';
import { formatCompactNumber, formatCurrency } from '../lib/validators';
import type { DateRangePreset } from '../types';

const PERIODS: { value: DateRangePreset; label: string; days: number }[] = [
  { value: '30d', label: 'Last 30 days', days: 30 },
  { value: '60d', label: 'Last 60 days', days: 60 },
  { value: '90d', label: 'Last 90 days', days: 90 },
  { value: '6m', label: 'Last 6 months', days: 180 },
  { value: '12m', label: 'Last 12 months', days: 365 },
  { value: 'all', label: 'All time', days: 365 },
];

export function DemandPage() {
  const { orders, products, settings } = useStore();
  const sym = settings.currencySymbol || '$';

  const [period, setPeriod] = useState<DateRangePreset>('60d');
  const [search, setSearch] = useState('');
  const [onlyReorder, setOnlyReorder] = useState(false);

  const periodSpec = PERIODS.find((p) => p.value === period) || PERIODS[1];

  const demandRows = useMemo(() => {
    const now = new Date();
    const cutoffDate = new Date(now);
    cutoffDate.setDate(now.getDate() - periodSpec.days);
    const cutoffIso = period === 'all' ? '1970-01-01' : cutoffDate.toISOString().slice(0, 10);

    const midDate = new Date(now);
    midDate.setDate(now.getDate() - Math.floor(periodSpec.days / 2));
    const midIso = midDate.toISOString().slice(0, 10);

    const activeOrders = orders.filter(
      (o) => o.status !== 'CANCELLED' && o.orderDate >= cutoffIso
    );

    const stats = new Map<
      string,
      {
        unitsSold: number;
        revenue: number;
        recentUnits: number;
        earlierUnits: number;
      }
    >();

    for (const o of activeOrders) {
      const isRecentHalf = o.orderDate >= midIso;
      for (const item of o.items) {
        const cur = stats.get(item.productId) || {
          unitsSold: 0,
          revenue: 0,
          recentUnits: 0,
          earlierUnits: 0,
        };
        cur.unitsSold += item.quantity;
        cur.revenue += item.lineTotal;
        if (isRecentHalf) cur.recentUnits += item.quantity;
        else cur.earlierUnits += item.quantity;
        stats.set(item.productId, cur);
      }
    }

    const effectiveDays = Math.max(1, periodSpec.days);
    return products
      .map((p) => {
        const s = stats.get(p.id) || {
          unitsSold: 0,
          revenue: 0,
          recentUnits: 0,
          earlierUnits: 0,
        };
        const dailyVelocity = s.unitsSold / effectiveDays;
        const daysOfCover =
          dailyVelocity > 0 ? Math.round(p.stock / dailyVelocity) : null;
        // Target 30 days of stock cover + reorder buffer
        const targetStock = Math.ceil(dailyVelocity * 30 + p.reorderLevel);
        const recommendedReorder = Math.max(0, targetStock - p.stock);
        const trendPct =
          s.earlierUnits > 0
            ? ((s.recentUnits - s.earlierUnits) / s.earlierUnits) * 100
            : s.recentUnits > 0
            ? 100
            : 0;

        return {
          productId: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          unit: p.unit,
          unitsSold: s.unitsSold,
          revenue: Math.round(s.revenue * 100) / 100,
          dailyVelocity,
          currentStock: p.stock,
          reorderLevel: p.reorderLevel,
          daysOfCover,
          recommendedReorder: s.unitsSold > 0 || p.stock <= p.reorderLevel ? recommendedReorder : 0,
          trendPct,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }, [orders, products, period, periodSpec.days]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return demandRows.filter((row) => {
      if (onlyReorder && row.recommendedReorder <= 0) return false;
      if (
        q &&
        !row.name.toLowerCase().includes(q) &&
        !row.sku.toLowerCase().includes(q) &&
        !row.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [demandRows, search, onlyReorder]);

  const kpis = useMemo(() => {
    const inDemand = demandRows.filter((r) => r.unitsSold > 0).length;
    const demandRevenue = demandRows.reduce((s, r) => s + r.revenue, 0);
    const needReordering = demandRows.filter(
      (r) => r.recommendedReorder > 0 || r.currentStock <= r.reorderLevel
    ).length;
    const growing = demandRows.filter((r) => r.trendPct > 10).length;
    return { inDemand, demandRevenue, needReordering, growing };
  }, [demandRows]);

  const chartData = useMemo(
    () =>
      demandRows
        .filter((r) => r.unitsSold > 0)
        .slice(0, 8)
        .map((r) => ({
          sku: r.sku,
          units: r.unitsSold,
          stock: r.currentStock,
        })),
    [demandRows]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Demand planning
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Sales velocity, days of inventory cover, and replenishment recommendations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Demand period"
            value={period}
            onChange={(e) => setPeriod(e.target.value as DateRangePreset)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
          >
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => exportDemandToExcel(filtered)}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export demand</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Products in demand</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {kpis.inDemand}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Demand revenue</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(kpis.demandRevenue, sym)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Need reordering</p>
          <p
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              kpis.needReordering > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {kpis.needReordering}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Growing demand</p>
          <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {kpis.growing}
          </p>
        </div>
      </div>

      {/* Chart: Units Sold vs Current Stock */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Units sold vs. current stock
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Top active SKUs comparing period demand against warehouse stock on hand
          </p>
        </div>
        <div className="h-60 w-full">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              No product demand recorded in this period.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="sku"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
                <Bar dataKey="units" name="Units sold" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="stock" name="On hand" fill="#94a3b8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Replenishment Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, product, or category..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyReorder}
              onChange={(e) => setOnlyReorder(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Show items needing reorder only</span>
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-3 text-right">Units sold</th>
                <th className="py-3 px-3 text-right">Revenue</th>
                <th className="py-3 px-3 text-right">Daily velocity</th>
                <th className="py-3 px-3 text-right">On hand</th>
                <th className="py-3 px-3 text-right">Days of cover</th>
                <th className="py-3 px-3 text-right">Suggested reorder</th>
                <th className="py-3 px-4 text-right">Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.map((r) => (
                <tr key={r.productId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{r.name}</p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {r.sku} · {r.category}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">
                    {formatCompactNumber(r.unitsSold)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {formatCurrency(r.revenue, sym)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {r.dailyVelocity.toFixed(2)}/day
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {r.currentStock} {r.unit}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {r.daysOfCover === null ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span
                        className={
                          r.daysOfCover <= 14
                            ? 'text-red-700 dark:text-red-400 font-semibold'
                            : r.daysOfCover <= 30
                            ? 'text-amber-700 dark:text-amber-400 font-medium'
                            : 'text-slate-700 dark:text-slate-300'
                        }
                      >
                        {r.daysOfCover}d
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {r.recommendedReorder > 0 ? (
                      <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                        +{r.recommendedReorder} {r.unit}
                      </span>
                    ) : (
                      <span className="text-slate-400">Sufficient</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    <span
                      className={
                        r.trendPct > 0
                          ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                          : r.trendPct < 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-500'
                      }
                    >
                      {r.trendPct > 0 ? `+${Math.round(r.trendPct)}%` : `${Math.round(r.trendPct)}%`}
                    </span>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-slate-500">
                    No matching products for demand analysis.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
