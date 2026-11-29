import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { and, asc, desc, eq, ilike, inArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  categories,
  customerAddresses,
  customerCartItems,
  customerProfiles,
  products,
} from '../../src/db/schema.ts';
import { sanitizeCustomerProfile } from '../middleware/customerAuth.ts';
import { AppError } from '../utils/errors.ts';
import { hashPassword, verifyPassword } from '../utils/password.ts';
import { signCustomerSessionToken } from '../utils/session.ts';

const MAX_RESET_ATTEMPTS = 5;

function sha256(val: string): string {
  return createHash('sha256').update(val).digest('hex');
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export async function registerCustomer(data: {
  fullName: string;
  email: string;
  phone: string;
  defaultCity?: string;
  password: string;
}) {
  try {
    const normalizedEmail = data.email.trim().toLowerCase();
    const existing = await db
      .select()
      .from(customerProfiles)
      .where(ilike(customerProfiles.email, normalizedEmail))
      .limit(1);

    if (existing.length > 0) {
      throw new AppError('An account with this email already exists. Please sign in instead.', 409);
    }

    const passwordHash = hashPassword(data.password);
    const now = new Date();

    const [created] = await db
      .insert(customerProfiles)
      .values({
        fullName: data.fullName.trim(),
        email: normalizedEmail,
        phone: data.phone.trim(),
        defaultCity: (data.defaultCity || 'Sahiwal').trim(),
        passwordHash,
        passwordUpdatedAt: now,
        isActive: true,
      })
      .returning();

    const token = signCustomerSessionToken(created.id, created.email);
    return {
      token,
      profile: sanitizeCustomerProfile(created),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('registerCustomer error:', error);
    throw new AppError('Unable to create customer account.', 500, { cause: error });
  }
}

export async function loginCustomer(email: string, password: string) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(customerProfiles)
      .where(ilike(customerProfiles.email, normalizedEmail))
      .limit(1);

    const customer = rows[0];
    if (!customer || !customer.passwordHash) {
      throw new AppError('Invalid email or password.', 401);
    }

    if (!verifyPassword(password, customer.passwordHash)) {
      throw new AppError('Invalid email or password.', 401);
    }

    if (!customer.isActive) {
      throw new AppError('This customer account has been suspended. Please contact support.', 403);
    }

    const token = signCustomerSessionToken(customer.id, customer.email);
    return {
      token,
      profile: sanitizeCustomerProfile(customer),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('loginCustomer error:', error);
    throw new AppError('Unable to sign in right now.', 500, { cause: error });
  }
}

export async function requestCustomerPasswordReset(email: string) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(customerProfiles)
      .where(ilike(customerProfiles.email, normalizedEmail))
      .limit(1);

    if (rows.length === 0) {
      return {
        sent: true,
        previewMode: false,
        message: 'If an account matches this email, a 6-digit password reset code has been issued.',
      };
    }

    const code = String(randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await db
      .update(customerProfiles)
      .set({
        resetTokenHash: sha256(code),
        resetTokenExpiresAt: expiresAt,
        resetAttempts: 0,
        updatedAt: new Date(),
      })
      .where(eq(customerProfiles.id, rows[0].id));

    const canPreviewInNonProd =
      process.env.NODE_ENV !== 'production' && !process.env.SMTP_HOST;

    return {
      sent: true,
      previewMode: canPreviewInNonProd,
      ...(canPreviewInNonProd ? { verificationCode: code } : {}),
      message: canPreviewInNonProd
        ? 'A 6-digit reset verification code has been generated for local preview (valid for 15 minutes).'
        : 'If an account matches this email, a 6-digit password reset code has been sent to your registered email address.',
    };
  } catch (error) {
    console.error('requestCustomerPasswordReset error:', error);
    throw new AppError('Could not process password reset request.', 500, { cause: error });
  }
}

