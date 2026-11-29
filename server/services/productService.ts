import { and, asc, count, desc, eq, gt, ilike, lte, or } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  categories,
  onlineOrderItems,
  products,
  purchaseItems,
  saleItems,
  stockMovements,
} from '../../src/db/schema.ts';
import { generateSkuPrefix } from '../utils/codes.ts';
import { AppError } from '../utils/errors.ts';

export type ProductSortField =
  | 'name'
  | 'sku'
  | 'categoryName'
  | 'purchasePrice'
  | 'sellingPrice'
  | 'quantity'
  | 'createdAt';

export interface ProductQueryParams {
  search?: string;
  categoryId?: string;
  stockStatus?: 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
  visibility?: 'all' | 'online' | 'hidden' | 'inactive' | 'featured';
  sortBy?: ProductSortField;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export async function listProducts(params: ProductQueryParams) {
  try {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 15));
    const offset = (page - 1) * limit;

    const conditions = [];
    const search = (params.search || '').trim();
    if (search) {
      conditions.push(or(ilike(products.name, `%${search}%`), ilike(products.sku, `%${search}%`)));
    }

    if (params.categoryId && params.categoryId !== 'all') {
      conditions.push(eq(products.categoryId, params.categoryId));
    }

    if (params.stockStatus === 'out_of_stock') {
      conditions.push(eq(products.quantity, 0));
    } else if (params.stockStatus === 'low_stock') {
      conditions.push(and(gt(products.quantity, 0), lte(products.quantity, products.minStockLevel)));
    } else if (params.stockStatus === 'in_stock') {
      conditions.push(gt(products.quantity, products.minStockLevel));
    }

    if (params.visibility === 'online') {
      conditions.push(and(eq(products.isActive, true), eq(products.showOnOnlineStore, true)));
    } else if (params.visibility === 'hidden') {
      conditions.push(eq(products.showOnOnlineStore, false));
    } else if (params.visibility === 'inactive') {
      conditions.push(eq(products.isActive, false));
    } else if (params.visibility === 'featured') {
      conditions.push(eq(products.isFeatured, true));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await db
      .select({ total: count() })
      .from(products)
      .where(whereClause);

    const dir = params.sortOrder === 'asc' ? asc : desc;
    const sortBy = params.sortBy || 'createdAt';
    const orderByExpr =
      sortBy === 'name'
        ? dir(products.name)
        : sortBy === 'sku'
          ? dir(products.sku)
          : sortBy === 'categoryName'
            ? dir(categories.name)
            : sortBy === 'purchasePrice'
              ? dir(products.purchasePrice)
              : sortBy === 'sellingPrice'
                ? dir(products.sellingPrice)
                : sortBy === 'quantity'
                  ? dir(products.quantity)
                  : dir(products.createdAt);

    const rows = await db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        categoryId: products.categoryId,
        categoryName: categories.name,
        description: products.description,
        imageUrl: products.imageUrl,
        purchasePrice: products.purchasePrice,
        sellingPrice: products.sellingPrice,
        compareAtPrice: products.compareAtPrice,
        quantity: products.quantity,
        minStockLevel: products.minStockLevel,
        isActive: products.isActive,
        showOnOnlineStore: products.showOnOnlineStore,
        isFeatured: products.isFeatured,
        createdAt: products.createdAt,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(whereClause)
      .orderBy(orderByExpr, asc(products.name))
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
    console.error('listProducts error:', error);
    throw new AppError('Failed to load products.', 500, { cause: error });
  }
}

export async function getProductDetail(id: string) {
  try {
    const rows = await db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        categoryId: products.categoryId,
        categoryName: categories.name,
        description: products.description,
        imageUrl: products.imageUrl,
        purchasePrice: products.purchasePrice,
        sellingPrice: products.sellingPrice,
        compareAtPrice: products.compareAtPrice,
        quantity: products.quantity,
        minStockLevel: products.minStockLevel,
        isActive: products.isActive,
        showOnOnlineStore: products.showOnOnlineStore,
        isFeatured: products.isFeatured,
        createdAt: products.createdAt,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.id, id))
      .limit(1);

    if (rows.length === 0) {
      throw new AppError('Product not found.', 404);
    }

    const recentMovements = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.productId, id))
      .orderBy(desc(stockMovements.createdAt))
      .limit(20);

    return {
      ...rows[0],
      recentMovements,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getProductDetail error:', error);
    throw new AppError('Failed to load product details.', 500, { cause: error });
  }
}

