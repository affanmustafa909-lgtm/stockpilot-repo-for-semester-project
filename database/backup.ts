import * as dotenv from 'dotenv';
import fs from 'node:fs/promises';
import path from 'node:path';
import { db, pool } from '../src/db/index.ts';
import {
  adminProfiles,
  categories,
  coupons,
  customerAddresses,
  customerCartItems,
  customerProfiles,
  deliveryZones,
  newsletterSubscribers,
  onlineOrderItems,
  onlineOrders,
  onlineOrderStatusHistory,
  productReviews,
  products,
  purchaseItems,
  purchases,
  saleItems,
  sales,
  shippingSettings,
  stockMovements,
  suppliers,
} from '../src/db/schema.ts';

dotenv.config();

async function runBackup() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.resolve(process.cwd(), 'database', 'backups');
  await fs.mkdir(backupDir, { recursive: true });
  const targetFile = path.join(backupDir, `stockpilot-backup-${timestamp}.json`);

  const [
    categoriesRows,
    productsRows,
    suppliersRows,
    purchasesRows,
    purchaseItemsRows,
    salesRows,
    saleItemsRows,
    stockMovementsRows,
    deliveryZonesRows,
    shippingSettingsRows,
    couponsRows,
    onlineOrdersRows,
    onlineOrderItemsRows,
    onlineOrderHistoryRows,
    reviewsRows,
    newsletterRows,
    adminMetaRows,
    customerMetaRows,
    addressRows,
    cartRows,
  ] = await Promise.all([
    db.select().from(categories),
    db.select().from(products),
    db.select().from(suppliers),
    db.select().from(purchases),
    db.select().from(purchaseItems),
    db.select().from(sales),
    db.select().from(saleItems),
    db.select().from(stockMovements),
    db.select().from(deliveryZones),
    db.select().from(shippingSettings),
    db.select().from(coupons),
    db.select().from(onlineOrders),
    db.select().from(onlineOrderItems),
    db.select().from(onlineOrderStatusHistory),
    db.select().from(productReviews),
    db.select().from(newsletterSubscribers),
    // Exclude password hashes and reset tokens from snapshot exports
    db
      .select({
        id: adminProfiles.id,
        email: adminProfiles.email,
        fullName: adminProfiles.fullName,
        role: adminProfiles.role,
        businessName: adminProfiles.businessName,
        businessAddress: adminProfiles.businessAddress,
        city: adminProfiles.city,
        country: adminProfiles.country,
        businessPhone: adminProfiles.businessPhone,
        currency: adminProfiles.currency,
        taxRate: adminProfiles.taxRate,
        dateFormat: adminProfiles.dateFormat,
        lowStockThreshold: adminProfiles.lowStockThreshold,
        isActive: adminProfiles.isActive,
        createdAt: adminProfiles.createdAt,
      })
      .from(adminProfiles),
    db
      .select({
        id: customerProfiles.id,
        email: customerProfiles.email,
        fullName: customerProfiles.fullName,
        phone: customerProfiles.phone,
        defaultCity: customerProfiles.defaultCity,
        isActive: customerProfiles.isActive,
        createdAt: customerProfiles.createdAt,
      })
      .from(customerProfiles),
    db.select().from(customerAddresses),
    db.select().from(customerCartItems),
  ]);

  const snapshot = {
    exportedAt: new Date().toISOString(),
    database: process.env.SQL_DB_NAME || 'cloudsql-postgresql',
    tables: {
      admin_profiles: adminMetaRows,
      categories: categoriesRows,
      products: productsRows,
      suppliers: suppliersRows,
      purchases: purchasesRows,
      purchase_items: purchaseItemsRows,
      sales: salesRows,
      sale_items: saleItemsRows,
      stock_movements: stockMovementsRows,
      customer_profiles: customerMetaRows,
      customer_addresses: addressRows,
      customer_cart_items: cartRows,
      delivery_zones: deliveryZonesRows,
      shipping_settings: shippingSettingsRows,
      coupons: couponsRows,
      online_orders: onlineOrdersRows,
      online_order_items: onlineOrderItemsRows,
      online_order_status_history: onlineOrderHistoryRows,
      product_reviews: reviewsRows,
      newsletter_subscribers: newsletterRows,
    },
  };

  await fs.writeFile(targetFile, JSON.stringify(snapshot, null, 2), 'utf8');
  console.log(`Backup exported cleanly to ${targetFile}`);
  await pool.end();
}

runBackup().catch(async (err) => {
  console.error('Database backup failed:', err);
  await pool.end();
  process.exit(1);
});
