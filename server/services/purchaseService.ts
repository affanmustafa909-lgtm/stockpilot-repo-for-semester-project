import { and, asc, count, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  products,
  purchaseItems,
  purchases,
  stockMovements,
  suppliers,
} from '../../src/db/schema.ts';
import { generatePurchaseCode } from '../utils/codes.ts';
import { AppError } from '../utils/errors.ts';

export type PurchaseSortField =
  | 'purchaseNumber'
  | 'supplierName'
  | 'purchaseDate'
  | 'totalAmount'
  | 'paymentStatus'
  | 'createdAt';

export interface PurchaseQueryParams {
  search?: string;
  supplierId?: string;
  paymentStatus?: string;
  from?: string;
  to?: string;
  sortBy?: PurchaseSortField;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export async function listPurchases(params: PurchaseQueryParams) {
  try {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 15));
    const offset = (page - 1) * limit;

    const conditions = [];
    const search = (params.search || '').trim();
    if (search) {
      conditions.push(
        or(ilike(purchases.purchaseNumber, `%${search}%`), ilike(suppliers.name, `%${search}%`))
      );
    }
    if (params.supplierId && params.supplierId !== 'all') {
      conditions.push(eq(purchases.supplierId, params.supplierId));
    }
    if (params.paymentStatus && params.paymentStatus !== 'all') {
      conditions.push(eq(purchases.paymentStatus, params.paymentStatus));
    }
    if (params.from) {
      const fromDate = new Date(params.from);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(purchases.purchaseDate, fromDate));
      }
    }
    if (params.to) {
      const toDate = new Date(params.to);
      if (!Number.isNaN(toDate.getTime())) {
        toDate.setHours(23, 59, 59, 999);
        conditions.push(lte(purchases.purchaseDate, toDate));
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await db
      .select({ total: count() })
      .from(purchases)
      .innerJoin(suppliers, eq(purchases.supplierId, suppliers.id))
      .where(whereClause);

    const dir = params.sortOrder === 'asc' ? asc : desc;
    const sortBy = params.sortBy || 'purchaseDate';
    const orderByExpr =
      sortBy === 'purchaseNumber'
        ? dir(purchases.purchaseNumber)
        : sortBy === 'supplierName'
          ? dir(suppliers.name)
          : sortBy === 'totalAmount'
            ? dir(purchases.totalAmount)
            : sortBy === 'paymentStatus'
              ? dir(purchases.paymentStatus)
              : sortBy === 'createdAt'
                ? dir(purchases.createdAt)
                : dir(purchases.purchaseDate);

    const rows = await db
      .select({
        id: purchases.id,
        purchaseNumber: purchases.purchaseNumber,
        supplierId: purchases.supplierId,
        supplierName: suppliers.name,
        purchaseDate: purchases.purchaseDate,
        totalAmount: purchases.totalAmount,
        paymentStatus: purchases.paymentStatus,
        notes: purchases.notes,
        stockApplied: purchases.stockApplied,
        createdAt: purchases.createdAt,
        itemCount: sql<number>`cast(count(${purchaseItems.id}) as int)`,
        totalUnits: sql<number>`cast(coalesce(sum(${purchaseItems.quantity}), 0) as int)`,
      })
      .from(purchases)
      .innerJoin(suppliers, eq(purchases.supplierId, suppliers.id))
      .leftJoin(purchaseItems, eq(purchaseItems.purchaseId, purchases.id))
      .where(whereClause)
      .groupBy(purchases.id, suppliers.name)
      .orderBy(orderByExpr, desc(purchases.createdAt))
      .limit(limit)
      .offset(offset);

    return {
      items: rows,
      total: Number(total),
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(Number(total) / limit)),
    };
  } catch (error) {
    console.error('listPurchases error:', error);
    throw new AppError('Failed to load purchases.', 500, { cause: error });
  }
}

