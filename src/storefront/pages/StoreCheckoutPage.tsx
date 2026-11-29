import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileDown,
  Lock,
  MapPin,
  ShoppingBag,
  Tag,
  Truck,
} from 'lucide-react';
import { useCart } from '../../contexts/CartContext.tsx';
import {
  customerApiRequest,
  publicApiRequest,
  useCustomerAuth,
} from '../../contexts/CustomerAuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type {
  CustomerAddress,
  DeliveryZone,
  OnlineOrderDetail,
  ShippingSettings,
  StoreRoute,
} from '../../types/index.ts';
import { formatCurrency } from '../../utils/formatters.ts';
import { downloadOnlineOrderPdf } from '../../utils/invoicePdf.ts';

interface StoreCheckoutPageProps {
  deliveryZones: DeliveryZone[];
  shipping?: ShippingSettings | null;
  currency?: string;
  onNavigate: (route: StoreRoute) => void;
}

export function StoreCheckoutPage({
  deliveryZones,
  shipping,
  currency = 'PKR',
  onNavigate,
}: StoreCheckoutPageProps) {
  const { customer, login, register, signingIn, authError, clearAuthError } = useCustomerAuth();
  const { items, subtotal, appliedCoupon, applyCoupon, removeCoupon, clearCart } = useCart();
  const { showToast } = useToast();

  // Inline customer login/signup when unauthenticated
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regForm, setRegForm] = useState({
    fullName: '',
    email: '',
    phone: '+92 ',
    defaultCity: shipping?.localCity || 'Sahiwal',
    password: '',
    confirmPassword: '',
  });

  // Saved addresses & Checkout fields
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('+92 ');
  const [customerEmail, setCustomerEmail] = useState('');
  const [city, setCity] = useState(shipping?.localCity || 'Sahiwal');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'JazzCash' | 'Easypaisa' | 'Bank Transfer'>('COD');
  const [gatewayOptions, setGatewayOptions] = useState<
    Array<{
      id: string;
      method: 'COD' | 'Bank Transfer' | 'JazzCash' | 'Easypaisa';
      label: string;
      configured: boolean;
      statusNote: string;
    }>
  >([]);
  const [couponInput, setCouponInput] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);

  const [confirmedOrder, setConfirmedOrder] = useState<OnlineOrderDetail | null>(null);

  const cartSignature = useMemo(
    () =>
      items
        .map((i) => `${i.productId}:${i.quantity}`)
        .sort()
        .join('|'),
    [items]
  );

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  useEffect(() => {
    setIdempotencyKey(
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    );
  }, [cartSignature]);

  useEffect(() => {
    publicApiRequest<{
      methods: Array<{
        id: string;
        method: 'COD' | 'Bank Transfer' | 'JazzCash' | 'Easypaisa';
        label: string;
        configured: boolean;
        statusNote: string;
      }>;
    }>('/api/store/payment-methods')
      .then((res) => {
        const list = res.methods || [];
        setGatewayOptions(list);
        const currentMatch = list.find((m) => m.method === paymentMethod);
        if (currentMatch && !currentMatch.configured) {
          const firstConfigured = list.find((m) => m.configured);
          if (firstConfigured) {
            setPaymentMethod(firstConfigured.method);
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!customer) return;
    setCustomerName((prev) => prev || customer.fullName);
    setCustomerPhone((prev) => (prev && prev !== '+92 ' ? prev : customer.phone || '+92 '));
    setCustomerEmail((prev) => prev || customer.email);
    setCity((prev) => prev || customer.defaultCity || 'Sahiwal');

    customerApiRequest<CustomerAddress[]>('/api/customer/addresses')
      .then((rows) => {
        setAddresses(rows);
        const def = rows.find((a) => a.isDefault) || rows[0];
        if (def) {
          setCustomerName(def.recipientName);
          setCustomerPhone(def.phone);
          setCity(def.city);
          setDeliveryAddress(def.addressLine);
          setPostalCode(def.postalCode || '');
          setDeliveryInstructions(def.deliveryInstructions || '');
        }
      })
      .catch(() => {});
  }, [customer]);

  const discount = appliedCoupon ? appliedCoupon.discountAmount : 0;
  const discountedSubtotal = Math.max(0, subtotal - discount);

  const matchedZone = deliveryZones.find((z) => z.city.toLowerCase() === city.toLowerCase());
  const isLocal = city.toLowerCase() === (shipping?.localCity || 'sahiwal').toLowerCase();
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
  const deliveryFee = freeThreshold > 0 && discountedSubtotal >= freeThreshold ? 0 : baseFee;
  const minOrderAmount = isLocal ? Number(shipping?.localMinOrderAmount || 0) : 0;
  const grandTotal = Number((discountedSubtotal + deliveryFee).toFixed(2));

  const handleInlineAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    if (authTab === 'login') {
      await login(loginEmail, loginPassword);
    } else {
      await register(regForm);
    }
  };

  const handleApplyAddress = (addr: CustomerAddress) => {
    setCustomerName(addr.recipientName);
    setCustomerPhone(addr.phone);
    setCity(addr.city);
    setDeliveryAddress(addr.addressLine);
    setPostalCode(addr.postalCode || '');
    setDeliveryInstructions(addr.deliveryInstructions || '');
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      showToast('Your cart is empty.', 'error');
      return;
    }
    if (minOrderAmount > 0 && subtotal < minOrderAmount) {
      showToast(
        `Minimum order subtotal for ${city} is ${formatCurrency(minOrderAmount, currency)}.`,
        'error'
      );
      return;
    }

    setPlacingOrder(true);
    try {
      const created = await customerApiRequest<{ id: string; orderNumber: string }>(
        '/api/customer/orders',
        {
          method: 'POST',
          body: JSON.stringify({
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim(),
            customerEmail: customerEmail.trim(),
            city,
            deliveryAddress: deliveryAddress.trim(),
            postalCode: postalCode.trim(),
            deliveryInstructions: deliveryInstructions.trim(),
            paymentMethod,
            couponCode: appliedCoupon?.code || '',
            idempotencyKey,
            items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          }),
        }
      );

      const detail = await customerApiRequest<OnlineOrderDetail>(`/api/customer/orders/${created.id}`);
      clearCart();
      setConfirmedOrder(detail);
      showToast(`Order ${detail.orderNumber} placed successfully!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Order could not be placed.', 'error');
    } finally {
      setPlacingOrder(false);
    }
  };

  if (confirmedOrder) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-emerald-200 bg-white p-8 shadow-sm space-y-6">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Order Confirmed</p>
              <h1 className="text-2xl font-bold text-slate-900">
                Thank you, {confirmedOrder.customerName}!
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Order <span className="font-mono font-bold text-slate-900">{confirmedOrder.orderNumber}</span>{' '}
                has been received and stock has been reserved for your dispatch to {confirmedOrder.city}.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
            <div>
              <p className="text-slate-500">Payment Method</p>
              <p className="mt-0.5 font-bold text-slate-900">
                {confirmedOrder.paymentMethod} ({confirmedOrder.paymentStatus.toUpperCase()})
              </p>
            </div>
            <div>
              <p className="text-slate-500">Dispatch Courier</p>
              <p className="mt-0.5 font-bold text-slate-900">{confirmedOrder.courierName}</p>
            </div>
            <div>
              <p className="text-slate-500">Payable Total</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-emerald-700">
                {formatCurrency(confirmedOrder.totalAmount, currency)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => downloadOnlineOrderPdf(confirmedOrder, currency)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <FileDown className="h-4 w-4 text-emerald-600" />
              Download Receipt PDF
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'account', tab: 'orders', orderId: confirmedOrder.id })}
              className="rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Track My Order
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'shop' })}
              className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center space-y-4">
        <ShoppingBag className="mx-auto h-12 w-12 text-slate-300" />
        <h1 className="text-xl font-bold text-slate-900">Your cart is empty</h1>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'shop' })}
          className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white"
        >
          Return to Shop
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Checkout</h1>
        <p className="mt-1 text-sm text-slate-600">
          Fast Pakistani Cash on Delivery checkout · All prices and delivery charges verified server-side.
        </p>
      </div>

      {!customer ? (
        <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Sign In to Complete Checkout</h2>
              <p className="text-xs text-slate-500">
                Your {items.length} cart item(s) are preserved safely while you sign in or register.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setAuthTab('login')}
              className={`rounded-md py-2 text-xs font-semibold ${
                authTab === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('register')}
              className={`rounded-md py-2 text-xs font-semibold ${
                authTab === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Create Account
            </button>
          </div>

          {authError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {authError}
            </div>
          )}

          <form onSubmit={handleInlineAuth} className="space-y-3">
            {authTab === 'login' ? (
              <>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </>
            ) : (
              <>
                <input
                  type="text"
                  required
                  value={regForm.fullName}
                  onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                  placeholder="Full Name"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="email"
                    required
                    value={regForm.email}
                    onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                    placeholder="Email address"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={regForm.phone}
                    onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                    placeholder="+92 300 1234567"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={regForm.password}
                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                    placeholder="Password (8+ chars & number)"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    required
                    value={regForm.confirmPassword}
                    onChange={(e) => setRegForm({ ...regForm, confirmPassword: e.target.value })}
                    placeholder="Confirm Password"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {signingIn
                ? 'Authenticating...'
                : authTab === 'login'
                  ? 'Sign In & Continue Checkout'
                  : 'Create Account & Continue'}
            </button>
          </form>
        </div>
      ) : (
        <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Delivery Details */}
          <div className="lg:col-span-7 space-y-6">
            {addresses.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                  Use Saved Address
                </p>
                <div className="flex flex-wrap gap-2">
                  {addresses.map((addr) => (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() => handleApplyAddress(addr)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-xs hover:border-emerald-500"
                    >
                      <span className="font-bold text-slate-900">{addr.label}</span>
                      <span className="ml-1.5 text-slate-500">({addr.city})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900">1. Customer &amp; Delivery Address</h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Pakistani Mobile Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+92 300 1234567"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Email *</label>
                  <input
                    type="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">City *</label>
                  <select
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {deliveryZones.map((z) => (
                      <option key={z.id} value={z.city}>
                        {z.city} · {z.deliveryType === 'local' ? 'Same Day Local' : z.estimatedTime}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Complete Street / House / Mohalla Address *
                </label>
                <input
                  type="text"
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="House #, Street, Sector / Town (e.g. Farid Town Block Z, Sahiwal)"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Postal Code</label>
                  <input
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="57000"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Delivery Instructions</label>
                  <input
                    type="text"
                    value={deliveryInstructions}
                    onChange={(e) => setDeliveryInstructions(e.target.value)}
                    placeholder="Call before arrival, gate color, etc."
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="text-base font-bold text-slate-900">2. Payment Method</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(gatewayOptions.length > 0
                  ? gatewayOptions
                  : [
                      {
                        id: 'cod',
                        method: 'COD' as const,
                        label: 'Cash on Delivery (COD)',
                        configured: true,
                        statusNote: 'Pay cash to rider upon parcel arrival (marked Unpaid until collected).',
                      },
                      {
                        id: 'bank_transfer',
                        method: 'Bank Transfer' as const,
                        label: 'Bank / Raast Transfer',
                        configured: true,
                        statusNote: 'Order verified by store team before dispatch.',
                      },
                    ]
                ).map((pm) => {
                  const disabled = !pm.configured;
                  return (
                    <label
                      key={pm.id}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        disabled
                          ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-60'
                          : paymentMethod === pm.method
                            ? 'cursor-pointer border-emerald-600 bg-emerald-50/60'
                            : 'cursor-pointer border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="paymentMethod"
                            disabled={disabled}
                            checked={paymentMethod === pm.method}
                            onChange={() => !disabled && setPaymentMethod(pm.method)}
                            className="text-emerald-600"
                          />
                          <span className="text-sm font-bold text-slate-900">{pm.label}</span>
                        </div>
                        {disabled && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 border border-slate-200">
                            Disabled
                          </span>
                        )}
                      </div>
                      <p className="mt-1 pl-6 text-xs text-slate-600">{pm.statusNote}</p>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Order Summary Sidebar */}
          <div className="lg:col-span-5">
            <div className="sticky top-24 rounded-xl border border-slate-200 bg-slate-50 p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900">Order Summary ({items.length} items)</h2>

              <div className="max-h-56 overflow-y-auto divide-y divide-slate-200">
                {items.map((item) => (
                  <div key={item.productId} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="min-w-0 pr-3">
                      <p className="truncate font-semibold text-slate-900">{item.name}</p>
                      <p className="text-slate-500">
                        {item.quantity} × {formatCurrency(item.unitPrice, currency)}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-slate-900">
                      {formatCurrency(item.unitPrice * item.quantity, currency)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex gap-2 border-t border-slate-200 pt-3">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="Promo code (e.g. WELCOME10)"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await applyCoupon(couponInput);
                    if (ok) setCouponInput('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                >
                  <Tag className="h-3.5 w-3.5" />
                  Apply
                </button>
              </div>

              {appliedCoupon && (
                <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <span className="font-semibold">
                    Coupon {appliedCoupon.code} (-{formatCurrency(discount, currency)})
                  </span>
                  <button type="button" onClick={removeCoupon} className="font-bold hover:underline">
                    Remove
                  </button>
                </div>
              )}

              <div className="space-y-2 border-t border-slate-200 pt-3 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Items Subtotal</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatCurrency(subtotal, currency)}
                  </span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-mono font-semibold">-{formatCurrency(discount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>Delivery ({city})</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {deliveryFee === 0 ? 'FREE' : formatCurrency(deliveryFee, currency)}
                  </span>
                </div>
                {freeThreshold > 0 && deliveryFee > 0 && (
                  <p className="text-[11px] text-emerald-700">
                    Add {formatCurrency(Math.max(0, freeThreshold - discountedSubtotal), currency)} more for
                    free delivery to {city}.
                  </p>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-slate-900">
                  <span>Total Payable</span>
                  <span className="font-mono text-lg text-emerald-700">
                    {formatCurrency(grandTotal, currency)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-lg bg-white border border-slate-200 p-3 text-xs text-slate-600">
                <Truck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  Estimated delivery:{' '}
                  <strong className="text-slate-900">
                    {matchedZone?.estimatedTime ||
                      (isLocal ? shipping?.localEstimatedTime : shipping?.nationwideEstimatedTime) ||
                      '2-4 Working Days'}
                  </strong>
                </span>
              </div>

              <button
                type="submit"
                disabled={placingOrder}
                className="w-full rounded-lg bg-emerald-600 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {placingOrder
                  ? 'Placing Order & Reserving Stock...'
                  : `Confirm Order · ${formatCurrency(grandTotal, currency)}`}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
