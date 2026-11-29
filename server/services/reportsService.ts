import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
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

export type ReportPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly';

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

export async function getReportsData(params: {
  period?: ReportPeriod;
  from?: string;
  to?: string;
}) {
  try {
    const period: ReportPeriod = params.period || 'monthly';
    const now = new Date();
    const pkt = getKarachiParts(now);
    const pad = (n: number) => String(n).padStart(2, '0');
    let fromDate: Date;
    let toDate: Date;

    if (params.from && !Number.isNaN(new Date(params.from).getTime())) {
      fromDate = new Date(`${params.from.slice(0, 10)}T00:00:00+05:00`);
    } else {
      if (period === 'daily') {
        const d = new Date(Date.UTC(pkt.year, pkt.month - 1, pkt.day - 13));
        fromDate = new Date(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T00:00:00+05:00`);
      } else if (period === 'weekly') {
        const d = new Date(Date.UTC(pkt.year, pkt.month - 1, pkt.day - 7 * 11));
        fromDate = new Date(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T00:00:00+05:00`);
      } else if (period === 'yearly') {
        fromDate = new Date(`${pkt.year - 3}-01-01T00:00:00+05:00`);
      } else {
        const d = new Date(Date.UTC(pkt.year, pkt.month - 1 - 11, 1));
        fromDate = new Date(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-01T00:00:00+05:00`);
      }
    }

    if (params.to && !Number.isNaN(new Date(params.to).getTime())) {
      toDate = new Date(`${params.to.slice(0, 10)}T23:59:59.999+05:00`);
    } else {
      toDate = new Date(`${pkt.year}-${pad(pkt.month)}-${pad(pkt.day)}T23:59:59.999+05:00`);
    }

    const salesRows = await db
      .select({
        id: sales.id,
        invoiceNumber: sales.invoiceNumber,
        customerName: sales.customerName,
        saleDate: sales.saleDate,
        subtotal: sales.subtotal,
        discount: sales.discount,
        taxRate: sales.taxRate,
        taxAmount: sales.taxAmount,
        totalAmount: sales.totalAmount,
        paymentMethod: sales.paymentMethod,
      })
      .from(sales)
      .where(and(gte(sales.saleDate, fromDate), lte(sales.saleDate, toDate)))
      .orderBy(desc(sales.saleDate));

    const purchaseRows = await db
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
      .where(and(gte(purchases.purchaseDate, fromDate), lte(purchases.purchaseDate, toDate)))
      .orderBy(desc(purchases.purchaseDate));

    const totalRevenue = salesRows.reduce((s, r) => s + Number(r.totalAmount), 0);
    const totalDiscounts = salesRows.reduce((s, r) => s + Number(r.discount), 0);
    const totalPurchaseSpend = purchaseRows.reduce((s, r) => s + Number(r.totalAmount), 0);
    const grossMarginEstimate = totalRevenue - totalPurchaseSpend;

    // Build trend buckets based on period
    const buckets = new Map<string, { label: string; revenue: number; purchases: number; orders: number }>();

    const getBucketInfo = (dt: Date): { key: string; label: string } => {
      const p = getKarachiParts(dt);
      if (period === 'daily') {
        const key = `${p.year}-${pad(p.month)}-${pad(p.day)}`;
        const label = `${pad(p.day)}-${pad(p.month)}`;
        return { key, label };
      }
      if (period === 'weekly') {
        const utc = new Date(Date.UTC(p.year, p.month - 1, p.day));
        const day = utc.getUTCDay();
        utc.setUTCDate(utc.getUTCDate() - day);
        const key = utc.toISOString().slice(0, 10);
        const label = `Wk ${String(utc.getUTCDate()).padStart(2, '0')}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}`;
        return { key, label };
      }
      if (period === 'yearly') {
        const key = String(p.year);
        return { key, label: key };
      }
      const key = `${p.year}-${pad(p.month)}`;
      const label = new Date(Date.UTC(p.year, p.month - 1, 15)).toLocaleDateString('en-PK', {
        timeZone: 'Asia/Karachi',
        month: 'short',
        year: '2-digit',
      });
      return { key, label };
    };

    for (const s of salesRows) {
      const { key, label } = getBucketInfo(new Date(s.saleDate));
      const existing = buckets.get(key) || { label, revenue: 0, purchases: 0, orders: 0 };
      existing.revenue = Number((existing.revenue + Number(s.totalAmount)).toFixed(2));
      existing.orders += 1;
      buckets.set(key, existing);
    }

    for (const p of purchaseRows) {
      const { key, label } = getBucketInfo(new Date(p.purchaseDate));
      const existing = buckets.get(key) || { label, revenue: 0, purchases: 0, orders: 0 };
      existing.purchases = Number((existing.purchases + Number(p.totalAmount)).toFixed(2));
      buckets.set(key, existing);
    }

    const trendSeries = Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, val]) => val);

    const bestSelling = await db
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
      .innerJoin(sales, eq(saleItems.saleId, sales.id))
      .innerJoin(products, eq(saleItems.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(and(gte(sales.saleDate, fromDate), lte(sales.saleDate, toDate)))
      .groupBy(products.id, categories.name)
      .orderBy(desc(sql`sum(${saleItems.quantity})`))
      .limit(10);

    const categoryBreakdown = await db
      .select({
        categoryId: categories.id,
        categoryName: categories.name,
        productCount: sql<number>`cast(count(distinct ${products.id}) as int)`,
        stockUnits: sql<number>`cast(coalesce(sum(${products.quantity}), 0) as int)`,
        inventoryCostValue: sql<string>`coalesce(sum(${products.quantity} * ${products.purchasePrice}), 0)::text`,
        inventoryRetailValue: sql<string>`coalesce(sum(${products.quantity} * ${products.sellingPrice}), 0)::text`,
      })
      .from(categories)
      .leftJoin(products, eq(products.categoryId, categories.id))
      .groupBy(categories.id)
      .orderBy(desc(sql`coalesce(sum(${products.quantity} * ${products.sellingPrice}), 0)`));

    const lowStockReport = await db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        categoryName: categories.name,
        quantity: products.quantity,
        minStockLevel: products.minStockLevel,
        purchasePrice: products.purchasePrice,
        sellingPrice: products.sellingPrice,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(lte(products.quantity, products.minStockLevel))
      .orderBy(products.quantity, products.name);

    const paymentBreakdownMap = new Map<string, { method: string; count: number; total: number }>();
    for (const s of salesRows) {
      const cur = paymentBreakdownMap.get(s.paymentMethod) || {
        method: s.paymentMethod,
        count: 0,
        total: 0,
      };
      cur.count += 1;
      cur.total = Number((cur.total + Number(s.totalAmount)).toFixed(2));
      paymentBreakdownMap.set(s.paymentMethod, cur);
    }

    return {
      period,
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
      summary: {
        totalRevenue: Number(totalRevenue.toFixed(2)),
        totalDiscounts: Number(totalDiscounts.toFixed(2)),
        salesCount: salesRows.length,
        averageOrderValue: salesRows.length > 0 ? Number((totalRevenue / salesRows.length).toFixed(2)) : 0,
        totalPurchaseSpend: Number(totalPurchaseSpend.toFixed(2)),
        purchaseCount: purchaseRows.length,
        netCashflow: Number(grossMarginEstimate.toFixed(2)),
      },
      trendSeries,
      bestSelling: bestSelling.map((b) => ({
        ...b,
        revenue: Number(b.revenue),
      })),
      categoryBreakdown: categoryBreakdown.map((c) => ({
        ...c,
        inventoryCostValue: Number(c.inventoryCostValue),
        inventoryRetailValue: Number(c.inventoryRetailValue),
      })),
      paymentBreakdown: Array.from(paymentBreakdownMap.values()),
      lowStockReport,
      recentSales: salesRows.slice(0, 25),
      recentPurchases: purchaseRows.slice(0, 25),
    };
  } catch (error) {
    console.error('getReportsData error:', error);
    throw new AppError('Failed to generate reports.', 500, { cause: error });
  }
}
