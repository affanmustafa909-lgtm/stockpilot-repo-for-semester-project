import { and, asc, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminProfiles,
  coupons,
  customerCartItems,
  onlineOrderItems,
  onlineOrders,
  onlineOrderStatusHistory,
  paymentReceipts,
  products,
  stockMovements,
} from '../../src/db/schema.ts';
import { generateOrderNumber } from '../utils/codes.ts';
import { AppError } from '../utils/errors.ts';
import { computeCouponDiscount } from './couponService.ts';
import { calculateDeliveryForCity, getShippingSettings } from './deliveryService.ts';
import {
  type CheckoutPaymentDetailsInput,
  executeCheckoutPayment,
  getGatewayAdapter,
  mapPaymentMethodToProvider,
  type OnlinePaymentMethod,
} from './paymentGatewayService.ts';
import { toReceiptDto } from './paymentReceiptService.ts';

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

const ALLOWED_ORDER_TRANSITIONS: Record<OnlineOrderStatus, ReadonlySet<OnlineOrderStatus>> = {
  Pending: new Set(['Pending', 'Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Cancelled', 'Rejected']),
  Confirmed: new Set(['Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Cancelled', 'Rejected']),
  Processing: new Set(['Processing', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Rejected']),
  Shipped: new Set(['Shipped', 'Out for Delivery', 'Delivered', 'Returned']),
  'Out for Delivery': new Set(['Out for Delivery', 'Delivered', 'Returned']),
  Delivered: new Set(['Delivered', 'Returned']),
  Cancelled: new Set(['Cancelled']),
  Rejected: new Set(['Rejected']),
  Returned: new Set(['Returned']),
};

const TERMINAL_NO_RESTOCK_WAIT_STATUSES = new Set<string>(['Cancelled', 'Rejected']);

function isPgUniqueViolation(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === '23505'
  );
}

export async function placeOnlineOrder(
  customerId: string,
  payload: {
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    city: string;
    deliveryAddress: string;
    postalCode: string;
    deliveryInstructions: string;
    paymentMethod: OnlinePaymentMethod;
    paymentDetails?: CheckoutPaymentDetailsInput;
    couponCode?: string;
    idempotencyKey?: string;
    items: Array<{ productId: string; quantity: number }>;
  }
) {
  const cleanIdempotencyKey = payload.idempotencyKey?.trim() || null;

  try {
    const settings = await getShippingSettings();
    if (payload.paymentMethod === 'COD' && !settings.codEnabled) {
      throw new AppError('Cash on Delivery is currently disabled by store administration.', 400);
    }

    return await db.transaction(async (tx) => {
      // Idempotency check prevents duplicate orders on network retry / double click
      if (cleanIdempotencyKey) {
        const existingOrder = await tx
          .select()
          .from(onlineOrders)
          .where(
            and(
              eq(onlineOrders.customerId, customerId),
              eq(onlineOrders.idempotencyKey, cleanIdempotencyKey)
            )
          )
          .limit(1);

        if (existingOrder.length > 0) {
          return existingOrder[0];
        }
      }

      // If Bank Transfer, lock and validate customer's pre-uploaded pending receipt first
      let lockedReceipt: typeof paymentReceipts.$inferSelect | null = null;
      if (payload.paymentMethod === 'Bank Transfer') {
        const receiptId = payload.paymentDetails?.receiptId?.trim();
        if (!receiptId) {
          throw new AppError(
            'Payment receipt upload is required before confirming a Bank Transfer order.',
            400
          );
        }

        const receiptRows = await tx
          .select()
          .from(paymentReceipts)
          .where(eq(paymentReceipts.id, receiptId))
          .for('update');

        if (receiptRows.length === 0) {
          throw new AppError(
            'Uploaded payment receipt was not found. Please upload your transfer receipt again.',
            400
          );
        }
        const receipt = receiptRows[0];
        if (receipt.customerId !== customerId) {
          throw new AppError('You are not authorized to attach this payment receipt.', 403);
        }
        if (receipt.orderId !== null) {
          throw new AppError(
            'This payment receipt is already linked to an existing order. Please upload a fresh receipt for a new order.',
            409
          );
        }
        if (receipt.verificationStatus !== 'PENDING_VERIFICATION') {
          throw new AppError('Payment receipt is no longer eligible for a new order.', 400);
        }
        lockedReceipt = receipt;
      }

      // Aggregate requested quantities per productId and sort deterministically to prevent deadlocks
      const qtyByProduct = new Map<string, number>();
      for (const item of payload.items) {
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
      }
      const sortedProductIds = Array.from(qtyByProduct.keys()).sort();

      const lockedProducts = new Map<string, typeof products.$inferSelect>();
      let subtotal = 0;

      for (const productId of sortedProductIds) {
        const requestedQty = qtyByProduct.get(productId)!;
        const rows = await tx
          .select()
          .from(products)
          .where(eq(products.id, productId))
          .for('update');

        if (rows.length === 0) {
          throw new AppError('One of the items in your cart is no longer available.', 404);
        }

        const prod = rows[0];
        if (!prod.isActive || !prod.showOnOnlineStore) {
          throw new AppError(
            `"${prod.name}" is currently unavailable for online purchase.`,
            400
          );
        }

        if (prod.quantity < requestedQty) {
          throw new AppError(
            prod.quantity <= 0
              ? `"${prod.name}" is out of stock.`
              : `Insufficient stock for "${prod.name}". Only ${prod.quantity} unit(s) available.`,
            400
          );
        }

        lockedProducts.set(productId, prod);
        subtotal += Number(prod.sellingPrice) * requestedQty;
      }

      subtotal = Number(subtotal.toFixed(2));

      // Validate and apply coupon strictly on server
      let discountAmount = 0;
      let appliedCouponCode: string | null = null;
      const rawCoupon = (payload.couponCode || '').trim().toUpperCase();
      if (rawCoupon) {
        const couponRows = await tx
          .select()
          .from(coupons)
          .where(ilike(coupons.code, rawCoupon))
          .for('update');

        if (couponRows.length === 0) {
          throw new AppError(`Coupon code "${rawCoupon}" is invalid.`, 400);
        }

        const coupon = couponRows[0];
        discountAmount = computeCouponDiscount(coupon, subtotal);
        appliedCouponCode = coupon.code;

        await tx
          .update(coupons)
          .set({
            usedCount: coupon.usedCount + 1,
            updatedAt: new Date(),
          })
          .where(eq(coupons.id, coupon.id));
      }

      const subtotalAfterDiscount = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
      const deliveryInfo = await calculateDeliveryForCity(payload.city, subtotalAfterDiscount);

      if (deliveryInfo.minOrderAmount > 0 && subtotal < deliveryInfo.minOrderAmount) {
        throw new AppError(
          `Minimum order subtotal for ${deliveryInfo.city} delivery is Rs. ${deliveryInfo.minOrderAmount.toFixed(2)}.`,
          400
        );
      }

      const totalAmount = Number((subtotalAfterDiscount + deliveryInfo.deliveryCharge).toFixed(2));
      const paymentProvider = mapPaymentMethodToProvider(payload.paymentMethod);

      let orderNumber = generateOrderNumber();
      for (let i = 0; i < 6; i++) {
        const dup = await tx
          .select({ id: onlineOrders.id })
          .from(onlineOrders)
          .where(eq(onlineOrders.orderNumber, orderNumber))
          .limit(1);
        if (dup.length === 0) break;
        orderNumber = generateOrderNumber();
      }

      const paymentExecution = executeCheckoutPayment({
        method: payload.paymentMethod,
        orderNumber,
        amountPkr: totalAmount,
        customerPhone: payload.customerPhone.trim(),
        customerEmail: payload.customerEmail.trim().toLowerCase(),
        details: payload.paymentDetails,
      });

      const [order] = await tx
        .insert(onlineOrders)
        .values({
          orderNumber,
          customerId,
          customerName: payload.customerName.trim(),
          customerPhone: payload.customerPhone.trim(),
          customerEmail: payload.customerEmail.trim().toLowerCase(),
          city: deliveryInfo.city,
          deliveryAddress: payload.deliveryAddress.trim(),
          postalCode: payload.postalCode.trim(),
          deliveryInstructions: payload.deliveryInstructions.trim(),
          deliveryType: deliveryInfo.deliveryType,
          courierName: deliveryInfo.courierName,
          trackingNumber: '',
          shippingStatus: 'Not Dispatched',
          paymentMethod: payload.paymentMethod,
          paymentStatus: paymentExecution.paymentStatus,
          paymentProvider,
          paymentProviderReference: paymentExecution.providerReference,
          paymentVerifiedAt: paymentExecution.verifiedAt,
          orderStatus: 'Pending',
          subtotal: subtotal.toFixed(2),
          deliveryCharge: deliveryInfo.deliveryCharge.toFixed(2),
          discountAmount: discountAmount.toFixed(2),
          couponCode: appliedCouponCode,
          totalAmount: totalAmount.toFixed(2),
          idempotencyKey: cleanIdempotencyKey,
          stockReserved: true,
        })
        .returning();

      if (lockedReceipt) {
        const cleanSenderBank =
          payload.paymentDetails?.bankName?.trim() || lockedReceipt.senderBank;
        const cleanTxnRef =
          payload.paymentDetails?.referenceNumber?.trim() || lockedReceipt.transactionReference;
        await tx
          .update(paymentReceipts)
          .set({
            orderId: order.id,
            senderBank: cleanSenderBank,
            transactionReference: cleanTxnRef,
            updatedAt: new Date(),
          })
          .where(eq(paymentReceipts.id, lockedReceipt.id));
      }

      for (const productId of sortedProductIds) {
        const qty = qtyByProduct.get(productId)!;
        const prod = lockedProducts.get(productId)!;
        const unitPrice = Number(prod.sellingPrice);
        const lineTotal = Number((unitPrice * qty).toFixed(2));
        const previousQty = prod.quantity;
        const newQty = previousQty - qty;

        await tx.insert(onlineOrderItems).values({
          orderId: order.id,
          productId,
          productName: prod.name,
          sku: prod.sku,
          quantity: qty,
          unitPrice: unitPrice.toFixed(2),
          lineTotal: lineTotal.toFixed(2),
        });

        await tx
          .update(products)
          .set({
            quantity: newQty,
            updatedAt: new Date(),
          })
          .where(eq(products.id, productId));

        await tx.insert(stockMovements).values({
          productId,
          movementType: 'OUT',
          quantity: qty,
          previousQuantity: previousQty,
          newQuantity: newQty,
          reason: `Online Order ${orderNumber} (${payload.customerName.trim()})`,
          referenceType: 'ONLINE_ORDER',
          referenceId: order.id,
          referenceCode: orderNumber,
          createdBy: null,
        });
      }

      await tx.insert(onlineOrderStatusHistory).values({
        orderId: order.id,
        previousStatus: null,
        newStatus: 'Pending',
        previousPaymentStatus: null,
        newPaymentStatus: paymentExecution.paymentStatus,
        changedByType: paymentExecution.changedByType,
        changedById: paymentExecution.changedByType === 'customer' ? customerId : null,
        note: paymentExecution.historyNote,
      });

      // Clear customer persistent cart after order succeeds
      await tx.delete(customerCartItems).where(eq(customerCartItems.customerId, customerId));

      return order;
    });
  } catch (error) {
    if (cleanIdempotencyKey && isPgUniqueViolation(error)) {
      const existing = await db
        .select()
        .from(onlineOrders)
        .where(
          and(
            eq(onlineOrders.customerId, customerId),
            eq(onlineOrders.idempotencyKey, cleanIdempotencyKey)
          )
        )
        .limit(1);
      if (existing.length > 0) {
        return existing[0];
      }
    }
    if (error instanceof AppError) throw error;
    console.error('placeOnlineOrder error:', error);
    throw new AppError('Failed to place online order. Please try again.', 500, { cause: error });
  }
}

export async function listCustomerOrders(customerId: string) {
  const orders = await db
    .select({
      id: onlineOrders.id,
      orderNumber: onlineOrders.orderNumber,
      city: onlineOrders.city,
      deliveryType: onlineOrders.deliveryType,
      courierName: onlineOrders.courierName,
      trackingNumber: onlineOrders.trackingNumber,
      shippingStatus: onlineOrders.shippingStatus,
      paymentMethod: onlineOrders.paymentMethod,
      paymentStatus: onlineOrders.paymentStatus,
      paymentProvider: onlineOrders.paymentProvider,
      orderStatus: onlineOrders.orderStatus,
      subtotal: onlineOrders.subtotal,
      deliveryCharge: onlineOrders.deliveryCharge,
      discountAmount: onlineOrders.discountAmount,
      couponCode: onlineOrders.couponCode,
      totalAmount: onlineOrders.totalAmount,
      cancellationRequested: onlineOrders.cancellationRequested,
      returnApproved: onlineOrders.returnApproved,
      returnReceived: onlineOrders.returnReceived,
      createdAt: onlineOrders.createdAt,
      itemCount: sql<number>`cast(count(${onlineOrderItems.id}) as int)`,
      totalUnits: sql<number>`cast(coalesce(sum(${onlineOrderItems.quantity}), 0) as int)`,
    })
    .from(onlineOrders)
    .leftJoin(onlineOrderItems, eq(onlineOrderItems.orderId, onlineOrders.id))
    .where(eq(onlineOrders.customerId, customerId))
    .groupBy(onlineOrders.id)
    .orderBy(desc(onlineOrders.createdAt));

  return orders;
}

export async function getCustomerOrderDetail(customerId: string, orderId: string) {
  // Explicit customer-safe column projection: never leaks internalNotes or idempotencyKey
  const rows = await db
    .select({
      id: onlineOrders.id,
      orderNumber: onlineOrders.orderNumber,
      customerId: onlineOrders.customerId,
      customerName: onlineOrders.customerName,
      customerPhone: onlineOrders.customerPhone,
      customerEmail: onlineOrders.customerEmail,
      city: onlineOrders.city,
      deliveryAddress: onlineOrders.deliveryAddress,
      postalCode: onlineOrders.postalCode,
      deliveryInstructions: onlineOrders.deliveryInstructions,
      deliveryType: onlineOrders.deliveryType,
      courierName: onlineOrders.courierName,
      trackingNumber: onlineOrders.trackingNumber,
      shippingStatus: onlineOrders.shippingStatus,
      paymentMethod: onlineOrders.paymentMethod,
      paymentStatus: onlineOrders.paymentStatus,
      paymentProvider: onlineOrders.paymentProvider,
      paymentProviderReference: onlineOrders.paymentProviderReference,
      paymentVerifiedAt: onlineOrders.paymentVerifiedAt,
      orderStatus: onlineOrders.orderStatus,
      subtotal: onlineOrders.subtotal,
      deliveryCharge: onlineOrders.deliveryCharge,
      discountAmount: onlineOrders.discountAmount,
      couponCode: onlineOrders.couponCode,
      totalAmount: onlineOrders.totalAmount,
      stockReserved: onlineOrders.stockReserved,
      returnApproved: onlineOrders.returnApproved,
      returnApprovedAt: onlineOrders.returnApprovedAt,
      returnReceived: onlineOrders.returnReceived,
      returnReceivedAt: onlineOrders.returnReceivedAt,
      cancellationRequested: onlineOrders.cancellationRequested,
      cancellationReason: onlineOrders.cancellationReason,
      confirmedAt: onlineOrders.confirmedAt,
      deliveredAt: onlineOrders.deliveredAt,
      cancelledAt: onlineOrders.cancelledAt,
      createdAt: onlineOrders.createdAt,
      updatedAt: onlineOrders.updatedAt,
    })
    .from(onlineOrders)
    .where(and(eq(onlineOrders.id, orderId), eq(onlineOrders.customerId, customerId)))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError('Order not found.', 404);
  }

  const [items, history, receiptRows, businessRows] = await Promise.all([
    db
      .select({
        id: onlineOrderItems.id,
        productId: onlineOrderItems.productId,
        productName: onlineOrderItems.productName,
        sku: onlineOrderItems.sku,
        quantity: onlineOrderItems.quantity,
        unitPrice: onlineOrderItems.unitPrice,
        lineTotal: onlineOrderItems.lineTotal,
        imageUrl: products.imageUrl,
      })
      .from(onlineOrderItems)
      .leftJoin(products, eq(onlineOrderItems.productId, products.id))
      .where(eq(onlineOrderItems.orderId, orderId)),
    db
      .select({
        id: onlineOrderStatusHistory.id,
        previousStatus: onlineOrderStatusHistory.previousStatus,
        newStatus: onlineOrderStatusHistory.newStatus,
        previousPaymentStatus: onlineOrderStatusHistory.previousPaymentStatus,
        newPaymentStatus: onlineOrderStatusHistory.newPaymentStatus,
        changedByType: onlineOrderStatusHistory.changedByType,
        note: onlineOrderStatusHistory.note,
        createdAt: onlineOrderStatusHistory.createdAt,
      })
      .from(onlineOrderStatusHistory)
      .where(eq(onlineOrderStatusHistory.orderId, orderId))
      .orderBy(asc(onlineOrderStatusHistory.createdAt)),
    db
      .select()
      .from(paymentReceipts)
      .where(eq(paymentReceipts.orderId, orderId))
      .orderBy(desc(paymentReceipts.uploadedAt)),
    db
      .select({
        businessName: adminProfiles.businessName,
        businessAddress: adminProfiles.businessAddress,
        city: adminProfiles.city,
        country: adminProfiles.country,
        businessPhone: adminProfiles.businessPhone,
        currency: adminProfiles.currency,
      })
      .from(adminProfiles)
      .limit(1),
  ]);

  return {
    ...rows[0],
    items,
    history,
    paymentReceipts: receiptRows.map((r) => toReceiptDto(r, 'customer')),
    business: businessRows[0] || {
      businessName: 'StockPilot General Store',
      businessAddress: 'Main Circular Road, Farid Town',
      city: 'Sahiwal',
      country: 'Pakistan',
      businessPhone: '03079800829',
      currency: 'PKR',
    },
  };
}

