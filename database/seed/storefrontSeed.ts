import { count, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  categories,
  coupons,
  deliveryZones,
  productReviews,
  products,
  shippingSettings,
} from '../../src/db/schema.ts';
import { ensureInitialSeed } from './seedData.ts';

let storefrontSeedPromise: Promise<void> | null = null;
let storefrontSeedDone = false;

export async function ensureStorefrontSeed(): Promise<void> {
  if (storefrontSeedDone) {
    return;
  }
  if (storefrontSeedPromise) {
    return storefrontSeedPromise;
  }

  storefrontSeedPromise = runStorefrontSeed().finally(() => {
    storefrontSeedPromise = null;
  });

  return storefrontSeedPromise;
}

async function runStorefrontSeed(): Promise<void> {
  // Ensure base inventory seed exists if DB was empty
  await ensureInitialSeed();

  const [{ settingsCount }] = await db
    .select({ settingsCount: count() })
    .from(shippingSettings);

  if (Number(settingsCount) > 0) {
    storefrontSeedDone = true;
    return;
  }

  await db.transaction(async (tx) => {
    const [{ existingSettings }] = await tx
      .select({ existingSettings: count() })
      .from(shippingSettings);

    if (Number(existingSettings) > 0) {
      return;
    }

    // 1. Seed Shipping Settings (Sahiwal Local + Nationwide Pakistan)
    await tx.insert(shippingSettings).values({
      localCity: 'Sahiwal',
      localAreas:
        'Farid Town, Shadman Town, Civil Lines, Model Town, High Street, Scheme No. 2, Gulshan-e-Ali',
      localDeliveryCharge: '100.00',
      localMinOrderAmount: '500.00',
      localFreeDeliveryThreshold: '3000.00',
      localEstimatedTime: '2 - 4 Hours (Same Day)',
      nationwideDefaultCharge: '250.00',
      nationwideFreeThreshold: '8000.00',
      nationwideEstimatedTime: '2 - 4 Working Days',
      codEnabled: true,
      storefrontHeadline: 'Fresh Pakistani Groceries & Everyday Essentials Delivered Fast',
      storefrontBannerText:
        'Same-day local delivery in Sahiwal · Nationwide Cash on Delivery across Pakistan',
    });

    // 2. Seed Delivery Zones
    const [{ zoneCount }] = await tx.select({ zoneCount: count() }).from(deliveryZones);
    if (Number(zoneCount) === 0) {
      await tx.insert(deliveryZones).values([
        {
          city: 'Sahiwal',
          deliveryType: 'local',
          deliveryCharge: '100.00',
          freeDeliveryThreshold: '3000.00',
          estimatedTime: '2 - 4 Hours (Same Day)',
          courierName: 'StockPilot Express Rider',
          isActive: true,
        },
        {
          city: 'Lahore',
          deliveryType: 'nationwide',
          deliveryCharge: '200.00',
          freeDeliveryThreshold: '6500.00',
          estimatedTime: '1 - 2 Working Days',
          courierName: 'TCS / Leopards Courier',
          isActive: true,
        },
        {
          city: 'Multan',
          deliveryType: 'nationwide',
          deliveryCharge: '180.00',
          freeDeliveryThreshold: '6000.00',
          estimatedTime: '1 - 2 Working Days',
          courierName: 'TCS / Trax Courier',
          isActive: true,
        },
        {
          city: 'Faisalabad',
          deliveryType: 'nationwide',
          deliveryCharge: '180.00',
          freeDeliveryThreshold: '6000.00',
          estimatedTime: '1 - 2 Working Days',
          courierName: 'TCS / Leopards Courier',
          isActive: true,
        },
        {
          city: 'Islamabad',
          deliveryType: 'nationwide',
          deliveryCharge: '250.00',
          freeDeliveryThreshold: '7500.00',
          estimatedTime: '2 - 3 Working Days',
          courierName: 'TCS Overnight Express',
          isActive: true,
        },
        {
          city: 'Rawalpindi',
          deliveryType: 'nationwide',
          deliveryCharge: '250.00',
          freeDeliveryThreshold: '7500.00',
          estimatedTime: '2 - 3 Working Days',
          courierName: 'TCS / Leopards Courier',
          isActive: true,
        },
        {
          city: 'Karachi',
          deliveryType: 'nationwide',
          deliveryCharge: '300.00',
          freeDeliveryThreshold: '8000.00',
          estimatedTime: '2 - 4 Working Days',
          courierName: 'TCS / BlueEx Courier',
          isActive: true,
        },
      ]);
    }

    // 3. Seed Starter Coupons
    const [{ couponCount }] = await tx.select({ couponCount: count() }).from(coupons);
    if (Number(couponCount) === 0) {
      await tx.insert(coupons).values([
        {
          code: 'WELCOME10',
          description: '10% welcome discount on online grocery orders (up to Rs. 500)',
          discountType: 'percentage',
          discountValue: '10.00',
          minOrderAmount: '1500.00',
          maxDiscountAmount: '500.00',
          expiresAt: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
          usageLimit: 500,
          isActive: true,
        },
        {
          code: 'SAHIWAL150',
          description: 'Flat Rs. 150 off on orders above Rs. 2,000',
          discountType: 'fixed',
          discountValue: '150.00',
          minOrderAmount: '2000.00',
          maxDiscountAmount: null,
          expiresAt: new Date(Date.now() + 120 * 24 * 60 * 60 * 1000),
          usageLimit: 300,
          isActive: true,
        },
        {
          code: 'GROCERY500',
          description: 'Flat Rs. 500 off monthly pantry basket above Rs. 6,000',
          discountType: 'fixed',
          discountValue: '500.00',
          minOrderAmount: '6000.00',
          maxDiscountAmount: null,
          expiresAt: new Date(Date.now() + 120 * 24 * 60 * 60 * 1000),
          usageLimit: 200,
          isActive: true,
        },
      ]);
    }

    // 4. Enrich categories with storefront metadata & Spices & Condiments
    const allCats = await tx.select().from(categories);
    const renamePlan: Record<
      string,
      { name: string; slug: string; order: number; imageUrl: string; description: string }
    > = {
      Grocery: {
        name: 'Grocery & Staples',
        slug: 'grocery-staples',
        order: 1,
        imageUrl: '/src/assets/images/pk_grocery_staples_1795885100838.jpg',
        description: 'Atta, super kernel basmati rice, sugar, cooking oil, ghee, pulses, and salt',
      },
      Beverages: {
        name: 'Beverages',
        slug: 'beverages',
        order: 2,
        imageUrl: '/src/assets/images/pk_beverages_drinks_1795885101612.jpg',
        description: 'Cold drinks, Pakola, Rooh Afza, juices, and bottled mineral water',
      },
      Dairy: {
        name: 'Dairy Products',
        slug: 'dairy-products',
        order: 3,
        imageUrl: '/src/assets/images/pk_dairy_products_1795885103110.jpg',
        description: 'UHT full cream milk packs, fresh dahi yogurt, and dairy butter',
      },
      Snacks: {
        name: 'Snacks & Biscuits',
        slug: 'snacks-biscuits',
        order: 4,
        imageUrl: '/src/assets/images/pk_snacks_biscuits_1795885103264.jpg',
        description: 'Crisps, Kurkure, tea-time biscuits, and Lahori nimko',
      },
      'Personal Care': {
        name: 'Personal Care',
        slug: 'personal-care',
        order: 5,
        imageUrl: '/src/assets/images/pk_personal_care_1795885102996.jpg',
        description: 'Bath soaps, shampoos, oral care, and everyday hygiene essentials',
      },
      Household: {
        name: 'Household Cleaning',
        slug: 'household-cleaning',
        order: 6,
        imageUrl: '/src/assets/images/pk_household_cleaners_1795885102374.jpg',
        description: 'Laundry detergents, dishwash liquids, and surface disinfectants',
      },
      Other: {
        name: 'Stationery and Other Products',
        slug: 'stationery-other',
        order: 8,
        imageUrl: '/src/assets/images/pk_stationery_tea_1795967144359.jpg',
        description: 'Black tea blends, facial tissues, school stationery, and store essentials',
      },
    };

    for (const cat of allCats) {
      const plan = renamePlan[cat.name];
      if (plan && !cat.slug) {
        await tx
          .update(categories)
          .set({
            name: plan.name,
            slug: plan.slug,
            displayOrder: plan.order,
            imageUrl: plan.imageUrl,
            description: plan.description,
            isActive: true,
            updatedAt: new Date(),
          })
          .where(eq(categories.id, cat.id));
      }
    }

    // Ensure Spices & Condiments category exists
    const existingSpices = await tx
      .select()
      .from(categories)
      .where(eq(categories.slug, 'spices-condiments'))
      .limit(1);

    let spicesCategoryId = existingSpices[0]?.id;
    if (!spicesCategoryId) {
      const byName = await tx
        .select()
        .from(categories)
        .where(eq(categories.name, 'Spices & Condiments'))
        .limit(1);
      spicesCategoryId = byName[0]?.id;
    }

    if (!spicesCategoryId) {
      const [insertedSpices] = await tx
        .insert(categories)
        .values({
          name: 'Spices & Condiments',
          slug: 'spices-condiments',
          description: 'Authentic Pakistani masalas, biryani mixes, red chili, and whole spices',
          imageUrl: '/src/assets/images/pk_spices_condiments_1795967144560.jpg',
          displayOrder: 7,
          isActive: true,
        })
        .returning();
      spicesCategoryId = insertedSpices.id;

      // Move Shan masala to Spices & Condiments and add two complementary spices
      await tx
        .update(products)
        .set({
          categoryId: spicesCategoryId,
          imageUrl: '/src/assets/images/pk_spices_condiments_1795967144560.jpg',
          isFeatured: true,
        })
        .where(eq(products.sku, 'SP-OTH-7002'));

      const extraSpiceSkus = [
        {
          name: 'National Red Chili Powder (200g)',
          sku: 'SP-SPI-8001',
          categoryId: spicesCategoryId,
          description: 'Pure sun-dried Pakistani lal mirch powder in sealed 200g pack.',
          imageUrl: '/src/assets/images/pk_spices_condiments_1795967144560.jpg',
          purchasePrice: '215.00',
          sellingPrice: '260.00',
          compareAtPrice: '295.00',
          quantity: 42,
          minStockLevel: 10,
          isActive: true,
          showOnOnlineStore: true,
          isFeatured: false,
        },
        {
          name: 'Shan Turmeric Haldi Powder (200g)',
          sku: 'SP-SPI-8002',
          categoryId: spicesCategoryId,
          description: 'Aromatic golden turmeric powder 200g hygienically packed.',
          imageUrl: '/src/assets/images/pk_spices_condiments_1795967144560.jpg',
          purchasePrice: '185.00',
          sellingPrice: '225.00',
          compareAtPrice: null,
          quantity: 38,
          minStockLevel: 10,
          isActive: true,
          showOnOnlineStore: true,
          isFeatured: false,
        },
      ];

      for (const item of extraSpiceSkus) {
        const dup = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.sku, item.sku))
          .limit(1);
        if (dup.length === 0) {
          await tx.insert(products).values(item);
        }
      }
    }

    // Backfill missing product images for tea/tissue/stationery SKUs
    await tx
      .update(products)
      .set({ imageUrl: '/src/assets/images/pk_stationery_tea_1795967144359.jpg' })
      .where(inArray(products.sku, ['SP-OTH-7001', 'SP-OTH-7003', 'SP-OTH-7004']));

    // Mark curated Featured products for initial storefront showcase
    const featuredSkus = [
      'SP-GRO-1001',
      'SP-GRO-1002',
      'SP-GRO-1004',
      'SP-BEV-2004',
      'SP-DAI-3001',
      'SP-SNA-4003',
      'SP-HOU-6001',
      'SP-OTH-7001',
    ];
    await tx
      .update(products)
      .set({ isFeatured: true })
      .where(inArray(products.sku, featuredSkus));

    // Set Special Offer compareAtPrice on select value items
    const offerComparePrices: Array<{ sku: string; compareAt: string }> = [
      { sku: 'SP-GRO-1001', compareAt: '1650.00' },
      { sku: 'SP-GRO-1002', compareAt: '2150.00' },
      { sku: 'SP-GRO-1004', compareAt: '590.00' },
      { sku: 'SP-DAI-3001', compareAt: '345.00' },
      { sku: 'SP-HOU-6001', compareAt: '740.00' },
      { sku: 'SP-OTH-7001', compareAt: '1750.00' },
    ];
    for (const offer of offerComparePrices) {
      await tx
        .update(products)
        .set({ compareAtPrice: offer.compareAt })
        .where(eq(products.sku, offer.sku));
    }

    // Seed initial customer reviews on flagship products
    const [{ reviewCount }] = await tx.select({ reviewCount: count() }).from(productReviews);
    if (Number(reviewCount) === 0) {
      const flagshipProds = await tx
        .select({ id: products.id, sku: products.sku })
        .from(products)
        .where(inArray(products.sku, ['SP-GRO-1001', 'SP-GRO-1002', 'SP-OTH-7001', 'SP-HOU-6001']));
      const bySku = new Map(flagshipProds.map((p) => [p.sku, p.id]));

      const initialReviews = [
        {
          sku: 'SP-GRO-1001',
          customerName: 'Muhammad Usman (Sahiwal)',
          rating: 5,
          comment: 'Fresh chakki atta bag delivered to Farid Town within 3 hours. Sealed original packing.',
        },
        {
          sku: 'SP-GRO-1002',
          customerName: 'Ayesha Siddiqui (Lahore)',
          rating: 5,
          comment: 'Long grain aged super kernel basmati, great aroma and clean sorting.',
        },
        {
          sku: 'SP-OTH-7001',
          customerName: 'Bilal Khan (Sahiwal)',
          rating: 5,
          comment: 'Authentic Tapal Danedar family pouch at fair market PKR rate.',
        },
        {
          sku: 'SP-HOU-6001',
          customerName: 'Sana Tariq (Multan)',
          rating: 4,
          comment: 'Original Surf Excel pouch arrived properly packed with Cash on Delivery.',
        },
      ];

      for (const r of initialReviews) {
        const pid = bySku.get(r.sku);
        if (pid) {
          await tx.insert(productReviews).values({
            productId: pid,
            customerName: r.customerName,
            rating: r.rating,
            comment: r.comment,
          });
        }
      }
    }
  });
}
