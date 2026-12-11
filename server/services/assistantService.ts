import { GoogleGenAI, ThinkingLevel, Type, type Content, type FunctionDeclaration } from '@google/genai';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { ensureStorefrontSeed } from '../../database/seed/storefrontSeed.ts';
import { db } from '../../src/db/index.ts';
import {
  adminProfiles,
  categories,
  onlineOrderItems,
  onlineOrders,
  onlineOrderStatusHistory,
  products,
  shippingSettings,
} from '../../src/db/schema.ts';
import { AppError } from '../utils/errors.ts';

const DEFAULT_XAI_BASE_URL = 'https://api.x.ai/v1';
const DEFAULT_XAI_MODEL = 'grok-4.7';
const XAI_MODEL_FALLBACK_CANDIDATES = [
  'grok-4.7',
  'grok-4.6',
  'grok-4.5',
  'grok-4.3',
  'grok-4.20-0309-non-reasoning',
  'grok-4.20-0309-reasoning',
  'grok-4',
  'grok-3',
];
const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
const GEMINI_SECONDARY_MODEL = 'gemini-3.1-flash-lite';

const CATALOG_CACHE_TTL_MS = 5000;
const POLICIES_CACHE_TTL_MS = 60000;
const MODEL_AVAILABILITY_TTL_MS = 5 * 60 * 1000;
const XAI_TRANSIENT_COOLDOWN_MS = 60000;
const XAI_AUTH_OR_MODEL_COOLDOWN_MS = 5 * 60 * 1000;
const GEMINI_PRIMARY_COOLDOWN_MS = 60000;

const publicProductFilter = and(
  eq(products.isActive, true),
  eq(products.showOnOnlineStore, true)
);

// Maps common English, Roman Urdu, Urdu script, and spelling variants to catalog keywords
const MULTILINGUAL_SYNONYMS: Array<[RegExp, string[]]> = [
  [/(?<![\p{L}\p{N}_])(atta|ata|aata|flour|flr|chakki|آٹا|چکی)(?![\p{L}\p{N}_])/iu, ['atta', 'flour', 'chakki']],
  [/(?<![\p{L}\p{N}_])(chawal|chaawal|chawel|chwl|rice|basmati|basmti|bamsati|sella|چاول|باسمتی)(?![\p{L}\p{N}_])/iu, ['rice', 'basmati']],
  [/(?<![\p{L}\p{N}_])(tel|oil|cookng|cokng|cooking oil|mezan|meezan|dalda|تیل|کوکنگ آئل|آئل)(?![\p{L}\p{N}_])/iu, ['oil', 'cooking oil', 'dalda']],
  [/(?<![\p{L}\p{N}_])(ghee|ghi|banaspati|گھی)(?![\p{L}\p{N}_])/iu, ['ghee', 'banaspati']],
  [/(?<![\p{L}\p{N}_])(cheeni|chini|chne|sugar|shugar|sugr|چینی)(?![\p{L}\p{N}_])/iu, ['sugar']],
  [/(?<![\p{L}\p{N}_])(daal|dal|lentil|lentils|chana|masoor|moong|دال|مسور|چنا)(?![\p{L}\p{N}_])/iu, ['daal', 'chana', 'masoor']],
  [/(?<![\p{L}\p{N}_])(namak|nmk|salt|نمک)(?![\p{L}\p{N}_])/iu, ['salt']],
  [/(?<![\p{L}\p{N}_])(chai|chaye|tea|patti|pati|tapal|lipton|چائے|پتی)(?![\p{L}\p{N}_])/iu, ['tea', 'tapal', 'lipton']],
  [/(?<![\p{L}\p{N}_])(doodh|dodh|milk|mlk|olpers|milkpak|دودھ)(?![\p{L}\p{N}_])/iu, ['milk', 'olpers', 'milkpak']],
  [/(?<![\p{L}\p{N}_])(dahi|yogurt|yoghurt|دہی)(?![\p{L}\p{N}_])/iu, ['yogurt']],
  [/(?<![\p{L}\p{N}_])(makhan|butter|مکھن)(?![\p{L}\p{N}_])/iu, ['butter']],
  [/(?<![\p{L}\p{N}_])(pani|paani|water|nestle|پانی)(?![\p{L}\p{N}_])/iu, ['water', 'nestle']],
  [/(?<![\p{L}\p{N}_])(sharbat|drink|juice|cold drink|soda|مشروب|شربت)(?![\p{L}\p{N}_])/iu, ['coca', 'pepsi', 'pakola', 'rooh afza']],
  [/(?<![\p{L}\p{N}_])(sabun|saboon|soap|sope|lifebuoy|lux|safeguard|صابن)(?![\p{L}\p{N}_])/iu, ['soap', 'lifebuoy', 'lux', 'safeguard']],
  [/(?<![\p{L}\p{N}_])(kapray|surf|sarf|washing|detergent|deterjent|ariel|سرف|دھونے)(?![\p{L}\p{N}_])/iu, ['surf', 'ariel', 'detergent']],
  [/(?<![\p{L}\p{N}_])(bartan|dishwash|vim|harpic|برتن)(?![\p{L}\p{N}_])/iu, ['vim', 'harpic']],
  [/(?<![\p{L}\p{N}_])(biskut|biscuit|bisct|snacks|chips|nimko|sooper|lays|نمکو|بسکٹ|چپس)(?![\p{L}\p{N}_])/iu, ['sooper', 'lays', 'kurkure', 'nimko', 'biscuit']],
  [/(?<![\p{L}\p{N}_])(masala|masalay|spices|shan|مصالحہ|مسالہ)(?![\p{L}\p{N}_])/iu, ['shan', 'spice', 'masala']],
  [/(?<![\p{L}\p{N}_])(rashan|ration|grocery|grocerry|glocery|groceries|monthly|ghar|ghra|saman|saaman|راشن|سودا)(?![\p{L}\p{N}_])/iu, ['atta', 'rice', 'oil', 'sugar', 'daal', 'tea', 'milk']],
];

export interface AssistantProductItem {
  id: string;
  name: string;
  sku: string;
  categoryId: string;
  categoryName: string;
  description: string;
  imageUrl: string | null;
  sellingPrice: number;
  compareAtPrice: number | null;
  quantity: number;
  minStockLevel: number;
  isFeatured: boolean;
  inStock: boolean;
}

export interface AssistantGroceryPlanItem extends AssistantProductItem {
  recommendedQty: number;
  lineTotal: number;
  isEstimate: true;
}

export interface AssistantGroceryPlan {
  budgetPkr: number;
  totalPkr: number;
  remainingPkr: number;
  withinBudget: boolean;
  overBudgetBy: number;
  isEstimate: true;
  requiresConfirmation: true;
  note: string;
  items: AssistantGroceryPlanItem[];
}

export interface AssistantComparisonResult {
  products: AssistantProductItem[];
  cheapestInStockId: string | null;
  cheapestOverallId: string | null;
  priceDifferencePkr: number | null;
}

export interface AssistantAlternativesResult {
  requestedQuery: string;
  status: 'out_of_stock' | 'not_carried' | 'available';
  matchedUnavailableProduct: AssistantProductItem | null;
  alternatives: AssistantProductItem[];
  autoReplaced: false;
}

export interface AssistantOrderSupportResult {
  authenticated: boolean;
  found: boolean;
  message: string;
  orders: Array<{
    id: string;
    orderNumber: string;
    orderStatus: string;
    paymentMethod: string;
    paymentStatus: string;
    shippingStatus: string;
    courierName: string;
    trackingNumber: string;
    city: string;
    totalAmount: number;
    deliveryCharge: number;
    createdAt: string;
    canCancelOnline: boolean;
    canRequestCancellation: boolean;
    items: Array<{
      productName: string;
      sku: string;
      quantity: number;
      lineTotal: number;
    }>;
    recentHistory: Array<{
      status: string;
      note: string;
      createdAt: string;
    }>;
  }>;
  policies: {
    cancellationRule: string;
    returnRule: string;
    codRule: string;
    storePhone: string;
    storeCity: string;
    storeName: string;
  };
}

export interface AssistantChatResponse {
  reply: string;
  language: 'en' | 'ur' | 'roman-ur';
  provider: 'grok' | 'gemini';
  model: string;
  latencyMs: number;
  fallbackUsed: boolean;
  suggestedProducts: AssistantProductItem[];
  comparison: AssistantComparisonResult | null;
  alternatives: AssistantAlternativesResult | null;
  groceryPlan: AssistantGroceryPlan | null;
  orderSupport: AssistantOrderSupportResult | null;
  requiresConfirmation: boolean;
}

