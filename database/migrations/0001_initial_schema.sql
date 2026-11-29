-- StockPilot Initial PostgreSQL Schema Reference
-- Managed at runtime by Drizzle Kit (src/db/schema.ts & src/db/drizzle.config.ts)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "admin_profiles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "uid" text UNIQUE,
  "email" text NOT NULL UNIQUE,
  "full_name" text NOT NULL,
  "role" text DEFAULT 'admin' NOT NULL,
  "business_name" text DEFAULT 'StockPilot General Store' NOT NULL,
  "business_address" text DEFAULT 'Main Circular Road, Farid Town' NOT NULL,
  "city" text DEFAULT 'Sahiwal' NOT NULL,
  "country" text DEFAULT 'Pakistan' NOT NULL,
  "business_phone" text DEFAULT '+92 300 1234567' NOT NULL,
  "currency" text DEFAULT 'PKR' NOT NULL,
  "tax_rate" numeric(5, 2) DEFAULT '0.00' NOT NULL,
  "date_format" text DEFAULT 'DD-MM-YYYY' NOT NULL,
  "low_stock_threshold" integer DEFAULT 10 NOT NULL,
  "profile_picture" text,
  "password_hash" text,
  "password_updated_at" timestamptz,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "categories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL UNIQUE,
  "description" text DEFAULT '' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "products" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "sku" text NOT NULL UNIQUE,
  "category_id" uuid NOT NULL REFERENCES "categories"("id") ON DELETE RESTRICT,
  "description" text DEFAULT '' NOT NULL,
  "image_url" text,
  "purchase_price" numeric(12, 2) NOT NULL,
  "selling_price" numeric(12, 2) NOT NULL,
  "quantity" integer DEFAULT 0 NOT NULL,
  "min_stock_level" integer DEFAULT 5 NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "suppliers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "contact_person" text NOT NULL,
  "phone" text NOT NULL,
  "email" text NOT NULL,
  "address" text DEFAULT '' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "purchases" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "purchase_number" text NOT NULL UNIQUE,
  "supplier_id" uuid NOT NULL REFERENCES "suppliers"("id") ON DELETE RESTRICT,
  "purchase_date" timestamptz DEFAULT now() NOT NULL,
  "total_amount" numeric(12, 2) NOT NULL,
  "payment_status" text DEFAULT 'paid' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "stock_applied" boolean DEFAULT true NOT NULL,
  "created_by" uuid REFERENCES "admin_profiles"("id") ON DELETE SET NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "purchase_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "purchase_id" uuid NOT NULL REFERENCES "purchases"("id") ON DELETE CASCADE,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE RESTRICT,
  "quantity" integer NOT NULL,
  "unit_cost" numeric(12, 2) NOT NULL,
  "line_total" numeric(12, 2) NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "sales" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "invoice_number" text NOT NULL UNIQUE,
  "customer_name" text DEFAULT 'Walk-in Customer' NOT NULL,
  "customer_email" text DEFAULT '' NOT NULL,
  "sale_date" timestamptz DEFAULT now() NOT NULL,
  "subtotal" numeric(12, 2) NOT NULL,
  "discount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "tax_rate" numeric(5, 2) DEFAULT '0.00' NOT NULL,
  "tax_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "total_amount" numeric(12, 2) NOT NULL,
  "payment_method" text NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "created_by" uuid REFERENCES "admin_profiles"("id") ON DELETE SET NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "sale_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "sale_id" uuid NOT NULL REFERENCES "sales"("id") ON DELETE CASCADE,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE RESTRICT,
  "quantity" integer NOT NULL,
  "unit_price" numeric(12, 2) NOT NULL,
  "line_total" numeric(12, 2) NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "stock_movements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE RESTRICT,
  "movement_type" text NOT NULL,
  "quantity" integer NOT NULL,
  "previous_quantity" integer NOT NULL,
  "new_quantity" integer NOT NULL,
  "reason" text NOT NULL,
  "reference_type" text DEFAULT 'MANUAL' NOT NULL,
  "reference_id" uuid,
  "reference_code" text,
  "created_by" uuid REFERENCES "admin_profiles"("id") ON DELETE SET NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
