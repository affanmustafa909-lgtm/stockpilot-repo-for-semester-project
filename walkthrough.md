# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Customer Data Privacy | `server/services/onlineOrderService.ts` | 355 | Customer order detail queries previously returned all columns of the order row, exposing admin-only `internalNotes` and checkout `idempotencyKey`. | Medium | Fixed | Replaced with an explicit column projection that excludes `internalNotes` and `idempotencyKey` from customer-facing payloads. |
| Password Reset Code Exposure & Brute Force | `server/services/customerAuthService.ts` | 139 | Password reset responses could include a plaintext 6-digit code outside local preview and allowed unlimited failed guesses against the reset token hash. | High | Fixed | Restricted preview code return strictly to non-production when SMTP is unconfigured, added constant-time hash comparison, and locked/invalidated reset tokens after 5 failed attempts (`MAX_RESET_ATTEMPTS`). |
| Cross-Site Cookie Mutations | `server/middleware/csrf.ts` | 38 | Cookie-authenticated mutations inside `SameSite=None` iframe contexts had no origin verification when Bearer headers were absent. | High | Fixed | Added `requireSameOriginOnCookieMutations` middleware on `/api` to reject cookie-authenticated mutations whose `Origin`/`Referer` does not match the app host or `APP_URL`. |
| Unverified Email Token Acceptance | `server/middleware/auth.ts` | 223 | Firebase ID tokens with `email_verified === false` were not explicitly rejected during admin and customer token verification. | Medium | Fixed | Added explicit checks in both `server/middleware/auth.ts` and `server/middleware/customerAuth.ts` rejecting tokens with `email_verified === false`. |
| Open Production Admin Registration | `server/services/authService.ts` | 99 | Admin signup allowed registering new `admin` accounts even after the initial Super Admin had been created. | High | Fixed | Restricted production (`NODE_ENV=production`) and `ADMIN_INVITE_ONLY=true` admin sign-up after initial setup to pre-invited emails or the `ADMIN_EMAILS` allowlist. |
| Return Restocking Before Receipt | `server/services/onlineOrderService.ts` | 815 | Transitioning an order to `Returned` automatically restocked inventory even if the return was unauthorized or the parcel had not been physically received. | Medium | Fixed | Enforced `returnApproved` authorization and deferred inventory restoration until `returnReceived` is confirmed true, guarded by `stockReserved` to prevent double restocking. |
| Unauthenticated / Simulated Gateway Webhooks | `server/services/paymentGatewayService.ts` | 86 | Future JazzCash and Easypaisa payment options lacked a signed webhook verification boundary, risking unverified payment status updates. | High | Fixed | Implemented HMAC-SHA256 signature verification adapters (`JazzCashGatewayAdapter`, `EasypaisaGatewayAdapter`) that reject unconfigured calls with `503` and never simulate paid transactions. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Role & Session Isolation | `server/utils/session.ts` | Separate token prefixes (`sp1.` vs `spc1.`), HMAC-SHA256 signing, `timingSafeEqual` verification, and explicit `403` blocks on cross-role API usage. |
| Parameterized Database Queries | `server/services/onlineOrderService.ts` | Uses Drizzle ORM parameterized queries and transactional row locking (`SELECT ... FOR UPDATE`) to prevent SQL injection and concurrent overselling. |
| Input Validation | `server/validators/schemas.ts` | Enforces Zod schemas on all API payloads, including Pakistani phone formats, multi-word street addresses, 5-digit postal codes, and UUID path checks. |
| Rate Limiting & Security Headers | `server/utils/session.ts` | Bounded sliding-window rate limiter (`MAX_TRACKED_KEYS = 5000`) on auth, password reset, checkout, coupon validation, reviews, and newsletter routes; `X-Content-Type-Options: nosniff` and `Referrer-Policy` headers enabled in `server.ts`. |
| XSS & Client Storage Hygiene | `src/` | Zero raw HTML sinks (`dangerouslySetInnerHTML`, `eval`, `new Function`) and zero sensitive secrets stored in `localStorage`/`sessionStorage`. |

## PoC Verification

### 1. Customer Order Privacy Leak (`internalNotes` Exposure)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Field Exposure in Customer API |
| Impact | Medium |
| Affected File | `server/services/onlineOrderService.ts:355` |
| Test Scenario | Authenticated customer requests `GET /api/customer/orders/:id` on their own order. |

