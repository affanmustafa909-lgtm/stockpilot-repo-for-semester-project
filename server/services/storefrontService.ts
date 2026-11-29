import { and, asc, count, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminProfiles,
  categories,
  coupons,
  newsletterSubscribers,
  onlineOrderItems,
  onlineOrders,
  productReviews,
  products,
  saleItems,
} from '../../src/db/schema.ts';
import { ensureStorefrontSeed } from '../../database/seed/storefrontSeed.ts';
import { AppError } from '../utils/errors.ts';
import { getShippingSettings, listDeliveryZones } from './deliveryService.ts';

export interface StorefrontProductQuery {
  search?: string;
  categoryId?: string;
  minPrice?: number;
  maxPrice?: number;
  featured?: boolean;
  offers?: boolean;
  inStockOnly?: boolean;
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'popular';
  page?: number;
  limit?: number;
}

const publicProductFilter = and(
  eq(products.isActive, true),
  eq(products.showOnOnlineStore, true)
);

export async function getStorefrontHome() {
  try {
    await ensureStorefrontSeed();

    const [businessRows, shipping, zones, cats, featured, newArrivals, offerProducts, activeCoupons] =
      await Promise.all([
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
        getShippingSettings(),
        listDeliveryZones(true),
        listStorefrontCategories(),
        db
          .select({
            id: products.id,
            name: products.name,
            sku: products.sku,
            categoryId: products.categoryId,
            categoryName: categories.name,
            description: products.description,
            imageUrl: products.imageUrl,
            sellingPrice: products.sellingPrice,
            compareAtPrice: products.compareAtPrice,
            quantity: products.quantity,
            minStockLevel: products.minStockLevel,
            isFeatured: products.isFeatured,
            createdAt: products.createdAt,
          })
          .from(products)
          .innerJoin(categories, eq(products.categoryId, categories.id))
          .where(and(publicProductFilter, eq(products.isFeatured, true)))
          .orderBy(desc(products.updatedAt))
          .limit(8),
        db
          .select({
            id: products.id,
            name: products.name,
            sku: products.sku,
            categoryId: products.categoryId,
            categoryName: categories.name,
            description: products.description,
            imageUrl: products.imageUrl,
            sellingPrice: products.sellingPrice,
            compareAtPrice: products.compareAtPrice,
            quantity: products.quantity,
            minStockLevel: products.minStockLevel,
            isFeatured: products.isFeatured,
            createdAt: products.createdAt,
          })
          .from(products)
          .innerJoin(categories, eq(products.categoryId, categories.id))
          .where(publicProductFilter)
          .orderBy(desc(products.createdAt))
          .limit(8),
        db
          .select({
            id: products.id,
            name: products.name,
            sku: products.sku,
            categoryId: products.categoryId,
            categoryName: categories.name,
            description: products.description,
            imageUrl: products.imageUrl,
            sellingPrice: products.sellingPrice,
            compareAtPrice: products.compareAtPrice,
            quantity: products.quantity,
            minStockLevel: products.minStockLevel,
            isFeatured: products.isFeatured,
            createdAt: products.createdAt,
          })
          .from(products)
          .innerJoin(categories, eq(products.categoryId, categories.id))
          .where(
            and(
              publicProductFilter,
              sql`${products.compareAtPrice} is not null and ${products.compareAtPrice} > ${products.sellingPrice}`
            )
          )
          .orderBy(desc(products.updatedAt))
          .limit(8),
        db
          .select({
            id: coupons.id,
            code: coupons.code,
            description: coupons.description,
            discountType: coupons.discountType,
            discountValue: coupons.discountValue,
            minOrderAmount: coupons.minOrderAmount,
          })
          .from(coupons)
          .where(eq(coupons.isActive, true))
          .orderBy(desc(coupons.createdAt))
          .limit(3),
      ]);

    // Compute real best-selling products across POS sales + Online Orders
    const bestSellerStats = await db
      .select({
        productId: products.id,
        soldCount: sql<number>`cast(coalesce((
          select sum(si.quantity) from ${saleItems} si where si.product_id = "products"."id"
        ), 0) + coalesce((
          select sum(oi.quantity)
          from ${onlineOrderItems} oi
          inner join ${onlineOrders} o on o.id = oi.order_id
          where oi.product_id = "products"."id"
            and o.order_status not in ('Cancelled', 'Rejected', 'Returned')
        ), 0) as int)`,
      })
      .from(products)
      .where(publicProductFilter)
      .orderBy(desc(sql`2`), desc(products.createdAt))
      .limit(8);

    const bestSellerIds = bestSellerStats.map((b) => b.productId);
    const bestSellersRaw =
      bestSellerIds.length > 0
        ? await db
            .select({
              id: products.id,
              name: products.name,
              sku: products.sku,
              categoryId: products.categoryId,
              categoryName: categories.name,
              description: products.description,
              imageUrl: products.imageUrl,
              sellingPrice: products.sellingPrice,
              compareAtPrice: products.compareAtPrice,
              quantity: products.quantity,
              minStockLevel: products.minStockLevel,
              isFeatured: products.isFeatured,
              createdAt: products.createdAt,
            })
            .from(products)
            .innerJoin(categories, eq(products.categoryId, categories.id))
            .where(and(publicProductFilter, inArray(products.id, bestSellerIds)))
        : [];

    const bestOrder = new Map(bestSellerStats.map((b, i) => [b.productId, i]));
    const bestSellers = bestSellersRaw.sort(
      (a, b) => (bestOrder.get(a.id) ?? 99) - (bestOrder.get(b.id) ?? 99)
    );

    return {
      store: businessRows[0] || {
        businessName: 'StockPilot General Store',
        businessAddress: 'Main Circular Road, Farid Town',
        city: 'Sahiwal',
        country: 'Pakistan',
        businessPhone: '+92 300 1234567',
        currency: 'PKR',
        email: '',
      },
      shipping,
      deliveryZones: zones,
      categories: cats,
      featuredProducts: featured,
      bestSellingProducts: bestSellers,
      newArrivals,
      specialOffers: offerProducts,
      activeCoupons,
    };
  } catch (error) {
    console.error('getStorefrontHome error:', error);
    throw new AppError('Failed to load storefront data.', 500, { cause: error });
  }
}

