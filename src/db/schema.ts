import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// 1. admin_profiles
export const adminProfiles = pgTable(
  'admin_profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uid: text('uid').unique(),
    loginId: text('login_id').notNull().default('stockpilot-admin'),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    role: text('role').notNull().default('admin'),
    businessName: text('business_name').notNull().default('StockPilot General Store'),
    businessAddress: text('business_address')
      .notNull()
      .default('Main Circular Road, Farid Town'),
    city: text('city').notNull().default('Sahiwal'),
    country: text('country').notNull().default('Pakistan'),
    businessPhone: text('business_phone').notNull().default('+92 300 1234567'),
    currency: text('currency').notNull().default('PKR'),
    taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).notNull().default('0.00'),
    dateFormat: text('date_format').notNull().default('DD-MM-YYYY'),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(10),
    profilePicture: text('profile_picture'),
    passwordHash: text('password_hash'),
    passwordUpdatedAt: timestamp('password_updated_at', { withTimezone: true }),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    tokenVersion: integer('token_version').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_admin_profiles_email').on(table.email),
    index('idx_admin_profiles_login_id').on(table.loginId),
  ]
);

// 2. categories
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull().unique(),
    slug: text('slug'),
    description: text('description').default('').notNull(),
    imageUrl: text('image_url'),
    displayOrder: integer('display_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_categories_name').on(table.name),
    index('idx_categories_active_order').on(table.isActive, table.displayOrder),
  ]
);

// 3. products
export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    sku: text('sku').notNull().unique(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    description: text('description').default('').notNull(),
    imageUrl: text('image_url'),
    purchasePrice: numeric('purchase_price', { precision: 12, scale: 2 }).notNull(),
    sellingPrice: numeric('selling_price', { precision: 12, scale: 2 }).notNull(),
    compareAtPrice: numeric('compare_at_price', { precision: 12, scale: 2 }),
    quantity: integer('quantity').notNull().default(0),
    minStockLevel: integer('min_stock_level').notNull().default(5),
    isActive: boolean('is_active').notNull().default(true),
    showOnOnlineStore: boolean('show_on_online_store').notNull().default(true),
    isFeatured: boolean('is_featured').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_products_sku').on(table.sku),
    index('idx_products_category_id').on(table.categoryId),
    index('idx_products_name').on(table.name),
    index('idx_products_store_visibility').on(table.isActive, table.showOnOnlineStore),
    index('idx_products_featured').on(table.isFeatured),
  ]
);

// 4. suppliers
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    contactPerson: text('contact_person').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull(),
    address: text('address').default('').notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_suppliers_name').on(table.name)]
);

// 5. purchases
export const purchases = pgTable(
  'purchases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    purchaseNumber: text('purchase_number').notNull().unique(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    purchaseDate: timestamp('purchase_date', { withTimezone: true }).defaultNow().notNull(),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
    paymentStatus: text('payment_status').notNull().default('paid'), // 'paid' | 'pending' | 'partial'
    notes: text('notes').default('').notNull(),
    stockApplied: boolean('stock_applied').notNull().default(true),
    createdBy: uuid('created_by').references(() => adminProfiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_purchases_supplier_id').on(table.supplierId),
    index('idx_purchases_date').on(table.purchaseDate),
    index('idx_purchases_number').on(table.purchaseNumber),
  ]
);

// 6. purchase_items
export const purchaseItems = pgTable(
  'purchase_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    purchaseId: uuid('purchase_id')
      .notNull()
      .references(() => purchases.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    unitCost: numeric('unit_cost', { precision: 12, scale: 2 }).notNull(),
    lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_purchase_items_purchase_id').on(table.purchaseId),
    index('idx_purchase_items_product_id').on(table.productId),
  ]
);

