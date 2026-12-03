import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Star,
  Truck,
} from 'lucide-react';
import { useCart } from '../../contexts/CartContext.tsx';
import { customerApiRequest, publicApiRequest, useCustomerAuth } from '../../contexts/CustomerAuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { StoreRoute, StorefrontProductDetail } from '../../types/index.ts';
import { formatCurrency, formatDate } from '../../utils/formatters.ts';
import { ProductCard } from '../components/ProductCard.tsx';

interface StoreProductDetailPageProps {
  productId: string;
  currency?: string;
  onNavigate: (route: StoreRoute) => void;
}

export function StoreProductDetailPage({
  productId,
  currency = 'PKR',
  onNavigate,
}: StoreProductDetailPageProps) {
  const { customer } = useCustomerAuth();
  const { addToCart } = useCart();
  const { showToast } = useToast();

  const [product, setProduct] = useState<StorefrontProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [imgBroken, setImgBroken] = useState(false);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadProduct = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await publicApiRequest<StorefrontProductDetail>(`/api/store/products/${productId}`);
      setProduct(data);
      setImgBroken(false);
      setQty(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Product could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    loadProduct();
  }, [loadProduct]);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setSubmittingReview(true);
    try {
      await customerApiRequest(`/api/store/products/${product.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment.trim() }),
      });
      showToast('Thank you! Your product review has been posted.', 'success');
      setReviewComment('');
      setReviewRating(5);
      await loadProduct();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not post review.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="h-96 animate-pulse rounded-3xl bg-slate-200/70" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="sp-3d-panel rounded-3xl border border-slate-200/85 bg-white p-10 space-y-4">
          <Package className="mx-auto h-12 w-12 text-slate-300" />
          <h1 className="text-xl font-bold text-slate-900">Product Unavailable</h1>
          <p className="text-sm text-slate-600">{error || 'This product is no longer available online.'}</p>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'shop' })}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Shop
          </button>
        </div>
      </div>
    );
  }

  const price = Number(product.sellingPrice);
  const compareAt = product.compareAtPrice ? Number(product.compareAtPrice) : null;
  const hasDiscount = compareAt !== null && compareAt > price;
  const discountPct = hasDiscount ? Math.round(((compareAt - price) / compareAt) * 100) : 0;
  const inStock = product.quantity > 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-14">
      <div>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'shop', categoryId: product.categoryId })}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:border-emerald-300 hover:text-emerald-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {product.categoryName}
        </button>
      </div>

      {/* Product Top 3D Showcase */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        <div className="sp-3d-stage lg:col-span-6 lg:sticky lg:top-24">
          <div className="sp-3d-panel relative aspect-[4/3] overflow-hidden rounded-3xl border border-slate-200/85 bg-gradient-to-br from-slate-50 via-white to-emerald-50/40">
            {product.imageUrl && !imgBroken ? (
              <img
                src={product.imageUrl}
                alt={product.name}
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgBroken(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-300">
                <Package className="h-16 w-16" />
                <span className="text-xs font-medium text-slate-400">{product.categoryName}</span>
              </div>
            )}
            {hasDiscount && discountPct >= 5 && (
              <span className="absolute top-4 left-4 rounded-xl bg-emerald-600/95 px-3 py-1 text-xs font-bold text-white shadow-md backdrop-blur-sm">
                Save {discountPct}%
              </span>
            )}
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="sp-3d-panel rounded-3xl border border-slate-200/85 bg-white p-6 sm:p-8 space-y-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                {product.categoryName}
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {product.name}
              </h1>
              <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span className="font-mono">SKU: {product.sku}</span>
                <span className="inline-flex items-center gap-1 font-semibold text-slate-800 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {product.averageRating > 0 ? product.averageRating.toFixed(1) : 'New'} ({product.ratingCount}{' '}
                  review{product.ratingCount === 1 ? '' : 's'})
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-baseline gap-3 border-y border-slate-100 py-4">
              <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
                {formatCurrency(price, currency)}
              </span>
              {hasDiscount && (
                <>
                  <span className="font-mono text-base tabular-nums text-slate-400 line-through">
                    {formatCurrency(compareAt, currency)}
                  </span>
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                    Save {formatCurrency(compareAt - price, currency)}
                  </span>
                </>
              )}
            </div>

            <p className="text-sm leading-relaxed text-slate-600">
              {product.description ||
                `Genuine ${product.name} stocked fresh at StockPilot General Store, available for same-day Sahiwal dispatch and Cash on Delivery nationwide.`}
            </p>

            <div className="flex items-center gap-2 text-xs font-semibold">
              <CheckCircle2 className={`h-4 w-4 ${inStock ? 'text-emerald-600' : 'text-red-500'}`} />
              <span className={inStock ? 'text-emerald-700' : 'text-red-600'}>
                {inStock
                  ? `${product.quantity} unit(s) currently in stock`
                  : 'Currently out of stock'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 shadow-inner">
                <button
                  type="button"
                  disabled={!inStock || qty <= 1}
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="p-3 text-slate-600 transition-colors hover:text-slate-900 disabled:opacity-40"
                  aria-label="Decrease quantity"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-12 text-center font-mono text-sm font-bold tabular-nums">{qty}</span>
                <button
                  type="button"
                  disabled={!inStock || qty >= product.quantity}
                  onClick={() => setQty((q) => Math.min(product.quantity, q + 1))}
                  className="p-3 text-slate-600 transition-colors hover:text-slate-900 disabled:opacity-40"
                  aria-label="Increase quantity"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={!inStock}
                onClick={() => addToCart(product, qty, false)}
                className="flex-1 min-w-0 sm:min-w-[160px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3.5 text-sm font-semibold text-white shadow-[0_12px_24px_-8px_rgba(5,150,105,0.55)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-emerald-700 disabled:translate-y-0 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none whitespace-nowrap"
              >
                <ShoppingCart className="h-4 w-4" />
                Add to Cart
              </button>

              <button
                type="button"
                disabled={!inStock}
                onClick={() => {
                  addToCart(product, qty, false);
                  onNavigate({ page: 'checkout' });
                }}
                className="w-full sm:w-auto rounded-xl bg-slate-900 px-5 py-3.5 text-sm font-semibold text-white shadow-[0_10px_22px_-8px_rgba(15,23,42,0.45)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-slate-800 disabled:translate-y-0 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none whitespace-nowrap"
              >
                Buy Now (COD)
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-4 text-xs sm:grid-cols-2">
              <div className="flex items-start gap-2.5">
                <Truck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">Fast Delivery Across Pakistan</p>
                  <p className="text-slate-600">Same-day in Sahiwal · 2-4 days nationwide</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">Cash on Delivery Available</p>
                  <p className="text-slate-600">Inspect parcel &amp; pay upon doorstep arrival</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Customer Reviews */}
      <section className="grid grid-cols-1 gap-8 border-t border-slate-200 pt-10 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-4">
          <h2 className="text-xl font-bold text-slate-900">Customer Reviews</h2>
          {customer ? (
            <form
              onSubmit={handleReviewSubmit}
              className="sp-3d-panel rounded-2xl border border-slate-200/85 bg-white p-5 space-y-3"
            >
              <p className="text-xs font-bold text-slate-800">Write a Review as {customer.fullName}</p>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Rating</label>
                <div className="mt-1 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className="p-1 transition-transform hover:scale-110"
                      aria-label={`Rate ${star} stars`}
                    >
                      <Star
                        className={`h-5 w-5 ${
                          star <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Your Feedback</label>
                <textarea
                  rows={3}
                  required
                  minLength={4}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share product quality, freshness, or packaging notes..."
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm shadow-inner focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submittingReview}
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                {submittingReview ? 'Submitting...' : 'Submit Review'}
              </button>
            </form>
          ) : (
            <div className="sp-3d-panel rounded-2xl border border-slate-200/85 bg-white p-5 text-xs text-slate-600 space-y-2.5">
              <p>Sign in with your customer account to leave a verified product review.</p>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'auth', mode: 'login' })}
                className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
              >
                Sign In to Review →
              </button>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-3">
          {product.reviews.length === 0 ? (
            <div className="sp-3d-panel rounded-2xl border border-slate-200/85 bg-white p-6 text-sm text-slate-500">
              No reviews yet for this product. Be the first shopper to share your experience!
            </div>
          ) : (
            product.reviews.map((rev) => (
              <div
                key={rev.id}
                className="sp-3d-card rounded-2xl border border-slate-200/85 bg-white p-5 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{rev.customerName}</span>
                  <span className="text-xs text-slate-400">{formatDate(rev.createdAt, 'DD-MM-YYYY')}</span>
                </div>
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`h-3.5 w-3.5 ${
                        i < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-sm text-slate-700">{rev.comment}</p>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Related Products */}
      {product.relatedProducts.length > 0 && (
        <section className="space-y-5 border-t border-slate-200 pt-10">
          <h2 className="text-xl font-bold text-slate-900">Related Products</h2>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {product.relatedProducts.map((rel) => (
              <ProductCard
                key={rel.id}
                product={rel}
                onNavigate={onNavigate}
                currency={currency}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
