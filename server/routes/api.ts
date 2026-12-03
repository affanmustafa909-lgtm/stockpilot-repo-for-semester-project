import { Router } from 'express';
import {
  requireAuth,
  resolveCookieSession,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  adminCredentialsUpdateSchema,
  adminPaymentVerifySchema,
  adminSetupSchema,
  categoryInputSchema,
  couponSchema,
  deliveryZoneSchema,
  loginSchema,
  onlineOrderStatusUpdateSchema,
  passwordUpdateSchema,
  productInputSchema,
  purchaseInputSchema,
  purchaseStatusUpdateSchema,
  saleInputSchema,
  saleUpdateSchema,
  settingsUpdateSchema,
  shippingSettingsSchema,
  stockAdjustmentSchema,
  supplierInputSchema,
  uuidSchema,
} from '../validators/schemas.ts';
import {
  getAuthorizedReceiptFile,
  reviewOrderPaymentReceipt,
} from '../services/paymentReceiptService.ts';
import { getErrorMessage, getErrorStatus } from '../utils/errors.ts';
import {
  checkAuthRateLimit,
  clearSessionCookie,
  setSessionCookie,
} from '../utils/session.ts';
import {
  claimSingleAdminCredentials,
  getAdminSetupStatus,
  loginWithEmailPassword,
} from '../services/authService.ts';
import { getDashboardSummary } from '../services/dashboardService.ts';
import {
  type CategorySortField,
  createCategory,
  deleteCategory,
  getCategoryDetail,
  listCategories,
  updateCategory,
} from '../services/categoryService.ts';
import {
  createProduct,
  deleteProduct,
  generateUniqueSku,
  getProductDetail,
  listAllProductsLite,
  listProducts,
  type ProductSortField,
  updateProduct,
} from '../services/productService.ts';
import {
  createSupplier,
  deleteSupplier,
  getSupplierDetail,
  listSuppliers,
  type SupplierSortField,
  updateSupplier,
} from '../services/supplierService.ts';
import {
  createPurchase,
  deletePurchase,
  getPurchaseDetail,
  listPurchases,
  type PurchaseSortField,
  updatePurchaseStatus,
} from '../services/purchaseService.ts';
import {
  createSale,
  deleteSale,
  getSaleDetail,
  listSales,
  type SaleSortField,
  updateSaleMetadata,
} from '../services/saleService.ts';
import {
  getInventoryOverview,
  listStockMovements,
  type MovementSortField,
  recordStockAdjustment,
} from '../services/inventoryService.ts';
import { getReportsData, type ReportPeriod } from '../services/reportsService.ts';
import {
  getSettingsData,
  updateAdminCredentials,
  updateAdminPassword,
  updateSettingsProfile,
} from '../services/settingsService.ts';
import { ensureInitialSeed } from '../../database/seed/seedData.ts';
import { ensureStorefrontSeed } from '../../database/seed/storefrontSeed.ts';
import {
  getAdminCustomerDetail,
  getAdminStorefrontOverview,
  listAdminCustomers,
  toggleCustomerActive,
} from '../services/customerAdminService.ts';
import {
  getAdminOnlineOrderDetail,
  listAdminOnlineOrders,
  updateAdminOnlineOrderStatus,
} from '../services/onlineOrderService.ts';
import {
  createDeliveryZone,
  deleteDeliveryZone,
  getShippingSettings,
  listDeliveryZones,
  updateDeliveryZone,
  updateShippingSettings,
} from '../services/deliveryService.ts';
import {
  createCoupon,
  deleteCoupon,
  listCoupons,
  toggleCouponStatus,
  updateCoupon,
} from '../services/couponService.ts';

export const apiRouter = Router();

