import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Mail,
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

  if (loading || !homeData) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
        <div className="h-[360px] animate-pulse rounded-2xl bg-slate-100" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-44 animate-pulse rounded-xl bg-slate-100" />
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
    <div className="space-y-16">
      {/* Editorial Hero Section */}
      <section className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-8 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 lg:grid-cols-12">
          <div className="p-7 sm:p-10 lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              <Truck className="h-3.5 w-3.5" />
              Same-Day Dispatch in {homeData.shipping.localCity} · Nationwide COD
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
              {homeData.shipping.storefrontHeadline}
            </h1>

            <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
              Shop authentic Pakistani pantry staples, cooking oils, chilled dairy, beverages, personal care,
              and household cleaners with live store inventory and Cash on Delivery across Pakistan.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate({ page: 'shop' })}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
              >
                Shop All Groceries
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'categories' })}
                className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-100"
              >
                Explore Categories
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 border-t border-slate-200 pt-5 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Live Store Stock</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>100% Genuine Brands</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700">
                <Tag className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Pay Cash on Delivery</span>
              </div>
            </div>
          </div>

          <div className="h-64 sm:h-80 lg:col-span-6 lg:h-full">
            <img
              src="/src/assets/images/storefront_grocery_hero_1795967144638.jpg"
              alt="StockPilot Pakistani General Store Fresh Groceries"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Shop by Pakistani Retail Category */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Shop by Category</h2>
            <p className="mt-1 text-sm text-slate-600">
              Everyday household essentials stocked fresh at {homeData.store.businessName}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'categories' })}
            className="text-sm font-semibold text-emerald-700 hover:underline whitespace-nowrap"
          >
            View All Categories →
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {homeData.categories.slice(0, 8).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onNavigate({ page: 'shop', categoryId: cat.id })}
              className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition-all hover:border-emerald-300 hover:shadow-md"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                {cat.imageUrl ? (
                  <img
                    src={cat.imageUrl}
                    alt={cat.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-slate-100 text-xs text-slate-400">
                    {cat.name}
                  </div>
                )}
              </div>
              <div className="p-3.5">
                <p className="font-semibold text-slate-900 group-hover:text-emerald-700">{cat.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">{cat.productCount} products available</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Curated Product Showcase Tabs */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex flex-wrap items-center gap-2">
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
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  showcaseTab === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onNavigate({ page: 'shop' })}
            className="text-sm font-semibold text-emerald-700 hover:underline"
          >
            Browse Full Catalog →
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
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

      {/* Active Promo Coupons & Delivery Info Strip + Newsletter */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 rounded-2xl border border-emerald-200 bg-emerald-950 p-7 text-white lg:grid-cols-12 lg:p-10">
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <Sparkles className="h-4 w-4" />
              Active Storefront Promo Codes
            </div>
            <h3 className="text-2xl font-bold">
              Free {homeData.shipping.localCity} Delivery above{' '}
              {formatCurrency(homeData.shipping.localFreeDeliveryThreshold, currency)}
            </h3>
            <p className="text-sm text-emerald-100/85">
              Apply any active promo code below at checkout to save instantly on your grocery basket:
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              {homeData.activeCoupons.slice(0, 4).map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-emerald-700 bg-emerald-900/70 px-3.5 py-2 text-xs"
                >
                  <span className="font-mono font-bold text-white">{c.code}</span>
                  <span className="ml-2 text-emerald-200">
                    {c.discountType === 'percentage'
                      ? `${Number(c.discountValue)}% OFF`
                      : `${formatCurrency(c.discountValue, currency)} OFF`}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleNewsletter}
            className="lg:col-span-5 flex flex-col justify-center rounded-xl bg-white/10 p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Mail className="h-4 w-4 text-emerald-300" />
              Weekly Grocery Deals &amp; Restock Alerts
            </div>
            <p className="text-xs text-emerald-100/80">
              Get notified about Ramzan bundles, atta &amp; oil offers, and weekend discounts.
            </p>
            <div className="flex gap-2">
              <input
                type="email"
                required
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="you@example.com"
                className="flex-1 rounded-lg border border-emerald-700 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={subscribing}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 whitespace-nowrap"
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