export function redactSecrets(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/xai-[0-9A-Za-z_-]{12,}/gi, '[REDACTED_XAI_KEY]')
    .replace(/sk-[0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/([?&](?:key|api_key|token)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{10,}/gi, 'Bearer [REDACTED_TOKEN]');
}

function getProviderConfig() {
  const xaiApiKey = (process.env.XAI_API_KEY || '').trim();
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  const rawBaseUrl = (process.env.XAI_BASE_URL || DEFAULT_XAI_BASE_URL).trim().replace(/\/+$/, '');
  const xaiBaseUrl = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/.*)?$/i.test(rawBaseUrl)
    ? rawBaseUrl
    : DEFAULT_XAI_BASE_URL;
  const preferredXaiModel = (process.env.XAI_MODEL || DEFAULT_XAI_MODEL).trim() || DEFAULT_XAI_MODEL;
  const parsedTimeout = Number(process.env.AI_PROVIDER_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout >= 3000 && parsedTimeout <= 25000
      ? Math.round(parsedTimeout)
      : 12000;

  return {
    xaiApiKey,
    geminiApiKey,
    hasXaiKey: xaiApiKey.length > 0,
    hasGeminiKey: geminiApiKey.length > 0,
    xaiBaseUrl,
    preferredXaiModel,
    timeoutMs,
  };
}

export function getAssistantProviderConfigStatus() {
  const cfg = getProviderConfig();
  return {
    grokConfigured: cfg.hasXaiKey,
    geminiConfigured: cfg.hasGeminiKey,
    preferredXaiModel: cfg.preferredXaiModel,
    geminiFallbackModels: [GEMINI_PRIMARY_MODEL, GEMINI_SECONDARY_MODEL],
    timeoutMs: cfg.timeoutMs,
  };
}

export function logAssistantProviderStartupStatus(): void {
  const status = getAssistantProviderConfigStatus();
  if (!status.grokConfigured && !status.geminiConfigured) {
    console.warn(
      '[AI Assistant] Configuration missing: neither XAI_API_KEY nor GEMINI_API_KEY is set in Settings > Secrets.'
    );
    return;
  }
  console.info(
    `[AI Assistant] Provider config ready: grokPrimary=${status.grokConfigured} (${status.preferredXaiModel}), geminiFallback=${status.geminiConfigured} (${status.geminiFallbackModels.join(' -> ')}), timeoutMs=${status.timeoutMs}`
  );
}

function toAssistantProduct(row: {
  id: string;
  name: string;
  sku: string;
  categoryId: string;
  categoryName: string;
  description: string;
  imageUrl: string | null;
  sellingPrice: string;
  compareAtPrice: string | null;
  quantity: number;
  minStockLevel: number;
  isFeatured: boolean;
}): AssistantProductItem {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    categoryId: row.categoryId,
    categoryName: row.categoryName,
    description: row.description,
    imageUrl: row.imageUrl,
    sellingPrice: Number(row.sellingPrice),
    compareAtPrice: row.compareAtPrice ? Number(row.compareAtPrice) : null,
    quantity: row.quantity,
    minStockLevel: row.minStockLevel,
    isFeatured: row.isFeatured,
    inStock: row.quantity > 0,
  };
}

function expandSearchKeywords(rawQuery: string): string[] {
  const cleaned = rawQuery.trim();
  if (!cleaned) return [];
  const terms = new Set<string>([cleaned]);

  for (const [pattern, mapped] of MULTILINGUAL_SYNONYMS) {
    if (pattern.test(cleaned)) {
      for (const word of mapped) terms.add(word);
    }
  }

  for (const token of cleaned.split(/[\s,،]+/).map((t) => t.trim()).filter((t) => t.length >= 2)) {
    terms.add(token);
  }
  return Array.from(terms).slice(0, 14);
}

export function detectQueryLanguage(text: string): 'en' | 'ur' | 'roman-ur' {
  if (/[\u0600-\u06FF]/.test(text)) {
    return 'ur';
  }
  if (
    /\b(mein|mai|mujhe|mujh|muhy|mujhy|chahiye|chahye|dikhao|dikha|dikhaein|batao|bataein|bta|btain|bana|banado|bana do|kar do|de do|bata do|bana dein|khareed|lena|kena|sasta|sbse|sabse|mehnga|paisay|rupay|rupy|kitne|kitny|kaun|kon|konsa|knsa|rashan|saman|saaman|ghar|ghra|atta|chawal|cheeni|doodh|sabun|hai|hain|kya|ke|ki|ka|wo|dein|salam|assalam|shukriya|kaise|bhai|yaar)\b/i.test(
      text
    )
  ) {
    return 'roman-ur';
  }
  return 'en';
}

const baseProductColumns = {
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
};

let catalogCache: { expiresAt: number; items: AssistantProductItem[] } | null = null;
let catalogInFlight: Promise<AssistantProductItem[]> | null = null;

export function invalidateAssistantCatalogCache(): void {
  catalogCache = null;
}

async function getLiveCatalogSnapshot(): Promise<AssistantProductItem[]> {
  const now = Date.now();
  if (catalogCache && now < catalogCache.expiresAt) {
    return catalogCache.items;
  }
  if (catalogInFlight) {
    return catalogInFlight;
  }

  catalogInFlight = (async () => {
    await ensureStorefrontSeed();
    const rows = await db
      .select(baseProductColumns)
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(publicProductFilter)
      .orderBy(desc(products.isFeatured), asc(products.sellingPrice), asc(products.name));

    const items = rows.map(toAssistantProduct);
    catalogCache = {
      expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
      items,
    };
    return items;
  })().finally(() => {
    catalogInFlight = null;
  });

  return catalogInFlight;
}

function matchesProductKeywords(item: AssistantProductItem, lowerKeywords: string[]): boolean {
  if (lowerKeywords.length === 0) return true;
  const nameLower = item.name.toLowerCase();
  const descLower = item.description.toLowerCase();
  const catLower = item.categoryName.toLowerCase();
  return lowerKeywords.some(
    (kw) => nameLower.includes(kw) || descLower.includes(kw) || catLower.includes(kw)
  );
}

// 1. Controlled Search Tool
export async function searchStoreProducts(params: {
  query?: string;
  categoryName?: string;
  minPrice?: number;
  maxPrice?: number;
  inStockOnly?: boolean;
  sortBy?: 'price_asc' | 'price_desc' | 'featured';
  limit?: number;
}): Promise<AssistantProductItem[]> {
  const catalog = await getLiveCatalogSnapshot();
  const limit = Math.min(24, Math.max(1, params.limit || 10));
  const categoryLower = params.categoryName?.trim().toLowerCase() || '';
  const lowerKeywords = params.query
    ? expandSearchKeywords(params.query).map((k) => k.toLowerCase())
    : [];

  const filtered = catalog.filter((item) => {
    if (categoryLower && !item.categoryName.toLowerCase().includes(categoryLower)) return false;
    if (params.minPrice !== undefined && Number.isFinite(params.minPrice) && params.minPrice > 0) {
      if (item.sellingPrice < params.minPrice) return false;
    }
    if (params.maxPrice !== undefined && Number.isFinite(params.maxPrice) && params.maxPrice > 0) {
      if (item.sellingPrice > params.maxPrice) return false;
    }
    if (params.inStockOnly && !item.inStock) return false;
    if (!matchesProductKeywords(item, lowerKeywords)) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (params.sortBy === 'price_asc') {
      return a.sellingPrice - b.sellingPrice || a.name.localeCompare(b.name);
    }
    if (params.sortBy === 'price_desc') {
      return b.sellingPrice - a.sellingPrice || a.name.localeCompare(b.name);
    }
    return (
      Number(b.isFeatured) - Number(a.isFeatured) ||
      a.sellingPrice - b.sellingPrice ||
      a.name.localeCompare(b.name)
    );
  });

  return sorted.slice(0, limit);
}

// 2. Product Comparison Tool
export async function compareStoreProducts(params: {
  productIds?: string[];
  queryTerms?: string[];
}): Promise<AssistantComparisonResult> {
  const catalog = await getLiveCatalogSnapshot();
  const matched = new Map<string, AssistantProductItem>();

  if (params.productIds && params.productIds.length > 0) {
    const idSet = new Set(params.productIds);
    for (const item of catalog) {
      if (idSet.has(item.id)) {
        matched.set(item.id, item);
      }
    }
  }

  if (params.queryTerms && params.queryTerms.length > 0) {
    for (const term of params.queryTerms.slice(0, 4)) {
      const found = await searchStoreProducts({ query: term, limit: 3 });
      for (const item of found) {
        if (!matched.has(item.id) && matched.size < 4) {
          matched.set(item.id, item);
        }
      }
    }
  }

  const list = Array.from(matched.values()).slice(0, 4);
  if (list.length === 0) {
    return {
      products: [],
      cheapestInStockId: null,
      cheapestOverallId: null,
      priceDifferencePkr: null,
    };
  }

  const sortedByPrice = [...list].sort((a, b) => a.sellingPrice - b.sellingPrice);
  const inStockSorted = sortedByPrice.filter((p) => p.inStock);
  const priceDiff =
    sortedByPrice.length >= 2
      ? Number((sortedByPrice[sortedByPrice.length - 1].sellingPrice - sortedByPrice[0].sellingPrice).toFixed(2))
      : null;

  return {
    products: list,
    cheapestInStockId: inStockSorted[0]?.id ?? null,
    cheapestOverallId: sortedByPrice[0]?.id ?? null,
    priceDifferencePkr: priceDiff,
  };
}

