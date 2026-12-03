import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Pencil, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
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
import type {
  PaginatedResponse,
  Product,
  PurchaseDetail,
  PurchaseSummary,
  Supplier,
} from '../types/index.ts';
import { formatCurrency, formatDate, toDateInputValue } from '../utils/formatters.ts';

interface PurchaseLineDraft {
  productId: string;
  quantity: string;
  unitCost: string;
}

export function PurchasesPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [purchases, setPurchases] = useState<PaginatedResponse<PurchaseSummary> | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState<
    'purchaseNumber' | 'supplierName' | 'purchaseDate' | 'totalAmount' | 'paymentStatus' | 'createdAt'
  >('purchaseDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(toDateInputValue());
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'pending' | 'partial'>('paid');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PurchaseLineDraft[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [detailPurchase, setDetailPurchase] = useState<PurchaseDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [editTarget, setEditTarget] = useState<PurchaseSummary | null>(null);
  const [editStatus, setEditStatus] = useState<'paid' | 'pending' | 'partial'>('paid');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<PurchaseSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadReferenceData = useCallback(async () => {
    try {
      const [supRes, catRes] = await Promise.all([
        apiRequest<PaginatedResponse<Supplier>>('/api/suppliers?limit=100'),
        apiRequest<Product[]>('/api/products/catalog'),
      ]);
      setSuppliers(supRes.items);
      setCatalog(catRes);
    } catch {
      // Handled when modal opens
    }
  }, []);

  const loadPurchases = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery({
        search,
        supplierId: supplierFilter,
        paymentStatus: statusFilter,
        from: fromDate,
        to: toDate,
        sortBy,
        sortOrder,
        page,
        limit: 12,
      });
      const data = await apiRequest<PaginatedResponse<PurchaseSummary>>(`/api/purchases${qs}`);
      setPurchases(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load purchases.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, supplierFilter, statusFilter, fromDate, toDate, sortBy, sortOrder, page, showToast]);

  const handleSort = (
    field:
      | 'purchaseNumber'
      | 'supplierName'
      | 'purchaseDate'
      | 'totalAmount'
      | 'paymentStatus'
      | 'createdAt'
  ) => {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder(field === 'supplierName' || field === 'purchaseNumber' ? 'asc' : 'desc');
    }
  };

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadPurchases();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadPurchases]);

  const openCreateModal = () => {
    const firstProd = catalog[0];
    setSupplierId(suppliers[0]?.id || '');
    setPurchaseDate(toDateInputValue());
    setPaymentStatus('paid');
    setNotes('');
    setLines(
      firstProd
        ? [{ productId: firstProd.id, quantity: '10', unitCost: String(firstProd.purchasePrice) }]
        : []
    );
    setCreateOpen(true);
  };

  const addLine = () => {
    const firstProd = catalog[0];
    if (!firstProd) return;
    setLines((prev) => [
      ...prev,
      { productId: firstProd.id, quantity: '1', unitCost: String(firstProd.purchasePrice) },
    ]);
  };

  const removeLine = (index: number) => {
    setLines((prev) => prev.filter((_, idx) => idx !== index));
  };

  const updateLine = (index: number, patch: Partial<PurchaseLineDraft>) => {
    setLines((prev) =>
      prev.map((line, idx) => {
        if (idx !== index) return line;
        const next = { ...line, ...patch };
        if (patch.productId) {
          const prod = catalog.find((p) => p.id === patch.productId);
          if (prod) {
            next.unitCost = String(prod.purchasePrice);
          }
        }
        return next;
      })
    );
  };

  const computedTotal = lines.reduce((sum, l) => {
    const qty = Number(l.quantity) || 0;
    const cost = Number(l.unitCost) || 0;
    return sum + qty * cost;
  }, 0);

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) {
      showToast('Please select a supplier.', 'error');
      return;
    }
    if (lines.length === 0) {
      showToast('Add at least one product to the purchase order.', 'error');
      return;
    }

    const parsedItems = [];
    for (const line of lines) {
      const qty = Number(line.quantity);
      const cost = Number(line.unitCost);
      if (!line.productId) {
        showToast('Every line item must select a product.', 'error');
        return;
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        showToast('Line item quantities must be positive whole numbers.', 'error');
        return;
      }
      if (!Number.isFinite(cost) || cost <= 0) {
        showToast('Line item unit costs must be greater than zero.', 'error');
        return;
      }
      parsedItems.push({ productId: line.productId, quantity: qty, unitCost: cost });
    }

    setSubmitting(true);
    try {
      const created = await apiRequest<PurchaseSummary>('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId,
          purchaseDate,
          paymentStatus,
          notes: notes.trim(),
          items: parsedItems,
        }),
      });
      showToast(
        `Purchase ${created.purchaseNumber} confirmed and product stock updated.`,
        'success'
      );
      setCreateOpen(false);
      notifyDataChanged();
      await Promise.all([loadPurchases(), loadReferenceData()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to record purchase.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openDetailModal = async (id: string) => {
    setDetailLoading(true);
    setDetailPurchase(null);
    try {
      const detail = await apiRequest<PurchaseDetail>(`/api/purchases/${id}`);
      setDetailPurchase(detail);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load purchase details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleStatusChange = async (newStatus: 'paid' | 'pending' | 'partial') => {
    if (!detailPurchase) return;
    setUpdatingStatus(true);
    try {
      await apiRequest(`/api/purchases/${detailPurchase.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentStatus: newStatus, notes: detailPurchase.notes || '' }),
      });
      setDetailPurchase({ ...detailPurchase, paymentStatus: newStatus });
      showToast('Payment status updated (stock quantities unchanged).', 'success');
      notifyDataChanged();
      await loadPurchases();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const openEditModal = (po: PurchaseSummary) => {
    setEditTarget(po);
    setEditStatus(po.paymentStatus);
    setEditNotes(po.notes || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await apiRequest(`/api/purchases/${editTarget.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentStatus: editStatus, notes: editNotes.trim() }),
      });
      showToast(`Updated purchase ${editTarget.purchaseNumber}.`, 'success');
      setEditTarget(null);
      notifyDataChanged();
      await loadPurchases();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update purchase.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiRequest(`/api/purchases/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(
        `Deleted purchase ${deleteTarget.purchaseNumber} and reversed added stock.`,
        'success'
      );
      setDeleteTarget(null);
      notifyDataChanged();
      if (purchases && purchases.items.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await Promise.all([loadPurchases(), loadReferenceData()]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete purchase order.';
      setDeleteError(msg);
      showToast(msg, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search PO # or supplier..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <select
            value={supplierFilter}
            onChange={(e) => {
              setSupplierFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by supplier"
            className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All Suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by payment status"
            className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All Payment Statuses</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="partial">Partial</option>
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            aria-label="From date"
            className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            aria-label="To date"
            className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          New Purchase
        </button>
      </div>

      {/* Purchases Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <TableSkeleton rows={7} cols={6} />
        ) : !purchases || purchases.items.length === 0 ? (
          <EmptyState
            icon={<ShoppingCart className="h-6 w-6" />}
            title="No purchase orders found"
            description="Record supplier restock purchases to automatically increase product inventory quantities."
            actionLabel="Create Purchase Order"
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
                        label="Purchase #"
                        field="purchaseNumber"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3">
                      <SortableHeader
                        label="Supplier"
                        field="supplierName"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3">
                      <SortableHeader
                        label="Date"
                        field="purchaseDate"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3 text-right">Items / Units</th>
                    <th className="px-4 py-3">
                      <SortableHeader
                        label="Payment Status"
                        field="paymentStatus"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3 text-right">
                      <SortableHeader
                        label="Total Cost"
                        field="totalAmount"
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
                  {purchases.items.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                        {po.purchaseNumber}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-800">{po.supplierName}</td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {formatDate(po.purchaseDate, dateFormat)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-600">
                        {po.itemCount || 0} SKU(s) · {po.totalUnits || 0} units
                      </td>
                      <td className="px-4 py-3.5">
                        <PaymentStatusBadge status={po.paymentStatus} />
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(po.totalAmount, currency)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetailModal(po.id)}
                            title="View purchase order"
                            aria-label={`View ${po.purchaseNumber}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(po)}
                            title="Edit status & notes"
                            aria-label={`Edit ${po.purchaseNumber}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(po);
                            }}
                            title="Delete purchase order"
                            aria-label={`Delete ${po.purchaseNumber}`}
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
              page={purchases.page}
              totalPages={purchases.totalPages}
              total={purchases.total}
              limit={purchases.limit}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Create Purchase Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Record New Purchase Order"
        subtitle="Confirming a purchase automatically increases product stock levels in PostgreSQL."
        maxWidth="3xl"
      >
        <form onSubmit={handleCreatePurchase} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Supplier *</label>
              <select
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="" disabled>
                  Select supplier...
                </option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Purchase Date *</label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Payment Status *</label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as typeof paymentStatus)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="partial">Partial</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">Line Items *</label>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Product Row
              </button>
            </div>

            <div className="mt-2 space-y-2.5">
              {lines.map((line, idx) => {
                const lineTotal = (Number(line.quantity) || 0) * (Number(line.unitCost) || 0);
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12 sm:items-center"
                  >
                    <div className="sm:col-span-5">
                      <select
                        value={line.productId}
                        onChange={(e) => updateLine(idx, { productId: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                      >
                        {catalog.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.sku})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={line.quantity}
                        onChange={(e) => updateLine(idx, { quantity: e.target.value })}
                        placeholder="Qty"
                        aria-label="Quantity"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={line.unitCost}
                        onChange={(e) => updateLine(idx, { unitCost: e.target.value })}
                        placeholder="Unit Cost"
                        aria-label="Unit cost"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {formatCurrency(lineTotal, currency)}
                    </div>
                    <div className="sm:col-span-1 text-right">
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLine(idx)}
                          aria-label="Remove item"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Order Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Supplier invoice ref or shipping note..."
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-right">
              <span className="text-xs font-semibold text-slate-500">Purchase Grand Total</span>
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900">
                {formatCurrency(computedTotal, currency)}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? 'Confirming Purchase...' : 'Confirm Purchase & Add Stock'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Purchase Detail Modal */}
      <Modal
        open={detailLoading || Boolean(detailPurchase)}
        onClose={() => {
          setDetailPurchase(null);
          setDetailLoading(false);
        }}
        title={detailPurchase ? `Purchase ${detailPurchase.purchaseNumber}` : 'Loading Purchase...'}
        subtitle={
          detailPurchase
            ? `${detailPurchase.supplierName} · ${formatDate(detailPurchase.purchaseDate, dateFormat)}`
            : undefined
        }
        maxWidth="2xl"
      >
        {detailLoading || !detailPurchase ? (
          <TableSkeleton rows={4} cols={4} />
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
              <div>
                <p className="text-xs font-semibold text-slate-500">Supplier Contact</p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {detailPurchase.supplierContact}
                </p>
                <p className="text-xs text-slate-600">
                  {detailPurchase.supplierPhone} · {detailPurchase.supplierEmail}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">Payment Status:</span>
                <select
                  value={detailPurchase.paymentStatus}
                  disabled={updatingStatus}
                  onChange={(e) =>
                    handleStatusChange(e.target.value as 'paid' | 'pending' | 'partial')
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                  <option value="partial">Partial</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5 text-right">Qty</th>
                    <th className="px-4 py-2.5 text-right">Unit Cost</th>
                    <th className="px-4 py-2.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailPurchase.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-900">{item.productName}</p>
                        <p className="font-mono text-xs text-slate-500">{item.sku}</p>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {item.quantity}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(item.unitCost, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(item.lineTotal, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-500">
                Stock applied to inventory: {detailPurchase.stockApplied ? 'Yes' : 'No'}
              </span>
              <div className="text-right">
                <span className="text-xs text-slate-500">Total Amount</span>
                <p className="font-mono text-lg font-bold tabular-nums text-slate-900">
                  {formatCurrency(detailPurchase.totalAmount, currency)}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Purchase Metadata Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Edit ${editTarget.purchaseNumber}` : 'Edit Purchase'}
        subtitle="Update payment status or supplier notes without duplicating stock additions."
        maxWidth="md"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Payment Status *</label>
            <select
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as 'paid' | 'pending' | 'partial')}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="partial">Partial</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Notes</label>
            <textarea
              rows={3}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="Payment reference or delivery notes..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Purchase Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        error={deleteError}
        title="Delete Purchase Order"
        description={`Are you sure you want to delete "${deleteTarget?.purchaseNumber}"? All stock quantities added by this purchase will be safely deducted back from inventory. Deletion is blocked if any of those units have already been sold.`}
        confirmLabel="Delete Purchase"
      />
    </div>
  );
}
