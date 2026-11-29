import { and, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  coupons,
  customerAddresses,
  customerProfiles,
  newsletterSubscribers,
  onlineOrders,
  products,
} from '../../src/db/schema.ts';
import { ensureStorefrontSeed } from '../../database/seed/storefrontSeed.ts';
import { AppError } from '../utils/errors.ts';

export async function getAdminStorefrontOverview() {
  await ensureStorefrontSeed();

  const [
    [{ totalSkus }],
    [{ publishedOnline }],
    [{ hiddenFromStore }],
    [{ inactiveProducts }],
    [{ featuredProducts }],
    [{ totalOnlineOrders }],
    [{ pendingOnlineOrders }],
    [{ cancellationRequests }],
    [onlineRevenueAgg],
    [{ totalCustomers }],
    [{ totalSubscribers }],
    [{ activeCoupons }],
    recentOnlineOrders,
  ] = await Promise.all([
    db.select({ totalSkus: count() }).from(products),
    db
      .select({ publishedOnline: count() })
      .from(products)
      .where(and(eq(products.isActive, true), eq(products.showOnOnlineStore, true))),
    db
      .select({ hiddenFromStore: count() })
      .from(products)
      .where(eq(products.showOnOnlineStore, false)),
    db
      .select({ inactiveProducts: count() })
      .from(products)
      .where(eq(products.isActive, false)),
    db
      .select({ featuredProducts: count() })
      .from(products)
      .where(and(eq(products.isActive, true), eq(products.showOnOnlineStore, true), eq(products.isFeatured, true))),
    db.select({ totalOnlineOrders: count() }).from(onlineOrders),
    db
      .select({ pendingOnlineOrders: count() })
      .from(onlineOrders)
      .where(eq(onlineOrders.orderStatus, 'Pending')),
    db
      .select({ cancellationRequests: count() })
      .from(onlineOrders)
      .where(eq(onlineOrders.cancellationRequested, true)),
    db
      .select({
        revenue: sql<string>`coalesce(sum(case when ${onlineOrders.orderStatus} not in ('Cancelled', 'Rejected', 'Returned') then ${onlineOrders.totalAmount} else 0 end), 0)::text`,
      })
      .from(onlineOrders),
    db.select({ totalCustomers: count() }).from(customerProfiles),
    db.select({ totalSubscribers: count() }).from(newsletterSubscribers),
    db.select({ activeCoupons: count() }).from(coupons).where(eq(coupons.isActive, true)),
    db
      .select({
        id: onlineOrders.id,
        orderNumber: onlineOrders.orderNumber,
        customerName: onlineOrders.customerName,
        city: onlineOrders.city,
        totalAmount: onlineOrders.totalAmount,
        orderStatus: onlineOrders.orderStatus,
        paymentStatus: onlineOrders.paymentStatus,
        createdAt: onlineOrders.createdAt,
      })
      .from(onlineOrders)
      .orderBy(desc(onlineOrders.createdAt))
      .limit(6),
  ]);

  return {
    metrics: {
      totalSkus: Number(totalSkus),
      publishedOnline: Number(publishedOnline),
      hiddenFromStore: Number(hiddenFromStore),
      inactiveProducts: Number(inactiveProducts),
      featuredProducts: Number(featuredProducts),
      totalOnlineOrders: Number(totalOnlineOrders),
      pendingOnlineOrders: Number(pendingOnlineOrders),
      cancellationRequests: Number(cancellationRequests),
      onlineRevenue: Number(onlineRevenueAgg?.revenue || 0),
      totalCustomers: Number(totalCustomers),
      totalSubscribers: Number(totalSubscribers),
      activeCoupons: Number(activeCoupons),
    },
    recentOnlineOrders,
  };
}

export async function listAdminCustomers(params: {
  search?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 15));
  const offset = (page - 1) * limit;

  const search = (params.search || '').trim();
  const whereClause = search
    ? or(
        ilike(customerProfiles.fullName, `%${search}%`),
        ilike(customerProfiles.email, `%${search}%`),
        ilike(customerProfiles.phone, `%${search}%`),
        ilike(customerProfiles.defaultCity, `%${search}%`)
      )
    : undefined;

  const [{ total }] = await db
    .select({ total: count() })
    .from(customerProfiles)
    .where(whereClause);

  const rows = await db
    .select({
      id: customerProfiles.id,
      fullName: customerProfiles.fullName,
      email: customerProfiles.email,
      phone: customerProfiles.phone,
      defaultCity: customerProfiles.defaultCity,
      isActive: customerProfiles.isActive,
      createdAt: customerProfiles.createdAt,
      orderCount: sql<number>`cast(count(${onlineOrders.id}) as int)`,
      totalSpend: sql<string>`coalesce(sum(case when ${onlineOrders.orderStatus} not in ('Cancelled', 'Rejected', 'Returned') then ${onlineOrders.totalAmount} else 0 end), 0)::text`,
      lastOrderAt: sql<Date | null>`max(${onlineOrders.createdAt})`,
    })
    .from(customerProfiles)
    .leftJoin(onlineOrders, eq(onlineOrders.customerId, customerProfiles.id))
    .where(whereClause)
    .groupBy(customerProfiles.id)
    .orderBy(desc(customerProfiles.createdAt))
    .limit(limit)
    .offset(offset);

  return {
    items: rows,
    total: Number(total),
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(Number(total) / limit)),
  };
}

export async function getAdminCustomerDetail(customerId: string) {
  const rows = await db
    .select({
      id: customerProfiles.id,
      fullName: customerProfiles.fullName,
      email: customerProfiles.email,
      phone: customerProfiles.phone,
      defaultCity: customerProfiles.defaultCity,
      isActive: customerProfiles.isActive,
      createdAt: customerProfiles.createdAt,
    })
    .from(customerProfiles)
    .where(eq(customerProfiles.id, customerId))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError('Customer not found.', 404);
  }

  const [addresses, orders] = await Promise.all([
    db
      .select()
      .from(customerAddresses)
      .where(eq(customerAddresses.customerId, customerId))
      .orderBy(desc(customerAddresses.isDefault)),
    db
      .select()
      .from(onlineOrders)
      .where(eq(onlineOrders.customerId, customerId))
      .orderBy(desc(onlineOrders.createdAt))
      .limit(30),
  ]);

  return {
    ...rows[0],
    addresses,
    orders,
  };
}

export async function toggleCustomerActive(customerId: string) {
  const rows = await db
    .select()
    .from(customerProfiles)
    .where(eq(customerProfiles.id, customerId))
    .limit(1);
  if (rows.length === 0) {
    throw new AppError('Customer not found.', 404);
  }
  const [updated] = await db
    .update(customerProfiles)
    .set({ isActive: !rows[0].isActive, updatedAt: new Date() })
    .where(eq(customerProfiles.id, customerId))
    .returning({
      id: customerProfiles.id,
      fullName: customerProfiles.fullName,
      email: customerProfiles.email,
      isActive: customerProfiles.isActive,
    });
  return updated;
}