// 3. Alternative Product Finder Tool (Never auto-replaces)
export async function findAlternativeProducts(params: {
  unavailableProductName: string;
  categoryHint?: string;
  maxPrice?: number;
}): Promise<AssistantAlternativesResult> {
  const catalog = await getLiveCatalogSnapshot();
  const cleanName = params.unavailableProductName.trim();

  const exactOrSimilar = await searchStoreProducts({
    query: cleanName,
    inStockOnly: false,
    limit: 6,
  });

  const matchedOutOfStock = exactOrSimilar.find((p) => !p.inStock) || null;
  const matchedAvailable = exactOrSimilar.filter((p) => p.inStock);

  const alternativesMap = new Map<string, AssistantProductItem>();

  if (matchedOutOfStock) {
    const siblings = catalog
      .filter(
        (item) =>
          item.categoryId === matchedOutOfStock.categoryId &&
          item.inStock &&
          item.id !== matchedOutOfStock.id &&
          (!params.maxPrice || params.maxPrice <= 0 || item.sellingPrice <= params.maxPrice)
      )
      .sort((a, b) => a.sellingPrice - b.sellingPrice || Number(b.isFeatured) - Number(a.isFeatured))
      .slice(0, 5);

    for (const r of siblings) {
      alternativesMap.set(r.id, r);
    }
  }

  if (alternativesMap.size < 4) {
    for (const p of matchedAvailable) {
      if (
        !matchedOutOfStock &&
        p.name.toLowerCase().includes(cleanName.toLowerCase()) &&
        p.inStock
      ) {
        alternativesMap.set(p.id, p);
      }
    }
  }

  if (alternativesMap.size < 4 && (params.categoryHint || cleanName)) {
    const fallbackByCategory = await searchStoreProducts({
      categoryName: params.categoryHint,
      query: params.categoryHint ? undefined : cleanName,
      maxPrice: params.maxPrice,
      inStockOnly: true,
      sortBy: 'price_asc',
      limit: 5,
    });
    for (const p of fallbackByCategory) {
      if (p.id !== matchedOutOfStock?.id) {
        alternativesMap.set(p.id, p);
      }
    }
  }

  const alternatives = Array.from(alternativesMap.values()).slice(0, 4);
  const status: AssistantAlternativesResult['status'] = matchedOutOfStock
    ? 'out_of_stock'
    : matchedAvailable.some((p) => p.name.toLowerCase().includes(cleanName.toLowerCase()))
      ? 'available'
      : 'not_carried';

  return {
    requestedQuery: cleanName,
    status,
    matchedUnavailableProduct: matchedOutOfStock,
    alternatives,
    autoReplaced: false,
  };
}

