import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useToast } from '../context/ToastContext';
import { adminUpdateUserRoleAndStatus, BOOTSTRAP_ADMIN_EMAIL } from '../lib/firestoreService';
import { formatEntityStatus, formatUserRole, StatusText } from '../components/StatusText';
import type { UserProfile, UserRole, UserStatus } from '../types';

export function AdminPage() {
  const { firebaseUser, profile, isAdmin, allUsers } = useStore();
  const { notify } = useToast();
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const usersList = useMemo(() => {
    if (allUsers.length > 0) return allUsers;
    return profile ? [profile] : [];
  }, [allUsers, profile]);

  const metrics = useMemo(() => {
    const total = usersList.length;
    const admins = usersList.filter((u) => u.role === 'ADMIN').length;
    const managers = usersList.filter((u) => u.role === 'MANAGER').length;
    const suspended = usersList.filter((u) => u.status === 'SUSPENDED').length;
    return { total, admins, managers, suspended };
  }, [usersList]);

  if (!isAdmin) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 max-w-lg mx-auto text-center">
        <ShieldAlert className="w-8 h-8 text-amber-600 dark:text-amber-400 mx-auto mb-3" />
        <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Administrator access required
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
          Only workspace administrators can manage user roles and account status.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Go back</span>
        </Link>
      </div>
    );
  }

  const handleUpdate = async (
    target: UserProfile,
    nextRole: UserRole,
    nextStatus: UserStatus
  ) => {
    if (!firebaseUser) return;
    setBusyUid(target.uid);
    try {
      await adminUpdateUserRoleAndStatus(
        firebaseUser.uid,
        profile?.name || firebaseUser.displayName || 'Admin',
        target,
        { name: target.name, role: nextRole, status: nextStatus }
      );
      notify(`Updated access for ${target.name}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update user access.', 'error');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Admin Panel
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Manage user roles, administrator privileges, and account status.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total users</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {metrics.total}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Administrators</p>
          <p className="mt-1 font-mono text-xl font-semibold text-indigo-700 dark:text-indigo-400 tabular-nums">
            {metrics.admins}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Managers</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {metrics.managers}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Suspended / inactive</p>
          <p className="mt-1 font-mono text-xl font-semibold text-red-700 dark:text-red-400 tabular-nums">
            {metrics.suspended}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Workspace users
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">User</th>
                <th className="py-3 px-3">Email</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-5 text-right">Access control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {usersList.map((u) => {
                const st = formatEntityStatus(u.status);
                const isRoot = u.email === BOOTSTRAP_ADMIN_EMAIL;
                return (
                  <tr key={u.uid}>
                    <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">
                      {u.name}
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-400">{u.email}</td>
                    <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                      {formatUserRole(u.role)}
                    </td>
                    <td className="py-3 px-3">
                      <StatusText label={st.label} className={st.className} />
                    </td>
                    <td className="py-3 px-5">
                      <div className="flex items-center justify-end gap-2">
                        <select
                          aria-label={`Change role for ${u.name}`}
                          disabled={busyUid === u.uid || isRoot}
                          value={u.role}
                          onChange={(e) =>
                            void handleUpdate(u, e.target.value as UserRole, u.status)
                          }
                          className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:opacity-50"
                        >
                          <option value="ADMIN">Administrator</option>
                          <option value="MANAGER">Manager</option>
                          <option value="STAFF">Staff</option>
                        </select>
                        <button
                          type="button"
                          disabled={busyUid === u.uid || isRoot}
                          onClick={() =>
                            void handleUpdate(
                              u,
                              u.role,
                              u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
                            )
                          }
                          className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium whitespace-nowrap"
                        >
                          {u.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
