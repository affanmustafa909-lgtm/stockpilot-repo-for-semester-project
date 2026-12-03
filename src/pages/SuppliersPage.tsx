import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Pencil, Plus, Search, Trash2, Truck } from 'lucide-react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { Pagination } from '../components/ui/Pagination.tsx';
import { SortableHeader } from '../components/ui/SortableHeader.tsx';
import { PaymentStatusBadge } from '../components/ui/StatusBadge.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest, buildQuery, notifyDataChanged } from '../services/apiClient.ts';
import type { PaginatedResponse, Supplier, SupplierDetail } from '../types/index.ts';
import { formatCurrency, formatDate } from '../utils/formatters.ts';

interface SupplierFormState {
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
}

const emptyForm: SupplierFormState = {
  name: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
};

export function SuppliersPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [suppliers, setSuppliers] = useState<PaginatedResponse<Supplier> | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<
    'name' | 'contactPerson' | 'purchaseCount' | 'totalSpend' | 'createdAt'
  >('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [form, setForm] = useState<SupplierFormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  const [detailSupplier, setDetailSupplier] = useState<SupplierDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery({ search, sortBy, sortOrder, page, limit: 12 });
      const data = await apiRequest<PaginatedResponse<Supplier>>(`/api/suppliers${qs}`);
      setSuppliers(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load suppliers.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, sortBy, sortOrder, page, showToast]);

  const handleSort = (
    field: 'name' | 'contactPerson' | 'purchaseCount' | 'totalSpend' | 'createdAt'
  ) => {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder(field === 'name' || field === 'contactPerson' ? 'asc' : 'desc');
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadSuppliers();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadSuppliers]);

  const openCreateModal = () => {
    setEditingSupplier(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEditModal = (sup: Supplier) => {
    setEditingSupplier(sup);
    setForm({
      name: sup.name,
      contactPerson: sup.contactPerson,
      phone: sup.phone,
      email: sup.email,
      address: sup.address || '',
      notes: sup.notes || '',
    });
    setFormOpen(true);
  };

  const openDetailModal = async (id: string) => {
    setDetailLoading(true);
    setDetailSupplier(null);
    try {
      const detail = await apiRequest<SupplierDetail>(`/api/suppliers/${id}`);
      setDetailSupplier(detail);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load supplier details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        contactPerson: form.contactPerson.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        notes: form.notes.trim(),
      };
      if (editingSupplier) {
        await apiRequest(`/api/suppliers/${editingSupplier.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast(`Updated supplier "${payload.name}".`, 'success');
      } else {
        await apiRequest('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(`Added supplier "${payload.name}".`, 'success');
      }
      setFormOpen(false);
      notifyDataChanged();
      await loadSuppliers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save supplier.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiRequest(`/api/suppliers/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`Deleted supplier "${deleteTarget.name}".`, 'success');
      setDeleteTarget(null);
      notifyDataChanged();
      if (suppliers && suppliers.items.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await loadSuppliers();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete supplier.';
      setDeleteError(msg);
      showToast(msg, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full min-w-0 sm:min-w-[240px] sm:flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search supplier name, contact, email..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Add Supplier
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : !suppliers || suppliers.items.length === 0 ? (
          <EmptyState
            icon={<Truck className="h-6 w-6" />}
            title="No suppliers found"
            description="Register your wholesale vendors and distributors to track purchase orders and restocks."
            actionLabel="Add First Supplier"
            onAction={openCreateModal}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">
                      <SortableHeader
                        label="Supplier Name"
                        field="name"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3">
                      <SortableHeader
                        label="Contact Person"
                        field="contactPerson"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3">Phone & Email</th>
                    <th className="px-4 py-3 text-right">
                      <SortableHeader
                        label="Orders"
                        field="purchaseCount"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                        align="right"
                      />
                    </th>
                    <th className="px-4 py-3 text-right">
                      <SortableHeader
                        label="Total Spend"
                        field="totalSpend"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                        align="right"
                      />
                    </th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {suppliers.items.map((sup) => (
                    <tr key={sup.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{sup.name}</p>
                        <p className="text-xs text-slate-500 truncate max-w-xs">
                          {sup.address || 'No address listed'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">{sup.contactPerson}</td>
                      <td className="px-4 py-3.5">
                        <p className="font-mono text-xs text-slate-800">{sup.phone}</p>
                        <p className="text-xs text-slate-500">{sup.email}</p>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-800">
                        {sup.purchaseCount ?? 0}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(sup.totalSpend || 0, currency)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetailModal(sup.id)}
                            title="View supplier details and history"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(sup)}
                            title="Edit supplier"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(sup);
                            }}
                            title="Delete supplier"
                            aria-label={`Delete ${sup.name}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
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
            <Pagination
              page={suppliers.page}
              totalPages={suppliers.totalPages}
              total={suppliers.total}
              limit={suppliers.limit}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Add / Edit Supplier Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Supplier Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Sahiwal Wholesale Traders"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Contact Person *</label>
              <input
                type="text"
                required
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                placeholder="e.g. Tariq Mahmood"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Phone *</label>
              <input
                type="text"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+92 300 1234567"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="orders@supplier.pk"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Ghallah Mandi, Sahiwal"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Payment terms, delivery schedule, minimum order..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingSupplier ? 'Save Changes' : 'Add Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Supplier Details & Purchase History Modal */}
      <Modal
        open={detailLoading || Boolean(detailSupplier)}
        onClose={() => {
          setDetailSupplier(null);
          setDetailLoading(false);
        }}
        title={detailSupplier ? detailSupplier.name : 'Loading Supplier...'}
        subtitle={
          detailSupplier
            ? `${detailSupplier.contactPerson} · ${detailSupplier.phone} · ${detailSupplier.email}`
            : undefined
        }
        maxWidth="2xl"
      >
        {detailLoading || !detailSupplier ? (
          <TableSkeleton rows={4} cols={4} />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 text-sm">
              <div>
                <p className="text-xs font-semibold text-slate-500">Address</p>
                <p className="mt-1 text-slate-800">{detailSupplier.address || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">Notes</p>
                <p className="mt-1 text-slate-800">{detailSupplier.notes || '—'}</p>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900">Purchase History</h3>
              {detailSupplier.purchases.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  No purchase orders placed with this supplier yet.
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="px-4 py-2.5">PO Number</th>
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detailSupplier.purchases.map((po) => (
                        <tr key={po.id}>
                          <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                            {po.purchaseNumber}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {formatDate(po.purchaseDate, dateFormat)}
                          </td>
                          <td className="px-4 py-2.5">
                            <PaymentStatusBadge status={po.paymentStatus} />
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatCurrency(po.totalAmount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={handleDelete}
        loading={deleting}
        error={deleteError}
        title="Delete Supplier"
        description={
          deleteTarget && (deleteTarget.purchaseCount || 0) > 0
            ? `"${deleteTarget.name}" has ${deleteTarget.purchaseCount} purchase order(s) on record. Deletion is blocked to preserve accounting history.`
            : `Are you sure you want to delete "${deleteTarget?.name}"?`
        }
        confirmLabel="Delete Supplier"
      />
    </div>
  );
}