// 4. Smart Budget Grocery Planner Tool
export async function buildBudgetGroceryPlan(params: {
  budgetPkr: number;
  focusQuery?: string;
  categories?: string[];
  maxItems?: number;
}): Promise<AssistantGroceryPlan> {
  const catalog = await getLiveCatalogSnapshot();
  const inStockCatalog = catalog.filter((item) => item.inStock);
  const budgetPkr = Number(Math.max(1, params.budgetPkr).toFixed(2));
  const maxItems = Math.min(20, Math.max(1, params.maxItems || 10));

  const catFilters = (params.categories || [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);

  const genericPlanWords = /\b(grocery|groceries|monthly|household|essential|essentials|rashan|ration|saman|list|budget)\b/gi;
  const narrowedFocus = (params.focusQuery || '').replace(genericPlanWords, '').trim();
  const focusKeywords =
    narrowedFocus.length >= 3 ? expandSearchKeywords(narrowedFocus).map((k) => k.toLowerCase()) : [];

  let candidates = inStockCatalog.filter((item) => {
    if (
      catFilters.length > 0 &&
      !catFilters.some((cf) => item.categoryName.toLowerCase().includes(cf))
    ) {
      return false;
    }
    if (focusKeywords.length > 0 && !matchesProductKeywords(item, focusKeywords)) {
      return false;
    }
    return true;
  });

  if (candidates.length === 0) {
    candidates = inStockCatalog;
  }

  candidates = [...candidates]
    .sort(
      (a, b) =>
        a.sellingPrice - b.sellingPrice ||
        Number(b.isFeatured) - Number(a.isFeatured) ||
        a.name.localeCompare(b.name)
    )
    .slice(0, 60);

  const selected = new Map<string, AssistantGroceryPlanItem>();
  let runningTotal = 0;

  const categoryOrder = ['Grocery', 'Dairy', 'Beverages', 'Household', 'Personal Care', 'Snacks', 'Other'];
  const byCategory = new Map<string, AssistantProductItem[]>();
  for (const item of candidates) {
    const list = byCategory.get(item.categoryName) || [];
    list.push(item);
    byCategory.set(item.categoryName, list);
  }

  const orderedCategories = [
    ...categoryOrder.filter((c) => byCategory.has(c)),
    ...Array.from(byCategory.keys()).filter((c) => !categoryOrder.includes(c)),
  ];

  let round = 0;
  let addedInRound = true;
  while (addedInRound && selected.size < maxItems && round < 5) {
    addedInRound = false;
    for (const catName of orderedCategories) {
      if (selected.size >= maxItems) break;
      const list = byCategory.get(catName) || [];
      const pick = list[round];
      if (!pick) continue;
      if (runningTotal + pick.sellingPrice <= budgetPkr) {
        selected.set(pick.id, {
          ...pick,
          recommendedQty: 1,
          lineTotal: Number(pick.sellingPrice.toFixed(2)),
          isEstimate: true,
        });
        runningTotal = Number((runningTotal + pick.sellingPrice).toFixed(2));
        addedInRound = true;
      }
    }
    round += 1;
  }

  for (const pick of candidates) {
    if (selected.size >= maxItems) break;
    if (selected.has(pick.id)) continue;
    if (runningTotal + pick.sellingPrice <= budgetPkr) {
      selected.set(pick.id, {
        ...pick,
        recommendedQty: 1,
        lineTotal: Number(pick.sellingPrice.toFixed(2)),
        isEstimate: true,
      });
      runningTotal = Number((runningTotal + pick.sellingPrice).toFixed(2));
    }
  }

  const items = Array.from(selected.values());
  const withinBudget = runningTotal <= budgetPkr;
  const remainingPkr = Number(Math.max(0, budgetPkr - runningTotal).toFixed(2));
  const overBudgetBy = withinBudget ? 0 : Number((runningTotal - budgetPkr).toFixed(2));

  const note =
    items.length > 0
      ? 'Estimated quantities based on current StockPilot catalog prices and live stock. Review or adjust quantities before adding to your cart.'
      : `No single in-stock product is priced at or below Rs. ${budgetPkr.toFixed(2)}. Let me know if you would like to increase your budget.`;

  return {
    budgetPkr,
    totalPkr: runningTotal,
    remainingPkr,
    withinBudget,
    overBudgetBy,
    isEstimate: true,
    requiresConfirmation: true,
    note,
    items,
  };
}

let storePoliciesCache: {
  expiresAt: number;
  policies: AssistantOrderSupportResult['policies'];
} | null = null;

async function getStorePolicies(): Promise<AssistantOrderSupportResult['policies']> {
  const now = Date.now();
  if (storePoliciesCache && now < storePoliciesCache.expiresAt) {
    return storePoliciesCache.policies;
  }

  const [adminRows, shippingRows] = await Promise.all([
    db
      .select({
        businessName: adminProfiles.businessName,
        businessPhone: adminProfiles.businessPhone,
        city: adminProfiles.city,
      })
      .from(adminProfiles)
      .limit(1),
    db.select({ localCity: shippingSettings.localCity }).from(shippingSettings).limit(1),
  ]);

  const storeName = adminRows[0]?.businessName || 'StockPilot General Store';
  const storePhone = adminRows[0]?.businessPhone || '03079800829';
  const storeCity = adminRows[0]?.city || shippingRows[0]?.localCity || 'Sahiwal';

  const policies: AssistantOrderSupportResult['policies'] = {
    cancellationRule:
      'Pending orders can be cancelled immediately from My Orders (stock restores automatically). Confirmed orders submit a cancellation request for admin confirmation. Orders already Processing, Shipped, Out for Delivery, or Delivered require contacting store support.',
    returnRule:
      'Returns require authorized store approval and physical parcel verification before inventory restocking and refund processing.',
    codRule:
      'Cash on Delivery orders are paid in cash to the StockPilot rider or courier upon parcel arrival.',
    storePhone,
    storeCity,
    storeName,
  };

  storePoliciesCache = {
    expiresAt: now + POLICIES_CACHE_TTL_MS,
    policies,
  };
  return policies;
}

// 5. Authenticated Customer-Scoped Order Support Tool
export async function getCustomerOrderSupport(
  authenticatedCustomerId: string | null | undefined,
  orderNumber?: string
): Promise<AssistantOrderSupportResult> {
  if (!authenticatedCustomerId) {
    const policies = await getStorePolicies();
    return {
      authenticated: false,
      found: false,
      message:
        'Please sign in to your StockPilot customer account first so I can securely check your personal order status and delivery tracking.',
      orders: [],
      policies,
    };
  }

  const normalizedOrderNum = orderNumber?.trim().toLowerCase() || '';
  const whereClause = normalizedOrderNum
    ? and(
        eq(onlineOrders.customerId, authenticatedCustomerId),
        sql`lower(${onlineOrders.orderNumber}) = ${normalizedOrderNum}`
      )
    : eq(onlineOrders.customerId, authenticatedCustomerId);

  const [policies, matchedOrders] = await Promise.all([
    getStorePolicies(),
    db
      .select({
        id: onlineOrders.id,
        orderNumber: onlineOrders.orderNumber,
        orderStatus: onlineOrders.orderStatus,
        paymentMethod: onlineOrders.paymentMethod,
        paymentStatus: onlineOrders.paymentStatus,
        shippingStatus: onlineOrders.shippingStatus,
        courierName: onlineOrders.courierName,
        trackingNumber: onlineOrders.trackingNumber,
        city: onlineOrders.city,
        totalAmount: onlineOrders.totalAmount,
        deliveryCharge: onlineOrders.deliveryCharge,
        createdAt: onlineOrders.createdAt,
        cancellationRequested: onlineOrders.cancellationRequested,
      })
      .from(onlineOrders)
      .where(whereClause)
      .orderBy(desc(onlineOrders.createdAt))
      .limit(5),
  ]);

  if (matchedOrders.length === 0) {
    return {
      authenticated: true,
      found: false,
      message: orderNumber?.trim()
        ? `No order matching "${orderNumber.trim()}" was found under your signed-in account.`
        : 'You have not placed any online orders yet under your signed-in account.',
      orders: [],
      policies,
    };
  }

  const orderIds = matchedOrders.map((o) => o.id);
  const [itemRows, historyRows] = await Promise.all([
    db
      .select({
        orderId: onlineOrderItems.orderId,
        productName: onlineOrderItems.productName,
        sku: onlineOrderItems.sku,
        quantity: onlineOrderItems.quantity,
        lineTotal: onlineOrderItems.lineTotal,
      })
      .from(onlineOrderItems)
      .where(inArray(onlineOrderItems.orderId, orderIds)),
    db
      .select({
        orderId: onlineOrderStatusHistory.orderId,
        newStatus: onlineOrderStatusHistory.newStatus,
        note: onlineOrderStatusHistory.note,
        createdAt: onlineOrderStatusHistory.createdAt,
      })
      .from(onlineOrderStatusHistory)
      .where(inArray(onlineOrderStatusHistory.orderId, orderIds))
      .orderBy(desc(onlineOrderStatusHistory.createdAt)),
  ]);

  const enrichedOrders = matchedOrders.map((ord) => ({
    id: ord.id,
    orderNumber: ord.orderNumber,
    orderStatus: ord.orderStatus,
    paymentMethod: ord.paymentMethod,
    paymentStatus: ord.paymentStatus,
    shippingStatus: ord.shippingStatus,
    courierName: ord.courierName,
    trackingNumber: ord.trackingNumber,
    city: ord.city,
    totalAmount: Number(ord.totalAmount),
    deliveryCharge: Number(ord.deliveryCharge),
    createdAt: ord.createdAt.toISOString(),
    canCancelOnline: ord.orderStatus === 'Pending',
    canRequestCancellation: ord.orderStatus === 'Confirmed' && !ord.cancellationRequested,
    items: itemRows
      .filter((it) => it.orderId === ord.id)
      .map((it) => ({
        productName: it.productName,
        sku: it.sku,
        quantity: it.quantity,
        lineTotal: Number(it.lineTotal),
      })),
    recentHistory: historyRows
      .filter((h) => h.orderId === ord.id)
      .slice(0, 4)
      .map((h) => ({
        status: h.newStatus,
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      })),
  }));

  return {
    authenticated: true,
    found: true,
    message: `Found ${enrichedOrders.length} order(s) belonging to your account.`,
    orders: enrichedOrders,
    policies,
  };
}

// 6. Confirm & Validate Cart Additions Against Live PostgreSQL Stock & Price (NEVER cached)
export async function confirmAssistantCartItems(
  requestedItems: Array<{ productId: string; quantity: number }>
) {
  await ensureStorefrontSeed();
  invalidateAssistantCatalogCache();
  const ids = Array.from(new Set(requestedItems.map((i) => i.productId)));
  if (ids.length === 0) {
    throw new AppError('Select at least one product to add to your cart.', 400);
  }

  const rows = await db
    .select({
      ...baseProductColumns,
      createdAt: products.createdAt,
    })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .where(and(publicProductFilter, inArray(products.id, ids)));

  const productMap = new Map(rows.map((r) => [r.id, r]));
  const approvedItems: Array<{
    product: {
      id: string;
      name: string;
      sku: string;
      categoryId: string;
      categoryName: string;
      description: string;
      imageUrl: string | null;
      sellingPrice: string;
      compareAtPrice: string | null;
      quantity: number;
      minStockLevel: number;
      isFeatured: boolean;
      createdAt: string;
    };
    requestedQuantity: number;
    approvedQuantity: number;
  }> = [];
  const rejectedItems: Array<{ productId: string; name: string; reason: string }> = [];

  for (const item of requestedItems) {
    const row = productMap.get(item.productId);
    if (!row) {
      rejectedItems.push({
        productId: item.productId,
        name: 'Unavailable Product',
        reason: 'This product is no longer listed on the online store.',
      });
      continue;
    }
    if (row.quantity <= 0) {
      rejectedItems.push({
        productId: row.id,
        name: row.name,
        reason: `"${row.name}" is currently out of stock.`,
      });
      continue;
    }

    const approvedQty = Math.min(item.quantity, row.quantity);
    approvedItems.push({
      product: {
        id: row.id,
        name: row.name,
        sku: row.sku,
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        description: row.description,
        imageUrl: row.imageUrl,
        sellingPrice: row.sellingPrice,
        compareAtPrice: row.compareAtPrice,
        quantity: row.quantity,
        minStockLevel: row.minStockLevel,
        isFeatured: row.isFeatured,
        createdAt: row.createdAt.toISOString(),
      },
      requestedQuantity: item.quantity,
      approvedQuantity: approvedQty,
    });
  }

  if (approvedItems.length === 0) {
    throw new AppError(
      rejectedItems[0]?.reason || 'Selected products are currently out of stock.',
      400
    );
  }

  return {
    confirmed: true,
    approvedItems,
    rejectedItems,
  };
}

// Unified Tool Schema Specifications shared between Grok (/v1/responses) and Gemini (@google/genai)
interface UnifiedToolProperty {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array';
  description: string;
  items?: { type: 'string' };
}

interface UnifiedToolSpec {
  name: string;
  description: string;
  properties: Record<string, UnifiedToolProperty>;
  required?: string[];
}

const TOOL_SPECS: UnifiedToolSpec[] = [
  {
    name: 'searchStoreProducts',
    description:
      'Search live StockPilot Pakistani General Store products in PostgreSQL by keyword, category, price range (PKR), or stock availability.',
    properties: {
      query: {
        type: 'string',
        description:
          'Search keywords in English, Roman Urdu, Urdu, or brand/item names (e.g. atta, basmati rice, cooking oil, lifebuoy, surf).',
      },
      categoryName: {
        type: 'string',
        description:
          'Category name such as Grocery, Beverages, Dairy, Snacks, Personal Care, Household, Other.',
      },
      minPrice: { type: 'number', description: 'Minimum price in PKR.' },
      maxPrice: { type: 'number', description: 'Maximum price in PKR.' },
      inStockOnly: {
        type: 'boolean',
        description: 'Set true to return only products currently in stock.',
      },
      sortBy: { type: 'string', description: 'One of price_asc, price_desc, featured.' },
      limit: { type: 'integer', description: 'Number of products to return (max 20).' },
    },
  },
  {
    name: 'compareStoreProducts',
    description:
      'Compare 2 to 4 real store products side-by-side using real PostgreSQL prices, categories, stock levels, and descriptions.',
    properties: {
      queryTerms: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Product names or keywords to compare (e.g. ["Basmati Rice", "Sella Rice"] or ["Olpers", "Milkpak"]).',
      },
      productIds: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional exact UUIDs if known from previous search results.',
      },
    },
  },
  {
    name: 'findAlternativeProducts',
    description:
      'Check if a requested product is out of stock or unavailable and suggest similar in-stock alternatives from PostgreSQL without auto-replacing.',
    properties: {
      unavailableProductName: {
        type: 'string',
        description: 'Product name the customer asked for that might be out of stock or missing.',
      },
      categoryHint: {
        type: 'string',
        description: 'Optional category name to broaden in-stock alternatives.',
      },
      maxPrice: {
        type: 'number',
        description: 'Optional max price cap in PKR for alternatives.',
      },
    },
    required: ['unavailableProductName'],
  },
  {
    name: 'buildBudgetGroceryPlan',
    description:
      'Build an editable estimated grocery list strictly within a PKR budget using real PostgreSQL products and stock.',
    properties: {
      budgetPkr: {
        type: 'number',
        description: 'Maximum budget in Pakistani Rupees (PKR).',
      },
      focusQuery: {
        type: 'string',
        description:
          'Optional item focus such as snacks, breakfast, dairy, tea, or leave empty for full household essentials.',
      },
      categories: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional list of categories to prioritize.',
      },
      maxItems: {
        type: 'integer',
        description: 'Target max number of distinct products (1-15).',
      },
    },
    required: ['budgetPkr'],
  },
  {
    name: 'getMyOrderSupport',
    description:
      'Check the currently signed-in customer own orders, delivery status, payment status, and cancellation/return rules. Never accepts or accesses another customer ID.',
    properties: {
      orderNumber: {
        type: 'string',
        description:
          'Optional specific order number (e.g. ORD-2026-...) to inspect for the signed-in customer.',
      },
    },
  },
];