// 7. sales
export const sales = pgTable(
  'sales',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    customerName: text('customer_name').notNull().default('Walk-in Customer'),
    customerEmail: text('customer_email').default('').notNull(),
    saleDate: timestamp('sale_date', { withTimezone: true }).defaultNow().notNull(),
    subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
    discount: numeric('discount', { precision: 12, scale: 2 }).notNull().default('0.00'),
    taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).notNull().default('0.00'),
    taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').notNull(), // 'Cash' | 'Card' | 'Bank Transfer'
    notes: text('notes').default('').notNull(),
    createdBy: uuid('created_by').references(() => adminProfiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_sales_invoice_number').on(table.invoiceNumber),
    index('idx_sales_date').on(table.saleDate),
  ]
);

// 8. sale_items
export const saleItems = pgTable(
  'sale_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
    lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_sale_items_sale_id').on(table.saleId),
    index('idx_sale_items_product_id').on(table.productId),
  ]
);

// 9. stock_movements
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    movementType: text('movement_type').notNull(), // 'IN' | 'OUT' | 'ADJUSTMENT'
    quantity: integer('quantity').notNull(),
    previousQuantity: integer('previous_quantity').notNull(),
    newQuantity: integer('new_quantity').notNull(),
    reason: text('reason').notNull(),
    referenceType: text('reference_type').notNull().default('MANUAL'), // 'PURCHASE' | 'SALE' | 'ONLINE_ORDER' | 'MANUAL'
    referenceId: uuid('reference_id'),
    referenceCode: text('reference_code'),
    createdBy: uuid('created_by').references(() => adminProfiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_stock_movements_product_id').on(table.productId),
    index('idx_stock_movements_created_at').on(table.createdAt),
    index('idx_stock_movements_type').on(table.movementType),
    index('idx_stock_movements_ref').on(table.referenceType, table.referenceId),
  ]
);

// 10. customer_profiles
export const customerProfiles = pgTable(
  'customer_profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uid: text('uid').unique(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull().default(''),
    defaultCity: text('default_city').notNull().default('Sahiwal'),
    passwordHash: text('password_hash'),
    passwordUpdatedAt: timestamp('password_updated_at', { withTimezone: true }),
    resetTokenHash: text('reset_token_hash'),
    resetTokenExpiresAt: timestamp('reset_token_expires_at', { withTimezone: true }),
    resetAttempts: integer('reset_attempts').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_customer_profiles_email').on(table.email)]
);

// 11. customer_addresses
export const customerAddresses = pgTable(
  'customer_addresses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customerProfiles.id, { onDelete: 'cascade' }),
    label: text('label').notNull().default('Home'),
    recipientName: text('recipient_name').notNull(),
    phone: text('phone').notNull(),
    city: text('city').notNull(),
    addressLine: text('address_line').notNull(),
    postalCode: text('postal_code').notNull().default(''),
    deliveryInstructions: text('delivery_instructions').notNull().default(''),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_customer_addresses_customer_id').on(table.customerId)]
);

// 12. customer_cart_items
export const customerCartItems = pgTable(
  'customer_cart_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customerProfiles.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_customer_cart_product').on(table.customerId, table.productId),
    index('idx_customer_cart_customer_id').on(table.customerId),
  ]
);

