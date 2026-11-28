import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { BOOTSTRAP_ADMIN_EMAIL, ensureUserAndSettings } from '../lib/firestoreService';
import type {
  ActivityLog,
  Customer,
  Order,
  Payment,
  Product,
  StockMovement,
  UserProfile,
  WorkspaceSettings,
} from '../types';

const DEFAULT_SETTINGS: WorkspaceSettings = {
  id: 'default',
  ownerId: '',
  companyName: 'OrderFlow Operations',
  currency: 'USD',
  currencySymbol: '$',
  defaultTaxRate: 8.5,
  invoicePrefix: 'ORD',
  companyEmail: '',
  companyPhone: '',
  companyAddress: '',
  taxNumber: '',
  lowStockThreshold: 15,
};

interface StoreContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  dataLoading: boolean;
  isAdmin: boolean;
  isBootstrapAdmin: boolean;
  settings: WorkspaceSettings;
  products: Product[];
  customers: Customer[];
  orders: Order[];
  payments: Payment[];
  stockMovements: StockMovement[];
  activityLogs: ActivityLog[];
  allUsers: UserProfile[];
  darkMode: boolean;
  toggleDarkMode: () => void;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function tsMillis(ts?: { toMillis?: () => number } | null): number {
  if (!ts || typeof ts.toMillis !== 'function') return 0;
  return ts.toMillis();
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);

  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('orderflow_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('orderflow_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const toggleDarkMode = () => setDarkMode((v) => !v);

  // Surface any async listener errors to ErrorBoundary
  if (firestoreError) {
    throw firestoreError;
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const prof = await ensureUserAndSettings(user);
          setProfile(prof);
        } catch (err) {
          setFirestoreError(err instanceof Error ? err : new Error(String(err)));
        }
      } else {
        setProfile(null);
        setSettings(DEFAULT_SETTINGS);
        setProducts([]);
        setCustomers([]);
        setOrders([]);
        setPayments([]);
        setStockMovements([]);
        setActivityLogs([]);
        setAllUsers([]);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const isBootstrapAdmin = Boolean(
    firebaseUser?.emailVerified && firebaseUser?.email === BOOTSTRAP_ADMIN_EMAIL
  );
  const isAdmin = isBootstrapAdmin || profile?.role === 'ADMIN';

  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    const uid = firebaseUser.uid;
    let loadedFlags = 0;
    const markLoaded = () => {
      loadedFlags += 1;
      if (loadedFlags >= 4) setDataLoading(false);
    };

    const onErr = (op: OperationType, path: string) => (err: Error) => {
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        setFirestoreError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    };

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            setProfile({ id: snap.id, ...(snap.data() as Omit<UserProfile, 'id'>) });
          }
        },
        onErr(OperationType.GET, `users/${uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'settings', uid),
        (snap) => {
          if (snap.exists()) {
            setSettings({ id: snap.id, ...(snap.data() as Omit<WorkspaceSettings, 'id'>) });
          }
          markLoaded();
        },
        onErr(OperationType.GET, `settings/${uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'products'), where('ownerId', '==', uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
            .sort((a, b) => a.name.localeCompare(b.name));
          setProducts(list);
          markLoaded();
        },
        onErr(OperationType.LIST, 'products')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'customers'), where('ownerId', '==', uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) }))
            .sort((a, b) => a.name.localeCompare(b.name));
          setCustomers(list);
          markLoaded();
        },
        onErr(OperationType.LIST, 'customers')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'orders'), where('ownerId', '==', uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
            .sort((a, b) => {
              const dateDiff = (b.orderDate || '').localeCompare(a.orderDate || '');
              if (dateDiff !== 0) return dateDiff;
              return tsMillis(b.createdAt) - tsMillis(a.createdAt);
            });
          setOrders(list);
          markLoaded();
        },
        onErr(OperationType.LIST, 'orders')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'payments'), where('ownerId', '==', uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Payment, 'id'>) }))
            .sort((a, b) => {
              const dateDiff = (b.paymentDate || '').localeCompare(a.paymentDate || '');
              if (dateDiff !== 0) return dateDiff;
              return tsMillis(b.createdAt) - tsMillis(a.createdAt);
            });
          setPayments(list);
        },
        onErr(OperationType.LIST, 'payments')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'stockMovements'), where('ownerId', '==', uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<StockMovement, 'id'>) }))
            .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          setStockMovements(list);
        },
        onErr(OperationType.LIST, 'stockMovements')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'activityLogs'), where('ownerId', '==', uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }))
            .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          setActivityLogs(list);
        },
        onErr(OperationType.LIST, 'activityLogs')
      )
    );

    if (isBootstrapAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) }))
              .sort((a, b) => a.name.localeCompare(b.name));
            setAllUsers(list);
          },
          onErr(OperationType.LIST, 'users')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, isBootstrapAdmin]);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const logout = async () => {
    await signOut(auth);
  };

  const value = useMemo<StoreContextValue>(
    () => ({
      firebaseUser,
      profile,
      authReady,
      dataLoading,
      isAdmin,
      isBootstrapAdmin,
      settings,
      products,
      customers,
      orders,
      payments,
      stockMovements,
      activityLogs,
      allUsers,
      darkMode,
      toggleDarkMode,
      signInWithGoogle,
      logout,
    }),
    [
      firebaseUser,
      profile,
      authReady,
      dataLoading,
      isAdmin,
      isBootstrapAdmin,
      settings,
      products,
      customers,
      orders,
      payments,
      stockMovements,
      activityLogs,
      allUsers,
      darkMode,
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