function mapToGeminiType(t: UnifiedToolProperty['type']): Type {
  switch (t) {
    case 'number':
      return Type.NUMBER;
    case 'integer':
      return Type.INTEGER;
    case 'boolean':
      return Type.BOOLEAN;
    case 'array':
      return Type.ARRAY;
    default:
      return Type.STRING;
  }
}

const geminiDeclarations: FunctionDeclaration[] = TOOL_SPECS.map((spec) => ({
  name: spec.name,
  description: spec.description,
  parameters: {
    type: Type.OBJECT,
    properties: Object.fromEntries(
      Object.entries(spec.properties).map(([key, prop]) => [
        key,
        {
          type: mapToGeminiType(prop.type),
          description: prop.description,
          ...(prop.items ? { items: { type: Type.STRING } } : {}),
        },
      ])
    ),
    ...(spec.required ? { required: spec.required } : {}),
  },
}));

const xaiTools = TOOL_SPECS.map((spec) => ({
  type: 'function' as const,
  name: spec.name,
  description: spec.description,
  parameters: {
    type: 'object',
    properties: spec.properties,
    ...(spec.required ? { required: spec.required } : {}),
  },
}));

function compactProductForModel(item: AssistantProductItem) {
  return {
    id: item.id,
    name: item.name,
    categoryName: item.categoryName,
    sellingPrice: item.sellingPrice,
    compareAtPrice: item.compareAtPrice,
    quantity: item.quantity,
    inStock: item.inStock,
  };
}

interface AssistantToolState {
  suggestedProductsMap: Map<string, AssistantProductItem>;
  comparison: AssistantComparisonResult | null;
  alternatives: AssistantAlternativesResult | null;
  groceryPlan: AssistantGroceryPlan | null;
  orderSupport: AssistantOrderSupportResult | null;
}

function createEmptyToolState(): AssistantToolState {
  return {
    suggestedProductsMap: new Map<string, AssistantProductItem>(),
    comparison: null,
    alternatives: null,
    groceryPlan: null,
    orderSupport: null,
  };
}

async function executeAssistantToolCall(
  name: string,
  args: Record<string, unknown>,
  authenticatedCustomerId: string | null | undefined,
  state: AssistantToolState
): Promise<Record<string, unknown>> {
  if (name === 'searchStoreProducts') {
    const items = await searchStoreProducts({
      query: typeof args.query === 'string' ? args.query : undefined,
      categoryName: typeof args.categoryName === 'string' ? args.categoryName : undefined,
      minPrice: typeof args.minPrice === 'number' ? args.minPrice : undefined,
      maxPrice: typeof args.maxPrice === 'number' ? args.maxPrice : undefined,
      inStockOnly: typeof args.inStockOnly === 'boolean' ? args.inStockOnly : undefined,
      sortBy:
        args.sortBy === 'price_asc' || args.sortBy === 'price_desc' || args.sortBy === 'featured'
          ? args.sortBy
          : undefined,
      limit: typeof args.limit === 'number' ? args.limit : 8,
    });
    for (const p of items) state.suggestedProductsMap.set(p.id, p);
    return { count: items.length, products: items.map(compactProductForModel) };
  }

  if (name === 'compareStoreProducts') {
    const cmp = await compareStoreProducts({
      productIds: Array.isArray(args.productIds)
        ? args.productIds.filter((v): v is string => typeof v === 'string')
        : undefined,
      queryTerms: Array.isArray(args.queryTerms)
        ? args.queryTerms.filter((v): v is string => typeof v === 'string')
        : undefined,
    });
    state.comparison = cmp;
    for (const p of cmp.products) state.suggestedProductsMap.set(p.id, p);
    return {
      comparison: {
        ...cmp,
        products: cmp.products.map(compactProductForModel),
      },
    };
  }

  if (name === 'findAlternativeProducts') {
    const alt = await findAlternativeProducts({
      unavailableProductName:
        typeof args.unavailableProductName === 'string' ? args.unavailableProductName : '',
      categoryHint: typeof args.categoryHint === 'string' ? args.categoryHint : undefined,
      maxPrice: typeof args.maxPrice === 'number' ? args.maxPrice : undefined,
    });
    state.alternatives = alt;
    for (const p of alt.alternatives) state.suggestedProductsMap.set(p.id, p);
    return {
      alternativesResult: {
        ...alt,
        matchedUnavailableProduct: alt.matchedUnavailableProduct
          ? compactProductForModel(alt.matchedUnavailableProduct)
          : null,
        alternatives: alt.alternatives.map(compactProductForModel),
      },
    };
  }

  if (name === 'buildBudgetGroceryPlan') {
    const plan = await buildBudgetGroceryPlan({
      budgetPkr: typeof args.budgetPkr === 'number' ? args.budgetPkr : 3000,
      focusQuery: typeof args.focusQuery === 'string' ? args.focusQuery : undefined,
      categories: Array.isArray(args.categories)
        ? args.categories.filter((v): v is string => typeof v === 'string')
        : undefined,
      maxItems: typeof args.maxItems === 'number' ? args.maxItems : 10,
    });
    state.groceryPlan = plan;
    for (const p of plan.items) state.suggestedProductsMap.set(p.id, p);
    return {
      groceryPlan: {
        ...plan,
        items: plan.items.map((it) => ({
          ...compactProductForModel(it),
          recommendedQty: it.recommendedQty,
          lineTotal: it.lineTotal,
        })),
      },
    };
  }

  if (name === 'getMyOrderSupport') {
    const orderResult = await getCustomerOrderSupport(
      authenticatedCustomerId,
      typeof args.orderNumber === 'string' ? args.orderNumber : undefined
    );
    state.orderSupport = orderResult;
    return { orderSupport: orderResult };
  }

  return { error: `Unknown tool ${name}` };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const timeoutErr = new Error(`${label} timed out after ${timeoutMs}ms`) as Error & {
        status?: number;
      };
      timeoutErr.status = 504;
      reject(timeoutErr);
    }, timeoutMs);

    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// Provider runtime state (cooldowns + verified model cache)
let xaiCooldownUntil = 0;
let xaiVerifiedModelCache: {
  expiresAt: number;
  model: string | null;
  supportsLowReasoning?: boolean;
  reason?: string;
} | null = null;
let cachedGeminiClient: { apiKey: string; client: GoogleGenAI } | null = null;
let geminiModelCache: { expiresAt: number; availableModels: string[] } | null = null;
let geminiPrimaryCooldownUntil = 0;

