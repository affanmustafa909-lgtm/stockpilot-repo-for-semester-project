import { z } from 'zod';

export const uuidSchema = z.string().uuid('Invalid record identifier.');

export const categoryInputSchema = z.object({
  name: z.string().trim().min(2, 'Category name must be at least 2 characters.').max(80),
  description: z.string().trim().max(500).optional().default(''),
});

const IMAGE_DATA_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

function isValidImageSource(val: string): boolean {
  if (!val) return true;
  if (IMAGE_DATA_REGEX.test(val)) return true;
  if (val.startsWith('/src/assets/images/')) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const productInputSchema = z.object({
  name: z.string().trim().min(2, 'Product name must be at least 2 characters.').max(150),
  sku: z
    .string()
    .trim()
    .min(2, 'SKU must be at least 2 characters.')
    .max(60)
    .regex(/^[A-Za-z0-9_-]+$/, 'SKU may only contain letters, numbers, hyphens, and underscores.')
    .transform((v) => v.toUpperCase()),
  categoryId: z.string().uuid('Please select a valid category.'),
  description: z.string().trim().max(1000).optional().default(''),
  imageUrl: z
    .union([
      z.null(),
      z.literal(''),
      z
        .string()
        .trim()
        .max(2_000_000, 'Product image must be under 1.5 MB.')
        .refine(isValidImageSource, 'Product image must be a valid asset path, URL, or PNG/JPEG/WebP image.'),
    ])
    .optional(),
  purchasePrice: z.coerce
    .number()
    .positive('Purchase price must be greater than zero.')
    .max(9999999.99),
  sellingPrice: z.coerce
    .number()
    .positive('Selling price must be greater than zero.')
    .max(9999999.99),
  compareAtPrice: z
    .union([z.null(), z.literal(''), z.coerce.number().positive('Compare-at price must be greater than zero.').max(9999999.99)])
    .optional(),
  quantity: z.coerce
    .number()
    .int('Quantity must be a whole number.')
    .min(0, 'Quantity cannot be negative.')
    .max(1000000),
  minStockLevel: z.coerce
    .number()
    .int('Minimum stock level must be a whole number.')
    .min(0, 'Minimum stock level cannot be negative.')
    .max(100000),
  isActive: z.boolean().optional().default(true),
  showOnOnlineStore: z.boolean().optional().default(true),
  isFeatured: z.boolean().optional().default(false),
});

export const supplierInputSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name must be at least 2 characters.').max(150),
  contactPerson: z.string().trim().min(2, 'Contact person is required.').max(120),
  phone: z.string().trim().min(5, 'Valid phone number is required.').max(40),
  email: z.string().trim().email('Please provide a valid email address.').max(150),
  address: z.string().trim().max(300).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

export const purchaseItemInputSchema = z.object({
  productId: z.string().uuid('Invalid product selected.'),
  quantity: z.coerce
    .number()
    .int('Purchase quantity must be a whole number.')
    .positive('Purchase quantity must be at least 1.')
    .max(100000),
  unitCost: z.coerce
    .number()
    .positive('Unit cost must be greater than zero.')
    .max(9999999.99),
});

export const purchaseInputSchema = z.object({
  supplierId: z.string().uuid('Please select a supplier.'),
  purchaseDate: z.string().optional(),
  paymentStatus: z.enum(['paid', 'pending', 'partial']).default('paid'),
  notes: z.string().trim().max(500).optional().default(''),
  items: z.array(purchaseItemInputSchema).min(1, 'Add at least one product to the purchase.'),
});

export const purchaseStatusUpdateSchema = z.object({
  paymentStatus: z.enum(['paid', 'pending', 'partial']),
  notes: z.string().trim().max(500).optional().default(''),
});

export const saleItemInputSchema = z.object({
  productId: z.string().uuid('Invalid product selected.'),
  quantity: z.coerce
    .number()
    .int('Sale quantity must be a whole number.')
    .positive('Sale quantity must be at least 1.')
    .max(100000),
  unitPrice: z.coerce
    .number()
    .positive('Unit price must be greater than zero.')
    .max(9999999.99),
});

export const saleInputSchema = z.object({
  customerName: z.string().trim().min(1).max(150).optional().default('Walk-in Customer'),
  customerEmail: z
    .string()
    .trim()
    .email('Please provide a valid customer email.')
    .optional()
    .or(z.literal(''))
    .default(''),
  saleDate: z.string().optional(),
  discount: z.coerce.number().min(0, 'Discount cannot be negative.').max(9999999.99).default(0),
  taxRate: z.coerce.number().min(0, 'Tax rate cannot be negative.').max(100, 'Tax rate cannot exceed 100%.').optional(),
  paymentMethod: z.enum(['Cash', 'Card', 'Bank Transfer']),
  notes: z.string().trim().max(500).optional().default(''),
  items: z.array(saleItemInputSchema).min(1, 'Add at least one product to the sale.'),
});

export const saleUpdateSchema = z.object({
  customerName: z.string().trim().min(1, 'Customer name is required.').max(150),
  customerEmail: z
    .string()
    .trim()
    .email('Please provide a valid customer email.')
    .optional()
    .or(z.literal(''))
    .default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

export const stockAdjustmentSchema = z.object({
  productId: z.string().uuid('Please select a product.'),
  movementType: z.enum(['IN', 'OUT', 'ADJUSTMENT']),
  quantity: z.coerce
    .number()
    .int('Quantity must be a whole number.')
    .min(0, 'Quantity cannot be negative.')
    .max(1000000),
  reason: z.string().trim().min(3, 'Please provide a reason (at least 3 characters).').max(300),
});

const PROFILE_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

export const settingsUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  email: z.string().trim().email('Please provide a valid email address.').toLowerCase().max(150),
  businessName: z.string().trim().min(2, 'Business name is required.').max(150),
  businessAddress: z.string().trim().min(2, 'Business address is required.').max(300),
  city: z.string().trim().min(2, 'City is required.').max(100),
  country: z.string().trim().min(2, 'Country is required.').max(100).default('Pakistan'),
  businessPhone: z.string().trim().min(5, 'Business phone is required.').max(40),
  currency: z.enum(['PKR', 'USD', 'EUR', 'GBP', 'AED', 'SAR']).default('PKR'),
  taxRate: z.coerce.number().min(0, 'Tax rate cannot be negative.').max(100, 'Tax rate cannot exceed 100%').default(0),
  dateFormat: z.enum(['DD-MM-YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD']).default('DD-MM-YYYY'),
  lowStockThreshold: z.coerce.number().int().min(1).max(1000),
  profilePicture: z
    .union([
      z.null(),
      z.literal(''),
      z
        .string()
        .max(2_000_000, 'Profile picture must be under 1.5 MB.')
        .regex(PROFILE_IMAGE_REGEX, 'Profile picture must be a valid PNG, JPEG, or WebP image.'),
    ])
    .optional(),
});

export const passwordUpdateSchema = z
  .object({
    currentPassword: z.string().optional().default(''),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters long.')
      .max(128, 'Password cannot exceed 128 characters.')
      .regex(/[A-Za-z]/, 'Password must include at least one letter.')
      .regex(/[0-9]/, 'Password must include at least one number.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New password and confirmation do not match.',
    path: ['confirmPassword'],
  });

export const adminInviteSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').toLowerCase(),
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  role: z.enum(['admin', 'super_admin']).default('admin'),
});

