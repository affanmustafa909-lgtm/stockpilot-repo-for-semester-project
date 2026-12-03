import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Mail,
  Package,
  ShieldCheck,
  Sparkles,
  Tag,
  Truck,
} from 'lucide-react';
import { publicApiRequest } from '../../contexts/CustomerAuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { StoreRoute, StorefrontHomeData, StorefrontProduct } from '../../types/index.ts';
import { formatCurrency } from '../../utils/formatters.ts';
import { ProductCard } from '../components/ProductCard.tsx';

interface StoreHomePageProps {
  homeData: StorefrontHomeData | null;
  loading: boolean;
  onNavigate: (route: StoreRoute) => void;
}

export function StoreHomePage({ homeData, loading, onNavigate }: StoreHomePageProps) {
  const { showToast } = useToast();
  const [showcaseTab, setShowcaseTab] = useState<'featured' | 'offers' | 'bestsellers' | 'new'>('featured');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const currency = homeData?.store.currency || 'PKR';

  const handleNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setSubscribing(true);
    try {
      const res = await publicApiRequest<{ message: string }>('/api/store/newsletter', {
        method: 'POST',
        body: JSON.stringify({ email: newsletterEmail.trim() }),
      });
      showToast(res.message || 'Subscribed to StockPilot offers!', 'success');
      setNewsletterEmail('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Subscription failed.', 'error');
    } finally {
      setSubscribing(false);
    }
  };

  const handleCopyCoupon = (code: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(code);
    showToast(`Promo code ${code} copied — apply at cart or checkout!`, 'success');
    window.setTimeout(() => setCopiedCode(null), 1600);
  };

  if (loading || !homeData) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
        <div className="h-[380px] animate-pulse rounded-2xl bg-slate-200/70" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-48 animate-pulse rounded-2xl bg-slate-200/70" />
          ))}
        </div>
      </div>
    );
  }

  let activeProducts: StorefrontProduct[] = homeData.featuredProducts;
  if (showcaseTab === 'offers') activeProducts = homeData.specialOffers;
  if (showcaseTab === 'bestsellers') activeProducts = homeData.bestSellingProducts;
  if (showcaseTab === 'new') activeProducts = homeData.newArrivals;

  if (activeProducts.length === 0) {
    activeProducts = homeData.newArrivals;
  }

  return (
    <div className="space-y-14 sm:space-y-16">
      {/* Classic Editorial Storefront Hero */}
      <section className="bg-white border-b border-slate-200/80 py-8 sm:py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex w-fit items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                <Truck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                Same-Day Dispatch in {homeData.shipping.localCity} · Nationwide COD
              </div>

              <h1
                style={{ textWrap: 'balance' }}
                className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[42px] lg:leading-[1.12]"
              >
                {homeData.shipping.storefrontHeadline}
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
                Shop authentic Pakistani pantry staples, cooking oils, chilled dairy, beverages, and
                household essentials synced directly with live store stock at transparent PKR prices.
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'shop' })}
                  className="inline-flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                >
                  Shop All Groceries
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'categories' })}
                  className="inline-flex min-h-[46px] w-full sm:w-auto items-center justify-center rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 transition-colors hover:border-emerald-600 hover:text-emerald-700 whitespace-nowrap"
                >
                  Explore Categories
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 text-xs sm:grid-cols-3">
                <div className="flex items-center gap-2 text-slate-700 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Live Store Stock</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 font-medium">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>100% Genuine Brands</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 font-medium">
                  <Tag className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Free Local &gt; {formatCurrency(homeData.shipping.localFreeDeliveryThreshold, currency)}</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/classic_pakistani_grocery_hero_1796222230982.jpg"
                    alt={`${homeData.store.businessName} fresh groceries and neatly organized aisles`}
                    decoding="async"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-emerald-50 text-emerald-700">
                    <Package className="h-12 w-12" />
                    <span className="text-sm font-semibold">{homeData.store.businessName}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Shop by Pakistani Retail Category */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[26px]">
              Shop by Category
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Everyday household aisles stocked fresh at {homeData.store.businessName}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'categories' })}
            className="inline-flex min-h-[40px] items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
          >
            View All Categories
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
          {homeData.categories.slice(0, 8).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onNavigate({ page: 'shop', categoryId: cat.id })}
              className="sp-3d-card group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                {cat.imageUrl ? (
                  <img
                    src={cat.imageUrl}
                    alt={cat.name}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-300">
                    <Package className="h-8 w-8" />
                  </div>
                )}
              </div>
              <div className="p-3.5 sm:p-4">
                <p className="text-sm font-semibold text-slate-900 transition-colors group-hover:text-emerald-700 sm:text-base">
                  {cat.name}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {cat.productCount} products available
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Curated Product Showcase Tabs */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="grid w-full grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1.5 sm:inline-flex sm:w-auto sm:items-center">
            {(
              [
                { id: 'featured', label: 'Featured Picks' },
                { id: 'offers', label: 'Special Offers' },
                { id: 'bestsellers', label: 'Best Sellers' },
                { id: 'new', label: 'New Arrivals' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setShowcaseTab(tab.id)}
                className={`min-h-[38px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:px-3.5 ${
                  showcaseTab === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onNavigate({ page: 'shop' })}
            className="inline-flex min-h-[40px] items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
          >
            Browse Full Catalog
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {activeProducts.slice(0, 8).map((prod) => (
            <ProductCard
              key={prod.id}
              product={prod}
              onNavigate={onNavigate}
              currency={currency}
            />
          ))}
        </div>
      </section>

      {/* Active Promo Coupons & Newsletter Strip */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="sp-3d-panel grid grid-cols-1 gap-8 rounded-2xl border border-emerald-800/40 bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 p-6 text-white sm:p-8 lg:grid-cols-12 lg:p-10">
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <Sparkles className="h-4 w-4" />
              Active Storefront Promo Codes
            </div>
            <h3 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Free {homeData.shipping.localCity} Delivery above{' '}
              {formatCurrency(homeData.shipping.localFreeDeliveryThreshold, currency)}
            </h3>
            <p className="max-w-xl text-sm text-emerald-100/85">
              Tap any active promo code below to copy it and save instantly at checkout:
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              {homeData.activeCoupons.slice(0, 4).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleCopyCoupon(c.code)}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-emerald-600/60 bg-white/10 px-4 py-2 text-xs transition-colors hover:bg-white/15"
                >
                  <span className="font-mono font-bold text-white">{c.code}</span>
                  <span className="text-emerald-200">
                    {c.discountType === 'percentage'
                      ? `${Number(c.discountValue)}% OFF`
                      : `${formatCurrency(c.discountValue, currency)} OFF`}
                  </span>
                  {copiedCode === c.code && <Check className="h-3.5 w-3.5 text-emerald-300" />}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleNewsletter}
            className="lg:col-span-5 flex flex-col justify-center rounded-2xl border border-white/15 bg-white/10 p-5 sm:p-6 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Mail className="h-4 w-4 text-emerald-300" />
              Weekly Grocery Deals &amp; Restock Alerts
            </div>
            <p className="text-xs leading-relaxed text-emerald-100/85">
              Get notified about seasonal bundles, atta &amp; oil offers, and weekend discounts.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="email"
                required
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-w-0 flex-1 rounded-xl border border-emerald-700/60 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              />
              <button
                type="submit"
                disabled={subscribing}
                className="min-h-[44px] rounded-xl bg-emerald-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 disabled:opacity-60 whitespace-nowrap"
              >
                {subscribing ? '...' : 'Subscribe'}
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