export async function cancelCustomerOrder(customerId: string, orderId: string, reason: string) {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(onlineOrders)
      .where(and(eq(onlineOrders.id, orderId), eq(onlineOrders.customerId, customerId)))
      .for('update');

    if (rows.length === 0) {
      throw new AppError('Order not found.', 404);
    }

    const order = rows[0];
    if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Rejected' || order.orderStatus === 'Returned') {
      throw new AppError(`This order is already ${order.orderStatus.toLowerCase()}.`, 400);
    }

    if (
      order.orderStatus === 'Processing' ||
      order.orderStatus === 'Shipped' ||
      order.orderStatus === 'Out for Delivery' ||
      order.orderStatus === 'Delivered'
    ) {
      throw new AppError(
        `Orders that are ${order.orderStatus} cannot be cancelled online. Please contact store support.`,
        400
      );
    }

    const cleanReason = reason.trim();

    // Pending orders can be cancelled immediately by customer with atomic stock restoration
    if (order.orderStatus === 'Pending') {
      if (order.stockReserved) {
        const items = await tx
          .select()
          .from(onlineOrderItems)
          .where(eq(onlineOrderItems.orderId, order.id))
          .orderBy(asc(onlineOrderItems.productId));

        for (const item of items) {
          const lockedProds = await tx
            .select()
            .from(products)
            .where(eq(products.id, item.productId))
            .for('update');
          if (lockedProds.length === 0) continue;

          const prod = lockedProds[0];
          const newQty = prod.quantity + item.quantity;

          await tx
            .update(products)
            .set({ quantity: newQty, updatedAt: new Date() })
            .where(eq(products.id, item.productId));

          await tx.insert(stockMovements).values({
            productId: item.productId,
            movementType: 'IN',
            quantity: item.quantity,
            previousQuantity: prod.quantity,
            newQuantity: newQty,
            reason: `Customer cancelled Order ${order.orderNumber}: ${cleanReason}`,
            referenceType: 'ONLINE_ORDER',
            referenceId: order.id,
            referenceCode: order.orderNumber,
            createdBy: null,
          });
        }

        if (order.couponCode) {
          await tx
            .update(coupons)
            .set({
              usedCount: sql`greatest(0, ${coupons.usedCount} - 1)`,
              updatedAt: new Date(),
            })
            .where(ilike(coupons.code, order.couponCode));
        }
      }

      const nextCancelPaymentStatus = order.paymentStatus === 'paid' ? 'refunded' : order.paymentStatus;

      const [updated] = await tx
        .update(onlineOrders)
        .set({
          orderStatus: 'Cancelled',
          paymentStatus: nextCancelPaymentStatus,
          shippingStatus: 'Cancelled',
          stockReserved: false,
          cancellationRequested: false,
          cancellationReason: cleanReason,
          cancelledAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(onlineOrders.id, order.id))
        .returning();

      await tx.insert(onlineOrderStatusHistory).values({
        orderId: order.id,
        previousStatus: order.orderStatus,
        newStatus: 'Cancelled',
        previousPaymentStatus: order.paymentStatus,
        newPaymentStatus: nextCancelPaymentStatus,
        changedByType: 'customer',
        changedById: customerId,
        note:
          nextCancelPaymentStatus === 'refunded'
            ? `Cancelled by customer (payment refunded): ${cleanReason}`
            : `Cancelled by customer: ${cleanReason}`,
      });

      return updated;
    }

    // Confirmed orders record a cancellation request for admin confirmation
    if (order.cancellationRequested) {
      throw new AppError('Cancellation request has already been submitted for this order.', 400);
    }

    const [updated] = await tx
      .update(onlineOrders)
      .set({
        cancellationRequested: true,
        cancellationReason: cleanReason,
        updatedAt: new Date(),
      })
      .where(eq(onlineOrders.id, order.id))
      .returning();

    await tx.insert(onlineOrderStatusHistory).values({
      orderId: order.id,
      previousStatus: order.orderStatus,
      newStatus: order.orderStatus,
      previousPaymentStatus: order.paymentStatus,
      newPaymentStatus: order.paymentStatus,
      changedByType: 'customer',
      changedById: customerId,
      note: `Customer requested cancellation: ${cleanReason}`,
    });

    return updated;
  });
}

