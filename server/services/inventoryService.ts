import { and, asc, count, desc, eq, gte, ilike, lte, or } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { categories, products, stockMovements } from '../../src/db/schema.ts';
import { AppError } from '../utils/errors.ts';

export type MovementSortField = 'createdAt' | 'productName' | 'movementType' | 'quantity';

export interface MovementQueryParams {
  productId?: string;
  movementType?: string;
  search?: string;
  from?: string;
  to?: string;
  sortBy?: MovementSortField;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export async function getInventoryOverview() {
  try {
    const items = await db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        categoryId: products.categoryId,
        categoryName: categories.name,
        purchasePrice: products.purchasePrice,
        sellingPrice: products.sellingPrice,
        quantity: products.quantity,
        minStockLevel: products.minStockLevel,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .orderBy(products.quantity, products.name);

    const totalUnits = items.reduce((sum, p) => sum + p.quantity, 0);
    const totalValuationCost = items.reduce(
      (sum, p) => sum + p.quantity * Number(p.purchasePrice),
      0
    );
    const totalValuationRetail = items.reduce(
      (sum, p) => sum + p.quantity * Number(p.sellingPrice),
      0
    );
    const lowStockItems = items.filter((p) => p.quantity > 0 && p.quantity <= p.minStockLevel);
    const outOfStockItems = items.filter((p) => p.quantity === 0);

    return {
      summary: {
        totalSkus: items.length,
        totalUnits,
        totalValuationCost: Number(totalValuationCost.toFixed(2)),
        totalValuationRetail: Number(totalValuationRetail.toFixed(2)),
        lowStockCount: lowStockItems.length,
        outOfStockCount: outOfStockItems.length,
      },
      items,
      lowStockItems,
      outOfStockItems,
    };
  } catch (error) {
    console.error('getInventoryOverview error:', error);
    throw new AppError('Failed to load inventory overview.', 500, { cause: error });
  }
}

export async function listStockMovements(params: MovementQueryParams) {
  try {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const offset = (page - 1) * limit;

    const conditions = [];
    if (params.productId && params.productId !== 'all') {
      conditions.push(eq(stockMovements.productId, params.productId));
    }
    if (params.movementType && params.movementType !== 'all') {
      conditions.push(eq(stockMovements.movementType, params.movementType));
    }
    const search = (params.search || '').trim();
    if (search) {
      conditions.push(
        or(
          ilike(products.name, `%${search}%`),
          ilike(products.sku, `%${search}%`),
          ilike(stockMovements.reason, `%${search}%`),
          ilike(stockMovements.referenceCode, `%${search}%`)
        )
      );
    }
    if (params.from) {
      const fromDate = new Date(params.from);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(stockMovements.createdAt, fromDate));
      }
    }
    if (params.to) {
      const toDate = new Date(params.to);
      if (!Number.isNaN(toDate.getTime())) {
        toDate.setHours(23, 59, 59, 999);
        conditions.push(lte(stockMovements.createdAt, toDate));
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await db
      .select({ total: count() })
      .from(stockMovements)
      .innerJoin(products, eq(stockMovements.productId, products.id))
      .where(whereClause);

    const dir = params.sortOrder === 'asc' ? asc : desc;
    const sortBy = params.sortBy || 'createdAt';
    const orderByExpr =
      sortBy === 'productName'
        ? dir(products.name)
        : sortBy === 'movementType'
          ? dir(stockMovements.movementType)
          : sortBy === 'quantity'
            ? dir(stockMovements.quantity)
            : dir(stockMovements.createdAt);

    const rows = await db
      .select({
        id: stockMovements.id,
        productId: stockMovements.productId,
        productName: products.name,
        sku: products.sku,
        movementType: stockMovements.movementType,
        quantity: stockMovements.quantity,
        previousQuantity: stockMovements.previousQuantity,
        newQuantity: stockMovements.newQuantity,
        reason: stockMovements.reason,
        referenceType: stockMovements.referenceType,
        referenceId: stockMovements.referenceId,
        referenceCode: stockMovements.referenceCode,
        createdAt: stockMovements.createdAt,
      })
      .from(stockMovements)
      .innerJoin(products, eq(stockMovements.productId, products.id))
      .where(whereClause)
      .orderBy(orderByExpr, desc(stockMovements.createdAt))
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
    console.error('listStockMovements error:', error);
    throw new AppError('Failed to load stock movement history.', 500, { cause: error });
  }
}

export async function recordStockAdjustment(
  data: {
    productId: string;
    movementType: 'IN' | 'OUT' | 'ADJUSTMENT';
    quantity: number;
    reason: string;
  },
  adminId: string
) {
  try {
    return await db.transaction(async (tx) => {
      const lockedRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, data.productId))
        .for('update');

      if (lockedRows.length === 0) {
        throw new AppError('Selected product not found.', 404);
      }

      const product = lockedRows[0];
      const previousQuantity = product.quantity;
      let newQuantity = previousQuantity;
      let movementQuantity = data.quantity;

      if (data.movementType === 'IN') {
        if (data.quantity <= 0) {
          throw new AppError('Incoming stock quantity must be at least 1.', 400);
        }
        newQuantity = previousQuantity + data.quantity;
      } else if (data.movementType === 'OUT') {
        if (data.quantity <= 0) {
          throw new AppError('Outgoing stock quantity must be at least 1.', 400);
        }
        if (data.quantity > previousQuantity) {
          throw new AppError(
            `Cannot remove ${data.quantity} unit(s). Only ${previousQuantity} unit(s) currently in stock.`,
            400
          );
        }
        newQuantity = previousQuantity - data.quantity;
      } else {
        // ADJUSTMENT sets the exact physical stock count (always >= 0)
        if (data.quantity < 0) {
          throw new AppError('Adjusted stock count cannot be negative.', 400);
        }
        if (data.quantity === previousQuantity) {
          throw new AppError('New stock quantity is identical to current stock.', 400);
        }
        newQuantity = data.quantity;
        movementQuantity = Math.abs(newQuantity - previousQuantity);
      }

      await tx
        .update(products)
        .set({
          quantity: newQuantity,
          updatedAt: new Date(),
        })
        .where(eq(products.id, data.productId));

      const [movement] = await tx
        .insert(stockMovements)
        .values({
          productId: data.productId,
          movementType: data.movementType,
          quantity: movementQuantity,
          previousQuantity,
          newQuantity,
          reason: data.reason,
          referenceType: 'MANUAL',
          referenceCode: product.sku,
          createdBy: adminId,
        })
        .returning();

      return movement;
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('recordStockAdjustment error:', error);
    throw new AppError('Failed to record stock adjustment.', 500, { cause: error });
  }
}
