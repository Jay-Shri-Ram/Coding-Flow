import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatCurrency } from '../lib/validators';
import {
  formatCustomerType,
  formatEntityStatus,
  formatOrderStatus,
  formatPaymentMethod,
  formatPaymentStatus,
  StatusText,
} from '../components/StatusText';

export function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { customers, orders, payments, settings } = useStore();
  const navigate = useNavigate();
  const sym = settings.currencySymbol || '$';

  const customer = useMemo(() => customers.find((c) => c.id === id), [customers, id]);
  const customerOrders = useMemo(
    () => (customer ? orders.filter((o) => o.customerId === customer.id) : []),
    [orders, customer]
  );
  const customerPayments = useMemo(
    () => (customer ? payments.filter((p) => p.customerId === customer.id) : []),
    [payments, customer]
  );

  const summary = useMemo(() => {
    const active = customerOrders.filter((o) => o.status !== 'CANCELLED');
    const revenue = active.reduce((s, o) => s + o.grandTotal, 0);
    const paid = active.reduce((s, o) => s + o.amountPaid, 0);
    const outstanding = Math.max(0, revenue - paid);
    return { orderCount: active.length, revenue, paid, outstanding };
  }, [customerOrders]);

  if (!customer) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Customer not found</p>
        <Link
          to="/customers"
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to customers
        </Link>
      </div>
    );
  }

  const st = formatEntityStatus(customer.status);
  const creditUtil =
    customer.creditLimit > 0
      ? Math.min(100, Math.round((summary.outstanding / customer.creditLimit) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/customers"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {customer.name}
              </h1>
              <StatusText label={st.label} className={st.className} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {[customer.company, formatCustomerType(customer.type), customer.city, customer.country]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate('/orders/new')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New order</span>
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Lifetime revenue</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(summary.revenue, sym)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {summary.orderCount} active orders
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Paid</p>
          <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatCurrency(summary.paid, sym)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Outstanding</p>
          <p className="mt-1 font-mono text-xl font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
            {formatCurrency(summary.outstanding, sym)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Credit limit</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(customer.creditLimit, sym)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {creditUtil}% utilized
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Order history
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-5">Order</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Payment</th>
                    <th className="py-2.5 px-5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {customerOrders.map((o) => {
                    const ost = formatOrderStatus(o.status);
                    const pst = formatPaymentStatus(o.paymentStatus);
                    return (
                      <tr
                        key={o.id}
                        onClick={() => navigate(`/orders/${o.id}`)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-3 px-5 font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                          {o.orderNumber}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {o.orderDate}
                        </td>
                        <td className="py-3 px-3">
                          <StatusText label={ost.label} className={ost.className} />
                        </td>
                        <td className="py-3 px-3">
                          <StatusText label={pst.label} className={pst.className} />
                        </td>
                        <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums">
                          {formatCurrency(o.grandTotal, sym)}
                        </td>
                      </tr>
                    );
                  })}
                  {customerOrders.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                        No orders placed yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Payments
            </h2>
            {customerPayments.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No payments recorded for this customer.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {customerPayments.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {p.orderNumber} · {formatPaymentMethod(p.method)}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">{p.paymentDate}</p>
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

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs h-fit">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Account details
          </h2>
          <dl className="space-y-2.5">
            <div>
              <dt className="text-slate-500">Company</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">
                {customer.company || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Email</dt>
              <dd className="text-slate-900 dark:text-slate-100">{customer.email || '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Phone</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {customer.phone || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Tax / GST number</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {customer.taxNumber || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Address</dt>
              <dd className="text-slate-900 dark:text-slate-100">
                {[customer.address, customer.city, customer.country].filter(Boolean).join(', ') ||
                  '—'}
              </dd>
            </div>
            {customer.notes && (
              <div>
                <dt className="text-slate-500">Notes</dt>
                <dd className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {customer.notes}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>
    </div>
  );
}
