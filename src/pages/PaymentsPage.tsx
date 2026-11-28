import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Plus, Search, Trash2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useToast } from '../context/ToastContext';
import { deletePayment, recordPayment } from '../lib/firestoreService';
import { exportPaymentsToExcel } from '../lib/exports';
import { formatCurrency, PAYMENT_METHOD_LIST, todayIsoDate } from '../lib/validators';
import { formatPaymentMethod } from '../components/StatusText';
import { Modal } from '../components/Modal';
import type { Payment, PaymentMethod } from '../types';

export function PaymentsPage() {
  const { firebaseUser, profile, payments, orders, settings } = useStore();
  const { notify } = useToast();
  const sym = settings.currencySymbol || '$';

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>('BANK_TRANSFER');
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const openBalanceOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.status !== 'CANCELLED' && o.grandTotal - o.amountPaid > 0.005
      ),
    [orders]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== 'ALL' && p.method !== methodFilter) return false;
      if (
        q &&
        !p.orderNumber.toLowerCase().includes(q) &&
        !p.customerName.toLowerCase().includes(q) &&
        !(p.reference || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [payments, search, methodFilter]);

  const metrics = useMemo(() => {
    const collected = filtered.reduce((s, p) => s + p.amount, 0);
    const methods = new Set(filtered.map((p) => p.method)).size;
    const avg = filtered.length > 0 ? collected / filtered.length : 0;
    return { collected, count: filtered.length, methods, avg };
  }, [filtered]);

  const openModal = () => {
    if (openBalanceOrders.length === 0) {
      notify('All active orders are already fully paid.', 'info');
      return;
    }
    const first = openBalanceOrders[0];
    setSelectedOrderId(first.id);
    setAmount(Math.round((first.grandTotal - first.amountPaid) * 100) / 100);
    setMethod('BANK_TRANSFER');
    setPaymentDate(todayIsoDate());
    setReference('');
    setNote('');
    setModalOpen(true);
  };

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const targetOrder = orders.find((o) => o.id === selectedOrderId);
    if (!targetOrder) return;
    setSaving(true);
    try {
      await recordPayment(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'User',
        targetOrder,
        { amount, method, paymentDate, reference, note }
      );
      setModalOpen(false);
      notify(`Payment of ${formatCurrency(amount, sym)} recorded for ${targetOrder.orderNumber}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to record payment.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Payment) => {
    if (!firebaseUser) return;
    try {
      await deletePayment(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'User',
        p,
        orders.find((o) => o.id === p.orderId)
      );
      notify('Payment removed and order balance updated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete payment.', 'error');
    }
  };

  const activeOrder = orders.find((o) => o.id === selectedOrderId);
  const maxOrderBalance = activeOrder
    ? Math.max(0, Math.round((activeOrder.grandTotal - activeOrder.amountPaid) * 100) / 100)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Payments
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track collected receipts, payment methods, and order settlements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportPaymentsToExcel(filtered)}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={openModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Record payment</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Collected</p>
          <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatCurrency(metrics.collected, sym)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Transactions</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {metrics.count}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Payment methods</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {metrics.methods}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Average receipt</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(metrics.avg, sym)}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order #, customer, or reference..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs"
            />
          </div>

          <select
            aria-label="Filter by payment method"
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="ALL">All methods</option>
            {PAYMENT_METHOD_LIST.map((m) => (
              <option key={m} value={m}>
                {formatPaymentMethod(m)}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-3">Order</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Method</th>
                <th className="py-3 px-3">Reference</th>
                <th className="py-3 px-3 text-right">Amount</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {p.paymentDate}
                  </td>
                  <td className="py-3 px-3">
                    <Link
                      to={`/orders/${p.orderId}`}
                      className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      {p.orderNumber}
                    </Link>
                  </td>
                  <td className="py-3 px-3 font-medium text-slate-900 dark:text-slate-100">
                    {p.customerName}
                  </td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-400">
                    {formatPaymentMethod(p.method)}
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-400">
                    {p.reference || '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatCurrency(p.amount, sym)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => void handleDelete(p)}
                      title="Delete payment"
                      className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-xs text-slate-500">
                    No payment transactions found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Payment Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record payment"
        subtitle="Apply a payment receipt against an open order balance."
      >
        <form onSubmit={handleRecord} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Order *
            </label>
            <select
              required
              value={selectedOrderId}
              onChange={(e) => {
                setSelectedOrderId(e.target.value);
                const ord = orders.find((o) => o.id === e.target.value);
                if (ord) {
                  setAmount(Math.round((ord.grandTotal - ord.amountPaid) * 100) / 100);
                }
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              {openBalanceOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} · {o.customerName} (Due:{' '}
                  {formatCurrency(o.grandTotal - o.amountPaid, sym)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Amount *
              </label>
              <input
                type="number"
                required
                min={0.01}
                max={maxOrderBalance}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Method
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                {PAYMENT_METHOD_LIST.map((m) => (
                  <option key={m} value={m}>
                    {formatPaymentMethod(m)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Payment date
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Reference
              </label>
              <input
                type="text"
                maxLength={100}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Receipt / Wire ID"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Note
            </label>
            <input
              type="text"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium"
            >
              {saving ? 'Saving...' : 'Save payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
