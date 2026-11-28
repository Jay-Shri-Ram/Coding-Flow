import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CreditCard, FileText, Pencil, Trash2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useToast } from '../context/ToastContext';
import { deleteOrder, recordPayment, updateOrderStatus } from '../lib/firestoreService';
import { exportOrderInvoicePdf } from '../lib/exports';
import {
  formatCurrency,
  ORDER_STATUS_LIST,
  PAYMENT_METHOD_LIST,
  todayIsoDate,
} from '../lib/validators';
import {
  formatOrderStatus,
  formatPaymentMethod,
  formatPaymentStatus,
  StatusText,
} from '../components/StatusText';
import { Modal } from '../components/Modal';
import type { OrderStatus, PaymentMethod } from '../types';

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { firebaseUser, profile, isAdmin, orders, customers, products, payments, settings } =
    useStore();
  const { notify } = useToast();
  const navigate = useNavigate();

  const order = useMemo(() => orders.find((o) => o.id === id), [orders, id]);
  const customer = useMemo(
    () => (order ? customers.find((c) => c.id === order.customerId) : undefined),
    [customers, order]
  );
  const orderPayments = useMemo(
    () => (order ? payments.filter((p) => p.orderId === order.id) : []),
    [payments, order]
  );

  const sym = settings.currencySymbol || '$';

  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('BANK_TRANSFER');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [busy, setBusy] = useState(false);

  if (!order) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Order not found</p>
        <Link
          to="/orders"
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to orders
        </Link>
      </div>
    );
  }

  const balanceDue = Math.max(0, Math.round((order.grandTotal - order.amountPaid) * 100) / 100);
  const st = formatOrderStatus(order.status);
  const paySt = formatPaymentStatus(order.paymentStatus);
  const canChangeStatus =
    isAdmin || (order.status !== 'CANCELLED' && order.status !== 'DELIVERED');
  const canEditOrder = isAdmin || (order.status !== 'CANCELLED' && order.status !== 'DELIVERED');
  const canRecordPayment = order.status !== 'CANCELLED' && balanceDue > 0;

  const handleStatusChange = async (next: OrderStatus) => {
    if (!firebaseUser || next === order.status) return;
    setBusy(true);
    try {
      await updateOrderStatus(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'User',
        order,
        next,
        products
      );
      notify(`Order ${order.orderNumber} marked as ${formatOrderStatus(next).label}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || payAmount <= 0) return;
    setBusy(true);
    try {
      await recordPayment(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'User',
        order,
        {
          amount: payAmount,
          method: payMethod,
          paymentDate: payDate,
          reference: payRef,
          note: payNote,
        }
      );
      setPayOpen(false);
      setPayRef('');
      setPayNote('');
      notify(`Payment of ${formatCurrency(payAmount, sym)} recorded.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to record payment.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!firebaseUser) return;
    setBusy(true);
    try {
      await deleteOrder(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'User',
        order
      );
      notify(`Order ${order.orderNumber} deleted.`);
      navigate('/orders');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete order.', 'error');
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/orders"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {order.orderNumber}
              </h1>
              <StatusText label={st.label} className={st.className} />
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <StatusText label={paySt.label} className={paySt.className} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              Ordered {order.orderDate}
              {order.dueDate ? ` · Due ${order.dueDate}` : ''}
              {order.shippedDate ? ` · Shipped ${order.shippedDate}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canRecordPayment && (
            <button
              type="button"
              onClick={() => {
                setPayAmount(balanceDue);
                setPayOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Record payment</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => exportOrderInvoicePdf(order, customer, settings)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>PDF invoice</span>
          </button>
          {canEditOrder && (
            <Link
              to={`/orders/${order.id}/edit`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit</span>
            </Link>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 cols: Items & Payments */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Items</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-5">Product</th>
                    <th className="py-2.5 px-3 text-right">Quantity</th>
                    <th className="py-2.5 px-3 text-right">Unit price</th>
                    <th className="py-2.5 px-3 text-right">Discount</th>
                    <th className="py-2.5 px-5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {order.items.map((item, idx) => (
                    <tr key={`${item.productId}-${idx}`}>
                      <td className="py-3 px-5">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{item.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">{item.sku}</p>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatCurrency(item.unitPrice, sym)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500">
                        {item.discount > 0 ? `-${formatCurrency(item.discount, sym)}` : '—'}
                      </td>
                      <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrency(item.lineTotal, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex justify-end">
              <div className="w-full max-w-xs space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Subtotal</span>
                  <span className="font-mono tabular-nums">{formatCurrency(order.subtotal, sym)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Discount</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrency(order.discountAmount, sym)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Tax ({order.taxRate}%)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(order.taxAmount, sym)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Shipping</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(order.shippingFee, sym)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between text-sm font-semibold">
                  <span className="text-slate-900 dark:text-white">Grand total</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(order.grandTotal, sym)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Paid</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(order.amountPaid, sym)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-amber-700 dark:text-amber-400">
                  <span>Balance due</span>
                  <span className="font-mono tabular-nums">{formatCurrency(balanceDue, sym)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Payments linked to this order */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Payment history
              </h2>
              {canRecordPayment && (
                <button
                  type="button"
                  onClick={() => {
                    setPayAmount(balanceDue);
                    setPayOpen(true);
                  }}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  + Record payment
                </button>
              )}
            </div>

            {orderPayments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                No payments recorded against this order yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {orderPayments.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {formatPaymentMethod(p.method)}
                        {p.reference ? (
                          <span className="font-mono text-slate-500 ml-2">#{p.reference}</span>
                        ) : null}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {p.paymentDate}
                        {p.note ? ` · ${p.note}` : ''}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatCurrency(p.amount, sym)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right col: Status control, Customer info, Notes */}
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Change status
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {ORDER_STATUS_LIST.map((stOpt) => {
                const active = order.status === stOpt;
                return (
                  <button
                    key={stOpt}
                    type="button"
                    disabled={busy || !canChangeStatus || active}
                    onClick={() => void handleStatusChange(stOpt)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40'
                    }`}
                  >
                    {formatOrderStatus(stOpt).label}
                  </button>
                );
              })}
            </div>
            {!canChangeStatus && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Order is locked in a terminal state ({st.label}).
              </p>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2 text-xs">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
              Customer
            </h2>
            <Link
              to={`/customers/${order.customerId}`}
              className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline block"
            >
              {order.customerName}
            </Link>
            {customer?.company && (
              <p className="text-slate-600 dark:text-slate-400">{customer.company}</p>
            )}
            {customer?.email && (
              <p className="text-slate-600 dark:text-slate-400">{customer.email}</p>
            )}
            {customer?.phone && (
              <p className="text-slate-600 dark:text-slate-400 font-mono">{customer.phone}</p>
            )}
            {(customer?.address || customer?.city) && (
              <p className="text-slate-500 dark:text-slate-400 pt-1">
                {[customer.address, customer.city, customer.country].filter(Boolean).join(', ')}
              </p>
            )}
          </div>

          {order.notes && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Notes
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-wrap">
                {order.notes}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Record Payment Modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={`Record payment for ${order.orderNumber}`}
        subtitle={`Remaining balance: ${formatCurrency(balanceDue, sym)}`}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Amount *
              </label>
              <input
                type="number"
                required
                min={0.01}
                max={balanceDue}
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Method
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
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
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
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
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Wire / receipt ref"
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
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium"
            >
              {busy ? 'Recording...' : 'Save payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
