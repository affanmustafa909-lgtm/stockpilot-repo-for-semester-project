import { useState } from 'react';
import { ArrowRight, Package } from 'lucide-react';
import type { Category, StoreRoute } from '../../types/index.ts';

interface StoreCategoriesPageProps {
  categories: Category[];
  loading: boolean;
  onNavigate: (route: StoreRoute) => void;
}

export function StoreCategoriesPage({ categories, loading, onNavigate }: StoreCategoriesPageProps) {
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="sp-3d-panel relative overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-br from-white via-emerald-50/40 to-slate-50 px-6 py-6 sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-12 h-48 w-48 rounded-full bg-emerald-200/30 blur-3xl"
        />
        <div className="relative">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Store Aisles</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Product Categories
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse our Pakistani retail aisles—from daily chakki atta &amp; basmati rice to chilled dairy and
            household care.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-72 animate-pulse rounded-2xl bg-slate-200/70" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {categories.map((cat) => {
            const imgBroken = Boolean(brokenImages[cat.id]);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigate({ page: 'shop', categoryId: cat.id })}
                className="sp-3d-card group flex flex-col overflow-hidden rounded-2xl border border-slate-200/85 bg-white text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-slate-50 via-white to-emerald-50/40">
                  {cat.imageUrl && !imgBroken ? (
                    <img
                      src={cat.imageUrl}
                      alt={cat.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({
                          ...prev,
                          [cat.id]: true,
                        }))
                      }
                      className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-300">
                      <Package className="h-10 w-10" />
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-slate-900/15 to-transparent"
                  />
                </div>
                <div className="flex flex-1 flex-col p-4 sm:p-5">
                  <h2 className="text-base font-bold text-slate-900 transition-colors group-hover:text-emerald-700">
                    {cat.name}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                    {cat.description || 'Quality everyday essentials ready for dispatch.'}
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs font-semibold">
                    <span className="min-w-0 truncate text-slate-500 tabular-nums">
                      {cat.productCount} SKU(s) · {cat.inStockCount ?? cat.productCount} in stock
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-700 transition-colors group-hover:bg-emerald-600 group-hover:text-white whitespace-nowrap">
                      Shop
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
