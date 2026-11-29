import { desc, eq, ilike } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { coupons } from '../../src/db/schema.ts';
import { ensureStorefrontSeed } from '../../database/seed/storefrontSeed.ts';
import { AppError } from '../utils/errors.ts';

export async function listCoupons() {
  await ensureStorefrontSeed();
  return db.select().from(coupons).orderBy(desc(coupons.createdAt));
}

export async function createCoupon(data: {
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount?: number | string | null;
  expiresAt?: string | null;
  usageLimit?: number | string | null;
  isActive?: boolean;
}) {
  const code = data.code.trim().toUpperCase();
  const existing = await db
    .select({ id: coupons.id })
    .from(coupons)
    .where(ilike(coupons.code, code))
    .limit(1);

  if (existing.length > 0) {
    throw new AppError(`Coupon code "${code}" already exists.`, 409);
  }

  if (data.discountType === 'percentage' && data.discountValue > 90) {
    throw new AppError('Percentage discount cannot exceed 90%.', 400);
  }

  const parsedExpiry = data.expiresAt ? new Date(data.expiresAt) : null;
  if (parsedExpiry && Number.isNaN(parsedExpiry.getTime())) {
    throw new AppError('Invalid coupon expiry date.', 400);
  }

  const maxDiscount =
    data.maxDiscountAmount === null ||
    data.maxDiscountAmount === undefined ||
    data.maxDiscountAmount === ''
      ? null
      : Number(data.maxDiscountAmount).toFixed(2);

  const usageLimit =
    data.usageLimit === null || data.usageLimit === undefined || data.usageLimit === ''
      ? null
      : Number(data.usageLimit);

  const [created] = await db
    .insert(coupons)
    .values({
      code,
      description: data.description.trim(),
      discountType: data.discountType,
      discountValue: data.discountValue.toFixed(2),
      minOrderAmount: data.minOrderAmount.toFixed(2),
      maxDiscountAmount: maxDiscount,
      expiresAt: parsedExpiry,
      usageLimit,
      isActive: data.isActive ?? true,
    })
    .returning();

  return created;
}

export async function updateCoupon(
  id: string,
  data: {
    code: string;
    description: string;
    discountType: 'percentage' | 'fixed';
    discountValue: number;
    minOrderAmount: number;
    maxDiscountAmount?: number | string | null;
    expiresAt?: string | null;
    usageLimit?: number | string | null;
    isActive?: boolean;
  }
) {
  const existing = await db.select().from(coupons).where(eq(coupons.id, id)).limit(1);
  if (existing.length === 0) {
    throw new AppError('Coupon not found.', 404);
  }

  const code = data.code.trim().toUpperCase();
  const dup = await db
    .select({ id: coupons.id })
    .from(coupons)
    .where(ilike(coupons.code, code))
    .limit(1);
  if (dup.length > 0 && dup[0].id !== id) {
    throw new AppError(`Another coupon already uses code "${code}".`, 409);
  }

  if (data.discountType === 'percentage' && data.discountValue > 90) {
    throw new AppError('Percentage discount cannot exceed 90%.', 400);
  }

  const parsedExpiry = data.expiresAt ? new Date(data.expiresAt) : null;
  if (parsedExpiry && Number.isNaN(parsedExpiry.getTime())) {
    throw new AppError('Invalid coupon expiry date.', 400);
  }

  const maxDiscount =
    data.maxDiscountAmount === null ||
    data.maxDiscountAmount === undefined ||
    data.maxDiscountAmount === ''
      ? null
      : Number(data.maxDiscountAmount).toFixed(2);

  const usageLimit =
    data.usageLimit === null || data.usageLimit === undefined || data.usageLimit === ''
      ? null
      : Number(data.usageLimit);

  const [updated] = await db
    .update(coupons)
    .set({
      code,
      description: data.description.trim(),
      discountType: data.discountType,
      discountValue: data.discountValue.toFixed(2),
      minOrderAmount: data.minOrderAmount.toFixed(2),
      maxDiscountAmount: maxDiscount,
      expiresAt: parsedExpiry,
      usageLimit,
      isActive: data.isActive ?? existing[0].isActive,
      updatedAt: new Date(),
    })
    .where(eq(coupons.id, id))
    .returning();

  return updated;
}

export async function toggleCouponStatus(id: string) {
  const existing = await db.select().from(coupons).where(eq(coupons.id, id)).limit(1);
  if (existing.length === 0) {
    throw new AppError('Coupon not found.', 404);
  }
  const [updated] = await db
    .update(coupons)
    .set({ isActive: !existing[0].isActive, updatedAt: new Date() })
    .where(eq(coupons.id, id))
    .returning();
  return updated;
}

export async function deleteCoupon(id: string) {
  const deleted = await db
    .delete(coupons)
    .where(eq(coupons.id, id))
    .returning({ id: coupons.id });
  if (deleted.length === 0) {
    throw new AppError('Coupon not found.', 404);
  }
  return { deleted: true, id };
}

export function computeCouponDiscount(
  coupon: typeof coupons.$inferSelect,
  subtotal: number
): number {
  if (!coupon.isActive) {
    throw new AppError(`Coupon "${coupon.code}" is currently inactive.`, 400);
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
    throw new AppError(`Coupon "${coupon.code}" has expired.`, 400);
  }
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
    throw new AppError(`Coupon "${coupon.code}" has reached its usage limit.`, 400);
  }
  const minAmount = Number(coupon.minOrderAmount || 0);
  if (subtotal < minAmount) {
    throw new AppError(
      `Minimum order amount of Rs. ${minAmount.toFixed(2)} is required for coupon "${coupon.code}".`,
      400
    );
  }

  let discount = 0;
  const val = Number(coupon.discountValue);
  if (coupon.discountType === 'percentage') {
    discount = (subtotal * val) / 100;
    const cap = coupon.maxDiscountAmount ? Number(coupon.maxDiscountAmount) : null;
    if (cap !== null && discount > cap) {
      discount = cap;
    }
  } else {
    discount = val;
  }

  return Number(Math.min(subtotal, Math.max(0, discount)).toFixed(2));
}

export async function validateCouponCode(code: string, subtotal: number) {
  await ensureStorefrontSeed();
  const normalized = code.trim().toUpperCase();
  const rows = await db
    .select()
    .from(coupons)
    .where(ilike(coupons.code, normalized))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(`Coupon code "${normalized}" was not found.`, 404);
  }

  const coupon = rows[0];
  const discountAmount = computeCouponDiscount(coupon, subtotal);

  return {
    valid: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      description: coupon.description,
      discountType: coupon.discountType,
      discountValue: Number(coupon.discountValue),
      minOrderAmount: Number(coupon.minOrderAmount),
      maxDiscountAmount: coupon.maxDiscountAmount ? Number(coupon.maxDiscountAmount) : null,
    },
    discountAmount,
  };
}