export async function getPurchaseDetail(id: string) {
  try {
    const rows = await db
      .select({
        id: purchases.id,
        purchaseNumber: purchases.purchaseNumber,
        supplierId: purchases.supplierId,
        supplierName: suppliers.name,
        supplierContact: suppliers.contactPerson,
        supplierPhone: suppliers.phone,
        supplierEmail: suppliers.email,
        supplierAddress: suppliers.address,
        purchaseDate: purchases.purchaseDate,
        totalAmount: purchases.totalAmount,
        paymentStatus: purchases.paymentStatus,
        notes: purchases.notes,
        stockApplied: purchases.stockApplied,
        createdAt: purchases.createdAt,
        updatedAt: purchases.updatedAt,
      })
      .from(purchases)
      .innerJoin(suppliers, eq(purchases.supplierId, suppliers.id))
      .where(eq(purchases.id, id))
      .limit(1);

    if (rows.length === 0) {
      throw new AppError('Purchase order not found.', 404);
    }

    const items = await db
      .select({
        id: purchaseItems.id,
        productId: purchaseItems.productId,
        productName: products.name,
        sku: products.sku,
        quantity: purchaseItems.quantity,
        unitCost: purchaseItems.unitCost,
        lineTotal: purchaseItems.lineTotal,
      })
      .from(purchaseItems)
      .innerJoin(products, eq(purchaseItems.productId, products.id))
      .where(eq(purchaseItems.purchaseId, id));

    return {
      ...rows[0],
      items,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getPurchaseDetail error:', error);
    throw new AppError('Failed to load purchase order details.', 500, { cause: error });
  }
}

export async function createPurchase(
  data: {
    supplierId: string;
    purchaseDate?: string;
    paymentStatus: 'paid' | 'pending' | 'partial';
    notes: string;
    items: Array<{ productId: string; quantity: number; unitCost: number }>;
  },
  adminId: string
) {
  try {
    return await db.transaction(async (tx) => {
      const supplierRows = await tx
        .select()
        .from(suppliers)
        .where(eq(suppliers.id, data.supplierId))
        .limit(1);
      if (supplierRows.length === 0) {
        throw new AppError('Selected supplier does not exist.', 400);
      }

      const parsedDate = data.purchaseDate ? new Date(data.purchaseDate) : new Date();
      if (Number.isNaN(parsedDate.getTime())) {
        throw new AppError('Invalid purchase date.', 400);
      }

      // Generate unique purchase number
      let purchaseNumber = generatePurchaseCode(parsedDate);
      for (let i = 0; i < 5; i++) {
        const dup = await tx
          .select({ id: purchases.id })
          .from(purchases)
          .where(eq(purchases.purchaseNumber, purchaseNumber))
          .limit(1);
        if (dup.length === 0) break;
        purchaseNumber = generatePurchaseCode(parsedDate);
      }

      let totalAmount = 0;
      const preparedItems: Array<{
        productId: string;
        quantity: number;
        unitCost: number;
        lineTotal: number;
      }> = [];

      for (const item of data.items) {
        const lineTotal = Number((item.quantity * item.unitCost).toFixed(2));
        totalAmount += lineTotal;
        preparedItems.push({
          productId: item.productId,
          quantity: item.quantity,
          unitCost: item.unitCost,
          lineTotal,
        });
      }

      const [purchase] = await tx
        .insert(purchases)
        .values({
          purchaseNumber,
          supplierId: data.supplierId,
          purchaseDate: parsedDate,
          totalAmount: totalAmount.toFixed(2),
          paymentStatus: data.paymentStatus,
          notes: data.notes,
          stockApplied: true,
          createdBy: adminId,
        })
        .returning();

      for (const item of preparedItems) {
        const lockedProducts = await tx
          .select()
          .from(products)
          .where(eq(products.id, item.productId))
          .for('update');

        if (lockedProducts.length === 0) {
          throw new AppError('One of the selected products no longer exists.', 400);
        }

        const prod = lockedProducts[0];
        const previousQty = prod.quantity;
        const newQty = previousQty + item.quantity;

        await tx.insert(purchaseItems).values({
          purchaseId: purchase.id,
          productId: item.productId,
          quantity: item.quantity,
          unitCost: item.unitCost.toFixed(2),
          lineTotal: item.lineTotal.toFixed(2),
        });

        await tx
          .update(products)
          .set({
            quantity: newQty,
            purchasePrice: item.unitCost.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(products.id, item.productId));

        await tx.insert(stockMovements).values({
          productId: item.productId,
          movementType: 'IN',
          quantity: item.quantity,
          previousQuantity: previousQty,
          newQuantity: newQty,
          reason: `Purchase ${purchase.purchaseNumber} from ${supplierRows[0].name}`,
          referenceType: 'PURCHASE',
          referenceId: purchase.id,
          referenceCode: purchase.purchaseNumber,
          createdBy: adminId,
        });
      }

      return purchase;
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('createPurchase error:', error);
    throw new AppError('Failed to record purchase order.', 500, { cause: error });
  }
}

export async function updatePurchaseStatus(
  id: string,
  data: { paymentStatus: 'paid' | 'pending' | 'partial'; notes: string }
) {
  try {
    // Only updates payment metadata; never re-applies stock to prevent duplicate stock additions.
    const existing = await db.select().from(purchases).where(eq(purchases.id, id)).limit(1);
    if (existing.length === 0) {
      throw new AppError('Purchase order not found.', 404);
    }

    const [updated] = await db
      .update(purchases)
      .set({
        paymentStatus: data.paymentStatus,
        notes: data.notes,
        updatedAt: new Date(),
      })
      .where(eq(purchases.id, id))
      .returning();

    return updated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updatePurchaseStatus error:', error);
    throw new AppError('Failed to update purchase payment status.', 500, { cause: error });
  }
}

export async function deletePurchase(id: string, adminId: string) {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(purchases)
        .where(eq(purchases.id, id))
        .for('update');
      if (existingRows.length === 0) {
        throw new AppError('Purchase order not found.', 404);
      }

      const purchase = existingRows[0];
      const items = await tx
        .select()
        .from(purchaseItems)
        .where(eq(purchaseItems.purchaseId, id));

      if (purchase.stockApplied && items.length > 0) {
        // Group quantities by productId in case a product appears on multiple lines
        const qtyByProduct = new Map<string, number>();
        for (const item of items) {
          qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
        }

        for (const [productId, purchasedQty] of qtyByProduct.entries()) {
          const lockedProds = await tx
            .select()
            .from(products)
            .where(eq(products.id, productId))
            .for('update');

          if (lockedProds.length === 0) continue;
          const prod = lockedProds[0];

          if (prod.quantity < purchasedQty) {
            throw new AppError(
              `Cannot delete purchase "${purchase.purchaseNumber}" because ${purchasedQty} unit(s) of "${prod.name}" were added by this order, and only ${prod.quantity} unit(s) remain in stock (some units have already been sold or adjusted).`,
              409
            );
          }

          const newQty = prod.quantity - purchasedQty;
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
            quantity: purchasedQty,
            previousQuantity: prod.quantity,
            newQuantity: newQty,
            reason: `Purchase order ${purchase.purchaseNumber} deleted (stock reversed)`,
            referenceType: 'MANUAL',
            referenceCode: purchase.purchaseNumber,
            createdBy: adminId,
          });
        }
      }

      await tx.delete(purchases).where(eq(purchases.id, id));
      return { deleted: true, id };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deletePurchase error:', error);
    throw new AppError('Failed to delete purchase order.', 500, { cause: error });
  }
}