export function resetAssistantProviderStateForTests(): void {
  xaiCooldownUntil = 0;
  xaiVerifiedModelCache = null;
  geminiModelCache = null;
  geminiPrimaryCooldownUntil = 0;
}

function getGeminiClient(apiKey: string): GoogleGenAI {
  if (cachedGeminiClient && cachedGeminiClient.apiKey === apiKey) {
    return cachedGeminiClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedGeminiClient = { apiKey, client };
  return client;
}

export interface AssistantProviderHooks {
  fetchFn?: typeof fetch;
  geminiClient?: GoogleGenAI;
}

interface XaiListedModel {
  id?: string;
  aliases?: string[];
  capabilities?: {
    reasoning_effort?: string[];
  };
}

export async function verifyXaiModelAvailability(
  apiKey: string,
  baseUrl: string,
  preferredModel: string,
  fetchFn: typeof fetch = fetch
): Promise<{ available: boolean; model: string | null; supportsLowReasoning?: boolean; reason?: string }> {
  const now = Date.now();
  if (xaiVerifiedModelCache && now < xaiVerifiedModelCache.expiresAt) {
    return {
      available: Boolean(xaiVerifiedModelCache.model),
      model: xaiVerifiedModelCache.model,
      supportsLowReasoning: xaiVerifiedModelCache.supportsLowReasoning,
      reason: xaiVerifiedModelCache.reason,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetchFn(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (res.status === 401 || res.status === 403 || res.status === 402) {
      xaiCooldownUntil = Date.now() + XAI_AUTH_OR_MODEL_COOLDOWN_MS;
      const reason =
        res.status === 402
          ? 'xAI credits or billing exhausted (402)'
          : `xAI authentication failed (${res.status})`;
      xaiVerifiedModelCache = { expiresAt: Date.now() + MODEL_AVAILABILITY_TTL_MS, model: null, reason };
      return { available: false, model: null, reason };
    }

    if (!res.ok) {
      const reason = `xAI model listing returned ${res.status}`;
      return { available: false, model: null, reason };
    }

    const bodyText = await res.text();
    let parsed: { data?: XaiListedModel[] } | null = null;
    try {
      parsed = JSON.parse(bodyText) as { data?: XaiListedModel[] };
    } catch {
      const reason = 'xAI model listing returned malformed JSON';
      return { available: false, model: null, reason };
    }

    const modelEntries = Array.isArray(parsed?.data) ? parsed.data : [];
    const lookupByName = new Map<string, { resolvedId: string; supportsLowReasoning: boolean }>();
    for (const entry of modelEntries) {
      const primaryId = typeof entry?.id === 'string' ? entry.id.trim() : '';
      if (!primaryId) continue;
      const supportsLow = Array.isArray(entry?.capabilities?.reasoning_effort)
        ? entry.capabilities.reasoning_effort.includes('low')
        : false;
      lookupByName.set(primaryId, { resolvedId: primaryId, supportsLowReasoning: supportsLow });
      if (Array.isArray(entry?.aliases)) {
        for (const alias of entry.aliases) {
          if (typeof alias === 'string' && alias.trim() && !lookupByName.has(alias.trim())) {
            lookupByName.set(alias.trim(), { resolvedId: primaryId, supportsLowReasoning: supportsLow });
          }
        }
      }
    }

    const priorityList = Array.from(new Set([preferredModel, ...XAI_MODEL_FALLBACK_CANDIDATES]));
    let chosen: { resolvedId: string; supportsLowReasoning: boolean } | null = null;
    for (const candidate of priorityList) {
      const match = lookupByName.get(candidate);
      if (match) {
        chosen = match;
        break;
      }
    }

    if (!chosen) {
      const reason = `Requested xAI model ${preferredModel} is not available for this account.`;
      xaiVerifiedModelCache = { expiresAt: Date.now() + MODEL_AVAILABILITY_TTL_MS, model: null, reason };
      return { available: false, model: null, reason };
    }

    xaiVerifiedModelCache = {
      expiresAt: Date.now() + MODEL_AVAILABILITY_TTL_MS,
      model: chosen.resolvedId,
      supportsLowReasoning: chosen.supportsLowReasoning,
    };
    return {
      available: true,
      model: chosen.resolvedId,
      supportsLowReasoning: chosen.supportsLowReasoning,
    };
  } catch (err) {
    const msg = err instanceof Error ? redactSecrets(err.message) : 'xAI model verification failed';
    return { available: false, model: null, reason: msg };
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyGeminiModelAvailability(
  ai: GoogleGenAI
): Promise<string[]> {
  const now = Date.now();
  if (geminiModelCache && now < geminiModelCache.expiresAt && geminiModelCache.availableModels.length > 0) {
    return geminiModelCache.availableModels;
  }

  const candidates = [GEMINI_PRIMARY_MODEL, GEMINI_SECONDARY_MODEL];
  try {
    const pager = await withTimeout(
      ai.models.list({ config: { pageSize: 100 } }),
      3500,
      'gemini.models.list'
    );
    const listedNames = new Set<string>();
    for (const entry of pager.page || []) {
      if (typeof entry?.name === 'string') {
        const raw = entry.name.trim();
        listedNames.add(raw);
        const short = raw.replace(/^models\//, '');
        if (short) listedNames.add(short);
      }
    }

    const verified = listedNames.size > 0
      ? candidates.filter((m) => listedNames.has(m) || listedNames.has(`models/${m}`))
      : candidates;

    // Ensure configured secondary fallback remains eligible unless inference itself returns 404
    const finalList =
      verified.length > 0
        ? Array.from(new Set([...verified, ...candidates]))
        : candidates;
    geminiModelCache = {
      expiresAt: Date.now() + MODEL_AVAILABILITY_TTL_MS,
      availableModels: finalList,
    };
    return finalList;
  } catch (err) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: unknown }).status)
        : 0;
    if (status === 401 || status === 403) {
      throw new AppError(
        'Gemini API key authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.',
        503
      );
    }
    return candidates;
  }
}

interface XaiResponseItem {
  type?: string;
  id?: string;
  call_id?: string;
  name?: string;
  arguments?: unknown;
  role?: string;
  content?: Array<{ type?: string; text?: string }>;
}

interface XaiResponsesPayload {
  id?: string;
  model?: string;
  output_text?: string;
  output?: XaiResponseItem[];
  error?: { message?: string; type?: string; code?: string } | null;
}

function extractXaiResponseText(payload: XaiResponsesPayload): string {
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text.trim();
  }
  const parts: string[] = [];
  if (Array.isArray(payload.output)) {
    for (const item of payload.output) {
      if (item?.type === 'message' && Array.isArray(item.content)) {
        for (const c of item.content) {
          if ((c?.type === 'output_text' || c?.type === 'text') && typeof c.text === 'string') {
            parts.push(c.text);
          }
        }
      }
    }
  }
  return parts.join('\n').trim();
}

const SYSTEM_INSTRUCTION = `You are the StockPilot AI Shopping Assistant for a Pakistani General Store (all prices in PKR / Rs.).

STRICT GROUNDING & BUSINESS RULES:
1. Language & Spelling Tolerance: Detect the customer's language (English, Urdu script اردو, or Roman Urdu such as "mujhe 3000 mein rashan list bana dein") including informal phrasing and common typos, and reply fluently in that SAME language/script.
2. Greetings & Normal Conversation: Respond warmly, politely, and concisely to greetings (e.g. Assalam-o-Alaikum, Hello, Thanks) and invite the customer to ask about products, budgets, comparisons, or orders.
3. Scope Guard: For unrelated questions (weather, coding, math homework, general trivia, politics, etc.), politely explain in the customer's language that you specialize in StockPilot shopping, products, PKR budget grocery planning, and customer order support.
4. Live PostgreSQL Truth ONLY: You MUST call the provided tools for every product lookup, availability check, price check, comparison, budget grocery plan, or order inquiry. NEVER invent products, SKUs, prices, stock counts, discounts, or customer reviews.
5. Smart Budget Shopping: When the customer states a PKR budget, call buildBudgetGroceryPlan or searchStoreProducts with maxPrice. Never silently exceed the requested budget. Clearly state that quantities in grocery lists are estimates and ask the customer to review and confirm before adding items to cart.
6. Alternatives: If an item is out of stock or not carried, call findAlternativeProducts. Never auto-replace an unavailable item; present real in-stock alternatives and let the customer decide.
7. Order Support & Privacy: When the customer asks about an order, delivery status, COD/Bank Transfer status, or cancellation/returns, call getMyOrderSupport. If authenticated is false, politely ask the customer to sign in first. If found is false, explain that no matching order exists on their account—never guess or reveal anyone else's order details.
8. Follow-ups & Tone: Use conversation history naturally for follow-up questions. Keep replies concise, practical, and friendly. Format PKR prices consistently (e.g., Rs. 450.00).`;

async function callGrokResponsesFlow(params: {
  apiKey: string;
  baseUrl: string;
  preferredModel: string;
  timeoutMs: number;
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  authenticatedCustomerId?: string | null;
  fetchFn: typeof fetch;
}): Promise<{
  reply: string;
  model: string;
  state: AssistantToolState;
}> {
  const availability = await verifyXaiModelAvailability(
    params.apiKey,
    params.baseUrl,
    params.preferredModel,
    params.fetchFn
  );
  if (!availability.available || !availability.model) {
    throw Object.assign(new Error(availability.reason || 'xAI Grok model unavailable'), {
      status: 503,
      isModelOrAuthIssue: true,
    });
  }

  const modelName = availability.model;
  const supportsLowReasoning = Boolean(availability.supportsLowReasoning);
  const state = createEmptyToolState();
  const MAX_TOOL_ROUNDS = 3;

  const initialInput: Array<Record<string, unknown>> = [
    ...params.history.slice(-6).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.text.length > 400 ? `${m.text.slice(0, 400)}...` : m.text,
    })),
    { role: 'user', content: params.message },
  ];

  let nextInput: Array<Record<string, unknown>> = initialInput;
  let previousResponseId: string | undefined;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const isFinalSynthesisRound = round === MAX_TOOL_ROUNDS - 1;
    const retryDelays = round === 0 ? [0, 400] : [0];
    let data: XaiResponsesPayload | null = null;
    let lastErr: unknown = null;

    for (const delayMs of retryDelays) {
      if (delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), params.timeoutMs);

      try {
        const requestBody: Record<string, unknown> = {
          model: modelName,
          ...(previousResponseId
            ? { previous_response_id: previousResponseId }
            : { instructions: SYSTEM_INSTRUCTION }),
          input: nextInput,
          store: true,
          ...(supportsLowReasoning ? { reasoning: { effort: 'low' } } : {}),
          ...(isFinalSynthesisRound ? {} : { tools: xaiTools }),
        };

        const res = await params.fetchFn(`${params.baseUrl}/responses`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${params.apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });

        const rawText = await res.text();
        if (!res.ok) {
          let upstreamMsg = `xAI HTTP ${res.status}`;
          try {
            const errJson = JSON.parse(rawText) as {
              error?: string | { message?: string };
              message?: string;
            };
            const errField =
              typeof errJson?.error === 'string' ? errJson.error : errJson?.error?.message;
            upstreamMsg = errField || errJson?.message || upstreamMsg;
          } catch {
            // keep status message
          }
          const isCreditsIssue =
            res.status === 402 || /credit|billing|balance|insufficient|payment|exhausted/i.test(upstreamMsg);
          if (res.status === 401 || res.status === 403 || res.status === 404 || isCreditsIssue) {
            xaiCooldownUntil = Date.now() + XAI_AUTH_OR_MODEL_COOLDOWN_MS;
            if (res.status === 404) {
              xaiVerifiedModelCache = null;
            }
            throw Object.assign(new Error(redactSecrets(upstreamMsg)), {
              status: res.status,
              nonRetryable: true,
            });
          }
          xaiCooldownUntil = Date.now() + XAI_TRANSIENT_COOLDOWN_MS;
          const transientErr = Object.assign(new Error(redactSecrets(upstreamMsg)), { status: res.status });
          if (res.status === 429) {
            // Switch promptly to Gemini fallback on 429 rate limits
            throw Object.assign(transientErr, { nonRetryable: true });
          }
          throw transientErr;
        }

        let parsedPayload: XaiResponsesPayload;
        try {
          parsedPayload = JSON.parse(rawText) as XaiResponsesPayload;
        } catch {
          xaiCooldownUntil = Date.now() + XAI_TRANSIENT_COOLDOWN_MS;
          throw Object.assign(new Error('xAI returned malformed JSON response.'), {
            status: 502,
            nonRetryable: true,
          });
        }

        if (!parsedPayload || typeof parsedPayload !== 'object' || parsedPayload.error) {
          xaiCooldownUntil = Date.now() + XAI_TRANSIENT_COOLDOWN_MS;
          const msg = parsedPayload?.error?.message || 'xAI returned an invalid response payload.';
          throw Object.assign(new Error(redactSecrets(msg)), { status: 502, nonRetryable: true });
        }

        data = parsedPayload;
        break;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          xaiCooldownUntil = Date.now() + XAI_TRANSIENT_COOLDOWN_MS;
          throw Object.assign(new Error(`xAI request timed out after ${params.timeoutMs}ms`), {
            status: 504,
          });
        }
        if (
          typeof err === 'object' &&
          err !== null &&
          'nonRetryable' in err &&
          (err as { nonRetryable?: boolean }).nonRetryable
        ) {
          throw err;
        }
        lastErr = err;
      } finally {
        clearTimeout(timer);
      }
    }

    if (!data) {
      throw lastErr || Object.assign(new Error('xAI request failed.'), { status: 502 });
    }

    const outputItems = Array.isArray(data.output) ? data.output : [];
    const functionCalls = outputItems.filter(
      (item): item is XaiResponseItem & { call_id: string; name: string } =>
        item?.type === 'function_call' &&
        typeof item.call_id === 'string' &&
        item.call_id.length > 0 &&
        typeof item.name === 'string' &&
        item.name.length > 0
    );

    if (functionCalls.length === 0) {
      const replyText = extractXaiResponseText(data);
      if (!replyText) {
        xaiCooldownUntil = Date.now() + XAI_TRANSIENT_COOLDOWN_MS;
        throw Object.assign(new Error('xAI returned an empty text response.'), { status: 502 });
      }
      return {
        reply: replyText,
        model: typeof data.model === 'string' && data.model.trim() ? data.model.trim() : modelName,
        state,
      };
    }

    const toolOutputs = await Promise.all(
      functionCalls.map(async (call) => {
        let parsedArgs: Record<string, unknown> = {};
        if (typeof call.arguments === 'string' && call.arguments.trim()) {
          try {
            const raw = JSON.parse(call.arguments) as unknown;
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
              parsedArgs = raw as Record<string, unknown>;
            }
          } catch {
            throw Object.assign(new Error('xAI returned malformed tool arguments JSON.'), {
              status: 502,
            });
          }
        } else if (call.arguments && typeof call.arguments === 'object') {
          parsedArgs = call.arguments as Record<string, unknown>;
        }

        const result = await executeAssistantToolCall(
          call.name,
          parsedArgs,
          params.authenticatedCustomerId,
          state
        );
        return {
          type: 'function_call_output',
          call_id: call.call_id,
          output: JSON.stringify(result),
        };
      })
    );

    if (typeof data.id === 'string' && data.id.trim()) {
      previousResponseId = data.id.trim();
      nextInput = toolOutputs;
    } else {
      previousResponseId = undefined;
      nextInput = [...nextInput, ...outputItems.map((it) => ({ ...it })), ...toolOutputs];
    }
  }

  xaiCooldownUntil = Date.now() + XAI_TRANSIENT_COOLDOWN_MS;
  throw Object.assign(new Error('xAI exceeded maximum tool rounds without a final response.'), {
    status: 502,
  });
}

