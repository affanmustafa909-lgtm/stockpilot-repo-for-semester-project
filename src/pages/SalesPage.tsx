import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Pencil, Plus, Receipt, Search, Trash2 } from 'lucide-react';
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
import type { PaginatedResponse, Product, SaleSummary } from '../types/index.ts';
import { formatCurrency, formatDateTime, toDateInputValue } from '../utils/formatters.ts';

interface SaleLineDraft {
  productId: string;
  quantity: string;
  unitPrice: string;
}

export function SalesPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [sales, setSales] = useState<PaginatedResponse<SaleSummary> | null>(null);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState<
    'invoiceNumber' | 'customerName' | 'saleDate' | 'totalAmount' | 'paymentMethod' | 'createdAt'
  >('saleDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerEmail, setCustomerEmail] = useState('');
  const [saleDate, setSaleDate] = useState(toDateInputValue());
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Card' | 'Bank Transfer'>('Cash');
  const [discount, setDiscount] = useState('0');
  const [taxRate, setTaxRate] = useState(String(adminProfile?.taxRate ?? '0'));
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<SaleLineDraft[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<SaleSummary | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerEmail, setEditCustomerEmail] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<SaleSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCatalog = useCallback(async () => {
    try {
      const items = await apiRequest<Product[]>('/api/products/catalog');
      setCatalog(items);
    } catch {
      // Handled when modal opens
    }
  }, []);

  const loadSales = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery({
        search,
        paymentMethod: paymentFilter,
        from: fromDate,
        to: toDate,
        sortBy,
        sortOrder,
        page,
        limit: 12,
      });
      const data = await apiRequest<PaginatedResponse<SaleSummary>>(`/api/sales${qs}`);
      setSales(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load sales.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, paymentFilter, fromDate, toDate, sortBy, sortOrder, page, showToast]);

  const handleSort = (
    field:
      | 'invoiceNumber'
      | 'customerName'
      | 'saleDate'
      | 'totalAmount'
      | 'paymentMethod'
      | 'createdAt'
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
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadSales();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadSales]);

  const inStockCatalog = catalog.filter((p) => p.quantity > 0);

  const openNewSaleModal = () => {
    const firstAvailable = inStockCatalog[0] || catalog[0];
    setCustomerName('Walk-in Customer');
    setCustomerEmail('');
    setSaleDate(toDateInputValue());
    setPaymentMethod('Cash');
    setDiscount('0');
    setTaxRate(String(adminProfile?.taxRate ?? '0'));
    setNotes('');
    setLines(
      firstAvailable
        ? [{ productId: firstAvailable.id, quantity: '1', unitPrice: String(firstAvailable.sellingPrice) }]
        : []
    );
    setCreateOpen(true);
  };

  const addLine = () => {
    const nextProd = inStockCatalog[0] || catalog[0];
    if (!nextProd) return;
    setLines((prev) => [
      ...prev,
      { productId: nextProd.id, quantity: '1', unitPrice: String(nextProd.sellingPrice) },
    ]);
  };

  const removeLine = (index: number) => {
    setLines((prev) => prev.filter((_, idx) => idx !== index));
  };

  const updateLine = (index: number, patch: Partial<SaleLineDraft>) => {
    setLines((prev) =>
      prev.map((line, idx) => {
        if (idx !== index) return line;
        const next = { ...line, ...patch };
        if (patch.productId) {
          const prod = catalog.find((p) => p.id === patch.productId);
          if (prod) {
            next.unitPrice = String(prod.sellingPrice);
          }
        }
        return next;
      })
    );
  };

  const subtotal = lines.reduce((sum, l) => {
    const qty = Number(l.quantity) || 0;
    const price = Number(l.unitPrice) || 0;
    return sum + qty * price;
  }, 0);

  const discountAmount = Math.max(0, Number(discount) || 0);
  const taxRateNum = Math.max(0, Math.min(100, Number(taxRate) || 0));
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const taxAmount = Number(((taxableBase * taxRateNum) / 100).toFixed(2));
  const grandTotal = Number((taxableBase + taxAmount).toFixed(2));

  const handleConfirmSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) {
      showToast('Add at least one product to complete the sale.', 'error');
      return;
    }
    if (discountAmount > subtotal) {
      showToast('Discount cannot exceed the sale subtotal.', 'error');
      return;
    }
    if (!Number.isFinite(Number(taxRate)) || Number(taxRate) < 0 || Number(taxRate) > 100) {
      showToast('Tax rate must be between 0 and 100%.', 'error');
      return;
    }

    // Validate stock limits before sending
    const requestedTotals = new Map<string, number>();
    const parsedItems = [];

    for (const line of lines) {
      const qty = Number(line.quantity);
      const price = Number(line.unitPrice);
      const prod = catalog.find((p) => p.id === line.productId);
      if (!prod) {
        showToast('Please select a valid product on every row.', 'error');
        return;
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        showToast(`Enter a valid positive quantity for "${prod.name}".`, 'error');
        return;
      }
      if (!Number.isFinite(price) || price <= 0) {
        showToast(`Unit price for "${prod.name}" must be greater than zero.`, 'error');
        return;
      }
      const nextRequested = (requestedTotals.get(prod.id) || 0) + qty;
      if (nextRequested > prod.quantity) {
        showToast(
          `Insufficient stock for "${prod.name}". Only ${prod.quantity} unit(s) available.`,
          'error'
        );
        return;
      }
      requestedTotals.set(prod.id, nextRequested);
      parsedItems.push({ productId: prod.id, quantity: qty, unitPrice: price });
    }

    setSubmitting(true);
    try {
      const created = await apiRequest<SaleSummary>('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          customerName: customerName.trim() || 'Walk-in Customer',
          customerEmail: customerEmail.trim(),
          saleDate,
          discount: discountAmount,
          taxRate: taxRateNum,
          paymentMethod,
          notes: notes.trim(),
          items: parsedItems,
        }),
      });
      showToast(
        `Sale completed! Invoice ${created.invoiceNumber} generated and stock updated.`,
        'success'
      );
      setCreateOpen(false);
      setActiveInvoiceId(created.id);
      notifyDataChanged();
      await Promise.all([loadSales(), loadCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to process sale.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (sale: SaleSummary) => {
    setEditTarget(sale);
    setEditCustomerName(sale.customerName);
    setEditCustomerEmail(sale.customerEmail || '');
    setEditNotes(sale.notes || '');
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
      showToast(`Updated ${editTarget.invoiceNumber}.`, 'success');
      setEditTarget(null);
      notifyDataChanged();
      await loadSales();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update sale invoice.', 'error');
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
      if (sales && sales.items.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await Promise.all([loadSales(), loadCatalog()]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete sale invoice.';
      setDeleteError(msg);
      showToast(msg, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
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
              placeholder="Search invoice # or customer..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <select
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value);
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

        <button
          type="button"
          onClick={openNewSaleModal}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          New Sale
        </button>
      </div>

      {/* Sales Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <TableSkeleton rows={7} cols={7} />
        ) : !sales || sales.items.length === 0 ? (
          <EmptyState
            icon={<Receipt className="h-6 w-6" />}
            title="No sales transactions found"
            description="Create a new customer sale to automatically deduct stock and generate an invoice."
            actionLabel="Create First Sale"
            onAction={openNewSaleModal}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">
                      <SortableHeader
                        label="Invoice #"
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
                        label="Payment"
                        field="paymentMethod"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3 text-right">Discount</th>
                    <th className="px-4 py-3 text-right">
                      <SortableHeader
                        label="Grand Total"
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
                  {sales.items.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                        {sale.invoiceNumber}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-slate-900">{sale.customerName}</p>
                        {sale.customerEmail && (
                          <p className="text-xs text-slate-500">{sale.customerEmail}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {formatDateTime(sale.saleDate, dateFormat)}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-slate-700">
                        {sale.paymentMethod}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-500">
                        {Number(sale.discount) > 0
                          ? `-${formatCurrency(sale.discount, currency)}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                        {formatCurrency(sale.totalAmount, currency)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setActiveInvoiceId(sale.id)}
                            title="View invoice"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <FileText className="h-3.5 w-3.5 text-emerald-600" />
                            Invoice
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(sale)}
                            title="Edit customer details"
                            aria-label={`Edit ${sale.invoiceNumber}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(sale);
                            }}
                            title="Void & delete sale"
                            aria-label={`Delete ${sale.invoiceNumber}`}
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
              page={sales.page}
              totalPages={sales.totalPages}
              total={sales.total}
              limit={sales.limit}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Create Sale Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Sale & Invoice"
        subtitle="Stock availability is verified atomically and deducted upon confirmation."
        maxWidth="3xl"
      >
        <form onSubmit={handleConfirmSale} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Customer Name</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Walk-in Customer"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Customer Email</label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="Optional"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Sale Date *</label>
              <input
                type="date"
                required
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Payment Method *</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">Products *</label>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Line Item
              </button>
            </div>

            <div className="mt-2 space-y-2.5">
              {lines.map((line, idx) => {
                const selectedProd = catalog.find((p) => p.id === line.productId);
                const qty = Number(line.quantity) || 0;
                const price = Number(line.unitPrice) || 0;
                const overStock = selectedProd ? qty > selectedProd.quantity : false;

                return (
                  <div
                    key={idx}
                    className={`grid grid-cols-1 gap-2 rounded-lg border p-3 sm:grid-cols-12 sm:items-center ${
                      overStock ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="sm:col-span-5">
                      <select
                        value={line.productId}
                        onChange={(e) => updateLine(idx, { productId: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                      >
                        {catalog.map((p) => (
                          <option key={p.id} value={p.id} disabled={p.quantity <= 0}>
                            {p.name} — Avail: {p.quantity}
                          </option>
                        ))}
                      </select>
                      {overStock && selectedProd && (
                        <p className="mt-1 text-[11px] font-medium text-red-600">
                          Exceeds available stock ({selectedProd.quantity})
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min="1"
                        max={selectedProd?.quantity || 99999}
                        step="1"
                        required
                        value={line.quantity}
                        onChange={(e) => updateLine(idx, { quantity: e.target.value })}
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
                        value={line.unitPrice}
                        onChange={(e) => updateLine(idx, { unitPrice: e.target.value })}
                        aria-label="Unit price"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {formatCurrency(qty * price, currency)}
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Discount Amount
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tax Rate (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={taxRate}
                    onChange={(e) => setTaxRate(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional receipt notes..."
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatCurrency(subtotal, currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span className="font-mono tabular-nums text-slate-900">
                  -{formatCurrency(discountAmount, currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Tax ({taxRateNum.toFixed(2)}%)</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatCurrency(taxAmount, currency)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                <span>Final Total</span>
                <span className="font-mono tabular-nums text-emerald-700">
                  {formatCurrency(grandTotal, currency)}
                </span>
              </div>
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
              {submitting ? 'Processing Sale...' : 'Confirm Sale & Generate Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable & Downloadable Invoice Modal */}
      <InvoiceModal
        saleId={activeInvoiceId}
        currency={currency}
        dateFormat={dateFormat}
        onClose={() => setActiveInvoiceId(null)}
      />

      {/* Edit Sale Customer & Notes Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Edit ${editTarget.invoiceNumber}` : 'Edit Sale'}
        subtitle="Update customer information and receipt notes."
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
              placeholder="Optional invoice note..."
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

      {/* Void & Delete Sale Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        error={deleteError}
        title="Void & Delete Sale Invoice"
        description={`Are you sure you want to delete invoice "${deleteTarget?.invoiceNumber}" for ${deleteTarget?.customerName}? Sold item quantities will automatically be restored to product inventory.`}
        confirmLabel="Void & Delete Sale"
      />
    </div>
  );
}
