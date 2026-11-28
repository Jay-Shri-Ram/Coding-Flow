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
import { Download, FileText } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  exportInventoryToExcel,
  exportOrdersToExcel,
  exportSalesReportPdf,
  exportStockReportPdf,
} from '../lib/exports';
import { formatCurrency } from '../lib/validators';
import { formatStockState, StatusText } from '../components/StatusText';
import type { DateRangePreset } from '../types';

const PERIODS: { value: DateRangePreset; label: string; days: number | null }[] = [
  { value: '30d', label: 'Last 30 days', days: 30 },
  { value: '60d', label: 'Last 60 days', days: 60 },
  { value: '90d', label: 'Last 90 days', days: 90 },
  { value: '6m', label: 'Last 6 months', days: 180 },
  { value: '12m', label: 'Last 12 months', days: 365 },
  { value: 'all', label: 'All time', days: null },
];

export function ReportsPage() {
  const { orders, products, payments, stockMovements, settings } = useStore();
  const sym = settings.currencySymbol || '$';

  const [tab, setTab] = useState<'SALES' | 'STOCK'>('SALES');
  const [period, setPeriod] = useState<DateRangePreset>('90d');

  const periodSpec = PERIODS.find((p) => p.value === period) || PERIODS[2];

  const periodOrders = useMemo(() => {
    if (periodSpec.days === null) return orders;
    const d = new Date();
    d.setDate(d.getDate() - periodSpec.days);
    const cutoff = d.toISOString().slice(0, 10);
    return orders.filter((o) => o.orderDate >= cutoff);
  }, [orders, periodSpec.days]);

  const salesMetrics = useMemo(() => {
    const active = periodOrders.filter((o) => o.status !== 'CANCELLED');
    const revenue = active.reduce((s, o) => s + o.grandTotal, 0);
    const collected = active.reduce((s, o) => s + o.amountPaid, 0);
    let cogs = 0;
    for (const o of active) {
      for (const item of o.items) {
        cogs += item.costPrice * item.quantity;
      }
    }
    const grossProfit = revenue - cogs;
    const marginPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
    const avgReceipt = payments.length > 0 ? payments.reduce((s, p) => s + p.amount, 0) / payments.length : 0;
    return {
      orderCount: active.length,
      revenue,
      collected,
      cogs,
      grossProfit,
      marginPct,
      avgReceipt,
    };
  }, [periodOrders, payments]);

  const salesByCategory = useMemo(() => {
    const prodCategory = new Map(products.map((p) => [p.id, p.category]));
    const map = new Map<string, { category: string; revenue: number; profit: number; units: number }>();
    for (const o of periodOrders) {
      if (o.status === 'CANCELLED') continue;
      for (const item of o.items) {
        const cat = prodCategory.get(item.productId) || 'General';
        const cur = map.get(cat) || { category: cat, revenue: 0, profit: 0, units: 0 };
        cur.revenue = Math.round((cur.revenue + item.lineTotal) * 100) / 100;
        cur.profit =
          Math.round((cur.profit + (item.lineTotal - item.costPrice * item.quantity)) * 100) / 100;
        cur.units += item.quantity;
        map.set(cat, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [periodOrders, products]);

  const stockMetrics = useMemo(() => {
    const costValue = products.reduce((s, p) => s + p.stock * p.costPrice, 0);
    const retailValue = products.reduce((s, p) => s + p.stock * p.salePrice, 0);
    const potentialProfit = retailValue - costValue;
    const lowOrOut = products.filter((p) => p.stock <= p.reorderLevel).length;
    return { costValue, retailValue, potentialProfit, lowOrOut };
  }, [products]);

  const stockByCategory = useMemo(() => {
    const map = new Map<string, { category: string; cost: number; retail: number; units: number }>();
    for (const p of products) {
      const cur = map.get(p.category) || { category: p.category, cost: 0, retail: 0, units: 0 };
      cur.cost = Math.round((cur.cost + p.stock * p.costPrice) * 100) / 100;
      cur.retail = Math.round((cur.retail + p.stock * p.salePrice) * 100) / 100;
      cur.units += p.stock;
      map.set(p.category, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.retail - a.retail);
  }, [products]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Reports
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Sales profitability, gross margins, and stock valuation exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('SALES')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'SALES'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Sales
            </button>
            <button
              type="button"
              onClick={() => setTab('STOCK')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'STOCK'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Stock
            </button>
          </div>

          {tab === 'SALES' ? (
            <>
              <select
                aria-label="Report period"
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
                onClick={() => exportSalesReportPdf(periodOrders, settings, periodSpec.label)}
                disabled={periodOrders.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>
              <button
                type="button"
                onClick={() => exportOrdersToExcel(periodOrders, sym)}
                disabled={periodOrders.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export sales</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => exportStockReportPdf(products, settings)}
                disabled={products.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>
              <button
                type="button"
                onClick={() => exportInventoryToExcel(products, stockMovements)}
                disabled={products.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export stock</span>
              </button>
            </>
          )}
        </div>
      </div>

      {tab === 'SALES' ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Revenue</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(salesMetrics.revenue, sym)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {salesMetrics.orderCount} active orders
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Gross profit</p>
              <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatCurrency(salesMetrics.grossProfit, sym)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {salesMetrics.marginPct.toFixed(1)}% gross margin
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Collected</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(salesMetrics.collected, sym)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Avg receipt</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(salesMetrics.avgReceipt, sym)}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
              Revenue &amp; gross profit by category
            </h2>
            <div className="h-64 w-full">
              {salesByCategory.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No sales data in selected period.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={salesByCategory} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${sym}${v}`} />
                    <Tooltip formatter={(val: unknown) => formatCurrency(Number(val), sym)} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
                    <Bar dataKey="revenue" name="Revenue" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="profit" name="Gross profit" fill="#16a34a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Stock value (cost)</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(stockMetrics.costValue, sym)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Retail value</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(stockMetrics.retailValue, sym)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Potential gross profit</p>
              <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatCurrency(stockMetrics.potentialProfit, sym)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Low / out of stock</p>
              <p className="mt-1 font-mono text-xl font-semibold text-red-700 dark:text-red-400 tabular-nums">
                {stockMetrics.lowOrOut}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Valuation by category
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-5">Category</th>
                    <th className="py-2.5 px-3 text-right">Units</th>
                    <th className="py-2.5 px-3 text-right">Cost value</th>
                    <th className="py-2.5 px-5 text-right">Retail value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {stockByCategory.map((row) => (
                    <tr key={row.category}>
                      <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">
                        {row.category}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{row.units}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatCurrency(row.cost, sym)}
                      </td>
                      <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(row.retail, sym)}
                      </td>
                    </tr>
                  ))}
                  {stockByCategory.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                        No products available for valuation.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                SKU stock status
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-5">SKU</th>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3 text-right">Stock</th>
                    <th className="py-2.5 px-3">Health</th>
                    <th className="py-2.5 px-5 text-right">Cost valuation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {products.map((p) => {
                    const st = formatStockState(p.stock, p.reorderLevel);
                    return (
                      <tr key={p.id}>
                        <td className="py-2.5 px-5 font-mono text-slate-600 dark:text-slate-400">
                          {p.sku}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                          {p.name}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {p.stock} {p.unit}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusText label={st.label} className={st.className} />
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                          {formatCurrency(p.stock * p.costPrice, sym)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