async function callGeminiFallbackFlow(params: {
  apiKey: string;
  timeoutMs: number;
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  authenticatedCustomerId?: string | null;
  geminiClient?: GoogleGenAI;
}): Promise<{
  reply: string;
  model: string;
  state: AssistantToolState;
}> {
  const ai = params.geminiClient || getGeminiClient(params.apiKey);
  const availableModels = await verifyGeminiModelAvailability(ai);
  if (availableModels.length === 0) {
    throw new AppError('No configured Gemini fallback models are currently available.', 503);
  }

  const trimmedHistory = params.history.slice(-6).map((msg) => ({
    role: msg.role === 'assistant' ? ('model' as const) : ('user' as const),
    parts: [
      {
        text: msg.text.length > 400 ? `${msg.text.slice(0, 400)}...` : msg.text,
      },
    ],
  }));

  const contents: Content[] = [
    ...trimmedHistory,
    {
      role: 'user' as const,
      parts: [{ text: params.message }],
    },
  ];

  const state = createEmptyToolState();
  const MAX_TOOL_ROUNDS = 3;
  const preferSecondaryOnly =
    Date.now() < geminiPrimaryCooldownUntil && availableModels.includes(GEMINI_SECONDARY_MODEL);

  let activeModel = preferSecondaryOnly ? GEMINI_SECONDARY_MODEL : availableModels[0];
  let primaryReturned404 = false;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    let response;
    let lastTransientErr: unknown = null;

    const modelOrder =
      activeModel === GEMINI_SECONDARY_MODEL
        ? availableModels.filter((m) => m === GEMINI_SECONDARY_MODEL)
        : availableModels;

    const isFinalSynthesisRound = round === MAX_TOOL_ROUNDS - 1;

    for (const modelName of modelOrder) {
      const retryDelays = modelName === GEMINI_PRIMARY_MODEL ? [0, 400] : [0, 400, 1200];
      const thinkingLevel =
        modelName === GEMINI_SECONDARY_MODEL ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;

      for (const delayMs of retryDelays) {
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
        try {
          response = await withTimeout(
            ai.models.generateContent({
              model: modelName,
              contents,
              config: {
                systemInstruction: SYSTEM_INSTRUCTION,
                thinkingConfig: { thinkingLevel },
                ...(isFinalSynthesisRound
                  ? {}
                  : { tools: [{ functionDeclarations: geminiDeclarations }] }),
              },
            }),
            params.timeoutMs,
            modelName
          );
          activeModel = modelName;
          break;
        } catch (err) {
          const errStatus =
            typeof err === 'object' && err !== null && 'status' in err
              ? Number((err as { status?: unknown }).status)
              : 0;
          const errMsg = err instanceof Error ? redactSecrets(err.message) : String(err);
          const isTimeout = errStatus === 504 || /timed out|ETIMEDOUT/i.test(errMsg);
          const isTransientOrModelFallback =
            isTimeout ||
            errStatus === 429 ||
            errStatus === 500 ||
            errStatus === 502 ||
            errStatus === 503 ||
            errStatus === 404 ||
            /network|fetch failed|ECONNRESET|EAI_AGAIN|unavailable/i.test(errMsg);
          if (isTransientOrModelFallback) {
            lastTransientErr = err;
            if (modelName === GEMINI_PRIMARY_MODEL) {
              if (errStatus === 404) primaryReturned404 = true;
              geminiPrimaryCooldownUntil = Date.now() + GEMINI_PRIMARY_COOLDOWN_MS;
            }
            if (isTimeout) break;
            continue;
          }
          throw err;
        }
      }
      if (response) break;
    }

    if (!response) {
      if (!primaryReturned404) {
        geminiPrimaryCooldownUntil = 0;
      }
      if (lastTransientErr) throw lastTransientErr;
      throw new AppError('Gemini fallback returned an empty response.', 502);
    }

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      const replyText = (response.text || '').trim();
      if (!replyText) {
        throw new AppError('Gemini fallback returned an empty text response.', 502);
      }
      return {
        reply: replyText,
        model: activeModel,
        state,
      };
    }

    const modelContent = response.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    }

    const responseParts = await Promise.all(
      functionCalls.map(async (call) => {
        const args = (call.args || {}) as Record<string, unknown>;
        const toolOutput = await executeAssistantToolCall(
          call.name || 'unknown',
          args,
          params.authenticatedCustomerId,
          state
        );
        return {
          functionResponse: {
            id: call.id,
            name: call.name || 'unknown',
            response: toolOutput,
          },
        };
      })
    );

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  throw new AppError('Gemini fallback exceeded maximum tool rounds without a final response.', 502);
}