// 13. delivery_zones
export const deliveryZones = pgTable(
  'delivery_zones',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    city: text('city').notNull().unique(),
    deliveryType: text('delivery_type').notNull().default('nationwide'), // 'local' | 'nationwide'
    deliveryCharge: numeric('delivery_charge', { precision: 12, scale: 2 }).notNull(),
    freeDeliveryThreshold: numeric('free_delivery_threshold', { precision: 12, scale: 2 }),
    estimatedTime: text('estimated_time').notNull().default('2 - 4 Working Days'),
    courierName: text('courier_name').notNull().default('StockPilot Express'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_delivery_zones_city').on(table.city)]
);

// 14. shipping_settings
export const shippingSettings = pgTable('shipping_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  localCity: text('local_city').notNull().default('Sahiwal'),
  localAreas: text('local_areas')
    .notNull()
    .default('Farid Town, Shadman Town, Civil Lines, Model Town, High Street, Scheme No. 2'),
  localDeliveryCharge: numeric('local_delivery_charge', { precision: 12, scale: 2 })
    .notNull()
    .default('100.00'),
  localMinOrderAmount: numeric('local_min_order_amount', { precision: 12, scale: 2 })
    .notNull()
    .default('500.00'),
  localFreeDeliveryThreshold: numeric('local_free_delivery_threshold', {
    precision: 12,
    scale: 2,
  })
    .notNull()
    .default('3000.00'),
  localEstimatedTime: text('local_estimated_time')
    .notNull()
    .default('2 - 4 Hours (Same Day)'),
  nationwideDefaultCharge: numeric('nationwide_default_charge', { precision: 12, scale: 2 })
    .notNull()
    .default('250.00'),
  nationwideFreeThreshold: numeric('nationwide_free_threshold', { precision: 12, scale: 2 })
    .notNull()
    .default('8000.00'),
  nationwideEstimatedTime: text('nationwide_estimated_time')
    .notNull()
    .default('2 - 4 Working Days'),
  codEnabled: boolean('cod_enabled').notNull().default(true),
  storefrontHeadline: text('storefront_headline')
    .notNull()
    .default('Fresh Pakistani Groceries & Everyday Essentials Delivered Fast'),
  storefrontBannerText: text('storefront_banner_text')
    .notNull()
    .default('Same-day local delivery in Sahiwal · Nationwide Cash on Delivery across Pakistan'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 15. coupons
export const coupons = pgTable(
  'coupons',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    description: text('description').notNull().default(''),
    discountType: text('discount_type').notNull().default('percentage'), // 'percentage' | 'fixed'
    discountValue: numeric('discount_value', { precision: 12, scale: 2 }).notNull(),
    minOrderAmount: numeric('min_order_amount', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    maxDiscountAmount: numeric('max_discount_amount', { precision: 12, scale: 2 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    usageLimit: integer('usage_limit'),
    usedCount: integer('used_count').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_coupons_code').on(table.code),
    index('idx_coupons_active_expires').on(table.isActive, table.expiresAt),
  ]
);

// 16. online_orders
export const onlineOrders = pgTable(
  'online_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderNumber: text('order_number').notNull().unique(),
    customerId: uuid('customer_id').references(() => customerProfiles.id, {
      onDelete: 'set null',
    }),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull(),
    customerEmail: text('customer_email').notNull(),
    city: text('city').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    postalCode: text('postal_code').notNull().default(''),
    deliveryInstructions: text('delivery_instructions').notNull().default(''),
    deliveryType: text('delivery_type').notNull().default('local'), // 'local' | 'nationwide'
    courierName: text('courier_name').notNull().default('StockPilot Rider'),
    trackingNumber: text('tracking_number').notNull().default(''),
    shippingStatus: text('shipping_status').notNull().default('Not Dispatched'),
    paymentMethod: text('payment_method').notNull().default('COD'), // 'COD' | 'JazzCash' | 'Easypaisa' | 'Bank Transfer' | 'Card'
    paymentStatus: text('payment_status').notNull().default('unpaid'), // 'unpaid' | 'PENDING_VERIFICATION' | 'paid' | 'rejected' | 'refunded'
    paymentProvider: text('payment_provider').notNull().default('cod'), // 'cod' | 'bank_transfer' | 'jazzcash' | 'easypaisa' | 'card'
    paymentProviderReference: text('payment_provider_reference').notNull().default(''),
    paymentVerifiedAt: timestamp('payment_verified_at', { withTimezone: true }),
    orderStatus: text('order_status').notNull().default('Pending'), // 'Pending' | 'Confirmed' | 'Processing' | 'Shipped' | 'Out for Delivery' | 'Delivered' | 'Cancelled' | 'Rejected' | 'Returned'
    subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
    deliveryCharge: numeric('delivery_charge', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    discountAmount: numeric('discount_amount', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    couponCode: text('coupon_code'),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
    idempotencyKey: text('idempotency_key'),
    stockReserved: boolean('stock_reserved').notNull().default(true),
    returnApproved: boolean('return_approved').notNull().default(false),
    returnApprovedAt: timestamp('return_approved_at', { withTimezone: true }),
    returnReceived: boolean('return_received').notNull().default(false),
    returnReceivedAt: timestamp('return_received_at', { withTimezone: true }),
    cancellationRequested: boolean('cancellation_requested').notNull().default(false),
    cancellationReason: text('cancellation_reason').notNull().default(''),
    internalNotes: text('internal_notes').notNull().default(''),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_online_orders_number').on(table.orderNumber),
    index('idx_online_orders_customer_id').on(table.customerId),
    index('idx_online_orders_status').on(table.orderStatus),
    index('idx_online_orders_payment_status').on(table.paymentStatus),
    index('idx_online_orders_delivery_type').on(table.deliveryType),
    index('idx_online_orders_created_at').on(table.createdAt),
    index('idx_online_orders_customer_created').on(table.customerId, table.createdAt),
    uniqueIndex('uq_online_orders_customer_idempotency').on(table.customerId, table.idempotencyKey),
  ]
);

// 16b. online_order_status_history
export const onlineOrderStatusHistory = pgTable(
  'online_order_status_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => onlineOrders.id, { onDelete: 'cascade' }),
    previousStatus: text('previous_status'),
    newStatus: text('new_status').notNull(),
    previousPaymentStatus: text('previous_payment_status'),
    newPaymentStatus: text('new_payment_status').notNull(),
    changedByType: text('changed_by_type').notNull().default('system'), // 'customer' | 'admin' | 'system' | 'gateway'
    changedById: uuid('changed_by_id'),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_order_history_order_id').on(table.orderId),
    index('idx_order_history_created_at').on(table.createdAt),
  ]
);

// 17. online_order_items
export const onlineOrderItems = pgTable(
  'online_order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => onlineOrders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productName: text('product_name').notNull(),
    sku: text('sku').notNull(),
    quantity: integer('quantity').notNull(),
    unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
    lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_online_order_items_order_id').on(table.orderId),
    index('idx_online_order_items_product_id').on(table.productId),
  ]
);

// 18. product_reviews
export const productReviews = pgTable(
  'product_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id').references(() => customerProfiles.id, {
      onDelete: 'set null',
    }),
    customerName: text('customer_name').notNull(),
    rating: integer('rating').notNull(),
    comment: text('comment').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_product_reviews_product_id').on(table.productId)]
);

// 19. newsletter_subscribers
export const newsletterSubscribers = pgTable('newsletter_subscribers', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 20. payment_receipts
export const paymentReceipts = pgTable(
  'payment_receipts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id').references(() => onlineOrders.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customerProfiles.id, { onDelete: 'cascade' }),
    paymentMethod: text('payment_method').notNull().default('Bank Transfer'),
    fileReference: text('file_reference').notNull().unique(),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull(),
    senderBank: text('sender_bank').notNull().default(''),
    transactionReference: text('transaction_reference').notNull().default(''),
    verificationStatus: text('verification_status').notNull().default('PENDING_VERIFICATION'), // 'PENDING_VERIFICATION' | 'APPROVED' | 'REJECTED'
    rejectionReason: text('rejection_reason').notNull().default(''),
    reviewedBy: uuid('reviewed_by').references(() => adminProfiles.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_payment_receipts_order_id').on(table.orderId),
    index('idx_payment_receipts_customer_id').on(table.customerId),
    index('idx_payment_receipts_status').on(table.verificationStatus),
  ]
);

// Relations
export const categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  purchaseItems: many(purchaseItems),
  saleItems: many(saleItems),
  stockMovements: many(stockMovements),
  onlineOrderItems: many(onlineOrderItems),
  reviews: many(productReviews),
}));