export const adminCredentialsUpdateSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
    loginId: z
      .string()
      .trim()
      .min(3, 'Admin Login ID must be at least 3 characters.')
      .max(64, 'Admin Login ID cannot exceed 64 characters.')
      .regex(
        /^[A-Za-z0-9._@-]+$/,
        'Admin Login ID may only contain letters, numbers, dots, underscores, @, and hyphens.'
      )
      .transform((v) => v.toLowerCase()),
    newPassword: z.string().max(128).optional().default(''),
    confirmPassword: z.string().optional().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword) {
      if (data.newPassword.length < 8) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['newPassword'],
          message: 'New password must be at least 8 characters long.',
        });
      }
      if (!/[A-Za-z]/.test(data.newPassword) || !/[0-9]/.test(data.newPassword)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['newPassword'],
          message: 'New password must include at least one letter and one number.',
        });
      }
      if (data.newPassword !== data.confirmPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['confirmPassword'],
          message: 'New password and confirmation do not match.',
        });
      }
      if (data.newPassword === data.currentPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['newPassword'],
          message: 'New password must be different from your current password.',
        });
      }
    } else if (data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['newPassword'],
        message: 'Please enter a new password.',
      });
    }
  });

export const loginSchema = z
  .object({
    loginId: z.string().trim().max(150).optional(),
    email: z.string().trim().max(150).optional(),
    password: z.string().min(1, 'Password is required.').max(128),
  })
  .transform((data) => ({
    loginId: (data.loginId || data.email || '').trim().toLowerCase(),
    password: data.password,
  }))
  .refine((data) => data.loginId.length >= 3, {
    message: 'Please enter a valid Admin Login ID.',
    path: ['loginId'],
  });