export async function resetCustomerPassword(data: {
  email: string;
  resetCode: string;
  newPassword: string;
}) {
  try {
    const normalizedEmail = data.email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(customerProfiles)
      .where(ilike(customerProfiles.email, normalizedEmail))
      .limit(1);

    const customer = rows[0];
    if (
      !customer ||
      !customer.resetTokenHash ||
      !customer.resetTokenExpiresAt ||
      customer.resetTokenExpiresAt.getTime() < Date.now()
    ) {
      throw new AppError('Invalid or expired password reset code.', 400);
    }

    if (customer.resetAttempts >= MAX_RESET_ATTEMPTS) {
      throw new AppError('Too many failed reset attempts. Please request a new reset code.', 429);
    }

    const candidateHash = sha256(data.resetCode.trim());
    if (!constantTimeHexEqual(customer.resetTokenHash, candidateHash)) {
      const nextAttempts = customer.resetAttempts + 1;
      await db
        .update(customerProfiles)
        .set({
          resetAttempts: nextAttempts,
          ...(nextAttempts >= MAX_RESET_ATTEMPTS
            ? { resetTokenHash: null, resetTokenExpiresAt: null }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(customerProfiles.id, customer.id));

      if (nextAttempts >= MAX_RESET_ATTEMPTS) {
        throw new AppError(
          'Too many failed verification attempts. The reset code has been invalidated; please request a new one.',
          429
        );
      }
      throw new AppError('Invalid or expired password reset code.', 400);
    }

    const now = new Date();
    const [updated] = await db
      .update(customerProfiles)
      .set({
        passwordHash: hashPassword(data.newPassword),
        passwordUpdatedAt: now,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        resetAttempts: 0,
        updatedAt: now,
      })
      .where(eq(customerProfiles.id, customer.id))
      .returning();

    const token = signCustomerSessionToken(updated.id, updated.email);
    return {
      token,
      profile: sanitizeCustomerProfile(updated),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('resetCustomerPassword error:', error);
    throw new AppError('Could not reset password.', 500, { cause: error });
  }
}

export async function updateCustomerProfile(
  customerId: string,
  data: { fullName: string; phone: string; defaultCity: string }
) {
  try {
    const [updated] = await db
      .update(customerProfiles)
      .set({
        fullName: data.fullName.trim(),
        phone: data.phone.trim(),
        defaultCity: data.defaultCity.trim(),
        updatedAt: new Date(),
      })
      .where(eq(customerProfiles.id, customerId))
      .returning();

    if (!updated) {
      throw new AppError('Customer profile not found.', 404);
    }
    return sanitizeCustomerProfile(updated);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateCustomerProfile error:', error);
    throw new AppError('Failed to update profile.', 500, { cause: error });
  }
}

export async function listCustomerAddresses(customerId: string) {
  return db
    .select()
    .from(customerAddresses)
    .where(eq(customerAddresses.customerId, customerId))
    .orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.updatedAt));
}

export async function createCustomerAddress(
  customerId: string,
  data: {
    label: string;
    recipientName: string;
    phone: string;
    city: string;
    addressLine: string;
    postalCode: string;
    deliveryInstructions: string;
    isDefault: boolean;
  }
) {
  return db.transaction(async (tx) => {
    if (data.isDefault) {
      await tx
        .update(customerAddresses)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(customerAddresses.customerId, customerId));
    }
    const [created] = await tx
      .insert(customerAddresses)
      .values({
        customerId,
        label: data.label,
        recipientName: data.recipientName,
        phone: data.phone,
        city: data.city,
        addressLine: data.addressLine,
        postalCode: data.postalCode,
        deliveryInstructions: data.deliveryInstructions,
        isDefault: data.isDefault,
      })
      .returning();
    return created;
  });
}

export async function updateCustomerAddress(
  customerId: string,
  addressId: string,
  data: {
    label: string;
    recipientName: string;
    phone: string;
    city: string;
    addressLine: string;
    postalCode: string;
    deliveryInstructions: string;
    isDefault: boolean;
  }
) {
  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(customerAddresses)
      .where(
        and(eq(customerAddresses.id, addressId), eq(customerAddresses.customerId, customerId))
      )
      .limit(1);

    if (existing.length === 0) {
      throw new AppError('Address not found.', 404);
    }

    if (data.isDefault) {
      await tx
        .update(customerAddresses)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(customerAddresses.customerId, customerId));
    }

    const [updated] = await tx
      .update(customerAddresses)
      .set({
        label: data.label,
        recipientName: data.recipientName,
        phone: data.phone,
        city: data.city,
        addressLine: data.addressLine,
        postalCode: data.postalCode,
        deliveryInstructions: data.deliveryInstructions,
        isDefault: data.isDefault,
        updatedAt: new Date(),
      })
      .where(
        and(eq(customerAddresses.id, addressId), eq(customerAddresses.customerId, customerId))
      )
      .returning();
    return updated;
  });
}

export async function deleteCustomerAddress(customerId: string, addressId: string) {
  const deleted = await db
    .delete(customerAddresses)
    .where(and(eq(customerAddresses.id, addressId), eq(customerAddresses.customerId, customerId)))
    .returning({ id: customerAddresses.id });

  if (deleted.length === 0) {
    throw new AppError('Address not found.', 404);
  }
  return { deleted: true, id: addressId };
}

export async function getCustomerCart(customerId: string) {
  const rows = await db
    .select({
      productId: customerCartItems.productId,
      quantity: customerCartItems.quantity,
      name: products.name,
      sku: products.sku,
      categoryId: products.categoryId,
      categoryName: categories.name,
      imageUrl: products.imageUrl,
      sellingPrice: products.sellingPrice,
      compareAtPrice: products.compareAtPrice,
      availableStock: products.quantity,
      isActive: products.isActive,
      showOnOnlineStore: products.showOnOnlineStore,
    })
    .from(customerCartItems)
    .innerJoin(products, eq(customerCartItems.productId, products.id))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .where(eq(customerCartItems.customerId, customerId))
    .orderBy(asc(customerCartItems.createdAt));

  return rows.filter((r) => r.isActive && r.showOnOnlineStore);
}

export async function syncCustomerCart(
  customerId: string,
  items: Array<{ productId: string; quantity: number }>
) {
  await db.transaction(async (tx) => {
    await tx.delete(customerCartItems).where(eq(customerCartItems.customerId, customerId));
    if (items.length === 0) return;

    const validIds = items.map((i) => i.productId);
    const activeProds = await tx
      .select({
        id: products.id,
        quantity: products.quantity,
        isActive: products.isActive,
        showOnOnlineStore: products.showOnOnlineStore,
      })
      .from(products)
      .where(inArray(products.id, validIds));

    const prodMap = new Map(activeProds.map((p) => [p.id, p]));
    const merged = new Map<string, number>();
    for (const item of items) {
      const prod = prodMap.get(item.productId);
      if (!prod || !prod.isActive || !prod.showOnOnlineStore || prod.quantity <= 0) {
        continue;
      }
      const nextQty = Math.min(prod.quantity, (merged.get(item.productId) || 0) + item.quantity);
      if (nextQty > 0) {
        merged.set(item.productId, nextQty);
      }
    }

    for (const [productId, quantity] of merged.entries()) {
      await tx.insert(customerCartItems).values({
        customerId,
        productId,
        quantity,
      });
    }
  });

  return getCustomerCart(customerId);
}