export async function generateUniqueSku(categoryId?: string) {
  try {
    let categoryName = 'GEN';
    if (categoryId) {
      const cat = await db
        .select({ name: categories.name })
        .from(categories)
        .where(eq(categories.id, categoryId))
        .limit(1);
      if (cat.length > 0) {
        categoryName = cat[0].name;
      }
    }

    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = generateSkuPrefix(categoryName);
      const existing = await db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.sku, candidate))
        .limit(1);
      if (existing.length === 0) {
        return { sku: candidate };
      }
    }

    throw new AppError('Could not generate a unique SKU. Please enter one manually.', 500);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('generateUniqueSku error:', error);
    throw new AppError('Failed to generate unique SKU.', 500, { cause: error });
  }
}

function normalizeCompareAtPrice(
  compareAtPrice: number | string | null | undefined,
  sellingPrice: number
): string | null {
  if (compareAtPrice === null || compareAtPrice === undefined || compareAtPrice === '') {
    return null;
  }
  const num = Number(compareAtPrice);
  if (!Number.isFinite(num) || num <= sellingPrice) {
    return null;
  }
  return num.toFixed(2);
}

export async function createProduct(
  data: {
    name: string;
    sku: string;
    categoryId: string;
    description: string;
    imageUrl?: string | null;
    purchasePrice: number;
    sellingPrice: number;
    compareAtPrice?: number | string | null;
    quantity: number;
    minStockLevel: number;
    isActive?: boolean;
    showOnOnlineStore?: boolean;
    isFeatured?: boolean;
  },
  adminId: string
) {
  try {
    return await db.transaction(async (tx) => {
      const cat = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.id, data.categoryId))
        .limit(1);
      if (cat.length === 0) {
        throw new AppError('Selected category does not exist.', 400);
      }

      const duplicateSku = await tx
        .select({ id: products.id })
        .from(products)
        .where(ilike(products.sku, data.sku))
        .limit(1);
      if (duplicateSku.length > 0) {
        throw new AppError(`SKU "${data.sku}" is already assigned to another product.`, 409);
      }

      const [created] = await tx
        .insert(products)
        .values({
          name: data.name,
          sku: data.sku.toUpperCase(),
          categoryId: data.categoryId,
          description: data.description,
          imageUrl: data.imageUrl ? data.imageUrl : null,
          purchasePrice: data.purchasePrice.toFixed(2),
          sellingPrice: data.sellingPrice.toFixed(2),
          compareAtPrice: normalizeCompareAtPrice(data.compareAtPrice, data.sellingPrice),
          quantity: data.quantity,
          minStockLevel: data.minStockLevel,
          isActive: data.isActive ?? true,
          showOnOnlineStore: data.showOnOnlineStore ?? true,
          isFeatured: data.isFeatured ?? false,
        })
        .returning();

      if (data.quantity > 0) {
        await tx.insert(stockMovements).values({
          productId: created.id,
          movementType: 'IN',
          quantity: data.quantity,
          previousQuantity: 0,
          newQuantity: data.quantity,
          reason: 'Initial opening stock upon product creation',
          referenceType: 'MANUAL',
          referenceCode: created.sku,
          createdBy: adminId,
        });
      }

      return created;
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('createProduct error:', error);
    throw new AppError('Failed to create product.', 500, { cause: error });
  }
}

