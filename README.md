# StockPilot – Inventory & Sales Management System

StockPilot is a full-stack inventory, procurement, point-of-sale, and business analytics platform built for small businesses, retail shops, and general stores. It replaces manual ledgers with a centralized, transaction-safe digital system backed by PostgreSQL and Firebase Authentication.

---

## Key Features

- **Administrator Authentication**: Firebase Google Sign-In verified server-side via `firebase-admin` and cross-checked against an authorized PostgreSQL `admin_profiles` allowlist. Public self-registration is disabled.
- **Executive Dashboard**: Real-time KPIs (Total Products, Categories, Suppliers, Today's Sales, Monthly Revenue, Total Purchases, Low Stock, Out of Stock), 6-month revenue vs. procurement trends, category inventory valuation, top-selling products, and live low-stock alerts.
- **Product & Category Management**: Complete CRUD with unique SKU generation, cost/selling price tracking, minimum stock thresholds, category filtering, stock status filtering, pagination, and safe deletion rules.
- **Supplier & Purchase Management**: Manage vendor contacts and purchase history. Recording a purchase executes a PostgreSQL database transaction that creates the purchase order and automatically increments product inventory and stock movement logs (with safeguards against duplicate stock additions).
- **Sales & POS Checkout**: Multi-item sale builder with automatic subtotals, discounts, payment method selection (`Cash`, `Card`, `Bank Transfer`), strict stock availability validation, and atomic inventory deduction inside a PostgreSQL transaction.
- **Printable & PDF Invoices**: Branded StockPilot invoices with itemized tables, discounts, totals, browser printing (`window.print()`), and vector PDF export (`jspdf`).
- **Inventory Control & Audit Ledger**: Full history of incoming (`IN`), outgoing (`OUT`), and manual (`ADJUSTMENT`) stock movements with previous/new quantities, reference codes, and negative-stock prevention.
- **Reports & Analytics**: Daily, weekly, monthly, and yearly reports with Recharts visualizations, category valuation breakdowns, best-selling products, and printable report layouts.

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide React, jsPDF
- **Backend**: Node.js, Express.js, Zod validation
- **Database**: PostgreSQL (Google Cloud SQL) with Drizzle ORM & `pg` connection pooling
- **Authentication**: Firebase Authentication (`firebase` + `firebase-admin`)
- **Deployment Target**: Google Cloud Run

---

## Project Structure

```text
├── database/
│   ├── migrations/0001_initial_schema.sql
│   └── seed/seedData.ts
├── server/
│   ├── middleware/auth.ts
│   ├── routes/api.ts
│   ├── services/
│   ├── utils/
│   └── validators/schemas.ts
├── src/
│   ├── components/ui/
│   ├── contexts/
│   ├── db/
│   │   ├── drizzle.config.ts
│   │   ├── index.ts
│   │   └── schema.ts
│   ├── features/invoices/
│   ├── layouts/
│   ├── lib/
│   ├── pages/
│   ├── services/
│   ├── types/
│   └── utils/
├── server.ts
└── package.json
```

---

## Database Schema (PostgreSQL)

1. `admin_profiles` — Authorized administrators & business/invoice configuration
2. `categories` — Product categories
3. `products` — Catalog SKUs, pricing, current quantities, and minimum stock levels
4. `suppliers` — Vendor contact directory
5. `purchases` — Supplier purchase headers (`purchase_number`, `payment_status`, `stock_applied`)
6. `purchase_items` — Purchase line items
7. `sales` — Customer sale invoices (`invoice_number`, `subtotal`, `discount`, `total_amount`, `payment_method`)
8. `sale_items` — Sale line items
9. `stock_movements` — Immutable audit trail of all stock additions, deductions, and manual adjustments

---

## Environment Variables

Configure the following environment variables (see `.env.example`):

| Variable | Description |
| :--- | :--- |
| `SQL_HOST` | PostgreSQL host or Cloud SQL Auth Proxy Unix socket path |
| `SQL_DB_NAME` | PostgreSQL database name |
| `SQL_USER` | Application read/write database user |
| `SQL_PASSWORD` | Application database password |
| `SQL_ADMIN_USER` | Admin database user for Drizzle Kit schema migrations |
| `SQL_ADMIN_PASSWORD` | Admin database password |
| `ADMIN_EMAILS` | Optional comma-separated list of pre-authorized admin emails |
| `PORT` | Server port (defaults to `3000`) |

Firebase configuration is stored in `firebase-applet-config.json`.

---

## Installation & Local Development

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Push the PostgreSQL schema**:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
3. **Start the development server** (Express API + Vite middleware on port 3000):
   ```bash
   npm run dev
   ```
4. **Type-check and build for production**:
   ```bash
   npm run lint
   npm run build
   ```

---

## Testing Checklist

1. **Authentication**: Sign in with an authorized Google account; verify unauthorized Google accounts receive a `403 Forbidden` access denial.
2. **Categories & Products**: Create a category, add a product with an auto-generated SKU, filter by category and stock status, and verify safe deletion blocks deleting categories with active products.
3. **Purchases**: Record a multi-product purchase order and confirm product stock increases and an `IN` movement is logged. Update payment status and confirm stock is not added twice.
4. **Sales & Invoices**: Attempt to sell more units than available (blocked with validation error), complete a valid sale, verify stock deducts atomically, and print/download the PDF invoice.
5. **Inventory & Reports**: Record a manual stock adjustment, inspect the audit ledger, and switch between Daily, Weekly, Monthly, and Yearly report periods.

---

## Deployment (Google Cloud Run)

1. Ensure your Cloud SQL PostgreSQL instance is provisioned and connected via Cloud Run's Cloud SQL connection / Unix socket (`SQL_HOST`).
2. Set `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, and `NODE_ENV=production` in Cloud Run service environment/secrets.
3. Build the frontend bundle and start the production Node.js server:
   ```bash
   npm run build
   npm start
   ```
