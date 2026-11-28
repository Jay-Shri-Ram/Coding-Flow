import type {
  CustomerType,
  EntityStatus,
  MovementType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  UserRole,
  UserStatus,
} from '../types';

export function formatOrderStatus(status: OrderStatus): { label: string; className: string } {
  switch (status) {
    case 'DELIVERED':
      return { label: 'Delivered', className: 'text-emerald-700 dark:text-emerald-400 font-medium' };
    case 'SHIPPED':
      return { label: 'Shipped', className: 'text-indigo-700 dark:text-indigo-400 font-medium' };
    case 'PROCESSING':
      return { label: 'Processing', className: 'text-sky-700 dark:text-sky-400 font-medium' };
    case 'CONFIRMED':
      return { label: 'Confirmed', className: 'text-slate-700 dark:text-slate-300 font-medium' };
    case 'CANCELLED':
      return { label: 'Cancelled', className: 'text-red-700 dark:text-red-400 font-medium' };
    default:
      return { label: 'Pending', className: 'text-amber-700 dark:text-amber-400 font-medium' };
  }
}

export function formatPaymentStatus(status: PaymentStatus): { label: string; className: string } {
  switch (status) {
    case 'PAID':
      return { label: 'Paid', className: 'text-emerald-700 dark:text-emerald-400 font-medium' };
    case 'PARTIAL':
      return { label: 'Partial', className: 'text-amber-700 dark:text-amber-400 font-medium' };
    case 'REFUNDED':
      return { label: 'Refunded', className: 'text-slate-600 dark:text-slate-400 font-medium' };
    default:
      return { label: 'Unpaid', className: 'text-red-700 dark:text-red-400 font-medium' };
  }
}

export function formatPaymentMethod(method: PaymentMethod): string {
  switch (method) {
    case 'BANK_TRANSFER':
      return 'Bank transfer';
    case 'CARD':
      return 'Card';
    case 'UPI':
      return 'UPI';
    case 'CASH':
      return 'Cash';
    case 'CHEQUE':
      return 'Cheque';
    case 'CREDIT':
      return 'Credit terms';
  }
}

export function formatCustomerType(type: CustomerType): string {
  switch (type) {
    case 'WHOLESALE':
      return 'Wholesale';
    case 'DISTRIBUTOR':
      return 'Distributor';
    default:
      return 'Retail';
  }
}

export function formatMovementType(type: MovementType): { label: string; className: string } {
  switch (type) {
    case 'IN':
      return { label: 'Stock in', className: 'text-emerald-700 dark:text-emerald-400 font-medium' };
    case 'OUT':
      return { label: 'Stock out', className: 'text-red-700 dark:text-red-400 font-medium' };
    case 'RETURN':
      return { label: 'Return', className: 'text-indigo-700 dark:text-indigo-400 font-medium' };
    default:
      return { label: 'Adjustment', className: 'text-amber-700 dark:text-amber-400 font-medium' };
  }
}

export function formatStockState(stock: number, reorderLevel: number): {
  label: string;
  className: string;
} {
  if (stock <= 0) {
    return { label: 'Out of stock', className: 'text-red-700 dark:text-red-400 font-medium' };
  }
  if (stock <= reorderLevel) {
    return { label: 'Low stock', className: 'text-amber-700 dark:text-amber-400 font-medium' };
  }
  return { label: 'In stock', className: 'text-emerald-700 dark:text-emerald-400 font-medium' };
}

export function formatEntityStatus(status: EntityStatus | UserStatus): {
  label: string;
  className: string;
} {
  if (status === 'ACTIVE') {
    return { label: 'Active', className: 'text-emerald-700 dark:text-emerald-400 font-medium' };
  }
  if (status === 'SUSPENDED') {
    return { label: 'Suspended', className: 'text-red-700 dark:text-red-400 font-medium' };
  }
  return { label: 'Inactive', className: 'text-slate-500 dark:text-slate-400 font-medium' };
}

export function formatUserRole(role: UserRole): string {
  switch (role) {
    case 'ADMIN':
      return 'Administrator';
    case 'MANAGER':
      return 'Manager';
    default:
      return 'Staff';
  }
}

export function StatusText({
  label,
  className,
}: {
  label: string;
  className: string;
}) {
  return <span className={`text-xs whitespace-nowrap ${className}`}>{label}</span>;
}
