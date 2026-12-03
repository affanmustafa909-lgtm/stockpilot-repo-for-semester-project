import { type NextFunction, type Request, type Response, Router } from 'express';
import multer from 'multer';
import { ensureStorefrontSeed } from '../../database/seed/storefrontSeed.ts';
import {
  type CustomerAuthRequest,
  optionalCustomerAuth,
  requireCustomerAuth,
  resolveCustomerCookieSession,
  resolveCustomerFromToken,
} from '../middleware/customerAuth.ts';
import {
  buildBudgetGroceryPlan,
  confirmAssistantCartItems,
  runAssistantChat,
} from '../services/assistantService.ts';
import { validateCouponCode } from '../services/couponService.ts';
import {
  createCustomerAddress,
  deleteCustomerAddress,
  getCustomerCart,
  listCustomerAddresses,
  loginCustomer,
  registerCustomer,
  requestCustomerPasswordReset,
  resetCustomerPassword,
  syncCustomerCart,
  updateCustomerAddress,
  updateCustomerProfile,
} from '../services/customerAuthService.ts';
import { getShippingSettings, listDeliveryZones } from '../services/deliveryService.ts';
import {
  cancelCustomerOrder,
  getCustomerOrderDetail,
  listCustomerOrders,
  placeOnlineOrder,
  processPaymentGatewayWebhook,
} from '../services/onlineOrderService.ts';
import {
  BANK_TRANSFER_DETAILS,
  getPaymentGatewayOptions,
} from '../services/paymentGatewayService.ts';
import {
  getAuthorizedReceiptFile,
  MAX_RECEIPT_SIZE_BYTES,
  uploadCorrectedOrderReceipt,
  uploadPreCheckoutReceipt,
} from '../services/paymentReceiptService.ts';
import {
  addProductReview,
  getStorefrontHome,
  getStorefrontProductDetail,
  listStorefrontCategories,
  listStorefrontProducts,
  subscribeNewsletter,
} from '../services/storefrontService.ts';
import { getErrorMessage, getErrorStatus } from '../utils/errors.ts';
import {
  checkActionRateLimit,
  checkAuthRateLimit,
  clearCustomerSessionCookie,
  isStockPilotSessionToken,
  setCustomerSessionCookie,
  signCustomerSessionToken,
} from '../utils/session.ts';
import {
  assistantBudgetPlanSchema,
  assistantCartConfirmSchema,
  assistantChatSchema,
  cancelOrderRequestSchema,
  cartSyncSchema,
  checkoutOrderSchema,
  couponValidateSchema,
  customerAddressSchema,
  customerForgotPasswordSchema,
  customerLoginSchema,
  customerProfileUpdateSchema,
  customerResetPasswordSchema,
  customerSignupSchema,
  newsletterSchema,
  productReviewSchema,
  uuidSchema,
} from '../validators/schemas.ts';

export const storeRouter = Router();

const receiptMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RECEIPT_SIZE_BYTES,
    files: 1,
  },
});

function uploadReceiptMiddleware(req: Request, res: Response, next: NextFunction) {
  receiptMulter.single('receipt')(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Receipt file size must be 5 MB or smaller.' });
      }
      return res.status(400).json({ error: err.message || 'Invalid receipt file upload.' });
    }
    return res.status(400).json({ error: 'Could not process uploaded receipt file.' });
  });
}

