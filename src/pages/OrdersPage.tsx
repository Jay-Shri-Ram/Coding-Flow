import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, Eye, FileText, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useToast } from '../context/ToastContext';
import { deleteOrder, updateOrderStatus } from '../lib/firestoreService';
import { exportOrderInvoicePdf, exportOrdersToExcel } from '../lib/exports';
import { formatCurrency, ORDER_STATUS_LIST, PAYMENT_STATUS_LIST } from '../lib/validators';
import { formatOrderStatus, formatPaymentStatus, StatusText } from '../components/StatusText';
import type { Order, OrderStatus, PaymentStatus } from '../types';

const PAGE_SIZE = 12;

export function OrdersPage() {
  const { firebaseUser, profile, orders, products, customers, settings } = useStore();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  const sym = settings.currencySymbol || '$';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (paymentFilter !== 'ALL' && o.paymentStatus !== paymentFilter) return false;
      if (
        q &&
        !o.orderNumber.toLowerCase().includes(q) &&
        !o.customerName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, search, statusFilter, paymentFilter]);

  const summary = useMemo(() => {
    const active = filtered.filter((o) => o.status !== 'CANCELLED');
    const revenue = active.reduce((s, o) => s + o.grandTotal, 0);
    const collected = active.reduce((s, o) => s + o.amountPaid, 0);
    return {
      count: filtered.length,
      revenue,
      collected,
      outstanding: Math.max(0, revenue - collected),
    };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    const pageIds = paginated.map((o) => o.id);
    const allSelected = pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleBulkStatus = async (newStatus: OrderStatus) => {
    if (!firebaseUser || selectedIds.length === 0) return;
    setBusy(true);
    try {
      const targets = orders.filter(
        (o) => selectedIds.includes(o.id) && o.status !== 'CANCELLED' && o.status !== 'DELIVERED'
      );
      for (const ord of targets) {
        await updateOrderStatus(
          firebaseUser.uid,
          profile?.name || firebaseUser.displayName || 'User',
          ord,
          newStatus,
          products
        );
      }
      setSelectedIds([]);
      notify(`Updated ${targets.length} order(s) to ${formatOrderStatus(newStatus).label}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update order status.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (order: Order) => {
    if (!firebaseUser) return;
    setBusy(true);
    try {
      await deleteOrder(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'User',
        order
      );
      setSelectedIds((prev) => prev.filter((id) => id !== order.id));
      notify(`Deleted order ${order.orderNumber}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete order.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setPaymentFilter('ALL');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Orders
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Create sales orders, update fulfillment states, and export invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportOrdersToExcel(filtered, sym)}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/orders/new')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New order</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Orders</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {summary.count}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Revenue</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(summary.revenue, sym)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Collected</p>
          <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatCurrency(summary.collected, sym)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Outstanding</p>
          <p className="mt-1 font-mono text-xl font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
            {formatCurrency(summary.outstanding, sym)}
          </p>
        </div>
      </div>

      {/* Filter Bar & Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search order # or customer..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            aria-label="Filter by order status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All statuses</option>
            {ORDER_STATUS_LIST.map((st) => (
              <option key={st} value={st}>
                {formatOrderStatus(st).label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by payment status"
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All payments</option>
            {PAYMENT_STATUS_LIST.map((ps: PaymentStatus) => (
              <option key={ps} value={ps}>
                {formatPaymentStatus(ps).label}
              </option>
            ))}
          </select>

          {(search || statusFilter !== 'ALL' || paymentFilter !== 'ALL') && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Bulk selection bar */}
        {selectedIds.length > 0 && (
          <div className="px-4 py-2.5 bg-indigo-50/70 dark:bg-indigo-950/40 border-b border-indigo-100 dark:border-indigo-900/50 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-medium text-indigo-900 dark:text-indigo-200">
              {selectedIds.length} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-600 dark:text-slate-400">Mark as:</span>
              {(['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'] as OrderStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleBulkStatus(st)}
                  className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
                >
                  {formatOrderStatus(st).label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2 py-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Clear selection
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all orders on page"
                    checked={
                      paginated.length > 0 && paginated.every((o) => selectedIds.includes(o.id))
                    }
                    onChange={toggleSelectAll}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                </th>
                <th className="py-3 px-3">Order</th>
                <th className="py-3 px-3">Date</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Payment</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3 text-right">Paid</th>
                <th className="py-3 pl-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {paginated.map((o) => {
                const st = formatOrderStatus(o.status);
                const pay = formatPaymentStatus(o.paymentStatus);
                const canEdit = o.status !== 'CANCELLED' && o.status !== 'DELIVERED';
                return (
                  <tr
                    key={o.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 pl-4 pr-2">
                      <input
                        type="checkbox"
                        aria-label={`Select order ${o.orderNumber}`}
                        checked={selectedIds.includes(o.id)}
                        onChange={() => toggleSelect(o.id)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <Link
                        to={`/orders/${o.id}`}
                        className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        {o.orderNumber}
                      </Link>
                      <span className="block text-[11px] text-slate-500">
                        {o.items.length} {o.items.length === 1 ? 'item' : 'items'}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {o.orderDate}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900 dark:text-slate-100">
                      <Link to={`/customers/${o.customerId}`} className="hover:underline">
                        {o.customerName}
                      </Link>
                    </td>
                    <td className="py-3 px-3">
                      <StatusText label={st.label} className={st.className} />
                    </td>
                    <td className="py-3 px-3">
                      <StatusText label={pay.label} className={pay.className} />
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      {formatCurrency(o.grandTotal, sym)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatCurrency(o.amountPaid, sym)}
                    </td>
                    <td className="py-3 pl-3 pr-4">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          to={`/orders/${o.id}`}
                          title="View order"
                          className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Link>
                        {canEdit && (
                          <Link
                            to={`/orders/${o.id}/edit`}
                            title="Edit order"
                            className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Link>
                        )}
                        <button
                          type="button"
                          title="Download PDF invoice"
                          onClick={() =>
                            exportOrderInvoicePdf(
                              o,
                              customers.find((c) => c.id === o.customerId),
                              settings
                            )
                          }
                          className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete order"
                          disabled={busy}
                          onClick={() => void handleDelete(o)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {paginated.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-12 text-center">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      No orders found
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Create your first order or adjust your search filters.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filtered.length > PAGE_SIZE && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span className="tabular-nums">
              Page {safePage} of {totalPages} · {filtered.length} orders
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