export async function updateProduct(
  id: string,
  data: {
    name: string;
    sku: string;
    categoryId: string;
    description: string;
    imageUrl?: string | null;
    purchasePrice: number;
    sellingPrice: number;
    compareAtPrice?: number | string | null;
    quantity: number;
    minStockLevel: number;
    isActive?: boolean;
    showOnOnlineStore?: boolean;
    isFeatured?: boolean;
  },
  adminId: string
) {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, id))
        .for('update');
      if (existingRows.length === 0) {
        throw new AppError('Product not found.', 404);
      }
      const existing = existingRows[0];

      const cat = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.id, data.categoryId))
        .limit(1);
      if (cat.length === 0) {
        throw new AppError('Selected category does not exist.', 400);
      }

      const duplicateSku = await tx
        .select({ id: products.id })
        .from(products)
        .where(ilike(products.sku, data.sku))
        .limit(1);
      if (duplicateSku.length > 0 && duplicateSku[0].id !== id) {
        throw new AppError(`SKU "${data.sku}" is already assigned to another product.`, 409);
      }

      const updateFields: Partial<typeof products.$inferInsert> = {
        name: data.name,
        sku: data.sku.toUpperCase(),
        categoryId: data.categoryId,
        description: data.description,
        purchasePrice: data.purchasePrice.toFixed(2),
        sellingPrice: data.sellingPrice.toFixed(2),
        compareAtPrice: normalizeCompareAtPrice(data.compareAtPrice, data.sellingPrice),
        quantity: data.quantity,
        minStockLevel: data.minStockLevel,
        isActive: data.isActive ?? existing.isActive,
        showOnOnlineStore: data.showOnOnlineStore ?? existing.showOnOnlineStore,
        isFeatured: data.isFeatured ?? existing.isFeatured,
        updatedAt: new Date(),
      };
      if (data.imageUrl !== undefined) {
        updateFields.imageUrl = data.imageUrl ? data.imageUrl : null;
      }

      const [updated] = await tx
        .update(products)
        .set(updateFields)
        .where(eq(products.id, id))
        .returning();

      if (data.quantity !== existing.quantity) {
        await tx.insert(stockMovements).values({
          productId: id,
          movementType: 'ADJUSTMENT',
          quantity: Math.abs(data.quantity - existing.quantity),
          previousQuantity: existing.quantity,
          newQuantity: data.quantity,
          reason: 'Direct quantity update from Product Management',
          referenceType: 'MANUAL',
          referenceCode: updated.sku,
          createdBy: adminId,
        });
      }

      return updated;
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateProduct error:', error);
    throw new AppError('Failed to update product.', 500, { cause: error });
  }
}

export async function deleteProduct(id: string) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx.select().from(products).where(eq(products.id, id)).limit(1);
      if (existing.length === 0) {
        throw new AppError('Product not found.', 404);
      }

      const [{ purchaseRefs }] = await tx
        .select({ purchaseRefs: count() })
        .from(purchaseItems)
        .where(eq(purchaseItems.productId, id));
      const [{ saleRefs }] = await tx
        .select({ saleRefs: count() })
        .from(saleItems)
        .where(eq(saleItems.productId, id));
      const [{ onlineRefs }] = await tx
        .select({ onlineRefs: count() })
        .from(onlineOrderItems)
        .where(eq(onlineOrderItems.productId, id));

      if (Number(purchaseRefs) > 0 || Number(saleRefs) > 0 || Number(onlineRefs) > 0) {
        const parts: string[] = [];
        if (Number(purchaseRefs) > 0) {
          parts.push(`${purchaseRefs} purchase order(s)`);
        }
        if (Number(saleRefs) > 0) {
          parts.push(`${saleRefs} sales invoice(s)`);
        }
        if (Number(onlineRefs) > 0) {
          parts.push(`${onlineRefs} online order(s)`);
        }
        throw new AppError(
          `Cannot delete "${existing[0].name}" because it is linked to ${parts.join(', ')}. Set it to Inactive or hide it from the online store instead.`,
          409
        );
      }

      await tx.delete(stockMovements).where(eq(stockMovements.productId, id));
      await tx.delete(products).where(eq(products.id, id));
      return { deleted: true, id };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteProduct error:', error);
    throw new AppError('Failed to delete product.', 500, { cause: error });
  }
}

export async function listAllProductsLite() {
  try {
    return await db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        categoryId: products.categoryId,
        categoryName: categories.name,
        imageUrl: products.imageUrl,
        purchasePrice: products.purchasePrice,
        sellingPrice: products.sellingPrice,
        compareAtPrice: products.compareAtPrice,
        quantity: products.quantity,
        minStockLevel: products.minStockLevel,
        isActive: products.isActive,
        showOnOnlineStore: products.showOnOnlineStore,
        isFeatured: products.isFeatured,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .orderBy(asc(products.name));
  } catch (error) {
    console.error('listAllProductsLite error:', error);
    throw new AppError('Failed to load products catalog.', 500, { cause: error });
  }
}