export const signupSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(120),
    email: z.string().trim().email('Please provide a valid email address.').toLowerCase().max(150),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long.')
      .max(128, 'Password cannot exceed 128 characters.')
      .regex(/[A-Za-z]/, 'Password must include at least one letter.')
      .regex(/[0-9]/, 'Password must include at least one number.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Password and confirmation do not match.',
    path: ['confirmPassword'],
  });

export const adminSetupSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Administrator name must be at least 2 characters.')
      .max(120)
      .optional()
      .default('Store Administrator'),
    loginId: z
      .string()
      .trim()
      .min(3, 'Admin Login ID must be at least 3 characters.')
      .max(64)
      .regex(
        /^[A-Za-z0-9._@-]+$/,
        'Admin Login ID may only contain letters, numbers, dots, underscores, @, and hyphens.'
      )
      .optional(),
    email: z.string().trim().email('Please provide a valid email address.').toLowerCase().max(150).optional(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long.')
      .max(128, 'Password cannot exceed 128 characters.')
      .regex(/[A-Za-z]/, 'Password must include at least one letter.')
      .regex(/[0-9]/, 'Password must include at least one number.'),
    confirmPassword: z.string(),
  })
  .refine((data) => Boolean(data.loginId || data.email), {
    message: 'Please enter an Admin Login ID.',
    path: ['loginId'],
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Password and confirmation do not match.',
    path: ['confirmPassword'],
  });

// --- Customer & Storefront Validation Schemas ---
function isValidPakistaniPhone(raw: string): boolean {
  const compact = raw.replace(/[\s\-()]/g, '');
  return /^(\+92|0092|0)(3[0-9]{9}|(21|40|41|42|51|61|71|81|91)[0-9]{7,8})$/.test(compact);
}

function isValidStreetAddress(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 8) return false;
  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.length >= 2 && /[A-Za-z]{2,}/.test(trimmed);
}

const pakistaniPhoneField = z
  .string()
  .trim()
  .max(30)
  .refine(
    isValidPakistaniPhone,
    'Please enter a valid Pakistani mobile or landline number (e.g. +92 300 1234567 or 03001234567).'
  );

const pakistaniPostalField = z
  .string()
  .trim()
  .max(20)
  .refine((v) => !v || /^\d{5}$/.test(v), 'Pakistani postal code must be 5 digits (e.g. 57000).')
  .optional()
  .default('');

export const customerSignupSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(120),
    email: z.string().trim().email('Please provide a valid email address.').toLowerCase().max(150),
    phone: pakistaniPhoneField,
    defaultCity: z.string().trim().min(2).max(80).optional().default('Sahiwal'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long.')
      .max(128)
      .regex(/[A-Za-z]/, 'Password must include at least one letter.')
      .regex(/[0-9]/, 'Password must include at least one number.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Password and confirmation do not match.',
    path: ['confirmPassword'],
  });