export async function runAssistantChat(
  params: {
    message: string;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
    authenticatedCustomerId?: string | null;
  },
  hooks?: AssistantProviderHooks
): Promise<AssistantChatResponse> {
  const startedAt = Date.now();
  const language = detectQueryLanguage(params.message);
  const cfg = getProviderConfig();

  if (!cfg.hasXaiKey && !cfg.hasGeminiKey && !hooks?.geminiClient) {
    throw new AppError(
      'AI Shopping Assistant requires XAI_API_KEY or GEMINI_API_KEY configured in Settings > Secrets.',
      503
    );
  }

  let usedProvider: 'grok' | 'gemini' = 'grok';
  let usedModel = cfg.preferredXaiModel;
  let fallbackUsed = false;
  let grokFailureReason: string | null = null;
  let finalReply = '';
  let finalState = createEmptyToolState();

  const canTryGrok = cfg.hasXaiKey && Date.now() >= xaiCooldownUntil;

  if (canTryGrok) {
    try {
      const grokResult = await callGrokResponsesFlow({
        apiKey: cfg.xaiApiKey,
        baseUrl: cfg.xaiBaseUrl,
        preferredModel: cfg.preferredXaiModel,
        timeoutMs: cfg.timeoutMs,
        message: params.message,
        history: params.history,
        authenticatedCustomerId: params.authenticatedCustomerId,
        fetchFn: hooks?.fetchFn || fetch,
      });
      usedProvider = 'grok';
      usedModel = grokResult.model;
      finalReply = grokResult.reply;
      finalState = grokResult.state;
    } catch (grokErr) {
      grokFailureReason =
        grokErr instanceof Error ? redactSecrets(grokErr.message) : 'xAI Grok request failed';
      console.warn(`[AI Assistant] Grok primary failed (${grokFailureReason}); evaluating Gemini fallback.`);
    }
  } else if (!cfg.hasXaiKey) {
    grokFailureReason = 'XAI_API_KEY not configured';
  } else {
    grokFailureReason = 'xAI Grok provider in cooldown';
  }

  if (!finalReply) {
    if (!cfg.hasGeminiKey && !hooks?.geminiClient) {
      throw new AppError(
        'Primary Grok assistant is temporarily unavailable and GEMINI_API_KEY fallback is not configured in Settings > Secrets.',
        503
      );
    }

    fallbackUsed = true;
    try {
      const geminiResult = await callGeminiFallbackFlow({
        apiKey: cfg.geminiApiKey,
        timeoutMs: cfg.timeoutMs,
        message: params.message,
        history: params.history,
        authenticatedCustomerId: params.authenticatedCustomerId,
        geminiClient: hooks?.geminiClient,
      });
      usedProvider = 'gemini';
      usedModel = geminiResult.model;
      finalReply = geminiResult.reply;
      finalState = geminiResult.state;
    } catch (geminiErr) {
      if (geminiErr instanceof AppError) throw geminiErr;
      const rawMsg = redactSecrets(
        geminiErr instanceof Error ? geminiErr.message : 'AI fallback service request failed.'
      );
      console.error('[AI Assistant] Gemini fallback error:', rawMsg);

      let cleanMsg = rawMsg;
      try {
        const parsed = JSON.parse(rawMsg) as { error?: { message?: string } };
        if (parsed?.error?.message) cleanMsg = parsed.error.message;
      } catch {
        // keep rawMsg
      }

      const status =
        typeof geminiErr === 'object' &&
        geminiErr !== null &&
        'status' in geminiErr &&
        typeof (geminiErr as { status?: unknown }).status === 'number'
          ? (geminiErr as { status: number }).status
          : 502;

      if (
        /api[_ ]?key|401|403|permission|unauthenticated/i.test(cleanMsg) ||
        status === 401 ||
        status === 403
      ) {
        throw new AppError(
          'AI provider authentication failed. Please verify XAI_API_KEY and GEMINI_API_KEY in Settings > Secrets.',
          503
        );
      }

      if (status === 503 || status === 504 || status === 429) {
        throw new AppError(
          `AI Shopping Assistant is temporarily busy (${cleanMsg.slice(0, 120)}). Please tap Retry Request or try again shortly.`,
          503,
          { cause: geminiErr }
        );
      }

      throw new AppError(
        `AI Shopping Assistant is temporarily unavailable (${cleanMsg.slice(0, 140)}). Please tap Retry Request.`,
        status >= 400 && status < 600 ? status : 502,
        { cause: geminiErr }
      );
    }
  }

  const latencyMs = Date.now() - startedAt;
  console.info(
    `[AI Assistant] provider=${usedProvider} model=${usedModel} fallback=${fallbackUsed} latencyMs=${latencyMs}${
      grokFailureReason ? ` primaryNote=${grokFailureReason.slice(0, 80)}` : ''
    }`
  );

  const suggestedProducts = Array.from(finalState.suggestedProductsMap.values()).slice(0, 8);
  const requiresConfirmation = Boolean(
    (finalState.groceryPlan && finalState.groceryPlan.items.length > 0) ||
      suggestedProducts.length > 0
  );

  return {
    reply: finalReply,
    language,
    provider: usedProvider,
    model: usedModel,
    latencyMs,
    fallbackUsed,
    suggestedProducts,
    comparison: finalState.comparison,
    alternatives: finalState.alternatives,
    groceryPlan: finalState.groceryPlan,
    orderSupport: finalState.orderSupport,
    requiresConfirmation,
  };
}
