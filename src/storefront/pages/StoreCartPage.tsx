import React, { useState } from 'react';
import { ArrowRight, Minus, Package, Plus, ShoppingBag, Tag, Trash2 } from 'lucide-react';
import { useCart } from '../../contexts/CartContext.tsx';
import type { DeliveryZone, ShippingSettings, StoreRoute } from '../../types/index.ts';
import { formatCurrency } from '../../utils/formatters.ts';

interface StoreCartPageProps {
  deliveryZones: DeliveryZone[];
  shipping?: ShippingSettings | null;
  currency?: string;
  onNavigate: (route: StoreRoute) => void;
}

export function StoreCartPage({
  deliveryZones,
  shipping,
  currency = 'PKR',
  onNavigate,
}: StoreCartPageProps) {
  const {
    items,
    subtotal,
    appliedCoupon,
    couponLoading,
    updateQuantity,
    removeItem,
    applyCoupon,
    removeCoupon,
  } = useCart();

  const [couponInput, setCouponInput] = useState('');
  const [selectedCity, setSelectedCity] = useState(
    deliveryZones[0]?.city || shipping?.localCity || 'Sahiwal'
  );
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const discount = appliedCoupon ? appliedCoupon.discountAmount : 0;
  const discountedSubtotal = Math.max(0, subtotal - discount);

  const matchedZone = deliveryZones.find(
    (z) => z.city.toLowerCase() === selectedCity.toLowerCase()
  );
  const isLocal =
    matchedZone?.deliveryType === 'local' ||
    selectedCity.toLowerCase() === (shipping?.localCity || 'sahiwal').toLowerCase();
  const baseFee = matchedZone
    ? Number(matchedZone.deliveryCharge)
    : isLocal
      ? Number(shipping?.localDeliveryCharge || 100)
      : Number(shipping?.nationwideDefaultCharge || 250);
  const freeThreshold =
    matchedZone?.freeDeliveryThreshold !== null && matchedZone?.freeDeliveryThreshold !== undefined
      ? Number(matchedZone.freeDeliveryThreshold)
      : isLocal
        ? Number(shipping?.localFreeDeliveryThreshold || 2500)
        : Number(shipping?.nationwideFreeThreshold || 5000);
  const estimatedDelivery = freeThreshold > 0 && discountedSubtotal >= freeThreshold ? 0 : baseFee;
  const estimatedTotal = discountedSubtotal + estimatedDelivery;

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await applyCoupon(couponInput);
    if (ok) setCouponInput('');
  };

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="sp-3d-panel rounded-3xl border border-slate-200/85 bg-white p-10 space-y-4">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 shadow-inner">
            <ShoppingBag className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Your Shopping Cart is Empty</h1>
          <p className="text-sm text-slate-600">
            Explore Pakistani groceries, snacks, beverages, and household essentials to start your order.
          </p>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'shop' })}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-[0_10px_22px_-6px_rgba(5,150,105,0.5)] transition-all hover:-translate-y-0.5 hover:bg-emerald-700"
          >
            Browse Products
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="sp-3d-panel rounded-3xl border border-slate-200/80 bg-gradient-to-br from-white via-emerald-50/35 to-slate-50 px-6 py-5 sm:px-8">
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Your Basket</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Shopping Cart ({items.length} item{items.length === 1 ? '' : 's'})
        </h1>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Cart Items List */}
        <div className="lg:col-span-8 space-y-3.5">
          {items.map((item) => {
            const imgBroken = Boolean(brokenImages[item.productId]);
            return (
              <div
                key={item.productId}
                className="sp-3d-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/85 bg-white p-4 sm:p-5"
              >
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  {item.imageUrl && !imgBroken ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({
                          ...prev,
                          [item.productId]: true,
                        }))
                      }
                      className="h-20 w-20 shrink-0 rounded-xl border border-slate-200/80 object-cover shadow-sm"
                    />
                  ) : (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-300">
                      <Package className="h-8 w-8" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                      {item.categoryName}
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: 'product', productId: item.productId })}
                      className="text-left text-sm font-bold text-slate-900 transition-colors hover:text-emerald-700"
                    >
                      {item.name}
                    </button>
                    <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                      {formatCurrency(item.unitPrice, currency)} each · {item.availableStock} in stock
                    </p>
                  </div>
                </div>

                <div className="flex w-full sm:w-auto items-center justify-between sm:justify-end gap-3 sm:gap-4">
                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 shadow-inner">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                      className="p-2 text-slate-600 transition-colors hover:text-slate-900"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-10 text-center font-mono text-sm font-bold tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                      className="p-2 text-slate-600 transition-colors hover:text-slate-900"
                      aria-label="Increase quantity"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="sm:w-28 text-right font-mono text-sm font-bold tabular-nums text-slate-900">
                    {formatCurrency(item.unitPrice * item.quantity, currency)}
                  </p>

                  <button
                    type="button"
                    onClick={() => removeItem(item.productId)}
                    aria-label={`Remove ${item.name}`}
                    className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Summary Card */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="sp-3d-panel lg:sticky lg:top-24 rounded-3xl border border-slate-200/85 bg-white p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Order Summary</h2>

            {/* Coupon Input */}
            <form onSubmit={handleApplyCoupon} className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Tag className="h-3.5 w-3.5 text-emerald-600" />
                Promo Coupon Code
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="WELCOME10"
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 font-mono text-xs uppercase shadow-inner focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={couponLoading}
                  className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {couponLoading ? '...' : 'Apply'}
                </button>
              </div>
              {appliedCoupon && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <span className="font-semibold">
                    {appliedCoupon.code} (-{formatCurrency(discount, currency)})
                  </span>
                  <button type="button" onClick={removeCoupon} className="font-bold hover:underline">
                    Remove
                  </button>
                </div>
              )}
            </form>

            {/* City Delivery Estimator */}
            <div>
              <label className="block text-xs font-semibold text-slate-700">Estimate Delivery by City</label>
              <select
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm text-slate-800 shadow-inner focus:border-emerald-500 focus:bg-white focus:outline-none"
              >
                {deliveryZones.map((z) => (
                  <option key={z.id} value={z.city}>
                    {z.city} ({z.estimatedTime})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatCurrency(subtotal, currency)}
                </span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Coupon Discount</span>
                  <span className="font-mono font-semibold tabular-nums">
                    -{formatCurrency(discount, currency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Delivery ({selectedCity})</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {estimatedDelivery === 0 ? 'FREE' : formatCurrency(estimatedDelivery, currency)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-bold text-slate-900">
                <span>Estimated Total</span>
                <span className="font-mono tabular-nums text-emerald-700">
                  {formatCurrency(estimatedTotal, currency)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate({ page: 'checkout' })}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-semibold text-white shadow-[0_12px_24px_-8px_rgba(5,150,105,0.55)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-emerald-700 whitespace-nowrap"
            >
              Proceed to Checkout
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
