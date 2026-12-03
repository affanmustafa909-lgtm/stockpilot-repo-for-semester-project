# StockPilot – Tech Stack & System Architecture Documentation

> **Document Scope:** Complete engineering reference for **StockPilot** (Pakistan Retail & E-Commerce Edition), covering Frontend, Backend, PostgreSQL Database, Authentication & RBAC, AI Shopping Assistant, Payments, Security, Deployment, and End-to-End Workflows. All facts below are verified directly against the current repository codebase.

---

## A. Frontend Tech Stack & Architecture

### 1. Core Libraries & Versions (`package.json`)
| Layer | Package | Version (`package.json`) | Purpose |
| :--- | :--- | :--- | :--- |
| UI Library | `react`, `react-dom` | `^19.0.1` | Component rendering, hooks, concurrent UI, React `lazy` + `Suspense` |
| Build Tool & Dev Server | `vite`, `@vitejs/plugin-react` | `^8.3.0`, `^6.1.1` | ES module bundling, manual vendor chunking, production `dist/` asset build |
| Type System | `typescript` | `^7.0.2` | End-to-end static type safety (`tsc --noEmit` via `npm run lint`) |
| Styling System | `tailwindcss`, `@tailwindcss/vite`, `autoprefixer` | `^4.3.3`, `^4.3.3`, `^10.4.21` | Utility-first CSS (`@import "tailwindcss";` in `src/index.css`) |
| Icons & Animation | `lucide-react`, `motion` | `^0.546.0`, `^12.23.24` | Crisp vector UI icons and lightweight transitions |
| Data Visualization | `recharts` | `^3.11.2` | Responsive area and horizontal bar charts in Admin Dashboard & Reports |
| Document Export | `jspdf` | `^4.2.1` | Printable / downloadable PKR retail invoices (`InvoiceModal.tsx`) |
| Client Auth SDK | `firebase` | `^13.4.0` | Google Sign-In & `browserLocalPersistence` session restoration |

### 2. Application Shell & Routing (`src/App.tsx`, `src/storefront/StorefrontShell.tsx`)
StockPilot runs as a Single-Page Application (SPA) with dual surface modes backed by URL/hash awareness and clean view switching:
- **Default Entry (`StorefrontShell`)**: Customers land on the Pakistani Grocery & Retail Storefront (`home`, `shop`, `categories`, `product`, `cart`, `checkout`, `auth`, `account`, `info`). Secondary pages and `AiShoppingAssistant` are code-split via `React.lazy` and wrapped in `<Suspense>`.
- **Admin Portal (`DashboardLayout` + 17 lazy/modular Admin views)**: Reached via the discreet `Admin Access` utility link (desktop announcement bar / mobile footer). Only renders the portal after server-verified single-administrator authentication.
- **State Contexts (`src/contexts/`)**:
  - `AuthContext.tsx`: Single-admin session state, login/setup flows, cookie session restoration (`/api/auth/session`), and profile refresh.
  - `CustomerAuthContext.tsx`: Persistent customer login (30-day HttpOnly cookie + `browserLocalPersistence`), profile, saved addresses, and `customerApiRequest` / `publicApiRequest` fetch helpers.
  - `CartContext.tsx`: Guest localStorage cart (`sp_guest_cart`) merged into PostgreSQL (`customer_cart_items`) upon sign-in, live stock clamping, coupon preview/validation, and **explicit user-triggered cart drawer** (`addToCart(..., openDrawer = false)` never auto-opens the drawer).
  - `ToastContext.tsx`: Non-blocking feedback notifications.

### 3. Responsive & Mobile Design Architecture
- **Storefront Mobile Navigation (`<md`)**: Compact sticky `56px` top bar (`StockPilot` logo left, Cart badge + Hamburger `Menu`/`X` toggle right), dedicated full-width search bar cleanly positioned below `<header>`, and a single-column slide-over drawer (`max-w-[320px]`) supporting `Escape` key, outside-tap dismiss, focus return, and body scroll lock.
- **Responsive Grids & Media**: Cards scale cleanly from 1–2 columns (`320px–430px`) to 3–4 columns on tablet/desktop (`sm:` / `lg:`). Off-screen product and category images use `loading="lazy"` and `decoding="async"`.
- **Admin Portal Responsiveness**: Collapsible off-canvas navy sidebar (`w-64`), mobile compact header (`hidden sm:flex` breadcrumbs), viewport-safe alert popovers (`fixed inset-x-3` on mobile), and `overflow-x-auto` data tables.

