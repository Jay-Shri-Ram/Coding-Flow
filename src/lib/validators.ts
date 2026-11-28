import type {
  CustomerType,
  DiscountType,
  EntityStatus,
  MovementType,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../types';

export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  const raw = `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, 64);
}

export function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function clampNumber(val: unknown, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

export function sanitizeProductPayload(input: {
  sku: string;
  name: string;
  category: string;
  supplier?: string;
  costPrice: number;
  salePrice: number;
  unit: string;
  stock: number;
  reorderLevel: number;
  warehouseLocation?: string;
  status: EntityStatus;
  description?: string;
}) {
  const sku = clampString(input.sku, 60);
  const name = clampString(input.name, 160);
  const category = clampString(input.category, 80) || 'General';
  const unit = clampString(input.unit, 30) || 'pcs';
  if (!sku || !name) {
    throw new Error('SKU and product name are required.');
  }
  return {
    sku,
    name,
    category,
    supplier: clampString(input.supplier, 120),
    costPrice: clampNumber(input.costPrice, 0, 100000000),
    salePrice: clampNumber(input.salePrice, 0, 100000000),
    unit,
    stock: Math.floor(clampNumber(input.stock, 0, 100000000)),
    reorderLevel: Math.floor(clampNumber(input.reorderLevel, 0, 100000000)),
    warehouseLocation: clampString(input.warehouseLocation, 100),
    status: input.status === 'INACTIVE' ? ('INACTIVE' as const) : ('ACTIVE' as const),
    description: clampString(input.description, 1000),
  };
}

export function sanitizeCustomerPayload(input: {
  name: string;
  company?: string;
  phone?: string;
  email?: string;
  taxNumber?: string;
  type: CustomerType;
  city?: string;
  country?: string;
  address?: string;
  creditLimit: number;
  notes?: string;
  status: EntityStatus;
}) {
  const name = clampString(input.name, 120);
  if (!name) {
    throw new Error('Customer name is required.');
  }
  const allowedTypes: CustomerType[] = ['RETAIL', 'WHOLESALE', 'DISTRIBUTOR'];
  return {
    name,
    company: clampString(input.company, 120),
    phone: clampString(input.phone, 40),
    email: clampString(input.email, 160),
    taxNumber: clampString(input.taxNumber, 60),
    type: allowedTypes.includes(input.type) ? input.type : ('RETAIL' as const),
    city: clampString(input.city, 80),
    country: clampString(input.country, 80),
    address: clampString(input.address, 300),
    creditLimit: clampNumber(input.creditLimit, 0, 100000000),
    notes: clampString(input.notes, 1000),
    status: input.status === 'INACTIVE' ? ('INACTIVE' as const) : ('ACTIVE' as const),
  };
}

export function sanitizeOrderItems(items: OrderItem[]): OrderItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('At least one order item is required.');
  }
  if (items.length > 50) {
    throw new Error('Orders are limited to a maximum of 50 line items.');
  }
  return items.map((item) => {
    const qty = Math.max(1, Math.floor(clampNumber(item.quantity, 1, 1000000)));
    const unitPrice = clampNumber(item.unitPrice, 0, 100000000);
    const costPrice = clampNumber(item.costPrice, 0, 100000000);
    const discount = clampNumber(item.discount, 0, unitPrice * qty);
    const lineTotal = Math.max(0, Math.round((qty * unitPrice - discount) * 100) / 100);
    return {
      productId: clampString(item.productId, 128),
      sku: clampString(item.sku, 60),
      name: clampString(item.name, 160),
      unit: clampString(item.unit, 30) || 'pcs',
      quantity: qty,
      unitPrice,
      costPrice,
      discount,
      lineTotal,
    };
  });
}

export function computeOrderTotals(params: {
  items: OrderItem[];
  discountType: DiscountType;
  discountValue: number;
  taxRate: number;
  shippingFee: number;
  amountPaid: number;
}) {
  const subtotal = Math.round(params.items.reduce((acc, i) => acc + i.lineTotal, 0) * 100) / 100;
  const discountValue = clampNumber(params.discountValue, 0, 1000000000);
  const discountAmount =
    params.discountType === 'PERCENT'
      ? Math.round(((subtotal * Math.min(100, discountValue)) / 100) * 100) / 100
      : Math.min(subtotal, discountValue);
  const taxable = Math.max(0, subtotal - discountAmount);
  const taxRate = clampNumber(params.taxRate, 0, 100);
  const taxAmount = Math.round(((taxable * taxRate) / 100) * 100) / 100;
  const shippingFee = clampNumber(params.shippingFee, 0, 100000000);
  const grandTotal = Math.round((taxable + taxAmount + shippingFee) * 100) / 100;
  const amountPaid = clampNumber(params.amountPaid, 0, grandTotal);

  let paymentStatus: PaymentStatus = 'UNPAID';
  if (amountPaid >= grandTotal && grandTotal > 0) {
    paymentStatus = 'PAID';
  } else if (amountPaid > 0) {
    paymentStatus = 'PARTIAL';
  }

  return {
    subtotal,
    discountValue,
    discountAmount,
    taxRate,
    taxAmount,
    shippingFee,
    grandTotal,
    amountPaid,
    paymentStatus,
  };
}

export const ORDER_STATUS_LIST: OrderStatus[] = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];

export const PAYMENT_STATUS_LIST: PaymentStatus[] = ['UNPAID', 'PARTIAL', 'PAID', 'REFUNDED'];

export const PAYMENT_METHOD_LIST: PaymentMethod[] = [
  'BANK_TRANSFER',
  'CARD',
  'UPI',
  'CASH',
  'CHEQUE',
  'CREDIT',
];

export const MOVEMENT_TYPE_LIST: MovementType[] = ['IN', 'OUT', 'ADJUSTMENT', 'RETURN'];

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIsoDate(baseIso: string, days: number): string {
  const d = new Date(baseIso + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return todayIsoDate();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatCurrency(amount: number, symbol = '$'): string {
  const val = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCompactNumber(num: number): string {
  const val = Number.isFinite(num) ? num : 0;
  return val.toLocaleString('en-US');
}
