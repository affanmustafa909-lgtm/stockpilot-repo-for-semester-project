import { useEffect, useState } from 'react';
import { Package, Plus, ShoppingCart } from 'lucide-react';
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

  useEffect(() => {
    setImgBroken(false);
  }, [product.imageUrl]);

  const price = Number(product.sellingPrice);
  const compareAt = product.compareAtPrice ? Number(product.compareAtPrice) : null;
  const hasDiscount = compareAt !== null && compareAt > price;
  const discountPct = hasDiscount ? Math.round(((compareAt - price) / compareAt) * 100) : 0;
  const inStock = product.quantity > 0;
  const lowStock = inStock && product.quantity <= product.minStockLevel;

  let singleTag: { label: string; cls: string } | null = null;
  if (!inStock) {
    singleTag = { label: 'Out of Stock', cls: 'bg-slate-900 text-white' };
  } else if (hasDiscount && discountPct >= 5) {
    singleTag = { label: `Save ${discountPct}%`, cls: 'bg-emerald-600 text-white' };
  } else if (product.isFeatured) {
    singleTag = { label: 'Featured', cls: 'bg-slate-900/85 text-white' };
  }

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-all hover:border-emerald-300 hover:shadow-md">
      <button
        type="button"
        onClick={() => onNavigate({ page: 'product', productId: product.id })}
        className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 text-left focus:outline-none"
      >
        {product.imageUrl && !imgBroken ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgBroken(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-300">
            <Package className="h-10 w-10" />
          </div>
        )}
        {singleTag && (
          <span
            className={`absolute top-2.5 left-2.5 rounded px-2 py-0.5 text-[11px] font-semibold tracking-wide ${singleTag.cls}`}
          >
            {singleTag.label}
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
          {product.categoryName}
        </p>

        <button
          type="button"
          onClick={() => onNavigate({ page: 'product', productId: product.id })}
          className="mt-1 line-clamp-2 text-left text-sm font-semibold text-slate-900 hover:text-emerald-700"
        >
          {product.name}
        </button>

        <div className="mt-auto pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <div>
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
              className={`text-[11px] font-medium ${
                !inStock ? 'text-red-600' : lowStock ? 'text-amber-700' : 'text-slate-500'
              }`}
            >
              {!inStock ? 'Out of stock' : lowStock ? `Only ${product.quantity} left` : 'In stock'}
            </span>
          </div>

          <button
            type="button"
            disabled={!inStock}
            onClick={() => addToCart(product, 1, true)}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
          >
            {inStock ? (
              <>
                <Plus className="h-3.5 w-3.5" />
                Add to Cart
              </>
            ) : (
              <>
                <ShoppingCart className="h-3.5 w-3.5" />
                Out of Stock
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
