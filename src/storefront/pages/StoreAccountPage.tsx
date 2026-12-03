import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileDown,
  FileText,
  LogOut,
  MapPin,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  Upload,
  User,
  X,
  XCircle,
} from 'lucide-react';
import {
  customerApiRequest,
  fetchCustomerReceiptBlob,
  uploadCustomerPaymentReceipt,
  useCustomerAuth,
} from '../../contexts/CustomerAuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type {
  CustomerAddress,
  OnlineOrderDetail,
  OnlineOrderSummary,
  OnlinePaymentStatus,
  PaymentReceiptSummary,
  StoreRoute,
} from '../../types/index.ts';
import { formatCurrency, formatDateTime } from '../../utils/formatters.ts';
import { downloadOnlineOrderPdf } from '../../utils/invoicePdf.ts';

interface StoreAccountPageProps {
  initialTab?: 'orders' | 'profile' | 'addresses';
  initialOrderId?: string;
  currency?: string;
  onNavigate: (route: StoreRoute) => void;
}

const TRACKING_STEPS = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Delivered'];

function formatPaymentStatusBadge(status: OnlinePaymentStatus | string): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'paid':
      return { label: 'PAID', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
    case 'PENDING_VERIFICATION':
      return {
        label: 'PENDING VERIFICATION',
        className: 'border-amber-200 bg-amber-50 text-amber-800',
      };
    case 'rejected':
      return { label: 'RECEIPT REJECTED', className: 'border-red-200 bg-red-50 text-red-700' };
    case 'refunded':
      return { label: 'REFUNDED', className: 'border-slate-200 bg-slate-100 text-slate-600' };
    default:
      return { label: 'UNPAID', className: 'border-slate-200 bg-slate-50 text-slate-700' };
  }
}