export const suppliersRelations = relations(suppliers, ({ many }) => ({
  purchases: many(purchases),
}));

export const purchasesRelations = relations(purchases, ({ one, many }) => ({
  supplier: one(suppliers, {
    fields: [purchases.supplierId],
    references: [suppliers.id],
  }),
  items: many(purchaseItems),
  creator: one(adminProfiles, {
    fields: [purchases.createdBy],
    references: [adminProfiles.id],
  }),
}));

export const purchaseItemsRelations = relations(purchaseItems, ({ one }) => ({
  purchase: one(purchases, {
    fields: [purchaseItems.purchaseId],
    references: [purchases.id],
  }),
  product: one(products, {
    fields: [purchaseItems.productId],
    references: [products.id],
  }),
}));

export const salesRelations = relations(sales, ({ one, many }) => ({
  items: many(saleItems),
  creator: one(adminProfiles, {
    fields: [sales.createdBy],
    references: [adminProfiles.id],
  }),
}));

export const saleItemsRelations = relations(saleItems, ({ one }) => ({
  sale: one(sales, {
    fields: [saleItems.saleId],
    references: [sales.id],
  }),
  product: one(products, {
    fields: [saleItems.productId],
    references: [products.id],
  }),
}));

export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  product: one(products, {
    fields: [stockMovements.productId],
    references: [products.id],
  }),
  creator: one(adminProfiles, {
    fields: [stockMovements.createdBy],
    references: [adminProfiles.id],
  }),
}));

