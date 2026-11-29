import React, { useCallback, useEffect, useState } from 'react';
import { Truck } from 'lucide-react';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import type { ShippingSettings } from '../types/index.ts';

export function ShippingSettingsPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    localCity: 'Sahiwal',
    localAreas: '',
    localDeliveryCharge: '100',
    localMinOrderAmount: '500',
    localFreeDeliveryThreshold: '2500',
    localEstimatedTime: 'Same Day (2-4 Hours)',
    nationwideDefaultCharge: '250',
    nationwideFreeThreshold: '5000',
    nationwideEstimatedTime: '2-4 Working Days',
    codEnabled: true,
    storefrontHeadline: '',
    storefrontBannerText: '',
  });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const s = await apiRequest<ShippingSettings>('/api/admin/shipping-settings');
      setForm({
        localCity: s.localCity,
        localAreas: s.localAreas,
        localDeliveryCharge: String(s.localDeliveryCharge),
        localMinOrderAmount: String(s.localMinOrderAmount),
        localFreeDeliveryThreshold: String(s.localFreeDeliveryThreshold),
        localEstimatedTime: s.localEstimatedTime,
        nationwideDefaultCharge: String(s.nationwideDefaultCharge),
        nationwideFreeThreshold: String(s.nationwideFreeThreshold),
        nationwideEstimatedTime: s.nationwideEstimatedTime,
        codEnabled: s.codEnabled,
        storefrontHeadline: s.storefrontHeadline,
        storefrontBannerText: s.storefrontBannerText,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load shipping settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admin/shipping-settings', {
        method: 'PUT',
        body: JSON.stringify({
          localCity: form.localCity.trim(),
          localAreas: form.localAreas.trim(),
          localDeliveryCharge: Number(form.localDeliveryCharge),
          localMinOrderAmount: Number(form.localMinOrderAmount),
          localFreeDeliveryThreshold: Number(form.localFreeDeliveryThreshold),
          localEstimatedTime: form.localEstimatedTime.trim(),
          nationwideDefaultCharge: Number(form.nationwideDefaultCharge),
          nationwideFreeThreshold: Number(form.nationwideFreeThreshold),
          nationwideEstimatedTime: form.nationwideEstimatedTime.trim(),
          codEnabled: form.codEnabled,
          storefrontHeadline: form.storefrontHeadline.trim(),
          storefrontBannerText: form.storefrontBannerText.trim(),
        }),
      });
      showToast('Shipping & COD settings updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save shipping settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <TableSkeleton rows={6} cols={2} />;
  }

  return (
    <form onSubmit={handleSave} className="max-w-4xl space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <Truck className="h-5 w-5 text-emerald-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Local Store Delivery Rules</h2>
            <p className="text-xs text-slate-500">
              Applies to orders within your home store city and surrounding local sectors.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Local Store City</label>
            <input
              type="text"
              required
              value={form.localCity}
              onChange={(e) => setForm({ ...form, localCity: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Local Estimated Time</label>
            <input
              type="text"
              required
              value={form.localEstimatedTime}
              onChange={(e) => setForm({ ...form, localEstimatedTime: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Local Covered Areas</label>
          <input
            type="text"
            required
            value={form.localAreas}
            onChange={(e) => setForm({ ...form, localAreas: e.target.value })}
            className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Local Fee (PKR)</label>
            <input
              type="number"
              min="0"
              required
              value={form.localDeliveryCharge}
              onChange={(e) => setForm({ ...form, localDeliveryCharge: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Min Order Amount (PKR)</label>
            <input
              type="number"
              min="0"
              required
              value={form.localMinOrderAmount}
              onChange={(e) => setForm({ ...form, localMinOrderAmount: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Free Delivery Above (PKR)</label>
            <input
              type="number"
              min="0"
              required
              value={form.localFreeDeliveryThreshold}
              onChange={(e) => setForm({ ...form, localFreeDeliveryThreshold: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <h3 className="text-base font-bold text-slate-900">Nationwide Shipping &amp; Cash on Delivery</h3>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Default Nationwide Fee (PKR)</label>
            <input
              type="number"
              min="0"
              required
              value={form.nationwideDefaultCharge}
              onChange={(e) => setForm({ ...form, nationwideDefaultCharge: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nationwide Free Threshold (PKR)</label>
            <input
              type="number"
              min="0"
              required
              value={form.nationwideFreeThreshold}
              onChange={(e) => setForm({ ...form, nationwideFreeThreshold: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nationwide ETA</label>
            <input
              type="text"
              required
              value={form.nationwideEstimatedTime}
              onChange={(e) => setForm({ ...form, nationwideEstimatedTime: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={form.codEnabled}
            onChange={(e) => setForm({ ...form, codEnabled: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-emerald-600"
          />
          <span className="text-sm font-semibold text-slate-800">
            Enable Cash on Delivery (COD) for Online Storefront Checkout
          </span>
        </label>

        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Storefront Top Banner Text</label>
            <input
              type="text"
              required
              value={form.storefrontBannerText}
              onChange={(e) => setForm({ ...form, storefrontBannerText: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Storefront Hero Headline</label>
            <input
              type="text"
              required
              value={form.storefrontHeadline}
              onChange={(e) => setForm({ ...form, storefrontHeadline: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Shipping Settings'}
          </button>
        </div>
      </div>
    </form>
  );
}
