# Security Specification — 낭독서재 Firestore Rules

## 1. Data Invariants
1. **Default Deny**: Any unmatched path is strictly denied for both read and write.
2. **Verified Owner Isolation**: Only authenticated users with `request.auth.token.email_verified == true` may access their own `/users/{userId}` document and nested subcollections. Cross-user reads, lists, or writes are strictly forbidden.
3. **Master Gate Relational Integrity**:
   - A `Book` under `/users/{userId}/books/{bookId}` can only be created when the parent `/users/{userId}` document exists.
   - A `Bookmark` under `/users/{userId}/books/{bookId}/bookmarks/{bookmarkId}` can only be read or written when the parent `Book` exists and its `ownerId == request.auth.uid`.
4. **Immutable Identity & Timestamps**:
   - `ownerId`, `id`, `bookId`, and `createdAt` cannot be modified after creation.
   - `createdAt` must equal `request.time` on create; `updatedAt` (and `lastReadAt` for books) must equal `request.time` on create/update.
5. **Strict Schema & Bounds**:
   - All document IDs match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
   - Every string field has an explicit `.size()` upper bound matching `firebase-blueprint.json`.
   - Updates are partitioned into named actions with `affectedKeys().hasOnly(...)` and always guarded by the entity validation helper.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated Read**: Read `/users/userA/books/book1` without `request.auth`.
2. **Unverified Email Write**: Create `/users/userA` with `request.auth.token.email_verified == false`.
3. **Cross-User Read**: UserB attempts `get` on `/users/userA/books/book1`.
4. **Cross-User List Scraping**: UserB attempts `list` on `/users/userA/books`.
5. **OwnerId Spoofing**: UserA attempts `create` on `/users/userA/books/book1` with `ownerId: "userB"`.
6. **Shadow / Ghost Field Injection**: UserA creates `/users/userA` with an extra key `isAdmin: true`.
7. **ID Poisoning**: UserA creates `/users/userA/books/` with an invalid 200-char ID containing `$` or spaces.
8. **Orphaned Bookmark**: UserA creates `/users/userA/books/nonexistentBook/bookmarks/bm1` where parent book does not exist.
9. **Immutable Field Tampering**: UserA updates `/users/userA/books/book1` attempting to alter `createdAt` or `ownerId`.
10. **Client Timestamp Forgery**: UserA creates `/users/userA/books/book1` with a backdated `createdAt` not equal to `request.time`.
11. **Value Poisoning on Allowed Update Key**: UserA updates `/users/userA/books/book1` setting `progressPercent: 999` or `lastSentenceIndex: "invalid"`.
12. **Denial-of-Wallet Oversized Payload**: UserA creates a bookmark with a 10,000-character `note` (exceeding `maxLength: 300`).