// --- Admin Online Order Management ---
export async function listAdminOnlineOrders(params: {
  search?: string;
  status?: string;
  paymentStatus?: string;
  deliveryType?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 15));
  const offset = (page - 1) * limit;

  const conditions = [];
  const search = (params.search || '').trim();
  if (search) {
    conditions.push(
      or(
        ilike(onlineOrders.orderNumber, `%${search}%`),
        ilike(onlineOrders.customerName, `%${search}%`),
        ilike(onlineOrders.customerPhone, `%${search}%`),
        ilike(onlineOrders.city, `%${search}%`)
      )
    );
  }
  if (params.status && params.status !== 'all') {
    conditions.push(eq(onlineOrders.orderStatus, params.status));
  }
  if (params.paymentStatus && params.paymentStatus !== 'all') {
    conditions.push(eq(onlineOrders.paymentStatus, params.paymentStatus));
  }
  if (params.deliveryType && params.deliveryType !== 'all') {
    conditions.push(eq(onlineOrders.deliveryType, params.deliveryType));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[{ total }], items, [paymentSummary]] = await Promise.all([
    db.select({ total: count() }).from(onlineOrders).where(whereClause),
    db
      .select({
        id: onlineOrders.id,
        orderNumber: onlineOrders.orderNumber,
        customerId: onlineOrders.customerId,
        customerName: onlineOrders.customerName,
        customerPhone: onlineOrders.customerPhone,
        customerEmail: onlineOrders.customerEmail,
        city: onlineOrders.city,
        deliveryAddress: onlineOrders.deliveryAddress,
        deliveryType: onlineOrders.deliveryType,
        courierName: onlineOrders.courierName,
        trackingNumber: onlineOrders.trackingNumber,
        shippingStatus: onlineOrders.shippingStatus,
        paymentMethod: onlineOrders.paymentMethod,
        paymentStatus: onlineOrders.paymentStatus,
        paymentProvider: onlineOrders.paymentProvider,
        orderStatus: onlineOrders.orderStatus,
        subtotal: onlineOrders.subtotal,
        deliveryCharge: onlineOrders.deliveryCharge,
        discountAmount: onlineOrders.discountAmount,
        couponCode: onlineOrders.couponCode,
        totalAmount: onlineOrders.totalAmount,
        stockReserved: onlineOrders.stockReserved,
        returnApproved: onlineOrders.returnApproved,
        returnReceived: onlineOrders.returnReceived,
        cancellationRequested: onlineOrders.cancellationRequested,
        cancellationReason: onlineOrders.cancellationReason,
        createdAt: onlineOrders.createdAt,
        itemCount: sql<number>`cast(count(${onlineOrderItems.id}) as int)`,
        totalUnits: sql<number>`cast(coalesce(sum(${onlineOrderItems.quantity}), 0) as int)`,
      })
      .from(onlineOrders)
      .leftJoin(onlineOrderItems, eq(onlineOrderItems.orderId, onlineOrders.id))
      .where(whereClause)
      .groupBy(onlineOrders.id)
      .orderBy(desc(onlineOrders.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({
        unpaidCount: sql<number>`cast(count(case when ${onlineOrders.paymentStatus} in ('unpaid', 'PENDING_VERIFICATION', 'rejected') and ${onlineOrders.orderStatus} not in ('Cancelled', 'Rejected', 'Returned') then 1 end) as int)`,
        unpaidAmount: sql<string>`coalesce(sum(case when ${onlineOrders.paymentStatus} in ('unpaid', 'PENDING_VERIFICATION', 'rejected') and ${onlineOrders.orderStatus} not in ('Cancelled', 'Rejected', 'Returned') then ${onlineOrders.totalAmount} else 0 end), 0)::text`,
        pendingVerificationCount: sql<number>`cast(count(case when ${onlineOrders.paymentStatus} = 'PENDING_VERIFICATION' and ${onlineOrders.orderStatus} not in ('Cancelled', 'Rejected', 'Returned') then 1 end) as int)`,
        pendingVerificationAmount: sql<string>`coalesce(sum(case when ${onlineOrders.paymentStatus} = 'PENDING_VERIFICATION' and ${onlineOrders.orderStatus} not in ('Cancelled', 'Rejected', 'Returned') then ${onlineOrders.totalAmount} else 0 end), 0)::text`,
        rejectedCount: sql<number>`cast(count(case when ${onlineOrders.paymentStatus} = 'rejected' then 1 end) as int)`,
        paidCount: sql<number>`cast(count(case when ${onlineOrders.paymentStatus} = 'paid' then 1 end) as int)`,
        paidAmount: sql<string>`coalesce(sum(case when ${onlineOrders.paymentStatus} = 'paid' then ${onlineOrders.totalAmount} else 0 end), 0)::text`,
        refundedCount: sql<number>`cast(count(case when ${onlineOrders.paymentStatus} = 'refunded' then 1 end) as int)`,
      })
      .from(onlineOrders),
  ]);

  return {
    items,
    total: Number(total),
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(Number(total) / limit)),
    paymentSummary: {
      unpaidCount: Number(paymentSummary?.unpaidCount || 0),
      unpaidAmount: Number(paymentSummary?.unpaidAmount || 0),
      pendingVerificationCount: Number(paymentSummary?.pendingVerificationCount || 0),
      pendingVerificationAmount: Number(paymentSummary?.pendingVerificationAmount || 0),
      rejectedCount: Number(paymentSummary?.rejectedCount || 0),
      paidCount: Number(paymentSummary?.paidCount || 0),
      paidAmount: Number(paymentSummary?.paidAmount || 0),
      refundedCount: Number(paymentSummary?.refundedCount || 0),
    },
  };
}

