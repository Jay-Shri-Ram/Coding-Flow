import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Download, FileText, Search } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useToast } from '../context/ToastContext';
import { recordStockMovement } from '../lib/firestoreService';
import { exportInventoryToExcel, exportStockReportPdf } from '../lib/exports';
import { formatCompactNumber, formatCurrency, MOVEMENT_TYPE_LIST } from '../lib/validators';
import { formatMovementType, formatStockState, StatusText } from '../components/StatusText';
import { Modal } from '../components/Modal';
import type { MovementType, Product } from '../types';

export function InventoryPage() {
  const { firebaseUser, profile, products, stockMovements, settings } = useStore();
  const { notify } = useToast();
  const sym = settings.currencySymbol || '$';

  const [tab, setTab] = useState<'STOCK' | 'LEDGER'>('STOCK');
  const [search, setSearch] = useState('');
  const [locationFilter, setLocationFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [moveType, setMoveType] = useState<MovementType>('IN');
  const [quantity, setQuantity] = useState(10);
  const [unitCost, setUnitCost] = useState(0);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const locations = useMemo(
    () =>
      Array.from(
        new Set(products.map((p) => p.warehouseLocation).filter(Boolean) as string[])
      ).sort(),
    [products]
  );

  const metrics = useMemo(() => {
    const units = products.reduce((s, p) => s + p.stock, 0);
    const stockValue = products.reduce((s, p) => s + p.stock * p.costPrice, 0);
    const retailValue = products.reduce((s, p) => s + p.stock * p.salePrice, 0);
    const lowOrOut = products.filter((p) => p.stock <= p.reorderLevel).length;
    return { units, stockValue, retailValue, lowOrOut };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (locationFilter !== 'ALL' && p.warehouseLocation !== locationFilter) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.sku.toLowerCase().includes(q) &&
        !(p.warehouseLocation || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [products, search, locationFilter]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockMovements.filter((m) => {
      if (
        q &&
        !m.productName.toLowerCase().includes(q) &&
        !m.sku.toLowerCase().includes(q) &&
        !(m.reference || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [stockMovements, search]);

  const openMovementModal = (product?: Product) => {
    const target = product || products[0];
    if (!target) {
      notify('Add at least one product before recording stock movements.', 'info');
      return;
    }
    setSelectedProductId(target.id);
    setMoveType('IN');
    setQuantity(10);
    setUnitCost(target.costPrice);
    setReference('');
    setNote('');
    setModalOpen(true);
  };

  const handleMovementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const product = products.find((p) => p.id === selectedProductId);
    if (!product) return;
    setSaving(true);
    try {
      await recordStockMovement(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'User',
        product,
        {
          type: moveType,
          quantity,
          unitCost,
          reference,
          note,
        }
      );
      setModalOpen(false);
      notify(`Stock updated for ${product.sku}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Stock movement failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const selectedProduct = products.find((p) => p.id === selectedProductId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Inventory
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track units on hand, cost &amp; retail valuations, and audit stock movements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportStockReportPdf(products, settings)}
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>PDF report</span>
          </button>
          <button
            type="button"
            onClick={() => exportInventoryToExcel(products, stockMovements)}
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => openMovementModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Record movement</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Units on hand</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCompactNumber(metrics.units)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Stock value (cost)</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(metrics.stockValue, sym)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Retail value</p>
          <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatCurrency(metrics.retailValue, sym)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Low / out</p>
          <p
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              metrics.lowOrOut > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {metrics.lowOrOut}
          </p>
        </div>
      </div>

      {/* Tabs + Filter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('STOCK')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'STOCK'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Stock levels
            </button>
            <button
              type="button"
              onClick={() => setTab('LEDGER')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'LEDGER'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Movement ledger ({stockMovements.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[220px]">
            <div className="relative max-w-xs w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, product, or ref..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs"
              />
            </div>

            {tab === 'STOCK' && locations.length > 0 && (
              <select
                aria-label="Filter by warehouse location"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="ALL">All locations</option>
                {locations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {tab === 'STOCK' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-3">Warehouse</th>
                  <th className="py-3 px-3 text-right">On hand</th>
                  <th className="py-3 px-3 text-right">Reorder level</th>
                  <th className="py-3 px-3">State</th>
                  <th className="py-3 px-3 text-right">Cost value</th>
                  <th className="py-3 px-3 text-right">Retail value</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredProducts.map((p) => {
                  const state = formatStockState(p.stock, p.reorderLevel);
                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{p.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {p.sku} · {p.category}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-400">
                        {p.warehouseLocation || '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {p.stock} {p.unit}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {p.reorderLevel}
                      </td>
                      <td className="py-3 px-3">
                        <StatusText label={state.label} className={state.className} />
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatCurrency(p.stock * p.costPrice, sym)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrency(p.stock * p.salePrice, sym)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openMovementModal(p)}
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                        >
                          Adjust
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-xs text-slate-500">
                      No matching inventory items.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-3">Movement type</th>
                  <th className="py-3 px-3 text-right">Delta</th>
                  <th className="py-3 px-3 text-right">Before → After</th>
                  <th className="py-3 px-3 text-right">Unit cost</th>
                  <th className="py-3 px-3">Reference</th>
                  <th className="py-3 px-4">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredMovements.map((m) => {
                  const mt = formatMovementType(m.type);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {m.productName}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">{m.sku}</p>
                      </td>
                      <td className="py-3 px-3">
                        <StatusText label={mt.label} className={mt.className} />
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                          m.quantity >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {m.quantity >= 0 ? `+${m.quantity}` : m.quantity}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {m.previousStock} → {m.newStock}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatCurrency(m.unitCost, sym)}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-300">
                        {m.reference || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                        {m.note || '—'}
                      </td>
                    </tr>
                  );
                })}
                {filteredMovements.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                      No stock movements recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Stock Movement Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record stock movement"
        subtitle="Update warehouse inventory and append an immutable audit ledger record."
      >
        <form onSubmit={handleMovementSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Product *
            </label>
            <select
              required
              value={selectedProductId}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                const p = products.find((x) => x.id === e.target.value);
                if (p) setUnitCost(p.costPrice);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} · {p.name} (On hand: {p.stock} {p.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Movement type
              </label>
              <select
                value={moveType}
                onChange={(e) => setMoveType(e.target.value as MovementType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                {MOVEMENT_TYPE_LIST.map((mt) => (
                  <option key={mt} value={mt}>
                    {formatMovementType(mt).label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {moveType === 'ADJUSTMENT' ? 'New stock count *' : 'Quantity *'}
              </label>
              <input
                type="number"
                required
                min={moveType === 'ADJUSTMENT' ? 0 : 1}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Unit cost
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={unitCost}
                onChange={(e) => setUnitCost(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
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
                placeholder="PO #, RMA #, Cycle count"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
          </div>

          {selectedProduct && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Current stock: <strong className="font-mono text-slate-900 dark:text-slate-100">{selectedProduct.stock} {selectedProduct.unit}</strong>
            </p>
          )}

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
              {saving ? 'Recording...' : 'Apply movement'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