export const customerProfilesRelations = relations(customerProfiles, ({ many }) => ({
  addresses: many(customerAddresses),
  cartItems: many(customerCartItems),
  onlineOrders: many(onlineOrders),
  reviews: many(productReviews),
  paymentReceipts: many(paymentReceipts),
}));

export const customerAddressesRelations = relations(customerAddresses, ({ one }) => ({
  customer: one(customerProfiles, {
    fields: [customerAddresses.customerId],
    references: [customerProfiles.id],
  }),
}));

export const customerCartItemsRelations = relations(customerCartItems, ({ one }) => ({
  customer: one(customerProfiles, {
    fields: [customerCartItems.customerId],
    references: [customerProfiles.id],
  }),
  product: one(products, {
    fields: [customerCartItems.productId],
    references: [products.id],
  }),
}));

export const onlineOrdersRelations = relations(onlineOrders, ({ one, many }) => ({
  customer: one(customerProfiles, {
    fields: [onlineOrders.customerId],
    references: [customerProfiles.id],
  }),
  items: many(onlineOrderItems),
  statusHistory: many(onlineOrderStatusHistory),
  paymentReceipts: many(paymentReceipts),
}));

export const onlineOrderStatusHistoryRelations = relations(onlineOrderStatusHistory, ({ one }) => ({
  order: one(onlineOrders, {
    fields: [onlineOrderStatusHistory.orderId],
    references: [onlineOrders.id],
  }),
}));

export const onlineOrderItemsRelations = relations(onlineOrderItems, ({ one }) => ({
  order: one(onlineOrders, {
    fields: [onlineOrderItems.orderId],
    references: [onlineOrders.id],
  }),
  product: one(products, {
    fields: [onlineOrderItems.productId],
    references: [products.id],
  }),
}));

export const productReviewsRelations = relations(productReviews, ({ one }) => ({
  product: one(products, {
    fields: [productReviews.productId],
    references: [products.id],
  }),
  customer: one(customerProfiles, {
    fields: [productReviews.customerId],
    references: [customerProfiles.id],
  }),
}));

export const paymentReceiptsRelations = relations(paymentReceipts, ({ one }) => ({
  order: one(onlineOrders, {
    fields: [paymentReceipts.orderId],
    references: [onlineOrders.id],
  }),
  customer: one(customerProfiles, {
    fields: [paymentReceipts.customerId],
    references: [customerProfiles.id],
  }),
  reviewer: one(adminProfiles, {
    fields: [paymentReceipts.reviewedBy],
    references: [adminProfiles.id],
  }),
}));

