import { count } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  categories,
  products,
  purchaseItems,
  purchases,
  saleItems,
  sales,
  stockMovements,
  suppliers,
} from '../../src/db/schema.ts';

const PK_IMAGES = {
  grocery: '/src/assets/images/pk_grocery_staples_1795885100838.jpg',
  beverages: '/src/assets/images/pk_beverages_drinks_1795885101612.jpg',
  dairy: '/src/assets/images/pk_dairy_products_1795885103110.jpg',
  snacks: '/src/assets/images/pk_snacks_biscuits_1795885103264.jpg',
  personalCare: '/src/assets/images/pk_personal_care_1795885102996.jpg',
  household: '/src/assets/images/pk_household_cleaners_1795885102374.jpg',
} as const;

export async function ensureInitialSeed(adminId?: string) {
  const [{ totalCategories }] = await db.select({ totalCategories: count() }).from(categories);
  if (Number(totalCategories) > 0) {
    return { seeded: false, reason: 'Database already contains data.' };
  }

  return await db.transaction(async (tx) => {
    const [{ existingCats }] = await tx.select({ existingCats: count() }).from(categories);
    if (Number(existingCats) > 0) {
      return { seeded: false, reason: 'Database already contains data.' };
    }

    // 1. Seed 7 Pakistani Retail & General Store Categories
    const insertedCategories = await tx
      .insert(categories)
      .values([
        {
          name: 'Grocery',
          description: 'Atta, basmati rice, sugar, cooking oil, banaspati ghee, pulses, and salt',
        },
        {
          name: 'Beverages',
          description: 'Soft drinks, Pakola, traditional syrups, and bottled mineral water',
        },
        {
          name: 'Dairy',
          description: 'UHT milk packs, fresh yogurt, and dairy butter',
        },
        {
          name: 'Snacks',
          description: 'Crisps, corn snacks, tea biscuits, and traditional nimko',
        },
        {
          name: 'Personal Care',
          description: 'Bath soaps, hair shampoos, and daily hygiene essentials',
        },
        {
          name: 'Household',
          description: 'Laundry detergents, dishwashing liquids, and home cleaners',
        },
        {
          name: 'Other',
          description: 'Black tea, whole & blended spices, facial tissues, and stationery',
        },
      ])
      .returning();

    const catByName = new Map(insertedCategories.map((c) => [c.name, c.id]));

    // 2. Seed Pakistani Wholesale Suppliers
    const insertedSuppliers = await tx
      .insert(suppliers)
      .values([
        {
          name: 'Sahiwal Wholesale Traders',
          contactPerson: 'Tariq Mahmood',
          phone: '+92 300 6924410',
          email: 'orders@sahiwalwholesale.pk',
          address: 'Ghalla Mandi Road, Block Y, Sahiwal',
          notes: 'Primary mandi distributor for atta, basmati rice, sugar, and daal. Net-15 terms.',
        },
        {
          name: 'Punjab Beverages & Dairy Distributors',
          contactPerson: 'Salman Raza',
          phone: '+92 321 4487120',
          email: 'supply@punjabdist.pk',
          address: 'Plot 18, Multan Road Industrial Zone, Lahore',
          notes: 'Twice-weekly chilled & ambient deliveries for beverages and UHT dairy.',
        },
        {
          name: 'Faisalabad FMCG Agencies',
          contactPerson: 'Kamran Siddiqui',
          phone: '+92 333 6512098',
          email: 'dispatch@fsdfmcg.pk',
          address: 'Jhang Road Wholesale Market, Faisalabad',
          notes: 'Authorized distributor for snacks, biscuits, soaps, and laundry detergents.',
        },
        {
          name: 'Karachi Metro Trade Supply',
          contactPerson: 'Bilal Ahmed',
          phone: '+92 345 2198744',
          email: 'b2b@metrotrade.pk',
          address: 'S.I.T.E. Commercial Avenue, Karachi',
          notes: 'Tea, packaged spices, Rose Petal paper goods, and stationery stockist.',
        },
      ])
      .returning();

    const supByName = new Map(insertedSuppliers.map((s) => [s.name, s.id]));

    // 3. Seed Realistic Pakistani Retail Products (PKR pricing)
    const insertedProducts = await tx
      .insert(products)
      .values([
        // Grocery
        {
          name: 'Sunridge Chakki Atta (10kg)',
          sku: 'SP-GRO-1001',
          categoryId: catByName.get('Grocery')!,
          description: 'Stone-ground whole wheat chakki atta in 10kg retail sack.',
          imageUrl: PK_IMAGES.grocery,
          purchasePrice: '1350.00',
          sellingPrice: '1520.00',
          quantity: 45,
          minStockLevel: 10,
        },
        {
          name: 'Guard Super Kernel Basmati Rice (5kg)',
          sku: 'SP-GRO-1002',
          categoryId: catByName.get('Grocery')!,
          description: 'Aged extra-long grain Pakistani super kernel basmati rice.',
          imageUrl: PK_IMAGES.grocery,
          purchasePrice: '1680.00',
          sellingPrice: '1950.00',
          quantity: 32,
          minStockLevel: 8,
        },
        {
          name: 'Madina Refined White Sugar (1kg)',
          sku: 'SP-GRO-1003',
          categoryId: catByName.get('Grocery')!,
          description: 'Clean crystalline refined cane sugar 1kg pack.',
          imageUrl: PK_IMAGES.grocery,
          purchasePrice: '142.00',
          sellingPrice: '165.00',
          quantity: 85,
          minStockLevel: 20,
        },
        {
          name: 'Dalda Cooking Oil Pouch (1 Litre)',
          sku: 'SP-GRO-1004',
          categoryId: catByName.get('Grocery')!,
          description: 'Vitamin A & D fortified pure cooking oil 1L stand-up pouch.',
          imageUrl: PK_IMAGES.grocery,
          purchasePrice: '495.00',
          sellingPrice: '545.00',
          quantity: 64,
          minStockLevel: 15,
        },
        {
          name: 'Habib Banaspati Ghee Tin (2.5kg)',
          sku: 'SP-GRO-1005',
          categoryId: catByName.get('Grocery')!,
          description: 'Traditional granulated banaspati cooking ghee 2.5kg tin.',
          imageUrl: PK_IMAGES.grocery,
          purchasePrice: '1280.00',
          sellingPrice: '1420.00',
          quantity: 18,
          minStockLevel: 6,
        },
        {
          name: 'Supreme Daal Chana (1kg)',
          sku: 'SP-GRO-1006',
          categoryId: catByName.get('Grocery')!,
          description: 'Sorted clean split chickpea lentils 1kg pantry bag.',
          imageUrl: PK_IMAGES.grocery,
          purchasePrice: '275.00',
          sellingPrice: '320.00',
          quantity: 28,
          minStockLevel: 10,
        },
        {
          name: 'Supreme Daal Masoor (1kg)',
          sku: 'SP-GRO-1007',
          categoryId: catByName.get('Grocery')!,
          description: 'Washed red split lentils 1kg pack.',
          imageUrl: PK_IMAGES.grocery,
          purchasePrice: '295.00',
          sellingPrice: '340.00',
          quantity: 6,
          minStockLevel: 10,
        },
        {
          name: 'National Iodized Table Salt (800g)',
          sku: 'SP-GRO-1008',
          categoryId: catByName.get('Grocery')!,
          description: 'Free-flowing iodized Khewra mineral table salt 800g.',
          imageUrl: PK_IMAGES.grocery,
          purchasePrice: '52.00',
          sellingPrice: '68.00',
          quantity: 70,
          minStockLevel: 15,
        },

        // Beverages
        {
          name: 'Coca-Cola PET Bottle (1.5 Litre)',
          sku: 'SP-BEV-2001',
          categoryId: catByName.get('Beverages')!,
          description: 'Chilled carbonated soft drink 1.5L family bottle.',
          imageUrl: PK_IMAGES.beverages,
          purchasePrice: '155.00',
          sellingPrice: '190.00',
          quantity: 96,
          minStockLevel: 24,
        },
        {
          name: 'Pepsi Cola PET Bottle (1.5 Litre)',
          sku: 'SP-BEV-2002',
          categoryId: catByName.get('Beverages')!,
          description: 'Refreshing cola beverage 1.5L family bottle.',
          imageUrl: PK_IMAGES.beverages,
          purchasePrice: '152.00',
          sellingPrice: '185.00',
          quantity: 84,
          minStockLevel: 24,
        },
        {
          name: 'Pakola Ice Cream Soda (1.5 Litre)',
          sku: 'SP-BEV-2003',
          categoryId: catByName.get('Beverages')!,
          description: 'Classic Pakistani emerald green ice cream soda 1.5L.',
          imageUrl: PK_IMAGES.beverages,
          purchasePrice: '145.00',
          sellingPrice: '180.00',
          quantity: 9,
          minStockLevel: 12,
        },
        {
          name: 'Hamdard Rooh Afza Syrup (800ml)',
          sku: 'SP-BEV-2004',
          categoryId: catByName.get('Beverages')!,
          description: 'Traditional herbal rose & fruit concentrate 800ml glass bottle.',
          imageUrl: PK_IMAGES.beverages,
          purchasePrice: '410.00',
          sellingPrice: '480.00',
          quantity: 30,
          minStockLevel: 8,
        },
        {
          name: 'Nestle Pure Life Mineral Water (1.5 Litre)',
          sku: 'SP-BEV-2005',
          categoryId: catByName.get('Beverages')!,
          description: 'Purified drinking water with balanced minerals 1.5L.',
          imageUrl: PK_IMAGES.beverages,
          purchasePrice: '68.00',
          sellingPrice: '90.00',
          quantity: 120,
          minStockLevel: 30,
        },

        // Dairy
        {
          name: "Olper's Full Cream Milk (1 Litre)",
          sku: 'SP-DAI-3001',
          categoryId: catByName.get('Dairy')!,
          description: 'UHT treated full cream dairy milk 1L Tetra Pak.',
          imageUrl: PK_IMAGES.dairy,
          purchasePrice: '278.00',
          sellingPrice: '315.00',
          quantity: 72,
          minStockLevel: 20,
        },
        {
          name: 'Nestle Milkpak UHT Milk (1 Litre)',
          sku: 'SP-DAI-3002',
          categoryId: catByName.get('Dairy')!,
          description: 'Pure UHT homogenized cow & buffalo milk 1L carton.',
          imageUrl: PK_IMAGES.dairy,
          purchasePrice: '282.00',
          sellingPrice: '320.00',
          quantity: 60,
          minStockLevel: 20,
        },
        {
          name: 'Nestle Milkpak Fresh Yogurt (400g)',
          sku: 'SP-DAI-3003',
          categoryId: catByName.get('Dairy')!,
          description: 'Thick creamy chilled plain dahi cup 400g.',
          imageUrl: PK_IMAGES.dairy,
          purchasePrice: '135.00',
          sellingPrice: '165.00',
          quantity: 22,
          minStockLevel: 8,
        },
        {
          name: 'Nurpur Salted Dairy Butter (200g)',
          sku: 'SP-DAI-3004',
          categoryId: catByName.get('Dairy')!,
          description: 'Pure churned Pakistani dairy butter 200g foil brick.',
          imageUrl: PK_IMAGES.dairy,
          purchasePrice: '385.00',
          sellingPrice: '445.00',
          quantity: 0,
          minStockLevel: 6,
        },

        // Snacks
        {
          name: "Lay's Masala Potato Chips (62g)",
          sku: 'SP-SNA-4001',
          categoryId: catByName.get('Snacks')!,
          description: 'Crispy spiced Pakistani masala potato chips party pack.',
          imageUrl: PK_IMAGES.snacks,
          purchasePrice: '78.00',
          sellingPrice: '100.00',
          quantity: 65,
          minStockLevel: 15,
        },
        {
          name: 'Kurkure Chutney Chaska (75g)',
          sku: 'SP-SNA-4002',
          categoryId: catByName.get('Snacks')!,
          description: 'Crunchy corn puffs with tangy mint chutney seasoning.',
          imageUrl: PK_IMAGES.snacks,
          purchasePrice: '75.00',
          sellingPrice: '100.00',
          quantity: 54,
          minStockLevel: 15,
        },
        {
          name: 'Peek Freans Sooper Biscuits (Family Pack)',
          sku: 'SP-SNA-4003',
          categoryId: catByName.get('Snacks')!,
          description: 'Classic egg & milk tea-time biscuits family pack.',
          imageUrl: PK_IMAGES.snacks,
          purchasePrice: '118.00',
          sellingPrice: '145.00',
          quantity: 48,
          minStockLevel: 12,
        },
        {
          name: 'Lahori Special Mix Nimko (250g)',
          sku: 'SP-SNA-4004',
          categoryId: catByName.get('Snacks')!,
          description: 'Savory roasted peanuts, sev, and spiced lentil mix.',
          imageUrl: PK_IMAGES.snacks,
          purchasePrice: '195.00',
          sellingPrice: '250.00',
          quantity: 26,
          minStockLevel: 8,
        },
        {
          name: 'Kolson Slanty Jalapeno Chips (45g)',
          sku: 'SP-SNA-4005',
          categoryId: catByName.get('Snacks')!,
          description: 'Lightly puffed jalapeno-flavored crispy potato snacks.',
          imageUrl: PK_IMAGES.snacks,
          purchasePrice: '42.00',
          sellingPrice: '60.00',
          quantity: 7,
          minStockLevel: 12,
        },

        // Personal Care
        {
          name: 'Lifebuoy Total 10 Soap (115g)',
          sku: 'SP-PER-5001',
          categoryId: catByName.get('Personal Care')!,
          description: 'Germ protection red bath soap bar 115g.',
          imageUrl: PK_IMAGES.personalCare,
          purchasePrice: '112.00',
          sellingPrice: '135.00',
          quantity: 58,
          minStockLevel: 15,
        },
        {
          name: 'Lux Velvet Glow Soap (115g)',
          sku: 'SP-PER-5002',
          categoryId: catByName.get('Personal Care')!,
          description: 'Fragrant jasmine & almond oil moisturizing beauty bar.',
          imageUrl: PK_IMAGES.personalCare,
          purchasePrice: '125.00',
          sellingPrice: '150.00',
          quantity: 44,
          minStockLevel: 12,
        },
        {
          name: 'Sunsilk Thick & Long Shampoo (340ml)',
          sku: 'SP-PER-5003',
          categoryId: catByName.get('Personal Care')!,
          description: 'Biotin & keratin hair strengthening shampoo bottle.',
          imageUrl: PK_IMAGES.personalCare,
          purchasePrice: '560.00',
          sellingPrice: '660.00',
          quantity: 20,
          minStockLevel: 6,
        },
        {
          name: 'Safeguard Pure White Soap (130g)',
          sku: 'SP-PER-5004',
          categoryId: catByName.get('Personal Care')!,
          description: 'Antibacterial family bath soap 130g bar.',
          imageUrl: PK_IMAGES.personalCare,
          purchasePrice: '132.00',
          sellingPrice: '160.00',
          quantity: 38,
          minStockLevel: 10,
        },

        // Household
        {
          name: 'Surf Excel Washing Powder (1kg)',
          sku: 'SP-HOU-6001',
          categoryId: catByName.get('Household')!,
          description: 'Quick-wash stain removal laundry detergent 1kg pouch.',
          imageUrl: PK_IMAGES.household,
          purchasePrice: '590.00',
          sellingPrice: '680.00',
          quantity: 34,
          minStockLevel: 10,
        },
        {
          name: 'Ariel Original Detergent (1kg)',
          sku: 'SP-HOU-6002',
          categoryId: catByName.get('Household')!,
          description: 'Deep clean bright whites & colors laundry powder 1kg.',
          imageUrl: PK_IMAGES.household,
          purchasePrice: '575.00',
          sellingPrice: '665.00',
          quantity: 29,
          minStockLevel: 10,
        },
        {
          name: 'Vim Lemon Dishwash Liquid (500ml)',
          sku: 'SP-HOU-6003',
          categoryId: catByName.get('Household')!,
          description: 'Concentrated lemon power grease-cutting dishwashing liquid.',
          imageUrl: PK_IMAGES.household,
          purchasePrice: '240.00',
          sellingPrice: '290.00',
          quantity: 36,
          minStockLevel: 10,
        },
        {
          name: 'Harpic Power Plus Cleaner (500ml)',
          sku: 'SP-HOU-6004',
          categoryId: catByName.get('Household')!,
          description: 'Disinfectant bathroom & toilet bowl liquid cleaner 500ml.',
          imageUrl: PK_IMAGES.household,
          purchasePrice: '335.00',
          sellingPrice: '395.00',
          quantity: 0,
          minStockLevel: 6,
        },

        // Other
        {
          name: 'Tapal Danedar Black Tea (900g Pouch)',
          sku: 'SP-OTH-7001',
          categoryId: catByName.get('Other')!,
          description: 'Rich Kenyan blend danedar leaf tea 900g economy pack.',
          imageUrl: null,
          purchasePrice: '1420.00',
          sellingPrice: '1590.00',
          quantity: 36,
          minStockLevel: 8,
        },
        {
          name: 'Shan Sindhi Biryani & Garam Masala (100g)',
          sku: 'SP-OTH-7002',
          categoryId: catByName.get('Other')!,
          description: 'Authentic aromatic Pakistani spice mix box.',
          imageUrl: null,
          purchasePrice: '115.00',
          sellingPrice: '145.00',
          quantity: 52,
          minStockLevel: 12,
        },
        {
          name: 'Rose Petal Facial Tissue Box (150 Pulls)',
          sku: 'SP-OTH-7003',
          categoryId: catByName.get('Other')!,
          description: '2-ply soft absorbent pop-up facial tissues box.',
          imageUrl: null,
          purchasePrice: '220.00',
          sellingPrice: '275.00',
          quantity: 40,
          minStockLevel: 10,
        },
        {
          name: 'Dollar Clipper Ballpoint Pens (Pack of 10)',
          sku: 'SP-OTH-7004',
          categoryId: catByName.get('Other')!,
          description: 'Smooth blue ink school & office ballpoint stationery pack.',
          imageUrl: null,
          purchasePrice: '210.00',
          sellingPrice: '280.00',
          quantity: 25,
          minStockLevel: 8,
        },
      ])
      .returning();

    const prodBySku = new Map(insertedProducts.map((p) => [p.sku, p]));

    const now = new Date();
    const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

    // 4. Seed Historical Purchases in PKR across recent months
    const purchaseSeeds = [
      {
        purchaseNumber: 'PO-20260914-4011',
        supplierId: supByName.get('Sahiwal Wholesale Traders')!,
        purchaseDate: daysAgo(74),
        paymentStatus: 'paid',
        notes: 'Mandi bulk restock: Chakki Atta, Basmati Rice, Sugar & Oil',
        lines: [
          { sku: 'SP-GRO-1001', qty: 60, cost: 1350.0 },
          { sku: 'SP-GRO-1002', qty: 40, cost: 1680.0 },
          { sku: 'SP-GRO-1003', qty: 100, cost: 142.0 },
          { sku: 'SP-GRO-1004', qty: 80, cost: 495.0 },
        ],
      },
      {
        purchaseNumber: 'PO-20261009-5204',
        supplierId: supByName.get('Punjab Beverages & Dairy Distributors')!,
        purchaseDate: daysAgo(49),
        paymentStatus: 'paid',
        notes: 'Cold drinks, Rooh Afza, Olpers & Milkpak stock delivery',
        lines: [
          { sku: 'SP-BEV-2001', qty: 120, cost: 155.0 },
          { sku: 'SP-BEV-2002', qty: 100, cost: 152.0 },
          { sku: 'SP-DAI-3001', qty: 90, cost: 278.0 },
          { sku: 'SP-DAI-3002', qty: 75, cost: 282.0 },
        ],
      },
      {
        purchaseNumber: 'PO-20261103-7741',
        supplierId: supByName.get('Faisalabad FMCG Agencies')!,
        purchaseDate: daysAgo(25),
        paymentStatus: 'paid',
        notes: 'Soaps, shampoos, Surf Excel, Ariel & Snacks restock',
        lines: [
          { sku: 'SP-PER-5001', qty: 70, cost: 112.0 },
          { sku: 'SP-PER-5003', qty: 24, cost: 560.0 },
          { sku: 'SP-HOU-6001', qty: 42, cost: 590.0 },
          { sku: 'SP-SNA-4001', qty: 80, cost: 78.0 },
        ],
      },
      {
        purchaseNumber: 'PO-20261121-8830',
        supplierId: supByName.get('Karachi Metro Trade Supply')!,
        purchaseDate: daysAgo(7),
        paymentStatus: 'pending',
        notes: 'Tapal Danedar, Shan Spices, Rose Petal Tissues & Stationery (Net-15)',
        lines: [
          { sku: 'SP-OTH-7001', qty: 45, cost: 1420.0 },
          { sku: 'SP-OTH-7002', qty: 60, cost: 115.0 },
          { sku: 'SP-OTH-7003', qty: 48, cost: 220.0 },
          { sku: 'SP-OTH-7004', qty: 30, cost: 210.0 },
        ],
      },
      {
        purchaseNumber: 'PO-20261126-9120',
        supplierId: supByName.get('Sahiwal Wholesale Traders')!,
        purchaseDate: daysAgo(2),
        paymentStatus: 'partial',
        notes: 'Habib Banaspati Ghee & Daal replenishment (50% advance paid)',
        lines: [
          { sku: 'SP-GRO-1005', qty: 24, cost: 1280.0 },
          { sku: 'SP-GRO-1006', qty: 36, cost: 275.0 },
        ],
      },
    ];

    for (const po of purchaseSeeds) {
      const totalAmount = po.lines.reduce((s, l) => s + l.qty * l.cost, 0);
      const [insertedPo] = await tx
        .insert(purchases)
        .values({
          purchaseNumber: po.purchaseNumber,
          supplierId: po.supplierId,
          purchaseDate: po.purchaseDate,
          totalAmount: totalAmount.toFixed(2),
          paymentStatus: po.paymentStatus,
          notes: po.notes,
          stockApplied: true,
          createdBy: adminId || null,
        })
        .returning();

      for (const line of po.lines) {
        const prod = prodBySku.get(line.sku)!;
        await tx.insert(purchaseItems).values({
          purchaseId: insertedPo.id,
          productId: prod.id,
          quantity: line.qty,
          unitCost: line.cost.toFixed(2),
          lineTotal: (line.qty * line.cost).toFixed(2),
        });

        await tx.insert(stockMovements).values({
          productId: prod.id,
          movementType: 'IN',
          quantity: line.qty,
          previousQuantity: 0,
          newQuantity: line.qty,
          reason: `Purchase ${po.purchaseNumber} restock`,
          referenceType: 'PURCHASE',
          referenceId: insertedPo.id,
          referenceCode: po.purchaseNumber,
          createdBy: adminId || null,
          createdAt: po.purchaseDate,
        });
      }
    }

    // 5. Seed Historical Sales Invoices in PKR (spanning past months + today)
    const saleSeeds = [
      {
        invoiceNumber: 'INV-20260922-1042',
        customerName: 'Al-Madina Bakery Sahiwal',
        customerEmail: 'accounts@almadinabakery.pk',
        saleDate: daysAgo(67),
        discount: 500,
        taxRate: 0,
        paymentMethod: 'Bank Transfer',
        notes: 'Monthly flour, sugar & oil bulk order',
        lines: [
          { sku: 'SP-GRO-1001', qty: 10, price: 1520.0 },
          { sku: 'SP-GRO-1003', qty: 15, price: 165.0 },
          { sku: 'SP-GRO-1004', qty: 12, price: 545.0 },
        ],
      },
      {
        invoiceNumber: 'INV-20261018-2091',
        customerName: 'Ayesha Siddiqui',
        customerEmail: 'ayesha.siddiqui@example.pk',
        saleDate: daysAgo(41),
        discount: 0,
        taxRate: 0,
        paymentMethod: 'Card',
        notes: 'Monthly household grocery & dairy basket',
        lines: [
          { sku: 'SP-GRO-1002', qty: 3, price: 1950.0 },
          { sku: 'SP-DAI-3001', qty: 12, price: 315.0 },
          { sku: 'SP-OTH-7001', qty: 2, price: 1590.0 },
        ],
      },
      {
        invoiceNumber: 'INV-20261110-3318',
        customerName: 'Walk-in Customer',
        customerEmail: '',
        saleDate: daysAgo(18),
        discount: 100,
        taxRate: 0,
        paymentMethod: 'Cash',
        notes: 'Counter POS purchase',
        lines: [
          { sku: 'SP-BEV-2001', qty: 6, price: 190.0 },
          { sku: 'SP-SNA-4001', qty: 8, price: 100.0 },
          { sku: 'SP-SNA-4003', qty: 4, price: 145.0 },
        ],
      },
      {
        invoiceNumber: 'INV-20261124-5107',
        customerName: 'Bilal Khan',
        customerEmail: 'bilal.khan@example.pk',
        saleDate: daysAgo(4),
        discount: 250,
        taxRate: 0,
        paymentMethod: 'Bank Transfer',
        notes: 'Home monthly pantry & personal care',
        lines: [
          { sku: 'SP-GRO-1005', qty: 4, price: 1420.0 },
          { sku: 'SP-HOU-6001', qty: 3, price: 680.0 },
          { sku: 'SP-PER-5003', qty: 2, price: 660.0 },
        ],
      },
      {
        invoiceNumber: 'INV-20261128-9014',
        customerName: 'Hamza Raza',
        customerEmail: 'hamza.raza@example.pk',
        saleDate: daysAgo(0),
        discount: 150,
        taxRate: 0,
        paymentMethod: 'Cash',
        notes: 'Same-day general store billing',
        lines: [
          { sku: 'SP-GRO-1001', qty: 2, price: 1520.0 },
          { sku: 'SP-DAI-3002', qty: 6, price: 320.0 },
          { sku: 'SP-BEV-2004', qty: 2, price: 480.0 },
          { sku: 'SP-PER-5001', qty: 4, price: 135.0 },
        ],
      },
      {
        invoiceNumber: 'INV-20261128-9188',
        customerName: 'Fatima Tariq',
        customerEmail: '',
        saleDate: daysAgo(0),
        discount: 0,
        taxRate: 0,
        paymentMethod: 'Card',
        notes: 'Evening grocery & snacks pickup',
        lines: [
          { sku: 'SP-OTH-7001', qty: 1, price: 1590.0 },
          { sku: 'SP-OTH-7003', qty: 3, price: 275.0 },
          { sku: 'SP-SNA-4004', qty: 2, price: 250.0 },
        ],
      },
    ];

    for (const saleSeed of saleSeeds) {
      const subtotal = Number(
        saleSeed.lines.reduce((s, l) => s + l.qty * l.price, 0).toFixed(2)
      );
      const taxableBase = Math.max(0, Number((subtotal - saleSeed.discount).toFixed(2)));
      const taxAmount = Number(((taxableBase * saleSeed.taxRate) / 100).toFixed(2));
      const totalAmount = Number((taxableBase + taxAmount).toFixed(2));

      const [insertedSale] = await tx
        .insert(sales)
        .values({
          invoiceNumber: saleSeed.invoiceNumber,
          customerName: saleSeed.customerName,
          customerEmail: saleSeed.customerEmail,
          saleDate: saleSeed.saleDate,
          subtotal: subtotal.toFixed(2),
          discount: saleSeed.discount.toFixed(2),
          taxRate: saleSeed.taxRate.toFixed(2),
          taxAmount: taxAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          paymentMethod: saleSeed.paymentMethod,
          notes: saleSeed.notes,
          createdBy: adminId || null,
        })
        .returning();

      for (const line of saleSeed.lines) {
        const prod = prodBySku.get(line.sku)!;
        await tx.insert(saleItems).values({
          saleId: insertedSale.id,
          productId: prod.id,
          quantity: line.qty,
          unitPrice: line.price.toFixed(2),
          lineTotal: (line.qty * line.price).toFixed(2),
        });

        await tx.insert(stockMovements).values({
          productId: prod.id,
          movementType: 'OUT',
          quantity: line.qty,
          previousQuantity: prod.quantity + line.qty,
          newQuantity: prod.quantity,
          reason: `Sale Invoice ${saleSeed.invoiceNumber} (${saleSeed.customerName})`,
          referenceType: 'SALE',
          referenceId: insertedSale.id,
          referenceCode: saleSeed.invoiceNumber,
          createdBy: adminId || null,
          createdAt: saleSeed.saleDate,
        });
      }
    }

    return { seeded: true, products: insertedProducts.length };
  });
}
