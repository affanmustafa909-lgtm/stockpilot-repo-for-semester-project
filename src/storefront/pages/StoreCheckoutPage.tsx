import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  Lock,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Truck,
  Upload,
} from 'lucide-react';
import { useCart } from '../../contexts/CartContext.tsx';
import {
  customerApiRequest,
  publicApiRequest,
  uploadCustomerPaymentReceipt,
  useCustomerAuth,
} from '../../contexts/CustomerAuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type {
  BankTransferDetails,
  CustomerAddress,
  DeliveryZone,
  OnlineOrderDetail,
  PaymentReceiptSummary,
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

type SelectablePaymentMethod = 'COD' | 'Bank Transfer';

interface GatewayOption {
  id: string;
  method: SelectablePaymentMethod;
  label: string;
  configured: boolean;
  statusNote: string;
}

const DEFAULT_BANK_DETAILS: BankTransferDetails = {
  bankName: 'Meezan Bank Ltd',
  accountTitle: 'StockPilot General Store',
  accountNumber: '02810104829103',
  iban: 'PK42MEZN0002810104829103',
  raastId: '03079800829',
  instructions:
    'Transfer the exact payable total via your banking app, IBAN, or Raast ID, save a screenshot or PDF of the confirmation receipt, and upload it in the next checkout step for store verification.',
};

