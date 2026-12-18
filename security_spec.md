# LumaSnap Studio Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation (`users/{userId}`)**: `email` and user account metadata may ONLY be read (`get`) by the owning UID (`request.auth.uid == userId`) or a verified Admin (`isAdmin()`). Listing `/users` is restricted exclusively to `isAdmin()`.
2. **Zero Self-Assigned Privilege Escalation**: A registering member creating `users/{uid}` MUST set `role == 'member'`, `plan == 'free'`, and `status == 'active'` (unless they are already a verified Admin). On update, a non-admin member may ONLY mutate `displayName`, `bio`, `photoURL`, and `updatedAt` — never `role`, `plan`, `status`, `uid`, or `createdAt`.
3. **Trusted Admin Registry (`admins/{adminId}`)**: Only the bootstrapped verified Super Admin (`taminhnghia26101980@gmail.com` with `email_verified == true`) or an existing verified Admin listed in `admins/{uid}` may read or modify `admins/{adminId}`.
4. **CMS Public-vs-Draft Boundary (`cms_presets`, `cms_quotes`, `cms_announcements`)**: Non-admin users may only `get` or `list` documents where `resource.data.published == true`. Only verified Admins may create, update, or delete CMS documents or inspect unpublished drafts.
5. **Temporal Integrity & Path Hardening**: Every single-document target validates `isValidId(...)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars), strict schema key allowlists (`hasAll` + `hasOnly`), string length bounds, and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Admin Registration**: Non-admin creates `users/{uid}` with `role: "admin"`.
2. **Self-Pro Upgrade**: Non-admin updates `users/{uid}` changing `plan: "pro"`.
3. **Ghost Shadow Field**: Member updates `users/{uid}` adding `{ isVerified: true }`.
4. **PII Scraping (`get`)**: Member A reads `users/{memberB_uid}`.
5. **PII Scraping (`list`)**: Non-admin lists `/users`.
6. **Unverified Email Spoofing**: Token with `email: "taminhnghia26101980@gmail.com"` and `email_verified: false` tries to read `/admins`.
7. **Admin Registry Injection**: Non-admin writes `admins/{own_uid}`.
8. **Member CMS Injection**: Non-admin creates a document in `/cms_presets/{id}`.
9. **Draft CMS Leak**: Non-admin lists `/cms_presets` without `where('published', '==', true)` or reads an unpublished draft.
10. **Immutable Field Tampering**: Member modifies `createdAt` or `uid` on `users/{uid}`.
11. **Backdated Timestamp Attack**: Admin creates `cms_quotes/{id}` with a client-forged `createdAt != request.time`.
12. **Resource / ID Poisoning**: Request with a 300-char junk document ID or 50KB `displayName` string.