export async function getAdminOnlineOrderDetail(orderId: string) {
  const rows = await db
    .select()
    .from(onlineOrders)
    .where(eq(onlineOrders.id, orderId))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError('Online order not found.', 404);
  }

  const [items, history, receiptRows, businessRows] = await Promise.all([
    db.select().from(onlineOrderItems).where(eq(onlineOrderItems.orderId, orderId)),
    db
      .select()
      .from(onlineOrderStatusHistory)
      .where(eq(onlineOrderStatusHistory.orderId, orderId))
      .orderBy(asc(onlineOrderStatusHistory.createdAt)),
    db
      .select()
      .from(paymentReceipts)
      .where(eq(paymentReceipts.orderId, orderId))
      .orderBy(desc(paymentReceipts.uploadedAt)),
    db
      .select({
        businessName: adminProfiles.businessName,
        businessAddress: adminProfiles.businessAddress,
        city: adminProfiles.city,
        country: adminProfiles.country,
        businessPhone: adminProfiles.businessPhone,
        currency: adminProfiles.currency,
        email: adminProfiles.email,
      })
      .from(adminProfiles)
      .limit(1),
  ]);

  return {
    ...rows[0],
    items,
    history,
    paymentReceipts: receiptRows.map((r) => toReceiptDto(r, 'admin')),
    business: businessRows[0] || {
      businessName: 'StockPilot General Store',
      businessAddress: 'Main Circular Road, Farid Town',
      city: 'Sahiwal',
      country: 'Pakistan',
      businessPhone: '03079800829',
      currency: 'PKR',
      email: '',
    },
  };
}

