import { useCallback, useEffect, useState } from 'react';
import { Package, Search, SlidersHorizontal } from 'lucide-react';
import { Pagination } from '../../components/ui/Pagination.tsx';
import { publicApiRequest } from '../../contexts/CustomerAuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { buildQuery } from '../../services/apiClient.ts';
import type { Category, PaginatedResponse, StoreRoute, StorefrontProduct } from '../../types/index.ts';
import { ProductCard } from '../components/ProductCard.tsx';

interface StoreShopPageProps {
  initialCategoryId?: string;
  initialSearch?: string;
  initialFilter?: 'featured' | 'offers' | 'new' | 'all';
  categories: Category[];
  currency?: string;
  onNavigate: (route: StoreRoute) => void;
}

export function StoreShopPage({
  initialCategoryId = 'all',
  initialSearch = '',
  initialFilter = 'all',
  categories,
  currency = 'PKR',
  onNavigate,
}: StoreShopPageProps) {
  const { showToast } = useToast();

  const [search, setSearch] = useState(initialSearch);
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [onlyOffers, setOnlyOffers] = useState(initialFilter === 'offers');
  const [onlyFeatured, setOnlyFeatured] = useState(initialFilter === 'featured');
  const [sort, setSort] = useState<'newest' | 'price_asc' | 'price_desc' | 'popular'>('newest');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<PaginatedResponse<StorefrontProduct> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setCategoryId(initialCategoryId || 'all');
  }, [initialCategoryId]);

  useEffect(() => {
    setSearch(initialSearch || '');
  }, [initialSearch]);

  useEffect(() => {
    setOnlyOffers(initialFilter === 'offers');
    setOnlyFeatured(initialFilter === 'featured');
    if (initialFilter === 'new') {
      setSort('newest');
    }
    setPage(1);
  }, [initialFilter]);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery({
        search,
        categoryId,
        minPrice: minPrice.trim() || undefined,
        maxPrice: maxPrice.trim() || undefined,
        inStockOnly: inStockOnly ? 'true' : undefined,
        offers: onlyOffers ? 'true' : undefined,
        featured: onlyFeatured ? 'true' : undefined,
        sort,
        page,
        limit: 12,
      });
      const res = await publicApiRequest<PaginatedResponse<StorefrontProduct>>(`/api/store/products${qs}`);
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load catalog products.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, categoryId, minPrice, maxPrice, inStockOnly, onlyOffers, onlyFeatured, sort, page, showToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadProducts();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadProducts]);

  const clearFilters = () => {
    setSearch('');
    setCategoryId('all');
    setMinPrice('');
    setMaxPrice('');
    setInStockOnly(false);
    setOnlyOffers(false);
    setOnlyFeatured(false);
    setSort('newest');
    setPage(1);
  };

  const pageHeading =
    initialFilter === 'new' && !onlyOffers && !onlyFeatured
      ? 'New Arrivals'
      : onlyOffers
        ? 'Special Offers & Discounts'
        : onlyFeatured
          ? 'Featured Groceries & Picks'
          : 'Shop Groceries & Essentials';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Store Catalog Header */}
      <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white px-5 py-6 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Live Storefront Catalog
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {pageHeading}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Real-time store stock and transparent PKR prices updated from StockPilot inventory.
            </p>
          </div>

          <div className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 sm:w-auto">
            <SlidersHorizontal className="h-4 w-4 text-emerald-600 shrink-0" />
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as typeof sort);
                setPage(1);
              }}
              aria-label="Sort products"
              className="w-full bg-transparent py-1 text-sm font-semibold text-slate-800 focus:outline-none sm:w-auto"
            >
              <option value="newest">Sort: Newest Arrivals</option>
              <option value="popular">Sort: Most Popular</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="sp-3d-panel grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-12">
        <div className="relative md:col-span-4 min-w-0">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search products, brands, or SKUs..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3 pl-10 text-sm text-slate-900 transition-colors focus:border-emerald-600 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
            aria-label="Category filter"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-sm font-medium text-slate-700 shadow-inner transition-colors focus:border-emerald-500 focus:bg-white focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 md:col-span-3">
          <input
            type="number"
            min="0"
            value={minPrice}
            onChange={(e) => {
              setMinPrice(e.target.value);
              setPage(1);
            }}
            placeholder="Min PKR"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 font-mono text-sm text-slate-900 shadow-inner transition-colors focus:border-emerald-500 focus:bg-white focus:outline-none"
          />
          <span className="text-slate-400">–</span>
          <input
            type="number"
            min="0"
            value={maxPrice}
            onChange={(e) => {
              setMaxPrice(e.target.value);
              setPage(1);
            }}
            placeholder="Max PKR"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 font-mono text-sm text-slate-900 shadow-inner transition-colors focus:border-emerald-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-2 px-1 md:col-span-2">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => {
                setInStockOnly(e.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            In Stock
          </label>
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 whitespace-nowrap"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl bg-slate-200/70" />
          ))}
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="sp-3d-panel rounded-3xl border border-slate-200/85 bg-white py-16 text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <Package className="h-7 w-7" />
          </div>
          <p className="text-base font-bold text-slate-900">No products match your filters</p>
          <p className="text-sm text-slate-500">
            Try clearing search terms or expanding your PKR price range.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-[0_8px_20px_-6px_rgba(5,150,105,0.5)] transition-all hover:-translate-y-0.5 hover:bg-emerald-700"
          >
            Show All Products
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {data.items.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onNavigate={onNavigate}
                currency={currency}
              />
            ))}
          </div>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            total={data.total}
            limit={data.limit}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
