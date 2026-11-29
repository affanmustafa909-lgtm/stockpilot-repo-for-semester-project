import { and, asc, count, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { adminProfiles, products, saleItems, sales, stockMovements } from '../../src/db/schema.ts';
import { generateInvoiceCode } from '../utils/codes.ts';
import { AppError } from '../utils/errors.ts';

export type SaleSortField =
  | 'invoiceNumber'
  | 'customerName'
  | 'saleDate'
  | 'totalAmount'
  | 'paymentMethod'
  | 'createdAt';

export interface SaleQueryParams {
  search?: string;
  paymentMethod?: string;
  from?: string;
  to?: string;
  sortBy?: SaleSortField;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export async function listSales(params: SaleQueryParams) {
  try {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 15));
    const offset = (page - 1) * limit;

    const conditions = [];
    const search = (params.search || '').trim();
    if (search) {
      conditions.push(
        or(
          ilike(sales.invoiceNumber, `%${search}%`),
          ilike(sales.customerName, `%${search}%`),
          ilike(sales.customerEmail, `%${search}%`)
        )
      );
    }
    if (params.paymentMethod && params.paymentMethod !== 'all') {
      conditions.push(eq(sales.paymentMethod, params.paymentMethod));
    }
    if (params.from) {
      const fromDate = new Date(params.from);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(sales.saleDate, fromDate));
      }
    }
    if (params.to) {
      const toDate = new Date(params.to);
      if (!Number.isNaN(toDate.getTime())) {
        toDate.setHours(23, 59, 59, 999);
        conditions.push(lte(sales.saleDate, toDate));
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await db
      .select({ total: count() })
      .from(sales)
      .where(whereClause);

    const dir = params.sortOrder === 'asc' ? asc : desc;
    const sortBy = params.sortBy || 'saleDate';
    const orderByExpr =
      sortBy === 'invoiceNumber'
        ? dir(sales.invoiceNumber)
        : sortBy === 'customerName'
          ? dir(sales.customerName)
          : sortBy === 'totalAmount'
            ? dir(sales.totalAmount)
            : sortBy === 'paymentMethod'
              ? dir(sales.paymentMethod)
              : sortBy === 'createdAt'
                ? dir(sales.createdAt)
                : dir(sales.saleDate);

    const rows = await db
      .select({
        id: sales.id,
        invoiceNumber: sales.invoiceNumber,
        customerName: sales.customerName,
        customerEmail: sales.customerEmail,
        saleDate: sales.saleDate,
        subtotal: sales.subtotal,
        discount: sales.discount,
        taxRate: sales.taxRate,
        taxAmount: sales.taxAmount,
        totalAmount: sales.totalAmount,
        paymentMethod: sales.paymentMethod,
        notes: sales.notes,
        createdAt: sales.createdAt,
        itemCount: sql<number>`cast(count(${saleItems.id}) as int)`,
        totalUnits: sql<number>`cast(coalesce(sum(${saleItems.quantity}), 0) as int)`,
      })
      .from(sales)
      .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
      .where(whereClause)
      .groupBy(sales.id)
      .orderBy(orderByExpr, desc(sales.createdAt))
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
    console.error('listSales error:', error);
    throw new AppError('Failed to load sales records.', 500, { cause: error });
  }
}

