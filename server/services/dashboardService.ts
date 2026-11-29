import { count, desc, eq, gte, lte, gt, and, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  categories,
  products,
  purchases,
  saleItems,
  sales,
  suppliers,
} from '../../src/db/schema.ts';
import { AppError } from '../utils/errors.ts';

function getKarachiParts(date: Date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? date.getFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? date.getMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? date.getDate());
  return { year, month, day };
}

export async function getDashboardSummary() {
  try {
    const now = new Date();
    const pkt = getKarachiParts(now);
    const pad = (n: number) => String(n).padStart(2, '0');
    const startOfToday = new Date(`${pkt.year}-${pad(pkt.month)}-${pad(pkt.day)}T00:00:00+05:00`);
    const startOfMonth = new Date(`${pkt.year}-${pad(pkt.month)}-01T00:00:00+05:00`);
    const sixMonthsStart = new Date(Date.UTC(pkt.year, pkt.month - 1 - 5, 1));
    const sixMonthsAgo = new Date(
      `${sixMonthsStart.getUTCFullYear()}-${pad(sixMonthsStart.getUTCMonth() + 1)}-01T00:00:00+05:00`
    );

    const [
      [{ totalProducts }],
      [{ totalCategories }],
      [{ totalSuppliers }],
      [todaySalesAgg],
      [monthlyRevenueAgg],
      [totalPurchasesAgg],
      [{ lowStockCount }],
      [{ outOfStockCount }],
    ] = await Promise.all([
      db.select({ totalProducts: count() }).from(products),
      db.select({ totalCategories: count() }).from(categories),
      db.select({ totalSuppliers: count() }).from(suppliers),
      db
        .select({
          amount: sql<string>`coalesce(sum(${sales.totalAmount}), 0)::text`,
          count: sql<number>`cast(count(${sales.id}) as int)`,
        })
        .from(sales)
        .where(gte(sales.saleDate, startOfToday)),
      db
        .select({
          amount: sql<string>`coalesce(sum(${sales.totalAmount}), 0)::text`,
          count: sql<number>`cast(count(${sales.id}) as int)`,
        })
        .from(sales)
        .where(gte(sales.saleDate, startOfMonth)),
      db
        .select({
          amount: sql<string>`coalesce(sum(${purchases.totalAmount}), 0)::text`,
          count: sql<number>`cast(count(${purchases.id}) as int)`,
        })
        .from(purchases),
      db
        .select({ lowStockCount: count() })
        .from(products)
        .where(and(gt(products.quantity, 0), lte(products.quantity, products.minStockLevel))),
      db.select({ outOfStockCount: count() }).from(products).where(eq(products.quantity, 0)),
    ]);

    const recentSales = await db
      .select({
        id: sales.id,
        invoiceNumber: sales.invoiceNumber,
        customerName: sales.customerName,
        saleDate: sales.saleDate,
        totalAmount: sales.totalAmount,
        paymentMethod: sales.paymentMethod,
      })
      .from(sales)
      .orderBy(desc(sales.saleDate), desc(sales.createdAt))
      .limit(6);

    const recentPurchases = await db
      .select({
        id: purchases.id,
        purchaseNumber: purchases.purchaseNumber,
        supplierName: suppliers.name,
        purchaseDate: purchases.purchaseDate,
        totalAmount: purchases.totalAmount,
        paymentStatus: purchases.paymentStatus,
      })
      .from(purchases)
      .innerJoin(suppliers, eq(purchases.supplierId, suppliers.id))
      .orderBy(desc(purchases.purchaseDate), desc(purchases.createdAt))
      .limit(6);

    const lowStockAlerts = await db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        categoryName: categories.name,
        quantity: products.quantity,
        minStockLevel: products.minStockLevel,
        sellingPrice: products.sellingPrice,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(lte(products.quantity, products.minStockLevel))
      .orderBy(products.quantity, products.name)
      .limit(10);

    const topSellingProducts = await db
      .select({
        productId: products.id,
        name: products.name,
        sku: products.sku,
        categoryName: categories.name,
        unitsSold: sql<number>`cast(coalesce(sum(${saleItems.quantity}), 0) as int)`,
        revenue: sql<string>`coalesce(sum(${saleItems.lineTotal}), 0)::text`,
        currentStock: products.quantity,
      })
      .from(saleItems)
      .innerJoin(products, eq(saleItems.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .groupBy(products.id, categories.name)
      .orderBy(desc(sql`sum(${saleItems.quantity})`))
      .limit(6);

    // Fetch 6-month sales & purchase series for charts
    const salesWindow = await db
      .select({
        saleDate: sales.saleDate,
        totalAmount: sales.totalAmount,
      })
      .from(sales)
      .where(gte(sales.saleDate, sixMonthsAgo));

    const purchasesWindow = await db
      .select({
        purchaseDate: purchases.purchaseDate,
        totalAmount: purchases.totalAmount,
      })
      .from(purchases)
      .where(gte(purchases.purchaseDate, sixMonthsAgo));

    const monthBuckets = new Map<string, { month: string; sales: number; purchases: number }>();
    for (let i = 5; i >= 0; i--) {
      const ref = new Date(Date.UTC(pkt.year, pkt.month - 1 - i, 15));
      const key = `${ref.getUTCFullYear()}-${pad(ref.getUTCMonth() + 1)}`;
      const label = ref.toLocaleDateString('en-PK', {
        timeZone: 'Asia/Karachi',
        month: 'short',
        year: '2-digit',
      });
      monthBuckets.set(key, { month: label, sales: 0, purchases: 0 });
    }

    for (const s of salesWindow) {
      const sp = getKarachiParts(new Date(s.saleDate));
      const key = `${sp.year}-${pad(sp.month)}`;
      const bucket = monthBuckets.get(key);
      if (bucket) bucket.sales = Number((bucket.sales + Number(s.totalAmount)).toFixed(2));
    }

    for (const p of purchasesWindow) {
      const pp = getKarachiParts(new Date(p.purchaseDate));
      const key = `${pp.year}-${pad(pp.month)}`;
      const bucket = monthBuckets.get(key);
      if (bucket) bucket.purchases = Number((bucket.purchases + Number(p.totalAmount)).toFixed(2));
    }

    const categoryInventory = await db
      .select({
        categoryId: categories.id,
        name: categories.name,
        productCount: sql<number>`cast(count(${products.id}) as int)`,
        totalUnits: sql<number>`cast(coalesce(sum(${products.quantity}), 0) as int)`,
        stockValue: sql<string>`coalesce(sum(${products.quantity} * ${products.sellingPrice}), 0)::text`,
      })
      .from(categories)
      .leftJoin(products, eq(products.categoryId, categories.id))
      .groupBy(categories.id)
      .orderBy(desc(sql`coalesce(sum(${products.quantity}), 0)`));

    return {
      kpis: {
        totalProducts: Number(totalProducts),
        totalCategories: Number(totalCategories),
        totalSuppliers: Number(totalSuppliers),
        todaySales: Number(todaySalesAgg?.amount || 0),
        todaySalesCount: Number(todaySalesAgg?.count || 0),
        monthlyRevenue: Number(monthlyRevenueAgg?.amount || 0),
        monthlySalesCount: Number(monthlyRevenueAgg?.count || 0),
        totalPurchases: Number(totalPurchasesAgg?.amount || 0),
        totalPurchasesCount: Number(totalPurchasesAgg?.count || 0),
        lowStockProducts: Number(lowStockCount),
        outOfStockProducts: Number(outOfStockCount),
      },
      monthlySeries: Array.from(monthBuckets.values()),
      categoryInventory: categoryInventory.map((c) => ({
        ...c,
        stockValue: Number(c.stockValue),
      })),
      topSellingProducts: topSellingProducts.map((p) => ({
        ...p,
        revenue: Number(p.revenue),
      })),
      recentSales,
      recentPurchases,
      lowStockAlerts,
    };
  } catch (error) {
    console.error('getDashboardSummary error:', error);
    throw new AppError('Failed to load dashboard analytics.', 500, { cause: error });
  }
}
