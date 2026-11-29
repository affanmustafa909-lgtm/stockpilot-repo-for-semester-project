import React, { useCallback, useEffect, useState } from 'react';
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import type { DeliveryZone } from '../types/index.ts';
import { formatCurrency } from '../utils/formatters.ts';

interface ZoneFormState {
  city: string;
  deliveryType: 'local' | 'nationwide';
  deliveryCharge: string;
  freeDeliveryThreshold: string;
  estimatedTime: string;
  courierName: string;
  isActive: boolean;
}

const emptyZone: ZoneFormState = {
  city: '',
  deliveryType: 'nationwide',
  deliveryCharge: '250',
  freeDeliveryThreshold: '4000',
  estimatedTime: '2-3 Working Days',
  courierName: 'TCS / Leopards Courier',
  isActive: true,
};

export function DeliveryZonesPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';

  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DeliveryZone | null>(null);
  const [form, setForm] = useState<ZoneFormState>(emptyZone);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DeliveryZone | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadZones = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<DeliveryZone[]>('/api/admin/delivery-zones');
      setZones(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load delivery zones.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadZones();
  }, [loadZones]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyZone);
    setModalOpen(true);
  };

  const openEdit = (zone: DeliveryZone) => {
    setEditing(zone);
    setForm({
      city: zone.city,
      deliveryType: zone.deliveryType,
      deliveryCharge: String(zone.deliveryCharge),
      freeDeliveryThreshold:
        zone.freeDeliveryThreshold !== null && zone.freeDeliveryThreshold !== undefined
          ? String(zone.freeDeliveryThreshold)
          : '',
      estimatedTime: zone.estimatedTime,
      courierName: zone.courierName,
      isActive: zone.isActive,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        city: form.city.trim(),
        deliveryType: form.deliveryType,
        deliveryCharge: Number(form.deliveryCharge),
        freeDeliveryThreshold: form.freeDeliveryThreshold.trim()
          ? Number(form.freeDeliveryThreshold)
          : null,
        estimatedTime: form.estimatedTime.trim(),
        courierName: form.courierName.trim(),
        isActive: form.isActive,
      };
      if (editing) {
        await apiRequest(`/api/admin/delivery-zones/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast(`Updated delivery zone "${payload.city}".`, 'success');
      } else {
        await apiRequest('/api/admin/delivery-zones', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(`Added delivery zone "${payload.city}".`, 'success');
      }
      setModalOpen(false);
      await loadZones();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save delivery zone.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/admin/delivery-zones/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`Deleted zone "${deleteTarget.city}".`, 'success');
      setDeleteTarget(null);
      await loadZones();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete zone.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Pakistani City Delivery Zones</h2>
          <p className="text-xs text-slate-500">
            Configure local Sahiwal dispatch and nationwide courier delivery fees &amp; free-shipping thresholds.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" />
          Add City Zone
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : zones.length === 0 ? (
          <EmptyState
            icon={<MapPin className="h-6 w-6" />}
            title="No delivery zones configured"
            description="Add Pakistani cities so storefront checkout calculates accurate local and nationwide fees."
            actionLabel="Add City Zone"
            onAction={openCreate}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">City</th>
                  <th className="px-4 py-3">Delivery Type</th>
                  <th className="px-4 py-3 text-right">Delivery Fee</th>
                  <th className="px-4 py-3 text-right">Free Above</th>
                  <th className="px-4 py-3">Courier &amp; ETA</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {zones.map((z) => (
                  <tr key={z.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-semibold text-slate-900">{z.city}</td>
                    <td className="px-4 py-3 capitalize text-slate-700">{z.deliveryType}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      {formatCurrency(z.deliveryCharge, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">
                      {z.freeDeliveryThreshold !== null
                        ? formatCurrency(z.freeDeliveryThreshold, currency)
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-800">{z.courierName}</p>
                      <p className="text-xs text-slate-500">{z.estimatedTime}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold ${
                          z.isActive
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-slate-100 text-slate-500'
                        }`}
                      >
                        {z.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(z)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          aria-label={`Edit ${z.city}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(z)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Delete ${z.city}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Zone · ${editing.city}` : 'Add Delivery Zone'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">City Name *</label>
              <input
                type="text"
                required
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="e.g. Multan"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Delivery Type *</label>
              <select
                value={form.deliveryType}
                onChange={(e) => setForm({ ...form, deliveryType: e.target.value as 'local' | 'nationwide' })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="local">Local Store Rider</option>
                <option value="nationwide">Nationwide Courier</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Delivery Charge (PKR) *</label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={form.deliveryCharge}
                onChange={(e) => setForm({ ...form, deliveryCharge: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Free Delivery Threshold (PKR)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="Optional"
                value={form.freeDeliveryThreshold}
                onChange={(e) => setForm({ ...form, freeDeliveryThreshold: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Courier Name *</label>
              <input
                type="text"
                required
                value={form.courierName}
                onChange={(e) => setForm({ ...form, courierName: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Estimated Delivery Time *</label>
              <input
                type="text"
                required
                value={form.estimatedTime}
                onChange={(e) => setForm({ ...form, estimatedTime: e.target.value })}
                placeholder="Same Day (2-4 Hours)"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600"
            />
            <span className="text-xs font-semibold text-slate-700">Zone Active on Checkout</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Zone' : 'Create Zone'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Delivery Zone"
        description={`Remove "${deleteTarget?.city}" from city delivery zones?`}
        confirmLabel="Delete Zone"
      />
    </div>
  );
}