export async function getSaleDetail(id: string) {
  try {
    const rows = await db.select().from(sales).where(eq(sales.id, id)).limit(1);
    if (rows.length === 0) {
      throw new AppError('Sale invoice not found.', 404);
    }

    const items = await db
      .select({
        id: saleItems.id,
        productId: saleItems.productId,
        productName: products.name,
        sku: products.sku,
        quantity: saleItems.quantity,
        unitPrice: saleItems.unitPrice,
        lineTotal: saleItems.lineTotal,
      })
      .from(saleItems)
      .innerJoin(products, eq(saleItems.productId, products.id))
      .where(eq(saleItems.saleId, id));

    const businessRows = await db
      .select({
        businessName: adminProfiles.businessName,
        businessAddress: adminProfiles.businessAddress,
        city: adminProfiles.city,
        country: adminProfiles.country,
        businessPhone: adminProfiles.businessPhone,
        currency: adminProfiles.currency,
        taxRate: adminProfiles.taxRate,
        dateFormat: adminProfiles.dateFormat,
        email: adminProfiles.email,
      })
      .from(adminProfiles)
      .limit(1);

    return {
      ...rows[0],
      items,
      business: businessRows[0] || {
        businessName: 'StockPilot General Store',
        businessAddress: 'Main Circular Road, Farid Town',
        city: 'Sahiwal',
        country: 'Pakistan',
        businessPhone: '+92 300 1234567',
        currency: 'PKR',
        taxRate: '0.00',
        dateFormat: 'DD-MM-YYYY',
        email: '',
      },
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getSaleDetail error:', error);
    throw new AppError('Failed to load invoice details.', 500, { cause: error });
  }
}

export async function createSale(
  data: {
    customerName: string;
    customerEmail: string;
    saleDate?: string;
    discount: number;
    taxRate?: number;
    paymentMethod: 'Cash' | 'Card' | 'Bank Transfer';
    notes: string;
    items: Array<{ productId: string; quantity: number; unitPrice: number }>;
  },
  adminId: string
) {
  try {
    return await db.transaction(async (tx) => {
      const parsedDate = data.saleDate ? new Date(data.saleDate) : new Date();
      if (Number.isNaN(parsedDate.getTime())) {
        throw new AppError('Invalid sale date.', 400);
      }

      let effectiveTaxRate = data.taxRate;
      if (effectiveTaxRate === undefined) {
        const adminRow = await tx
          .select({ taxRate: adminProfiles.taxRate })
          .from(adminProfiles)
          .where(eq(adminProfiles.id, adminId))
          .limit(1);
        effectiveTaxRate = Number(adminRow[0]?.taxRate ?? 0);
      }
      effectiveTaxRate = Math.max(0, Math.min(100, Number(effectiveTaxRate) || 0));

      // Check cumulative requested quantities per product
      const requestedTotals = new Map<string, number>();
      for (const item of data.items) {
        requestedTotals.set(
          item.productId,
          (requestedTotals.get(item.productId) || 0) + item.quantity
        );
      }

      // Lock and validate stock availability before writing anything
      const lockedMap = new Map<string, typeof products.$inferSelect>();
      for (const [productId, totalRequested] of requestedTotals.entries()) {
        const lockedRows = await tx
          .select()
          .from(products)
          .where(eq(products.id, productId))
          .for('update');

        if (lockedRows.length === 0) {
          throw new AppError('One of the selected products was not found.', 400);
        }
        const prod = lockedRows[0];
        if (prod.quantity < totalRequested) {
          throw new AppError(
            `Insufficient stock for "${prod.name}" (SKU: ${prod.sku}). Available: ${prod.quantity}, Requested: ${totalRequested}.`,
            400
          );
        }
        lockedMap.set(productId, prod);
      }

      let subtotal = 0;
      const preparedItems = data.items.map((item) => {
        const lineTotal = Number((item.quantity * item.unitPrice).toFixed(2));
        subtotal += lineTotal;
        return {
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal,
        };
      });

      subtotal = Number(subtotal.toFixed(2));
      if (data.discount > subtotal) {
        throw new AppError('Discount cannot exceed the sale subtotal.', 400);
      }

      const taxableBase = Math.max(0, Number((subtotal - data.discount).toFixed(2)));
      const taxAmount = Number(((taxableBase * effectiveTaxRate) / 100).toFixed(2));
      const totalAmount = Number((taxableBase + taxAmount).toFixed(2));

      let invoiceNumber = generateInvoiceCode(parsedDate);
      for (let i = 0; i < 5; i++) {
        const dup = await tx
          .select({ id: sales.id })
          .from(sales)
          .where(eq(sales.invoiceNumber, invoiceNumber))
          .limit(1);
        if (dup.length === 0) break;
        invoiceNumber = generateInvoiceCode(parsedDate);
      }

      const [sale] = await tx
        .insert(sales)
        .values({
          invoiceNumber,
          customerName: data.customerName || 'Walk-in Customer',
          customerEmail: data.customerEmail || '',
          saleDate: parsedDate,
          subtotal: subtotal.toFixed(2),
          discount: data.discount.toFixed(2),
          taxRate: effectiveTaxRate.toFixed(2),
          taxAmount: taxAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          paymentMethod: data.paymentMethod,
          notes: data.notes,
          createdBy: adminId,
        })
        .returning();

      for (const item of preparedItems) {
        const currentProd = lockedMap.get(item.productId)!;
        const previousQty = currentProd.quantity;
        const newQty = previousQty - item.quantity;
        if (newQty < 0) {
          throw new AppError(`Insufficient stock for "${currentProd.name}".`, 400);
        }

        // Update in-memory snapshot if product appears multiple times in items array
        lockedMap.set(item.productId, { ...currentProd, quantity: newQty });

        await tx.insert(saleItems).values({
          saleId: sale.id,
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice.toFixed(2),
          lineTotal: item.lineTotal.toFixed(2),
        });

        await tx
          .update(products)
          .set({
            quantity: newQty,
            updatedAt: new Date(),
          })
          .where(eq(products.id, item.productId));

        await tx.insert(stockMovements).values({
          productId: item.productId,
          movementType: 'OUT',
          quantity: item.quantity,
          previousQuantity: previousQty,
          newQuantity: newQty,
          reason: `Sale Invoice ${sale.invoiceNumber} (${sale.customerName})`,
          referenceType: 'SALE',
          referenceId: sale.id,
          referenceCode: sale.invoiceNumber,
          createdBy: adminId,
        });
      }

    return sale;
  });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('createSale error:', error);
    throw new AppError('Failed to process sale transaction.', 500, { cause: error });
  }
}

export async function updateSaleMetadata(
  id: string,
  data: { customerName: string; customerEmail: string; notes: string }
) {
  try {
    const existing = await db.select().from(sales).where(eq(sales.id, id)).limit(1);
    if (existing.length === 0) {
      throw new AppError('Sale invoice not found.', 404);
    }

    const [updated] = await db
      .update(sales)
      .set({
        customerName: data.customerName,
        customerEmail: data.customerEmail,
        notes: data.notes,
        updatedAt: new Date(),
      })
      .where(eq(sales.id, id))
      .returning();

    return updated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateSaleMetadata error:', error);
    throw new AppError('Failed to update sale invoice details.', 500, { cause: error });
  }
}

export async function deleteSale(id: string, adminId: string) {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(sales).where(eq(sales.id, id)).for('update');
      if (existingRows.length === 0) {
        throw new AppError('Sale invoice not found.', 404);
      }

      const sale = existingRows[0];
      const items = await tx.select().from(saleItems).where(eq(saleItems.saleId, id));

      const qtyByProduct = new Map<string, number>();
      for (const item of items) {
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
      }

      for (const [productId, soldQty] of qtyByProduct.entries()) {
        const lockedProds = await tx
          .select()
          .from(products)
          .where(eq(products.id, productId))
          .for('update');
        if (lockedProds.length === 0) continue;

        const prod = lockedProds[0];
        const newQty = prod.quantity + soldQty;

        await tx
          .update(products)
          .set({
            quantity: newQty,
            updatedAt: new Date(),
          })
          .where(eq(products.id, productId));

        await tx.insert(stockMovements).values({
          productId,
          movementType: 'IN',
          quantity: soldQty,
          previousQuantity: prod.quantity,
          newQuantity: newQty,
          reason: `Voided invoice ${sale.invoiceNumber} — sold stock restored`,
          referenceType: 'MANUAL',
          referenceCode: sale.invoiceNumber,
          createdBy: adminId,
        });
      }

      await tx.delete(sales).where(eq(sales.id, id));
      return { deleted: true, id };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteSale error:', error);
    throw new AppError('Failed to void and delete sale invoice.', 500, { cause: error });
  }
}