// --- Public Storefront Endpoints ---
storeRouter.get('/store/home', async (_req, res) => {
  try {
    const data = await getStorefrontHome();
    return res.json(data);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.get('/store/categories', async (_req, res) => {
  try {
    const cats = await listStorefrontCategories();
    return res.json(cats);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.get('/store/products', async (req, res) => {
  try {
    const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
    const sort: 'newest' | 'price_asc' | 'price_desc' | 'popular' =
      rawSort === 'price_asc' || rawSort === 'price_desc' || rawSort === 'popular'
        ? rawSort
        : 'newest';

    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : undefined;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;

    const result = await listStorefrontProducts({
      search: typeof req.query.search === 'string' ? req.query.search : '',
      categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : 'all',
      minPrice: minPrice !== undefined && Number.isFinite(minPrice) ? minPrice : undefined,
      maxPrice: maxPrice !== undefined && Number.isFinite(maxPrice) ? maxPrice : undefined,
      featured: req.query.featured === 'true',
      offers: req.query.offers === 'true',
      inStockOnly: req.query.inStockOnly === 'true',
      sort,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 12,
    });
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.get('/store/products/:id', async (req, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }
  try {
    const detail = await getStorefrontProductDetail(idCheck.data);
    return res.json(detail);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/store/products/:id/reviews', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  if (!checkActionRateLimit(req, 'review', 15, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many review submissions. Please wait a few minutes.' });
  }
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }
  const parsed = productReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review data.' });
  }
  try {
    const created = await addProductReview(
      idCheck.data,
      req.customer!.id,
      req.customer!.fullName,
      parsed.data.rating,
      parsed.data.comment
    );
    return res.status(201).json(created);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.get('/store/delivery-info', async (_req, res) => {
  try {
    const [settings, zones] = await Promise.all([getShippingSettings(), listDeliveryZones(true)]);
    return res.json({ settings, zones });
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.get('/store/payment-methods', async (_req, res) => {
  try {
    const settings = await getShippingSettings();
    return res.json({
      methods: getPaymentGatewayOptions(settings.codEnabled),
      bankDetails: BANK_TRANSFER_DETAILS,
    });
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/store/webhooks/payment/:provider', async (req, res) => {
  try {
    const sig =
      typeof req.headers['x-gateway-signature'] === 'string'
        ? req.headers['x-gateway-signature']
        : undefined;
    const result = await processPaymentGatewayWebhook(
      req.params.provider,
      (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>,
      sig
    );
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/store/coupons/validate', async (req, res) => {
  if (!checkActionRateLimit(req, 'coupon', 40, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many coupon checks. Please wait a few minutes.' });
  }
  const parsed = couponValidateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid coupon check.' });
  }
  try {
    const result = await validateCouponCode(parsed.data.code, parsed.data.subtotal);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/store/newsletter', async (req, res) => {
  if (!checkActionRateLimit(req, 'newsletter', 15, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many subscription attempts. Please wait a few minutes.' });
  }
  const parsed = newsletterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email.' });
  }
  try {
    const result = await subscribeNewsletter(parsed.data.email);
    return res.status(201).json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// --- AI Shopping Assistant Endpoints ---
storeRouter.post('/store/assistant/chat', optionalCustomerAuth, async (req: CustomerAuthRequest, res) => {
  if (!checkActionRateLimit(req, 'assistant_chat', 30, 15 * 60 * 1000)) {
    return res.status(429).json({
      error: 'Too many assistant messages in a short time. Please wait a few minutes and try again.',
    });
  }
  const parsed = assistantChatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid assistant message.' });
  }
  try {
    const result = await runAssistantChat({
      message: parsed.data.message,
      history: parsed.data.history,
      authenticatedCustomerId: req.customer?.id || null,
    });
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/store/assistant/budget-plan', async (req, res) => {
  if (!checkActionRateLimit(req, 'assistant_budget', 40, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many budget calculations. Please wait a moment.' });
  }
  const parsed = assistantBudgetPlanSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid budget parameters.' });
  }
  try {
    const plan = await buildBudgetGroceryPlan(parsed.data);
    return res.json(plan);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/store/assistant/cart-confirm', optionalCustomerAuth, async (req: CustomerAuthRequest, res) => {
  if (!checkActionRateLimit(req, 'assistant_cart', 40, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many cart confirmation requests. Please wait a moment.' });
  }
  const parsed = assistantCartConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Confirmation required.' });
  }
  try {
    const verified = await confirmAssistantCartItems(parsed.data.items);
    return res.json(verified);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// --- Customer Authentication Endpoints ---
storeRouter.post('/store/auth/register', async (req, res) => {
  try {
    if (!checkAuthRateLimit(req)) {
      return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
    }
    const parsed = customerSignupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    }
    await ensureStorefrontSeed();
    const result = await registerCustomer({
      fullName: parsed.data.fullName,
      email: parsed.data.email,
      phone: parsed.data.phone,
      defaultCity: parsed.data.defaultCity,
      password: parsed.data.password,
    });
    setCustomerSessionCookie(req, res, result.token);
    return res.status(201).json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/store/auth/login', async (req, res) => {
  try {
    if (!checkAuthRateLimit(req)) {
      return res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes.' });
    }
    const parsed = customerLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login credentials.' });
    }
    await ensureStorefrontSeed();
    const result = await loginCustomer(parsed.data.email, parsed.data.password);
    setCustomerSessionCookie(req, res, result.token);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/store/auth/google', async (req, res) => {
  try {
    if (!checkAuthRateLimit(req)) {
      return res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes.' });
    }
    const idToken =
      typeof req.body?.idToken === 'string'
        ? req.body.idToken.trim()
        : req.headers.authorization?.startsWith('Bearer ')
          ? req.headers.authorization.slice('Bearer '.length).trim()
          : '';

    if (!idToken || isStockPilotSessionToken(idToken)) {
      return res.status(401).json({ error: 'Missing or invalid Google sign-in token.' });
    }
    await ensureStorefrontSeed();
    const profile = await resolveCustomerFromToken(idToken);
    if (!profile) {
      return res.status(401).json({ error: 'Could not verify Google account for customer login.' });
    }
    const sessionToken = signCustomerSessionToken(profile.id, profile.email);
    setCustomerSessionCookie(req, res, sessionToken);
    return res.json({ token: sessionToken, profile });
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/store/auth/forgot-password', async (req, res) => {
  if (!checkAuthRateLimit(req)) {
    return res.status(429).json({ error: 'Too many reset requests. Please try again shortly.' });
  }
  const parsed = customerForgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email.' });
  }
  try {
    const result = await requestCustomerPasswordReset(parsed.data.email);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/store/auth/reset-password', async (req, res) => {
  if (!checkAuthRateLimit(req)) {
    return res.status(429).json({ error: 'Too many reset attempts. Please try again shortly.' });
  }
  const parsed = customerResetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset details.' });
  }
  try {
    const result = await resetCustomerPassword({
      email: parsed.data.email,
      resetCode: parsed.data.resetCode,
      newPassword: parsed.data.newPassword,
    });
    setCustomerSessionCookie(req, res, result.token);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.get('/store/auth/session', async (req, res) => {
  try {
    const session = await resolveCustomerCookieSession(req);
    if (!session) {
      return res.json({ authenticated: false, token: null, profile: null });
    }
    setCustomerSessionCookie(req, res, session.token);
    return res.json({
      authenticated: true,
      token: session.token,
      profile: session.profile,
    });
  } catch {
    return res.json({ authenticated: false, token: null, profile: null });
  }
});

storeRouter.post('/store/auth/logout', (req, res) => {
  clearCustomerSessionCookie(req, res);
  return res.json({ ok: true });
});

// --- Protected Customer Account, Cart, Addresses & Orders ---
storeRouter.get('/customer/profile', requireCustomerAuth, (req: CustomerAuthRequest, res) => {
  return res.json({ profile: req.customer });
});

storeRouter.put('/customer/profile', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  const parsed = customerProfileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data.' });
  }
  try {
    const updated = await updateCustomerProfile(req.customer!.id, parsed.data);
    return res.json({ profile: updated });
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.get('/customer/addresses', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  try {
    const rows = await listCustomerAddresses(req.customer!.id);
    return res.json(rows);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/customer/addresses', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  const parsed = customerAddressSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid address data.' });
  }
  try {
    const created = await createCustomerAddress(req.customer!.id, parsed.data);
    return res.status(201).json(created);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.put('/customer/addresses/:id', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid address ID.' });
  }
  const parsed = customerAddressSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid address data.' });
  }
  try {
    const updated = await updateCustomerAddress(req.customer!.id, idCheck.data, parsed.data);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.delete('/customer/addresses/:id', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid address ID.' });
  }
  try {
    const result = await deleteCustomerAddress(req.customer!.id, idCheck.data);
    return res.json(result);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.get('/customer/cart', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  try {
    const items = await getCustomerCart(req.customer!.id);
    return res.json({ items });
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.put('/customer/cart', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  const parsed = cartSyncSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid cart items.' });
  }
  try {
    const items = await syncCustomerCart(req.customer!.id, parsed.data.items);
    return res.json({ items });
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.delete('/customer/cart', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  try {
    await syncCustomerCart(req.customer!.id, []);
    return res.json({ items: [] });
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/customer/orders', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  if (!checkActionRateLimit(req, 'checkout', 20, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many order submissions. Please wait a few minutes.' });
  }
  const parsed = checkoutOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid checkout details.' });
  }
  try {
    const order = await placeOnlineOrder(req.customer!.id, parsed.data);
    return res.status(201).json(order);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.get('/customer/orders', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  try {
    const orders = await listCustomerOrders(req.customer!.id);
    return res.json(orders);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.get('/customer/orders/:id', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }
  try {
    const detail = await getCustomerOrderDetail(req.customer!.id, idCheck.data);
    return res.json(detail);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

storeRouter.post('/customer/orders/:id/cancel', requireCustomerAuth, async (req: CustomerAuthRequest, res) => {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }
  const parsed = cancelOrderRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Cancellation reason required.' });
  }
  try {
    const updated = await cancelCustomerOrder(req.customer!.id, idCheck.data, parsed.data.reason);
    return res.json(updated);
  } catch (error) {
    return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
  }
});

// --- Customer Bank Transfer Receipt Upload & Authorized Retrieval ---
storeRouter.post(
  '/customer/payment-receipts/upload',
  requireCustomerAuth,
  uploadReceiptMiddleware,
  async (req: CustomerAuthRequest, res) => {
    if (!checkActionRateLimit(req, 'receipt_upload', 25, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many receipt upload attempts. Please wait a moment.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a payment receipt image or PDF to upload.' });
    }
    try {
      const senderBank = typeof req.body?.senderBank === 'string' ? req.body.senderBank : '';
      const transactionReference =
        typeof req.body?.transactionReference === 'string' ? req.body.transactionReference : '';
      const receipt = await uploadPreCheckoutReceipt(req.customer!.id, req.file, {
        senderBank,
        transactionReference,
      });
      return res.status(201).json({ receipt });
    } catch (error) {
      return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
    }
  }
);

storeRouter.post(
  '/customer/orders/:id/receipt',
  requireCustomerAuth,
  uploadReceiptMiddleware,
  async (req: CustomerAuthRequest, res) => {
    if (!checkActionRateLimit(req, 'receipt_reupload', 20, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many receipt upload attempts. Please wait a moment.' });
    }
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({ error: 'Invalid order ID.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a corrected payment receipt file to upload.' });
    }
    try {
      const senderBank = typeof req.body?.senderBank === 'string' ? req.body.senderBank : '';
      const transactionReference =
        typeof req.body?.transactionReference === 'string' ? req.body.transactionReference : '';
      const receipt = await uploadCorrectedOrderReceipt(req.customer!.id, idCheck.data, req.file, {
        senderBank,
        transactionReference,
      });
      return res.status(201).json({ receipt });
    } catch (error) {
      return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
    }
  }
);

storeRouter.get(
  '/customer/payment-receipts/:id/file',
  requireCustomerAuth,
  async (req: CustomerAuthRequest, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(400).json({ error: 'Invalid receipt ID.' });
    }
    try {
      const file = await getAuthorizedReceiptFile({
        receiptId: idCheck.data,
        customerId: req.customer!.id,
        isAdmin: false,
      });
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${file.originalFilename}"`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(file.buffer);
    } catch (error) {
      return res.status(getErrorStatus(error)).json({ error: getErrorMessage(error) });
    }
  }
);

