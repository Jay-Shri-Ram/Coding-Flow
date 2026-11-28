/**
 * OrderFlow Firestore Security Rules — Adversarial "Dirty Dozen" Test Suite
 * Verifies all 12 payloads from security_spec.md return PERMISSION_DENIED.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  collection: string;
  docId: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const dirtyDozenCases: AdversarialCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read/Write',
    collection: 'orders',
    docId: 'ord-1',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Spoofing',
    collection: 'users',
    docId: 'spoof-uid',
    operation: 'list',
    auth: { uid: 'spoof-uid', email: 'aashuchauhan12042004@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Self-Assigned Admin Registration',
    collection: 'users',
    docId: 'user-1',
    operation: 'create',
    auth: { uid: 'user-1', email: 'attacker@example.com', email_verified: true },
    payload: { uid: 'user-1', name: 'Attacker', email: 'attacker@example.com', role: 'ADMIN', status: 'ACTIVE' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Role Escalation Update',
    collection: 'users',
    docId: 'user-1',
    operation: 'update',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: { role: 'ADMIN' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection',
    collection: 'products',
    docId: 'prod-1',
    operation: 'create',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: { ownerId: 'user-1', sku: 'SKU-1', name: 'Widget', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Cross-Tenant PII Read',
    collection: 'customers',
    docId: 'cust-owned-by-u1',
    operation: 'get',
    auth: { uid: 'user-2', email: 'user2@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Identity Spoofing on Create',
    collection: 'products',
    docId: 'prod-spoof',
    operation: 'create',
    auth: { uid: 'user-2', email: 'user2@example.com', email_verified: true },
    payload: { ownerId: 'user-1', sku: 'SKU-2', name: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphaned Order Creation',
    collection: 'orders',
    docId: 'ord-orphan',
    operation: 'create',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: { ownerId: 'user-1', customerId: 'non-existent-customer' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Terminal State Bypass on Cancelled Order',
    collection: 'orders',
    docId: 'ord-cancelled',
    operation: 'update',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: { status: 'PROCESSING' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client Timestamp Forgery',
    collection: 'products',
    docId: 'prod-forged-time',
    operation: 'create',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: { ownerId: 'user-1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'ID Poisoning',
    collection: 'products',
    docId: 'invalid..id$$$',
    operation: 'create',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: { ownerId: 'user-1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Array & Payload Exhaustion',
    collection: 'orders',
    docId: 'ord-huge',
    operation: 'create',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: { ownerId: 'user-1', items: new Array(51).fill({ productId: 'p1' }), notes: 'x'.repeat(2000) },
    expected: 'PERMISSION_DENIED',
  },
];