---

## B. Backend Tech Stack & API Layer

### 1. Core Runtime & Packages
| Layer | Package | Version | Purpose |
| :--- | :--- | :--- | :--- |
| Server Runtime | `tsx` (dev), Node.js ESM | `^4.21.0` | Runs `server.ts` natively with TypeScript support |
| HTTP Framework | `express` | `^4.21.2` | REST API routing, middleware pipeline, static `dist/` serving |
| Validation | `zod` | `^4.6.7` | Strict request payload, UUID, price, payment, and auth schema validation |
| File Uploads | `multer` | `^2.5.0` | In-memory 5 MB receipt upload buffering before magic-byte verification |
| AI SDK | `@google/genai` | `^2.4.0` (installed `2.32.0`) | Server-side Gemini API integration with function calling |
| Token Verification | `firebase-admin` | `^14.5.1` | Server-side verification of Firebase ID tokens |
| Env Loading | `dotenv` | `^17.2.3` | Loads environment configuration into `process.env` |

### 2. Server Entrypoint (`server.ts`)
- Sets `app.set('trust proxy', 1)` for accurate HTTPS forwarding behind reverse proxies, disables `x-powered-by`, and sets `X-Content-Type-Options: nosniff` + `Referrer-Policy: strict-origin-when-cross-origin`.
- Mounts `express.json({ limit: '3mb' })`.
- Exposes `GET /api/health`.
- Applies CSRF guard (`requireSameOriginOnCookieMutations`) across `/api`.
- Mounts `storeRouter` (`server/routes/storeRoutes.ts`) and `apiRouter` (`server/routes/api.ts`).
- Guarantees structured JSON responses for unknown `/api/*` routes (`404`) and unhandled `/api/*` errors (`4xx/5xx`) so clients never receive empty bodies or HTML error pages.
- In development (`NODE_ENV !== 'production'`), attaches `vite.middlewares` directly inside Express (`server.ts`); in production, serves compiled static assets from `dist/`.

### 3. API Endpoint Groups
- **Public Storefront (`/api/store/*`)**: `/home`, `/categories`, `/products`, `/products/:id`, `/delivery-info`, `/payment-methods`, `/coupons/validate`, `/newsletter`, `/assistant/chat`, `/assistant/budget-plan`, `/assistant/cart-confirm`, `/auth/*`.
- **Authenticated Customer (`/api/customer/*`)**: `/profile`, `/addresses`, `/cart`, `/orders`, `/orders/:id`, `/orders/:id/cancel`, `/payment-receipts/upload`, `/orders/:id/receipt`, `/payment-receipts/:id/file`, plus `POST /api/store/products/:id/reviews`.
- **Authenticated Single Admin (`/api/*`)**: `/auth/login`, `/auth/admin-setup-status`, `/auth/setup-admin`, `/auth/session`, `/auth/logout`, `/auth/me`, `/dashboard`, `/categories`, `/products`, `/suppliers`, `/purchases`, `/sales`, `/inventory/*`, `/reports`, `/settings/*`, `/admin/store-overview`, `/admin/online-orders/*`, `/admin/payment-receipts/:id/file`, `/admin/customers/*`, `/admin/delivery-zones/*`, `/admin/shipping-settings`, `/admin/coupons/*`.

---

## C. Database Stack & PostgreSQL Schema

### 1. Driver & ORM
- **Database Engine**: Cloud SQL PostgreSQL connected via `pg` (`^8.23.1`, max pool size `10`, `connectionTimeoutMillis: 15000` in `src/db/index.ts`).
- **ORM & Migrations**: `drizzle-orm` (`^0.45.4`) and `drizzle-kit` (`^0.31.11`), configured in `src/db/drizzle.config.ts` (`schema: './src/db/schema.ts'`, `out: './database/migrations'`).

