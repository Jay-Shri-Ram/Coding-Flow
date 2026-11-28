import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useToast } from '../context/ToastContext';
import { createCustomer, createOrder, updateOrder } from '../lib/firestoreService';
import {
  addDaysIsoDate,
  computeOrderTotals,
  formatCurrency,
  ORDER_STATUS_LIST,
  PAYMENT_METHOD_LIST,
  todayIsoDate,
} from '../lib/validators';
import { formatOrderStatus, formatPaymentMethod } from '../components/StatusText';
import { Modal } from '../components/Modal';
import type {
  CustomerType,
  DiscountType,
  OrderItem,
  OrderStatus,
  PaymentMethod,
} from '../types';

export function OrderFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const { firebaseUser, profile, orders, products, customers, settings } = useStore();
  const { notify } = useToast();
  const navigate = useNavigate();

  const existingOrder = useMemo(() => orders.find((o) => o.id === id), [orders, id]);
  const sym = settings.currencySymbol || '$';

  const [customerId, setCustomerId] = useState('');
  const [orderDate, setOrderDate] = useState(todayIsoDate());
  const [dueDate, setDueDate] = useState(addDaysIsoDate(todayIsoDate(), 14));
  const [status, setStatus] = useState<OrderStatus>('PENDING');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [items, setItems] = useState<OrderItem[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType>('FIXED');
  const [discountValue, setDiscountValue] = useState(0);
  const [taxRate, setTaxRate] = useState(settings.defaultTaxRate ?? 8.5);
  const [shippingFee, setShippingFee] = useState(0);
  const [amountPaidNow, setAmountPaidNow] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('BANK_TRANSFER');
  const [paymentReference, setPaymentReference] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Quick-add customer modal
  const [newCustOpen, setNewCustOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustCompany, setNewCustCompany] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newCustType, setNewCustType] = useState<CustomerType>('RETAIL');

  useEffect(() => {
    if (isEdit && existingOrder) {
      setCustomerId(existingOrder.customerId);
      setOrderDate(existingOrder.orderDate);
      setDueDate(existingOrder.dueDate || '');
      setStatus(existingOrder.status);
      setItems(existingOrder.items);
      setDiscountType(existingOrder.discountType);
      setDiscountValue(existingOrder.discountValue);
      setTaxRate(existingOrder.taxRate);
      setShippingFee(existingOrder.shippingFee);
      setAmountPaidNow(existingOrder.amountPaid);
      setNotes(existingOrder.notes || '');
    } else if (!isEdit && customers.length > 0 && !customerId) {
      setCustomerId(customers[0].id);
    }
  }, [isEdit, existingOrder, customers, customerId]);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).sort(),
    [products]
  );

  const filteredProducts = useMemo(() => {
    return products.filter(
      (p) => p.status === 'ACTIVE' && (categoryFilter === 'ALL' || p.category === categoryFilter)
    );
  }, [products, categoryFilter]);

  const totals = useMemo(
    () =>
      computeOrderTotals({
        items,
        discountType,
        discountValue,
        taxRate,
        shippingFee,
        amountPaid: isEdit ? existingOrder?.amountPaid || 0 : amountPaidNow,
      }),
    [items, discountType, discountValue, taxRate, shippingFee, amountPaidNow, isEdit, existingOrder]
  );

  const addProductLine = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      if (idx >= 0) {
        return prev.map((line, i) => {
          if (i !== idx) return line;
          const nextQty = line.quantity + 1;
          return {
            ...line,
            quantity: nextQty,
            lineTotal: Math.max(0, Math.round((nextQty * line.unitPrice - line.discount) * 100) / 100),
          };
        });
      }
      if (prev.length >= 50) {
        notify('Orders are limited to 50 line items.', 'error');
        return prev;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          unit: prod.unit,
          quantity: 1,
          unitPrice: prod.salePrice,
          costPrice: prod.costPrice,
          discount: 0,
          lineTotal: prod.salePrice,
        },
      ];
    });
  };

  const updateLine = (index: number, patch: Partial<OrderItem>) => {
    setItems((prev) =>
      prev.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, ...patch };
        const qty = Math.max(1, Number(next.quantity) || 1);
        const price = Math.max(0, Number(next.unitPrice) || 0);
        const disc = Math.max(0, Math.min(qty * price, Number(next.discount) || 0));
        return {
          ...next,
          quantity: qty,
          unitPrice: price,
          discount: disc,
          lineTotal: Math.max(0, Math.round((qty * price - disc) * 100) / 100),
        };
      })
    );
  };

  const removeLine = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !newCustName.trim()) return;
    try {
      const createdId = await createCustomer(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'User',
        {
          name: newCustName,
          company: newCustCompany,
          phone: newCustPhone,
          email: newCustEmail,
          type: newCustType,
          creditLimit: 5000,
          status: 'ACTIVE',
        }
      );
      setCustomerId(createdId);
      setNewCustOpen(false);
      setNewCustName('');
      setNewCustCompany('');
      setNewCustPhone('');
      setNewCustEmail('');
      notify('Customer added and selected.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create customer.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const customer = customers.find((c) => c.id === customerId);
    if (!customer) {
      notify('Please select or add a customer first.', 'error');
      return;
    }
    if (items.length === 0) {
      notify('Add at least one product to the order.', 'error');
      return;
    }

    setSaving(true);
    try {
      const actor = profile?.name || firebaseUser.displayName || 'User';
      if (isEdit && existingOrder) {
        await updateOrder(firebaseUser.uid, actor, existingOrder, {
          customer,
          orderDate,
          dueDate,
          status,
          items,
          discountType,
          discountValue,
          taxRate,
          shippingFee,
          notes,
        });
        notify(`Order ${existingOrder.orderNumber} updated.`);
        navigate(`/orders/${existingOrder.id}`);
      } else {
        const newId = await createOrder(
          firebaseUser.uid,
          actor,
          settings,
          orders.length,
          products,
          {
            customer,
            orderDate,
            dueDate,
            status,
            items,
            discountType,
            discountValue,
            taxRate,
            shippingFee,
            amountPaidNow,
            paymentMethod,
            paymentReference,
            notes,
          }
        );
        notify('Order created and inventory updated.');
        navigate(`/orders/${newId}`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save order.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (isEdit && !existingOrder) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-400">Order not found.</p>
        <Link
          to="/orders"
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to orders
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to={isEdit ? `/orders/${id}` : '/orders'}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {isEdit ? `Edit ${existingOrder?.orderNumber}` : 'Create new order'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select customer, add catalog line items, and configure billing totals.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to={isEdit ? `/orders/${id}` : '/orders'}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            {saving ? 'Saving...' : isEdit ? 'Save changes' : 'Create order'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Customer & Order Items */}
        <div className="lg:col-span-2 space-y-6">
          {/* Customer & Schedule */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Customer &amp; schedule
              </h2>
              <button
                type="button"
                onClick={() => setNewCustOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> New customer
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Customer *
                </label>
                <select
                  required
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">Select a customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.company ? ` — ${c.company}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OrderStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {ORDER_STATUS_LIST.map((st) => (
                    <option key={st} value={st}>
                      {formatOrderStatus(st).label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Order date
                </label>
                <input
                  type="date"
                  required
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Due date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Order Items */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Order items
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter catalog category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                >
                  <option value="ALL">All categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Add product to order"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      addProductLine(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/40 text-xs font-medium text-indigo-700 dark:text-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">+ Add product to order...</option>
                  {filteredProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} · {p.name} ({formatCurrency(p.salePrice, sym)} · {p.stock} {p.unit} on hand)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {items.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No line items yet. Select a product above to add it to this order.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3">Product</th>
                      <th className="py-2 px-2 w-24 text-right">Qty</th>
                      <th className="py-2 px-2 w-28 text-right">Price</th>
                      <th className="py-2 px-2 w-28 text-right">Discount</th>
                      <th className="py-2 pl-2 text-right">Line total</th>
                      <th className="py-2 pl-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {items.map((line, idx) => (
                      <tr key={`${line.productId}-${idx}`}>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {line.name}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500">
                            {line.sku} · {line.unit}
                          </p>
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="number"
                            min={1}
                            value={line.quantity}
                            onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })}
                            className="w-full text-right font-mono tabular-nums px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={line.unitPrice}
                            onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) })}
                            className="w-full text-right font-mono tabular-nums px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={line.discount}
                            onChange={(e) => updateLine(idx, { discount: Number(e.target.value) })}
                            className="w-full text-right font-mono tabular-nums px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(line.lineTotal, sym)}
                        </td>
                        <td className="py-2.5 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeLine(idx)}
                            aria-label="Remove line item"
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Notes
              </label>
              <textarea
                rows={3}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Delivery instructions, PO reference, or internal notes..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Totals & Initial Payment */}
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Totals</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Discount type
                </label>
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="FIXED">Fixed</option>
                  <option value="PERCENT">Percent</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Discount value
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Tax (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Shipping fee
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={shippingFee}
                  onChange={(e) => setShippingFee(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Subtotal</span>
                <span className="font-mono tabular-nums">{formatCurrency(totals.subtotal, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Discount</span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  -{formatCurrency(totals.discountAmount, sym)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Tax ({totals.taxRate}%)</span>
                <span className="font-mono tabular-nums">{formatCurrency(totals.taxAmount, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Shipping</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(totals.shippingFee, sym)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between text-sm font-semibold">
                <span className="text-slate-900 dark:text-white">Grand total</span>
                <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                  {formatCurrency(totals.grandTotal, sym)}
                </span>
              </div>
            </div>

            {!isEdit && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Initial payment (optional)
                </h3>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Amount received now
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={0}
                      max={totals.grandTotal}
                      step="0.01"
                      value={amountPaidNow}
                      onChange={(e) => setAmountPaidNow(Number(e.target.value))}
                      className="flex-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setAmountPaidNow(totals.grandTotal)}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Full
                    </button>
                  </div>
                </div>
                {amountPaidNow > 0 && (
                  <>
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                        Method
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        {PAYMENT_METHOD_LIST.map((m) => (
                          <option key={m} value={m}>
                            {formatPaymentMethod(m)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                        Reference
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder="TXN / Receipt ID"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Create Customer Modal */}
      <Modal
        open={newCustOpen}
        onClose={() => setNewCustOpen(false)}
        title="Add customer"
        subtitle="Create a customer record and immediately attach it to this order."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Name *
              </label>
              <input
                type="text"
                required
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Company
              </label>
              <input
                type="text"
                value={newCustCompany}
                onChange={(e) => setNewCustCompany(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Phone
              </label>
              <input
                type="text"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email
              </label>
              <input
                type="email"
                value={newCustEmail}
                onChange={(e) => setNewCustEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Type
            </label>
            <select
              value={newCustType}
              onChange={(e) => setNewCustType(e.target.value as CustomerType)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <option value="RETAIL">Retail</option>
              <option value="WHOLESALE">Wholesale</option>
              <option value="DISTRIBUTOR">Distributor</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewCustOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={(e) => void handleQuickCreateCustomer(e)}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
            >
              Save customer
            </button>
          </div>
        </div>
      </Modal>
    </form>
  );
}