export async function listStorefrontCategories() {
  await ensureStorefrontSeed();
  const publishedCount = sql<number>`cast(count(case when ${products.isActive} = true and ${products.showOnOnlineStore} = true then ${products.id} end) as int)`;
  const inStockCount = sql<number>`cast(count(case when ${products.isActive} = true and ${products.showOnOnlineStore} = true and ${products.quantity} > 0 then ${products.id} end) as int)`;

  return db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      description: categories.description,
      imageUrl: categories.imageUrl,
      displayOrder: categories.displayOrder,
      productCount: publishedCount,
      inStockCount,
    })
    .from(categories)
    .leftJoin(products, eq(products.categoryId, categories.id))
    .where(eq(categories.isActive, true))
    .groupBy(categories.id)
    .orderBy(asc(categories.displayOrder), asc(categories.name));
}

export async function listStorefrontProducts(params: StorefrontProductQuery) {
  try {
    await ensureStorefrontSeed();
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(48, Math.max(1, params.limit || 12));
    const offset = (page - 1) * limit;

    const conditions = [publicProductFilter];
    const search = (params.search || '').trim();
    if (search) {
      conditions.push(
        or(
          ilike(products.name, `%${search}%`),
          ilike(products.description, `%${search}%`),
          ilike(products.sku, `%${search}%`)
        )!
      );
    }
    if (params.categoryId && params.categoryId !== 'all') {
      conditions.push(eq(products.categoryId, params.categoryId));
    }
    if (params.minPrice !== undefined && Number.isFinite(params.minPrice) && params.minPrice > 0) {
      conditions.push(gte(products.sellingPrice, params.minPrice.toFixed(2)));
    }
    if (params.maxPrice !== undefined && Number.isFinite(params.maxPrice) && params.maxPrice > 0) {
      conditions.push(lte(products.sellingPrice, params.maxPrice.toFixed(2)));
    }
    if (params.featured) {
      conditions.push(eq(products.isFeatured, true));
    }
    if (params.offers) {
      conditions.push(
        sql`${products.compareAtPrice} is not null and ${products.compareAtPrice} > ${products.sellingPrice}`
      );
    }
    if (params.inStockOnly) {
      conditions.push(sql`${products.quantity} > 0`);
    }

    const whereClause = and(...conditions);

    const [{ total }] = await db
      .select({ total: count() })
      .from(products)
      .where(whereClause);

    const popularityExpr = sql<number>`coalesce((
      select sum(si.quantity) from ${saleItems} si where si.product_id = "products"."id"
    ), 0) + coalesce((
      select sum(oi.quantity)
      from ${onlineOrderItems} oi
      inner join ${onlineOrders} o on o.id = oi.order_id
      where oi.product_id = "products"."id"
        and o.order_status not in ('Cancelled', 'Rejected', 'Returned')
    ), 0)`;

    const orderByExpr =
      params.sort === 'price_asc'
        ? asc(products.sellingPrice)
        : params.sort === 'price_desc'
          ? desc(products.sellingPrice)
          : params.sort === 'popular'
            ? desc(popularityExpr)
            : desc(products.createdAt);

    const items = await db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        categoryId: products.categoryId,
        categoryName: categories.name,
        description: products.description,
        imageUrl: products.imageUrl,
        sellingPrice: products.sellingPrice,
        compareAtPrice: products.compareAtPrice,
        quantity: products.quantity,
        minStockLevel: products.minStockLevel,
        isFeatured: products.isFeatured,
        createdAt: products.createdAt,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(whereClause)
      .orderBy(orderByExpr, asc(products.name))
      .limit(limit)
      .offset(offset);

    return {
      items,
      total: Number(total),
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(Number(total) / limit)),
    };
  } catch (error) {
    console.error('listStorefrontProducts error:', error);
    throw new AppError('Failed to load storefront products.', 500, { cause: error });
  }
}