### 2. Relational Schema (21 PostgreSQL Tables in `src/db/schema.ts`)
| Group | Table Name | Key Columns & Purpose |
| :--- | :--- | :--- |
| **Admin** | `admin_profiles` | Single admin identity (`login_id`, `email`, `uid`), `password_hash`, `must_change_password`, `token_version`, store defaults (`currency`, `tax_rate`, `date_format`, `low_stock_threshold`). |
| **Catalog** | `categories` | `name` (unique), `slug`, `description`, `image_url`, `display_order`, `is_active`. |
| **Catalog** | `products` | `sku` (unique), `category_id` (FK), `purchase_price`, `selling_price`, `compare_at_price`, `quantity`, `min_stock_level`, `is_active`, `show_on_online_store`, `is_featured`. |
| **Procurement** | `suppliers` | Vendor contact details (`name`, `contact_person`, `phone`, `email`, `address`). |
| **Procurement** | `purchases` | `purchase_number` (unique), `supplier_id`, `total_amount`, `payment_status`, `stock_applied`, `created_by`. |
| **Procurement** | `purchase_items` | Line items linking `purchases` to `products` (`quantity`, `unit_cost`, `line_total`). |
| **POS Sales** | `sales` | `invoice_number` (unique), `customer_name`, `subtotal`, `discount`, `tax_rate`, `tax_amount`, `total_amount`, `payment_method`. |
| **POS Sales** | `sale_items` | Line items linking `sales` to `products` (`quantity`, `unit_price`, `line_total`). |
| **Ledger** | `stock_movements` | Immutable inventory audit log (`movement_type`: `IN`/`OUT`/`ADJUSTMENT`, `previous_quantity`, `new_quantity`, `reference_type`, `reference_id`, `reference_code`). |
| **Customers** | `customer_profiles` | `uid`, `email` (unique), `full_name`, `phone`, `default_city`, `password_hash`, reset token metadata, `is_active`. |
| **Customers** | `customer_addresses` | Saved delivery addresses per `customer_id` with `is_default`. |
| **Customers** | `customer_cart_items` | Persistent server-synced shopping basket (`uq_customer_cart_product` on `(customer_id, product_id)`). |
| **Logistics** | `delivery_zones` | City-wise delivery rates (`city` unique, `delivery_type`: `local`/`nationwide`, `delivery_charge`, `free_delivery_threshold`, `estimated_time`, `courier_name`). |
| **Logistics** | `shipping_settings` | Storewide headline/banner, local city (`Sahiwal`) thresholds, nationwide defaults, `cod_enabled`. |
| **Marketing** | `coupons` | `code` (unique), `discount_type` (`percentage`/`fixed`), `discount_value`, `min_order_amount`, `max_discount_amount`, `expires_at`, `usage_limit`, `used_count`. |
| **E-Commerce** | `online_orders` | `order_number` (unique), customer & address snapshot, `delivery_type`, `courier_name`, `tracking_number`, `shipping_status`, `payment_method`, `payment_status`, `order_status`, `stock_reserved`, `idempotency_key` (`uq_online_orders_customer_idempotency`). |
| **E-Commerce** | `online_order_items` | Purchased SKU snapshots (`product_name`, `sku`, `quantity`, `unit_price`, `line_total`). |
| **E-Commerce** | `online_order_status_history` | Complete timeline of order status & payment status changes (`changed_by_type`, `note`). |
| **Payments** | `payment_receipts` | Uploaded Bank/Raast receipts (`order_id`, `customer_id`, `file_reference` unique, `mime_type`, `sender_bank`, `transaction_reference`, `verification_status`, `rejection_reason`, `reviewed_by`). |
| **Engagement** | `product_reviews` | Customer ratings (`1–5`) and comments linked to `products` and `customer_profiles`. |
| **Engagement** | `newsletter_subscribers` | Unique email subscriptions (`newsletter_subscribers.email`). |

### 3. Transactional & Concurrency Guarantees
- All order placements, POS sales, purchases, manual stock adjustments, and payment approvals execute inside `db.transaction(async (tx) => ...)`.
- Product IDs are **sorted deterministically** and locked with `.for('update')` (`SELECT ... FOR UPDATE`) to prevent race-condition overselling and SQL deadlocks.
- `online_orders` enforces unique `(customer_id, idempotency_key)` to guarantee idempotent retries on double-clicks or unstable mobile networks.

---

## D. Authentication, Authorization & Security Architecture