// Public authentication endpoints (Email/Password Sign In, Sign Up, Session Restore, Logout)
apiRouter.post('/auth/login', async (req, res) => {
  try {
    if (!checkAuthRateLimit(req)) {
      return res
        .status(429)
        .json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
    }
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    }
    const result = await loginWithEmailPassword(parsed.data.loginId, parsed.data.password);
    setSessionCookie(req, res, result.token);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/auth/admin-setup-status', async (_req, res) => {
  try {
    const status = await getAdminSetupStatus();
    return res.json(status);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/auth/setup-admin', async (req, res) => {
  try {
    if (!checkAuthRateLimit(req)) {
      return res
        .status(429)
        .json({ error: 'Too many setup attempts. Please wait a few minutes and try again.' });
    }
    const parsed = adminSetupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Invalid administrator details.' });
    }
    const result = await claimSingleAdminCredentials(parsed.data);
    setSessionCookie(req, res, result.token);
    return res.status(201).json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/auth/signup', (_req, res) => {
  return res.status(403).json({
    error:
      'Administrator registration is disabled. Access is restricted to the single authorized administrator.',
  });
});

apiRouter.get('/auth/session', async (req, res) => {
  try {
    const session = await resolveCookieSession(req);
    if (!session) {
      return res.json({ authenticated: false, token: null, profile: null });
    }
    await ensureInitialSeed(session.profile.id);
    await ensureStorefrontSeed();
    setSessionCookie(req, res, session.token);
    return res.json({
      authenticated: true,
      token: session.token,
      profile: session.profile,
    });
  } catch (error) {
    console.error('/auth/session error:', error);
    return res.json({ authenticated: false, token: null, profile: null });
  }
});

apiRouter.post('/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

// All business endpoints require verified Firebase Auth or signed StockPilot session token
apiRouter.use(requireAuth);

// Block access to Admin Dashboard/business APIs until temporary password is changed
apiRouter.use((req: AuthRequest, res, next) => {
  if (req.adminProfile?.mustChangePassword) {
    const allowedPaths = new Set([
      '/auth/me',
      '/auth/logout',
      '/settings',
      '/settings/admin-credentials',
      '/settings/password',
    ]);
    if (!allowedPaths.has(req.path)) {
      return res.status(403).json({
        error: 'Temporary password change required before accessing the Admin Dashboard.',
        code: 'MUST_CHANGE_PASSWORD',
      });
    }
  }
  return next();
});

// Auth session & initial seed bootstrap
apiRouter.get('/auth/me', async (req: AuthRequest, res) => {
  try {
    await ensureInitialSeed(req.adminProfile!.id);
    await ensureStorefrontSeed();
    return res.json({
      profile: req.adminProfile,
    });
  } catch (error) {
    console.error('/auth/me error:', error);
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// Dashboard
apiRouter.get('/dashboard', async (_req: AuthRequest, res) => {
  try {
    const data = await getDashboardSummary();
    return res.json(data);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// Categories
apiRouter.get('/categories', async (req: AuthRequest, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const rawSortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'name';
    const sortBy: CategorySortField =
      rawSortBy === 'productCount' || rawSortBy === 'totalStockUnits' || rawSortBy === 'createdAt'
        ? rawSortBy
        : 'name';
    const sortOrder = req.query.sortOrder === 'desc' ? 'desc' : 'asc';
    const rows = await listCategories(search, sortBy, sortOrder);
    return res.json(rows);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/categories/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid category ID.' });
  }
  try {
    const detail = await getCategoryDetail(idCheck.data);
    return res.json(detail);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/categories', async (req: AuthRequest, res) => {
  const parsed = categoryInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category data.' });
  }
  try {
    const created = await createCategory(parsed.data);
    return res.status(201).json(created);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.put('/categories/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid category ID.' });
  }
  const parsed = categoryInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category data.' });
  }
  try {
    const updated = await updateCategory(idCheck.data, parsed.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.delete('/categories/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid category ID.' });
  }
  try {
    const result = await deleteCategory(idCheck.data);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// Products
apiRouter.get('/products/catalog', async (_req: AuthRequest, res) => {
  try {
    const items = await listAllProductsLite();
    return res.json(items);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/products/generate-sku', async (req: AuthRequest, res) => {
  try {
    const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
    const result = await generateUniqueSku(categoryId);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/products', async (req: AuthRequest, res) => {
  try {
    const stockStatusRaw = typeof req.query.stockStatus === 'string' ? req.query.stockStatus : 'all';
    const stockStatus =
      stockStatusRaw === 'in_stock' ||
      stockStatusRaw === 'low_stock' ||
      stockStatusRaw === 'out_of_stock'
        ? stockStatusRaw
        : 'all';

    const rawSortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'createdAt';
    const sortBy: ProductSortField =
      rawSortBy === 'name' ||
      rawSortBy === 'sku' ||
      rawSortBy === 'categoryName' ||
      rawSortBy === 'purchasePrice' ||
      rawSortBy === 'sellingPrice' ||
      rawSortBy === 'quantity'
        ? rawSortBy
        : 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';

    const rawVisibility = typeof req.query.visibility === 'string' ? req.query.visibility : 'all';
    const visibility =
      rawVisibility === 'online' ||
      rawVisibility === 'hidden' ||
      rawVisibility === 'inactive' ||
      rawVisibility === 'featured'
        ? rawVisibility
        : 'all';

    const result = await listProducts({
      search: typeof req.query.search === 'string' ? req.query.search : '',
      categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : 'all',
      stockStatus,
      visibility,
      sortBy,
      sortOrder,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 15,
    });
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/products/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }
  try {
    const detail = await getProductDetail(idCheck.data);
    return res.json(detail);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/products', async (req: AuthRequest, res) => {
  const parsed = productInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product data.' });
  }
  try {
    const created = await createProduct(parsed.data, req.adminProfile!.id);
    return res.status(201).json(created);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.put('/products/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }
  const parsed = productInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product data.' });
  }
  try {
    const updated = await updateProduct(idCheck.data, parsed.data, req.adminProfile!.id);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.delete('/products/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }
  try {
    const result = await deleteProduct(idCheck.data);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// Suppliers
apiRouter.get('/suppliers', async (req: AuthRequest, res) => {
  try {
    const rawSortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'name';
    const sortBy: SupplierSortField =
      rawSortBy === 'contactPerson' ||
      rawSortBy === 'purchaseCount' ||
      rawSortBy === 'totalSpend' ||
      rawSortBy === 'createdAt'
        ? rawSortBy
        : 'name';
    const sortOrder = req.query.sortOrder === 'desc' ? 'desc' : 'asc';

    const result = await listSuppliers({
      search: typeof req.query.search === 'string' ? req.query.search : '',
      sortBy,
      sortOrder,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 15,
    });
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/suppliers/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid supplier ID.' });
  }
  try {
    const detail = await getSupplierDetail(idCheck.data);
    return res.json(detail);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/suppliers', async (req: AuthRequest, res) => {
  const parsed = supplierInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid supplier data.' });
  }
  try {
    const created = await createSupplier(parsed.data);
    return res.status(201).json(created);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.put('/suppliers/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid supplier ID.' });
  }
  const parsed = supplierInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid supplier data.' });
  }
  try {
    const updated = await updateSupplier(idCheck.data, parsed.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.delete('/suppliers/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid supplier ID.' });
  }
  try {
    const result = await deleteSupplier(idCheck.data);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// Purchases
apiRouter.get('/purchases', async (req: AuthRequest, res) => {
  try {
    const rawSortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'purchaseDate';
    const sortBy: PurchaseSortField =
      rawSortBy === 'purchaseNumber' ||
      rawSortBy === 'supplierName' ||
      rawSortBy === 'totalAmount' ||
      rawSortBy === 'paymentStatus' ||
      rawSortBy === 'createdAt'
        ? rawSortBy
        : 'purchaseDate';
    const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';

    const result = await listPurchases({
      search: typeof req.query.search === 'string' ? req.query.search : '',
      supplierId: typeof req.query.supplierId === 'string' ? req.query.supplierId : 'all',
      paymentStatus: typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : 'all',
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      sortBy,
      sortOrder,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 15,
    });
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/purchases/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid purchase ID.' });
  }
  try {
    const detail = await getPurchaseDetail(idCheck.data);
    return res.json(detail);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/purchases', async (req: AuthRequest, res) => {
  const parsed = purchaseInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid purchase payload.' });
  }
  try {
    const created = await createPurchase(parsed.data, req.adminProfile!.id);
    return res.status(201).json(created);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.patch('/purchases/:id/status', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid purchase ID.' });
  }
  const parsed = purchaseStatusUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid status update.' });
  }
  try {
    const updated = await updatePurchaseStatus(idCheck.data, parsed.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.delete('/purchases/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid purchase ID.' });
  }
  try {
    const result = await deletePurchase(idCheck.data, req.adminProfile!.id);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// Sales & Invoices
apiRouter.get('/sales', async (req: AuthRequest, res) => {
  try {
    const rawSortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'saleDate';
    const sortBy: SaleSortField =
      rawSortBy === 'invoiceNumber' ||
      rawSortBy === 'customerName' ||
      rawSortBy === 'totalAmount' ||
      rawSortBy === 'paymentMethod' ||
      rawSortBy === 'createdAt'
        ? rawSortBy
        : 'saleDate';
    const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';

    const result = await listSales({
      search: typeof req.query.search === 'string' ? req.query.search : '',
      paymentMethod: typeof req.query.paymentMethod === 'string' ? req.query.paymentMethod : 'all',
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      sortBy,
      sortOrder,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 15,
    });
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/sales/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid sale ID.' });
  }
  try {
    const detail = await getSaleDetail(idCheck.data);
    return res.json(detail);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/sales', async (req: AuthRequest, res) => {
  const parsed = saleInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sale payload.' });
  }
  try {
    const created = await createSale(parsed.data, req.adminProfile!.id);
    return res.status(201).json(created);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.put('/sales/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid sale ID.' });
  }
  const parsed = saleUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sale update.' });
  }
  try {
    const updated = await updateSaleMetadata(idCheck.data, parsed.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.delete('/sales/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid sale ID.' });
  }
  try {
    const result = await deleteSale(idCheck.data, req.adminProfile!.id);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// Inventory & Stock Movements
apiRouter.get('/inventory/overview', async (_req: AuthRequest, res) => {
  try {
    const overview = await getInventoryOverview();
    return res.json(overview);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/inventory/movements', async (req: AuthRequest, res) => {
  try {
    const rawSortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'createdAt';
    const sortBy: MovementSortField =
      rawSortBy === 'productName' || rawSortBy === 'movementType' || rawSortBy === 'quantity'
        ? rawSortBy
        : 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';

    const result = await listStockMovements({
      productId: typeof req.query.productId === 'string' ? req.query.productId : 'all',
      movementType: typeof req.query.movementType === 'string' ? req.query.movementType : 'all',
      search: typeof req.query.search === 'string' ? req.query.search : '',
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      sortBy,
      sortOrder,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/inventory/adjust', async (req: AuthRequest, res) => {
  const parsed = stockAdjustmentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid stock adjustment.' });
  }
  try {
    const movement = await recordStockAdjustment(parsed.data, req.adminProfile!.id);
    return res.status(201).json(movement);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// Reports & Analytics
apiRouter.get('/reports', async (req: AuthRequest, res) => {
  try {
    const rawPeriod = typeof req.query.period === 'string' ? req.query.period : 'monthly';
    const period: ReportPeriod =
      rawPeriod === 'daily' || rawPeriod === 'weekly' || rawPeriod === 'yearly'
        ? rawPeriod
        : 'monthly';

    const report = await getReportsData({
      period,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
    });
    return res.json(report);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// Settings & Admin Access Management
apiRouter.get('/settings', async (req: AuthRequest, res) => {
  try {
    const data = await getSettingsData(req.adminProfile!.id);
    return res.json(data);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.put('/settings/profile', async (req: AuthRequest, res) => {
  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings payload.' });
  }
  try {
    const updated = await updateSettingsProfile(req.adminProfile!.id, parsed.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.put('/settings/admin-credentials', async (req: AuthRequest, res) => {
  const parsed = adminCredentialsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: parsed.error.issues[0]?.message || 'Invalid administrator credential details.' });
  }
  try {
    const result = await updateAdminCredentials(
      req.adminProfile!.id,
      parsed.data,
      { recentAuthAtSeconds: req.authIssuedAt || req.user?.auth_time }
    );
    setSessionCookie(req, res, result.token);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.put('/settings/password', async (req: AuthRequest, res) => {
  const parsed = passwordUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password details.' });
  }
  try {
    const result = await updateAdminPassword(req.adminProfile!.id, {
      currentPassword: parsed.data.currentPassword || '',
      newPassword: parsed.data.newPassword,
    });
    setSessionCookie(req, res, result.token);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/settings/admins', (_req: AuthRequest, res) => {
  return res.status(403).json({
    error: 'Single-administrator policy is active. Additional administrator accounts cannot be created.',
  });
});

apiRouter.patch('/settings/admins/:id/toggle', (_req: AuthRequest, res) => {
  return res.status(403).json({
    error: 'Single-administrator policy is active. Administrator access status cannot be modified.',
  });
});

apiRouter.delete('/settings/admins/:id', (_req: AuthRequest, res) => {
  return res.status(403).json({
    error: 'Single-administrator policy is active. The authorized administrator account cannot be removed.',
  });
});

// --- Admin Online Storefront, Orders, Customers, Delivery, Shipping & Coupons ---
apiRouter.get('/admin/store-overview', async (_req: AuthRequest, res) => {
  try {
    const overview = await getAdminStorefrontOverview();
    return res.json(overview);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/admin/online-orders', async (req: AuthRequest, res) => {
  try {
    const result = await listAdminOnlineOrders({
      search: typeof req.query.search === 'string' ? req.query.search : '',
      status: typeof req.query.status === 'string' ? req.query.status : 'all',
      paymentStatus: typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : 'all',
      deliveryType: typeof req.query.deliveryType === 'string' ? req.query.deliveryType : 'all',
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 15,
    });
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/admin/online-orders/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }
  try {
    const detail = await getAdminOnlineOrderDetail(idCheck.data);
    return res.json(detail);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.patch('/admin/online-orders/:id/status', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }
  const parsed = onlineOrderStatusUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order update.' });
  }
  try {
    const updated = await updateAdminOnlineOrderStatus(
      idCheck.data,
      parsed.data,
      req.adminProfile!.id
    );
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/admin/online-orders/:id/payment-verify', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }
  const parsed = adminPaymentVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid payment verification payload.',
    });
  }
  try {
    const result = await reviewOrderPaymentReceipt(
      idCheck.data,
      parsed.data,
      req.adminProfile!.id
    );
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/admin/payment-receipts/:id/file', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid receipt ID.' });
  }
  try {
    const file = await getAuthorizedReceiptFile({
      receiptId: idCheck.data,
      isAdmin: true,
    });
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${file.originalFilename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(file.buffer);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/admin/customers', async (req: AuthRequest, res) => {
  try {
    const result = await listAdminCustomers({
      search: typeof req.query.search === 'string' ? req.query.search : '',
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 15,
    });
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/admin/customers/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid customer ID.' });
  }
  try {
    const detail = await getAdminCustomerDetail(idCheck.data);
    return res.json(detail);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.patch('/admin/customers/:id/toggle', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid customer ID.' });
  }
  try {
    const updated = await toggleCustomerActive(idCheck.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/admin/delivery-zones', async (_req: AuthRequest, res) => {
  try {
    const zones = await listDeliveryZones(false);
    return res.json(zones);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/admin/delivery-zones', async (req: AuthRequest, res) => {
  const parsed = deliveryZoneSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid zone data.' });
  }
  try {
    const created = await createDeliveryZone(parsed.data);
    return res.status(201).json(created);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.put('/admin/delivery-zones/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid delivery zone ID.' });
  }
  const parsed = deliveryZoneSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid zone data.' });
  }
  try {
    const updated = await updateDeliveryZone(idCheck.data, parsed.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.delete('/admin/delivery-zones/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid delivery zone ID.' });
  }
  try {
    const result = await deleteDeliveryZone(idCheck.data);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/admin/shipping-settings', async (_req: AuthRequest, res) => {
  try {
    const settings = await getShippingSettings();
    return res.json(settings);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.put('/admin/shipping-settings', async (req: AuthRequest, res) => {
  const parsed = shippingSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid shipping settings.' });
  }
  try {
    const updated = await updateShippingSettings(parsed.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.get('/admin/coupons', async (_req: AuthRequest, res) => {
  try {
    const list = await listCoupons();
    return res.json(list);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.post('/admin/coupons', async (req: AuthRequest, res) => {
  const parsed = couponSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid coupon data.' });
  }
  try {
    const created = await createCoupon(parsed.data);
    return res.status(201).json(created);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.put('/admin/coupons/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid coupon ID.' });
  }
  const parsed = couponSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid coupon data.' });
  }
  try {
    const updated = await updateCoupon(idCheck.data, parsed.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.patch('/admin/coupons/:id/toggle', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid coupon ID.' });
  }
  try {
    const updated = await toggleCouponStatus(idCheck.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

apiRouter.delete('/admin/coupons/:id', async (req: AuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid coupon ID.' });
  }
  try {
    const result = await deleteCoupon(idCheck.data);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