#### How It Was Fixed
Replaced the unrestricted table selection with an explicit column selection containing only customer-visible order attributes, omitting `internalNotes` and `idempotencyKey`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /api/customer/orders/:id` enters `storeRoutes.ts:479` after `requireCustomerAuth`. | Verified customer identity |
| 2 | Calls `getCustomerOrderDetail(req.customer!.id, idCheck.data)` at `onlineOrderService.ts:353`. | Ownership checked (`customerId` match) |
| 3 | Explicit Drizzle `.select({...})` at `onlineOrderService.ts:355-394` excludes `internalNotes` and `idempotencyKey`. | **Handled Safely** (`"internalNotes" in body === false`) |

#### Conclusion
**Fix Verified** - Customer order detail responses no longer include staff `internalNotes` or checkout `idempotencyKey`.

---

### 2. Password Reset Brute Force & Code Disclosure

#### Summary
| Field | Value |
|---|---|
| Issue Type | Authentication Rate-Limit & Verification Bypass |
| Impact | High |
| Affected File | `server/services/customerAuthService.ts:139` |
| Test Scenario | Attacker submits 5 consecutive wrong `resetCode` values (`000000`) to `POST /api/store/auth/reset-password`, then attempts a replay. |

#### How It Was Fixed
Added a persistent `resetAttempts` counter on `customer_profiles`, constant-time hash comparison, automatic clearing of `resetTokenHash` on the 5th failure, and `429` lockout enforcement.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request reaches `POST /api/store/auth/reset-password` (`storeRoutes.ts:310`) and passes IP rate limit + Zod validation. | Enters `resetCustomerPassword` |
| 2 | Attempts 1–4 fail `constantTimeHexEqual` (`customerAuthService.ts:184`) and increment `resetAttempts`. | Returns `400` |
| 3 | Attempt 5 reaches `nextAttempts >= 5` (`customerAuthService.ts:190-201`), sets `resetTokenHash = null`, and throws `429`. | **Handled Safely** (code invalidated; further guesses fail) |

#### Conclusion
**Fix Verified** - Unlimited brute-force guessing of 6-digit password reset codes is blocked and tokens are invalidated after 5 failures.

---

### 3. Cross-Origin Cookie Mutation (CSRF)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Site Request Forgery on Cookie-Authenticated Routes |
| Impact | High |
| Affected File | `server/middleware/csrf.ts:38` |
| Test Scenario | Forged cross-origin `PUT /api/customer/cart` request carrying valid `sp_customer_session` cookie and `Origin: https://evil-attacker.example` without an `Authorization: Bearer` header. |

#### How It Was Fixed
Mounted `requireSameOriginOnCookieMutations` on `/api` in `server.ts:32` to verify that cookie-authenticated state-changing requests originate from the same host or `APP_URL`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `PUT /api/customer/cart` enters `requireSameOriginOnCookieMutations` (`csrf.ts:38`). | Non-safe method (`PUT`), no Bearer header |
| 2 | Detects auth cookie (`csrf.ts:54-56`) and extracts `Origin` (`https://evil-attacker.example`). | Origin compared against allowed origins (`csrf.ts:68-73`) |
| 3 | Origin mismatch triggers immediate `403 Forbidden`. | **Handled Safely** (mutation blocked before route handler) |

#### Conclusion
**Fix Verified** - Cross-origin cookie-authenticated mutations are blocked with `403 Forbidden`.

---

### 4. Production Admin Sign-Up Privilege Escalation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unrestricted Admin Self-Registration |
| Impact | High |
| Affected File | `server/services/authService.ts:99` |
| Test Scenario | Uninvited user calls `POST /api/auth/signup` with a new email in production (`NODE_ENV=production`) after a Super Admin already exists. |

#### How It Was Fixed
Added an `isInviteOnlyMode` check (`NODE_ENV === 'production' || ADMIN_INVITE_ONLY === 'true'`) once `admin_profiles` has at least one row, allowing registration only for pre-invited rows or `ADMIN_EMAILS` allowlisted emails.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/signup` enters `signupWithEmailPassword` (`authService.ts:45`). | Email not found in `admin_profiles` |
| 2 | Counts existing admins (`total > 0`) and checks `isInviteOnlyMode` (`authService.ts:99-107`). | Email not in `ADMIN_EMAILS` |
| 3 | Throws `AppError(..., 403)` before any database insert. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Uninvited users cannot self-register as administrators in production deployments.