### 1. Single Authorized Administrator Security Model
- **Strict Single-Admin Policy**: Public admin signup (`POST /api/auth/signup`), adding secondary admins (`POST /api/settings/admins`), toggling admins, or deleting admins all return `403 Forbidden`.
- **Two Supported Sign-In Paths**:
  1. **Admin Login ID + Password (`POST /api/auth/login`)**: Verified against `admin_profiles.login_id` and salted `scryptSync` + `timingSafeEqual` `password_hash` (`server/utils/password.ts`).
  2. **Authorized Google Account (`GET /api/auth/me`)**: Firebase ID token verified via `adminAuth.verifyIdToken()`, matched strictly against the single authorized admin email (`isAuthorizedSingleAdminEmail`).
- **Bootstrap & Rotation**: `provisionInitialAdminFromEnv()` supports one-time setup via environment variables (`ADMIN_LOGIN_ID`, `ADMIN_INITIAL_PASSWORD`) with `mustChangePassword = true` enforced on API middleware until rotated in Settings. Changing credentials in Settings increments `tokenVersion`, immediately invalidating all older admin sessions.

### 2. Persistent Customer Authentication
- Customers sign in via Email/Password (`/api/store/auth/login`) or Google Sign-In (`/api/store/auth/google`).
- **Client Persistence**: Firebase Auth initializes `browserLocalPersistence` (`src/lib/firebase.ts`), while custom/email sessions store an `HttpOnly` signed `sp_customer_session` cookie (30-day TTL) and synchronized bearer token (`sp_customer_token`)—**passwords are never stored in browser storage**.
- On page reload or browser restart, `CustomerAuthContext` automatically restores the session via Firebase listener or `GET /api/store/auth/session` and re-syncs the customer's cart from PostgreSQL.

### 3. Session Tokens, RBAC Segregation & Transport Security
- **HMAC-SHA256 Signed Session Cookies (`server/utils/session.ts`)**:
  - Admin tokens use prefix `sp1.` (`sp_session`, 7-day TTL, checked against `adminProfiles.tokenVersion`).
  - Customer tokens use prefix `spc1.` (`sp_customer_session`, 30-day TTL).
  - Admin middleware (`requireAuth`) explicitly rejects `spc1.` tokens (`403 Forbidden`), and customer middleware (`requireCustomerAuth`) explicitly rejects `sp1.` tokens (`403 Forbidden`), preventing cross-role token confusion.
  - Cookies automatically adapt flags for HTTPS iframe previews (`HttpOnly; Secure; SameSite=None; Partitioned`) vs local HTTP (`HttpOnly; SameSite=Lax`).
- **CSRF Protection (`server/middleware/csrf.ts`)**: State-changing mutations (`POST`, `PUT`, `PATCH`, `DELETE`) authenticated via cookies must present a matching `Origin` or `Referer` header.
- **Rate Limiting**: In-memory bounded sliding-window buckets protect auth, coupon validation, newsletter signup, receipt upload, order checkout, and AI assistant routes.
- **Receipt Upload Hardening (`server/services/paymentReceiptService.ts`)**: Enforces 5 MB max file size, whitelist extension check, **magic-byte signature inspection** (`PNG`, `JPEG`, `WebP`, `PDF`), UUID disk filenames in `storage/receipts/` (`0o600` mode, outside static webroot), and authorized streaming via `Content-Disposition: inline` + `X-Content-Type-Options: nosniff`.

---

## E. AI Shopping Assistant Architecture (`server/services/assistantService.ts`)

- **Dual-Provider SDK & API**:
  - **Primary Provider — xAI Grok API**: Official REST `/v1/responses` endpoint (`https://api.x.ai/v1/responses`) with Bearer `XAI_API_KEY` from **Settings > Secrets**. Before chatting, `verifyXaiModelAvailability()` queries `/v1/models` (cached 5 min) to verify `grok-4.7` availability for the configured account.
  - **Automatic Fallback Provider — Google Gemini API**: Official server-side `@google/genai` SDK (`GEMINI_API_KEY` from **Settings > Secrets**), verifying model availability (`gemini-4-hydrogen` with `ThinkingLevel.LOW`, `gemini-3.1-flash-lite` with `ThinkingLevel.MINIMAL`).