const ALLOWED_RECEIPT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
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
  const [paymentMethod, setPaymentMethod] = useState<SelectablePaymentMethod>('COD');
  const [gatewayOptions, setGatewayOptions] = useState<GatewayOption[]>([]);
  const [bankDetails, setBankDetails] = useState<BankTransferDetails>(DEFAULT_BANK_DETAILS);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Bank Transfer 3-step workflow + mandatory receipt upload state
  const [bankStep, setBankStep] = useState<1 | 2 | 3>(1);
  const [senderBank, setSenderBank] = useState('Meezan Bank');
  const [bankRefNumber, setBankRefNumber] = useState('');
  const [selectedReceiptFile, setSelectedReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [uploadedReceipt, setUploadedReceipt] = useState<PaymentReceiptSummary | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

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
    return () => {
      if (receiptPreviewUrl) {
        URL.revokeObjectURL(receiptPreviewUrl);
      }
    };
  }, [receiptPreviewUrl]);

  useEffect(() => {
    publicApiRequest<{
      methods: GatewayOption[];
      bankDetails?: BankTransferDetails;
    }>('/api/store/payment-methods')
      .then((res) => {
        const list = (res.methods || []).filter(
          (m) => m.method === 'COD' || m.method === 'Bank Transfer'
        );
        setGatewayOptions(list);
        if (res.bankDetails) {
          setBankDetails(res.bankDetails);
        }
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

  const handleCopyText = (key: string, value: string, label: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedField(key);
    showToast(`${label} copied.`, 'success');
    window.setTimeout(() => setCopiedField(null), 1500);
  };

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

  const validateDeliveryFields = (): boolean => {
    if (items.length === 0) {
      showToast('Your cart is empty.', 'error');
      return false;
    }
    if (minOrderAmount > 0 && subtotal < minOrderAmount) {
      showToast(
        `Minimum order subtotal for ${city} is ${formatCurrency(minOrderAmount, currency)}.`,
        'error'
      );
      return false;
    }
    if (customerName.trim().length < 2) {
      showToast('Please enter your full name.', 'error');
      return false;
    }
    const cleanPhone = customerPhone.replace(/[\s-]/g, '');
    if (!/^(\+?92|0)?3\d{9}$/.test(cleanPhone) && cleanPhone.length < 10) {
      showToast('Please enter a valid Pakistani mobile number (e.g. 0300-1234567).', 'error');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      showToast('Please enter a valid email address.', 'error');
      return false;
    }
    if (deliveryAddress.trim().length < 8) {
      showToast('Please enter a complete street, house, or mohalla delivery address.', 'error');
      return false;
    }
    if (postalCode.trim() && !/^\d{5}$/.test(postalCode.trim())) {
      showToast('Pakistani postal code must be 5 digits (e.g. 57000).', 'error');
      return false;
    }
    return true;
  };

  const handleSelectReceiptFile = async (file: File | null) => {
    setReceiptError(null);
    if (!file) return;

    const ext = file.name.toLowerCase().split('.').pop() || '';
    const validExt = ['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext);
    if (!ALLOWED_RECEIPT_MIME_TYPES.has(file.type) && !validExt) {
      const msg = 'Only PNG, JPG/JPEG, WebP images, or PDF receipts are supported.';
      setReceiptError(msg);
      showToast(msg, 'error');
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      const msg = 'Receipt file must be 5 MB or smaller.';
      setReceiptError(msg);
      showToast(msg, 'error');
      return;
    }

    if (receiptPreviewUrl) {
      URL.revokeObjectURL(receiptPreviewUrl);
    }
    const nextPreview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    setReceiptPreviewUrl(nextPreview);
    setSelectedReceiptFile(file);
    setUploadedReceipt(null);

    setUploadingReceipt(true);
    try {
      const receipt = await uploadCustomerPaymentReceipt(file, {
        senderBank: senderBank.trim(),
        transactionReference: bankRefNumber.trim(),
      });
      setUploadedReceipt(receipt);
      showToast('Payment receipt uploaded. Click Continue to Review to finalize your order.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Receipt upload failed. Please try again.';
      setReceiptError(msg);
      setUploadedReceipt(null);
      showToast(msg, 'error');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleAdvanceFromBankStep1 = () => {
    if (!validateDeliveryFields()) return;
    setBankStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAdvanceFromBankStep2 = () => {
    if (!uploadedReceipt) {
      const msg = 'Please upload a valid bank transfer receipt image or PDF before proceeding.';
      setReceiptError(msg);
      showToast(msg, 'error');
      return;
    }
    setBankStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submitOrderRequest = async () => {
    if (!validateDeliveryFields()) return;

    if (paymentMethod === 'Bank Transfer' && !uploadedReceipt) {
      setBankStep(2);
      showToast('Please upload your Bank / Raast Transfer receipt before confirming the order.', 'error');
      return;
    }

    const paymentDetailsPayload =
      paymentMethod === 'Bank Transfer'
        ? {
            mode: 'manual' as const,
            receiptId: uploadedReceipt!.id,
            bankName: senderBank.trim(),
            referenceNumber: bankRefNumber.trim(),
          }
        : undefined;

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
            paymentDetails: paymentDetailsPayload,
            couponCode: appliedCoupon?.code || '',
            idempotencyKey,
            items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          }),
        }
      );

      const detail = await customerApiRequest<OnlineOrderDetail>(`/api/customer/orders/${created.id}`);
      clearCart();
      setConfirmedOrder(detail);
      showToast(
        detail.paymentStatus === 'PENDING_VERIFICATION'
          ? `Order ${detail.orderNumber} placed! Receipt submitted for store verification.`
          : `Order ${detail.orderNumber} placed successfully!`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Order could not be placed.', 'error');
    } finally {
      setPlacingOrder(false);
    }
  };

  const handlePlaceOrderForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paymentMethod === 'Bank Transfer') {
      if (bankStep === 1) {
        handleAdvanceFromBankStep1();
        return;
      }
      if (bankStep === 2) {
        handleAdvanceFromBankStep2();
        return;
      }
    }
    await submitOrderRequest();
  };

  const inputClass =
    'mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-emerald-600 focus:bg-white focus:outline-none';

  if (confirmedOrder) {
    const formattedPaymentStatus = confirmedOrder.paymentStatus.replace(/_/g, ' ').toUpperCase();
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="sp-3d-panel rounded-2xl border border-emerald-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Order Confirmed</p>
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
                Thank you, {confirmedOrder.customerName}!
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Order <span className="font-mono font-bold text-slate-900">{confirmedOrder.orderNumber}</span>{' '}
                has been placed and stock has been reserved for dispatch to {confirmedOrder.city}.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
            <div>
              <p className="text-slate-500">Payment Method</p>
              <p className="mt-0.5 font-bold text-slate-900">
                {confirmedOrder.paymentMethod} ({formattedPaymentStatus})
              </p>
              {confirmedOrder.paymentProviderReference && (
                <p className="mt-0.5 font-mono text-[11px] text-slate-500 break-all">
                  Ref: {confirmedOrder.paymentProviderReference}
                </p>
              )}
            </div>
            <div>
              <p className="text-slate-500">Dispatch Courier</p>
              <p className="mt-0.5 font-bold text-slate-900">{confirmedOrder.courierName}</p>
            </div>
            <div>
              <p className="text-slate-500">Payable Total</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-700">
                {formatCurrency(confirmedOrder.totalAmount, currency)}
              </p>
            </div>
          </div>

          {confirmedOrder.paymentMethod === 'Bank Transfer' &&
            confirmedOrder.paymentStatus === 'PENDING_VERIFICATION' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-slate-700 space-y-1">
                <p className="font-bold text-amber-900">
                  Payment Receipt Submitted · Pending Store Verification
                </p>
                <p>
                  Our team will review your transfer receipt to{' '}
                  <strong>{bankDetails.accountTitle}</strong> ({bankDetails.bankName}) and confirm your
                  payment status shortly. You can track verification updates anytime under My Orders.
                </p>
              </div>
            )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => downloadOnlineOrderPdf(confirmedOrder, currency)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-emerald-300 hover:bg-slate-50 whitespace-nowrap"
            >
              <FileDown className="h-4 w-4 text-emerald-600" />
              Download Receipt PDF
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'account', tab: 'orders', orderId: confirmedOrder.id })}
              className="min-h-[44px] rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
            >
              Track My Order
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'shop' })}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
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
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-10 space-y-4">
          <ShoppingBag className="mx-auto h-12 w-12 text-slate-300" />
          <h1 className="text-xl font-bold text-slate-900">Your cart is empty</h1>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'shop' })}
            className="min-h-[44px] rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Return to Shop
          </button>
        </div>
      </div>
    );
  }

  const fallbackGatewayOptions: GatewayOption[] = [
    {
      id: 'cod',
      method: 'COD',
      label: 'Cash on Delivery (COD)',
      configured: true,
      statusNote: 'Pay cash to the rider upon parcel arrival.',
    },
    {
      id: 'bank_transfer',
      method: 'Bank Transfer',
      label: 'Bank / Raast Transfer',
      configured: true,
      statusNote:
        'Transfer to our Meezan Bank / Raast account and upload your transfer receipt on the next step.',
    },
  ];

  const displayedGateways = gatewayOptions.length > 0 ? gatewayOptions : fallbackGatewayOptions;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white px-5 py-5 sm:px-8">
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Secure Storefront Checkout</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Checkout</h1>
        <p className="mt-1 text-sm text-slate-600">
          Fast Pakistani Cash on Delivery &amp; verified Bank / Raast transfer checkout.
        </p>

        {customer && paymentMethod === 'Bank Transfer' && (
          <div className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-100 pt-4 text-xs sm:grid-cols-3">
            {[
              { step: 1 as const, label: '1. Delivery & Payment' },
              { step: 2 as const, label: '2. Upload Receipt' },
              { step: 3 as const, label: '3. Review & Confirm' },
            ].map((s) => {
              const isCurrent = bankStep === s.step;
              const isDone = bankStep > s.step;
              return (
                <div
                  key={s.step}
                  className={`rounded-lg border px-2.5 py-2 text-center font-semibold transition-colors ${
                    isCurrent
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : isDone
                        ? 'border-emerald-200 bg-emerald-50/40 text-emerald-700'
                        : 'border-slate-200 bg-slate-50 text-slate-400'
                  }`}
                >
                  {s.label}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!customer ? (
        <div className="sp-3d-panel mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Sign In to Complete Checkout</h2>
              <p className="text-xs text-slate-500">
                Your {items.length} cart item(s) remain saved while you sign in or register.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setAuthTab('login')}
              className={`min-h-[40px] rounded-lg py-2 text-xs font-semibold transition-colors ${
                authTab === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('register')}
              className={`min-h-[40px] rounded-lg py-2 text-xs font-semibold transition-colors ${
                authTab === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Create Account
            </button>
          </div>

          {authError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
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
                  className={inputClass}
                />
                <div className="relative mt-1">
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Password"
                    className={`${inputClass} mt-0 pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
                  >
                    {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </>
            ) : (
              <>
                <input
                  type="text"
                  required
                  value={regForm.fullName}
                  onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                  placeholder="Full Name"
                  className={inputClass}
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="email"
                    required
                    value={regForm.email}
                    onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                    placeholder="Email address"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    required
                    value={regForm.phone}
                    onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                    placeholder="+92 300 1234567"
                    className={inputClass}
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="relative mt-1">
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={regForm.password}
                      onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                      placeholder="Password (8+ chars & number)"
                      className={`${inputClass} mt-0 pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((prev) => !prev)}
                      aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
                    >
                      {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <div className="relative mt-1">
                    <input
                      type={showRegConfirmPassword ? 'text' : 'password'}
                      required
                      value={regForm.confirmPassword}
                      onChange={(e) => setRegForm({ ...regForm, confirmPassword: e.target.value })}
                      placeholder="Confirm Password"
                      className={`${inputClass} mt-0 pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegConfirmPassword((prev) => !prev)}
                      aria-label={showRegConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
                    >
                      {showRegConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="min-h-[44px] w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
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
        <form onSubmit={handlePlaceOrderForm} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Main Checkout Column */}
          <div className="lg:col-span-7 space-y-6">
            {/* BANK TRANSFER STEP 2: MANDATORY RECEIPT UPLOAD */}
            {paymentMethod === 'Bank Transfer' && bankStep === 2 ? (
              <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                      Step 2 of 3 · Mandatory Receipt Upload
                    </p>
                    <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                      Upload Your Bank / Raast Transfer Receipt
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBankStep(1)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Details
                  </button>
                </div>

                {/* Bank Account Reminder Box */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      Transfer Payable Amount:{' '}
                      <span className="font-mono text-emerald-700">
                        {formatCurrency(grandTotal, currency)}
                      </span>
                    </span>
                    <span className="font-semibold text-emerald-800">{bankDetails.bankName}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px] text-slate-700">
                    <p>
                      Account Title: <strong className="text-slate-900">{bankDetails.accountTitle}</strong>
                    </p>
                    <p>
                      Account #: <strong className="font-mono text-slate-900">{bankDetails.accountNumber}</strong>
                    </p>
                    <p className="break-all">
                      IBAN: <strong className="font-mono text-slate-900">{bankDetails.iban}</strong>
                    </p>
                    <p>
                      Raast ID: <strong className="font-mono text-slate-900">{bankDetails.raastId}</strong>
                    </p>
                  </div>
                </div>

                {/* Optional Transfer Metadata */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Sender Bank / App (Optional)
                    </label>
                    <select
                      value={senderBank}
                      onChange={(e) => setSenderBank(e.target.value)}
                      className={inputClass}
                    >
                      <option value="Meezan Bank">Meezan Bank</option>
                      <option value="HBL (Habib Bank)">HBL (Habib Bank)</option>
                      <option value="UBL">UBL</option>
                      <option value="Bank Alfalah">Bank Alfalah</option>
                      <option value="MCB Bank">MCB Bank</option>
                      <option value="Allied Bank">Allied Bank</option>
                      <option value="SadaPay">SadaPay</option>
                      <option value="NayaPay">NayaPay</option>
                      <option value="Raast Direct">Raast Direct</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Transaction Reference / TID (Optional)
                    </label>
                    <input
                      type="text"
                      value={bankRefNumber}
                      onChange={(e) => setBankRefNumber(e.target.value)}
                      placeholder="e.g. RAAST-849201 or IBFT Ref"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>

                {/* Mandatory File Upload */}
                <div className="space-y-3">
                  <label className="block text-xs font-bold text-slate-800">
                    Payment Receipt Screenshot or PDF *{' '}
                    <span className="font-normal text-slate-500">(PNG, JPG, WebP, or PDF · Max 5 MB)</span>
                  </label>

                  <input
                    ref={receiptInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={(e) => handleSelectReceiptFile(e.target.files?.[0] || null)}
                    className="sr-only"
                  />

                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleSelectReceiptFile(e.dataTransfer.files?.[0] || null);
                    }}
                    className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
                      uploadedReceipt
                        ? 'border-emerald-400 bg-emerald-50/40'
                        : receiptError
                          ? 'border-red-300 bg-red-50/40'
                          : 'border-slate-300 bg-slate-50/70 hover:border-emerald-400'
                    }`}
                  >
                    {uploadingReceipt ? (
                      <div className="py-4 space-y-2">
                        <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
                        <p className="text-xs font-semibold text-slate-700">
                          Validating &amp; securely uploading payment receipt...
                        </p>
                      </div>
                    ) : uploadedReceipt ? (
                      <div className="space-y-3">
                        <div className="flex flex-col items-center gap-3 sm:flex-row sm:text-left">
                          {receiptPreviewUrl ? (
                            <img
                              src={receiptPreviewUrl}
                              alt="Uploaded payment receipt preview"
                              className="h-24 w-24 shrink-0 rounded-lg border border-emerald-200 object-cover bg-white"
                            />
                          ) : (
                            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-700">
                              <FileText className="h-8 w-8" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                              Receipt Uploaded Successfully
                            </div>
                            <p className="truncate font-mono text-xs font-semibold text-slate-800">
                              {uploadedReceipt.originalFilename}
                            </p>
                            <p className="text-[11px] text-slate-600">
                              {formatBytes(uploadedReceipt.fileSize)} · Status: Pending Store Verification
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => receiptInputRef.current?.click()}
                            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            Replace File
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3 py-2">
                        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-white text-emerald-600 shadow-sm border border-slate-200">
                          <Upload className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            Select or drop your bank transfer screenshot / PDF
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Accepted: PNG, JPG, JPEG, WebP, or PDF up to 5 MB
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => receiptInputRef.current?.click()}
                          className="min-h-[44px] rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Choose Receipt File
                        </button>
                        {selectedReceiptFile && !uploadedReceipt && !uploadingReceipt && (
                          <p className="text-xs text-slate-600">
                            Selected: {selectedReceiptFile.name} ({formatBytes(selectedReceiptFile.size)})
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {receiptError && (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                      {receiptError}
                    </p>
                  )}

                  {!uploadedReceipt && !uploadingReceipt && (
                    <p className="text-xs text-amber-800">
                      You must upload a valid payment receipt before continuing to final order confirmation.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setBankStep(1)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!uploadedReceipt || uploadingReceipt}
                    onClick={handleAdvanceFromBankStep2}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    Continue to Review
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : paymentMethod === 'Bank Transfer' && bankStep === 3 ? (
              /* BANK TRANSFER STEP 3: FINAL REVIEW & CONFIRMATION */
              <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                      Step 3 of 3 · Final Review
                    </p>
                    <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                      Review Order &amp; Payment Receipt
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBankStep(2)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Change Receipt
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-1">
                    <p className="font-bold text-slate-900">Delivery Recipient</p>
                    <p className="font-semibold text-slate-800">{customerName}</p>
                    <p className="text-slate-600">
                      {customerPhone} · {customerEmail}
                    </p>
                    <p className="text-slate-700">
                      {deliveryAddress}, {city}
                      {postalCode ? ` (${postalCode})` : ''}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-1">
                    <p className="font-bold text-slate-900">Payment Method</p>
                    <p className="font-semibold text-emerald-700">Bank / Raast Transfer</p>
                    <p className="text-slate-600">
                      To: {bankDetails.accountTitle} ({bankDetails.bankName})
                    </p>
                    {senderBank && <p className="text-slate-600">Sender Bank: {senderBank}</p>}
                    {bankRefNumber && (
                      <p className="font-mono text-slate-700">Reference: {bankRefNumber}</p>
                    )}
                  </div>
                </div>

                {uploadedReceipt && (
                  <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 sm:flex-row sm:items-center">
                    {receiptPreviewUrl ? (
                      <img
                        src={receiptPreviewUrl}
                        alt="Receipt preview"
                        className="h-20 w-20 shrink-0 rounded-lg border border-emerald-200 object-cover bg-white"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-700">
                        <FileText className="h-7 w-7" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 text-xs space-y-1">
                      <p className="font-bold text-slate-900">Attached Payment Receipt</p>
                      <p className="truncate font-mono text-slate-700">{uploadedReceipt.originalFilename}</p>
                      <p className="text-slate-600">
                        {formatBytes(uploadedReceipt.fileSize)} · Order payment status will be{' '}
                        <strong className="text-amber-800">PENDING VERIFICATION</strong> until confirmed by
                        our store team.
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setBankStep(2)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back to Receipt Upload
                  </button>
                  <button
                    type="submit"
                    disabled={placingOrder || !uploadedReceipt}
                    className="min-h-[44px] rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {placingOrder
                      ? 'Confirming Order...'
                      : `Confirm & Place Order · ${formatCurrency(grandTotal, currency)}`}
                  </button>
                </div>
              </div>
            ) : (
              /* STEP 1 (AND STANDARD CHECKOUT FOR OTHER METHODS) */
              <>
                {addresses.length > 0 && (
                  <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                      Use Saved Address
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {addresses.map((addr) => (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => handleApplyAddress(addr)}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-left text-xs transition-colors hover:border-emerald-500 hover:bg-white"
                        >
                          <span className="font-bold text-slate-900">{addr.label}</span>
                          <span className="ml-1.5 text-slate-500">({addr.city})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                  <h2 className="text-base font-bold text-slate-900">1. Customer &amp; Delivery Address</h2>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Full Name *</label>
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className={inputClass}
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
                        className={inputClass}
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
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700">City *</label>
                      <select
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className={inputClass}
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
                      className={inputClass}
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
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Delivery Instructions
                      </label>
                      <input
                        type="text"
                        value={deliveryInstructions}
                        onChange={(e) => setDeliveryInstructions(e.target.value)}
                        placeholder="Call before arrival, gate color, etc."
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>

                <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900">2. Payment Method</h2>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Secure Payment Verification
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {displayedGateways.map((pm) => {
                      const disabled = !pm.configured;
                      return (
                        <label
                          key={pm.id}
                          className={`rounded-xl border p-4 transition-colors ${
                            disabled
                              ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-65'
                              : paymentMethod === pm.method
                                ? 'cursor-pointer border-emerald-600 bg-emerald-50/60'
                                : 'cursor-pointer border-slate-200 bg-white hover:border-emerald-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="radio"
                                name="paymentMethod"
                                disabled={disabled}
                                checked={paymentMethod === pm.method}
                                onChange={() => {
                                  if (!disabled) {
                                    setPaymentMethod(pm.method);
                                    setBankStep(1);
                                  }
                                }}
                                className="text-emerald-600 shrink-0"
                              />
                              <span className="text-sm font-bold text-slate-900">{pm.label}</span>
                            </div>
                            {disabled && (
                              <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 shrink-0">
                                Disabled
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 pl-6 text-xs text-slate-600">{pm.statusNote}</p>
                        </label>
                      );
                    })}
                  </div>

                  {/* Configured Bank Account Details Panel (No Card Details or Simulation Bypass) */}
                  {paymentMethod === 'Bank Transfer' && (
                    <div className="rounded-xl border border-emerald-200 bg-slate-50 p-4 sm:p-5 space-y-4">
                      <div className="flex items-start gap-3 border-b border-slate-200 pb-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                          <Building2 className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-sm font-bold text-slate-900">
                            Store Bank Account Details · No Card Details Required
                          </p>
                          <p className="text-xs leading-relaxed text-slate-600">
                            {bankDetails.instructions}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                        <div className="rounded-lg border border-slate-200 bg-white p-3">
                          <p className="text-[11px] text-slate-500">Bank Name</p>
                          <p className="mt-0.5 font-bold text-slate-900">{bankDetails.bankName}</p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-3">
                          <p className="text-[11px] text-slate-500">Account Title</p>
                          <p className="mt-0.5 font-bold text-slate-900">{bankDetails.accountTitle}</p>
                        </div>
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3">
                          <div className="min-w-0">
                            <p className="text-[11px] text-slate-500">Account Number</p>
                            <p className="mt-0.5 font-mono font-bold text-slate-900 break-all">
                              {bankDetails.accountNumber}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText('acct', bankDetails.accountNumber, 'Account Number')
                            }
                            aria-label="Copy account number"
                            className="shrink-0 rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-emerald-700"
                          >
                            {copiedField === 'acct' ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3">
                          <div className="min-w-0">
                            <p className="text-[11px] text-slate-500">Raast ID</p>
                            <p className="mt-0.5 font-mono font-bold text-slate-900">
                              {bankDetails.raastId}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyText('raast', bankDetails.raastId, 'Raast ID')}
                            aria-label="Copy Raast ID"
                            className="shrink-0 rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-emerald-700"
                          >
                            {copiedField === 'raast' ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                        <div className="min-w-0">
                          <p className="text-[11px] text-slate-500">IBAN</p>
                          <p className="mt-0.5 font-mono font-bold text-slate-900 break-all">
                            {bankDetails.iban}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyText('iban', bankDetails.iban, 'IBAN')}
                          aria-label="Copy IBAN"
                          className="shrink-0 rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-emerald-700"
                        >
                          {copiedField === 'iban' ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
                        <p className="text-[11px] text-slate-600">
                          Next step: upload a screenshot or PDF of your completed bank transfer receipt.
                        </p>
                        <button
                          type="button"
                          onClick={handleAdvanceFromBankStep1}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 whitespace-nowrap"
                        >
                          Continue to Payment Receipt Upload
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Order Summary Sidebar */}
          <div className="lg:col-span-5">
            <div className="sp-3d-panel lg:sticky lg:top-24 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900">Order Summary ({items.length} items)</h2>

              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                {items.map((item) => (
                  <div key={item.productId} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="min-w-0 pr-3">
                      <p className="truncate font-semibold text-slate-900">{item.name}</p>
                      <p className="text-slate-500 tabular-nums">
                        {item.quantity} × {formatCurrency(item.unitPrice, currency)}
                      </p>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-slate-900 shrink-0">
                      {formatCurrency(item.unitPrice * item.quantity, currency)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex gap-2 border-t border-slate-100 pt-3">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="Promo code (e.g. WELCOME10)"
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs uppercase focus:border-emerald-600 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await applyCoupon(couponInput);
                    if (ok) setCouponInput('');
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                >
                  <Tag className="h-3.5 w-3.5" />
                  Apply
                </button>
              </div>

              {appliedCoupon && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <span className="font-semibold">
                    Coupon {appliedCoupon.code} (-{formatCurrency(discount, currency)})
                  </span>
                  <button type="button" onClick={removeCoupon} className="font-bold hover:underline">
                    Remove
                  </button>
                </div>
              )}

              <div className="space-y-2 border-t border-slate-100 pt-3 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Items Subtotal</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatCurrency(subtotal, currency)}
                  </span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-mono font-semibold tabular-nums">
                      -{formatCurrency(discount, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>Delivery ({city})</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {deliveryFee === 0 ? 'FREE' : formatCurrency(deliveryFee, currency)}
                  </span>
                </div>
                {freeThreshold > 0 && deliveryFee > 0 && (
                  <p className="text-[11px] text-emerald-700">
                    Add {formatCurrency(Math.max(0, freeThreshold - discountedSubtotal), currency)} more for
                    free delivery to {city}.
                  </p>
                )}
                <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-bold text-slate-900">
                  <span>Total Payable</span>
                  <span className="font-mono text-lg tabular-nums text-emerald-700">
                    {formatCurrency(grandTotal, currency)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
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

              {paymentMethod === 'Bank Transfer' ? (
                bankStep === 1 ? (
                  <button
                    type="button"
                    onClick={handleAdvanceFromBankStep1}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-700"
                  >
                    Continue to Payment Receipt Upload
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : bankStep === 2 ? (
                  <button
                    type="button"
                    disabled={!uploadedReceipt || uploadingReceipt}
                    onClick={handleAdvanceFromBankStep2}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    {uploadingReceipt
                      ? 'Uploading Receipt...'
                      : !uploadedReceipt
                        ? 'Upload Receipt to Continue'
                        : 'Continue to Review Order'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={placingOrder || !uploadedReceipt}
                    className="min-h-[46px] w-full rounded-xl bg-emerald-600 py-3.5 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {placingOrder
                      ? 'Placing Order & Attaching Receipt...'
                      : `Confirm & Place Order · ${formatCurrency(grandTotal, currency)}`}
                  </button>
                )
              ) : (
                <button
                  type="submit"
                  disabled={placingOrder}
                  className="min-h-[46px] w-full rounded-xl bg-emerald-600 py-3.5 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                >
                  {placingOrder
                    ? 'Placing Order & Reserving Stock...'
                    : `Confirm Order · ${formatCurrency(grandTotal, currency)}`}
                </button>
              )}
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
