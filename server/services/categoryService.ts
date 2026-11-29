import { asc, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { categories, products } from '../../src/db/schema.ts';
import { AppError } from '../utils/errors.ts';

export type CategorySortField = 'name' | 'productCount' | 'totalStockUnits' | 'createdAt';

export async function listCategories(
  search = '',
  sortBy: CategorySortField = 'name',
  sortOrder: 'asc' | 'desc' = 'asc'
) {
  try {
    const trimmed = search.trim();
    const whereClause = trimmed
      ? or(ilike(categories.name, `%${trimmed}%`), ilike(categories.description, `%${trimmed}%`))
      : undefined;

    const productCountExpr = sql<number>`cast(count(${products.id}) as int)`;
    const totalStockExpr = sql<number>`cast(coalesce(sum(${products.quantity}), 0) as int)`;

    const dir = sortOrder === 'desc' ? desc : asc;
    const orderByExpr =
      sortBy === 'productCount'
        ? dir(productCountExpr)
        : sortBy === 'totalStockUnits'
          ? dir(totalStockExpr)
          : sortBy === 'createdAt'
            ? dir(categories.createdAt)
            : dir(categories.name);

    const rows = await db
      .select({
        id: categories.id,
        name: categories.name,
        description: categories.description,
        createdAt: categories.createdAt,
        updatedAt: categories.updatedAt,
        productCount: productCountExpr,
        totalStockUnits: totalStockExpr,
      })
      .from(categories)
      .leftJoin(products, eq(products.categoryId, categories.id))
      .where(whereClause)
      .groupBy(categories.id)
      .orderBy(orderByExpr, asc(categories.name));

    return rows;
  } catch (error) {
    console.error('listCategories error:', error);
    throw new AppError('Failed to load categories.', 500, { cause: error });
  }
}

export async function getCategoryDetail(id: string) {
  try {
    const found = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
    if (found.length === 0) {
      throw new AppError('Category not found.', 404);
    }

    const categoryProducts = await db
      .select()
      .from(products)
      .where(eq(products.categoryId, id))
      .orderBy(asc(products.name));

    return {
      ...found[0],
      products: categoryProducts,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getCategoryDetail error:', error);
    throw new AppError('Failed to load category details.', 500, { cause: error });
  }
}

export async function createCategory(data: { name: string; description: string }) {
  try {
    const existing = await db
      .select({ id: categories.id })
      .from(categories)
      .where(ilike(categories.name, data.name))
      .limit(1);

    if (existing.length > 0) {
      throw new AppError('A category with this name already exists.', 409);
    }

    const [created] = await db
      .insert(categories)
      .values({
        name: data.name,
        description: data.description,
      })
      .returning();

    return created;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('createCategory error:', error);
    throw new AppError('Failed to create category.', 500, { cause: error });
  }
}

export async function updateCategory(id: string, data: { name: string; description: string }) {
  try {
    const existing = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
    if (existing.length === 0) {
      throw new AppError('Category not found.', 404);
    }

    const duplicate = await db
      .select({ id: categories.id })
      .from(categories)
      .where(ilike(categories.name, data.name))
      .limit(1);

    if (duplicate.length > 0 && duplicate[0].id !== id) {
      throw new AppError('Another category with this name already exists.', 409);
    }

    const [updated] = await db
      .update(categories)
      .set({
        name: data.name,
        description: data.description,
        updatedAt: new Date(),
      })
      .where(eq(categories.id, id))
      .returning();

    return updated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateCategory error:', error);
    throw new AppError('Failed to update category.', 500, { cause: error });
  }
}

export async function deleteCategory(id: string) {
  try {
    const existing = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
    if (existing.length === 0) {
      throw new AppError('Category not found.', 404);
    }

    const [{ productCount }] = await db
      .select({ productCount: count() })
      .from(products)
      .where(eq(products.categoryId, id));

    if (Number(productCount) > 0) {
      throw new AppError(
        `Cannot delete "${existing[0].name}" because ${productCount} product(s) belong to this category. Reassign or remove those products first.`,
        409
      );
    }

    await db.delete(categories).where(eq(categories.id, id));
    return { deleted: true, id };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteCategory error:', error);
    throw new AppError('Failed to delete category.', 500, { cause: error });
  }
}
