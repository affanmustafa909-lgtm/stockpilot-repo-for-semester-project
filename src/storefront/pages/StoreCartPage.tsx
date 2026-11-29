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
      <div className="mx-auto max-w-3xl px-4 py-20 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
          <ShoppingBag className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Your Shopping Cart is Empty</h1>
        <p className="text-sm text-slate-600">
          Explore Pakistani groceries, snacks, beverages, and household essentials to start your order.
        </p>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'shop' })}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Browse Products
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Shopping Cart</h1>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Cart Items List */}
        <div className="lg:col-span-8 space-y-3">
          {items.map((item) => (
            <div
              key={item.productId}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="flex items-center gap-4 min-w-0 flex-1">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="h-20 w-20 shrink-0 rounded-lg object-cover border border-slate-200"
                  />
                ) : (
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-300">
                    <Package className="h-8 w-8" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase text-emerald-700">
                    {item.categoryName}
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'product', productId: item.productId })}
                    className="text-left text-sm font-bold text-slate-900 hover:text-emerald-700"
                  >
                    {item.name}
                  </button>
                  <p className="mt-0.5 font-mono text-xs text-slate-500">
                    {formatCurrency(item.unitPrice, currency)} each · {item.availableStock} in stock
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="inline-flex items-center rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                    className="p-2 text-slate-600 hover:bg-slate-100"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-10 text-center font-mono text-sm font-semibold">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                    className="p-2 text-slate-600 hover:bg-slate-100"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <p className="w-28 text-right font-mono text-sm font-bold text-slate-900">
                  {formatCurrency(item.unitPrice * item.quantity, currency)}
                </p>

                <button
                  type="button"
                  onClick={() => removeItem(item.productId)}
                  aria-label={`Remove ${item.name}`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Summary Card */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4">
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
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={couponLoading}
                  className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {couponLoading ? '...' : 'Apply'}
                </button>
              </div>
              {appliedCoupon && (
                <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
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
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {deliveryZones.map((z) => (
                  <option key={z.id} value={z.city}>
                    {z.city} ({z.estimatedTime})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono font-semibold text-slate-900">
                  {formatCurrency(subtotal, currency)}
                </span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Coupon Discount</span>
                  <span className="font-mono font-semibold">-{formatCurrency(discount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Delivery ({selectedCity})</span>
                <span className="font-mono font-semibold text-slate-900">
                  {estimatedDelivery === 0 ? 'FREE' : formatCurrency(estimatedDelivery, currency)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-slate-900">
                <span>Estimated Total</span>
                <span className="font-mono text-emerald-700">
                  {formatCurrency(estimatedTotal, currency)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate({ page: 'checkout' })}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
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