export const customerLoginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').toLowerCase().max(150),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const customerForgotPasswordSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').toLowerCase().max(150),
});

export const customerResetPasswordSchema = z
  .object({
    email: z.string().trim().email('Please provide a valid email address.').toLowerCase().max(150),
    resetCode: z.string().trim().min(6, 'Reset code is required.').max(64),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters long.')
      .max(128)
      .regex(/[A-Za-z]/, 'Password must include at least one letter.')
      .regex(/[0-9]/, 'Password must include at least one number.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Password and confirmation do not match.',
    path: ['confirmPassword'],
  });

export const customerProfileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  phone: pakistaniPhoneField,
  defaultCity: z.string().trim().min(2, 'City is required.').max(80),
});

export const customerAddressSchema = z.object({
  label: z.string().trim().min(2).max(40).default('Home'),
  recipientName: z.string().trim().min(2, 'Recipient name is required.').max(120),
  phone: pakistaniPhoneField,
  city: z.string().trim().min(2, 'City is required.').max(80),
  addressLine: z
    .string()
    .trim()
    .max(300)
    .refine(
      isValidStreetAddress,
      'Please enter a complete street/house/sector delivery address (at least 8 characters).'
    ),
  postalCode: pakistaniPostalField,
  deliveryInstructions: z.string().trim().max(300).optional().default(''),
  isDefault: z.boolean().optional().default(false),
});

export const cartSyncSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid('Invalid product ID.'),
        quantity: z.coerce.number().int().min(1).max(500),
      })
    )
    .max(100),
});

export const checkoutOrderSchema = z.object({
  customerName: z.string().trim().min(2, 'Full name is required.').max(120),
  customerPhone: pakistaniPhoneField,
  customerEmail: z.string().trim().email('Valid email address is required.').toLowerCase().max(150),
  city: z.string().trim().min(2, 'Please select a delivery city.').max(80),
  deliveryAddress: z
    .string()
    .trim()
    .max(350)
    .refine(
      isValidStreetAddress,
      'Complete street, house, or mohalla delivery address is required (at least 8 characters).'
    ),
  postalCode: pakistaniPostalField,
  deliveryInstructions: z.string().trim().max(300).optional().default(''),
  paymentMethod: z.enum(['COD', 'Bank Transfer']).default('COD'),
  paymentDetails: z
    .object({
      mode: z.literal('manual').optional().default('manual'),
      receiptId: z.string().uuid('Invalid payment receipt ID.').optional(),
      bankName: z.string().trim().max(80).optional().default(''),
      accountTitle: z.string().trim().max(100).optional().default(''),
      referenceNumber: z.string().trim().max(80).optional().default(''),
    })
    .optional(),
  couponCode: z.string().trim().max(40).optional().default(''),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid('Invalid product selected.'),
        quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1.').max(500),
      })
    )
    .min(1, 'Your cart is empty.'),
});

export const couponValidateSchema = z.object({
  code: z.string().trim().min(2, 'Enter a coupon code.').max(40),
  subtotal: z.coerce.number().min(0),
});

export const onlineOrderStatusUpdateSchema = z.object({
  orderStatus: z.enum([
    'Pending',
    'Confirmed',
    'Processing',
    'Shipped',
    'Out for Delivery',
    'Delivered',
    'Cancelled',
    'Rejected',
    'Returned',
  ]),
  paymentStatus: z.enum(['unpaid', 'PENDING_VERIFICATION', 'paid', 'rejected', 'refunded']).optional(),
  paymentProviderReference: z.string().trim().max(120).optional(),
  courierName: z.string().trim().max(100).optional(),
  trackingNumber: z.string().trim().max(100).optional(),
  shippingStatus: z.string().trim().max(80).optional(),
  internalNotes: z.string().trim().max(500).optional(),
  returnApproved: z.boolean().optional(),
  returnReceived: z.boolean().optional(),
  statusNote: z.string().trim().max(300).optional(),
});

