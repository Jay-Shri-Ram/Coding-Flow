import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  addDaysIsoDate,
  clampNumber,
  clampString,
  computeOrderTotals,
  generateSafeId,
  sanitizeCustomerPayload,
  sanitizeOrderItems,
  sanitizeProductPayload,
  todayIsoDate,
} from './validators';
import type {
  ActivityEntityType,
  Customer,
  CustomerType,
  DiscountType,
  EntityStatus,
  MovementType,
  Order,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Product,
  UserProfile,
  UserRole,
  UserStatus,
  WorkspaceSettings,
} from '../types';

export const BOOTSTRAP_ADMIN_EMAIL = 'aashuchauhan12042004@gmail.com';

export async function logActivity(params: {
  ownerId: string;
  actorName: string;
  action: string;
  entityType: ActivityEntityType;
  entityId: string;
  summary: string;
}) {
  const id = generateSafeId('act');
  const path = `activityLogs/${id}`;
  try {
    await setDoc(doc(db, 'activityLogs', id), {
      ownerId: params.ownerId,
      actorName: clampString(params.actorName, 120) || 'Team Member',
      action: clampString(params.action, 80),
      entityType: params.entityType,
      entityId: clampString(params.entityId, 128),
      summary: clampString(params.summary, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function ensureUserAndSettings(user: User): Promise<UserProfile> {
  const userRef = doc(db, 'users', user.uid);
  let profile: UserProfile;
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const isBootstrap = user.email === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified;
      const payload = {
        uid: user.uid,
        name: clampString(user.displayName || user.email?.split('@')[0] || 'User', 120),
        email: clampString(user.email || '', 160),
        role: (isBootstrap ? 'ADMIN' : 'STAFF') as UserRole,
        status: 'ACTIVE' as UserStatus,
        ...(user.photoURL ? { photoUrl: clampString(user.photoURL, 500) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, payload);
      profile = { id: user.uid, ...payload, createdAt: null, updatedAt: null };
    } else {
      profile = { id: snap.id, ...(snap.data() as Omit<UserProfile, 'id'>) };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }

  const settingsRef = doc(db, 'settings', user.uid);
  try {
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, {
        ownerId: user.uid,
        companyName: 'OrderFlow Operations',
        currency: 'USD',
        currencySymbol: '$',
        defaultTaxRate: 8.5,
        invoicePrefix: 'ORD',
        companyEmail: clampString(user.email || '', 160),
        companyPhone: '+1 (555) 234-8900',
        companyAddress: '450 Commerce Ave, Suite 400',
        taxNumber: 'TAX-US-894201',
        lowStockThreshold: 15,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `settings/${user.uid}`);
  }

  return profile!;
}

export async function updateWorkspaceSettings(
  userId: string,
  actorName: string,
  input: {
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
  }
) {
  const path = `settings/${userId}`;
  try {
    await updateDoc(doc(db, 'settings', userId), {
      companyName: clampString(input.companyName, 120) || 'OrderFlow Operations',
      currency: clampString(input.currency, 10) || 'USD',
      currencySymbol: clampString(input.currencySymbol, 5) || '$',
      defaultTaxRate: clampNumber(input.defaultTaxRate, 0, 100),
      invoicePrefix: clampString(input.invoicePrefix, 20) || 'ORD',
      companyEmail: clampString(input.companyEmail, 160),
      companyPhone: clampString(input.companyPhone, 40),
      companyAddress: clampString(input.companyAddress, 300),
      taxNumber: clampString(input.taxNumber, 60),
      lowStockThreshold: Math.floor(clampNumber(input.lowStockThreshold, 0, 100000)),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      ownerId: userId,
      actorName,
      action: 'Updated settings',
      entityType: 'SETTINGS',
      entityId: userId,
      summary: `Updated workspace settings for ${clampString(input.companyName, 120)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createProduct(
  ownerId: string,
  actorName: string,
  input: {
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
  }
): Promise<string> {
  const id = generateSafeId('prod');
  const sanitized = sanitizeProductPayload(input);
  const path = `products/${id}`;
  try {
    await setDoc(doc(db, 'products', id), {
      ownerId,
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (sanitized.stock > 0) {
      const movId = generateSafeId('mov');
      await setDoc(doc(db, 'stockMovements', movId), {
        ownerId,
        productId: id,
        productName: sanitized.name,
        sku: sanitized.sku,
        type: 'IN' as MovementType,
        quantity: sanitized.stock,
        previousStock: 0,
        newStock: sanitized.stock,
        unitCost: sanitized.costPrice,
        reference: 'OPENING',
        note: 'Opening stock on product creation',
        createdAt: serverTimestamp(),
      });
    }
    await logActivity({
      ownerId,
      actorName,
      action: 'Added product',
      entityType: 'PRODUCT',
      entityId: id,
      summary: `Created ${sanitized.sku} — ${sanitized.name} (${sanitized.stock} ${sanitized.unit})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProduct(
  ownerId: string,
  actorName: string,
  productId: string,
  input: {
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
  }
) {
  const sanitized = sanitizeProductPayload(input);
  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      ownerId,
      actorName,
      action: 'Updated product',
      entityType: 'PRODUCT',
      entityId: productId,
      summary: `Updated ${sanitized.sku} — ${sanitized.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(ownerId: string, actorName: string, product: Product) {
  const path = `products/${product.id}`;
  try {
    await deleteDoc(doc(db, 'products', product.id));
    await logActivity({
      ownerId,
      actorName,
      action: 'Deleted product',
      entityType: 'PRODUCT',
      entityId: product.id,
      summary: `Removed ${product.sku} — ${product.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordStockMovement(
  ownerId: string,
  actorName: string,
  product: Product,
  input: {
    type: MovementType;
    quantity: number;
    unitCost: number;
    reference?: string;
    note?: string;
  }
) {
  const qty = Math.floor(clampNumber(Math.abs(input.quantity), 1, 100000000));
  const previousStock = product.stock;
  let newStock = previousStock;
  let signedQty = qty;

  if (input.type === 'IN' || input.type === 'RETURN') {
    newStock = previousStock + qty;
    signedQty = qty;
  } else if (input.type === 'OUT') {
    if (qty > previousStock) {
      throw new Error(`Insufficient stock. Only ${previousStock} ${product.unit} available.`);
    }
    newStock = previousStock - qty;
    signedQty = -qty;
  } else {
    // ADJUSTMENT sets stock directly to quantity value
    const targetStock = Math.floor(clampNumber(input.quantity, 0, 100000000));
    signedQty = targetStock - previousStock;
    newStock = targetStock;
  }

  const movId = generateSafeId('mov');
  const batch = writeBatch(db);
  batch.update(doc(db, 'products', product.id), {
    stock: newStock,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'stockMovements', movId), {
    ownerId,
    productId: product.id,
    productName: clampString(product.name, 160),
    sku: clampString(product.sku, 60),
    type: input.type,
    quantity: signedQty,
    previousStock,
    newStock,
    unitCost: clampNumber(input.unitCost, 0, 100000000),
    reference: clampString(input.reference, 100),
    note: clampString(input.note, 500),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logActivity({
      ownerId,
      actorName,
      action: `Stock ${input.type.toLowerCase()}`,
      entityType: 'INVENTORY',
      entityId: product.id,
      summary: `${product.sku}: ${previousStock} → ${newStock} ${product.unit} (${input.type})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stockMovements/${movId}`);
  }
}

export async function createCustomer(
  ownerId: string,
  actorName: string,
  input: {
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
  }
): Promise<string> {
  const id = generateSafeId('cust');
  const sanitized = sanitizeCustomerPayload(input);
  const path = `customers/${id}`;
  try {
    await setDoc(doc(db, 'customers', id), {
      ownerId,
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      ownerId,
      actorName,
      action: 'Added customer',
      entityType: 'CUSTOMER',
      entityId: id,
      summary: `Added customer ${sanitized.name}${sanitized.company ? ` (${sanitized.company})` : ''}`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCustomer(
  ownerId: string,
  actorName: string,
  customerId: string,
  input: {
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
  }
) {
  const sanitized = sanitizeCustomerPayload(input);
  const path = `customers/${customerId}`;
  try {
    await updateDoc(doc(db, 'customers', customerId), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      ownerId,
      actorName,
      action: 'Updated customer',
      entityType: 'CUSTOMER',
      entityId: customerId,
      summary: `Updated customer ${sanitized.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCustomer(ownerId: string, actorName: string, customer: Customer) {
  const path = `customers/${customer.id}`;
  try {
    await deleteDoc(doc(db, 'customers', customer.id));
    await logActivity({
      ownerId,
      actorName,
      action: 'Deleted customer',
      entityType: 'CUSTOMER',
      entityId: customer.id,
      summary: `Removed customer ${customer.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createOrder(
  ownerId: string,
  actorName: string,
  settings: WorkspaceSettings,
  existingOrdersCount: number,
  products: Product[],
  input: {
    customer: Customer;
    orderDate: string;
    dueDate?: string;
    status: OrderStatus;
    items: OrderItem[];
    discountType: DiscountType;
    discountValue: number;
    taxRate: number;
    shippingFee: number;
    amountPaidNow: number;
    paymentMethod: PaymentMethod;
    paymentReference?: string;
    notes?: string;
  }
): Promise<string> {
  const id = generateSafeId('ord');
  const sanitizedItems = sanitizeOrderItems(input.items);
  const totals = computeOrderTotals({
    items: sanitizedItems,
    discountType: input.discountType,
    discountValue: input.discountValue,
    taxRate: input.taxRate,
    shippingFee: input.shippingFee,
    amountPaid: input.amountPaidNow,
  });

  const prefix = clampString(settings.invoicePrefix || 'ORD', 20);
  const seq = String(1001 + existingOrdersCount + Math.floor(Math.random() * 5)).padStart(4, '0');
  const orderNumber = `${prefix}-${new Date().getFullYear().toString().slice(-2)}-${seq}`;

  const path = `orders/${id}`;
  try {
    await setDoc(doc(db, 'orders', id), {
      ownerId,
      orderNumber,
      customerId: input.customer.id,
      customerName: clampString(input.customer.name, 120),
      status: input.status,
      paymentStatus: totals.paymentStatus,
      orderDate: clampString(input.orderDate, 30) || todayIsoDate(),
      dueDate: clampString(input.dueDate, 30),
      shippedDate: input.status === 'SHIPPED' || input.status === 'DELIVERED' ? todayIsoDate() : '',
      items: sanitizedItems,
      subtotal: totals.subtotal,
      discountType: input.discountType,
      discountValue: totals.discountValue,
      discountAmount: totals.discountAmount,
      taxRate: totals.taxRate,
      taxAmount: totals.taxAmount,
      shippingFee: totals.shippingFee,
      grandTotal: totals.grandTotal,
      amountPaid: totals.amountPaid,
      notes: clampString(input.notes, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  // Record initial payment if received now
  if (totals.amountPaid > 0) {
    const payId = generateSafeId('pay');
    try {
      await setDoc(doc(db, 'payments', payId), {
        ownerId,
        orderId: id,
        orderNumber,
        customerId: input.customer.id,
        customerName: clampString(input.customer.name, 120),
        amount: totals.amountPaid,
        method: input.paymentMethod,
        reference: clampString(input.paymentReference || 'INITIAL', 100),
        paymentDate: clampString(input.orderDate, 30) || todayIsoDate(),
        note: `Initial payment for ${orderNumber}`,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `payments/${payId}`);
    }
  }

  // Deduct stock if order is not cancelled
  if (input.status !== 'CANCELLED') {
    const stockBatch = writeBatch(db);
    let hasUpdates = false;
    for (const item of sanitizedItems) {
      const prod = products.find((p) => p.id === item.productId);
      if (!prod) continue;
      const newStock = Math.max(0, prod.stock - item.quantity);
      stockBatch.update(doc(db, 'products', prod.id), {
        stock: newStock,
        updatedAt: serverTimestamp(),
      });
      const movId = generateSafeId('mov');
      stockBatch.set(doc(db, 'stockMovements', movId), {
        ownerId,
        productId: prod.id,
        productName: clampString(prod.name, 160),
        sku: clampString(prod.sku, 60),
        type: 'OUT' as MovementType,
        quantity: -item.quantity,
        previousStock: prod.stock,
        newStock,
        unitCost: prod.costPrice,
        reference: orderNumber,
        note: `Allocated to ${orderNumber}`,
        createdAt: serverTimestamp(),
      });
      hasUpdates = true;
    }
    if (hasUpdates) {
      try {
        await stockBatch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'stockMovements');
      }
    }
  }

  await logActivity({
    ownerId,
    actorName,
    action: 'Created order',
    entityType: 'ORDER',
    entityId: id,
    summary: `Created ${orderNumber} for ${input.customer.name} (${settings.currencySymbol}${totals.grandTotal.toFixed(2)})`,
  });

  return id;
}

export async function updateOrder(
  ownerId: string,
  actorName: string,
  existingOrder: Order,
  input: {
    customer: Customer;
    orderDate: string;
    dueDate?: string;
    status: OrderStatus;
    items: OrderItem[];
    discountType: DiscountType;
    discountValue: number;
    taxRate: number;
    shippingFee: number;
    notes?: string;
  }
) {
  const sanitizedItems = sanitizeOrderItems(input.items);
  const totals = computeOrderTotals({
    items: sanitizedItems,
    discountType: input.discountType,
    discountValue: input.discountValue,
    taxRate: input.taxRate,
    shippingFee: input.shippingFee,
    amountPaid: existingOrder.amountPaid,
  });

  const path = `orders/${existingOrder.id}`;
  try {
    await updateDoc(doc(db, 'orders', existingOrder.id), {
      customerId: input.customer.id,
      customerName: clampString(input.customer.name, 120),
      status: input.status,
      paymentStatus: totals.paymentStatus,
      orderDate: clampString(input.orderDate, 30),
      dueDate: clampString(input.dueDate, 30),
      shippedDate:
        input.status === 'SHIPPED' || input.status === 'DELIVERED'
          ? existingOrder.shippedDate || todayIsoDate()
          : existingOrder.shippedDate || '',
      items: sanitizedItems,
      subtotal: totals.subtotal,
      discountType: input.discountType,
      discountValue: totals.discountValue,
      discountAmount: totals.discountAmount,
      taxRate: totals.taxRate,
      taxAmount: totals.taxAmount,
      shippingFee: totals.shippingFee,
      grandTotal: totals.grandTotal,
      amountPaid: totals.amountPaid,
      notes: clampString(input.notes, 1000),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      ownerId,
      actorName,
      action: 'Updated order',
      entityType: 'ORDER',
      entityId: existingOrder.id,
      summary: `Updated ${existingOrder.orderNumber} (${input.status})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOrderStatus(
  ownerId: string,
  actorName: string,
  order: Order,
  newStatus: OrderStatus,
  products: Product[]
) {
  const path = `orders/${order.id}`;
  const shippedDate =
    newStatus === 'SHIPPED' || newStatus === 'DELIVERED'
      ? order.shippedDate || todayIsoDate()
      : order.shippedDate || '';

  try {
    await updateDoc(doc(db, 'orders', order.id), {
      status: newStatus,
      shippedDate,
      updatedAt: serverTimestamp(),
    });

    // If cancelling an active order, return stock
    if (newStatus === 'CANCELLED' && order.status !== 'CANCELLED') {
      const batch = writeBatch(db);
      let hasUpdates = false;
      for (const item of order.items) {
        const prod = products.find((p) => p.id === item.productId);
        if (!prod) continue;
        const restored = prod.stock + item.quantity;
        batch.update(doc(db, 'products', prod.id), {
          stock: restored,
          updatedAt: serverTimestamp(),
        });
        const movId = generateSafeId('mov');
        batch.set(doc(db, 'stockMovements', movId), {
          ownerId,
          productId: prod.id,
          productName: clampString(prod.name, 160),
          sku: clampString(prod.sku, 60),
          type: 'RETURN' as MovementType,
          quantity: item.quantity,
          previousStock: prod.stock,
          newStock: restored,
          unitCost: prod.costPrice,
          reference: order.orderNumber,
          note: `Stock restored on cancellation of ${order.orderNumber}`,
          createdAt: serverTimestamp(),
        });
        hasUpdates = true;
      }
      if (hasUpdates) {
        await batch.commit();
      }
    }

    await logActivity({
      ownerId,
      actorName,
      action: 'Status changed',
      entityType: 'ORDER',
      entityId: order.id,
      summary: `${order.orderNumber} marked as ${newStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOrder(ownerId: string, actorName: string, order: Order) {
  const path = `orders/${order.id}`;
  try {
    await deleteDoc(doc(db, 'orders', order.id));
    await logActivity({
      ownerId,
      actorName,
      action: 'Deleted order',
      entityType: 'ORDER',
      entityId: order.id,
      summary: `Deleted order ${order.orderNumber}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordPayment(
  ownerId: string,
  actorName: string,
  order: Order,
  input: {
    amount: number;
    method: PaymentMethod;
    paymentDate: string;
    reference?: string;
    note?: string;
  }
) {
  const amount = clampNumber(input.amount, 0.01, 1000000000);
  const payId = generateSafeId('pay');
  const newAmountPaid = Math.min(
    order.grandTotal,
    Math.round((order.amountPaid + amount) * 100) / 100
  );
  const newPaymentStatus: PaymentStatus =
    newAmountPaid >= order.grandTotal ? 'PAID' : newAmountPaid > 0 ? 'PARTIAL' : 'UNPAID';

  const batch = writeBatch(db);
  batch.set(doc(db, 'payments', payId), {
    ownerId,
    orderId: order.id,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    customerName: order.customerName,
    amount,
    method: input.method,
    reference: clampString(input.reference, 100),
    paymentDate: clampString(input.paymentDate, 30) || todayIsoDate(),
    note: clampString(input.note, 500),
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'orders', order.id), {
    amountPaid: newAmountPaid,
    paymentStatus: newPaymentStatus,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logActivity({
      ownerId,
      actorName,
      action: 'Recorded payment',
      entityType: 'PAYMENT',
      entityId: payId,
      summary: `Received ${amount.toFixed(2)} via ${input.method.replace('_', ' ')} for ${order.orderNumber}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payments/${payId}`);
  }
}

export async function deletePayment(
  ownerId: string,
  actorName: string,
  payment: Payment,
  order: Order | undefined
) {
  const path = `payments/${payment.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'payments', payment.id));
    if (order && order.status !== 'CANCELLED') {
      const nextPaid = Math.max(0, Math.round((order.amountPaid - payment.amount) * 100) / 100);
      const nextStatus: PaymentStatus =
        nextPaid >= order.grandTotal && order.grandTotal > 0
          ? 'PAID'
          : nextPaid > 0
          ? 'PARTIAL'
          : 'UNPAID';
      batch.update(doc(db, 'orders', order.id), {
        amountPaid: nextPaid,
        paymentStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await logActivity({
      ownerId,
      actorName,
      action: 'Deleted payment',
      entityType: 'PAYMENT',
      entityId: payment.id,
      summary: `Removed payment of ${payment.amount.toFixed(2)} on ${payment.orderNumber}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminUpdateUserRoleAndStatus(
  adminUid: string,
  actorName: string,
  target: UserProfile,
  updates: { name: string; role: UserRole; status: UserStatus }
) {
  const path = `users/${target.uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', target.uid), {
      name: clampString(updates.name, 120) || target.name,
      role: updates.role,
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
    if (updates.role === 'ADMIN' && target.role !== 'ADMIN') {
      batch.set(doc(db, 'admins', target.uid), {
        uid: target.uid,
        email: target.email,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    } else if (updates.role !== 'ADMIN' && target.role === 'ADMIN' && target.email !== BOOTSTRAP_ADMIN_EMAIL) {
      batch.delete(doc(db, 'admins', target.uid));
    }
    await batch.commit();
    await logActivity({
      ownerId: adminUid,
      actorName,
      action: 'Updated user access',
      entityType: 'USER',
      entityId: target.uid,
      summary: `Set ${target.name} to ${updates.role} (${updates.status})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function seedSampleWorkspace(ownerId: string, actorName: string) {
  const today = todayIsoDate();

  // Batch 1: Products + Customers (committed first so referential exists() checks succeed)
  const batch1 = writeBatch(db);
  const sampleProducts = [
    { id: generateSafeId('prod'), sku: 'ELC-1042', name: 'Industrial Barcode Scanner Pro', category: 'Hardware', supplier: 'Apex Sensing Co.', costPrice: 78, salePrice: 149, unit: 'pcs', stock: 42, reorderLevel: 15, warehouseLocation: 'Aisle A-1', status: 'ACTIVE' as const, description: 'Wireless 2D industrial handheld barcode scanner with charging dock.' },
    { id: generateSafeId('prod'), sku: 'ELC-2088', name: 'Thermal Shipping Label Printer 4x6', category: 'Hardware', supplier: 'PrintCore Systems', costPrice: 112, salePrice: 215, unit: 'pcs', stock: 11, reorderLevel: 14, warehouseLocation: 'Aisle A-2', status: 'ACTIVE' as const, description: 'High-speed direct thermal desktop printer for courier labels.' },
    { id: generateSafeId('prod'), sku: 'PKG-3015', name: 'Corrugated Shipping Cartons (18x14x10)', category: 'Packaging', supplier: 'BoxCraft Supply', costPrice: 14.5, salePrice: 29, unit: 'pack', stock: 135, reorderLevel: 40, warehouseLocation: 'Bay B-4', status: 'ACTIVE' as const, description: 'Bundle of 25 heavy-duty double-wall kraft cartons.' },
    { id: generateSafeId('prod'), sku: 'PKG-3092', name: 'Thermal Label Rolls (1000 Labels)', category: 'Consumables', supplier: 'PrintCore Systems', costPrice: 6.2, salePrice: 14.5, unit: 'roll', stock: 8, reorderLevel: 30, warehouseLocation: 'Bay B-1', status: 'ACTIVE' as const, description: 'Weather-resistant 4x6 perforated adhesive label rolls.' },
    { id: generateSafeId('prod'), sku: 'WH-4105', name: 'Heavy-Duty Steel Shelving Unit 5-Tier', category: 'Warehouse', supplier: 'SteelRack Industrial', costPrice: 94, salePrice: 185, unit: 'unit', stock: 19, reorderLevel: 10, warehouseLocation: 'Zone C-1', status: 'ACTIVE' as const, description: '2000 lb capacity boltless powder-coated warehouse shelving.' },
    { id: generateSafeId('prod'), sku: 'WH-4210', name: 'Ergonomic Anti-Fatigue Floor Mat', category: 'Warehouse', supplier: 'SafeStep Mfg', costPrice: 24, salePrice: 52, unit: 'pcs', stock: 0, reorderLevel: 12, warehouseLocation: 'Zone C-3', status: 'ACTIVE' as const, description: 'Beveled-edge nitrile rubber standing mat for packing stations.' },
    { id: generateSafeId('prod'), sku: 'NET-5011', name: 'Rugged Warehouse Tablet Mount', category: 'Accessories', supplier: 'Apex Sensing Co.', costPrice: 28, salePrice: 64, unit: 'pcs', stock: 34, reorderLevel: 12, warehouseLocation: 'Aisle A-4', status: 'ACTIVE' as const, description: 'Forklift and cart universal aluminum clamp mount.' },
    { id: generateSafeId('prod'), sku: 'PKG-3150', name: 'Reinforced Gummed Kraft Tape (6-Pack)', category: 'Consumables', supplier: 'BoxCraft Supply', costPrice: 11, salePrice: 24, unit: 'pack', stock: 68, reorderLevel: 25, warehouseLocation: 'Bay B-2', status: 'ACTIVE' as const, description: 'Fiberglass-reinforced water-activated carton sealing tape.' },
  ];

  for (const p of sampleProducts) {
    const { id, ...rest } = p;
    batch1.set(doc(db, 'products', id), {
      ownerId,
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const sampleCustomers = [
    { id: generateSafeId('cust'), name: 'Elena Vance', company: 'Northstar Logistics Group', phone: '+1 (415) 820-4410', email: 'procurement@northstarlogistics.com', taxNumber: 'US-94-331029', type: 'WHOLESALE' as const, city: 'Seattle', country: 'United States', address: '1240 Harbor Island Way', creditLimit: 25000, notes: 'Net 30 billing terms; preferred carrier FedEx Freight.', status: 'ACTIVE' as const },
    { id: generateSafeId('cust'), name: 'Marcus Chen', company: 'Pacific Supply Distributors', phone: '+1 (312) 604-1192', email: 'orders@pacificsupply.co', taxNumber: 'US-36-784512', type: 'DISTRIBUTOR' as const, city: 'Chicago', country: 'United States', address: '880 W Fulton Market', creditLimit: 50000, notes: 'High-volume quarterly replenishment partner.', status: 'ACTIVE' as const },
    { id: generateSafeId('cust'), name: 'Priya Nair', company: 'Evergreen Goods Co.', phone: '+1 (512) 913-2280', email: 'priya@evergreengoods.io', taxNumber: 'US-74-510298', type: 'RETAIL' as const, city: 'Austin', country: 'United States', address: '412 Congress Ave', creditLimit: 8000, notes: 'Fast-growing DTC fulfillment center.', status: 'ACTIVE' as const },
    { id: generateSafeId('cust'), name: 'David Kowalski', company: 'Midwest Fulfillment Partners', phone: '+1 (614) 402-7731', email: 'dkowalski@midwestfulfillment.com', taxNumber: 'US-31-409281', type: 'WHOLESALE' as const, city: 'Columbus', country: 'United States', address: '2900 Alum Creek Dr', creditLimit: 30000, notes: 'Requires packing slips on exterior cartons.', status: 'ACTIVE' as const },
    { id: generateSafeId('cust'), name: 'Hannah Lindqvist', company: 'Nordic Home Retail', phone: '+1 (212) 558-9044', email: 'ops@nordichome.store', taxNumber: 'US-13-902145', type: 'RETAIL' as const, city: 'New York', country: 'United States', address: '95 Mercer St', creditLimit: 12000, notes: 'Express delivery preferred.', status: 'ACTIVE' as const },
  ];

  for (const c of sampleCustomers) {
    const { id, ...rest } = c;
    batch1.set(doc(db, 'customers', id), {
      ownerId,
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch1.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products/customers seed');
  }

  // Batch 2: Orders across last 45 days
  const batch2 = writeBatch(db);
  const orderSpecs: {
    daysAgo: number;
    custIdx: number;
    status: OrderStatus;
    paidRatio: number;
    method: PaymentMethod;
    lines: [number, number][];
    shipping: number;
    discountVal: number;
  }[] = [
    { daysAgo: 42, custIdx: 1, status: 'DELIVERED', paidRatio: 1, method: 'BANK_TRANSFER', lines: [[0, 6], [1, 4], [3, 25]], shipping: 85, discountVal: 5 },
    { daysAgo: 35, custIdx: 0, status: 'DELIVERED', paidRatio: 1, method: 'BANK_TRANSFER', lines: [[2, 30], [7, 15], [4, 5]], shipping: 120, discountVal: 0 },
    { daysAgo: 28, custIdx: 2, status: 'DELIVERED', paidRatio: 1, method: 'CARD', lines: [[0, 3], [6, 4], [3, 12]], shipping: 35, discountVal: 0 },
    { daysAgo: 21, custIdx: 3, status: 'DELIVERED', paidRatio: 1, method: 'BANK_TRANSFER', lines: [[1, 5], [2, 25], [3, 30]], shipping: 95, discountVal: 5 },
    { daysAgo: 15, custIdx: 4, status: 'SHIPPED', paidRatio: 1, method: 'CARD', lines: [[0, 4], [5, 6], [6, 5]], shipping: 45, discountVal: 0 },
    { daysAgo: 11, custIdx: 1, status: 'SHIPPED', paidRatio: 0.6, method: 'BANK_TRANSFER', lines: [[4, 8], [2, 40], [7, 20]], shipping: 160, discountVal: 8 },
    { daysAgo: 7, custIdx: 0, status: 'PROCESSING', paidRatio: 0.5, method: 'UPI', lines: [[1, 6], [3, 40], [0, 5]], shipping: 65, discountVal: 0 },
    { daysAgo: 4, custIdx: 3, status: 'CONFIRMED', paidRatio: 0, method: 'CREDIT', lines: [[2, 20], [7, 18], [6, 6]], shipping: 55, discountVal: 0 },
    { daysAgo: 2, custIdx: 2, status: 'PENDING', paidRatio: 0, method: 'CARD', lines: [[0, 4], [3, 15], [1, 2]], shipping: 30, discountVal: 0 },
    { daysAgo: 9, custIdx: 4, status: 'CANCELLED', paidRatio: 0, method: 'CARD', lines: [[5, 4]], shipping: 20, discountVal: 0 },
  ];

  const createdOrders: {
    id: string;
    orderNumber: string;
    customerId: string;
    customerName: string;
    grandTotal: number;
    amountPaid: number;
    orderDate: string;
    method: PaymentMethod;
  }[] = [];

  orderSpecs.forEach((spec, idx) => {
    const id = generateSafeId('ord');
    const cust = sampleCustomers[spec.custIdx];
    const orderDate = addDaysIsoDate(today, -spec.daysAgo);
    const dueDate = addDaysIsoDate(orderDate, 14);
    const items: OrderItem[] = spec.lines.map(([pIdx, qty]) => {
      const p = sampleProducts[pIdx];
      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        quantity: qty,
        unitPrice: p.salePrice,
        costPrice: p.costPrice,
        discount: 0,
        lineTotal: Math.round(qty * p.salePrice * 100) / 100,
      };
    });

    const preview = computeOrderTotals({
      items,
      discountType: 'PERCENT',
      discountValue: spec.discountVal,
      taxRate: 8.5,
      shippingFee: spec.shipping,
      amountPaid: 0,
    });
    const paid = Math.round(preview.grandTotal * spec.paidRatio * 100) / 100;
    const totals = computeOrderTotals({
      items,
      discountType: 'PERCENT',
      discountValue: spec.discountVal,
      taxRate: 8.5,
      shippingFee: spec.shipping,
      amountPaid: paid,
    });

    const orderNumber = `ORD-${new Date().getFullYear().toString().slice(-2)}-${String(1001 + idx)}`;
    batch2.set(doc(db, 'orders', id), {
      ownerId,
      orderNumber,
      customerId: cust.id,
      customerName: cust.name,
      status: spec.status,
      paymentStatus: totals.paymentStatus,
      orderDate,
      dueDate,
      shippedDate:
        spec.status === 'SHIPPED' || spec.status === 'DELIVERED'
          ? addDaysIsoDate(orderDate, 2)
          : '',
      items,
      subtotal: totals.subtotal,
      discountType: 'PERCENT' as DiscountType,
      discountValue: totals.discountValue,
      discountAmount: totals.discountAmount,
      taxRate: totals.taxRate,
      taxAmount: totals.taxAmount,
      shippingFee: totals.shippingFee,
      grandTotal: totals.grandTotal,
      amountPaid: totals.amountPaid,
      notes: spec.status === 'CANCELLED' ? 'Cancelled at customer request prior to dispatch.' : 'Standard commercial fulfillment.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    createdOrders.push({
      id,
      orderNumber,
      customerId: cust.id,
      customerName: cust.name,
      grandTotal: totals.grandTotal,
      amountPaid: totals.amountPaid,
      orderDate,
      method: spec.method,
    });
  });

  try {
    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'orders seed');
  }

  // Batch 3: Payments + Stock Movements + Activity Logs
  const batch3 = writeBatch(db);

  for (const ord of createdOrders) {
    if (ord.amountPaid > 0) {
      const payId = generateSafeId('pay');
      batch3.set(doc(db, 'payments', payId), {
        ownerId,
        orderId: ord.id,
        orderNumber: ord.orderNumber,
        customerId: ord.customerId,
        customerName: ord.customerName,
        amount: ord.amountPaid,
        method: ord.method,
        reference: `TXN-${ord.orderNumber.slice(-4)}`,
        paymentDate: addDaysIsoDate(ord.orderDate, 1),
        note: `Settlement for ${ord.orderNumber}`,
        createdAt: serverTimestamp(),
      });
    }
  }

  for (const p of sampleProducts.slice(0, 6)) {
    const movId = generateSafeId('mov');
    batch3.set(doc(db, 'stockMovements', movId), {
      ownerId,
      productId: p.id,
      productName: p.name,
      sku: p.sku,
      type: 'IN' as MovementType,
      quantity: p.stock + 15,
      previousStock: 0,
      newStock: p.stock + 15,
      unitCost: p.costPrice,
      reference: 'PO-2026-081',
      note: 'Initial warehouse replenishment receipt',
      createdAt: serverTimestamp(),
    });
  }

  const actId = generateSafeId('act');
  batch3.set(doc(db, 'activityLogs', actId), {
    ownerId,
    actorName: clampString(actorName, 120) || 'Admin',
    action: 'Loaded sample data',
    entityType: 'SETTINGS' as ActivityEntityType,
    entityId: ownerId,
    summary: 'Initialized workspace with 8 products, 5 customers, and 10 orders',
    createdAt: serverTimestamp(),
  });

  try {
    await batch3.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'payments/movements seed');
  }
}
