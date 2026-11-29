import { asc, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { purchases, suppliers } from '../../src/db/schema.ts';
import { AppError } from '../utils/errors.ts';

export type SupplierSortField = 'name' | 'contactPerson' | 'purchaseCount' | 'totalSpend' | 'createdAt';

export async function listSuppliers(params: {
  search?: string;
  sortBy?: SupplierSortField;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}) {
  try {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 15));
    const offset = (page - 1) * limit;
    const trimmed = (params.search || '').trim();

    const whereClause = trimmed
      ? or(
          ilike(suppliers.name, `%${trimmed}%`),
          ilike(suppliers.contactPerson, `%${trimmed}%`),
          ilike(suppliers.email, `%${trimmed}%`),
          ilike(suppliers.phone, `%${trimmed}%`)
        )
      : undefined;

    const [{ total }] = await db
      .select({ total: count() })
      .from(suppliers)
      .where(whereClause);

    const purchaseCountExpr = sql<number>`cast(count(${purchases.id}) as int)`;
    const totalSpendNumExpr = sql<number>`coalesce(sum(${purchases.totalAmount}), 0)`;

    const dir = params.sortOrder === 'desc' ? desc : asc;
    const sortBy = params.sortBy || 'name';
    const orderByExpr =
      sortBy === 'contactPerson'
        ? dir(suppliers.contactPerson)
        : sortBy === 'purchaseCount'
          ? dir(purchaseCountExpr)
          : sortBy === 'totalSpend'
            ? dir(totalSpendNumExpr)
            : sortBy === 'createdAt'
              ? dir(suppliers.createdAt)
              : dir(suppliers.name);

    const rows = await db
      .select({
        id: suppliers.id,
        name: suppliers.name,
        contactPerson: suppliers.contactPerson,
        phone: suppliers.phone,
        email: suppliers.email,
        address: suppliers.address,
        notes: suppliers.notes,
        createdAt: suppliers.createdAt,
        updatedAt: suppliers.updatedAt,
        purchaseCount: purchaseCountExpr,
        totalSpend: sql<string>`coalesce(sum(${purchases.totalAmount}), 0)::text`,
      })
      .from(suppliers)
      .leftJoin(purchases, eq(purchases.supplierId, suppliers.id))
      .where(whereClause)
      .groupBy(suppliers.id)
      .orderBy(orderByExpr, asc(suppliers.name))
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
    console.error('listSuppliers error:', error);
    throw new AppError('Failed to load suppliers.', 500, { cause: error });
  }
}

export async function getSupplierDetail(id: string) {
  try {
    const found = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (found.length === 0) {
      throw new AppError('Supplier not found.', 404);
    }

    const history = await db
      .select()
      .from(purchases)
      .where(eq(purchases.supplierId, id))
      .orderBy(desc(purchases.purchaseDate));

    return {
      ...found[0],
      purchases: history,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getSupplierDetail error:', error);
    throw new AppError('Failed to load supplier details.', 500, { cause: error });
  }
}

export async function createSupplier(data: {
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
}) {
  try {
    const existing = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(ilike(suppliers.name, data.name))
      .limit(1);

    if (existing.length > 0) {
      throw new AppError('A supplier with this business name already exists.', 409);
    }

    const [created] = await db.insert(suppliers).values(data).returning();
    return created;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('createSupplier error:', error);
    throw new AppError('Failed to create supplier.', 500, { cause: error });
  }
}

export async function updateSupplier(
  id: string,
  data: {
    name: string;
    contactPerson: string;
    phone: string;
    email: string;
    address: string;
    notes: string;
  }
) {
  try {
    const existing = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (existing.length === 0) {
      throw new AppError('Supplier not found.', 404);
    }

    const duplicate = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(ilike(suppliers.name, data.name))
      .limit(1);

    if (duplicate.length > 0 && duplicate[0].id !== id) {
      throw new AppError('Another supplier with this business name already exists.', 409);
    }

    const [updated] = await db
      .update(suppliers)
      .set({
        ...data,
        updatedAt: new Date(),
      })
      .where(eq(suppliers.id, id))
      .returning();

    return updated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateSupplier error:', error);
    throw new AppError('Failed to update supplier.', 500, { cause: error });
  }
}

export async function deleteSupplier(id: string) {
  try {
    const existing = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (existing.length === 0) {
      throw new AppError('Supplier not found.', 404);
    }

    const [{ purchaseCount }] = await db
      .select({ purchaseCount: count() })
      .from(purchases)
      .where(eq(purchases.supplierId, id));

    if (Number(purchaseCount) > 0) {
      throw new AppError(
        `Cannot delete "${existing[0].name}" because ${purchaseCount} purchase order(s) are recorded for this supplier.`,
        409
      );
    }

    await db.delete(suppliers).where(eq(suppliers.id, id));
    return { deleted: true, id };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteSupplier error:', error);
    throw new AppError('Failed to delete supplier.', 500, { cause: error });
  }
}
