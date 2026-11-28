import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Customer,
  Order,
  Payment,
  Product,
  StockMovement,
  WorkspaceSettings,
} from '../types';
import { formatCurrency } from './validators';

function saveWorkbook(rows: Record<string, unknown>[], sheetName: string, filename: string) {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, filename);
}

export function exportOrdersToExcel(orders: Order[], symbol: string) {
  const rows = orders.map((o) => ({
    'Order Number': o.orderNumber,
    Date: o.orderDate,
    'Due Date': o.dueDate || '',
    Customer: o.customerName,
    Status: o.status,
    'Payment Status': o.paymentStatus,
    'Line Items': o.items.length,
    Subtotal: o.subtotal,
    Discount: o.discountAmount,
    Tax: o.taxAmount,
    Shipping: o.shippingFee,
    'Grand Total': o.grandTotal,
    'Amount Paid': o.amountPaid,
    Balance: Math.max(0, Math.round((o.grandTotal - o.amountPaid) * 100) / 100),
    Currency: symbol,
  }));
  saveWorkbook(rows, 'Orders', `orderflow-orders-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportProductsToExcel(products: Product[]) {
  const rows = products.map((p) => ({
    SKU: p.sku,
    Name: p.name,
    Category: p.category,
    Supplier: p.supplier || '',
    'Cost Price': p.costPrice,
    'Sale Price': p.salePrice,
    'Margin %': p.salePrice > 0 ? Math.round(((p.salePrice - p.costPrice) / p.salePrice) * 1000) / 10 : 0,
    Unit: p.unit,
    Stock: p.stock,
    'Reorder Level': p.reorderLevel,
    'Stock Cost Value': Math.round(p.stock * p.costPrice * 100) / 100,
    'Retail Value': Math.round(p.stock * p.salePrice * 100) / 100,
    Warehouse: p.warehouseLocation || '',
    Status: p.status,
  }));
  saveWorkbook(rows, 'Products', `orderflow-products-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportCustomersToExcel(
  customers: Customer[],
  orders: Order[]
) {
  const rows = customers.map((c) => {
    const custOrders = orders.filter((o) => o.customerId === c.id && o.status !== 'CANCELLED');
    const revenue = custOrders.reduce((s, o) => s + o.grandTotal, 0);
    const paid = custOrders.reduce((s, o) => s + o.amountPaid, 0);
    return {
      Name: c.name,
      Company: c.company || '',
      Type: c.type,
      Email: c.email || '',
      Phone: c.phone || '',
      'Tax / GST': c.taxNumber || '',
      City: c.city || '',
      Country: c.country || '',
      'Credit Limit': c.creditLimit,
      'Order Count': custOrders.length,
      'Total Revenue': Math.round(revenue * 100) / 100,
      'Outstanding Balance': Math.max(0, Math.round((revenue - paid) * 100) / 100),
      Status: c.status,
    };
  });
  saveWorkbook(rows, 'Customers', `orderflow-customers-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportInventoryToExcel(products: Product[], movements: StockMovement[]) {
  const stockRows = products.map((p) => ({
    SKU: p.sku,
    Product: p.name,
    Category: p.category,
    Warehouse: p.warehouseLocation || '',
    'On Hand': p.stock,
    'Reorder Level': p.reorderLevel,
    State: p.stock === 0 ? 'Out of stock' : p.stock <= p.reorderLevel ? 'Low stock' : 'Healthy',
    'Cost Value': Math.round(p.stock * p.costPrice * 100) / 100,
    'Retail Value': Math.round(p.stock * p.salePrice * 100) / 100,
  }));
  const moveRows = movements.map((m) => ({
    SKU: m.sku,
    Product: m.productName,
    Type: m.type,
    Quantity: m.quantity,
    'Previous Stock': m.previousStock,
    'New Stock': m.newStock,
    'Unit Cost': m.unitCost,
    Reference: m.reference || '',
    Note: m.note || '',
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stockRows), 'Current Stock');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(moveRows), 'Stock Movements');
  XLSX.writeFile(wb, `orderflow-inventory-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportPaymentsToExcel(payments: Payment[]) {
  const rows = payments.map((p) => ({
    Date: p.paymentDate,
    'Order Number': p.orderNumber,
    Customer: p.customerName,
    Amount: p.amount,
    Method: p.method,
    Reference: p.reference || '',
    Note: p.note || '',
  }));
  saveWorkbook(rows, 'Payments', `orderflow-payments-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportDemandToExcel(
  demandRows: {
    sku: string;
    name: string;
    category: string;
    unitsSold: number;
    revenue: number;
    dailyVelocity: number;
    currentStock: number;
    daysOfCover: number | null;
    recommendedReorder: number;
    trendPct: number;
  }[]
) {
  const rows = demandRows.map((d) => ({
    SKU: d.sku,
    Product: d.name,
    Category: d.category,
    'Units Sold': d.unitsSold,
    Revenue: Math.round(d.revenue * 100) / 100,
    'Daily Velocity': Math.round(d.dailyVelocity * 100) / 100,
    'Current Stock': d.currentStock,
    'Days of Cover': d.daysOfCover === null ? 'N/A' : d.daysOfCover,
    'Suggested Reorder Qty': d.recommendedReorder,
    'Demand Trend %': Math.round(d.trendPct * 10) / 10,
  }));
  saveWorkbook(rows, 'Demand Planning', `orderflow-demand-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportOrderInvoicePdf(
  order: Order,
  customer: Customer | undefined,
  settings: WorkspaceSettings
) {
  const doc = new jsPDF();
  const sym = settings.currencySymbol || '$';

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.companyName || 'OrderFlow', 14, 22);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  const companyLines = [
    settings.companyAddress,
    [settings.companyEmail, settings.companyPhone].filter(Boolean).join(' · '),
    settings.taxNumber ? `Tax ID: ${settings.taxNumber}` : '',
  ].filter(Boolean) as string[];
  companyLines.forEach((line, idx) => doc.text(line, 14, 29 + idx * 5));

  // Invoice Meta right side
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(79, 70, 229);
  doc.text(`INVOICE ${order.orderNumber}`, 196, 22, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Order Date: ${order.orderDate}`, 196, 29, { align: 'right' });
  if (order.dueDate) doc.text(`Due Date: ${order.dueDate}`, 196, 34, { align: 'right' });
  doc.text(`Order Status: ${order.status}  |  Payment: ${order.paymentStatus}`, 196, 39, { align: 'right' });

  // Bill To
  doc.setDrawColor(226, 232, 240);
  doc.line(14, 48, 196, 48);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Bill To', 14, 56);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const billLines = [
    order.customerName,
    customer?.company,
    customer?.address,
    [customer?.city, customer?.country].filter(Boolean).join(', '),
    [customer?.email, customer?.phone].filter(Boolean).join(' · '),
    customer?.taxNumber ? `Tax / GST: ${customer.taxNumber}` : '',
  ].filter(Boolean) as string[];
  billLines.forEach((line, idx) => doc.text(line, 14, 62 + idx * 5));

  const startY = Math.max(84, 64 + billLines.length * 5 + 6);

  autoTable(doc, {
    startY,
    head: [['SKU', 'Item', 'Qty', 'Unit Price', 'Discount', 'Line Total']],
    body: order.items.map((item) => [
      item.sku,
      item.name,
      `${item.quantity} ${item.unit}`,
      formatCurrency(item.unitPrice, sym),
      item.discount > 0 ? `-${formatCurrency(item.discount, sym)}` : '—',
      formatCurrency(item.lineTotal, sym),
    ]),
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  const summaryX = 132;
  let y = finalY + 10;

  const summaryRows: [string, string, boolean?][] = [
    ['Subtotal', formatCurrency(order.subtotal, sym)],
    ['Discount', order.discountAmount > 0 ? `-${formatCurrency(order.discountAmount, sym)}` : formatCurrency(0, sym)],
    [`Tax (${order.taxRate}%)`, formatCurrency(order.taxAmount, sym)],
    ['Shipping', formatCurrency(order.shippingFee, sym)],
    ['Grand Total', formatCurrency(order.grandTotal, sym), true],
    ['Amount Paid', formatCurrency(order.amountPaid, sym)],
    ['Balance Due', formatCurrency(Math.max(0, order.grandTotal - order.amountPaid), sym), true],
  ];

  summaryRows.forEach(([label, value, bold]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10.5 : 9.5);
    doc.setTextColor(bold ? 15 : 71, bold ? 23 : 85, bold ? 42 : 105);
    doc.text(label, summaryX, y);
    doc.text(value, 196, y, { align: 'right' });
    y += bold ? 7 : 5.5;
  });

  if (order.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Notes', 14, finalY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(order.notes, 105), 14, finalY + 18);
  }

  doc.save(`${order.orderNumber}-invoice.pdf`);
}

export function exportSalesReportPdf(
  orders: Order[],
  settings: WorkspaceSettings,
  periodLabel: string
) {
  const doc = new jsPDF();
  const sym = settings.currencySymbol || '$';
  const active = orders.filter((o) => o.status !== 'CANCELLED');
  const revenue = active.reduce((s, o) => s + o.grandTotal, 0);
  const collected = active.reduce((s, o) => s + o.amountPaid, 0);
  const outstanding = Math.max(0, revenue - collected);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(`${settings.companyName || 'OrderFlow'} — Sales Report`, 14, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(`Period: ${periodLabel}  ·  Generated ${new Date().toISOString().slice(0, 10)}`, 14, 27);

  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Orders: ${active.length}    Revenue: ${formatCurrency(revenue, sym)}    Collected: ${formatCurrency(collected, sym)}    Outstanding: ${formatCurrency(outstanding, sym)}`,
    14,
    36
  );

  autoTable(doc, {
    startY: 42,
    head: [['Order #', 'Date', 'Customer', 'Status', 'Payment', 'Total', 'Paid']],
    body: orders.map((o) => [
      o.orderNumber,
      o.orderDate,
      o.customerName,
      o.status,
      o.paymentStatus,
      formatCurrency(o.grandTotal, sym),
      formatCurrency(o.amountPaid, sym),
    ]),
    headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    columnStyles: { 5: { halign: 'right' }, 6: { halign: 'right' } },
  });

  doc.save(`orderflow-sales-report-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportStockReportPdf(products: Product[], settings: WorkspaceSettings) {
  const doc = new jsPDF();
  const sym = settings.currencySymbol || '$';
  const totalUnits = products.reduce((s, p) => s + p.stock, 0);
  const costVal = products.reduce((s, p) => s + p.stock * p.costPrice, 0);
  const retailVal = products.reduce((s, p) => s + p.stock * p.salePrice, 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(`${settings.companyName || 'OrderFlow'} — Stock Valuation Report`, 14, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `SKUs: ${products.length}  ·  Units on hand: ${totalUnits}  ·  Cost value: ${formatCurrency(costVal, sym)}  ·  Retail value: ${formatCurrency(retailVal, sym)}`,
    14,
    28
  );

  autoTable(doc, {
    startY: 36,
    head: [['SKU', 'Product', 'Category', 'Location', 'Stock', 'Reorder', 'Cost Val', 'Retail Val']],
    body: products.map((p) => [
      p.sku,
      p.name,
      p.category,
      p.warehouseLocation || '—',
      `${p.stock} ${p.unit}`,
      String(p.reorderLevel),
      formatCurrency(p.stock * p.costPrice, sym),
      formatCurrency(p.stock * p.salePrice, sym),
    ]),
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
  });

  doc.save(`orderflow-stock-report-${new Date().toISOString().slice(0, 10)}.pdf`);
}