export const adminPaymentVerifySchema = z.object({
  decision: z.enum(['approve', 'reject']),
  rejectionReason: z.string().trim().max(400).optional().default(''),
  referenceNote: z.string().trim().max(120).optional().default(''),
});

export const cancelOrderRequestSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a brief cancellation reason.').max(300),
});

export const deliveryZoneSchema = z.object({
  city: z.string().trim().min(2, 'City name is required.').max(80),
  deliveryType: z.enum(['local', 'nationwide']).default('nationwide'),
  deliveryCharge: z.coerce.number().min(0, 'Delivery charge cannot be negative.').max(50000),
  freeDeliveryThreshold: z
    .union([z.null(), z.literal(''), z.coerce.number().min(0).max(500000)])
    .optional(),
  estimatedTime: z.string().trim().min(2, 'Estimated time is required.').max(80),
  courierName: z.string().trim().min(2, 'Courier name is required.').max(100),
  isActive: z.boolean().optional().default(true),
});

export const shippingSettingsSchema = z.object({
  localCity: z.string().trim().min(2).max(80),
  localAreas: z.string().trim().min(2).max(400),
  localDeliveryCharge: z.coerce.number().min(0).max(50000),
  localMinOrderAmount: z.coerce.number().min(0).max(100000),
  localFreeDeliveryThreshold: z.coerce.number().min(0).max(500000),
  localEstimatedTime: z.string().trim().min(2).max(80),
  nationwideDefaultCharge: z.coerce.number().min(0).max(50000),
  nationwideFreeThreshold: z.coerce.number().min(0).max(500000),
  nationwideEstimatedTime: z.string().trim().min(2).max(80),
  codEnabled: z.boolean(),
  storefrontHeadline: z.string().trim().min(5).max(180),
  storefrontBannerText: z.string().trim().min(5).max(240),
});

export const couponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, 'Coupon code must be at least 3 characters.')
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, 'Coupon code may only contain letters, numbers, hyphens, and underscores.')
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().max(300).optional().default(''),
  discountType: z.enum(['percentage', 'fixed']),
  discountValue: z.coerce.number().positive('Discount value must be greater than zero.').max(100000),
  minOrderAmount: z.coerce.number().min(0).max(500000).default(0),
  maxDiscountAmount: z
    .union([z.null(), z.literal(''), z.coerce.number().positive().max(500000)])
    .optional(),
  expiresAt: z.union([z.null(), z.literal(''), z.string()]).optional(),
  usageLimit: z
    .union([z.null(), z.literal(''), z.coerce.number().int().positive().max(1000000)])
    .optional(),
  isActive: z.boolean().optional().default(true),
});

export const productReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(4, 'Review must be at least 4 characters.').max(600),
});

export const newsletterSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').toLowerCase().max(150),
});

export const assistantChatSchema = z.object({
  message: z.string().trim().min(1, 'Please enter a message for the shopping assistant.').max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().min(1).max(2000),
      })
    )
    .max(12)
    .optional()
    .default([]),
});

export const assistantBudgetPlanSchema = z.object({
  budgetPkr: z.coerce.number().positive('Budget must be greater than Rs. 0.').max(1000000),
  focusQuery: z.string().trim().max(200).optional().default(''),
  categories: z.array(z.string().trim().max(80)).max(8).optional().default([]),
  maxItems: z.coerce.number().int().min(1).max(20).optional().default(10),
});

export const assistantCartConfirmSchema = z.object({
  confirmed: z.literal(true, {
    message: 'Explicit customer confirmation is required before adding items to cart.',
  }),
  items: z
    .array(
      z.object({
        productId: z.string().uuid('Invalid product ID.'),
        quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1.').max(100),
      })
    )
    .min(1, 'Select at least one item to add to cart.')
    .max(30),
});
