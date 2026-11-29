import { ArrowRight, Package } from 'lucide-react';
import type { Category, StoreRoute } from '../../types/index.ts';

interface StoreCategoriesPageProps {
  categories: Category[];
  loading: boolean;
  onNavigate: (route: StoreRoute) => void;
}

export function StoreCategoriesPage({ categories, loading, onNavigate }: StoreCategoriesPageProps) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Product Categories</h1>
        <p className="mt-1 text-sm text-slate-600">
          Browse our Pakistani retail aisles—from daily chakki atta &amp; basmati rice to chilled dairy and
          household care.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-64 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onNavigate({ page: 'shop', categoryId: cat.id })}
              className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition-all hover:border-emerald-300 hover:shadow-md"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                {cat.imageUrl ? (
                  <img
                    src={cat.imageUrl}
                    alt={cat.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-300">
                    <Package className="h-10 w-10" />
                  </div>
                )}
              </div>
              <div className="flex flex-1 flex-col p-4">
                <h2 className="text-base font-bold text-slate-900 group-hover:text-emerald-700">
                  {cat.name}
                </h2>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                  {cat.description || 'Quality everyday essentials ready for dispatch.'}
                </p>
                <div className="mt-auto flex items-center justify-between pt-4 text-xs font-semibold">
                  <span className="text-slate-500">
                    {cat.productCount} SKU(s) · {cat.inStockCount ?? cat.productCount} in stock
                  </span>
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    Shop
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
