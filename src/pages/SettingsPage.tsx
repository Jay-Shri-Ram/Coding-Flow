import React, { useEffect, useState } from 'react';
import { Database, Save } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useToast } from '../context/ToastContext';
import { seedSampleWorkspace, updateWorkspaceSettings } from '../lib/firestoreService';

const CURRENCIES = [
  { code: 'USD', symbol: '$', label: 'USD ($) — US Dollar' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) — Euro' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) — British Pound' },
  { code: 'INR', symbol: '₹', label: 'INR (₹) — Indian Rupee' },
  { code: 'CAD', symbol: 'C$', label: 'CAD (C$) — Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', label: 'AUD (A$) — Australian Dollar' },
];

export function SettingsPage() {
  const { firebaseUser, profile, settings, darkMode, toggleDarkMode } = useStore();
  const { notify } = useToast();

  const [companyName, setCompanyName] = useState(settings.companyName);
  const [currency, setCurrency] = useState(settings.currency);
  const [currencySymbol, setCurrencySymbol] = useState(settings.currencySymbol);
  const [defaultTaxRate, setDefaultTaxRate] = useState(settings.defaultTaxRate);
  const [invoicePrefix, setInvoicePrefix] = useState(settings.invoicePrefix);
  const [companyEmail, setCompanyEmail] = useState(settings.companyEmail || '');
  const [companyPhone, setCompanyPhone] = useState(settings.companyPhone || '');
  const [companyAddress, setCompanyAddress] = useState(settings.companyAddress || '');
  const [taxNumber, setTaxNumber] = useState(settings.taxNumber || '');
  const [lowStockThreshold, setLowStockThreshold] = useState(settings.lowStockThreshold);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    setCompanyName(settings.companyName);
    setCurrency(settings.currency);
    setCurrencySymbol(settings.currencySymbol);
    setDefaultTaxRate(settings.defaultTaxRate);
    setInvoicePrefix(settings.invoicePrefix);
    setCompanyEmail(settings.companyEmail || '');
    setCompanyPhone(settings.companyPhone || '');
    setCompanyAddress(settings.companyAddress || '');
    setTaxNumber(settings.taxNumber || '');
    setLowStockThreshold(settings.lowStockThreshold);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSaving(true);
    try {
      await updateWorkspaceSettings(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'User',
        {
          companyName,
          currency,
          currencySymbol,
          defaultTaxRate,
          invoicePrefix,
          companyEmail,
          companyPhone,
          companyAddress,
          taxNumber,
          lowStockThreshold,
        }
      );
      notify('Workspace settings saved.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    try {
      await seedSampleWorkspace(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'User'
      );
      notify('Sample products, customers, orders, and payments added to workspace.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load sample dataset.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Company invoice profile, billing currency, default tax rates, and appearance.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Company details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Company name *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tax / GST number
              </label>
              <input
                type="text"
                maxLength={60}
                value={taxNumber}
                onChange={(e) => setTaxNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Billing email
              </label>
              <input
                type="email"
                maxLength={160}
                value={companyEmail}
                onChange={(e) => setCompanyEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Phone
              </label>
              <input
                type="text"
                maxLength={40}
                value={companyPhone}
                onChange={(e) => setCompanyPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Business address
              </label>
              <input
                type="text"
                maxLength={300}
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Billing &amp; inventory defaults
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Currency
              </label>
              <select
                value={currency}
                onChange={(e) => {
                  const found = CURRENCIES.find((c) => c.code === e.target.value);
                  setCurrency(e.target.value);
                  if (found) setCurrencySymbol(found.symbol);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Invoice / order prefix
              </label>
              <input
                type="text"
                required
                maxLength={20}
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default tax rate (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={defaultTaxRate}
                onChange={(e) => setDefaultTaxRate(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default low-stock threshold
              </label>
              <input
                type="number"
                min={0}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save settings'}</span>
          </button>
        </div>
      </form>

      {/* Appearance & Sample Data */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Appearance</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Switch between light and dark interface themes.
            </p>
          </div>
          <button
            type="button"
            onClick={toggleDarkMode}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            {darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          </button>
        </div>

        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Sample workspace dataset
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Append 8 catalog products, 5 customers, 10 orders, payments, and stock receipts for testing.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeed()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{seeding ? 'Loading...' : 'Load sample data'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