- **Automatic Switching, Cooldowns & Conversation Reliability**:
  - Attempts Grok (`grok-4.7`) first with configurable timeout (`AI_PROVIDER_TIMEOUT_MS`, default `9000ms`) and zero wasted retries; on missing key, model unavailability, timeout, rate limit, HTTP error, malformed JSON, or empty response, sets a provider cooldown and seamlessly falls back to Gemini (`gemini-4-hydrogen` -> `gemini-3.1-flash-lite`).
  - Records non-sensitive telemetry (`provider`, `model`, `latencyMs`, `fallbackUsed`) safely with automatic key/token redaction.
  - Client UI (`AiShoppingAssistant.tsx`) enforces synchronous duplicate-submission prevention, a `28s` `AbortController` timeout, failed-turn history isolation, and in-place **Retry Request** without duplicating user bubbles.
- **5 Grounded PostgreSQL Function Tools** (never hallucinated):
  1. `searchStoreProducts`: Live search across active online SKUs with English, Urdu (`اردو`), and Roman Urdu synonym expansion.
  2. `compareStoreProducts`: Side-by-side comparison of 2–4 real SKUs by price and stock.
  3. `findAlternativeProducts`: Suggests in-stock siblings when an item is unavailable without auto-replacing.
  4. `buildBudgetGroceryPlan`: Round-robin category planner strictly capping recommendations within the requested PKR budget (`isEstimate: true`).
  5. `getMyOrderSupport`: Authenticated customer-only lookup (`req.customer?.id` from server auth context—never client-supplied) returning personal orders, courier tracking, and store policies.
- **Explicit Cart Confirmation**: Suggested plans are editable in the chat UI and require clicking **Confirm & Add Selected to Cart** (`POST /api/store/assistant/cart-confirm`), which re-queries live PostgreSQL prices and stock before updating the cart.

---

## F. Storefront, Payment & Order Lifecycle Workflows

1. **Product Discovery & Cart**:
   - Storefront queries `isActive = true AND showOnOnlineStore = true` products.
   - Clicking **Add to Cart** updates the cart state, shows button/toast confirmation, and increments the live Cart badge **without auto-opening** the shopping cart drawer; the drawer opens only when the customer clicks Cart.
2. **Restricted Supported Payment Methods**:
   - Only **Cash on Delivery (`COD`)** and **Bank / Raast Transfer (`Bank Transfer`)** are enabled across backend and frontend (`server/services/paymentGatewayService.ts`). Unsupported payment methods are rejected (`400 Bad Request`).
3. **Cash on Delivery Workflow**:
   - Customer fills delivery details -> selects `COD` -> clicks **Confirm & Place COD Order** -> server locks stock (`FOR UPDATE`), deducts stock, logs `stock_movements`, sets `paymentStatus = 'unpaid'` and `orderStatus = 'Pending'`, and issues an `ORD-...` tracking code.
4. **Bank / Raast Transfer 3-Step Receipt Workflow**:
   - **Step 1 (Delivery & Payment)**: Selecting `Bank Transfer` reveals Meezan Bank Ltd / Raast account details with copy buttons.
   - **Step 2 (Mandatory Receipt Upload)**: Customer transfers the total externally and uploads a `PNG`, `JPG`, `WebP`, or `PDF` receipt via `POST /api/customer/payment-receipts/upload` (`Continue` remains disabled until upload succeeds).
   - **Step 3 (Review & Confirm)**: Customer reviews delivery summary + uploaded receipt and confirms order placement (`paymentStatus = 'PENDING_VERIFICATION'`).
5. **Admin Verification & Fulfillment (`OnlineOrdersPage.tsx`)**:
   - Admin inspects the uploaded receipt securely via `/api/admin/payment-receipts/:id/file` and either **Approves** (`paymentStatus = 'paid'`, advances `Pending` -> `Confirmed`) or **Rejects** with a reason (`paymentStatus = 'rejected'`), allowing the customer to re-upload a corrected receipt from **My Orders** (`/api/customer/orders/:id/receipt`).
   - Delivery progression tracks `Pending -> Confirmed -> Processing -> Shipped -> Out for Delivery -> Delivered` with courier & tracking numbers and immutable `online_order_status_history` logs.
   - **Cancellation & Returns**: Customer cancellation of `Pending` orders immediately restores reserved stock and logs an `IN` stock movement; `Confirmed` orders file a cancellation request for admin approval; `Returned` transitions restore stock only after admin approval and physical receipt confirmation.

---

## G. Environment Variables, Secrets & Build/Deployment

