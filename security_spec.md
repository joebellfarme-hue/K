# Security Specification — Mi Negocio

## 1. Data Invariants
1. Every business document `/businesses/{businessId}` belongs to exactly one verified Firebase Auth user (`ownerId == request.auth.uid`, and `businessId == request.auth.uid`).
2. Every subcollection document (`staff`, `inventory`, `transactions`, `fiados`, `tasks`, `audits`, `rateLogs`, `drawerSessions`, `routeLoadouts`, `customers`, `payables`, `shrinkageLogs`) must reference its existing parent `/businesses/{businessId}` via `ownerId == businessId`, accessible strictly to the business owner or verified `accessByUid` team members (`isBusinessMember(businessId)`).
3. All document IDs (`businessId`, `staffId`, `itemId`, `txId`, `fiadoId`, `taskId`, `auditId`, `logId`, `sessionId`, `loadoutId`, `customerId`, `payableId`, `licenseId`, `msgId`, `saleId`, `accessId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. `ownerId` and `createdAt` are immutable once created.
5. All `createdAt` and `updatedAt` timestamps must equal `request.time`.
6. All strings have explicit `.size()` min/max bounds; no extra shadow fields are permitted (`hasOnly` on create, `affectedKeys().hasOnly(...)` on update).
7. Unverified email tokens (`email_verified != true`) are rejected on all operations.
8. Creator privileges (`isCreator()`) require verified email strictly matching `joebellfarme@gmail.com` (case-insensitive) for reading/updating global `licenses`, `soldAccounts`, `appSettings`, and broadcasting `developerMessages`.
9. Non-creator users creating `developerMessages` cannot spoof `fromCreator: true`, `recipientUid`, or `targetBusinessName` to inject messages into another user's inbox.
10. Non-creator users creating `/licenses/{uid}` are strictly limited to `status == 'trial'`, `trialEndsAtMs <= request.time.toMillis() + 604860000`, and may not set `maintenanceUntilMs`.

## 2. Dirty Dozen+ Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read/write to `/businesses/user1/inventory/item1`.
2. Verified user A reading or listing `/businesses/userB/transactions`.
3. Creating `/businesses/userA` with `ownerId: "userB"` (identity spoofing).
4. Creating `/businesses/userA/inventory/item1` with an extra shadow field `{ ..., isVerified: true }`.
5. Creating `/businesses/userA/inventory/item_with_1kb_name` where `name.size() > 100`.
6. Creating `/businesses/userA/inventory/bad$id` with invalid characters in document ID.
7. Updating `/businesses/userA` to change immutable `ownerId` or `createdAt`.
8. Creating `/businesses/userA/transactions/tx1` with client-forged `createdAt` (`!= request.time`).
9. Creating `/businesses/userA/staff/s1` with invalid role `"superadmin"` (outside `['admin', 'cajero']`).
10. Updating `/businesses/userA/fiados/f1` with negative `amountUsd: -10`.
11. Listing `/businesses/userA/transactions` from an account not in `/businesses/userA/accessByUid`.
12. Accessing `/businesses/userA` when `request.auth.token.email_verified == false`.
13. Non-creator user creating `/developerMessages/m1` with `fromCreator: false` and `recipientUid: "victimUid"` to inject into another user's inbox.
14. Non-creator user listing `/licenses` or `/soldAccounts` or updating `appSettings/paymentMethods`.
15. Non-creator user creating `/licenses/userA` with `status: "active"` or `maintenanceUntilMs: 9999999999999`.
