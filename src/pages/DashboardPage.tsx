import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowRight, Database, Download, Plus } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useToast } from '../context/ToastContext';
import { seedSampleWorkspace } from '../lib/firestoreService';
import { exportSalesReportPdf } from '../lib/exports';
import { formatCompactNumber, formatCurrency } from '../lib/validators';
import {
  formatOrderStatus,
  formatPaymentMethod,
  formatPaymentStatus,
  StatusText,
} from '../components/StatusText';
import type { DateRangePreset, OrderStatus, PaymentMethod } from '../types';

const PERIOD_OPTIONS: { value: DateRangePreset; label: string; days: number | null }[] = [
  { value: '30d', label: 'Last 30 days', days: 30 },
  { value: '60d', label: 'Last 60 days', days: 60 },
  { value: '90d', label: 'Last 90 days', days: 90 },
  { value: '6m', label: 'Last 6 months', days: 180 },
  { value: '12m', label: 'Last 12 months', days: 365 },
  { value: 'all', label: 'All time', days: null },
];

export function DashboardPage() {
  const {
    firebaseUser,
    profile,
    settings,
    orders,
    products,
    customers,
    payments,
    activityLogs,
    dataLoading,
  } = useStore();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [period, setPeriod] = useState<DateRangePreset>('60d');
  const [seeding, setSeeding] = useState(false);

  const sym = settings.currencySymbol || '$';

  const cutoffIso = useMemo(() => {
    const opt = PERIOD_OPTIONS.find((p) => p.value === period);
    if (!opt || opt.days === null) return null;
    const d = new Date();
    d.setDate(d.getDate() - opt.days);
    return d.toISOString().slice(0, 10);
  }, [period]);

  const periodOrders = useMemo(() => {
    if (!cutoffIso) return orders;
    return orders.filter((o) => o.orderDate >= cutoffIso);
  }, [orders, cutoffIso]);

  const periodPayments = useMemo(() => {
    if (!cutoffIso) return payments;
    return payments.filter((p) => p.paymentDate >= cutoffIso);
  }, [payments, cutoffIso]);

  const metrics = useMemo(() => {
    const activeOrders = periodOrders.filter((o) => o.status !== 'CANCELLED');
    const cancelledCount = periodOrders.filter((o) => o.status === 'CANCELLED').length;
    const revenue = activeOrders.reduce((s, o) => s + o.grandTotal, 0);
    const collected = activeOrders.reduce((s, o) => s + o.amountPaid, 0);
    const outstanding = Math.max(0, revenue - collected);
    const stockValue = products.reduce((s, p) => s + p.stock * p.costPrice, 0);
    const lowStockProducts = products.filter((p) => p.stock <= p.reorderLevel);

    return {
      orderCount: activeOrders.length,
      revenue,
      collected,
      outstanding,
      stockValue,
      lowStockCount: lowStockProducts.length,
      lowStockProducts,
      cancelledCount,
    };
  }, [periodOrders, products]);

  // Daily revenue & order trend
  const trendData = useMemo(() => {
    const map = new Map<string, { date: string; revenue: number; orders: number }>();
    for (const o of periodOrders) {
      if (o.status === 'CANCELLED') continue;
      const cur = map.get(o.orderDate) || { date: o.orderDate, revenue: 0, orders: 0 };
      cur.revenue = Math.round((cur.revenue + o.grandTotal) * 100) / 100;
      cur.orders += 1;
      map.set(o.orderDate, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((row) => ({ ...row, shortDate: row.date.slice(5) }));
  }, [periodOrders]);

  // Order status counts
  const statusBreakdown = useMemo(() => {
    const statuses: OrderStatus[] = [
      'PENDING',
      'CONFIRMED',
      'PROCESSING',
      'SHIPPED',
      'DELIVERED',
      'CANCELLED',
    ];
    return statuses.map((st) => ({
      status: st,
      label: formatOrderStatus(st).label,
      className: formatOrderStatus(st).className,
      count: periodOrders.filter((o) => o.status === st).length,
    }));
  }, [periodOrders]);

  // Payment mix
  const paymentMix = useMemo(() => {
    const map = new Map<PaymentMethod, number>();
    for (const p of periodPayments) {
      map.set(p.method, (map.get(p.method) || 0) + p.amount);
    }
    return Array.from(map.entries())
      .map(([method, amount]) => ({
        method: formatPaymentMethod(method),
        amount: Math.round(amount * 100) / 100,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [periodPayments]);

  // Top products by revenue
  const topProducts = useMemo(() => {
    const map = new Map<string, { sku: string; name: string; units: number; revenue: number }>();
    for (const o of periodOrders) {
      if (o.status === 'CANCELLED') continue;
      for (const item of o.items) {
        const cur = map.get(item.productId) || {
          sku: item.sku,
          name: item.name,
          units: 0,
          revenue: 0,
        };
        cur.units += item.quantity;
        cur.revenue = Math.round((cur.revenue + item.lineTotal) * 100) / 100;
        map.set(item.productId, cur);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [periodOrders]);

  // Top customers
  const topCustomers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; orders: number; revenue: number }>();
    for (const o of periodOrders) {
      if (o.status === 'CANCELLED') continue;
      const cur = map.get(o.customerId) || {
        id: o.customerId,
        name: o.customerName,
        orders: 0,
        revenue: 0,
      };
      cur.orders += 1;
      cur.revenue = Math.round((cur.revenue + o.grandTotal) * 100) / 100;
      map.set(o.customerId, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [periodOrders]);

  const handleSeedSample = async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    try {
      await seedSampleWorkspace(firebaseUser.uid, profile?.name || firebaseUser.displayName || 'Admin');
      notify('Sample workspace loaded with products, customers, orders, and payments.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const isEmptyWorkspace = !dataLoading && orders.length === 0 && products.length === 0 && customers.length === 0;

  return (
    <div className="space-y-6">
      {/* Page Title & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Orders, receivables, inventory valuation, and operational activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select reporting period"
            value={period}
            onChange={(e) => setPeriod(e.target.value as DateRangePreset)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              exportSalesReportPdf(
                periodOrders,
                settings,
                PERIOD_OPTIONS.find((p) => p.value === period)?.label || 'Selected period'
              )
            }
            disabled={periodOrders.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Sales report</span>
          </button>
        </div>
      </div>

      {/* Empty Workspace Onboarding Banner */}
      {isEmptyWorkspace && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Your workspace is ready
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-xl">
              Start by adding your products and customers, or load a ready-made sample dataset of
              8 SKUs, 5 customers, and 10 orders to explore analytics, demand planning, and exports.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleSeedSample()}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{seeding ? 'Loading sample data...' : 'Load sample workspace'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/products')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add product</span>
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Revenue</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(metrics.revenue, sym)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {formatCompactNumber(metrics.orderCount)} active orders
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Collected</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatCurrency(metrics.collected, sym)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.revenue > 0 ? Math.round((metrics.collected / metrics.revenue) * 100) : 0}% collection rate
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Outstanding</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
            {formatCurrency(metrics.outstanding, sym)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Unpaid receivables
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Stock value</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(metrics.stockValue, sym)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {products.length} catalog SKUs
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Low stock</p>
          <p
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              metrics.lowStockCount > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {metrics.lowStockCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            At or below reorder
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Cancelled</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {metrics.cancelledCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            In selected period
          </p>
        </div>
      </div>

      {/* Main Chart + Order Status Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Revenue &amp; order trend
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily performance across the selected period
              </p>
            </div>
          </div>

          <div className="h-64 w-full">
            {trendData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                No order revenue recorded in this period yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="shortDate"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${sym}${v}`}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [formatCurrency(Number(value), sym), 'Revenue']}
                    contentStyle={{
                      borderRadius: 8,
                      border: '1px solid #e2e8f0',
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    fill="url(#revGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Order status
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Fulfillment pipeline distribution
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {statusBreakdown.map((item) => {
                const pct =
                  periodOrders.length > 0
                    ? Math.round((item.count / periodOrders.length) * 100)
                    : 0;
                return (
                  <div key={item.status} className="py-2.5 flex items-center justify-between text-xs">
                    <StatusText label={item.label} className={item.className} />
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      <span className="text-slate-500 dark:text-slate-400">{pct}%</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 w-7 text-right">
                        {item.count}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
            <Link
              to="/orders"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <span>Manage all orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Payment Mix + Top Products + Top Customers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Payment mix</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Amount collected per method
          </p>
          <div className="h-48 w-full">
            {paymentMix.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                No payments recorded in this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={paymentMix} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="method"
                    width={96}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [formatCurrency(Number(value), sym), 'Collected']}
                    contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                  />
                  <Bar dataKey="amount" fill="#4f46e5" radius={[0, 4, 4, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Top products
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">By revenue in the period</p>
            </div>
            <Link
              to="/demand"
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Demand
            </Link>
          </div>
          {topProducts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              No product sales yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {topProducts.map((p) => (
                <div key={p.sku} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {p.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {p.sku} · {p.units} sold
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                    {formatCurrency(p.revenue, sym)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Top customers
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Highest revenue in the selected period
              </p>
            </div>
            <Link
              to="/customers"
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Directory
            </Link>
          </div>
          {topCustomers.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              No customer orders yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {topCustomers.map((c) => (
                <Link
                  key={c.id}
                  to={`/customers/${c.id}`}
                  className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {c.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {c.orders} {c.orders === 1 ? 'order' : 'orders'}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                    {formatCurrency(c.revenue, sym)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Orders + Low Stock Alerts & Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent orders
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest activity across the business
              </p>
            </div>
            <Link
              to="/orders"
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              View all
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5">Order</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Payment</th>
                  <th className="py-2.5 px-5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {orders.slice(0, 6).map((o) => {
                  const st = formatOrderStatus(o.status);
                  const pay = formatPaymentStatus(o.paymentStatus);
                  return (
                    <tr
                      key={o.id}
                      onClick={() => navigate(`/orders/${o.id}`)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-5">
                        <span className="font-mono font-medium text-indigo-600 dark:text-indigo-400">
                          {o.orderNumber}
                        </span>
                        <span className="block text-[11px] text-slate-500 font-mono tabular-nums">
                          {o.orderDate}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {o.customerName}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText label={st.label} className={st.className} />
                      </td>
                      <td className="py-3 px-4">
                        <StatusText label={pay.label} className={pay.className} />
                      </td>
                      <td className="py-3 px-5 text-right font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatCurrency(o.grandTotal, sym)}
                      </td>
                    </tr>
                  );
                })}
                {orders.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      No orders created yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Low stock alerts
                </h2>
              </div>
              <Link
                to="/inventory"
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Inventory
              </Link>
            </div>
            {metrics.lowStockProducts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                All products are currently above reorder thresholds.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {metrics.lowStockProducts.slice(0, 5).map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {p.sku} · Reorder at {p.reorderLevel}
                      </p>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums shrink-0 ${
                        p.stock === 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {p.stock} {p.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Activity feed
            </h2>
            {activityLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                Recent order, stock, and payment events will appear here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activityLogs.slice(0, 5).map((log) => (
                  <div key={log.id} className="py-2.5 text-xs">
                    <p className="text-slate-900 dark:text-slate-100 leading-snug">{log.summary}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {log.actorName} · {log.action}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
