import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, FileText, Pencil, Printer, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { Pagination } from '../components/ui/Pagination.tsx';
import { SortableHeader } from '../components/ui/SortableHeader.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { InvoiceModal } from '../features/invoices/InvoiceModal.tsx';
import { apiRequest, buildQuery, notifyDataChanged } from '../services/apiClient.ts';
import type { PaginatedResponse, SaleDetail, SaleSummary } from '../types/index.ts';
import { formatCurrency, formatDateTime } from '../utils/formatters.ts';
import { downloadInvoicePdf } from '../utils/invoicePdf.ts';

export function InvoicesPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [invoices, setInvoices] = useState<PaginatedResponse<SaleSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState<
    'invoiceNumber' | 'customerName' | 'saleDate' | 'totalAmount' | 'paymentMethod'
  >('saleDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<SaleSummary | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerEmail, setEditCustomerEmail] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<SaleSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery({
        search,
        paymentMethod,
        from: fromDate,
        to: toDate,
        sortBy,
        sortOrder,
        page,
        limit: 15,
      });
      const data = await apiRequest<PaginatedResponse<SaleSummary>>(`/api/sales${qs}`);
      setInvoices(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load invoices.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, paymentMethod, fromDate, toDate, sortBy, sortOrder, page, showToast]);

  const handleSort = (
    field: 'invoiceNumber' | 'customerName' | 'saleDate' | 'totalAmount' | 'paymentMethod'
  ) => {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder(field === 'customerName' || field === 'invoiceNumber' ? 'asc' : 'desc');
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadInvoices();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadInvoices]);

  const handleDirectPdf = async (saleId: string) => {
    setDownloadingId(saleId);
    try {
      const detail = await apiRequest<SaleDetail>(`/api/sales/${saleId}`);
      await downloadInvoicePdf(detail, currency, dateFormat);
      showToast(`Downloaded ${detail.invoiceNumber}.pdf`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to download PDF.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const openEditModal = (inv: SaleSummary) => {
    setEditTarget(inv);
    setEditCustomerName(inv.customerName);
    setEditCustomerEmail(inv.customerEmail || '');
    setEditNotes(inv.notes || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await apiRequest(`/api/sales/${editTarget.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          customerName: editCustomerName.trim() || 'Walk-in Customer',
          customerEmail: editCustomerEmail.trim(),
          notes: editNotes.trim(),
        }),
      });
      showToast(`Updated invoice ${editTarget.invoiceNumber}.`, 'success');
      setEditTarget(null);
      notifyDataChanged();
      await loadInvoices();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update invoice.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiRequest(`/api/sales/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(
        `Voided invoice ${deleteTarget.invoiceNumber} and restored sold stock.`,
        'success'
      );
      setDeleteTarget(null);
      notifyDataChanged();
      if (invoices && invoices.items.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await loadInvoices();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete invoice.';
      setDeleteError(msg);
      showToast(msg, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full min-w-0 sm:min-w-[240px] sm:flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by invoice number or customer..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <select
          value={paymentMethod}
          onChange={(e) => {
            setPaymentMethod(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by payment method"
          className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
        >
          <option value="all">All Payment Methods</option>
          <option value="Cash">Cash</option>
          <option value="Card">Card</option>
          <option value="Bank Transfer">Bank Transfer</option>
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

      <div className="rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <TableSkeleton rows={7} cols={7} />
        ) : !invoices || invoices.items.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title="No invoices found"
            description="Customer invoices are generated automatically whenever a sale is completed in the Sales module."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">
                      <SortableHeader
                        label="Invoice Number"
                        field="invoiceNumber"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3">
                      <SortableHeader
                        label="Customer"
                        field="customerName"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3">
                      <SortableHeader
                        label="Date & Time"
                        field="saleDate"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3">
                      <SortableHeader
                        label="Payment Method"
                        field="paymentMethod"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3 text-right">Subtotal</th>
                    <th className="px-4 py-3 text-right">
                      <SortableHeader
                        label="Total"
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
                  {invoices.items.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                        {inv.invoiceNumber}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-slate-900">{inv.customerName}</p>
                        {inv.customerEmail && (
                          <p className="text-xs text-slate-500">{inv.customerEmail}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {formatDateTime(inv.saleDate, dateFormat)}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-slate-700">
                        {inv.paymentMethod}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-600">
                        {formatCurrency(inv.subtotal, currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                        {formatCurrency(inv.totalAmount, currency)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setActiveInvoiceId(inv.id)}
                            title="View & print invoice"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={downloadingId === inv.id}
                            onClick={() => handleDirectPdf(inv.id)}
                            title="Download PDF"
                            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {downloadingId === inv.id ? '...' : 'PDF'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(inv)}
                            title="Edit customer details"
                            aria-label={`Edit ${inv.invoiceNumber}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(inv);
                            }}
                            title="Void & delete invoice"
                            aria-label={`Delete ${inv.invoiceNumber}`}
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
              page={invoices.page}
              totalPages={invoices.totalPages}
              total={invoices.total}
              limit={invoices.limit}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <InvoiceModal
        saleId={activeInvoiceId}
        currency={currency}
        dateFormat={dateFormat}
        onClose={() => setActiveInvoiceId(null)}
      />

      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Edit ${editTarget.invoiceNumber}` : 'Edit Invoice'}
        subtitle="Update customer billing information and notes."
        maxWidth="md"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Customer Name *</label>
            <input
              type="text"
              required
              value={editCustomerName}
              onChange={(e) => setEditCustomerName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Customer Email</label>
            <input
              type="email"
              value={editCustomerEmail}
              onChange={(e) => setEditCustomerEmail(e.target.value)}
              placeholder="Optional"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Notes</label>
            <textarea
              rows={3}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="Optional receipt notes..."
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        error={deleteError}
        title="Void & Delete Invoice"
        description={`Are you sure you want to delete invoice "${deleteTarget?.invoiceNumber}"? All sold units will be restored to product inventory automatically.`}
        confirmLabel="Void & Delete Invoice"
      />
    </div>
  );
}
