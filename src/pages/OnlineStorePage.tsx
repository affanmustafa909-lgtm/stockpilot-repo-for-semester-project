import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Eye,
  PackageCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Users,
} from 'lucide-react';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import type { NavPage, ShippingSettings } from '../types/index.ts';
import { formatCurrency, formatDateTime } from '../utils/formatters.ts';

interface StoreOverviewResponse {
  metrics: {
    totalSkus: number;
    publishedOnline: number;
    hiddenFromStore: number;
    inactiveProducts: number;
    featuredProducts: number;
    totalOnlineOrders: number;
    pendingOnlineOrders: number;
    cancellationRequests: number;
    onlineRevenue: number;
    totalCustomers: number;
    totalSubscribers: number;
    activeCoupons: number;
  };
  recentOnlineOrders: Array<{
    id: string;
    orderNumber: string;
    customerName: string;
    city: string;
    totalAmount: string;
    orderStatus: string;
    paymentStatus: string;
    createdAt: string;
  }>;
}

interface OnlineStorePageProps {
  onNavigate: (page: NavPage) => void;
  onOpenStorefront?: () => void;
}

export function OnlineStorePage({ onNavigate, onOpenStorefront }: OnlineStorePageProps) {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [overview, setOverview] = useState<StoreOverviewResponse | null>(null);
  const [settings, setSettings] = useState<ShippingSettings | null>(null);
  const [headline, setHeadline] = useState('');
  const [bannerText, setBannerText] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingBanner, setSavingBanner] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, ship] = await Promise.all([
        apiRequest<StoreOverviewResponse>('/api/admin/store-overview'),
        apiRequest<ShippingSettings>('/api/admin/shipping-settings'),
      ]);
      setOverview(ov);
      setSettings(ship);
      setHeadline(ship.storefrontHeadline || '');
      setBannerText(ship.storefrontBannerText || '');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load online store overview.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveMessaging = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingBanner(true);
    try {
      const updated = await apiRequest<ShippingSettings>('/api/admin/shipping-settings', {
        method: 'PUT',
        body: JSON.stringify({
          localCity: settings.localCity,
          localAreas: settings.localAreas,
          localDeliveryCharge: Number(settings.localDeliveryCharge),
          localMinOrderAmount: Number(settings.localMinOrderAmount),
          localFreeDeliveryThreshold: Number(settings.localFreeDeliveryThreshold),
          localEstimatedTime: settings.localEstimatedTime,
          nationwideDefaultCharge: Number(settings.nationwideDefaultCharge),
          nationwideFreeThreshold: Number(settings.nationwideFreeThreshold),
          nationwideEstimatedTime: settings.nationwideEstimatedTime,
          codEnabled: settings.codEnabled,
          storefrontHeadline: headline.trim(),
          storefrontBannerText: bannerText.trim(),
        }),
      });
      setSettings(updated);
      showToast('Storefront headline & announcement banner updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update storefront text.', 'error');
    } finally {
      setSavingBanner(false);
    }
  };

  if (loading) {
    return <TableSkeleton rows={6} cols={4} />;
  }

  const m = overview?.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">Pakistani Customer E-Commerce Storefront</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Synced directly with your PostgreSQL product catalog and real-time inventory ledger.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('online-orders')}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Manage Orders
          </button>
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Catalog Visibility
          </button>
          {onOpenStorefront && (
            <button
              type="button"
              onClick={onOpenStorefront}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <ExternalLink className="h-4 w-4" />
              Open Storefront
            </button>
          )}
        </div>
      </div>

      {/* Storefront KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Online Revenue</span>
            <ShoppingBag className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {formatCurrency(m?.onlineRevenue || 0, currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{m?.totalOnlineOrders || 0} total orders</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Pending Dispatch</span>
            <AlertCircle className={`h-4 w-4 ${m?.pendingOnlineOrders ? 'text-amber-600' : 'text-slate-400'}`} />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {m?.pendingOnlineOrders || 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {m?.cancellationRequests
              ? `${m.cancellationRequests} cancellation request(s)`
              : 'No cancellation requests'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Published SKUs</span>
            <PackageCheck className="h-4 w-4 text-slate-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {m?.publishedOnline || 0} / {m?.totalSkus || 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {m?.featuredProducts || 0} featured · {m?.hiddenFromStore || 0} hidden
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Registered Customers</span>
            <Users className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {m?.totalCustomers || 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {m?.activeCoupons || 0} active coupons · {m?.totalSubscribers || 0} subscribers
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Storefront Banner & Headline Editor */}
        <form
          onSubmit={handleSaveMessaging}
          className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">Storefront Messaging</h3>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Top Announcement Banner</label>
            <input
              type="text"
              required
              value={bannerText}
              onChange={(e) => setBannerText(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Hero Headline</label>
            <textarea
              rows={3}
              required
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => onNavigate('shipping-settings')}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              All Shipping &amp; COD Rules →
            </button>
            <button
              type="submit"
              disabled={savingBanner}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingBanner ? 'Saving...' : 'Save Banner'}
            </button>
          </div>
        </form>

        {/* Recent Online Orders */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h3 className="text-sm font-bold text-slate-900">Latest Online Orders</h3>
            <button
              type="button"
              onClick={() => onNavigate('online-orders')}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              View All Orders →
            </button>
          </div>
          {!overview?.recentOnlineOrders.length ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No online orders placed yet. Orders from the customer storefront will appear here in real time.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-2.5">Order #</th>
                    <th className="px-4 py-2.5">Customer &amp; City</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.recentOnlineOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900">
                        {ord.orderNumber}
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-900">{ord.customerName}</p>
                        <p className="text-xs text-slate-500">{ord.city}</p>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(ord.totalAmount, currency)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                          {ord.orderStatus}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-500">
                        {formatDateTime(ord.createdAt, dateFormat)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Quick Shortcuts */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('delivery')}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-emerald-300"
        >
          <div>
            <p className="text-sm font-bold text-slate-900">Pakistani City Delivery Zones</p>
            <p className="text-xs text-slate-500">Configure charges &amp; couriers for Sahiwal, Lahore, Karachi &amp; more</p>
          </div>
          <Eye className="h-4 w-4 text-emerald-600 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('coupons')}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-emerald-300"
        >
          <div>
            <p className="text-sm font-bold text-slate-900">Promotions &amp; Coupons</p>
            <p className="text-xs text-slate-500">Manage percentage &amp; flat PKR discount codes</p>
          </div>
          <Tag className="h-4 w-4 text-emerald-600 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-emerald-300"
        >
          <div>
            <p className="text-sm font-bold text-slate-900">Customer Directory</p>
            <p className="text-xs text-slate-500">Inspect registered customer accounts, addresses &amp; order value</p>
          </div>
          <Users className="h-4 w-4 text-emerald-600 shrink-0" />
        </button>
      </div>
    </div>
  );
}
