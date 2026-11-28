import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'ADMIN' | 'MANAGER' | 'STAFF';
export type UserStatus = 'ACTIVE' | 'SUSPENDED';

export interface UserProfile {
  id: string;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  photoUrl?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface WorkspaceSettings {
  id: string;
  ownerId: string;
  companyName: string;
  currency: string;
  currencySymbol: string;
  defaultTaxRate: number;
  invoicePrefix: string;
  companyEmail?: string;
  companyPhone?: string;
  companyAddress?: string;
  taxNumber?: string;
  lowStockThreshold: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type EntityStatus = 'ACTIVE' | 'INACTIVE';

export interface Product {
  id: string;
  ownerId: string;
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
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type CustomerType = 'RETAIL' | 'WHOLESALE' | 'DISTRIBUTOR';

export interface Customer {
  id: string;
  ownerId: string;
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
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED';

export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'REFUNDED';
export type DiscountType = 'FIXED' | 'PERCENT';

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  discount: number;
  lineTotal: number;
}

export interface Order {
  id: string;
  ownerId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  orderDate: string;
  dueDate?: string;
  shippedDate?: string;
  items: OrderItem[];
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  shippingFee: number;
  grandTotal: number;
  amountPaid: number;
  notes?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type PaymentMethod =
  | 'CASH'
  | 'CARD'
  | 'UPI'
  | 'BANK_TRANSFER'
  | 'CHEQUE'
  | 'CREDIT';

export interface Payment {
  id: string;
  ownerId: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  paymentDate: string;
  note?: string;
  createdAt?: Timestamp | null;
}

export type MovementType = 'IN' | 'OUT' | 'ADJUSTMENT' | 'RETURN';

export interface StockMovement {
  id: string;
  ownerId: string;
  productId: string;
  productName: string;
  sku: string;
  type: MovementType;
  quantity: number;
  previousStock: number;
  newStock: number;
  unitCost: number;
  reference?: string;
  note?: string;
  createdAt?: Timestamp | null;
}

export type ActivityEntityType =
  | 'ORDER'
  | 'PRODUCT'
  | 'CUSTOMER'
  | 'PAYMENT'
  | 'INVENTORY'
  | 'SETTINGS'
  | 'USER';

export interface ActivityLog {
  id: string;
  ownerId: string;
  actorName: string;
  action: string;
  entityType: ActivityEntityType;
  entityId: string;
  summary: string;
  createdAt?: Timestamp | null;
}

export type DateRangePreset = '30d' | '60d' | '90d' | '6m' | '12m' | 'all';