export async function getStorefrontProductDetail(id: string) {
  try {
    await ensureStorefrontSeed();
    const rows = await db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        categoryId: products.categoryId,
        categoryName: categories.name,
        description: products.description,
        imageUrl: products.imageUrl,
        sellingPrice: products.sellingPrice,
        compareAtPrice: products.compareAtPrice,
        quantity: products.quantity,
        minStockLevel: products.minStockLevel,
        isFeatured: products.isFeatured,
        createdAt: products.createdAt,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(and(eq(products.id, id), publicProductFilter))
      .limit(1);

    if (rows.length === 0) {
      throw new AppError('Product not found or currently unavailable online.', 404);
    }

    const product = rows[0];

    const [reviews, related] = await Promise.all([
      db
        .select()
        .from(productReviews)
        .where(eq(productReviews.productId, id))
        .orderBy(desc(productReviews.createdAt))
        .limit(25),
      db
        .select({
          id: products.id,
          name: products.name,
          sku: products.sku,
          categoryId: products.categoryId,
          categoryName: categories.name,
          description: products.description,
          imageUrl: products.imageUrl,
          sellingPrice: products.sellingPrice,
          compareAtPrice: products.compareAtPrice,
          quantity: products.quantity,
          minStockLevel: products.minStockLevel,
          isFeatured: products.isFeatured,
          createdAt: products.createdAt,
        })
        .from(products)
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .where(
          and(
            publicProductFilter,
            eq(products.categoryId, product.categoryId),
            ne(products.id, id)
          )
        )
        .orderBy(desc(products.isFeatured), asc(products.name))
        .limit(4),
    ]);

    const ratingCount = reviews.length;
    const avgRating =
      ratingCount > 0
        ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / ratingCount).toFixed(1))
        : 0;

    return {
      ...product,
      reviews,
      ratingCount,
      averageRating: avgRating,
      relatedProducts: related,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getStorefrontProductDetail error:', error);
    throw new AppError('Failed to load product details.', 500, { cause: error });
  }
}

export async function addProductReview(
  productId: string,
  customerId: string,
  customerName: string,
  rating: number,
  comment: string
) {
  const existing = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, productId), publicProductFilter))
    .limit(1);

  if (existing.length === 0) {
    throw new AppError('Product not found or unavailable.', 404);
  }

  const [created] = await db
    .insert(productReviews)
    .values({
      productId,
      customerId,
      customerName,
      rating,
      comment: comment.trim(),
    })
    .returning();

  return created;
}

export async function subscribeNewsletter(email: string) {
  const normalized = email.trim().toLowerCase();
  const existing = await db
    .select()
    .from(newsletterSubscribers)
    .where(ilike(newsletterSubscribers.email, normalized))
    .limit(1);

  if (existing.length > 0) {
    return { subscribed: true, alreadySubscribed: true, email: normalized };
  }

  await db.insert(newsletterSubscribers).values({ email: normalized });
  return { subscribed: true, alreadySubscribed: false, email: normalized };
}
