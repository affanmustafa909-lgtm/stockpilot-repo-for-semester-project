import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileDown,
  LogOut,
  MapPin,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  User,
  XCircle,
} from 'lucide-react';
import { customerApiRequest, useCustomerAuth } from '../../contexts/CustomerAuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type {
  CustomerAddress,
  OnlineOrderDetail,
  OnlineOrderSummary,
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

export function StoreAccountPage({
  initialTab = 'orders',
  initialOrderId,
  currency = 'PKR',
  onNavigate,
}: StoreAccountPageProps) {
  const { customer, logout, refreshCustomer } = useCustomerAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'orders' | 'addresses' | 'profile'>(initialTab);
  const [orders, setOrders] = useState<OnlineOrderSummary[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<OnlineOrderDetail | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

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

  if (!customer) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <User className="mx-auto h-10 w-10 text-slate-300" />
        <h1 className="text-xl font-bold text-slate-900">Sign In to View Your Account</h1>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'auth', mode: 'login' })}
          className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white"
        >
          Customer Sign In
        </button>
      </div>
    );
  }

  const handleSelectOrder = async (id: string) => {
    try {
      const detail = await customerApiRequest<OnlineOrderDetail>(`/api/customer/orders/${id}`);
      setSelectedOrder(detail);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load order details.', 'error');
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

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Welcome, {customer.fullName}</h1>
          <p className="text-xs text-slate-500">
            {customer.email} · {customer.phone || 'Phone not set'} · {customer.defaultCity}
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            onNavigate({ page: 'home' });
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>

      {/* Account Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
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
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold ${
                tab === t.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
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
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center space-y-3">
                <Package className="mx-auto h-8 w-8 text-slate-300" />
                <p className="text-sm font-semibold text-slate-900">No orders placed yet</p>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'shop' })}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Start Shopping
                </button>
              </div>
            ) : (
              orders.map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => handleSelectOrder(ord.id)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors ${
                    selectedOrder?.id === ord.id
                      ? 'border-emerald-500 bg-emerald-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-slate-900">{ord.orderNumber}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {ord.orderStatus}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                    <span>
                      {ord.city} · {ord.totalUnits || 0} item(s)
                    </span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatCurrency(ord.totalAmount, currency)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {formatDateTime(ord.createdAt, 'DD-MM-YYYY')}
                  </p>
                </button>
              ))
            )}
          </div>

          <div className="lg:col-span-7">
            {selectedOrder ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="font-mono text-base font-bold text-slate-900">
                      Order {selectedOrder.orderNumber}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {selectedOrder.paymentMethod} ({selectedOrder.paymentStatus.toUpperCase()}) ·{' '}
                      {selectedOrder.courierName}
                      {selectedOrder.trackingNumber ? ` · Tracking: ${selectedOrder.trackingNumber}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadOnlineOrderPdf(selectedOrder, currency)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FileDown className="h-3.5 w-3.5 text-emerald-600" />
                    Receipt PDF
                  </button>
                </div>

                {/* Tracking Progress Stepper */}
                {stepIndex >= 0 ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {TRACKING_STEPS.map((st, idx) => {
                      const done = idx <= stepIndex;
                      return (
                        <div
                          key={st}
                          className={`rounded-lg border p-2 text-center text-[11px] font-semibold ${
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
                  <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    <XCircle className="h-4 w-4" />
                    Order Status: {selectedOrder.orderStatus}
                  </div>
                )}

                <div className="divide-y divide-slate-100 border-y border-slate-100">
                  {selectedOrder.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{item.productName}</p>
                        <p className="text-slate-500">
                          {item.quantity} × {formatCurrency(item.unitPrice, currency)}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-slate-900">
                        {formatCurrency(item.lineTotal, currency)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono">{formatCurrency(selectedOrder.subtotal, currency)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Delivery Fee</span>
                    <span className="font-mono">{formatCurrency(selectedOrder.deliveryCharge, currency)}</span>
                  </div>
                  {Number(selectedOrder.discountAmount) > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount</span>
                      <span className="font-mono">
                        -{formatCurrency(selectedOrder.discountAmount, currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 text-sm font-bold text-slate-900">
                    <span>Total Payable</span>
                    <span className="font-mono text-emerald-700">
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
                          className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px]"
                        >
                          <div>
                            <p className="font-semibold text-slate-800">{entry.newStatus}</p>
                            <p className="text-slate-600">{entry.note}</p>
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
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2"
                    >
                      <p className="text-xs font-bold text-slate-800">Need to cancel this order?</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          minLength={3}
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Reason for cancellation..."
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={cancelling}
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {cancelling ? '...' : 'Cancel Order'}
                        </button>
                      </div>
                    </form>
                  )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
                Select an order on the left to view tracking timeline &amp; receipt details.
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'addresses' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAddAddress}
            className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Plus className="h-4 w-4 text-emerald-600" />
              Add Delivery Address
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={addrForm.label}
                onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
                placeholder="Label (Home/Office)"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={addrForm.city}
                onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                placeholder="City"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={addrForm.recipientName}
                onChange={(e) => setAddrForm({ ...addrForm, recipientName: e.target.value })}
                placeholder="Recipient Name"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={addrForm.phone}
                onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })}
                placeholder="+92 300 1234567"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <input
              type="text"
              required
              value={addrForm.addressLine}
              onChange={(e) => setAddrForm({ ...addrForm, addressLine: e.target.value })}
              placeholder="House #, Street, Sector / Mohalla"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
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
              className="w-full rounded-lg bg-emerald-600 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              {savingAddr ? 'Saving...' : 'Save Address'}
            </button>
          </form>

          <div className="lg:col-span-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {addresses.map((addr) => (
              <div key={addr.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    {addr.label} {addr.isDefault ? '· Default' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteAddress(addr.id)}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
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
          className="max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900">Account Details</h2>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Full Name</label>
            <input
              type="text"
              required
              value={profileForm.fullName}
              onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Phone (+92)</label>
            <input
              type="text"
              required
              value={profileForm.phone}
              onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Default Delivery City</label>
            <input
              type="text"
              required
              value={profileForm.defaultCity}
              onChange={(e) => setProfileForm({ ...profileForm, defaultCity: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      )}
    </div>
  );
}
