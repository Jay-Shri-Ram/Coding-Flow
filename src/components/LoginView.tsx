import { useState } from 'react';
import { ArrowRight, BarChart3, Boxes, FileSpreadsheet, Layers } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useToast } from '../context/ToastContext';

export function LoginView() {
  const { signInWithGoogle } = useStore();
  const { notify } = useToast();
  const [signingIn, setSigningIn] = useState(false);

  const handleLogin = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (!msg.includes('popup-closed-by-user')) {
        notify(msg, 'error');
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Left column: Domain overview */}
      <div className="lg:w-7/12 bg-slate-900 text-slate-100 p-8 sm:p-12 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2.5 text-white">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center">
              <Layers className="w-4 h-4 text-white" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight">OrderFlow</span>
          </div>

          <div className="mt-14 max-w-xl">
            <p className="text-xs font-medium text-indigo-300 tracking-wide mb-3">
              Order &amp; Inventory Suite
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight text-balance">
              Run orders, stock control, receivables, and demand planning from one workspace.
            </h1>
            <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed">
              Track customer orders from creation to delivery, monitor warehouse stock movements in
              real time, collect payments, and export formatted PDF invoices and Excel workbooks.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-6 border-t border-slate-800 pt-8 max-w-2xl">
            <div>
              <Boxes className="w-5 h-5 text-indigo-400 mb-3" />
              <h2 className="text-sm font-semibold text-white">Live Stock Ledger</h2>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Automatic deductions on order creation, restock tracking, and reorder alerts.
              </p>
            </div>
            <div>
              <BarChart3 className="w-5 h-5 text-indigo-400 mb-3" />
              <h2 className="text-sm font-semibold text-white">Demand Forecasting</h2>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Velocity-based days of cover, reorder suggestions, and revenue trends.
              </p>
            </div>
            <div>
              <FileSpreadsheet className="w-5 h-5 text-indigo-400 mb-3" />
              <h2 className="text-sm font-semibold text-white">PDF &amp; Excel Exports</h2>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Instant printable customer invoices, sales summaries, and stock valuation sheets.
              </p>
            </div>
          </div>
        </div>

        <p className="mt-12 text-xs text-slate-500">
          Cloud-synced workspace secured with Google authentication and role-based access rules.
        </p>
      </div>

      {/* Right column: Sign in card */}
      <div className="lg:w-5/12 flex items-center justify-center p-8 sm:p-12">
        <div className="w-full max-w-sm">
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Sign in to OrderFlow
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Continue with your Google account to access your orders, inventory, and reports.
          </p>

          <button
            type="button"
            onClick={handleLogin}
            disabled={signingIn}
            className="mt-8 w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-2">
            <p>
              New workspaces start clean with an optional one-click sample dataset so you can test
              orders, stock alerts, and PDF/Excel exports immediately.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
