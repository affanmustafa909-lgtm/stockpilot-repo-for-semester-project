import { useEffect, useState } from 'react';
import { Check, Package, Plus, ShoppingCart, Star } from 'lucide-react';
import { useCart } from '../../contexts/CartContext.tsx';
import type { StoreRoute, StorefrontProduct } from '../../types/index.ts';
import { formatCurrency } from '../../utils/formatters.ts';

interface ProductCardProps {
  product: StorefrontProduct;
  onNavigate: (route: StoreRoute) => void;
  currency?: string;
}

export function ProductCard({ product, onNavigate, currency = 'PKR' }: ProductCardProps) {
  const { addToCart } = useCart();
  const [imgBroken, setImgBroken] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [product.imageUrl]);

  const price = Number(product.sellingPrice);
  const compareAt = product.compareAtPrice ? Number(product.compareAtPrice) : null;
  const hasDiscount = compareAt !== null && compareAt > price;
  const discountPct = hasDiscount ? Math.round(((compareAt - price) / compareAt) * 100) : 0;
  const inStock = product.quantity > 0;
  const lowStock = inStock && product.quantity <= product.minStockLevel;
  const ratingCount = Number(product.ratingCount ?? 0);
  const avgRating = Number(product.averageRating ?? 0);

  let singleTag: { label: string; cls: string } | null = null;
  if (!inStock) {
    singleTag = {
      label: 'Out of Stock',
      cls: 'bg-slate-900/90 text-white backdrop-blur-sm',
    };
  } else if (hasDiscount && discountPct >= 5) {
    singleTag = {
      label: `Save ${discountPct}%`,
      cls: 'bg-emerald-600/95 text-white shadow-sm backdrop-blur-sm',
    };
  } else if (product.isFeatured) {
    singleTag = {
      label: 'Featured',
      cls: 'bg-slate-900/85 text-white backdrop-blur-sm',
    };
  }

  const handleQuickAdd = () => {
    if (!inStock) return;
    addToCart(product, 1, false);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 900);
  };

  return (
    <article className="sp-3d-card group flex flex-col overflow-hidden rounded-2xl border border-slate-200/85 bg-white">
      <button
        type="button"
        onClick={() => onNavigate({ page: 'product', productId: product.id })}
        className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-slate-50 via-white to-emerald-50/40 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
      >
        {product.imageUrl && !imgBroken ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgBroken(true)}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-slate-100 to-emerald-50/50 px-4 text-center text-slate-400">
            <Package className="h-9 w-9 text-slate-300" />
            <span className="line-clamp-1 text-[11px] font-medium text-slate-500">
              {product.categoryName}
            </span>
          </div>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-slate-900/10 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        />

        {singleTag && (
          <span
            className={`absolute top-3 left-3 rounded-lg px-2.5 py-1 text-[11px] font-semibold tracking-wide ${singleTag.cls}`}
          >
            {singleTag.label}
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="truncate font-semibold uppercase tracking-wider text-emerald-700">
            {product.categoryName}
          </span>
          {ratingCount > 0 ? (
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-700 tabular-nums">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              {avgRating.toFixed(1)}
              <span className="text-slate-400">({ratingCount})</span>
            </span>
          ) : (
            <span className="shrink-0 text-slate-400">Genuine</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onNavigate({ page: 'product', productId: product.id })}
          className="mt-1.5 line-clamp-2 text-left text-[15px] leading-snug font-semibold text-slate-900 transition-colors hover:text-emerald-700 focus:outline-none focus-visible:underline"
        >
          {product.name}
        </button>

        <div className="mt-auto pt-3.5">
          <div className="flex items-baseline justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="min-w-0">
              <span className="font-mono text-base font-bold tabular-nums text-slate-900">
                {formatCurrency(price, currency)}
              </span>
              {hasDiscount && (
                <span className="ml-1.5 font-mono text-xs tabular-nums text-slate-400 line-through">
                  {formatCurrency(compareAt, currency)}
                </span>
              )}
            </div>
            <span
              className={`shrink-0 text-[11px] font-medium tabular-nums ${
                !inStock ? 'text-red-600' : lowStock ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {!inStock ? 'Out of stock' : lowStock ? `Only ${product.quantity} left` : 'In stock'}
            </span>
          </div>

          <button
            type="button"
            disabled={!inStock}
            onClick={handleQuickAdd}
            className={`mt-3 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap ${
              !inStock
                ? 'cursor-not-allowed bg-slate-100 text-slate-400'
                : justAdded
                  ? 'bg-emerald-600 text-white shadow-[0_8px_20px_-6px_rgba(5,150,105,0.55)]'
                  : 'bg-slate-900 text-white shadow-[0_6px_16px_-6px_rgba(15,23,42,0.4)] hover:-translate-y-0.5 hover:bg-emerald-600 hover:shadow-[0_10px_22px_-6px_rgba(5,150,105,0.45)] active:translate-y-0'
            }`}
          >
            {!inStock ? (
              <>
                <ShoppingCart className="h-3.5 w-3.5" />
                Out of Stock
              </>
            ) : justAdded ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Added to Cart
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                Add to Cart
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
