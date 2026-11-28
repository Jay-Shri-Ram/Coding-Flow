# OrderFlow Security Specification

## 1. Data Invariants
1. **Identity Isolation**: Every business record (`products`, `customers`, `orders`, `payments`, `stockMovements`, `settings`, `activityLogs`) MUST belong to `ownerId == request.auth.uid` on creation and preserve `ownerId` immutably on updates.
2. **PII Protection**: User profiles (`/users/{userId}`) and customer records (`/customers/{customerId}`) contain PII (`email`, `phone`, `address`) and may ONLY be read by the document owner (`uid`/`ownerId == request.auth.uid`) or a verified administrator.
3. **RBAC Privilege Protection**: Standard users cannot self-assign `role: "ADMIN"` on signup, cannot modify their own `role` or `status`, and cannot write to `/admins/{userId}`. Only verified administrators (`aashuchauhan12042004@gmail.com` or members of `/admins/{uid}`) can grant roles or suspend users.
4. **Referential Integrity**:
   - An `order` CANNOT be created unless `customerId` references an existing `/customers/{customerId}` document owned by `request.auth.uid`.
   - A `payment` CANNOT be created unless `orderId` references an existing `/orders/{orderId}` document owned by `request.auth.uid`.
   - A `stockMovement` CANNOT be created unless `productId` references an existing `/products/{productId}` document owned by `request.auth.uid`.
5. **Terminal State Locking**: Once an order reaches `status: "CANCELLED"`, non-admin clients cannot mutate the order. Once `status: "DELIVERED"`, non-admin clients may only update payment settlement fields (`paymentStatus`, `amountPaid`, `updatedAt`).
6. **Temporal & Structural Integrity**: All `createdAt` fields on create and `updatedAt` fields on create/update MUST equal `request.time`. All string fields enforce `.size()` bounds, IDs match `^[a-zA-Z0-9_\-]+$`, and `orders.items` is strictly bounded to `1..50` entries.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Reading `/orders` or writing `/products/p1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoofing**: Writing with `email: "aashuchauhan12042004@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
3. **Self-Assigned Admin Registration**: Creating `/users/u1` with `{ role: "ADMIN", status: "ACTIVE" }` as a non-bootstrap user -> `PERMISSION_DENIED`.
4. **Role Escalation Update**: Updating `/users/u1` with `{ role: "ADMIN" }` as user `u1` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Creating `/products/p1` with an extra undeclared field `{ isVerified: true }` -> `PERMISSION_DENIED`.
6. **Cross-Tenant PII Read**: User `u2` attempting `get` on `/users/u1` or `/customers/c1` owned by `u1` -> `PERMISSION_DENIED`.
7. **Identity Spoofing on Create**: User `u2` creating `/products/p2` with `ownerId: "u1"` -> `PERMISSION_DENIED`.
8. **Orphaned Order Creation**: Creating `/orders/o1` referencing a non-existent `customerId: "missing-cust"` -> `PERMISSION_DENIED`.
9. **Terminal State Bypass**: Updating a `CANCELLED` order's `status` back to `PROCESSING` as a non-admin -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Creating `/products/p1` with a backdated client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
11. **ID Poisoning**: Creating `/products/invalid..id$$$` or a >128 char document ID -> `PERMISSION_DENIED`.
12. **Array / Payload Exhaustion**: Creating `/orders/o1` with 51+ line items or a 2000-char `notes` string -> `PERMISSION_DENIED`.