### 1. Environment Variables (Names from `.env.example` — Never Commit Values)
- **AI Providers**: `XAI_API_KEY` (primary Grok API), `XAI_BASE_URL`, `XAI_MODEL`, `AI_PROVIDER_TIMEOUT_MS`, `GEMINI_API_KEY` (fallback Gemini API — managed via **Settings > Secrets**), `APP_URL`
- **Cloud SQL PostgreSQL**: `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`
- **Admin Bootstrap & Sessions**: `ADMIN_LOGIN_ID`, `ADMIN_INITIAL_PASSWORD`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SESSION_SECRET`
- **Optional Integrations**: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `JAZZCASH_MERCHANT_ID`, `JAZZCASH_PASSWORD`, `JAZZCASH_INTEGRITY_SALT`, `EASYPAISA_STORE_ID`, `EASYPAISA_HASH_KEY`

### 2. Commands & Build Pipeline (`package.json`, `vite.config.ts`)
- `npm run dev` — Starts full-stack Express + Vite middleware server (`tsx server.ts`) on port `3000`.
- `npm run build` — Compiles production client bundle into `dist/` with manual vendor chunks (`vendor-react`, `vendor-firebase`, `vendor-recharts`, `vendor-d3`, `vendor-icons`) and copies `src/assets/` into `dist/src/assets/` via `copy-unbundled-src-assets`.
- `npm start` — Launches production server (`NODE_ENV=production node server.ts`).
- `npm run lint` — Runs TypeScript static verification (`tsc --noEmit`).
- `npm run db:backup` — Executes `tsx database/backup.ts`.

---

## H. Repository File & Folder Map

```text
stockpilot/
├── server.ts                         # Express entry point, security headers, Vite dev/prod static serving, JSON /api error handlers
├── vite.config.ts                    # Vite 8 + Tailwind v4 + React + manual vendor chunks + dist asset copy hook
├── package.json                      # Dependencies & npm scripts
├── .env.example                      # Documented environment variable names (no secrets)
├── metadata.json                     # Applet metadata & SERVER_SIDE_GEMINI_API capability declaration
├── docs/
│   └── TECH_STACK_AND_SYSTEM_WORKING.md
├── database/
│   ├── backup.ts                     # Database backup script
│   ├── migrations/                   # Drizzle-kit migration outputs
│   └── seed/                         # Initial retail & storefront seeders (seedData.ts, storefrontSeed.ts)
├── storage/receipts/                 # Secure private disk storage for uploaded customer bank receipts (0600)
├── server/
│   ├── middleware/                   # auth.ts (Single Admin), customerAuth.ts, csrf.ts
│   ├── routes/                       # api.ts (Admin/POS/ERP), storeRoutes.ts (Storefront/Customer/AI/Receipts)
│   ├── services/                     # 19 domain services (assistant, auth, products, sales, purchases, orders, receipts, etc.)
│   ├── utils/                        # session.ts, password.ts, errors.ts, codes.ts
│   └── validators/                   # schemas.ts (Zod request schemas)
└── src/
    ├── App.tsx                       # Storefront default entry & Admin Portal view switcher
    ├── index.css                     # Tailwind CSS v4 import & subtle 3D elevation tokens
    ├── db/                           # index.ts (PostgreSQL Pool), drizzle.config.ts, schema.ts (21 tables)
    ├── lib/                          # firebase.ts (Client + Local Persistence), firebase-admin.ts
    ├── contexts/                     # AuthContext.tsx, CustomerAuthContext.tsx, CartContext.tsx, ToastContext.tsx
    ├── layouts/                      # DashboardLayout.tsx (Admin shell)
    ├── pages/                        # 17 Admin Portal pages (Dashboard, Products, POS Sales, Online Orders, Settings, etc.)
    ├── features/invoices/            # Printable / jsPDF invoice modal
    ├── components/ui/                # Logo, Modal, Pagination, StatusBadge, ConfirmDialog, LoadingSkeleton, ToastContainer
    └── storefront/
        ├── StorefrontShell.tsx       # Lazy-loaded Storefront router shell
        ├── components/               # StorefrontLayout.tsx (Navbar/Drawer/Footer), ProductCard.tsx, AiShoppingAssistant.tsx
        └── pages/                    # StoreHome, StoreShop, StoreCategories, StoreProductDetail, StoreCart, StoreCheckout, StoreAuth, StoreAccount, StoreInfo
```