export function StoreAccountPage({
  initialTab = 'orders',
  initialOrderId,
  currency = 'PKR',
  onNavigate,
}: StoreAccountPageProps) {
  const { customer, loading: authLoading, logout, refreshCustomer } = useCustomerAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'orders' | 'addresses' | 'profile'>(initialTab);
  const [orders, setOrders] = useState<OnlineOrderSummary[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<OnlineOrderDetail | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Receipt preview & re-upload state
  const [previewReceipt, setPreviewReceipt] = useState<PaymentReceiptSummary | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [reuploadFile, setReuploadFile] = useState<File | null>(null);
  const [reuploadBank, setReuploadBank] = useState('Meezan Bank');
  const [reuploadRef, setReuploadRef] = useState('');
  const [reuploading, setReuploading] = useState(false);

  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [addrForm, setAddrForm] = useState({
    label: 'Home',
    recipientName: '',
    phone: '+92 ',
    city: 'Sahiwal',
    addressLine: '',
    postalCode: '',
    deliveryInstructions: '',
    isDefault: true,
  });
  const [savingAddr, setSavingAddr] = useState(false);

  const [profileForm, setProfileForm] = useState({
    fullName: '',
    phone: '',
    defaultCity: 'Sahiwal',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) {
        URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  useEffect(() => {
    if (customer) {
      setProfileForm({
        fullName: customer.fullName,
        phone: customer.phone || '+92 ',
        defaultCity: customer.defaultCity || 'Sahiwal',
      });
      setAddrForm((prev) => ({
        ...prev,
        recipientName: prev.recipientName || customer.fullName,
        phone: prev.phone !== '+92 ' ? prev.phone : customer.phone || '+92 ',
        city: customer.defaultCity || 'Sahiwal',
      }));
    }
  }, [customer]);

  const loadOrders = useCallback(async () => {
    try {
      const data = await customerApiRequest<OnlineOrderSummary[]>('/api/customer/orders');
      setOrders(data);
      const targetId = initialOrderId || data[0]?.id;
      if (targetId) {
        const detail = await customerApiRequest<OnlineOrderDetail>(`/api/customer/orders/${targetId}`);
        setSelectedOrder(detail);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load orders.', 'error');
    }
  }, [initialOrderId, showToast]);

  const loadAddresses = useCallback(async () => {
    try {
      const data = await customerApiRequest<CustomerAddress[]>('/api/customer/addresses');
      setAddresses(data);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    if (!customer) return;
    loadOrders();
    loadAddresses();
  }, [customer, loadOrders, loadAddresses]);

  const closePreview = () => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
    }
    setPreviewBlobUrl(null);
    setPreviewReceipt(null);
  };

  const handlePreviewReceipt = async (receipt: PaymentReceiptSummary) => {
    setLoadingPreview(true);
    setPreviewReceipt(receipt);
    try {
      const blob = await fetchCustomerReceiptBlob(receipt.fileUrl);
      if (previewBlobUrl) {
        URL.revokeObjectURL(previewBlobUrl);
      }
      setPreviewBlobUrl(URL.createObjectURL(blob));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load receipt file.', 'error');
      setPreviewReceipt(null);
    } finally {
      setLoadingPreview(false);
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-8 space-y-3">
          <div className="mx-auto h-10 w-10 animate-pulse rounded-full bg-emerald-100" />
          <p className="text-sm font-semibold text-slate-700">Restoring your customer session...</p>
        </div>
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-8 space-y-4">
          <User className="mx-auto h-10 w-10 text-slate-300" />
          <h1 className="text-xl font-bold text-slate-900">Sign In to View Your Account</h1>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'auth', mode: 'login' })}
            className="min-h-[44px] rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Customer Sign In
          </button>
        </div>
      </div>
    );
  }

  const handleSelectOrder = async (id: string) => {
    closePreview();
    setReuploadFile(null);
    setReuploadRef('');
    try {
      const detail = await customerApiRequest<OnlineOrderDetail>(`/api/customer/orders/${id}`);
      setSelectedOrder(detail);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load order details.', 'error');
    }
  };

  const handleReuploadCorrectedReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    if (!reuploadFile) {
      showToast('Please select a corrected receipt image or PDF to upload.', 'error');
      return;
    }
    setReuploading(true);
    try {
      await uploadCustomerPaymentReceipt(
        reuploadFile,
        {
          senderBank: reuploadBank.trim(),
          transactionReference: reuploadRef.trim(),
        },
        selectedOrder.id
      );
      showToast('Corrected receipt uploaded and submitted for store verification.', 'success');
      setReuploadFile(null);
      setReuploadRef('');
      await handleSelectOrder(selectedOrder.id);
      await loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not upload receipt.', 'error');
    } finally {
      setReuploading(false);
    }
  };

  const handleCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setCancelling(true);
    try {
      await customerApiRequest(`/api/customer/orders/${selectedOrder.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      showToast('Order cancellation submitted.', 'success');
      setCancelReason('');
      await loadOrders();
      await handleSelectOrder(selectedOrder.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel order.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAddr(true);
    try {
      await customerApiRequest('/api/customer/addresses', {
        method: 'POST',
        body: JSON.stringify(addrForm),
      });
      showToast('Delivery address saved.', 'success');
      setAddrForm({
        label: 'Home',
        recipientName: customer.fullName,
        phone: customer.phone || '+92 ',
        city: customer.defaultCity || 'Sahiwal',
        addressLine: '',
        postalCode: '',
        deliveryInstructions: '',
        isDefault: false,
      });
      await loadAddresses();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save address.', 'error');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      await customerApiRequest(`/api/customer/addresses/${id}`, { method: 'DELETE' });
      showToast('Address removed.', 'success');
      await loadAddresses();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete address.', 'error');
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await customerApiRequest('/api/customer/profile', {
        method: 'PUT',
        body: JSON.stringify(profileForm),
      });
      await refreshCustomer();
      showToast('Profile details updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const stepIndex = selectedOrder ? TRACKING_STEPS.indexOf(selectedOrder.orderStatus) : -1;
  const inputClass =
    'w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-emerald-600 focus:bg-white focus:outline-none';

  const receipts = selectedOrder?.paymentReceipts || [];
  const latestReceipt = receipts[0] || null;
  const canReuploadCorrectedReceipt =
    selectedOrder &&
    selectedOrder.paymentMethod === 'Bank Transfer' &&
    selectedOrder.paymentStatus === 'rejected' &&
    !receipts.some((r) => r.verificationStatus === 'PENDING_VERIFICATION');

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white px-5 py-6 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Customer Account</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl break-words">
              Welcome, {customer.fullName}
            </h1>
            <p className="mt-1 text-xs text-slate-600 break-words">
              {customer.email} · {customer.phone || 'Phone not set'} · {customer.defaultCity}
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await logout();
              onNavigate({ page: 'home' });
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-red-600 transition-colors hover:border-red-200 hover:bg-red-50 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Account Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1.5 sm:inline-flex">
        {(
          [
            { id: 'orders', label: 'My Orders & Tracking', icon: ShoppingBag },
            { id: 'addresses', label: 'Saved Addresses', icon: MapPin },
            { id: 'profile', label: 'Profile Settings', icon: User },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:flex-none ${
                tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'orders' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            {orders.length === 0 ? (
              <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
                <Package className="mx-auto h-9 w-9 text-slate-300" />
                <p className="text-sm font-semibold text-slate-900">No orders placed yet</p>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'shop' })}
                  className="min-h-[44px] rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Start Shopping
                </button>
              </div>
            ) : (
              orders.map((ord) => {
                const payBadge = formatPaymentStatusBadge(ord.paymentStatus);
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => handleSelectOrder(ord.id)}
                    className={`sp-3d-card w-full rounded-2xl border p-4 text-left ${
                      selectedOrder?.id === ord.id
                        ? 'border-emerald-600 bg-emerald-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">{ord.orderNumber}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-bold ${payBadge.className}`}
                        >
                          {payBadge.label}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {ord.orderStatus}
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                      <span>
                        {ord.city} · {ord.totalUnits || 0} item(s)
                      </span>
                      <span className="font-mono font-bold tabular-nums text-slate-900">
                        {formatCurrency(ord.totalAmount, currency)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {formatDateTime(ord.createdAt, 'DD-MM-YYYY')}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-7">
            {selectedOrder ? (
              <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-mono text-base font-bold text-slate-900">
                        Order {selectedOrder.orderNumber}
                      </h2>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                          formatPaymentStatusBadge(selectedOrder.paymentStatus).className
                        }`}
                      >
                        {formatPaymentStatusBadge(selectedOrder.paymentStatus).label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {selectedOrder.paymentMethod} · {selectedOrder.courierName}
                      {selectedOrder.trackingNumber ? ` · Tracking: ${selectedOrder.trackingNumber}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadOnlineOrderPdf(selectedOrder, currency)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-300 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <FileDown className="h-3.5 w-3.5 text-emerald-600" />
                    Receipt PDF
                  </button>
                </div>

                {/* Tracking Progress Stepper */}
                {stepIndex >= 0 ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
                    {TRACKING_STEPS.map((st, idx) => {
                      const done = idx <= stepIndex;
                      return (
                        <div
                          key={st}
                          className={`rounded-xl border p-2.5 text-center text-[11px] font-semibold transition-colors ${
                            done
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-slate-50 text-slate-400'
                          }`}
                        >
                          <CheckCircle2
                            className={`mx-auto mb-1 h-3.5 w-3.5 ${
                              done ? 'text-emerald-600' : 'text-slate-300'
                            }`}
                          />
                          {st}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    <XCircle className="h-4 w-4 shrink-0" />
                    Order Status: {selectedOrder.orderStatus}
                  </div>
                )}

                {/* Bank Transfer Receipt Verification & Re-upload */}
                {(selectedOrder.paymentMethod === 'Bank Transfer' || receipts.length > 0) && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900">
                        Bank Transfer Payment Verification
                      </p>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                          formatPaymentStatusBadge(selectedOrder.paymentStatus).className
                        }`}
                      >
                        {formatPaymentStatusBadge(selectedOrder.paymentStatus).label}
                      </span>
                    </div>

                    {selectedOrder.paymentStatus === 'rejected' && latestReceipt?.rejectionReason && (
                      <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                        <div>
                          <p className="font-bold">Payment Receipt Rejected</p>
                          <p className="mt-0.5">Reason: {latestReceipt.rejectionReason}</p>
                        </div>
                      </div>
                    )}

                    {receipts.length > 0 && (
                      <div className="space-y-2">
                        {receipts.map((rec) => (
                          <div
                            key={rec.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="truncate font-mono font-semibold text-slate-900">
                                {rec.originalFilename}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {rec.senderBank ? `${rec.senderBank} · ` : ''}
                                {rec.transactionReference ? `Ref: ${rec.transactionReference} · ` : ''}
                                Uploaded {formatDateTime(rec.uploadedAt, 'DD-MM-YYYY')}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                                  rec.verificationStatus === 'APPROVED'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : rec.verificationStatus === 'REJECTED'
                                      ? 'border-red-200 bg-red-50 text-red-700'
                                      : 'border-amber-200 bg-amber-50 text-amber-800'
                                }`}
                              >
                                {rec.verificationStatus.replace(/_/g, ' ')}
                              </span>
                              <button
                                type="button"
                                onClick={() => handlePreviewReceipt(rec)}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Eye className="h-3.5 w-3.5 text-emerald-600" />
                                Preview
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {canReuploadCorrectedReceipt && (
                      <form
                        onSubmit={handleReuploadCorrectedReceipt}
                        className="rounded-lg border border-emerald-200 bg-white p-3.5 space-y-3"
                      >
                        <p className="text-xs font-bold text-slate-900">
                          Upload Corrected Payment Receipt
                        </p>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <input
                            type="text"
                            value={reuploadBank}
                            onChange={(e) => setReuploadBank(e.target.value)}
                            placeholder="Sender Bank (e.g. Meezan Bank)"
                            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-emerald-600 focus:bg-white focus:outline-none"
                          />
                          <input
                            type="text"
                            value={reuploadRef}
                            onChange={(e) => setReuploadRef(e.target.value)}
                            placeholder="Transaction Ref / TID (Optional)"
                            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs focus:border-emerald-600 focus:bg-white focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,application/pdf"
                            onChange={(e) => setReuploadFile(e.target.files?.[0] || null)}
                            className="min-w-0 flex-1 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700"
                          />
                          <button
                            type="submit"
                            disabled={reuploading || !reuploadFile}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            {reuploading ? 'Uploading...' : 'Submit Corrected Receipt'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                <div className="divide-y divide-slate-100 border-y border-slate-100">
                  {selectedOrder.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-2.5 text-xs gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 break-words">{item.productName}</p>
                        <p className="text-slate-500 tabular-nums">
                          {item.quantity} × {formatCurrency(item.unitPrice, currency)}
                        </p>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-slate-900 shrink-0">
                        {formatCurrency(item.lineTotal, currency)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatCurrency(selectedOrder.subtotal, currency)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Delivery Fee</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(selectedOrder.deliveryCharge, currency)}
                    </span>
                  </div>
                  {Number(selectedOrder.discountAmount) > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount</span>
                      <span className="font-mono tabular-nums">
                        -{formatCurrency(selectedOrder.discountAmount, currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 text-sm font-bold text-slate-900">
                    <span>Total Payable</span>
                    <span className="font-mono tabular-nums text-emerald-700">
                      {formatCurrency(selectedOrder.totalAmount, currency)}
                    </span>
                  </div>
                </div>

                {selectedOrder.history && selectedOrder.history.length > 0 && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <p className="text-xs font-bold text-slate-800">Order Activity Timeline</p>
                    <div className="space-y-2">
                      {selectedOrder.history.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px]"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800">{entry.newStatus}</p>
                            <p className="text-slate-600 break-words">{entry.note}</p>
                          </div>
                          <span className="shrink-0 text-slate-400">
                            {formatDateTime(entry.createdAt, 'DD-MM-YYYY')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(selectedOrder.orderStatus === 'Pending' ||
                  selectedOrder.orderStatus === 'Confirmed') &&
                  !selectedOrder.cancellationRequested && (
                    <form
                      onSubmit={handleCancelOrder}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2"
                    >
                      <p className="text-xs font-bold text-slate-800">Need to cancel this order?</p>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          required
                          minLength={3}
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Reason for cancellation..."
                          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={cancelling}
                          className="min-h-[40px] rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
                        >
                          {cancelling ? '...' : 'Cancel Order'}
                        </button>
                      </div>
                    </form>
                  )}
              </div>
            ) : (
              <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                Select an order on the left to view tracking timeline &amp; receipt details.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Authenticated Receipt Preview Modal */}
      {previewReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={closePreview}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-bold text-slate-900">
                  {previewReceipt.originalFilename}
                </p>
                <p className="text-[11px] text-slate-500">
                  {previewReceipt.senderBank ? `${previewReceipt.senderBank} · ` : ''}
                  {previewReceipt.verificationStatus.replace(/_/g, ' ')}
                </p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                aria-label="Close receipt preview"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {loadingPreview ? (
              <div className="flex h-64 items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
              </div>
            ) : previewBlobUrl ? (
              previewReceipt.mimeType === 'application/pdf' ? (
                <div className="space-y-3">
                  <iframe
                    src={previewBlobUrl}
                    title={previewReceipt.originalFilename}
                    className="h-[60vh] w-full rounded-xl border border-slate-200"
                  />
                  <div className="flex justify-end">
                    <a
                      href={previewBlobUrl}
                      download={previewReceipt.originalFilename}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <FileText className="h-4 w-4" />
                      Download PDF Receipt
                    </a>
                  </div>
                </div>
              ) : (
                <div className="flex max-h-[70vh] items-center justify-center overflow-auto rounded-xl bg-slate-100 p-2">
                  <img
                    src={previewBlobUrl}
                    alt={previewReceipt.originalFilename}
                    className="max-h-[65vh] w-auto rounded-lg object-contain"
                  />
                </div>
              )
            ) : null}
          </div>
        </div>
      )}

      {tab === 'addresses' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAddAddress}
            className="sp-3d-panel lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3"
          >
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Plus className="h-4 w-4 text-emerald-600" />
              Add Delivery Address
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={addrForm.label}
                onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
                placeholder="Label (Home/Office)"
                className={inputClass}
              />
              <input
                type="text"
                required
                value={addrForm.city}
                onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                placeholder="City"
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={addrForm.recipientName}
                onChange={(e) => setAddrForm({ ...addrForm, recipientName: e.target.value })}
                placeholder="Recipient Name"
                className={inputClass}
              />
              <input
                type="text"
                required
                value={addrForm.phone}
                onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })}
                placeholder="+92 300 1234567"
                className={inputClass}
              />
            </div>
            <input
              type="text"
              required
              value={addrForm.addressLine}
              onChange={(e) => setAddrForm({ ...addrForm, addressLine: e.target.value })}
              placeholder="House #, Street, Sector / Mohalla"
              className={inputClass}
            />
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={addrForm.isDefault}
                onChange={(e) => setAddrForm({ ...addrForm, isDefault: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              Set as Default Address
            </label>
            <button
              type="submit"
              disabled={savingAddr}
              className="min-h-[44px] w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              {savingAddr ? 'Saving...' : 'Save Address'}
            </button>
          </form>

          <div className="lg:col-span-7 grid grid-cols-1 gap-4 sm:grid-cols-2 self-start">
            {addresses.map((addr) => (
              <div
                key={addr.id}
                className="sp-3d-card rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    {addr.label} {addr.isDefault ? '· Default' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteAddress(addr.id)}
                    className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                    aria-label="Delete address"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="font-semibold text-slate-800">
                  {addr.recipientName} · {addr.phone}
                </p>
                <p className="text-slate-600">
                  {addr.addressLine}, {addr.city}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <form
          onSubmit={handleUpdateProfile}
          className="sp-3d-panel max-w-lg rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900">Account Details</h2>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Full Name</label>
            <input
              type="text"
              required
              value={profileForm.fullName}
              onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
              className={`mt-1 ${inputClass}`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Phone (+92)</label>
            <input
              type="text"
              required
              value={profileForm.phone}
              onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
              className={`mt-1 ${inputClass}`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Default Delivery City</label>
            <input
              type="text"
              required
              value={profileForm.defaultCity}
              onChange={(e) => setProfileForm({ ...profileForm, defaultCity: e.target.value })}
              className={`mt-1 ${inputClass}`}
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[44px] rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      )}
    </div>
  );
}