export async function updateAdminOnlineOrderStatus(
  orderId: string,
  data: {
    orderStatus: OnlineOrderStatus;
    paymentStatus?: 'unpaid' | 'PENDING_VERIFICATION' | 'paid' | 'rejected' | 'refunded';
    paymentProviderReference?: string;
    courierName?: string;
    trackingNumber?: string;
    shippingStatus?: string;
    internalNotes?: string;
    returnApproved?: boolean;
    returnReceived?: boolean;
    statusNote?: string;
  },
  adminId: string
) {
  try {
    return await db.transaction(async (tx) => {
      const orderRows = await tx
        .select()
        .from(onlineOrders)
        .where(eq(onlineOrders.id, orderId))
        .for('update');

      if (orderRows.length === 0) {
        throw new AppError('Online order not found.', 404);
      }

      const order = orderRows[0];
      const currentStatus = order.orderStatus as OnlineOrderStatus;
      const nextStatus = data.orderStatus;

      // 1. Validate strict state transition
      const allowedNext = ALLOWED_ORDER_TRANSITIONS[currentStatus];
      if (!allowedNext || !allowedNext.has(nextStatus)) {
        throw new AppError(
          `Invalid order status transition from "${currentStatus}" to "${nextStatus}".`,
          400
        );
      }

      // 2. Validate courier / tracking on dispatch
      const nextCourier =
        data.courierName !== undefined ? data.courierName.trim() : order.courierName;
      const nextTracking =
        data.trackingNumber !== undefined ? data.trackingNumber.trim() : order.trackingNumber;

      if (nextStatus === 'Shipped' || nextStatus === 'Out for Delivery') {
        if (!nextCourier) {
          throw new AppError('Courier or rider name is required before dispatching an order.', 400);
        }
        if (order.deliveryType === 'nationwide' && nextStatus === 'Shipped' && !nextTracking) {
          throw new AppError(
            'Courier tracking number is required before marking a nationwide order as Shipped.',
            400
          );
        }
      }

      // 3. Validate payment transitions (protect unpaid/pending/paid/rejected separation)
      const nextPaymentStatus =
        data.paymentStatus ??
        (order.paymentStatus === 'paid' && (nextStatus === 'Cancelled' || nextStatus === 'Rejected')
          ? 'refunded'
          : (order.paymentStatus as
              | 'unpaid'
              | 'PENDING_VERIFICATION'
              | 'paid'
              | 'rejected'
              | 'refunded'));
      if (nextPaymentStatus === 'paid' && (nextStatus === 'Cancelled' || nextStatus === 'Rejected')) {
        throw new AppError(
          'Cancelled or rejected orders cannot remain Paid — select Refunded.',
          400
        );
      }
      if (
        nextPaymentStatus === 'refunded' &&
        (order.paymentStatus === 'unpaid' ||
          order.paymentStatus === 'PENDING_VERIFICATION' ||
          order.paymentStatus === 'rejected')
      ) {
        throw new AppError('Only verified paid orders can be marked as refunded.', 400);
      }
      if (
        order.paymentMethod === 'Bank Transfer' &&
        nextPaymentStatus !== order.paymentStatus &&
        (nextPaymentStatus === 'paid' || nextPaymentStatus === 'rejected')
      ) {
        throw new AppError(
          'Use the Bank Transfer Receipt Verification panel to approve or reject Bank Transfer payments.',
          400
        );
      }
      if (
        order.paymentMethod === 'COD' &&
        nextPaymentStatus === 'paid' &&
        order.paymentStatus !== 'paid' &&
        nextStatus !== 'Out for Delivery' &&
        nextStatus !== 'Delivered' &&
        nextStatus !== 'Returned'
      ) {
        throw new AppError(
          'Cash on Delivery orders can only be marked paid upon Out for Delivery / Delivered cash collection.',
          400
        );
      }

      // 4. Validate return approval & physical receipt before restocking
      let nextReturnApproved = order.returnApproved;
      let nextReturnApprovedAt = order.returnApprovedAt;
      let nextReturnReceived = order.returnReceived;
      let nextReturnReceivedAt = order.returnReceivedAt;

      if (nextStatus === 'Returned') {
        nextReturnApproved = data.returnApproved ?? order.returnApproved;
        nextReturnReceived = data.returnReceived ?? order.returnReceived;

        if (!nextReturnApproved) {
          throw new AppError(
            'Authorized return approval is required before setting order status to Returned.',
            400
          );
        }
        if (nextReturnReceived && !nextReturnApproved) {
          throw new AppError('Return must be approved before confirming physical receipt.', 400);
        }
        if (nextReturnApproved && !nextReturnApprovedAt) {
          nextReturnApprovedAt = new Date();
        }
        if (nextReturnReceived && !nextReturnReceivedAt) {
          nextReturnReceivedAt = new Date();
        }
      }

      let nextStockReserved = order.stockReserved;
      const shouldRestoreImmediate = TERMINAL_NO_RESTOCK_WAIT_STATUSES.has(nextStatus) && order.stockReserved;
      const shouldRestoreReturn =
        nextStatus === 'Returned' && nextReturnApproved && nextReturnReceived && order.stockReserved;

      if (shouldRestoreImmediate || shouldRestoreReturn) {
        const items = await tx
          .select()
          .from(onlineOrderItems)
          .where(eq(onlineOrderItems.orderId, order.id))
          .orderBy(asc(onlineOrderItems.productId));

        for (const item of items) {
          const lockedProds = await tx
            .select()
            .from(products)
            .where(eq(products.id, item.productId))
            .for('update');
          if (lockedProds.length === 0) continue;

          const prod = lockedProds[0];
          const newQty = prod.quantity + item.quantity;

          await tx
            .update(products)
            .set({ quantity: newQty, updatedAt: new Date() })
            .where(eq(products.id, item.productId));

          await tx.insert(stockMovements).values({
            productId: item.productId,
            movementType: 'IN',
            quantity: item.quantity,
            previousQuantity: prod.quantity,
            newQuantity: newQty,
            reason:
              nextStatus === 'Returned'
                ? `Approved return physically received for Order ${order.orderNumber} — stock restored`
                : `Order ${order.orderNumber} ${nextStatus} — stock restored`,
            referenceType: 'ONLINE_ORDER',
            referenceId: order.id,
            referenceCode: order.orderNumber,
            createdBy: adminId,
          });
        }

        if (shouldRestoreImmediate && order.couponCode) {
          await tx
            .update(coupons)
            .set({
              usedCount: sql`greatest(0, ${coupons.usedCount} - 1)`,
              updatedAt: new Date(),
            })
            .where(ilike(coupons.code, order.couponCode));
        }

        nextStockReserved = false;
      }

      const defaultShippingStatus =
        nextStatus === 'Delivered'
          ? 'Delivered'
          : nextStatus === 'Out for Delivery'
            ? 'Out for Delivery'
            : nextStatus === 'Shipped'
              ? 'In Transit'
              : nextStatus === 'Cancelled' || nextStatus === 'Rejected'
                ? 'Cancelled'
                : nextStatus === 'Returned'
                  ? nextReturnReceived
                    ? 'Returned & Received'
                    : 'Return Approved (In Transit)'
                  : order.shippingStatus;

      const nextProviderRef =
        data.paymentProviderReference !== undefined
          ? data.paymentProviderReference.trim()
          : order.paymentProviderReference;

      const paymentVerifiedAt =
        nextPaymentStatus !== order.paymentStatus &&
        (nextPaymentStatus === 'paid' || nextPaymentStatus === 'refunded')
          ? new Date()
          : order.paymentVerifiedAt;

      const isReleased = nextStatus === 'Cancelled' || nextStatus === 'Rejected' || nextStatus === 'Returned';

      const [updated] = await tx
        .update(onlineOrders)
        .set({
          orderStatus: nextStatus,
          paymentStatus: nextPaymentStatus,
          paymentProviderReference: nextProviderRef,
          paymentVerifiedAt,
          courierName: nextCourier,
          trackingNumber: nextTracking,
          shippingStatus:
            data.shippingStatus !== undefined && data.shippingStatus.trim()
              ? data.shippingStatus.trim()
              : defaultShippingStatus,
          internalNotes:
            data.internalNotes !== undefined ? data.internalNotes.trim() : order.internalNotes,
          stockReserved: nextStockReserved,
          returnApproved: nextReturnApproved,
          returnApprovedAt: nextReturnApprovedAt,
          returnReceived: nextReturnReceived,
          returnReceivedAt: nextReturnReceivedAt,
          cancellationRequested: isReleased ? false : order.cancellationRequested,
          confirmedAt:
            nextStatus === 'Confirmed' && !order.confirmedAt ? new Date() : order.confirmedAt,
          deliveredAt:
            nextStatus === 'Delivered' && !order.deliveredAt ? new Date() : order.deliveredAt,
          cancelledAt:
            (nextStatus === 'Cancelled' || nextStatus === 'Rejected') && !order.cancelledAt
              ? new Date()
              : order.cancelledAt,
          updatedAt: new Date(),
        })
        .where(eq(onlineOrders.id, order.id))
        .returning();

      const noteParts: string[] = [];
      if (data.statusNote?.trim()) noteParts.push(data.statusNote.trim());
      if (currentStatus !== nextStatus) noteParts.push(`Status: ${currentStatus} -> ${nextStatus}`);
      if (order.paymentStatus !== nextPaymentStatus) {
        noteParts.push(`Payment: ${order.paymentStatus} -> ${nextPaymentStatus}`);
      }
      if (nextStatus === 'Returned' && !nextReturnReceived) {
        noteParts.push('Return approved; awaiting physical parcel receipt before restocking.');
      } else if (shouldRestoreReturn) {
        noteParts.push('Physical return received & verified; stock restored once.');
      }

      await tx.insert(onlineOrderStatusHistory).values({
        orderId: order.id,
        previousStatus: currentStatus,
        newStatus: nextStatus,
        previousPaymentStatus: order.paymentStatus,
        newPaymentStatus: nextPaymentStatus,
        changedByType: 'admin',
        changedById: adminId,
        note: noteParts.join(' · ') || 'Order details updated by administrator.',
      });

      return updated;
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateAdminOnlineOrderStatus error:', error);
    throw new AppError('Failed to update online order status.', 500, { cause: error });
  }
}

export async function processPaymentGatewayWebhook(
  provider: string,
  payload: Record<string, unknown>,
  signatureHeader?: string
) {
  const adapter = getGatewayAdapter(provider.toLowerCase());
  if (!adapter) {
    throw new AppError(`Unsupported payment gateway provider: ${provider}`, 400);
  }
  if (!adapter.isConfigured()) {
    throw new AppError(
      `${provider} gateway webhook cannot verify transactions until merchant credentials are configured.`,
      503
    );
  }

  const verification = adapter.verifyWebhook(payload, signatureHeader);
  if (!verification.valid) {
    throw new AppError('Invalid gateway webhook signature.', 401);
  }

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(onlineOrders)
      .where(eq(onlineOrders.orderNumber, verification.orderNumber))
      .for('update');

    if (rows.length === 0) {
      throw new AppError('Referenced order was not found.', 404);
    }

    const order = rows[0];
    if (order.paymentStatus === 'paid') {
      return { acknowledged: true, alreadyPaid: true, orderNumber: order.orderNumber };
    }

    if (!verification.settled) {
      await tx.insert(onlineOrderStatusHistory).values({
        orderId: order.id,
        previousStatus: order.orderStatus,
        newStatus: order.orderStatus,
        previousPaymentStatus: order.paymentStatus,
        newPaymentStatus: order.paymentStatus,
        changedByType: 'gateway',
        changedById: null,
        note: `${provider} callback received without settlement (Ref: ${verification.providerReference}).`,
      });
      return { acknowledged: true, settled: false, orderNumber: order.orderNumber };
    }

    if (Math.abs(Number(order.totalAmount) - verification.amountPkr) > 0.01) {
      throw new AppError('Gateway settlement amount mismatch.', 400);
    }

    await tx
      .update(onlineOrders)
      .set({
        paymentStatus: 'paid',
        paymentProvider: provider.toLowerCase(),
        paymentProviderReference: verification.providerReference,
        paymentVerifiedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(onlineOrders.id, order.id));

    await tx.insert(onlineOrderStatusHistory).values({
      orderId: order.id,
      previousStatus: order.orderStatus,
      newStatus: order.orderStatus,
      previousPaymentStatus: order.paymentStatus,
      newPaymentStatus: 'paid',
      changedByType: 'gateway',
      changedById: null,
      note: `${provider} payment verified via signed webhook (Ref: ${verification.providerReference}).`,
    });

    return { acknowledged: true, settled: true, orderNumber: order.orderNumber };
  });
}
