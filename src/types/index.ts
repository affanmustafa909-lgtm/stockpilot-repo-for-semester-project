export type NavPage =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'suppliers'
  | 'purchases'
  | 'sales'
  | 'invoices'
  | 'inventory'
  | 'reports'
  | 'online-store'
  | 'online-orders'
  | 'customers'
  | 'delivery'
  | 'shipping-settings'
  | 'coupons'
  | 'settings';

export type StoreRoute =
  | { page: 'home' }
  | { page: 'shop'; categoryId?: string; search?: string; filter?: 'featured' | 'offers' | 'new' | 'all' }
  | { page: 'categories' }
  | { page: 'product'; productId: string }
  | { page: 'cart' }
  | { page: 'checkout' }
  | { page: 'auth'; mode?: 'login' | 'register' | 'forgot' }
  | { page: 'account'; tab?: 'orders' | 'profile' | 'addresses'; orderId?: string }
  | { page: 'info'; slug: 'about' | 'contact' | 'faq' | 'returns' | 'privacy' | 'terms' };

export interface AdminProfile {
  id: string;
  uid: string | null;
  loginId: string;
  email: string;
  fullName: string;
  role: string;
  businessName: string;
  businessAddress: string;
  city: string;
  country: string;
  businessPhone: string;
  currency: string;
  taxRate: string | number;
  dateFormat: string;
  lowStockThreshold: number;
  profilePicture: string | null;
  hasPasswordSet: boolean;
  passwordUpdatedAt: string | null;
  mustChangePassword: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug?: string | null;
  description: string;
  imageUrl?: string | null;
  displayOrder?: number;
  isActive?: boolean;
  productCount: number;
  totalStockUnits: number;
  inStockCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  categoryId: string;
  categoryName?: string;
  description: string;
  imageUrl?: string | null;
  purchasePrice: string | number;
  sellingPrice: string | number;
  compareAtPrice?: string | number | null;
  quantity: number;
  minStockLevel: number;
  isActive?: boolean;
  showOnOnlineStore?: boolean;
  isFeatured?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductDetail extends Product {
  categoryName: string;
  recentMovements: StockMovement[];
}

export interface StorefrontProduct {
  id: string;
  name: string;
  sku: string;
  categoryId: string;
  categoryName: string;
  description: string;
  imageUrl?: string | null;
  sellingPrice: string | number;
  compareAtPrice?: string | number | null;
  quantity: number;
  minStockLevel: number;
  isFeatured: boolean;
  ratingCount?: number;
  averageRating?: number;
  createdAt: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  customerId?: string | null;
  customerName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface StorefrontProductDetail extends StorefrontProduct {
  reviews: ProductReview[];
  ratingCount: number;
  averageRating: number;
  relatedProducts: StorefrontProduct[];
}

export interface CustomerProfile {
  id: string;
  uid: string | null;
  email: string;
  fullName: string;
  phone: string;
  defaultCity: string;
  hasPasswordSet: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAddress {
  id: string;
  customerId: string;
  label: string;
  recipientName: string;
  phone: string;
  city: string;
  addressLine: string;
  postalCode: string;
  deliveryInstructions: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryZone {
  id: string;
  city: string;
  deliveryType: 'local' | 'nationwide';
  deliveryCharge: string | number;
  freeDeliveryThreshold: string | number | null;
  estimatedTime: string;
  courierName: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShippingSettings {
  id: string;
  localCity: string;
  localAreas: string;
  localDeliveryCharge: string | number;
  localMinOrderAmount: string | number;
  localFreeDeliveryThreshold: string | number;
  localEstimatedTime: string;
  nationwideDefaultCharge: string | number;
  nationwideFreeThreshold: string | number;
  nationwideEstimatedTime: string;
  codEnabled: boolean;
  storefrontHeadline: string;
  storefrontBannerText: string;
  updatedAt: string;
}

export interface Coupon {
  id: string;
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: string | number;
  minOrderAmount: string | number;
  maxDiscountAmount: string | number | null;
  expiresAt: string | null;
  usageLimit: number | null;
  usedCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type OnlineOrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Rejected'
  | 'Returned';

export type OnlinePaymentStatus =
  | 'unpaid'
  | 'PENDING_VERIFICATION'
  | 'paid'
  | 'rejected'
  | 'refunded';

export type ReceiptVerificationStatus = 'PENDING_VERIFICATION' | 'APPROVED' | 'REJECTED';

export interface PaymentReceiptSummary {
  id: string;
  orderId: string | null;
  paymentMethod: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  senderBank: string;
  transactionReference: string;
  verificationStatus: ReceiptVerificationStatus;
  rejectionReason: string;
  reviewedAt: string | null;
  uploadedAt: string;
  fileUrl: string;
}

export interface BankTransferDetails {
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
  raastId: string;
  instructions: string;
}

export interface OnlineOrderHistoryEntry {
  id: string;
  previousStatus: string | null;
  newStatus: string;
  previousPaymentStatus: string | null;
  newPaymentStatus: string;
  changedByType: 'customer' | 'admin' | 'system' | 'gateway';
  note: string;
  createdAt: string;
}

export interface OnlineOrderSummary {
  id: string;
  orderNumber: string;
  customerId?: string | null;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  city: string;
  deliveryAddress?: string;
  deliveryType: 'local' | 'nationwide';
  courierName: string;
  trackingNumber: string;
  shippingStatus: string;
  paymentMethod: 'COD' | 'Bank Transfer' | (string & {});
  paymentStatus: OnlinePaymentStatus;
  paymentProvider?: string;
  orderStatus: OnlineOrderStatus;
  subtotal: string;
  deliveryCharge: string;
  discountAmount: string;
  couponCode: string | null;
  totalAmount: string;
  stockReserved?: boolean;
  returnApproved?: boolean;
  returnReceived?: boolean;
  cancellationRequested: boolean;
  cancellationReason?: string;
  createdAt: string;
  itemCount?: number;
  totalUnits?: number;
}

export interface OnlineOrderDetail extends OnlineOrderSummary {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  deliveryAddress: string;
  postalCode: string;
  deliveryInstructions: string;
  paymentProviderReference?: string;
  paymentVerifiedAt?: string | null;
  returnApprovedAt?: string | null;
  returnReceivedAt?: string | null;
  internalNotes?: string;
  confirmedAt?: string | null;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  history?: OnlineOrderHistoryEntry[];
  paymentReceipts?: PaymentReceiptSummary[];
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    sku: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    imageUrl?: string | null;
  }>;
  business: {
    businessName: string;
    businessAddress: string;
    city: string;
    country: string;
    businessPhone: string;
    currency: string;
    email?: string;
  };
}

export interface StorefrontHomeData {
  store: {
    businessName: string;
    businessAddress: string;
    city: string;
    country: string;
    businessPhone: string;
    currency: string;
    email?: string;
  };
  shipping: ShippingSettings;
  deliveryZones: DeliveryZone[];
  categories: Category[];
  featuredProducts: StorefrontProduct[];
  bestSellingProducts: StorefrontProduct[];
  newArrivals: StorefrontProduct[];
  specialOffers: StorefrontProduct[];
  activeCoupons: Array<{
    id: string;
    code: string;
    description: string;
    discountType: 'percentage' | 'fixed';
    discountValue: string | number;
    minOrderAmount: string | number;
  }>;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  purchaseCount?: number;
  totalSpend?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierDetail extends Supplier {
  purchases: PurchaseSummary[];
}

export interface PurchaseSummary {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName?: string;
  purchaseDate: string;
  totalAmount: string;
  paymentStatus: 'paid' | 'pending' | 'partial';
  notes: string;
  stockApplied: boolean;
  itemCount?: number;
  totalUnits?: number;
  createdAt: string;
}

export interface PurchaseDetail extends PurchaseSummary {
  supplierName: string;
  supplierContact: string;
  supplierPhone: string;
  supplierEmail: string;
  supplierAddress: string;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    sku: string;
    quantity: number;
    unitCost: string;
    lineTotal: string;
  }>;
}

export interface SaleSummary {
  id: string;
  invoiceNumber: string;
  customerName: string;
  customerEmail: string;
  saleDate: string;
  subtotal: string;
  discount: string;
  taxRate?: string;
  taxAmount?: string;
  totalAmount: string;
  paymentMethod: 'Cash' | 'Card' | 'Bank Transfer';
  notes: string;
  itemCount?: number;
  totalUnits?: number;
  createdAt: string;
}

export interface SaleDetail extends SaleSummary {
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    sku: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>;
  business: {
    businessName: string;
    businessAddress: string;
    city?: string;
    country?: string;
    businessPhone: string;
    currency: string;
    taxRate?: string;
    dateFormat?: string;
    email: string;
  };
}

export interface StockMovement {
  id: string;
  productId: string;
  productName?: string;
  sku?: string;
  movementType: 'IN' | 'OUT' | 'ADJUSTMENT';
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string;
  referenceType: 'PURCHASE' | 'SALE' | 'ONLINE_ORDER' | 'MANUAL';
  referenceId?: string | null;
  referenceCode?: string | null;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  paymentSummary?: {
    unpaidCount: number;
    unpaidAmount: number;
    pendingVerificationCount?: number;
    pendingVerificationAmount?: number;
    rejectedCount?: number;
    paidCount: number;
    paidAmount: number;
    refundedCount: number;
  };
}

export interface DashboardData {
  kpis: {
    totalProducts: number;
    totalCategories: number;
    totalSuppliers: number;
    todaySales: number;
    todaySalesCount: number;
    monthlyRevenue: number;
    monthlySalesCount: number;
    totalPurchases: number;
    totalPurchasesCount: number;
    lowStockProducts: number;
    outOfStockProducts: number;
  };
  monthlySeries: Array<{
    month: string;
    sales: number;
    purchases: number;
  }>;
  categoryInventory: Array<{
    categoryId: string;
    name: string;
    productCount: number;
    totalUnits: number;
    stockValue: number;
  }>;
  topSellingProducts: Array<{
    productId: string;
    name: string;
    sku: string;
    categoryName: string;
    unitsSold: number;
    revenue: number;
    currentStock: number;
  }>;
  recentSales: Array<{
    id: string;
    invoiceNumber: string;
    customerName: string;
    saleDate: string;
    totalAmount: string;
    paymentMethod: string;
  }>;
  recentPurchases: Array<{
    id: string;
    purchaseNumber: string;
    supplierName: string;
    purchaseDate: string;
    totalAmount: string;
    paymentStatus: string;
  }>;
  lowStockAlerts: Array<{
    id: string;
    name: string;
    sku: string;
    categoryName: string;
    quantity: number;
    minStockLevel: number;
    sellingPrice: string;
  }>;
}

export interface InventoryOverviewData {
  summary: {
    totalSkus: number;
    totalUnits: number;
    totalValuationCost: number;
    totalValuationRetail: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
  items: Product[];
  lowStockItems: Product[];
  outOfStockItems: Product[];
}

export interface ReportsData {
  period: 'daily' | 'weekly' | 'monthly' | 'yearly';
  from: string;
  to: string;
  summary: {
    totalRevenue: number;
    totalDiscounts: number;
    salesCount: number;
    averageOrderValue: number;
    totalPurchaseSpend: number;
    purchaseCount: number;
    netCashflow: number;
  };
  trendSeries: Array<{
    label: string;
    revenue: number;
    purchases: number;
    orders: number;
  }>;
  bestSelling: Array<{
    productId: string;
    name: string;
    sku: string;
    categoryName: string;
    unitsSold: number;
    revenue: number;
    currentStock: number;
  }>;
  categoryBreakdown: Array<{
    categoryId: string;
    categoryName: string;
    productCount: number;
    stockUnits: number;
    inventoryCostValue: number;
    inventoryRetailValue: number;
  }>;
  paymentBreakdown: Array<{
    method: string;
    count: number;
    total: number;
  }>;
  lowStockReport: Array<{
    id: string;
    name: string;
    sku: string;
    categoryName: string;
    quantity: number;
    minStockLevel: number;
    purchasePrice: string;
    sellingPrice: string;
  }>;
  recentSales: SaleSummary[];
  recentPurchases: Array<{
    id: string;
    purchaseNumber: string;
    supplierName: string;
    purchaseDate: string;
    totalAmount: string;
    paymentStatus: string;
  }>;
}
